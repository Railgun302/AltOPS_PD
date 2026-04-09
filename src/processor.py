import os
import re
from .pd_client import resolve_incident, acknowledge_incident, merge_incidents, update_incident, get_active_incidents
from .db import get_service_rules_types

def get_nested_value(obj: dict, path: str):
    keys = path.split('.')
    current = obj
    for key in keys:
        if isinstance(current, dict) and key in current:
            current = current[key]
        else:
            return None
    return current

def matches_rule_criteria(incident: dict, criteria: dict) -> bool:
    for key, value in criteria.items():
        incident_value = get_nested_value(incident, key)
        if incident_value is None:
            return False
            
        if isinstance(value, str) and incident_value != value:
            return False
    return True

def calculate_similarity(str1: str, str2: str) -> float:
    """
    Calculates Sørensen–Dice coefficient similarity between two strings.
    """
    s1 = re.sub(r'\s+', '', str1.lower())
    s2 = re.sub(r'\s+', '', str2.lower())
    
    if s1 == s2:
        return 1.0
    if len(s1) < 2 or len(s2) < 2:
        return 0.0
        
    def get_bigrams(s: str):
        return {s[i:i+2] for i in range(len(s) - 1)}
        
    bigrams1 = get_bigrams(s1)
    bigrams2 = get_bigrams(s2)
    
    intersection = len(bigrams1.intersection(bigrams2))
    total = len(bigrams1) + len(bigrams2)
    
    if total == 0:
        return 0.0
        
    return (2.0 * intersection) / total

def process_incident(incident_data: dict):
    service_id = incident_data.get('service', {}).get('id')
    if not service_id:
        print("Error: incident misses service ID")
        return
        
    incident_id = incident_data.get('id')
    title = incident_data.get('title', '')
    
    print(f"Evaluating DB rules for incident: {incident_id} - {title} (Service: {service_id})")

    # 1. Evaluate Silence Rules First
    silence_rules = get_service_rules_types(service_id, 'silence')
    for rule in silence_rules:
        if matches_rule_criteria(incident_data, rule['criteria']):
            print(f"Incident {incident_id} matched Silence Rule: {rule['name']}")
            if rule['action'] == 'resolve':
                resolve_incident(incident_id, f"Auto-resolved by AIOps: {rule['name']}")
            elif rule['action'] == 'acknowledge':
                acknowledge_incident(incident_id)
            return

    # 2. Evaluate Grouping Rules Next
    grouping_rules = get_service_rules_types(service_id, 'grouping')
    for rule in grouping_rules:
        if matches_rule_criteria(incident_data, rule['criteria']):
            print(f"Incident {incident_id} matched Grouping Rule: {rule['name']}")
            
            active_incidents = get_active_incidents([service_id])
            
            if active_incidents:
                potential_targets = [inc for inc in active_incidents if inc['id'] != incident_id]
                if not potential_targets:
                    continue
                    
                best_target_id = None
                highest_similarity = 0.0
                
                group_by_fields = rule['group_by_fields'] if isinstance(rule['group_by_fields'], list) else []
                use_title_similarity = 'title_similarity' in group_by_fields
                exact_match_fields = [f for f in group_by_fields if f != 'title_similarity']
                
                # Iterate backwards
                for inc in reversed(potential_targets):
                    exact_match_fails = False
                    for field in exact_match_fields:
                        val1 = get_nested_value(incident_data, field)
                        val2 = get_nested_value(inc, field)
                        if val1 is None or val1 != val2:
                            exact_match_fails = True
                            break
                            
                    if exact_match_fails:
                        continue
                        
                    if use_title_similarity:
                        sim_score = calculate_similarity(title, inc.get('title', ''))
                        if sim_score >= 0.80 and sim_score > highest_similarity:
                            highest_similarity = sim_score
                            best_target_id = inc['id']
                    else:
                        best_target_id = inc['id']
                        break
                        
                if best_target_id:
                    reason = f"due to {round(highest_similarity * 100)}% title similarity" if use_title_similarity else f"based on exact match of fields: {', '.join(exact_match_fields) or 'all'}"
                    print(f"Merging into {best_target_id} {reason}")
                    merge_incidents(best_target_id, [incident_id])
                    return
                else:
                    print('No active incidents met the grouping criteria to merge with.')

    # 3. Evaluate Modify Rules Last
    modify_rules = get_service_rules_types(service_id, 'modify')
    for rule in modify_rules:
        if matches_rule_criteria(incident_data, rule['criteria']):
            print(f"Incident {incident_id} matched Modify Rule: {rule['name']}")
            update_incident(incident_id, rule['updates'])

def process_webhook(event: dict):
    target_services_env = os.environ.get('TARGET_SERVICE_IDS', '')
    target_services = [s.strip() for s in target_services_env.split(',')] if target_services_env else []
    
    if not event or not event.get('data') or not event['data'].get('service') or not event['data']['service'].get('id'):
        print('Webhook event missing incident data or service id')
        return
        
    service_id = event['data']['service']['id']
    
    if target_services and service_id not in target_services:
        print(f"Ignoring webhook for service {service_id}: not in TARGET_SERVICE_IDS")
        return
        
    if event.get('event_type') != 'incident.triggered':
        print(f"Ignoring webhook event type {event.get('event_type')}")
        return
        
    process_incident(event['data'])
