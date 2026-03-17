import { db, dbReady } from './db';

const seedDatabase = async () => {
  console.log('Waiting for database initialization...');
  await dbReady;
  
  console.log('Seeding SQLite database with initial global rules...');

  const insertRule = `
    INSERT INTO rules (service_id, name, type, criteria, action, time_window_seconds, group_by_fields, updates)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;

  db.serialize(() => {
    // 1. Advanced Grouping by Hybrid Rules for Specific Service
    db.run(insertRule, [
      'PSNTBLG', // Specific Service
      'Group similar node failures on the same cluster',
      'grouping',
      JSON.stringify({ "title": "Node Failure" }), // Only look at incidents containing this title
      null,
      600, // 10 minutes time window (for reference, though logic evaluates chronologically currently)
      JSON.stringify(["title_similarity", "custom_details.cluster_id"]), // Require 80% title match AND exact same cluster_id
      null
    ]);

    // 2. Simple Silence Rule for Specific Service
    db.run(insertRule, [
      'PSNTBLG', // Specific Service
      'Auto-resolve CPU flapping noise',
      'silence',
      JSON.stringify({ "title": "CPU utilization is too high" }),
      'resolve',
      null, null, null
    ]);

    // 4. Advanced Grouping by Hybrid Rules for Specific Service
    db.run(insertRule, [
      'PSNTBLG', // Specific Service
      'Group similar node failures on the same cluster',
      'grouping',
      JSON.stringify({ "title": "Node Failure" }), // Only look at incidents containing this title
      null,
      600, // 10 minutes time window (for reference, though logic evaluates chronologically currently)
      JSON.stringify(["title_similarity", "custom_details.cluster_id"]), // Require 80% title match AND exact same cluster_id
      null
    ]);
  });

  // Give it a second to run the inserts, then close
  setTimeout(() => {
    db.close((err) => {
      if (err) {
        console.error('Error closing DB:', err.message);
      } else {
        console.log('Database seeded successfully!');
      }
    });
  }, 1000);
};

seedDatabase().catch(console.error);
