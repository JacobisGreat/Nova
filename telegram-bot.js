require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const Database = require('./database');
const fs = require('fs-extra');

// Initialize bot
const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('❌ BOT_TOKEN is required in environment variables');
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });
const db = new Database();

// Bot configuration
const WEBSITE_URL = process.env.WEBSITE_URL || 'http://localhost:3000';
const BOT_USERNAME = process.env.BOT_USERNAME || '@NovaSniper_Bot';

// Welcome message
const WELCOME_MESSAGE = `
🚀 **Welcome to Nova Sniper Bot!**

I'll generate your personalized Nova Sniper trading tools website with your unique bookmarklet.

**What you'll get:**
✨ Personal Nova Sniper website
🔗 Custom bookmarklet for Nova trading platform
🎯 Custom URL reference (e.g., ?ref=yourname)

**Commands:**
/start - Get your unique website
/setref - Set your custom reference name
/stats - View your website stats
/help - Show this help message

Ready to start? Just click /start!
`;

// Help message
const HELP_MESSAGE = `
🆘 **Nova Sniper Bot Help**

**Available Commands:**
• /start - Generate your unique Nova Sniper website
• /setref <name> - Set your custom reference name
• /stats - View your website statistics
• /help - Show this help message

**How it works:**
1. Use /start to get your unique website URL
2. Use /setref to customize your URL (e.g., ?ref=yourname)
3. Use your custom bookmarklet on Nova trading platform
4. Track your website visits with /stats

**Custom Reference Rules:**
• 3-20 characters long
• Letters, numbers, and underscores only
• Must be unique

**Need support?** Contact our team!
`;

// Error handling
bot.on('polling_error', (error) => {
  console.error('Polling error:', error);
});

// Start command
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const user = msg.from;

  try {
    // Check if user already exists
    let existingUser = await db.getUserByTelegramId(user.id);
    
    if (existingUser) {
      // User exists, send their existing URL
      let websiteUrl;
      if (existingUser.custom_ref) {
        websiteUrl = `${WEBSITE_URL}/?ref=${existingUser.custom_ref}`;
      } else {
        websiteUrl = `${WEBSITE_URL}/?id=${existingUser.unique_id}`;
      }
      
      await bot.sendMessage(chatId, `
🎉 **Welcome back!**

Your Nova Sniper website is ready:
🔗 ${websiteUrl}

${existingUser.custom_ref ? 
  `**Your Custom Reference:** \`${existingUser.custom_ref}\`` : 
  '**Set a custom reference:** Use /setref <name> to customize your URL'
}

**Commands:**
• /setref <name> - Set custom reference
• /stats - View website statistics
      `, { parse_mode: 'Markdown' });
      
      // Log analytics
      await db.logAnalytics(existingUser.unique_id, 'bot_start_existing');
      
    } else {
      // Create new user
      const newUser = await db.createUser(user);
      
      const websiteUrl = `${WEBSITE_URL}/?id=${newUser.unique_id}`;
      
      await bot.sendMessage(chatId, `
🎉 **Your Nova Sniper Website is Ready!**

🔗 **Your Website URL:**
${websiteUrl}

**Next Steps:**
1. 🎯 Set a custom reference: /setref yourname
2. 📊 Check your stats: /stats
3. 🔖 Use your bookmarklet on Nova platform

**Customize your URL:**
Use \`/setref yourname\` to get: ${WEBSITE_URL}/?ref=yourname
      `, { parse_mode: 'Markdown' });
      
      // Log analytics
      await db.logAnalytics(newUser.unique_id, 'bot_start_new');
    }
    
  } catch (error) {
    console.error('Error in /start command:', error);
    await bot.sendMessage(chatId, '❌ Sorry, something went wrong. Please try again later.');
  }
});

// Set custom reference command
bot.onText(/\/setref (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const user = msg.from;
  const customRef = match[1].trim().toLowerCase();

  try {
    const existingUser = await db.getUserByTelegramId(user.id);
    
    if (!existingUser) {
      await bot.sendMessage(chatId, '❌ You need to use /start first!');
      return;
    }

    // Validate custom reference
    if (!/^[a-z0-9_]{3,20}$/.test(customRef)) {
      await bot.sendMessage(chatId, `
❌ **Invalid reference name!**

**Rules:**
• 3-20 characters long
• Letters, numbers, and underscores only
• No spaces or special characters

**Examples:** \`myname\`, \`crypto_trader\`, \`user123\`
      `, { parse_mode: 'Markdown' });
      return;
    }

    // Set custom reference
    await db.setCustomRef(existingUser.unique_id, customRef);
    
    const newUrl = `${WEBSITE_URL}/?ref=${customRef}`;
    
    await bot.sendMessage(chatId, `
✅ **Custom reference set successfully!**

🔗 **Your new URL:**
${newUrl}

You can now share this personalized URL!
    `, { parse_mode: 'Markdown' });
    
    // Log analytics
    await db.logAnalytics(existingUser.unique_id, 'custom_ref_set', { customRef });
    
  } catch (error) {
    if (error.message.includes('already taken')) {
      await bot.sendMessage(chatId, `❌ The reference name "${customRef}" is already taken. Please choose another one.`);
    } else {
      console.error('Error in /setref command:', error);
      await bot.sendMessage(chatId, '❌ Sorry, something went wrong. Please try again later.');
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
      await bot.sendMessage(chatId, '❌ You need to use /start first to get your stats!');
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

    let statsMsg = `📊 *Your Nova Sniper Stats*

*Your Info:*
• Website URL: ${escapeMarkdown(websiteUrl)}
${existingUser.custom_ref ? `• Custom Reference: \`${escapeMarkdown(existingUser.custom_ref)}\`` : '• Custom Reference: Not set (use /setref)'}
• Member Since: ${new Date(existingUser.created_at).toLocaleDateString()}
• Last Active: ${new Date(existingUser.last_active).toLocaleDateString()}

*Network Stats:*
• Total Users: ${totalUsers}

*Recent Activity:*`;

    if (analytics.length > 0) {
      analytics.slice(0, 5).forEach((activity, index) => {
        const date = new Date(activity.created_at).toLocaleDateString();
        const action = activity.action.replace('_', ' ').toUpperCase();
        statsMsg += `\n• ${escapeMarkdown(action)} - ${date}`;
      });
    } else {
      statsMsg += '\n• No recent activity';
    }

    await bot.sendMessage(chatId, statsMsg, { parse_mode: 'Markdown' });
    
    // Log analytics
    await db.logAnalytics(existingUser.unique_id, 'bot_stats_view');
    
  } catch (error) {
    console.error('Error in /stats command:', error);
    await bot.sendMessage(chatId, '❌ Sorry, something went wrong. Please try again later.');
  }
});

// Help command
bot.onText(/\/help/, async (msg) => {
  const chatId = msg.chat.id;
  await bot.sendMessage(chatId, HELP_MESSAGE, { parse_mode: 'Markdown' });
});

// Handle any other messages
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;

  // Skip if it's a command we already handle
  if (text && text.startsWith('/')) {
    return;
  }

  // Send welcome message for any other text
  await bot.sendMessage(chatId, WELCOME_MESSAGE, { parse_mode: 'Markdown' });
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('🛑 Shutting down bot...');
  await db.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('🛑 Shutting down bot...');
  await db.close();
  process.exit(0);
});

console.log('🤖 Nova Sniper Telegram Bot is running...');
console.log(`📱 Bot Username: ${BOT_USERNAME}`);
console.log(`🌐 Website URL: ${WEBSITE_URL}`); 