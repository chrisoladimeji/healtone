const { randomUUID } = require('crypto');
const allComponents = require('../config/components.json');
const components = allComponents.filter(c => c.enabled !== false);
const stateStore = require('../storage/stateStore');
const logger = require('../logger');

const TIMEOUT_MS = 10_000; // 10 second timeout per component

/**
 * Check a single component's health endpoint.
 * Expects the endpoint to return 200 with an optional JSON body.
 * A response slower than 5s is marked 'degraded'.
 */
async function checkComponent(component) {
  const start = Date.now();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {

    const response = await fetch(component.url, {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'VeriDID-Healthcheck/1.0' }
    });

    clearTimeout(timeout);
    const elapsed = Date.now() - start;

    if (response.ok) {
      return {
        name: component.name,
        url: component.url,
        status: elapsed > 5000 ? 'degraded' : 'up',
        httpCode: response.status,
        responseTime: elapsed,
        error: null
      };
    }

    return {
      name: component.name,
      url: component.url,
      status: 'down',
      httpCode: response.status,
      responseTime: elapsed,
      error: `HTTP ${response.status} ${response.statusText}`
    };
  } catch (err) {
    clearTimeout(timeout);
    const elapsed = Date.now() - start;
    const message = err.name === 'AbortError'
      ? `Timeout after ${TIMEOUT_MS}ms`
      : err.message;

    return {
      name: component.name,
      url: component.url,
      status: 'down',
      httpCode: null,
      responseTime: elapsed,
      error: message
    };
  }
}

/**
 * Run health checks against ALL configured components in parallel.
 * Returns the full results array and persists to the database.
 */
async function runAllChecks() {
  const runId = randomUUID();
  const startedAt = new Date().toISOString();

  logger.info(`Starting health check run ${runId} — ${components.length} components`);

  const results = await Promise.all(components.map(checkComponent));

  const finishedAt = new Date().toISOString();

  // Persist
  stateStore.saveRun(runId, results, startedAt, finishedAt);

  const up = results.filter(r => r.status === 'up');
  const down = results.filter(r => r.status === 'down');
  const degraded = results.filter(r => r.status === 'degraded');

  logger.info(
    `Run ${runId} complete — UP: ${up.length}, DOWN: ${down.length}, DEGRADED: ${degraded.length}`
  );

  return { runId, results, startedAt, finishedAt, summary: { up: up.length, down: down.length, degraded: degraded.length, total: results.length } };
}

module.exports = { runAllChecks, checkComponent };
