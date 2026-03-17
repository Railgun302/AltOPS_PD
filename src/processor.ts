import { resolveIncident, acknowledgeIncident, mergeIncidents, updateIncident, getActiveIncidents } from './pdClient';
import { getServiceRulesTypes } from './db';

const getNestedValue = (obj: any, path: string) => {
  return path.split('.').reduce((prev, curr) => {
    return prev ? prev[curr] : undefined;
  }, obj);
};

// Simple criteria matcher
const matchesRuleCriteria = (incident: any, criteria: Record<string, string | RegExp>): boolean => {
  for (const [key, value] of Object.entries(criteria)) {
    // Basic dot notation support (e.g. "service.id")
    const incidentValue = getNestedValue(incident, key);
    
    if (incidentValue === undefined) return false;

    if (typeof value === 'string' && incidentValue !== value) {
      // Support basic "contains" logic if wrapped in asterisks later, but for now exact match
      return false;
    }
  }
  return true;
};

/**
 * Calculates Sørensen–Dice coefficient similarity between two strings.
 * Returns a value between 0 (completely different) and 1 (exact match).
 */
const calculateSimilarity = (str1: string, str2: string): number => {
  const s1 = str1.toLowerCase().replace(/\s+/g, '');
  const s2 = str2.toLowerCase().replace(/\s+/g, '');

  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;

  const getBigrams = (str: string) => {
    const bigrams = new Set<string>();
    for (let i = 0; i < str.length - 1; i++) {
      bigrams.add(str.substring(i, i + 2));
    }
    return bigrams;
  };

  const bigrams1 = getBigrams(s1);
  const bigrams2 = getBigrams(s2);

  let intersection = 0;
  for (const bg of bigrams1) {
    if (bigrams2.has(bg)) {
      intersection++;
    }
  }

  const total = bigrams1.size + bigrams2.size;
  return (2.0 * intersection) / total;
};

export const processIncident = async (incidentData: any) => {
  const serviceId = incidentData.service.id;
  console.log(`Evaluating DB rules for incident: ${incidentData.id} - ${incidentData.title} (Service: ${serviceId})`);

  // 1. Evaluate Silence Rules First
  const silenceRules = await getServiceRulesTypes(serviceId, 'silence');
  for (const rule of silenceRules) {
    if (matchesRuleCriteria(incidentData, rule.criteria)) {
      console.log(`Incident ${incidentData.id} matched Silence Rule: ${rule.name}`);
      if (rule.action === 'resolve') {
        await resolveIncident(incidentData.id, `Auto-resolved by AIOps: ${rule.name}`);
      } else if (rule.action === 'acknowledge') {
        await acknowledgeIncident(incidentData.id);
      }
      return; // Stop processing further rules for this incident once silenced
    }
  }

  // 2. Evaluate Grouping Rules Next
  const groupingRules = await getServiceRulesTypes(serviceId, 'grouping');
  for (const rule of groupingRules) {
    if (matchesRuleCriteria(incidentData, rule.criteria)) {
      console.log(`Incident ${incidentData.id} matched Grouping Rule: ${rule.name}`);
      
      const activeIncidents = await getActiveIncidents([serviceId]);
      
      if (Array.isArray(activeIncidents)) {
        const potentialTargets = activeIncidents.filter((inc: any) => inc.id !== incidentData.id);
        if (potentialTargets.length === 0) continue;

        let bestTargetId = null;
        let highestSimilarity = 0;
        
        // Grouping strategy based on rule configuration
        const groupByFields = Array.isArray(rule.groupByFields) ? rule.groupByFields : [];
        const useTitleSimilarity = groupByFields.includes('title_similarity');
        const exactMatchFields = groupByFields.filter((f: string) => f !== 'title_similarity');

        // We want to merge into the most recent incident if possible, so we iterate backwards
        const targetsReverse = potentialTargets.slice().reverse();

        for (const inc of targetsReverse) {
          // 1. Check exact matches first
          let exactMatchFails = false;
          for (const field of exactMatchFields) {
            const val1 = getNestedValue(incidentData, field);
            const val2 = getNestedValue(inc, field);
            if (val1 === undefined || val1 !== val2) {
              exactMatchFails = true;
              break;
            }
          }
          if (exactMatchFails) continue; // Fields didn't match perfectly, check next candidate

          // 2. Check title similarity if requested
          if (useTitleSimilarity) {
            const simScore = calculateSimilarity(incidentData.title || '', inc.title || '');
            if (simScore >= 0.80 && simScore > highestSimilarity) {
              highestSimilarity = simScore;
              bestTargetId = inc.id;
            }
          } else {
            // If we don't need title similarity, and exact matches passed
            bestTargetId = inc.id;
            break; // Stop looking, grab the most recent one that matched
          }
        }

        if (bestTargetId) {
          const reason = useTitleSimilarity 
            ? `due to ${Math.round(highestSimilarity * 100)}% title similarity` 
            : `based on exact match of fields: ${exactMatchFields.join(', ') || 'all'}`;
          console.log(`Merging into ${bestTargetId} ${reason}`);
          await mergeIncidents(bestTargetId, [incidentData.id]);
          return; // Incident merged, stop processing
        } else {
          console.log('No active incidents met the grouping criteria to merge with.');
        }
      }
    }
  }

  // 3. Evaluate Modify Rules Last
  const modifyRules = await getServiceRulesTypes(serviceId, 'modify');
  for (const rule of modifyRules) {
    if (matchesRuleCriteria(incidentData, rule.criteria)) {
      console.log(`Incident ${incidentData.id} matched Modify Rule: ${rule.name}`);
      await updateIncident(incidentData.id, rule.updates);
    }
  }
};

/**
 * Entrypoint for PagerDuty Webhooks (server.ts)
 */
export const processWebhook = async (event: any) => {
  const targetServices = process.env.TARGET_SERVICE_IDS?.split(',').map(s => s.trim()) || [];
  
  if (!event || !event.data || !event.data.service || !event.data.service.id) {
    console.warn('Webhook event missing incident data or service id');
    return;
  }

  const serviceId = event.data.service.id;
  
  // Enforce service targeting even on webhooks
  if (targetServices.length > 0 && !targetServices.includes(serviceId)) {
    console.log(`Ignoring webhook for service ${serviceId}: not in TARGET_SERVICE_IDS`);
    return;
  }

  // Only process trigger or annotate events to avoid infinite loops on resolves/acks
  if (event.event_type !== 'incident.triggered') {
    console.log(`Ignoring webhook event type ${event.event_type}`);
    return;
  }

  return processIncident(event.data);
};
