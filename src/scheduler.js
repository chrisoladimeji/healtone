const cron = require('node-cron');
const { runAllChecks } = require('./checks/runChecks');
const { sendSlackAlert } = require('./alerts/slack');
const { sendEmailAlert } = require('./alerts/email');
const { runCleanup } = require('./cleanup/cleanupRunner');
const logger = require('./logger');

/**
 * Execute a full health check cycle: run checks → send alerts.
 */
async function executeHealthCheck() {
  try {
    const result = await runAllChecks();

    // Send alerts in parallel
    await Promise.allSettled([
      sendSlackAlert(result),
      sendEmailAlert(result)
    ]);

    return result;
  } catch (err) {
    logger.error(`Health check cycle failed: ${err.message}`);
    throw err;
  }
}

/**
 * Start all scheduled jobs.
 */
function startScheduler() {
  const healthCron = process.env.HEALTH_CRON || '0 * * * *';

  // Health checks on the configured cron
  if (!cron.validate(healthCron)) {
    logger.error(`Invalid HEALTH_CRON expression: "${healthCron}"`);
    process.exit(1);
  }

  cron.schedule(healthCron, async () => {
    logger.info('Scheduled health check triggered');
    await executeHealthCheck();
  });

  logger.info(`Health check scheduled: ${healthCron}`);

  // Cleanup runs on the 1st of every month at 3:00 AM
  cron.schedule('0 3 1 * *', async () => {
    logger.info('Scheduled monthly cleanup triggered');
    await runCleanup();
  });

  logger.info('Monthly cleanup scheduled: 0 3 1 * *');
}

module.exports = { startScheduler, executeHealthCheck };
