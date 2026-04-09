import sqlite3
import os
import json

# Define DB path (allows override via env variable for Docker volumes)
db_path = os.environ.get('SQLITE_DB_PATH', os.path.join(os.path.dirname(__file__), '..', 'aiops.sqlite'))

def get_db_connection():
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    # Enable WAL mode for better performance
    conn.execute('PRAGMA journal_mode = WAL')
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    processed_incidents_table = """
    CREATE TABLE IF NOT EXISTS processed_incidents (
      incident_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (incident_id, fingerprint)
    );
    """
    
    rules_table = """
    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL, -- 'silence', 'grouping', 'modify'
      criteria TEXT NOT NULL, -- JSON formatted record of criteria
      action TEXT, -- used for silence (e.g., 'resolve', 'acknowledge')
      time_window_seconds INTEGER, -- used for grouping
      group_by_fields TEXT, -- JSON array of fields for grouping
      updates TEXT -- JSON formatted record for modifications
    );
    """
    
    cursor.execute(processed_incidents_table)
    cursor.execute(rules_table)
    conn.commit()
    conn.close()

def check_incident_processed(incident_id: str, fingerprint: str) -> bool:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        'SELECT 1 FROM processed_incidents WHERE incident_id = ? AND fingerprint = ?',
        (incident_id, fingerprint)
    )
    row = cursor.fetchone()
    conn.close()
    return bool(row)

def mark_incident_processed(incident_id: str, fingerprint: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        'INSERT OR IGNORE INTO processed_incidents (incident_id, fingerprint) VALUES (?, ?)',
        (incident_id, fingerprint)
    )
    conn.commit()
    conn.close()

def get_service_rules_types(service_id: str, rule_type: str) -> list:
    conn = get_db_connection()
    cursor = conn.cursor()
    
    query = """
      SELECT * FROM rules 
      WHERE type = ? AND (service_id = ? OR service_id = '*')
    """
    
    cursor.execute(query, (rule_type, service_id))
    rows = cursor.fetchall()
    conn.close()
    
    parsed_rules = []
    for row in rows:
        parsed_rules.append({
            'id': row['id'],
            'service_id': row['service_id'],
            'name': row['name'],
            'type': row['type'],
            'criteria': json.loads(row['criteria']) if row['criteria'] else {},
            'action': row['action'],
            'time_window_seconds': row['time_window_seconds'],
            'group_by_fields': json.loads(row['group_by_fields']) if row['group_by_fields'] else [],
            'updates': json.loads(row['updates']) if row['updates'] else {}
        })
        
    return parsed_rules

# Run init automatically on import since TS did something similar eagerly
init_db()
