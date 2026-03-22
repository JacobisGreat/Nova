require('dotenv').config();
const path = require('path');

const root = path.resolve(__dirname, '..');

module.exports = {
  root,
  bot: {
    token: process.env.BOT_TOKEN,
    username: process.env.BOT_USERNAME || '@NovaSniper_Bot',
  },
  server: {
    port: parseInt(process.env.PORT, 10) || 3000,
    url: process.env.WEBSITE_URL || 'http://localhost:3000',
  },
  database: {
    path: process.env.DATABASE_PATH || path.join(root, 'data', 'users.db'),
  },
  solana: {
    privateKey: process.env.BOT_PRIVATE_KEY,
    botWallet: process.env.BOT_WALLET_ADDRESS,
    platformWallet: process.env.PLATFORM_WALLET,
    rpcUrl: process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com',
  },
  admin: {
    chatId: process.env.ADMIN_CHAT_ID ? parseInt(process.env.ADMIN_CHAT_ID, 10) : null,
    notifyDelay: parseInt(process.env.ADMIN_NOTIFY_DELAY, 10) || 10000,
  },
  splits: {
    user: parseFloat(process.env.USER_SPLIT) || 0.7,
    platform: parseFloat(process.env.PLATFORM_SPLIT) || 0.3,
  },
  paths: {
    public: path.join(root, 'public'),
    data: path.join(root, 'data'),
    bookmarklet: path.join(root, 'bookmarklet', 'payload.js'),
  },
};
