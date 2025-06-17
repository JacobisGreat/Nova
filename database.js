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
