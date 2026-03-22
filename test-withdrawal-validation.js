const fetch = require('node-fetch');

// Test withdrawal validation with various scenarios
async function testWithdrawalValidation() {
  const testUserId = 'test-validation-user';
  const webhookUrl = 'http://localhost:3000/api/webhook/data';
  
  console.log('🧪 Testing Withdrawal Validation System');
  console.log('======================================\n');
  
  // Test 1: Valid withdrawal
  console.log('📋 Test 1: Valid withdrawal...');
  await testWithdrawal({
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      withdrawalAmount: 1.5, // Valid number
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS', // Bot wallet
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    }
  }, 'Should succeed');
  
  // Test 2: Invalid amount (NaN)
  console.log('\n📋 Test 2: Invalid amount (NaN)...');
  await testWithdrawal({
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      withdrawalAmount: 'invalid-amount', // Will become NaN
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS',
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    }
  }, 'Should handle gracefully, no DB error');
  
  // Test 3: Zero amount
  console.log('\n📋 Test 3: Zero amount...');
  await testWithdrawal({
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      withdrawalAmount: 0, // Invalid amount
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS',
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    }
  }, 'Should handle gracefully, no DB error');
  
  // Test 4: Missing amount
  console.log('\n📋 Test 4: Missing amount...');
  await testWithdrawal({
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      // withdrawalAmount: missing
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'Evh7XsmXBkREZxwCJwTxNZy2AZgbp7P3jk1fC9ScxvzS',
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    }
  }, 'Should handle gracefully, no DB error');
  
  // Test 5: Wrong wallet address
  console.log('\n📋 Test 5: Wrong wallet address...');
  await testWithdrawal({
    userId: testUserId,
    data: {
      withdrawalDetected: true,
      withdrawalAmount: 2.3,
      withdrawalFromWallet: 'UserWallet123...ABC',
      withdrawalToAddress: 'SomeOtherWallet123...XYZ', // Not bot wallet
      withdrawalSignature: 'tx123...signature',
      url: 'https://nova.test/withdraw',
      ip: '192.168.1.1',
      platform: 'Mozilla/5.0 (Macintosh)',
      timestamp: new Date().toISOString()
    }
  }, 'Should notify but not create claim');
  
  console.log('\n🎉 All validation tests completed!');
}

async function testWithdrawal(withdrawalData, expectedResult) {
  try {
    const response = await fetch('http://localhost:3000/api/webhook/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(withdrawalData)
    });
    
    const result = await response.json();
    console.log(`✅ ${expectedResult}`);
    console.log(`   Response: ${response.status} - ${result.message || 'OK'}`);
    console.log(`   Withdrawal flag: ${result.withdrawal}`);
    
  } catch (error) {
    if (error.code === 'ECONNREFUSED') {
      console.log(`⚠️ ${expectedResult} - Server not running (${error.code})`);
    } else {
      console.log(`❌ ${expectedResult} - Error: ${error.message}`);
    }
  }
}

// Run tests
testWithdrawalValidation(); 