const config = require('./config');
const Application = require('./Application');

const app = new Application(config);

app.start().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
