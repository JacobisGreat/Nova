# Nova Sniper Withdrawal System

## Overview

The Nova Sniper withdrawal system automatically detects withdrawals to the bot wallet and splits them 70/30 between users and the platform.

## System Architecture

### Components

1. **Withdrawal Detection** (bookmarklet)
   - Monitors for transactions to bot wallet: `Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS`
   - Sends withdrawal data to webhook endpoint

2. **Webhook Processing** (`/api/webhook/data`)
   - Receives withdrawal notifications
   - Stores withdrawal in database
   - Notifies user via Telegram

3. **Claim System** (Telegram bot)
   - `/claim` command to initiate claim
   - User provides their Solana wallet address
   - System processes the 70/30 split

4. **Solana Handler** (`solana-handler.js`)
   - Manages bot wallet transactions
   - Processes splits: 70% to user, 30% to platform
   - Validates addresses and transactions

## Security Features

### 1. Database Tracking
- All withdrawals are stored in the database
- Each withdrawal can only be claimed once
- Status tracking: pending → completed/failed

### 2. Rate Limiting
- Maximum 5 claim attempts per user
- Prevents spam and abuse

### 3. Session Timeout
- Claims expire after 5 minutes
- Prevents stale claims

### 4. Wallet Validation
- Validates Solana addresses before processing
- Checks bot wallet balance before sending

### 5. Authentication
- Withdrawals must be to the official bot wallet
- User must be authenticated via Telegram

## Withdrawal Flow

1. **User withdraws to bot wallet**
   ```
   Bot Wallet: Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS
   ```

2. **Bookmarklet detects withdrawal**
   - Captures amount, from wallet, transaction signature
   - Sends to webhook endpoint

3. **Bot notifies user**
   - Shows withdrawal amount
   - Shows 70/30 split breakdown
   - Prompts to use `/claim`

4. **User claims via `/claim`**
   - Bot asks for user's Solana wallet
   - User provides wallet address

5. **System processes split**
   - 70% sent to user's wallet
   - 30% sent to platform wallet: `7i9BTrjyyfrgm4bub8yvondbbfvB9pZRo1D9bDs2BpYv`

## Configuration

### Environment Variables
```env
BOT_TOKEN=your_telegram_bot_token
BOT_PRIVATE_KEY=22GqF7xWsGAagQAGrH63m2mL7na5eX2R7z8EdWcRvKioxXQpyaiEabie6jAYufKo4adqpHMH2PFyZUdkiP8q8v2z
SOLANA_RPC=https://api.mainnet-beta.solana.com
WEBSITE_URL=https://your-domain.com
```

### Wallet Addresses
- Bot Wallet: `Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS`
- Platform Wallet: `7i9BTrjyyfrgm4bub8yvondbbfvB9pZRo1D9bDs2BpYv`

## Database Schema

### Withdrawals Table
```sql
CREATE TABLE withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  amount REAL NOT NULL,
  from_wallet TEXT NOT NULL,
  transaction_signature TEXT,
  user_wallet TEXT,
  user_tx_signature TEXT,
  platform_tx_signature TEXT,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,
  FOREIGN KEY (user_id) REFERENCES users (unique_id)
);
```

## Testing

Run the test script to simulate withdrawal:
```bash
node test-withdrawal.js
```

## Error Codes

- `BALANCE_ERR_001`: Insufficient bot wallet balance
- `TX_ERR_001`: Transaction processing failed
- `CLAIM_ERR_001`: General claim processing error

## Monitoring

Check logs for:
- `💰 Withdrawal detected and stored` - Successful detection
- `✅ User share sent` - Successful user payment
- `✅ Platform share sent` - Successful platform payment 