/**
 * Run a single health check from the command line.
 * Usage: npm run check:now
 */
require('dotenv').config();

const { executeHealthCheck } = require('./scheduler');
const stateStore = require('./storage/stateStore');
const logger = require('./logger');

(async () => {
  try {
    logger.info('Manual health check triggered');
    const result = await executeHealthCheck();

    console.log('\n── Results ──────────────────────────────');
    for (const r of result.results) {
      const icon = r.status === 'up' ? '✅' : r.status === 'degraded' ? '⚠️' : '❌';
      const detail = r.error || `${r.httpCode} (${r.responseTime}ms)`;
      console.log(`  ${icon}  ${r.name.padEnd(20)} ${r.status.padEnd(10)} ${detail}`);
    }
    console.log('─────────────────────────────────────────\n');

    stateStore.close();
    process.exit(0);
  } catch (err) {
    logger.error(err.message);
    stateStore.close();
    process.exit(1);
  }
})();
