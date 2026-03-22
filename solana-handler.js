const { Connection, PublicKey, Keypair, Transaction, SystemProgram, sendAndConfirmTransaction } = require('@solana/web3.js');
const bs58 = require('bs58');

class SolanaHandler {
  constructor() {
    // Bot wallet configuration
    this.BOT_PRIVATE_KEY = process.env.BOT_PRIVATE_KEY || 'aUaSJNhHDhpmVa6A3uh3tSL7RmTQh4Qqp3WAyDoi31eypQVpnaS5tb1ZinQTKDgk9jP7NJp2VfWLsGSTz8HpHZg';
    this.BOT_WALLET_ADDRESS = 'AXbEYfCFKYqqW7HFqbUAtD9B5ttpL7btLxEpKTTBvrvJ';
    this.PLATFORM_WALLET = '7i9BTrjyyfrgm4bub8yvondbbfvB9pZRo1D9bDs2BpYv';
    
    // Initialize connection to Solana network
    this.connection = new Connection(process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com');
    
    // Initialize bot keypair
    try {
      const secretKey = bs58.decode(this.BOT_PRIVATE_KEY);
      this.botKeypair = Keypair.fromSecretKey(secretKey);
      console.log('✅ Bot wallet initialized:', this.botKeypair.publicKey.toString());
    } catch (error) {
      console.error('❌ Failed to initialize bot keypair:', error);
      throw error;
    }
  }

  // Verify withdrawal authenticity
  async verifyWithdrawal(withdrawalData, userWallet) {
    try {
      // Verify the withdrawal actually exists on-chain
      // This would check recent transactions from the user's wallet
      // For now, we'll implement basic validation
      
      const { amount, fromWallet, toAddress, signature } = withdrawalData;
      
      // Basic validation
      if (!amount || amount <= 0) {
        throw new Error('Invalid withdrawal amount');
      }
      
      if (!fromWallet || !this.isValidSolanaAddress(fromWallet)) {
        throw new Error('Invalid source wallet address');
      }
      
      if (!toAddress || toAddress !== this.BOT_WALLET_ADDRESS) {
        throw new Error('Withdrawal must be to Nova bot wallet');
      }
      
      // In production, you would verify the transaction signature on-chain
      // For now, we'll accept the withdrawal data
      
      return true;
    } catch (error) {
      console.error('Withdrawal verification failed:', error);
      return false;
    }
  }

  // Validate Solana address
  isValidSolanaAddress(address) {
    try {
      new PublicKey(address);
      return true;
    } catch {
      return false;
    }
  }

  // Process withdrawal split
  async processSplit(withdrawalAmount, userWallet) {
    try {
      const userShare = withdrawalAmount * 0.7; // [70% goes to user][[memory:5036305495623624920]]
      const platformShare = withdrawalAmount * 0.3; // [30% goes to platform][[memory:5036305495623624920]]
      
      console.log('💰 Processing withdrawal split:');
      console.log(`  Total amount: ${withdrawalAmount} SOL`);
      console.log(`  User share (70%): ${userShare} SOL`);
      console.log(`  Platform share (30%): ${platformShare} SOL`);
      
      // Create transactions
      const transactions = [];
      
      // Transaction 1: Send 70% to user
      const userTransaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: this.botKeypair.publicKey,
          toPubkey: new PublicKey(userWallet),
          lamports: Math.floor(userShare * 1e9) // Convert SOL to lamports
        })
      );
      
      // Transaction 2: Send 30% to platform
      const platformTransaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: this.botKeypair.publicKey,
          toPubkey: new PublicKey(this.PLATFORM_WALLET),
          lamports: Math.floor(platformShare * 1e9) // Convert SOL to lamports
        })
      );
      
      // Get recent blockhash
      const { blockhash } = await this.connection.getRecentBlockhash();
      userTransaction.recentBlockhash = blockhash;
      platformTransaction.recentBlockhash = blockhash;
      
      // Send transactions
      console.log('📤 Sending user share...');
      const userSignature = await sendAndConfirmTransaction(
        this.connection,
        userTransaction,
        [this.botKeypair]
      );
      console.log('✅ User share sent:', userSignature);
      
      console.log('📤 Sending platform share...');
      const platformSignature = await sendAndConfirmTransaction(
        this.connection,
        platformTransaction,
        [this.botKeypair]
      );
      console.log('✅ Platform share sent:', platformSignature);
      
      return {
        success: true,
        userSignature,
        platformSignature,
        userAmount: userShare,
        platformAmount: platformShare
      };
      
    } catch (error) {
      console.error('❌ Error processing split:', error);
      throw error;
    }
  }

  // Get bot wallet balance
  async getBotWalletBalance() {
    try {
      const balance = await this.connection.getBalance(this.botKeypair.publicKey);
      return balance / 1e9; // Convert lamports to SOL
    } catch (error) {
      console.error('Error getting bot wallet balance:', error);
      return 0;
    }
  }
}

module.exports = SolanaHandler; 