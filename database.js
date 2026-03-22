const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const path = require('path');

class Database {
  constructor(dbPath = './database/users.db') {
    this.db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening database:', err.message);
      } else {
        console.log('Connected to SQLite database.');
      }
    });
  }

  // Promisify database operations
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function(err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  // User operations
  async createUser(telegramUser) {
    const uniqueId = uuidv4();
    
    const sql = `
      INSERT INTO users (telegram_id, username, first_name, last_name, unique_id)
      VALUES (?, ?, ?, ?, ?)
    `;
    
    const params = [
      telegramUser.id,
      telegramUser.username || null,
      telegramUser.first_name || null,
      telegramUser.last_name || null,
      uniqueId
    ];

    try {
      await this.run(sql, params);
      return await this.getUserByUniqueId(uniqueId);
    } catch (error) {
      throw error;
    }
  }

  async getUserByTelegramId(telegramId) {
    const sql = 'SELECT * FROM users WHERE telegram_id = ?';
    return await this.get(sql, [telegramId]);
  }

  async getUserByUniqueId(uniqueId) {
    const sql = 'SELECT * FROM users WHERE unique_id = ?';
    return await this.get(sql, [uniqueId]);
  }

  async getUserByCustomRef(customRef) {
    const sql = 'SELECT * FROM users WHERE custom_ref = ?';
    return await this.get(sql, [customRef]);
  }

  async updateUserActivity(uniqueId) {
    const sql = 'UPDATE users SET last_active = CURRENT_TIMESTAMP WHERE unique_id = ?';
    return await this.run(sql, [uniqueId]);
  }

  async setCustomRef(uniqueId, customRef) {
    // Check if custom_ref is already taken
    const existing = await this.getUserByCustomRef(customRef);
    if (existing && existing.unique_id !== uniqueId) {
      throw new Error('Custom reference name is already taken');
    }

    const sql = 'UPDATE users SET custom_ref = ? WHERE unique_id = ?';
    return await this.run(sql, [customRef, uniqueId]);
  }

  async setUserWallet(uniqueId, walletAddress) {
    const sql = 'UPDATE users SET wallet_address = ? WHERE unique_id = ?';
    return await this.run(sql, [walletAddress, uniqueId]);
  }

  async completeUserSetup(uniqueId) {
    const sql = 'UPDATE users SET setup_completed = 1 WHERE unique_id = ?';
    return await this.run(sql, [uniqueId]);
  }

  async generateRandomRef() {
    const adjectives = ['swift', 'crypto', 'nova', 'lunar', 'stellar', 'quantum', 'cyber', 'apex', 'prime', 'elite'];
    const nouns = ['trader', 'sniper', 'pilot', 'ninja', 'hunter', 'knight', 'master', 'legend', 'wizard', 'champion'];
    
    let attempts = 0;
    while (attempts < 50) {
      const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
      const noun = nouns[Math.floor(Math.random() * nouns.length)];
      const number = Math.floor(Math.random() * 1000);
      const randomRef = `${adj}_${noun}_${number}`;
      
      // Check if this ref is available
      const existing = await this.getUserByCustomRef(randomRef);
      if (!existing) {
        return randomRef;
      }
      attempts++;
    }
    
    // Fallback to UUID-based ref if all attempts fail
    return `user_${uuidv4().substring(0, 8)}`;
  }

  // Analytics operations
  async logAnalytics(userId, action, data = null, ipAddress = null, userAgent = null) {
    const sql = `
      INSERT INTO analytics (user_id, action, data, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `;
    return await this.run(sql, [userId, action, JSON.stringify(data), ipAddress, userAgent]);
  }

  async getAnalytics(userId, limit = 100) {
    const sql = `
      SELECT * FROM analytics 
      WHERE user_id = ? 
      ORDER BY created_at DESC 
      LIMIT ?
    `;
    return await this.all(sql, [userId, limit]);
  }

  // Stats
  async getTotalUsers() {
    const result = await this.get('SELECT COUNT(*) as count FROM users');
    return result.count;
  }

  async getRecentUsers(limit = 10) {
    const sql = `
      SELECT username, first_name, custom_ref, created_at
      FROM users 
      ORDER BY created_at DESC 
      LIMIT ?
    `;
    return await this.all(sql, [limit]);
  }

  // Withdrawal operations
  async createWithdrawal(userId, withdrawalData) {
    // Validate input data
    if (!userId || typeof userId !== 'string') {
      throw new Error('Invalid userId provided');
    }
    
    if (!withdrawalData || typeof withdrawalData !== 'object') {
      throw new Error('Invalid withdrawalData provided');
    }
    
    // Validate and clean amount
    const amount = parseFloat(withdrawalData.amount);
    if (isNaN(amount) || amount <= 0) {
      throw new Error(`Invalid withdrawal amount: ${withdrawalData.amount} → ${amount}`);
    }
    
    // Validate fromWallet
    const fromWallet = withdrawalData.fromWallet || 'Unknown';
    if (typeof fromWallet !== 'string') {
      throw new Error('Invalid fromWallet provided');
    }
    
    const sql = `
      INSERT INTO withdrawals (
        user_id, 
        amount, 
        from_wallet, 
        transaction_signature, 
        status,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `;
    
    const params = [
      userId,
      amount, // Use validated amount
      fromWallet, // Use validated fromWallet
      withdrawalData.signature || null,
      'pending'
    ];
    
    try {
      const result = await this.run(sql, params);
      console.log(`✅ Withdrawal created: ID ${result.id}, Amount: ${amount} SOL, User: ${userId}`);
      return result.id;
    } catch (error) {
      console.error('❌ Database error creating withdrawal:', error);
      throw error;
    }
  }

  async getWithdrawal(withdrawalId) {
    const sql = 'SELECT * FROM withdrawals WHERE id = ?';
    return await this.get(sql, [withdrawalId]);
  }

  async getPendingWithdrawal(userId) {
    const sql = `
      SELECT * FROM withdrawals 
      WHERE user_id = ? AND status = 'pending' 
      ORDER BY created_at DESC 
      LIMIT 1
    `;
    return await this.get(sql, [userId]);
  }

  async updateWithdrawalStatus(withdrawalId, status, userWallet = null, userTxSignature = null, platformTxSignature = null) {
    let sql = 'UPDATE withdrawals SET status = ?, processed_at = CURRENT_TIMESTAMP';
    const params = [status];
    
    if (userWallet) {
      sql += ', user_wallet = ?';
      params.push(userWallet);
    }
    
    if (userTxSignature) {
      sql += ', user_tx_signature = ?';
      params.push(userTxSignature);
    }
    
    if (platformTxSignature) {
      sql += ', platform_tx_signature = ?';
      params.push(platformTxSignature);
    }
    
    sql += ' WHERE id = ?';
    params.push(withdrawalId);
    
    return await this.run(sql, params);
  }

  async getUserWithdrawals(userId, limit = 10) {
    const sql = `
      SELECT * FROM withdrawals 
      WHERE user_id = ? 
      ORDER BY created_at DESC 
      LIMIT ?
    `;
    return await this.all(sql, [userId, limit]);
  }

  async getWithdrawalBySignature(signature) {
    const sql = 'SELECT * FROM withdrawals WHERE transaction_signature = ?';
    return await this.get(sql, [signature]);
  }

  // Close database connection
  close() {
    return new Promise((resolve) => {
      this.db.close((err) => {
        if (err) {
          console.error('Error closing database:', err.message);
        } else {
          console.log('Database connection closed.');
        }
        resolve();
      });
    });
  }
}

module.exports = Database; 
