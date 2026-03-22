const fetch = require('node-fetch');

// Test withdrawal detection via webhook
async function testWithdrawalDetection() {
  const testUserId = 'test-user-123';
  const webhookUrl = 'http://localhost:3000/api/webhook/data';
  
  // Simulate withdrawal detection from bookmarklet
  const withdrawalData = {
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      withdrawalAmount: 1.5, // 1.5 SOL
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS', // Bot wallet
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    },
    timestamp: new Date().toISOString()
  };
  
  try {
    console.log('📤 Sending withdrawal test data to webhook...');
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(withdrawalData)
    });
    
    const result = await response.json();
    console.log('✅ Webhook response:', result);
    
    if (result.withdrawal) {
      console.log('✅ Withdrawal detected successfully!');
      console.log('  - Amount: 1.5 SOL');
      console.log('  - User share (70%): 1.05 SOL');
      console.log('  - Platform share (30%): 0.45 SOL');
      console.log('  - User should now use /claim in Telegram bot');
    }
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Test normal data capture
async function testNormalDataCapture() {
  const testUserId = 'test-user-123';
  const webhookUrl = 'http://localhost:3000/api/webhook/data';
  
  const normalData = {
    userId: testUserId,
    data: {
      url: 'https://nova.test',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      cookies: { _nova_session: 'test-session-cookie' },
      wallets: [
        { profile: 1, name: 'Main', balance: '5.25' },
        { profile: 2, name: 'Trading', balance: '2.10' }
      ],
      timestamp: new Date().toISOString()
    },
    timestamp: new Date().toISOString()
  };
  
  try {
    console.log('\n📤 Sending normal test data to webhook...');
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalData)
    });
    
    const result = await response.json();
    console.log('✅ Webhook response:', result);
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Run tests
async function runTests() {
  console.log('🧪 Starting withdrawal system tests...\n');
  
  // Test normal data capture first
  await testNormalDataCapture();
  
  // Wait 2 seconds
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  // Test withdrawal detection
  await testWithdrawalDetection();
  
  console.log('\n✅ Tests completed!');
  console.log('Check your Telegram bot for messages if you have a test user set up.');
}

runTests(); 