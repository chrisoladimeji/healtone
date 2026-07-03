const stateStore = require('../storage/stateStore');
const logger = require('../logger');

/**
 * Cleanup runner — executes every ~30 days.
 *
 * What it does:
 * 1. Purges old health check data (keeps last 90 days).
 * 2. Placeholder hooks for CRMS/blockchain credential wipes.
 *
 * Each component team should expose a POST /cleanup endpoint
 * that this runner can call. Add them to the tasks array below.
 */
async function runCleanup() {
  logger.info('Starting 30-day cleanup cycle');

  // 1. Purge stale health check history
  const purgeResult = stateStore.purgeOlderThan(90);
  logger.info(`DB purge: ${purgeResult.resultsDeleted} results, ${purgeResult.summariesDeleted} summaries removed`);

  // 2. Call component cleanup endpoints
  // Add your CRMS, blockchain, faucet cleanup URLs here.
  const cleanupTasks = [
    // { name: 'crms-server', url: 'https://crms-server.com/cleanup', method: 'POST' },
    // { name: 'blockchain',  url: 'https://eth-private.com/cleanup', method: 'POST' },
    // { name: 'faucet',      url: 'https://faucet.com/cleanup',      method: 'POST' },
  ];

  const results = [];

  for (const task of cleanupTasks) {
    try {
      const res = await fetch(task.url, {
        method: task.method || 'POST',
        headers: { 'User-Agent': 'VeriDID-Healthcheck/1.0' },
        signal: AbortSignal.timeout(30_000)
      });

      results.push({
        name: task.name,
        success: res.ok,
        status: res.status
      });

      logger.info(`Cleanup ${task.name}: ${res.ok ? 'OK' : 'FAILED'} (HTTP ${res.status})`);
    } catch (err) {
      results.push({ name: task.name, success: false, error: err.message });
      logger.error(`Cleanup ${task.name} failed: ${err.message}`);
    }
  }

  logger.info('Cleanup cycle complete');
  return { purgeResult, componentCleanups: results };
}

module.exports = { runCleanup };
