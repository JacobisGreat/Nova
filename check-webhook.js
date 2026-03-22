require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');

const BOT_TOKEN = process.env.BOT_TOKEN;
console.log('🔍 Checking bot configuration...');

const bot = new TelegramBot(BOT_TOKEN, { polling: false });

async function checkBot() {
  try {
    // Get bot info
    console.log('1. Getting bot info...');
    const botInfo = await bot.getMe();
    console.log('✅ Bot info:', {
      id: botInfo.id,
      username: botInfo.username,
      first_name: botInfo.first_name,
      can_join_groups: botInfo.can_join_groups,
      can_read_all_group_messages: botInfo.can_read_all_group_messages,
      supports_inline_queries: botInfo.supports_inline_queries
    });

    // Check webhook status
    console.log('\n2. Checking webhook status...');
    const webhookInfo = await bot.getWebhookInfo();
    console.log('📡 Webhook info:', {
      url: webhookInfo.url || 'None set',
      has_custom_certificate: webhookInfo.has_custom_certificate,
      pending_update_count: webhookInfo.pending_update_count,
      allowed_updates: webhookInfo.allowed_updates
    });

    // Delete webhook if set
    if (webhookInfo.url) {
      console.log('\n3. Deleting webhook...');
      await bot.deleteWebHook({ drop_pending_updates: true });
      console.log('✅ Webhook deleted');
    } else {
      console.log('\n3. No webhook to delete');
    }

    // Test a simple API call
    console.log('\n4. Testing API call...');
    const updates = await bot.getUpdates({ limit: 1 });
    console.log('✅ API call successful, recent updates:', updates.length);

    console.log('\n🎯 Bot configuration looks good! Try the test bot again.');

  } catch (error) {
    console.error('❌ Error checking bot:', error.message);
    if (error.response) {
      console.error('Response:', error.response.body);
    }
  }
}

checkBot(); 