import os
from pagerduty import RestApiV2Client
from dotenv import load_dotenv

load_dotenv()

API_KEY = os.environ.get('PD_API_KEY', '')
USER_EMAIL = os.environ.get('PD_USER_EMAIL', '')
PD_API_KEY_FILE = os.environ.get('PD_API_KEY_FILE')

if PD_API_KEY_FILE:
    try:
        with open(PD_API_KEY_FILE, 'r') as f:
            API_KEY = f.read().strip()
        print('Loaded PagerDuty API Key from Docker Secret')
    except Exception as e:
        print(f"Failed to read API Key from secret file {PD_API_KEY_FILE}: {e}")

if not API_KEY:
    print('WARNING: PD_API_KEY or PD_API_KEY_FILE is not properly configured.')

# Initialize python-pagerduty RestApiV2Client
session = RestApiV2Client(API_KEY, default_from=USER_EMAIL)

def resolve_incident(incident_id: str, resolution_reason: str):
    print(f"Resolving incident {incident_id}: {resolution_reason}")
    return session.rput(f'/incidents/{incident_id}', json={
        'incident': {
            'type': 'incident_reference',
            'status': 'resolved',
            'resolution': resolution_reason
        }
    })

def acknowledge_incident(incident_id: str):
    print(f"Acknowledging incident {incident_id}")
    return session.rput(f'/incidents/{incident_id}', json={
        'incident': {
            'type': 'incident_reference',
            'status': 'acknowledged'
        }
    })

def merge_incidents(target_incident_id: str, source_incident_ids: list):
    print(f"Merging incidents [{', '.join(source_incident_ids)}] into {target_incident_id}")
    source_incidents = [{'id': sid, 'type': 'incident_reference'} for sid in source_incident_ids]
    
    return session.rpost(f'/incidents/{target_incident_id}/merge', json={
        'source_incidents': source_incidents
    })

def update_incident(incident_id: str, updates: dict):
    print(f"Updating incident {incident_id} with:", updates)
    payload = {
        'type': 'incident_reference'
    }
    payload.update(updates)
    
    return session.rput(f'/incidents/{incident_id}', json={
        'incident': payload
    })

def get_active_incidents(service_ids: list = None):
    # pdpyras `list_all` automates pagination and yields a clean list of dictionaries
    params = {'statuses[]': ['triggered', 'acknowledged']}
    if service_ids:
        params['service_ids[]'] = service_ids
        
    # session.iter_all also works, but list_all brings it entirely into memory which matches our TS baseline
    return list(session.list_all('incidents', params=params))
