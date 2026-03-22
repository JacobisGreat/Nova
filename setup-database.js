const sqlite3 = require('sqlite3').verbose();
const fs = require('fs-extra');
const path = require('path');

// Ensure database directory exists
const dbDir = path.dirname('./database/users.db');
fs.ensureDirSync(dbDir);

// Create database connection
const db = new sqlite3.Database('./database/users.db', (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
    process.exit(1);
  }
  console.log('Connected to SQLite database.');
}); 

// Create users table with custom_ref and wallet_address
const createUsersTable = `
  CREATE TABLE IF NOT EXISTS users (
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
  )
`;

// Create analytics table
const createAnalyticsTable = `
  CREATE TABLE IF NOT EXISTS analytics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    data TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (unique_id)
  )
`;

// Create withdrawals table
const createWithdrawalsTable = `
  CREATE TABLE IF NOT EXISTS withdrawals (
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
  )
`;

// Execute table creation in sequence
db.serialize(() => {
  // Drop existing tables if they exist (for clean setup)
  db.run('DROP TABLE IF EXISTS withdrawals');
  db.run('DROP TABLE IF EXISTS analytics');
  db.run('DROP TABLE IF EXISTS referrals');
  db.run('DROP TABLE IF EXISTS users');
  
  // Create tables in proper order
  db.run(createUsersTable, (err) => {
    if (err) {
      console.error('Error creating users table:', err.message);
    } else {
      console.log('✅ Users table created successfully');
    }
  });

  db.run(createAnalyticsTable, (err) => {
    if (err) {
      console.error('Error creating analytics table:', err.message);
    } else {
      console.log('✅ Analytics table created successfully');
    }
  });

  db.run(createWithdrawalsTable, (err) => {
    if (err) {
      console.error('Error creating withdrawals table:', err.message);
    } else {
      console.log('✅ Withdrawals table created successfully');
    }
  });

  // Create indexes for better performance
  db.run('CREATE INDEX IF NOT EXISTS idx_telegram_id ON users(telegram_id)', (err) => {
    if (err) {
      console.error('Error creating telegram_id index:', err.message);
    } else {
      console.log('✅ Telegram ID index created');
    }
  });
  
  db.run('CREATE INDEX IF NOT EXISTS idx_unique_id ON users(unique_id)', (err) => {
    if (err) {
      console.error('Error creating unique_id index:', err.message);
    } else {
      console.log('✅ Unique ID index created');
    }
  });
  
  db.run('CREATE INDEX IF NOT EXISTS idx_custom_ref ON users(custom_ref)', (err) => {
    if (err) {
      console.error('Error creating custom_ref index:', err.message);
    } else {
      console.log('✅ Custom reference index created');
    }
  });
  
  // Add withdrawal indexes
  db.run('CREATE INDEX IF NOT EXISTS idx_withdrawal_user ON withdrawals(user_id)', (err) => {
    if (err) {
      console.error('Error creating withdrawal user index:', err.message);
    } else {
      console.log('✅ Withdrawal user index created');
    }
  });
  
  db.run('CREATE INDEX IF NOT EXISTS idx_withdrawal_status ON withdrawals(status)', (err) => {
    if (err) {
      console.error('Error creating withdrawal status index:', err.message);
    } else {
      console.log('✅ Withdrawal status index created');
    }
  });
  
  console.log('✅ Database setup completed successfully!');
  console.log('📊 Database location: ./database/users.db');
  
  // Close database connection
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err.message);
    } else {
      console.log('Database connection closed.');
    }
  });
}); 