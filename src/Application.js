const Database = require('./database/Database');
const SolanaHandler = require('./services/SolanaHandler');
const Obfuscator = require('./services/Obfuscator');
const PageRenderer = require('./services/PageRenderer');
const Notifier = require('./services/Notifier');
const BotController = require('./bot/BotController');
const Server = require('./server/Server');

class Application {
  constructor(config) {
    this.config = config;
    this.db = new Database(config.database.path);
    this.solana = new SolanaHandler(config);
    this.obfuscator = new Obfuscator(config);
    this.pageRenderer = new PageRenderer(config, this.obfuscator);
    this.notifier = new Notifier(config);
    this.bot = new BotController(config, this.db, this.solana, this.notifier);
    this.server = new Server(config, this.db, this.solana, this.pageRenderer, this.notifier);
  }

  async start() {
    if (!this.config.bot.token) {
      console.error('BOT_TOKEN is required in .env');
      process.exit(1);
    }

    await this.bot.start();
    await this.server.start();

    process.on('SIGINT', () => this.shutdown());
    process.on('SIGTERM', () => this.shutdown());

    console.log('Application started successfully.');
  }

  async shutdown() {
    console.log('Shutting down...');
    try {
      await this.bot.stop();
      await this.db.close();
    } catch (err) {
      console.error('Shutdown error:', err);
    }
    process.exit(0);
  }
}

module.exports = Application;
