require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');

const BOT_TOKEN = process.env.BOT_TOKEN;
console.log('🤖 Bot token exists:', !!BOT_TOKEN);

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
  console.log('✅ Polling started');
}).catch((error) => {
  console.log('⚠️ Webhook deletion failed:', error.message);
  bot.startPolling({
    restart: true
  });
  console.log('✅ Polling started');
});

// Test command
bot.onText(/\/simpletest/, (msg) => {
  console.log('📨 Simple test command received from:', msg.from.id);
  
  const inlineKeyboard = {
    inline_keyboard: [
      [
        { text: '✅ Click Me', callback_data: 'simple_test' }
      ]
    ]
  };
  
  bot.sendMessage(msg.chat.id, '🧪 **Simple Test**\n\nClick the button:', { 
    parse_mode: 'Markdown',
    reply_markup: inlineKeyboard
  });
});

// Callback handler
bot.on('callback_query', (callbackQuery) => {
  console.log('🔘 CALLBACK RECEIVED:', callbackQuery.data, 'from:', callbackQuery.from.id);
  
  // Answer callback immediately
  bot.answerCallbackQuery(callbackQuery.id, 'Button clicked!', true);
  
  // Send response
  bot.sendMessage(callbackQuery.message.chat.id, '✅ **SUCCESS!** Button callback worked!');
});

// Log all updates for debugging
bot.on('message', (msg) => {
  console.log('📨 Message:', msg.text, 'from:', msg.from.id, 'chat type:', msg.chat.type);
});

bot.on('polling_error', (error) => {
  console.error('❌ Polling error:', error);
});

console.log('🚀 Minimal test bot started. Send /simpletest to test buttons.'); 