const fs = require('fs-extra');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');
const { minify } = require('terser');

async function obfuscateBookmarklet(userId) {
  try {
    // Read the original script.js
    let scriptContent = await fs.readFile('script.js', 'utf-8');
    
    // Replace the user ID placeholder with the actual user ID
    scriptContent = scriptContent.replace('USER_ID_PLACEHOLDER', userId);
    
    // Replace webhook URL if needed (for production)
    const webhookUrl = process.env.WEBSITE_URL ? 
      `${process.env.WEBSITE_URL}/api/webhook/data` : 
      'https://stirred-recently-urchin.ngrok-free.app/api/webhook/data';
    scriptContent = scriptContent.replace(
      'https://stirred-recently-urchin.ngrok-free.app/api/webhook/data',
      webhookUrl
    );
    
    // Remove the javascript: prefix for processing
    scriptContent = scriptContent.replace(/^javascript:\s*/, '');
    
    // First, minify the code to make it smaller
    const minified = await minify(scriptContent, {
      compress: {
        dead_code: true,
        drop_console: false, // Keep console for debugging
        drop_debugger: true,
        evaluate: true,
        passes: 2,
        sequences: true,
        properties: true,
        unused: true, // This is the correct option name, not drop_unused
        comparisons: true,
        conditionals: true,
        if_return: true,
        join_vars: true,
        reduce_vars: true,
        collapse_vars: true,
        inline: true,
      },
      mangle: {
        toplevel: true,
        eval: true,
        keep_fnames: false,
        reserved: ['window', 'document', 'navigator', 'console']
      },
      format: {
        comments: false,
        ascii_only: true,
        quote_style: 3,
        wrap_iife: true,
        semicolons: true,
      }
    });
    
    // Then obfuscate with optimized settings for bookmarklets
    const obfuscationResult = JavaScriptObfuscator.obfuscate(minified.code, {
      // Medium-high obfuscation that works well with bookmarklets
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.75,
      deadCodeInjection: true,
      deadCodeInjectionThreshold: 0.3,
      debugProtection: false, // Don't enable this for bookmarklets
      disableConsoleOutput: false,
      domainLock: [],
      identifierNamesGenerator: 'hexadecimal',
      identifiersPrefix: '',
      inputFileName: '',
      log: false,
      numbersToExpressions: true,
      optionsPreset: 'medium-obfuscation',
      renameGlobals: false, // Keep false for bookmarklet compatibility
      renameProperties: false, // Keep false to not break DOM interactions
      reservedNames: ['window', 'document', 'navigator', 'console', 'Event', 'MutationObserver'],
      reservedStrings: [],
      rotateStringArray: true,
      seed: Date.now(),
      selfDefending: false, // Don't enable for bookmarklets
      simplify: true,
      sourceMap: false,
      splitStrings: true,
      splitStringsChunkLength: 5,
      stringArray: true,
      stringArrayCallsTransform: true,
      stringArrayCallsTransformThreshold: 0.5,
      stringArrayEncoding: ['base64'],
      stringArrayIndexesType: ['hexadecimal-number'],
      stringArrayIndexShift: true,
      stringArrayRotate: true,
      stringArrayShuffle: true,
      stringArrayWrappersCount: 1,
      stringArrayWrappersChainedCalls: true,
      stringArrayWrappersParametersMaxCount: 2,
      stringArrayWrappersType: 'variable',
      stringArrayThreshold: 0.75,
      target: 'browser',
      transformObjectKeys: true,
      unicodeEscapeSequence: false
    });
    
    // Wrap back as a bookmarklet with javascript: prefix
    const bookmarkletCode = 'javascript:' + obfuscationResult.getObfuscatedCode();
    
    // Escape for JavaScript string
    const escapedCode = bookmarkletCode
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '')
      .replace(/\r/g, '')
      .replace(/\t/g, '');
    
    return escapedCode;
  } catch (error) {
    console.error('Obfuscation error:', error);
    throw error;
  }
}

// Export for use in server.js
module.exports = { obfuscateBookmarklet };

// Test obfuscation if run directly
if (require.main === module) {
  obfuscateBookmarklet('test-user-123').then(result => {
    console.log('Obfuscated length:', result.length);
    console.log('First 500 chars:', result.substring(0, 500) + '...');
    
    // Save to file for testing
    fs.writeFileSync('obfuscated-test.txt', result);
    console.log('Saved to obfuscated-test.txt');
  }).catch(error => {
    console.error('Test failed:', error);
  });
} 