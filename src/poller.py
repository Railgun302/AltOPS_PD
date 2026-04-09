import os
import time
from datetime import datetime
from dotenv import load_dotenv

from .pd_client import get_active_incidents
from .processor import process_incident
from .db import check_incident_processed, mark_incident_processed

load_dotenv()

POLL_INTERVAL_MS = int(os.environ.get('POLL_INTERVAL_MS', '15000'))
POLL_INTERVAL_SEC = POLL_INTERVAL_MS / 1000.0

target_services_env = os.environ.get('TARGET_SERVICE_IDS', '')
TARGET_SERVICE_IDS = [s.strip() for s in target_services_env.split(',') if s.strip()]

if not TARGET_SERVICE_IDS:
    print('ERROR: TARGET_SERVICE_IDS environment variable is not set or empty. You must specify at least one service ID to monitor.')
    exit(1)

def poll_pagerduty():
    try:
        target_log = f"services: {', '.join(TARGET_SERVICE_IDS)}"
        print(f"[{datetime.now().isoformat()}] Polling PagerDuty ({target_log}) for active incidents...")
        
        active_incidents = get_active_incidents(TARGET_SERVICE_IDS)
        
        if not isinstance(active_incidents, list):
            print('Unexpected response format from PagerDuty API when fetching incidents.')
            return
            
        if len(active_incidents) == 0:
            print('No active incidents found.')
            return
            
        print(f"Found {len(active_incidents)} active incidents. Evaluating...")
        
        for incident in active_incidents:
            incident_id = incident.get('id')
            status = incident.get('status')
            urgency = incident.get('urgency')
            
            incident_fingerprint = f"{incident_id}-{status}-{urgency}"
            
            already_processed = check_incident_processed(incident_id, incident_fingerprint)
            
            if already_processed:
                continue
                
            print(f"Evaluating new/updated incident: {incident_id} ({status})")
            
            process_incident(incident)
            mark_incident_processed(incident_id, incident_fingerprint)
            
    except Exception as e:
        print(f"Error during PagerDuty polling: {e}")

def start_poller():
    print(f"Starting PagerDuty Active Poller (Interval: {POLL_INTERVAL_MS}ms)")
    
    while True:
        poll_pagerduty()
        time.sleep(POLL_INTERVAL_SEC)

if __name__ == "__main__":
    start_poller()
