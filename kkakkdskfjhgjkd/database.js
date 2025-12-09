// db.js
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'restaurant.db');
const db = new sqlite3.Database(dbPath);

// Create table if not exists
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      tableId TEXT,
      items TEXT,           -- JSON array
      status TEXT,          -- placed / preparing / ready / completed
      paid INTEGER,         -- 0 or 1
      total INTEGER,        -- rupees
      createdAt TEXT,
      paymentInfo TEXT      -- JSON
    )
  `);
});

module.exports = db;
