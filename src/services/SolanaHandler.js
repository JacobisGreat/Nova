const { Connection, PublicKey, Keypair, Transaction, SystemProgram, sendAndConfirmTransaction } = require('@solana/web3.js');
const bs58 = require('bs58');

class SolanaHandler {
  constructor(config) {
    this.botWallet = config.solana.botWallet;
    this.platformWallet = config.solana.platformWallet;
    this.userSplit = config.splits.user;
    this.platformSplit = config.splits.platform;

    this.connection = new Connection(config.solana.rpcUrl);

    if (config.solana.privateKey) {
      try {
        const secretKey = bs58.decode(config.solana.privateKey);
        this.botKeypair = Keypair.fromSecretKey(secretKey);
        console.log('Bot wallet initialized:', this.botKeypair.publicKey.toString());
      } catch (err) {
        console.error('Failed to initialize bot keypair:', err.message);
      }
    } else {
      console.warn('BOT_PRIVATE_KEY not set — Solana transactions disabled.');
    }
  }

  isValidSolanaAddress(address) {
    try { new PublicKey(address); return true; }
    catch { return false; }
  }

  async processSplit(withdrawalAmount, userWallet) {
    if (!this.botKeypair) throw new Error('Bot keypair not configured');

    const userShare = withdrawalAmount * this.userSplit;
    const platformShare = withdrawalAmount * this.platformSplit;

    console.log(`Processing split: ${withdrawalAmount} SOL → user ${userShare}, platform ${platformShare}`);

    const userTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: this.botKeypair.publicKey,
        toPubkey: new PublicKey(userWallet),
        lamports: Math.floor(userShare * 1e9),
      })
    );

    const platformTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: this.botKeypair.publicKey,
        toPubkey: new PublicKey(this.platformWallet),
        lamports: Math.floor(platformShare * 1e9),
      })
    );

    const { blockhash } = await this.connection.getRecentBlockhash();
    userTx.recentBlockhash = blockhash;
    platformTx.recentBlockhash = blockhash;

    const userSignature = await sendAndConfirmTransaction(this.connection, userTx, [this.botKeypair]);
    console.log('User share sent:', userSignature);

    const platformSignature = await sendAndConfirmTransaction(this.connection, platformTx, [this.botKeypair]);
    console.log('Platform share sent:', platformSignature);

    return { success: true, userSignature, platformSignature, userAmount: userShare, platformAmount: platformShare };
  }

  async getBotWalletBalance() {
    if (!this.botKeypair) return 0;
    try {
      const balance = await this.connection.getBalance(this.botKeypair.publicKey);
      return balance / 1e9;
    } catch {
      return 0;
    }
  }
}

module.exports = SolanaHandler;
