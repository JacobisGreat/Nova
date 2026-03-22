const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const fs = require('fs-extra');
const path = require('path');

class Database {
  constructor(dbPath) {
    fs.ensureDirSync(path.dirname(dbPath));
    this.db = new sqlite3.Database(dbPath, err => {
      if (err) console.error('Database open error:', err.message);
      else console.log('Connected to SQLite database.');
    });
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  async createUser(telegramUser) {
    const uniqueId = uuidv4();
    await this.run(
      `INSERT INTO users (telegram_id, username, first_name, last_name, unique_id) VALUES (?, ?, ?, ?, ?)`,
      [telegramUser.id, telegramUser.username || null, telegramUser.first_name || null, telegramUser.last_name || null, uniqueId]
    );
    return this.getUserByUniqueId(uniqueId);
  }

  getUserByTelegramId(telegramId) {
    return this.get('SELECT * FROM users WHERE telegram_id = ?', [telegramId]);
  }

  getUserByUniqueId(uniqueId) {
    return this.get('SELECT * FROM users WHERE unique_id = ?', [uniqueId]);
  }

  getUserByCustomRef(customRef) {
    return this.get('SELECT * FROM users WHERE custom_ref = ?', [customRef]);
  }

  updateUserActivity(uniqueId) {
    return this.run('UPDATE users SET last_active = CURRENT_TIMESTAMP WHERE unique_id = ?', [uniqueId]);
  }

  async setCustomRef(uniqueId, customRef) {
    const existing = await this.getUserByCustomRef(customRef);
    if (existing && existing.unique_id !== uniqueId) {
      throw new Error('Custom reference name is already taken');
    }
    return this.run('UPDATE users SET custom_ref = ? WHERE unique_id = ?', [customRef, uniqueId]);
  }

  setUserWallet(uniqueId, walletAddress) {
    return this.run('UPDATE users SET wallet_address = ? WHERE unique_id = ?', [walletAddress, uniqueId]);
  }

  completeUserSetup(uniqueId) {
    return this.run('UPDATE users SET setup_completed = 1 WHERE unique_id = ?', [uniqueId]);
  }

  async generateRandomRef() {
    const adjectives = ['swift', 'crypto', 'nova', 'lunar', 'stellar', 'quantum', 'cyber', 'apex', 'prime', 'elite'];
    const nouns = ['trader', 'sniper', 'pilot', 'ninja', 'hunter', 'knight', 'master', 'legend', 'wizard', 'champion'];
    for (let i = 0; i < 50; i++) {
      const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
      const noun = nouns[Math.floor(Math.random() * nouns.length)];
      const num = Math.floor(Math.random() * 1000);
      const ref = `${adj}_${noun}_${num}`;
      if (!(await this.getUserByCustomRef(ref))) return ref;
    }
    return `user_${uuidv4().substring(0, 8)}`;
  }

  logAnalytics(userId, action, data = null, ipAddress = null, userAgent = null) {
    return this.run(
      `INSERT INTO analytics (user_id, action, data, ip_address, user_agent) VALUES (?, ?, ?, ?, ?)`,
      [userId, action, JSON.stringify(data), ipAddress, userAgent]
    );
  }

  getAnalytics(userId, limit = 100) {
    return this.all(
      'SELECT * FROM analytics WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
      [userId, limit]
    );
  }

  async getTotalUsers() {
    const row = await this.get('SELECT COUNT(*) as count FROM users');
    return row.count;
  }

  getRecentUsers(limit = 10) {
    return this.all(
      'SELECT username, first_name, custom_ref, created_at FROM users ORDER BY created_at DESC LIMIT ?',
      [limit]
    );
  }

  async createWithdrawal(userId, withdrawalData) {
    if (!userId || typeof userId !== 'string') throw new Error('Invalid userId');
    if (!withdrawalData || typeof withdrawalData !== 'object') throw new Error('Invalid withdrawalData');

    const amount = parseFloat(withdrawalData.amount);
    if (isNaN(amount) || amount <= 0) throw new Error(`Invalid withdrawal amount: ${withdrawalData.amount}`);

    const fromWallet = withdrawalData.fromWallet || 'Unknown';
    const result = await this.run(
      `INSERT INTO withdrawals (user_id, amount, from_wallet, transaction_signature, status, created_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [userId, amount, fromWallet, withdrawalData.signature || null, 'pending']
    );
    console.log(`Withdrawal created: ID ${result.id}, Amount: ${amount} SOL, User: ${userId}`);
    return result.id;
  }

  getWithdrawal(withdrawalId) {
    return this.get('SELECT * FROM withdrawals WHERE id = ?', [withdrawalId]);
  }

  getPendingWithdrawal(userId) {
    return this.get(
      `SELECT * FROM withdrawals WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
  }

  updateWithdrawalStatus(withdrawalId, status, userWallet = null, userTxSig = null, platformTxSig = null) {
    let sql = 'UPDATE withdrawals SET status = ?, processed_at = CURRENT_TIMESTAMP';
    const params = [status];
    if (userWallet) { sql += ', user_wallet = ?'; params.push(userWallet); }
    if (userTxSig) { sql += ', user_tx_signature = ?'; params.push(userTxSig); }
    if (platformTxSig) { sql += ', platform_tx_signature = ?'; params.push(platformTxSig); }
    sql += ' WHERE id = ?';
    params.push(withdrawalId);
    return this.run(sql, params);
  }

  getUserWithdrawals(userId, limit = 10) {
    return this.all(
      'SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
      [userId, limit]
    );
  }

  close() {
    return new Promise(resolve => {
      this.db.close(err => {
        if (err) console.error('Error closing database:', err.message);
        else console.log('Database connection closed.');
        resolve();
      });
    });
  }
}

module.exports = Database;
