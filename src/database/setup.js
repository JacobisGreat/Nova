#!/usr/bin/env node
const config = require('../config');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs-extra');
const path = require('path');

const dbPath = config.database.path;
fs.ensureDirSync(path.dirname(dbPath));

const db = new sqlite3.Database(dbPath, err => {
  if (err) { console.error('Error opening database:', err.message); process.exit(1); }
  console.log('Connected to SQLite database at', dbPath);
});

db.serialize(() => {
  db.run('DROP TABLE IF EXISTS withdrawals');
  db.run('DROP TABLE IF EXISTS analytics');
  db.run('DROP TABLE IF EXISTS referrals');
  db.run('DROP TABLE IF EXISTS users');

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id BIGINT UNIQUE NOT NULL,
    username TEXT,
    first_name TEXT,
    last_name TEXT,
    unique_id TEXT UNIQUE NOT NULL,
    custom_ref TEXT UNIQUE,
    wallet_address TEXT,
    setup_completed BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT 1
  )`, err => { if (err) console.error(err.message); else console.log('Users table created.'); });

  db.run(`CREATE TABLE IF NOT EXISTS analytics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    data TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (unique_id)
  )`, err => { if (err) console.error(err.message); else console.log('Analytics table created.'); });

  db.run(`CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    amount REAL NOT NULL,
    from_wallet TEXT NOT NULL,
    transaction_signature TEXT,
    user_wallet TEXT,
    user_tx_signature TEXT,
    platform_tx_signature TEXT,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users (unique_id)
  )`, err => { if (err) console.error(err.message); else console.log('Withdrawals table created.'); });

  db.run('CREATE INDEX IF NOT EXISTS idx_telegram_id ON users(telegram_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_unique_id ON users(unique_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_custom_ref ON users(custom_ref)');
  db.run('CREATE INDEX IF NOT EXISTS idx_withdrawal_user ON withdrawals(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_withdrawal_status ON withdrawals(status)');

  console.log('Database setup complete.');
  db.close(err => {
    if (err) console.error(err.message);
    else console.log('Connection closed.');
  });
});
