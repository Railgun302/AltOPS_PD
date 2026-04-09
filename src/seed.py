import json
import time
from .db import get_db_connection

def seed_database():
    print('Seeding SQLite database with initial global rules...')
    
    conn = get_db_connection()
    cursor = conn.cursor()
    
    insert_rule = """
    INSERT INTO rules (service_id, name, type, criteria, action, time_window_seconds, group_by_fields, updates)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """
    
    # 1. Advanced Grouping by Hybrid Rules for Specific Service
    cursor.execute(insert_rule, (
        'P29Z42C',
        'Group similar node failures on the same cluster',
        'grouping',
        json.dumps({ "title": "Node Failure" }),
        None,
        600,
        json.dumps(["title_similarity", "custom_details.cluster_id"]),
        None
    ))
    
    # 2. Simple Silence Rule for Specific Service
    cursor.execute(insert_rule, (
        'P29Z42C',
        'Auto-resolve CPU flapping noise',
        'silence',
        json.dumps({ "title": "CPU utilization is too high" }),
        'resolve',
        None, None, None
    ))
    
    # 4. Advanced Grouping by Hybrid Rules for Specific Service
    cursor.execute(insert_rule, (
        'P29Z42C',
        'Group similar node failures on the same cluster',
        'grouping',
        json.dumps({ "title": "Node Failure" }),
        None,
        600,
        json.dumps(["title_similarity", "custom_details.cluster_id"]),
        None
    ))
    
    conn.commit()
    conn.close()
    
    print('Database seeded successfully!')

if __name__ == '__main__':
    seed_database()
