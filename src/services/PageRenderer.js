const fs = require('fs-extra');
const path = require('path');

class PageRenderer {
  constructor(config, obfuscator) {
    this.config = config;
    this.obfuscator = obfuscator;
    this.publicDir = config.paths.public;
    this.templatePath = path.join(this.publicDir, 'index.html');
    this.scriptsDir = path.join(this.publicDir, 'scripts');
    this.baseJSFile = 'index-DsoHAOtu.js';
  }

  async generatePersonalizedJS(uniqueId) {
    try {
      let jsContent = await fs.readFile(path.join(this.scriptsDir, this.baseJSFile), 'utf-8');
      const obfuscatedBookmarklet = await this.obfuscator.obfuscate(uniqueId);
      const lines = jsContent.split('\n');
      lines[0] = `var novabookmarklet = "${obfuscatedBookmarklet}";`;
      const outFile = `user-${uniqueId}.js`;
      await fs.writeFile(path.join(this.scriptsDir, outFile), lines.join('\n'));
      console.log(`Personalized JS created for user: ${uniqueId}`);
      return outFile;
    } catch (err) {
      console.error('Error generating personalized JS:', err.message);
      return this.baseJSFile;
    }
  }

  async renderPage(user) {
    let html = await fs.readFile(this.templatePath, 'utf-8');
    const jsFile = await this.generatePersonalizedJS(user.unique_id);

    html = html.replace(/scripts\/index-DsoHAOtu\.js/g, `scripts/${jsFile}`);

    const userName = user.first_name || user.username || user.custom_ref || 'Trader';
    html = html.replace(
      '<title>Nova Sniper - Advanced Crypto Trading Tools</title>',
      `<title>Nova Sniper - ${userName}'s Trading Tools</title>`
    );

    const userScript = `
      <script>
        window.novaUserData = {
          uniqueId: '${user.unique_id}',
          customRef: '${user.custom_ref || ''}',
          userName: '${userName}'
        };
      </script>
    `;
    html = html.replace('</head>', `${userScript}</head>`);

    const loaderScript = `
      <script>
        document.addEventListener('DOMContentLoaded', function() {
          setTimeout(function() {
            if (window.novabookmarklet) {
              console.log('Nova Sniper bookmarklet loaded successfully');
            }
          }, 100);
        });
      </script>
    `;
    html = html.replace('</body>', `${loaderScript}</body>`);

    return html;
  }

  async renderLanding(botUsername) {
    let html = await fs.readFile(this.templatePath, 'utf-8');
    const handle = (botUsername || '').replace('@', '');
    const ctaScript = `
      <script>
        document.addEventListener('DOMContentLoaded', function() {
          var banner = document.createElement('div');
          banner.innerHTML = '<div style="position:fixed;top:0;left:0;right:0;background:linear-gradient(135deg,#A855F7,#C084FC);color:white;padding:15px;text-align:center;z-index:9999;box-shadow:0 2px 10px rgba(0,0,0,0.3);">' +
            '<strong>🚀 Get Your Personal Nova Sniper Website!</strong>' +
            '<a href="https://t.me/${handle}" style="background:white;color:#A855F7;padding:8px 16px;border-radius:20px;text-decoration:none;margin-left:15px;font-weight:bold;">Start Bot</a></div>';
          document.body.appendChild(banner);
          document.body.style.paddingTop = '70px';
        });
      </script>
    `;
    html = html.replace('</head>', `${ctaScript}</head>`);
    return html;
  }
}

module.exports = PageRenderer;
