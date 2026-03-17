import dotenv from 'dotenv';
import { getActiveIncidents } from './pdClient';
import { processIncident } from './processor';

dotenv.config();

// Configurable polling interval in milliseconds
const POLL_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS || '15000', 10);

// Mandatory: Comma-separated list of PagerDuty Service IDs to monitor
const targetServicesEnv = process.env.TARGET_SERVICE_IDS || '';
const TARGET_SERVICE_IDS = targetServicesEnv ? targetServicesEnv.split(',').map((s: string) => s.trim()).filter(Boolean) : [];

if (TARGET_SERVICE_IDS.length === 0) {
  console.error('ERROR: TARGET_SERVICE_IDS environment variable is not set or empty. You must specify at least one service ID to monitor.');
  process.exit(1);
}

import { checkIncidentProcessed, markIncidentProcessed } from './db';

const pollPagerDuty = async () => {
  try {
    const targetLog = `services: ${TARGET_SERVICE_IDS.join(', ')}`;
    console.log(`[${new Date().toISOString()}] Polling PagerDuty (${targetLog}) for active incidents...`);
    
    // Fetch all currently 'triggered' or 'acknowledged' incidents
    const activeIncidents = await getActiveIncidents(TARGET_SERVICE_IDS);

    if (!Array.isArray(activeIncidents)) {
      console.warn('Unexpected response format from PagerDuty API when fetching incidents.');
      return;
    }

    if (activeIncidents.length === 0) {
      console.log('No active incidents found.');
      return;
    }

    console.log(`Found ${activeIncidents.length} active incidents. Evaluating...`);

    for (const incident of activeIncidents) {
      // Create a unique fingerprint based on ID, status, and urgency
      // So if an incident is modified by a user, we evaluate it again
      const incidentFingerprint = `${incident.id}-${incident.status}-${incident.urgency}`;

      const alreadyProcessed = await checkIncidentProcessed(incident.id, incidentFingerprint);
      
      if (alreadyProcessed) {
        continue; // We've already evaluated this incident in its current state
      }

      console.log(`Evaluating new/updated incident: ${incident.id} (${incident.status})`);
      
      // Process the incident against SQLite rules
      await processIncident(incident);

      // Record this fingerprint in the DB
      await markIncidentProcessed(incident.id, incidentFingerprint);
    }
  } catch (error) {
    console.error('Error during PagerDuty polling:', error);
  }
};

const startPoller = () => {
  console.log(`Starting PagerDuty Active Poller (Interval: ${POLL_INTERVAL_MS}ms)`);
  
  // Initial run
  pollPagerDuty();

  // Schedule loop
  setInterval(pollPagerDuty, POLL_INTERVAL_MS);
};

// Start the poller when script is executed directly
startPoller();
