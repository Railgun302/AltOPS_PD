import sqlite3 from 'sqlite3';
import path from 'path';

// Define DB path (allows override via env variable for Docker volumes)
const dbPath = process.env.SQLITE_DB_PATH || path.resolve(__dirname, '..', 'aiops.sqlite');

// Initialize database
let dbReadyResolve: () => void;
export const dbReady = new Promise<void>((resolve) => {
  dbReadyResolve = resolve;
});

export const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Failed to open database file:', err.message);
  } else {
    // Enable WAL mode for better performance
    db.run('PRAGMA journal_mode = WAL');
    console.log('Connected to the SQLite database ->', dbPath);
    initDb();
  }
});

/**
 * Initialize Tables
 */
const initDb = () => {
  const processedIncidentsTable = `
    CREATE TABLE IF NOT EXISTS processed_incidents (
      incident_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (incident_id, fingerprint)
    );
  `;

  // service_id can be '*' to apply to all services, or specific like 'P123456'
  const rulesTable = `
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
  `;

  db.serialize(() => {
    db.run(processedIncidentsTable);
    db.run(rulesTable, () => {
      // Resolve promise when tables are created
      dbReadyResolve();
    });
  });
};

/**
 * Processed Incidents Helpers
 */
export const checkIncidentProcessed = (incidentId: string, fingerprint: string): Promise<boolean> => {
  return new Promise((resolve, reject) => {
    db.get(
      'SELECT 1 FROM processed_incidents WHERE incident_id = ? AND fingerprint = ?',
      [incidentId, fingerprint],
      (err, row) => {
        if (err) reject(err);
        resolve(!!row);
      }
    );
  });
};

export const markIncidentProcessed = (incidentId: string, fingerprint: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.run(
      'INSERT OR IGNORE INTO processed_incidents (incident_id, fingerprint) VALUES (?, ?)',
      [incidentId, fingerprint],
      (err) => {
        if (err) reject(err);
        resolve();
      }
    );
  });
};

/**
 * Rules Loaders
 */
export const getServiceRulesTypes = (serviceId: string, ruleType: 'silence' | 'grouping' | 'modify'): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    // Get rules that match this specific service, or global rules ('*')
    // and sort global rules to be evaluated after specific ones if needed, 
    // though here we just grab them all and evaluate
    const query = `
      SELECT * FROM rules 
      WHERE type = ? AND (service_id = ? OR service_id = '*')
    `;
    
    db.all(query, [ruleType, serviceId], (err, rows) => {
      if (err) {
        reject(err);
        return;
      }

      // Parse JSON columns back into objects
      const parsedRules = rows.map((row: any) => ({
        id: row.id,
        service_id: row.service_id,
        name: row.name,
        type: row.type,
        criteria: row.criteria ? JSON.parse(row.criteria) : {},
        action: row.action,
        timeWindowSeconds: row.time_window_seconds,
        groupByFields: row.group_by_fields ? JSON.parse(row.group_by_fields) : [],
        updates: row.updates ? JSON.parse(row.updates) : {}
      }));

      resolve(parsedRules);
    });
  });
};
