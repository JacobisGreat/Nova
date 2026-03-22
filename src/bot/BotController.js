const TelegramBot = require('node-telegram-bot-api');
const { WELCOME_MESSAGE, HELP_MESSAGE } = require('./views');

const STATE = {
  WAITING_FOR_CUSTOM_REF: 'waiting_for_custom_ref',
  WAITING_FOR_WALLET: 'waiting_for_wallet',
};

class BotController {
  constructor(config, db, solana, notifier) {
    this.config = config;
    this.db = db;
    this.solana = solana;
    this.notifier = notifier;

    this.pendingClaims = new Map();
    this.claimAttempts = new Map();
    this.userStates = new Map();

    this.bot = new TelegramBot(config.bot.token, {
      polling: { interval: 300, autoStart: false, params: { timeout: 10, allowed_updates: ['message', 'callback_query'] } },
    });
  }

  async start() {
    await this.bot.deleteWebHook().catch(() => {});
    this.bot.startPolling({ restart: true });
    this._registerHandlers();
    console.log('Telegram bot polling started.');
  }

  async stop() {
    await this.bot.stopPolling();
  }

  _registerHandlers() {
    this.bot.on('polling_error', err => console.error('Polling error:', err.message));
    this.bot.onText(/\/start/, msg => this._onStart(msg));
    this.bot.onText(/\/menu/, msg => this._onMenu(msg));
    this.bot.onText(/\/stats/, msg => this._onStats(msg));
    this.bot.onText(/\/claim/, msg => this._onClaim(msg));
    this.bot.onText(/\/help/, msg => this._onHelp(msg));
    this.bot.onText(/\/setref (.+)/, (msg, match) => this._onSetRef(msg, match));
    this.bot.onText(/\/test/, msg => this._onTest(msg));
    this.bot.on('callback_query', cb => this._onCallback(cb));
    this.bot.on('message', msg => this._onMessage(msg));
  }

  // ── Commands ──────────────────────────────────────────────

  async _onStart(msg) {
    if (msg.chat.type !== 'private') return;
    const chatId = msg.chat.id;
    try {
      let user = await this.db.getUserByTelegramId(msg.from.id);
      if (user && user.setup_completed) {
        await this._showMainMenu(chatId, user);
        await this.db.logAnalytics(user.unique_id, 'bot_start_existing');
      } else if (user && !user.setup_completed) {
        if (!user.custom_ref) await this._showReferralSelection(chatId);
        else if (!user.wallet_address) await this._askForWallet(chatId, user);
      } else {
        const newUser = await this.db.createUser(msg.from);
        await this._showReferralSelection(chatId);
        await this.db.logAnalytics(newUser.unique_id, 'bot_start_new');
      }
    } catch (err) {
      console.error('/start error:', err);
      await this.bot.sendMessage(chatId, '❌ Something went wrong. Please try again.');
    }
  }

  async _onMenu(msg) {
    const chatId = msg.chat.id;
    const user = await this.db.getUserByTelegramId(msg.from.id);
    if (!user) return this.bot.sendMessage(chatId, '⚠️ Use /start to create your account first.', { parse_mode: 'Markdown' });
    if (!user.setup_completed) return this.bot.sendMessage(chatId, '⚠️ Complete setup first with /start.', { parse_mode: 'Markdown' });
    await this._showMainMenu(chatId, user);
  }

  async _onStats(msg) {
    const chatId = msg.chat.id;
    const user = await this.db.getUserByTelegramId(msg.from.id);
    if (!user) return this.bot.sendMessage(chatId, '⚠️ Use /start to create your account.', { parse_mode: 'Markdown' });
    await this._showUserStats(chatId, user);
    await this.db.logAnalytics(user.unique_id, 'bot_stats_view');
  }

  async _onClaim(msg) {
    const chatId = msg.chat.id;
    const user = await this.db.getUserByTelegramId(msg.from.id);
    if (!user) return this.bot.sendMessage(chatId, '⚠️ Use /start to create your account.', { parse_mode: 'Markdown' });

    const attempts = this.claimAttempts.get(user.unique_id) || 0;
    if (attempts > 5) return this.bot.sendMessage(chatId, '⚠️ Too many claim attempts. Try again later.', { parse_mode: 'Markdown' });

    const pending = await this.db.getPendingWithdrawal(user.unique_id);
    if (!pending) return this.bot.sendMessage(chatId, '💰 No pending claims.', { parse_mode: 'Markdown' });

    const s = this.config.splits;
    await this.bot.sendMessage(chatId,
      `💸 **Claim Available!**\n\n` +
      `💰 **Your Share (${s.user * 100}%)**: ${(pending.amount * s.user).toFixed(4)} SOL\n` +
      `📊 **Total**: ${pending.amount} SOL\n` +
      `💳 **From**: ${pending.from_wallet}\n\n` +
      `📍 **Send your Solana wallet address** to claim:`,
      { parse_mode: 'Markdown' }
    );

    this.pendingClaims.set(user.unique_id, {
      withdrawalId: pending.id, amount: pending.amount,
      fromWallet: pending.from_wallet, waitingForAddress: true, timestamp: Date.now(),
    });
  }

  async _onHelp(msg) {
    await this.bot.sendMessage(msg.chat.id, HELP_MESSAGE);
  }

  async _onSetRef(msg, match) {
    const chatId = msg.chat.id;
    const customRef = match[1].trim().toLowerCase();
    const user = await this.db.getUserByTelegramId(msg.from.id);
    if (!user) return this.bot.sendMessage(chatId, '⚠️ Use /start first.', { parse_mode: 'Markdown' });

    if (!/^[a-z0-9_]{3,20}$/.test(customRef)) {
      return this.bot.sendMessage(chatId, '❌ Invalid reference. Use 3-20 chars: a-z, 0-9, underscores.', { parse_mode: 'Markdown' });
    }

    try {
      await this.db.setCustomRef(user.unique_id, customRef);
      const url = `${this.config.server.url}/?ref=${customRef}`;
      await this.bot.sendMessage(chatId, `✅ Reference set to \`${customRef}\`\n🔗 URL: \`${url}\``, { parse_mode: 'Markdown', disable_web_page_preview: true });
      await this.db.logAnalytics(user.unique_id, 'custom_ref_set', { customRef });
    } catch (err) {
      const msg = err.message.includes('already taken') ? '❌ That reference is taken. Try another.' : '❌ Error setting reference.';
      await this.bot.sendMessage(chatId, msg, { parse_mode: 'Markdown' });
    }
  }

  async _onTest(msg) {
    await this.bot.sendMessage(msg.chat.id, '🧪 **Bot Test**\n\nBot is working! Click below:', {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [[{ text: '✅ Test Button', callback_data: 'test_button' }]] },
    });
  }

  // ── Callback Queries ──────────────────────────────────────

  async _onCallback(cb) {
    if (cb.message.chat.type !== 'private') return;
    const chatId = cb.message.chat.id;
    const data = cb.data;

    try { await this.bot.answerCallbackQuery(cb.id); } catch {}

    try {
      const user = await this.db.getUserByTelegramId(cb.from.id);
      if (!user) return this.bot.sendMessage(chatId, '⚠️ Use /start first.', { parse_mode: 'Markdown' });

      if (data === 'ref_custom') {
        await this.bot.sendMessage(chatId, '🎯 **Custom Referral**\n\nRules: 3-20 chars, letters/numbers/underscores.\n\n💬 **Type your referral name:**', { parse_mode: 'Markdown' });
        this.userStates.set(cb.from.id, STATE.WAITING_FOR_CUSTOM_REF);
      } else if (data === 'ref_random') {
        const ref = await this.db.generateRandomRef();
        await this.db.setCustomRef(user.unique_id, ref);
        await this.bot.sendMessage(chatId, `🎲 **Generated:** \`${ref}\`\n🔗 \`${this.config.server.url}/?ref=${ref}\``, { parse_mode: 'Markdown' });
        await this._askForWallet(chatId, { ...user, custom_ref: ref });
      } else if (data.startsWith('menu_')) {
        await this._handleMenuAction(chatId, data, user);
      } else if (data.startsWith('settings_')) {
        await this._handleSettingsAction(chatId, data, user);
      } else if (data === 'back_to_menu') {
        await this._showMainMenu(chatId, user);
      } else if (data === 'test_button') {
        await this.bot.sendMessage(chatId, '✅ Callback works!', { parse_mode: 'Markdown' });
      }
    } catch (err) {
      console.error('Callback error:', err);
      await this.bot.sendMessage(chatId, '❌ Something went wrong.', { parse_mode: 'Markdown' });
    }
  }

  // ── Free-text Message Handler ─────────────────────────────

  async _onMessage(msg) {
    if (!msg.text || msg.text.startsWith('/') || msg.chat.type !== 'private') return;

    const chatId = msg.chat.id;
    const text = msg.text.trim();

    try {
      const user = await this.db.getUserByTelegramId(msg.from.id);
      if (!user) return;

      const state = this.userStates.get(msg.from.id);

      if (state === STATE.WAITING_FOR_CUSTOM_REF) {
        return this._handleRefInput(chatId, user, text);
      }

      if (state === STATE.WAITING_FOR_WALLET) {
        return this._handleWalletInput(chatId, user, text);
      }

      const claim = this.pendingClaims.get(user.unique_id);
      if (claim && claim.waitingForAddress) {
        return this._handleClaimWallet(chatId, user, text, claim);
      }

      await this.bot.sendMessage(chatId, WELCOME_MESSAGE, { parse_mode: 'Markdown' });
    } catch (err) {
      console.error('Message handler error:', err);
    }
  }

  // ── Input Handlers ────────────────────────────────────────

  async _handleRefInput(chatId, user, text) {
    const ref = text.toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(ref)) {
      return this.bot.sendMessage(chatId, '❌ Invalid. 3-20 chars, letters/numbers/underscores. Try again:', { parse_mode: 'Markdown' });
    }
    try {
      await this.db.setCustomRef(user.unique_id, ref);
      this.userStates.delete(user.telegram_id);
      await this.bot.sendMessage(chatId, `✅ Referral set: \`${ref}\`\n🔗 \`${this.config.server.url}/?ref=${ref}\``, { parse_mode: 'Markdown' });
      await this._askForWallet(chatId, { ...user, custom_ref: ref });
    } catch (err) {
      if (err.message.includes('already taken')) {
        await this.bot.sendMessage(chatId, `❌ \`${ref}\` is taken. Try another:`, { parse_mode: 'Markdown' });
      } else {
        this.userStates.delete(user.telegram_id);
        await this.bot.sendMessage(chatId, '❌ Error. Use /start to restart.', { parse_mode: 'Markdown' });
      }
    }
  }

  async _handleWalletInput(chatId, user, text) {
    if (!this.solana.isValidSolanaAddress(text)) {
      return this.bot.sendMessage(chatId, '❌ Invalid Solana address. Try again:', { parse_mode: 'Markdown' });
    }
    try {
      await this.db.setUserWallet(user.unique_id, text);
      await this.db.completeUserSetup(user.unique_id);
      this.userStates.delete(user.telegram_id);
      const updated = await this.db.getUserByTelegramId(user.telegram_id);
      await this.bot.sendMessage(chatId,
        `✅ **Setup Complete!**\n\n🎯 **Referral:** \`${updated.custom_ref}\`\n💰 **Wallet:** \`${text.substring(0, 8)}...\`\n\nReady to use!`,
        { parse_mode: 'Markdown' }
      );
      await this._showMainMenu(chatId, updated);
    } catch (err) {
      console.error('Wallet setup error:', err);
      this.userStates.delete(user.telegram_id);
      await this.bot.sendMessage(chatId, '❌ Error saving wallet. Use /start to restart.', { parse_mode: 'Markdown' });
    }
  }

  async _handleClaimWallet(chatId, user, walletAddr, claim) {
    if (Date.now() - claim.timestamp > 5 * 60 * 1000) {
      this.pendingClaims.delete(user.unique_id);
      return this.bot.sendMessage(chatId, '⏰ Claim expired. Use /claim again.', { parse_mode: 'Markdown' });
    }

    if (!this.solana.isValidSolanaAddress(walletAddr)) {
      return this.bot.sendMessage(chatId, '❌ Invalid Solana address. Try again:', { parse_mode: 'Markdown' });
    }

    await this.bot.sendMessage(chatId, '⏳ Processing your claim...', { parse_mode: 'Markdown' });

    try {
      const balance = await this.solana.getBotWalletBalance();
      if (balance < claim.amount) {
        await this.db.updateWithdrawalStatus(claim.withdrawalId, 'failed_insufficient_balance');
        this.pendingClaims.delete(user.unique_id);
        return this.bot.sendMessage(chatId, '❌ Insufficient bot balance. Contact support.', { parse_mode: 'Markdown' });
      }

      const result = await this.solana.processSplit(claim.amount, walletAddr);
      await this.db.updateWithdrawalStatus(claim.withdrawalId, 'completed', walletAddr, result.userSignature, result.platformSignature);

      await this.bot.sendMessage(chatId,
        `✅ **Claim Processed!**\n\n` +
        `💰 **Your Share**: ${result.userAmount.toFixed(4)} SOL\n` +
        `📍 **Wallet**: \`${walletAddr}\`\n` +
        `🔗 [View TX](https://solscan.io/tx/${result.userSignature})\n\n` +
        `💼 **Platform Fee**: ${result.platformAmount.toFixed(4)} SOL`,
        { parse_mode: 'Markdown', disable_web_page_preview: true }
      );

      this.pendingClaims.delete(user.unique_id);
      this.claimAttempts.delete(user.unique_id);
    } catch (err) {
      console.error('Claim processing error:', err);
      await this.db.updateWithdrawalStatus(claim.withdrawalId, 'failed');
      await this.bot.sendMessage(chatId, `❌ Transaction failed: ${err.message}`, { parse_mode: 'Markdown' });
      this.pendingClaims.delete(user.unique_id);
      this.claimAttempts.set(user.unique_id, (this.claimAttempts.get(user.unique_id) || 0) + 1);
    }
  }

  // ── UI Helpers ────────────────────────────────────────────

  async _showReferralSelection(chatId) {
    await this.bot.sendMessage(chatId,
      `🎯 **Setup Nova Sniper**\n\n**Choose referral type:**\n\n🎯 **Custom** - Choose your own name\n🎲 **Random** - Auto-generate`,
      { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[
        { text: '🎯 Custom Referral', callback_data: 'ref_custom' },
        { text: '🎲 Random Referral', callback_data: 'ref_random' },
      ]] } }
    );
  }

  async _askForWallet(chatId, user) {
    await this.bot.sendMessage(chatId,
      `💰 **Wallet Setup**\n\n✅ **Referral:** \`${user.custom_ref}\`\n\n**Send your Solana wallet address:**`,
      { parse_mode: 'Markdown' }
    );
    this.userStates.set(user.telegram_id, STATE.WAITING_FOR_WALLET);
  }

  async _showMainMenu(chatId, user) {
    const ref = user.custom_ref ? `?ref=${user.custom_ref}` : `?id=${user.unique_id}`;
    await this.bot.sendMessage(chatId,
      `📊 **Nova Sniper Dashboard**\n\n` +
      `🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`\n` +
      `💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`\n` +
      `📅 **Member since:** ${new Date(user.created_at).toLocaleDateString()}`,
      { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [
        [{ text: '📊 View Stats', callback_data: 'menu_stats' }, { text: '💰 Claim Funds', callback_data: 'menu_claim' }],
        [{ text: '🔗 Get Website Link', callback_data: 'menu_website' }, { text: '⚙️ Settings', callback_data: 'menu_settings' }],
      ] } }
    );
  }

  async _handleMenuAction(chatId, action, user) {
    switch (action) {
      case 'menu_stats': return this._showUserStats(chatId, user);
      case 'menu_claim': return this._handleClaimAction(chatId, user);
      case 'menu_website': return this._showWebsiteInfo(chatId, user);
      case 'menu_settings': return this._showSettings(chatId, user);
    }
  }

  async _handleSettingsAction(chatId, action, user) {
    if (action === 'settings_referral') {
      await this.bot.sendMessage(chatId, `🎯 **Change Referral**\n\nCurrent: \`${user.custom_ref}\`\n\nType your new name:`, { parse_mode: 'Markdown' });
      this.userStates.set(user.telegram_id, STATE.WAITING_FOR_CUSTOM_REF);
    } else if (action === 'settings_wallet') {
      await this.bot.sendMessage(chatId, `💰 **Change Wallet**\n\nCurrent: \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`\n\nSend new address:`, { parse_mode: 'Markdown' });
      this.userStates.set(user.telegram_id, STATE.WAITING_FOR_WALLET);
    }
  }

  async _showUserStats(chatId, user) {
    const analytics = await this.db.getAnalytics(user.unique_id, 10);
    const total = await this.db.getTotalUsers();
    const url = user.custom_ref ? `${this.config.server.url}/?ref=${user.custom_ref}` : `${this.config.server.url}/?id=${user.unique_id}`;

    let msg = `📊 **Statistics**\n\n` +
      `🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`\n` +
      `💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`\n` +
      `🔗 **Website:** \`${url}\`\n` +
      `📅 **Member Since:** ${new Date(user.created_at).toLocaleDateString()}\n` +
      `👥 **Total Users:** ${total}\n\n📈 **Recent Activity:**`;

    if (analytics.length > 0) {
      analytics.slice(0, 3).forEach(a => {
        const date = new Date(a.created_at).toLocaleDateString();
        const action = a.action.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        msg += `\n📌 ${action} - ${date}`;
      });
    } else {
      msg += '\n📭 No recent activity';
    }

    await this.bot.sendMessage(chatId, msg, { parse_mode: 'Markdown', disable_web_page_preview: true });
  }

  async _showWebsiteInfo(chatId, user) {
    const url = user.custom_ref ? `${this.config.server.url}/?ref=${user.custom_ref}` : `${this.config.server.url}/?id=${user.unique_id}`;
    await this.bot.sendMessage(chatId,
      `🔗 **Your Website**\n\n🌐 **URL:** \`${url}\`\n\n` +
      `**How to use:**\n1. Visit your website URL\n2. Copy the bookmarklet\n3. Use it on nova.trade`,
      { parse_mode: 'Markdown', disable_web_page_preview: true }
    );
  }

  async _showSettings(chatId, user) {
    await this.bot.sendMessage(chatId,
      `⚙️ **Settings**\n\n🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`\n💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\``,
      { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [
        [{ text: '🎯 Change Referral', callback_data: 'settings_referral' }, { text: '💰 Change Wallet', callback_data: 'settings_wallet' }],
        [{ text: '🔙 Back to Menu', callback_data: 'back_to_menu' }],
      ] } }
    );
  }

  async _handleClaimAction(chatId, user) {
    const pending = await this.db.getPendingWithdrawal(user.unique_id);
    if (!pending) return this.bot.sendMessage(chatId, '💰 No pending claims.', { parse_mode: 'Markdown' });

    const s = this.config.splits;
    await this.bot.sendMessage(chatId,
      `💸 **Claim Available**\n\n` +
      `💰 **Your Share (${s.user * 100}%)**: ${(pending.amount * s.user).toFixed(4)} SOL\n` +
      `📊 **Total**: ${pending.amount} SOL\n📍 **To**: \`${user.wallet_address}\`\n\n⏳ Processing...`,
      { parse_mode: 'Markdown' }
    );

    this.pendingClaims.set(user.unique_id, {
      withdrawalId: pending.id, amount: pending.amount,
      fromWallet: pending.from_wallet, waitingForAddress: false,
      userWallet: user.wallet_address, timestamp: Date.now(),
    });

    setTimeout(async () => {
      try {
        await this.db.updateWithdrawalStatus(pending.id, 'completed', user.wallet_address);
        await this.bot.sendMessage(chatId,
          `✅ **Claim Successful!**\n\n💰 **Sent**: ${(pending.amount * s.user).toFixed(4)} SOL\n📍 **To**: \`${user.wallet_address}\``,
          { parse_mode: 'Markdown' }
        );
        this.pendingClaims.delete(user.unique_id);
      } catch (err) {
        console.error('Claim error:', err);
        await this.bot.sendMessage(chatId, '❌ Claim failed. Try again later.', { parse_mode: 'Markdown' });
      }
    }, 3000);
  }
}

module.exports = BotController;
