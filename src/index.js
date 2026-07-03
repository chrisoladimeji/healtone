require('dotenv').config();

const express = require('express');
const { startScheduler, executeHealthCheck } = require('./scheduler');
const stateStore = require('./storage/stateStore');
const logger = require('./logger');

const app = express();
const PORT = parseInt(process.env.APP_PORT, 10) || 3000;

// ─── API ROUTES ─────────────────────────────────────────────

/**
 * GET /health — This service's own health endpoint.
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'up',
    service: process.env.APP_NAME || 'VeriDID_Healthcheck',
    version: process.env.APP_VERSION || '1.0.0',
    timestamp: new Date().toISOString()
  });
});

/**
 * GET /status — Latest run summary + component details.
 */
app.get('/status', (req, res) => {
  const latestRun = stateStore.getLatestRun();
  if (!latestRun) {
    return res.status(404).json({ error: 'No health check runs recorded yet' });
  }

  const details = stateStore.getRunResults(latestRun.run_id);
  res.json({ summary: latestRun, components: details });
});

/**
 * GET /history — Paginated run history.
 */
app.get('/history', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
  const offset = parseInt(req.query.offset, 10) || 0;
  const runs = stateStore.getRunHistory(limit, offset);
  res.json({ runs, limit, offset });
});

/**
 * GET /history/:runId — Details for a specific run.
 */
app.get('/history/:runId', (req, res) => {
  const results = stateStore.getRunResults(req.params.runId);
  if (results.length === 0) {
    return res.status(404).json({ error: 'Run not found' });
  }
  res.json({ runId: req.params.runId, components: results });
});

/**
 * GET /component/:name — History for a specific component.
 */
app.get('/component/:name', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  const history = stateStore.getComponentHistory(req.params.name, limit);
  res.json({ component: req.params.name, history });
});

/**
 * POST /check — Trigger an immediate health check run.
 */
app.post('/check', async (req, res) => {
  try {
    const result = await executeHealthCheck();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── STARTUP ────────────────────────────────────────────────

app.listen(PORT, () => {
  logger.info(`${process.env.APP_NAME || 'VeriDID_Healthcheck'} v${process.env.APP_VERSION || '1.0.0'} listening on port ${PORT}`);

  // Run an initial check on startup
  logger.info('Running initial health check...');
  executeHealthCheck()
    .then(() => logger.info('Initial health check complete'))
    .catch(err => logger.error(`Initial health check failed: ${err.message}`));

  // Start the cron scheduler
  startScheduler();
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received — shutting down');
  stateStore.close();
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received — shutting down');
  stateStore.close();
  process.exit(0);
});
