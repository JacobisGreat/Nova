# 🚀 Nova Sniper Telegram Bot System

A complete Telegram bot system that generates unique Nova Sniper trading tool websites with personalized bookmarklets and custom reference URLs.

## 🌟 Features

- **Telegram Bot Integration**: Users interact with your bot to get unique URLs
- **Personalized Websites**: Each user gets their own Nova Sniper website
- **Custom Bookmarklets**: Each user gets a personalized bookmarklet with their unique ID
- **Custom Reference URLs**: Users can set custom names like `?ref=yourname`
- **Analytics**: Track user activity and website visits
- **Database**: SQLite database for user management
- **API Endpoints**: RESTful API for stats and user data

## 📋 Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- Telegram Bot Token (from @BotFather)

## 🛠️ Setup Instructions

### Step 1: Create a Telegram Bot

1. Open Telegram and message [@BotFather](https://t.me/BotFather)
2. Send `/newbot` command
3. Follow prompts to name your bot (e.g., `Nova Sniper Bot`)
4. Choose a username (e.g., `@NovaSniper_Bot`)
5. Copy the API token you receive

### Step 2: Clone and Install

```bash
# Clone the repository
git clone <your-repo-url>
cd nova-sniper-telegram-bot

# Install dependencies
npm install
```

### Step 3: Environment Configuration

1. Copy the example environment file:
```bash
cp env.example .env
```

2. Edit `.env` with your configuration:
```env
# Telegram Bot Configuration
BOT_TOKEN=your_bot_token_here
BOT_USERNAME=@YourBotName

# Server Configuration
PORT=3000
NODE_ENV=development

# Database Configuration
DATABASE_PATH=./database/users.db

# Website Configuration
WEBSITE_URL=http://localhost:3000
TEMPLATE_PATH=./template

# Security
JWT_SECRET=your_jwt_secret_here
```

### Step 4: Database Setup

```bash
# Initialize the database
npm run setup-db
```

### Step 5: Test the System

```bash
# Run all tests
npm test

# Test database only
npm test -- --db-only

# Test bookmarklet generation only
npm test -- --bookmarklet-only

# Test custom reference validation
npm test -- --validation-only
```

### Step 6: Start the Services

**Option 1: Development (separate terminals)**
```bash
# Terminal 1: Start the web server
npm run serve

# Terminal 2: Start the Telegram bot
npm start
```

**Option 2: Production**
```bash
# Start both services (you'll need a process manager like PM2)
npm run serve &
npm start
```

## 🔧 Usage

### For Users

1. **Start the Bot**: Users message your bot on Telegram
2. **Get Unique URL**: Bot generates a personalized Nova Sniper website
3. **Set Custom Reference**: Users can customize their URL with `/setref yourname`
4. **Use Bookmarklet**: Users get a custom bookmarklet for Nova trading platform

### Bot Commands

- `/start` - Get your unique Nova Sniper website
- `/setref <name>` - Set your custom reference name (e.g., `/setref myname`)
- `/stats` - View website statistics
- `/help` - Show help message

### URL Structure

- **Custom Reference URLs**: `http://localhost:3000/?ref=yourname`
- **Unique ID URLs**: `http://localhost:3000/?id=unique-id` (fallback)
- **Landing Page**: `http://localhost:3000/landing`

## 🌐 API Endpoints

### Public Endpoints

- `GET /` - Main route (handles custom ref and unique ID URLs)
- `GET /landing` - Landing page for non-users
- `GET /health` - Health check

### API Endpoints

- `GET /api/stats` - Global statistics
- `GET /api/user/:uniqueId/stats` - User-specific statistics

### Example API Response

```json
{
  "totalUsers": 150,
  "recentUsers": [
    {
      "username": "cryptotrader",
      "custom_ref": "trader123",
      "created_at": "2024-01-15T10:30:00Z"
    }
  ]
}
```

## 🗄️ Database Schema

### Users Table
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id BIGINT UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  unique_id TEXT UNIQUE NOT NULL,
  custom_ref TEXT UNIQUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
  is_active BOOLEAN DEFAULT 1
);
```

### Analytics Table
```sql
CREATE TABLE analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  data TEXT,
  ip_address TEXT,
  user_agent TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (unique_id)
);
```

## 🔖 Bookmarklet System

The system automatically generates personalized bookmarklets for each user:

```javascript
// Example generated bookmarklet
javascript:(function(){
  var userId='user-unique-id-here';
  var script=document.createElement('script');
  script.src='https://your-cdn.com/nova-sniper.js?user='+userId;
  document.head.appendChild(script);
  console.log('Nova Sniper activated for user: '+userId);
})();
```

### Customizing Bookmarklets

Edit the `generateBookmarklet()` function in `server.js` to customize the bookmarklet behavior:

```javascript
function generateBookmarklet(uniqueId) {
  return `javascript:(function(){
    // Your custom bookmarklet code here
    var userId='${uniqueId}';
    // Add your Nova Sniper functionality
  })();`;
}
```

## 🎯 Custom Reference System

Users can set custom reference names for their URLs:

### Rules for Custom References
- 3-20 characters long
- Letters, numbers, and underscores only
- Must be unique across all users
- Automatically converted to lowercase

### Examples
- ✅ Valid: `myname`, `crypto_trader`, `user123`, `nova_fan`
- ❌ Invalid: `ab` (too short), `invalid-name` (hyphen), `has spaces`

### Setting Custom References
```bash
# In Telegram bot
/setref myname
# Results in: http://localhost:3000/?ref=myname
```

## 📊 Analytics & Tracking

The system tracks:
- User registrations
- Website visits (by custom ref or unique ID)
- Custom reference changes
- Bot interactions
- Custom events

Access analytics via:
- Database queries
- API endpoints
- Bot commands

## 🚀 Deployment

### Local Development
```bash
npm run dev        # Start bot with nodemon
npm run dev-serve  # Start server with nodemon
```

### Production Deployment

1. **Environment Variables**: Set production values in `.env`
2. **Database**: Ensure database directory is writable
3. **Process Manager**: Use PM2 or similar for production
4. **Reverse Proxy**: Use nginx for SSL and domain routing
5. **Monitoring**: Set up logging and monitoring

### Example PM2 Configuration

```json
{
  "apps": [
    {
      "name": "nova-sniper-bot",
      "script": "telegram-bot.js",
      "env": {
        "NODE_ENV": "production"
      }
    },
    {
      "name": "nova-sniper-server",
      "script": "server.js",
      "env": {
        "NODE_ENV": "production"
      }
    }
  ]
}
```

## 🔧 Customization

### Adding New Bot Commands

Edit `telegram-bot.js`:

```javascript
bot.onText(/\/newcommand/, async (msg) => {
  const chatId = msg.chat.id;
  // Your command logic here
  await bot.sendMessage(chatId, 'Response message');
});
```

### Custom Website Features

1. Modify `index.html` for UI changes
2. Edit `server.js` for backend logic
3. Update database schema if needed
4. Add new API endpoints as required

## 🐛 Troubleshooting

### Common Issues

1. **Bot not responding**: Check BOT_TOKEN in .env
2. **Database errors**: Run `npm run setup-db`
3. **Port conflicts**: Change PORT in .env
4. **Custom ref not working**: Check if reference name follows rules

### Debug Mode

Enable debug logging:
```bash
DEBUG=* npm start
```

### Logs

Check logs for errors:
- Bot logs: Console output from `npm start`
- Server logs: Console output from `npm run serve`
- Database logs: Check database connection messages

## 📝 License

MIT License - see LICENSE file for details.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📞 Support

For support and questions:
- Create an issue on GitHub
- Contact the development team
- Check the troubleshooting section

---

**Built with ❤️ for the Nova Sniper community** 