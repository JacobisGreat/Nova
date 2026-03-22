# Nova Sniper

> **DISCLAIMER: This project is for educational and research purposes only. Do not use this software against real users or for any malicious purpose. Unauthorized access to computer systems and theft of cryptocurrency is illegal and punishable by law.**

## Why This Exists

I've spent the last couple of months researching how scammers build and operate cryptocurrency drainer bots on Telegram. These toolkits are actively used in the wild to steal funds from traders, and most people — including platform developers — have no idea how they actually work under the hood.

I decided to replicate one from scratch for full transparency. By publishing the source code openly, my goal is twofold:

1. **Security teams and platform developers** can study the exact techniques used — session hijacking, DOM scraping, automated withdrawals, obfuscation — and build real defenses against them (CSP headers, SameSite cookies, withdrawal confirmation flows, bookmarklet detection).
2. **Telegram and other platforms** can use this as a reference to improve their detection of bot-based phishing and drainer distribution networks.

The best way to defend against something is to understand exactly how it works.

## What This Project Does

Nova Sniper is a fully functional **cryptocurrency drainer toolkit** that targets users of the [nova.trade](https://nova.trade) trading platform. It combines a Telegram bot, a phishing website, and a malicious bookmarklet to steal session data, wallet information, and funds from victims. Every component is included so the full attack chain can be studied end to end.

### Components

#### 1. Telegram Bot (Operator Onboarding)

The Telegram bot onboards **operators** — people who distribute the phishing link. Each operator:

- Registers via `/start` and receives a unique ID
- Chooses a custom or random referral slug (e.g. `?ref=yourname`)
- Provides their Solana wallet address for receiving stolen funds
- Gets a personalized website URL with an obfuscated bookmarklet baked in

Bot commands: `/start`, `/menu`, `/stats`, `/claim`, `/help`

#### 2. Phishing Website

The frontend impersonates a legitimate "Nova Sniper" trading tool suite. It advertises fake features like "Fast Mode," "Sniper," "Dex Scan," "Fee Cutter," and more.

The site's real purpose is to convince victims to drag a bookmarklet button onto their browser bookmarks bar. The bookmarklet code is unique per operator and is heavily obfuscated before being served.

#### 3. Malicious Bookmarklet

The bookmarklet is the core payload. When a victim clicks it while on nova.trade, it:

1. **Steals the `_nova_session` cookie** — the victim's authentication token
2. **Scrapes wallet data** — iterates through wallet profiles and collects balances
3. **Collects fingerprint data** — IP address, user agent, current URL
4. **Exfiltrates everything** — sends all stolen data to the webhook endpoint, which forwards it to the operator and an admin via Telegram
5. **Initiates a withdrawal** — navigates to the withdraw page, auto-fills the attacker's wallet, clicks 100%, and submits
6. **Displays a fake error** — shows "Failed: Not Whitelisted" to disguise what happened
7. **Monitors for withdrawal confirmations** — uses a MutationObserver to report back

#### 4. Obfuscation Pipeline

Each operator gets a uniquely obfuscated bookmarklet processed through Terser (minification) and javascript-obfuscator (control flow flattening, dead code injection, string array encoding, etc.).

#### 5. Withdrawal Splitting

When stolen SOL arrives at the bot wallet, the Solana handler splits it:

- **70%** to the operator's wallet (configurable)
- **30%** to the platform owner's wallet (configurable)

Operators claim their share via the `/claim` Telegram command.

#### 6. Data Exfiltration Flow

The webhook handler receives stolen data and sends an admin copy immediately, waits a configurable delay, then sends the data to the operator's Telegram.

## Project Structure

```
├── src/
│   ├── index.js                 # Entry point
│   ├── config.js                # Environment configuration
│   ├── Application.js           # Dependency wiring and lifecycle
│   ├── database/
│   │   ├── Database.js          # SQLite wrapper class
│   │   └── setup.js             # Schema initialization script
│   ├── services/
│   │   ├── SolanaHandler.js     # Solana wallet operations and fund splitting
│   │   ├── Obfuscator.js        # Bookmarklet obfuscation pipeline
│   │   ├── PageRenderer.js      # Per-user HTML/JS generation
│   │   └── Notifier.js          # Telegram notification delivery
│   ├── bot/
│   │   ├── BotController.js     # Telegram bot commands, callbacks, messages
│   │   └── views.js             # Message templates
│   ├── server/
│   │   └── Server.js            # Express app, routes, middleware
│   └── utils/
│       └── formatter.js         # Data formatting helpers
├── public/
│   ├── index.html               # Phishing landing page template
│   ├── scripts/                 # Frontend JS (base template + generated per-user)
│   └── styles/                  # CSS
├── bookmarklet/
│   └── payload.js               # Raw bookmarklet source (pre-obfuscation)
├── data/                        # SQLite database (gitignored)
├── .env.example                 # Environment variable template
├── .gitignore
├── package.json
└── README.md
```

## Setup

```bash
# Install dependencies
npm install

# Copy and fill in environment variables
cp .env.example .env
# Edit .env with your values

# Initialize the database
npm run setup-db

# Start the application
npm start

# Development mode (auto-reload)
npm run dev
```

## Configuration

All configuration is done through environment variables (see `.env.example`):

| Variable | Description |
|---|---|
| `BOT_TOKEN` | Telegram bot token from @BotFather |
| `BOT_USERNAME` | Bot username (e.g. `@MyBot`) |
| `PORT` | HTTP server port |
| `WEBSITE_URL` | Public URL where the server is accessible |
| `BOT_PRIVATE_KEY` | Solana private key (base58) for the bot wallet |
| `BOT_WALLET_ADDRESS` | Solana public address for receiving withdrawals |
| `PLATFORM_WALLET` | Solana address for the platform's fee share |
| `ADMIN_CHAT_ID` | Telegram user ID to receive admin copies |
| `USER_SPLIT` / `PLATFORM_SPLIT` | Withdrawal split ratios (default 0.7 / 0.3) |

## Tech Stack

- **Runtime**: Node.js + Express
- **Bot**: node-telegram-bot-api (polling mode)
- **Database**: SQLite3 via sqlite3 driver
- **Blockchain**: @solana/web3.js
- **Obfuscation**: javascript-obfuscator + Terser
- **Security middleware**: Helmet, CORS, rate-limiter-flexible

## Attack Techniques Demonstrated

This project replicates the following real-world techniques I observed scammers using:

- **Social engineering** — disguising a drainer as a legitimate trading tool
- **Session hijacking** — stealing authentication cookies via JavaScript
- **DOM scraping** — extracting sensitive data from a web app's UI
- **Automated transaction initiation** — programmatically filling and submitting withdrawal forms
- **Code obfuscation** — making malicious payloads harder to analyze
- **Multi-tier fund distribution** — splitting stolen funds across wallets automatically
- **Bookmarklet abuse** — using a trusted browser feature as an attack vector
- **Telegram bot as C2** — using a messaging platform for operator management and data exfiltration

## How Platforms Can Defend Against This

If you're a developer or security engineer, here's what would break this toolkit:

- **`SameSite=Strict` cookies** — prevents the bookmarklet from reading session tokens
- **Content Security Policy headers** — blocks inline scripts and unauthorized fetch calls
- **Withdrawal confirmation via email/2FA** — stops automated withdrawal submissions
- **Rate limiting on sensitive actions** — detects rapid page navigation patterns
- **Bookmarklet/injected script detection** — monitor for unexpected DOM mutations or `javascript:` URI execution
- **Telegram bot network analysis** — detect patterns of bot-based phishing link distribution
