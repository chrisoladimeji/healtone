const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const logger = require('../logger');

class StateStore {
  constructor() {
    const dataDir = process.env.DATA_DIR || path.join(__dirname, '../../data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    const dbPath = path.join(dataDir, 'healthcheck.db');
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this._migrate();
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS check_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        component TEXT NOT NULL,
        url TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('up', 'down', 'degraded')),
        http_code INTEGER,
        response_time_ms INTEGER,
        error_message TEXT,
        checked_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS run_summary (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT UNIQUE NOT NULL,
        total INTEGER NOT NULL,
        up INTEGER NOT NULL,
        down INTEGER NOT NULL,
        degraded INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_results_run ON check_results(run_id);
      CREATE INDEX IF NOT EXISTS idx_results_component ON check_results(component);
      CREATE INDEX IF NOT EXISTS idx_results_checked ON check_results(checked_at);
      CREATE INDEX IF NOT EXISTS idx_summary_started ON run_summary(started_at);
    `);

    logger.info('Database initialized');
  }

  /**
   * Save a full health check run (all component results + summary).
   */
  saveRun(runId, results, startedAt, finishedAt) {
    const insertResult = this.db.prepare(`
      INSERT INTO check_results (run_id, component, url, status, http_code, response_time_ms, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertSummary = this.db.prepare(`
      INSERT INTO run_summary (run_id, total, up, down, degraded, started_at, finished_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const up = results.filter(r => r.status === 'up').length;
    const down = results.filter(r => r.status === 'down').length;
    const degraded = results.filter(r => r.status === 'degraded').length;

    const transaction = this.db.transaction(() => {
      for (const r of results) {
        insertResult.run(runId, r.name, r.url, r.status, r.httpCode || null, r.responseTime || null, r.error || null);
      }
      insertSummary.run(runId, results.length, up, down, degraded, startedAt, finishedAt);
    });

    transaction();
    logger.info(`Run ${runId} saved: ${up} up, ${down} down, ${degraded} degraded`);
  }

  /**
   * Get the latest run summary.
   */
  getLatestRun() {
    return this.db.prepare(`
      SELECT * FROM run_summary ORDER BY started_at DESC LIMIT 1
    `).get();
  }

  /**
   * Get detailed results for a specific run.
   */
  getRunResults(runId) {
    return this.db.prepare(`
      SELECT * FROM check_results WHERE run_id = ? ORDER BY component
    `).all(runId);
  }

  /**
   * Get history for a specific component (last N checks).
   */
  getComponentHistory(component, limit = 50) {
    return this.db.prepare(`
      SELECT * FROM check_results WHERE component = ? ORDER BY checked_at DESC LIMIT ?
    `).all(component, limit);
  }

  /**
   * Get all run summaries (paginated).
   */
  getRunHistory(limit = 20, offset = 0) {
    return this.db.prepare(`
      SELECT * FROM run_summary ORDER BY started_at DESC LIMIT ? OFFSET ?
    `).all(limit, offset);
  }

  /**
   * Purge records older than N days.
   */
  purgeOlderThan(days = 90) {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const info1 = this.db.prepare(`DELETE FROM check_results WHERE checked_at < ?`).run(cutoff);
    const info2 = this.db.prepare(`DELETE FROM run_summary WHERE started_at < ?`).run(cutoff);

    logger.info(`Purged ${info1.changes} results and ${info2.changes} summaries older than ${days} days`);
    return { resultsDeleted: info1.changes, summariesDeleted: info2.changes };
  }

  close() {
    this.db.close();
  }
}

module.exports = new StateStore();
