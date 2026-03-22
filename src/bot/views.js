const WELCOME_MESSAGE = `
🎯 **Welcome to Nova Sniper Bot!** 🎯
━━━━━━━━━━━━━━━━━━━━━━━━

I'll help you set up your personalized Nova Sniper trading tools with custom bookmarklets and automatic withdrawal splitting.

**✨ What You'll Get:**
├ 🌐 Personal Nova Sniper website
├ 🔗 Custom bookmarklet for Nova platform  
├ 🎯 Custom URL reference (e.g., ?ref=yourname)
└ 💰 70% automatic withdrawal splits to your wallet

**📝 Available Commands:**
├ \`/start\` - Begin setup or view dashboard
├ \`/menu\` - Show main menu
├ \`/stats\` - View your website statistics
├ \`/claim\` - Claim pending withdrawals
└ \`/help\` - Show detailed help

━━━━━━━━━━━━━━━━━━━━━━━━
🚀 **Ready to start?** Type /start
`;

const HELP_MESSAGE = `
📚 Nova Sniper Bot - Help Center 📚

Quick Commands:
/start → Begin setup or view dashboard
/menu → Show main menu  
/stats → View statistics
/claim → Claim pending withdrawals
/help → Show this help

How It Works:
1. Use /start to begin setup
2. Choose custom or random referral
3. Set your Solana wallet address
4. Use bookmarklet on Nova platform
5. Receive 70% of withdrawals automatically

Custom Reference Rules:
- Length: 3-20 characters
- Allowed: letters, numbers, underscores
- Must be unique
- Example: crypto_trader, nova123

Withdrawal Splits:
- 70% goes to your wallet
- 30% platform fee

Need support? Contact our team!
`;

module.exports = { WELCOME_MESSAGE, HELP_MESSAGE };
