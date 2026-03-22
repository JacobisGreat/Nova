# AWS Deployment Guide (Without GitHub) + Namecheap Domain Setup

## 🚀 Quick Overview
Deploy Nova Sniper to AWS EC2/Lightsail without GitHub and connect your novasniper.org domain.

## Option 1: AWS EC2 (Recommended)

### Step 1: Launch EC2 Instance
1. **AWS Console** → EC2 → Launch Instance
2. **Settings:**
   - Name: `novasniper-server`
   - AMI: Ubuntu Server 22.04 LTS
   - Instance type: `t2.micro` (free tier)
   - Key pair: Create new → Download `.pem` file (SAVE THIS!)
   - Security group settings:
     - SSH (22) - My IP only
     - HTTP (80) - Anywhere
     - HTTPS (443) - Anywhere
     - Custom TCP (3000) - Anywhere

3. **Launch** and note your Public IP (e.g., `54.123.45.67`)

### Step 2: Connect to Your Server
```bash
# On your Mac terminal
chmod 400 ~/Downloads/your-key-name.pem
ssh -i ~/Downloads/your-key-name.pem ubuntu@54.123.45.67
```

### Step 3: Server Setup
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install required packages
sudo apt install -y nginx sqlite3 certbot python3-certbot-nginx zip unzip

# Install PM2
sudo npm install -g pm2

# Create app directory
mkdir -p ~/novasniper
cd ~/novasniper
```

### Step 4: Upload Your Code (Without GitHub)

**Option A: Using SCP (Secure Copy)**
```bash
# From your Mac terminal (NOT SSH session)
# First, create a zip of your project
cd /Users/jacob/Downloads/red
zip -r novasniper.zip . -x "node_modules/*" ".git/*" ".env"

# Upload to server
scp -i ~/Downloads/your-key-name.pem novasniper.zip ubuntu@54.123.45.67:~/novasniper/

# Back in SSH session
cd ~/novasniper
unzip novasniper.zip
rm novasniper.zip
```

**Option B: Using FileZilla (GUI)**
1. Download FileZilla
2. Site Manager → New Site
   - Protocol: SFTP
   - Host: Your EC2 IP
   - User: ubuntu
   - Key file: Browse to your .pem file
3. Connect and drag files to `/home/ubuntu/novasniper`

### Step 5: Configure Application
```bash
# Install dependencies
npm install

# Create .env file
nano .env
```

Add to .env:
```
BOT_TOKEN=your_telegram_bot_token
BOT_USERNAME=@YourBotUsername
WEBSITE_URL=https://novasniper.org
PORT=3000
```

Save: `Ctrl+X`, then `Y`, then `Enter`

### Step 6: Initialize Database
```bash
node setup-database.js
```

### Step 7: Update Webhook URLs
```bash
# Update the ngrok URL to your domain
sed -i 's/stirred-recently-urchin\.ngrok-free\.app/novasniper.org/g' server.js telegram-bot.js script.js
```

### Step 8: Start Application with PM2
```bash
# Start server
pm2 start server.js --name nova-server

# Start bot
pm2 start telegram-bot.js --name nova-bot

# Save PM2 config
pm2 save
pm2 startup
# Run the command it shows you
```

### Step 9: Configure Nginx
```bash
sudo nano /etc/nginx/sites-available/novasniper
```

Add this configuration:
```nginx
server {
    listen 80;
    server_name novasniper.org www.novasniper.org;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/novasniper /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

## 🌐 Namecheap Domain Setup

### Step 1: Get Your EC2 Elastic IP
1. AWS Console → EC2 → Elastic IPs
2. Allocate Elastic IP
3. Associate with your instance
4. Note the Elastic IP (e.g., `54.123.45.67`)

### Step 2: Configure Namecheap DNS
1. Login to Namecheap
2. Domain List → Manage (next to novasniper.org)
3. Advanced DNS tab
4. **Delete** all existing records
5. **Add these records:**

| Type | Host | Value | TTL |
|------|------|-------|-----|
| A | @ | 54.123.45.67 | Automatic |
| A | www | 54.123.45.67 | Automatic |

6. Save all changes

### Step 3: Wait for DNS Propagation
- Usually takes 15-30 minutes
- Test with: `ping novasniper.org`

### Step 4: Setup SSL Certificate
```bash
# Once domain is pointing to your server
sudo certbot --nginx -d novasniper.org -d www.novasniper.org

# Follow prompts:
# - Enter email
# - Agree to terms
# - Select "2" to redirect HTTP to HTTPS
```

## 🔧 Maintenance Commands

### View Logs
```bash
# Application logs
pm2 logs nova-server
pm2 logs nova-bot

# All PM2 processes
pm2 status

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

### Update Code
```bash
# Create new zip on your Mac
cd /Users/jacob/Downloads/red
zip -r novasniper-update.zip . -x "node_modules/*" ".git/*" ".env" "database/*"

# Upload
scp -i ~/Downloads/your-key-name.pem novasniper-update.zip ubuntu@54.123.45.67:~/

# On server
cd ~/novasniper
unzip ~/novasniper-update.zip
pm2 restart all
```

### Backup Database
```bash
# Create backup
cp ~/novasniper/database/users.db ~/novasniper/database/users-backup-$(date +%Y%m%d).db

# Download to your Mac
scp -i ~/Downloads/your-key-name.pem ubuntu@54.123.45.67:~/novasniper/database/users.db ~/Desktop/users-backup.db
```

## 💰 AWS Costs
- **EC2 t2.micro**: Free for 1 year, then ~$8.50/month
- **Elastic IP**: Free when attached to running instance
- **Data Transfer**: First 100GB/month free
- **Domain**: Already paid via Namecheap

## 🚨 Security Checklist
- [ ] Changed default SSH port (optional)
- [ ] Firewall configured (ufw)
- [ ] Regular backups scheduled
- [ ] SSL certificate auto-renewal enabled
- [ ] PM2 monitoring enabled

## 🆘 Troubleshooting

### Domain Not Working
```bash
# Check DNS propagation
nslookup novasniper.org
dig novasniper.org

# Check Nginx
sudo nginx -t
sudo systemctl status nginx
```

### 502 Bad Gateway
```bash
# Check if app is running
pm2 status
pm2 restart all

# Check port 3000
sudo lsof -i :3000
```

### SSL Issues
```bash
# Renew certificate manually
sudo certbot renew --dry-run
sudo certbot renew
```

## Option 2: AWS Lightsail (Simpler Alternative)

### Benefits over EC2:
- Fixed pricing: $3.50/month
- Built-in static IP
- Simpler dashboard
- Easy snapshots

### Quick Setup:
1. AWS Lightsail Console
2. Create instance → Ubuntu 22.04
3. $3.50/month plan
4. Download SSH key
5. Follow same steps as EC2 above

### Lightsail-Specific DNS:
1. Networking → Create static IP
2. Attach to instance
3. Use this IP in Namecheap DNS

## 📱 Final Steps

1. **Test your site**: https://novasniper.org
2. **Test webhook**: https://novasniper.org/api/webhook/data
3. **Test bot commands** in Telegram
4. **Monitor logs** for first 24 hours

## 🎉 You're Live!

Your Nova Sniper is now running on AWS with your custom domain! 