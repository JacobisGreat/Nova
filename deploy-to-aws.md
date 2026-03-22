# AWS Deployment Guide for Nova Sniper

## Prerequisites
- AWS Account
- Domain name (optional but recommended)
- SSL certificate (Let's Encrypt - free)

## Option 1: EC2 Deployment (Recommended)

### Step 1: Launch EC2 Instance
1. Go to AWS Console → EC2 → Launch Instance
2. Configuration:
   - Name: `nova-sniper-server`
   - OS: Ubuntu Server 22.04 LTS
   - Instance type: `t2.micro` (free tier eligible)
   - Key pair: Create new → Download .pem file
   - Network settings:
     - Allow SSH (22)
     - Allow HTTP (80)
     - Allow HTTPS (443)
     - Add Custom TCP Rule: Port 3000

### Step 2: Connect & Setup
```bash
# Connect to instance
chmod 400 your-key.pem
ssh -i your-key.pem ubuntu@your-ec2-public-ip

# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install additional tools
sudo apt install -y git nginx sqlite3 certbot python3-certbot-nginx

# Install PM2 globally
sudo npm install -g pm2
```

### Step 3: Deploy Application
```bash
# Clone your repository
git clone https://github.com/your-username/nova-sniper.git
cd nova-sniper

# Install dependencies
npm install

# Create .env file
nano .env
```

Add to .env:
```
BOT_TOKEN=your_telegram_bot_token
BOT_USERNAME=@YourBotUsername
WEBSITE_URL=https://your-domain.com
PORT=3000
```

### Step 4: Setup Database
```bash
# Initialize database
node setup-database.js
```

### Step 5: Configure PM2
```bash
# Start server
pm2 start server.js --name nova-server

# Start bot
pm2 start telegram-bot.js --name nova-bot

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup
# Copy and run the command it outputs
```

### Step 6: Configure Nginx
```bash
# Create Nginx configuration
sudo nano /etc/nginx/sites-available/nova-sniper
```

Add this configuration:
```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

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

```bash
# Enable the site
sudo ln -s /etc/nginx/sites-available/nova-sniper /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### Step 7: Setup SSL (HTTPS)
```bash
# Get SSL certificate
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

### Step 8: Update Webhook URL
Update your script generation code to use your production URL:
```javascript
// In server.js and telegram-bot.js, replace:
"https://stirred-recently-urchin.ngrok-free.app/api/webhook/data"
// With:
"https://your-domain.com/api/webhook/data"
```

## Option 2: AWS Lightsail (Simpler Alternative)

### Benefits:
- Fixed monthly pricing ($3.50/month for smallest instance)
- Simpler interface than EC2
- Includes static IP
- Easy snapshots/backups

### Setup:
1. Go to AWS Lightsail Console
2. Create instance:
   - Platform: Linux/Unix
   - Blueprint: OS Only → Ubuntu 22.04 LTS
   - Instance plan: $3.50/month
3. Follow same setup steps as EC2 above

## Option 3: Elastic Beanstalk

### Prepare your app:
```bash
# Create .ebignore
echo "node_modules/" > .ebignore
echo ".env" >> .ebignore
echo ".git/" >> .ebignore
```

### Create Procfile:
```
web: node server.js
worker: node telegram-bot.js
```

### Deploy:
```bash
# Install EB CLI
pip install awsebcli

# Initialize
eb init -p node.js-18 nova-sniper --region us-east-1

# Create environment
eb create nova-sniper-prod --instance-type t2.micro

# Set environment variables
eb setenv BOT_TOKEN=your_token WEBSITE_URL=your_url

# Deploy
eb deploy
```

## Important Security Considerations

### 1. Security Group Rules
Only open necessary ports:
- 22 (SSH) - Your IP only
- 80 (HTTP) - All
- 443 (HTTPS) - All
- 3000 - Remove after Nginx setup

### 2. Environment Variables
Never commit .env file. Use:
- AWS Systems Manager Parameter Store
- AWS Secrets Manager
- EC2 instance environment variables

### 3. Database Backups
```bash
# Create backup script
cat > backup.sh << 'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
cp /home/ubuntu/nova-sniper/database/users.db /home/ubuntu/backups/users_$DATE.db
# Keep only last 7 days
find /home/ubuntu/backups -name "users_*.db" -mtime +7 -delete
EOF

chmod +x backup.sh

# Add to crontab
crontab -e
# Add: 0 2 * * * /home/ubuntu/backup.sh
```

## Monitoring

### PM2 Monitoring:
```bash
# View logs
pm2 logs

# Monitor processes
pm2 monit

# View status
pm2 status
```

### CloudWatch Integration:
```bash
# Install CloudWatch agent
wget https://s3.amazonaws.com/amazoncloudwatch-agent/ubuntu/amd64/latest/amazon-cloudwatch-agent.deb
sudo dpkg -i -E ./amazon-cloudwatch-agent.deb
```

## Cost Estimates

### EC2 t2.micro (Free tier):
- First year: FREE
- After: ~$8.50/month

### Lightsail:
- $3.50/month (512MB RAM)
- $5/month (1GB RAM) - Recommended

### Elastic Beanstalk:
- Same as EC2 pricing
- No additional charges

### Additional Costs:
- Domain: $12/year
- Data transfer: First 100GB free
- Storage: Minimal for SQLite

## Troubleshooting

### Check logs:
```bash
# PM2 logs
pm2 logs nova-server
pm2 logs nova-bot

# Nginx logs
sudo tail -f /var/log/nginx/error.log

# System logs
sudo journalctl -u nginx
```

### Common issues:
1. **502 Bad Gateway**: Server not running
2. **Permission denied**: Check file permissions
3. **Bot not responding**: Check BOT_TOKEN

### Restart services:
```bash
pm2 restart all
sudo systemctl restart nginx
```

## Updating Your App

```bash
# SSH into server
ssh -i your-key.pem ubuntu@your-ip

# Navigate to app
cd nova-sniper

# Pull updates
git pull

# Install new dependencies
npm install

# Restart
pm2 restart all
```

## Next Steps

1. Set up CloudFlare for DDoS protection
2. Configure AWS CloudWatch alarms
3. Set up automated backups to S3
4. Implement CI/CD with GitHub Actions 