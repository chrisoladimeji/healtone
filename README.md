# VeriDID Health Check Service

Monitors all VeriDID demo system components, stores results in SQLite, and sends alerts via Slack and email when something goes down.

## Architecture

```
┌─────────────┐    ┌──────────────┐    ┌────────────┐
│  Scheduler   │───▶│  runChecks   │───▶│ Component  │
│  (node-cron) │    │  (parallel)  │    │ /health    │
└──────┬───────┘    └──────┬───────┘    └────────────┘
       │                   │
       │            ┌──────▼───────┐
       │            │  StateStore  │
       │            │  (SQLite)    │
       │            └──────────────┘
       │
       ├───▶ Slack (Block Kit message)
       └───▶ Email (HTML report)
```

## Quick Start

```bash
# 1. Clone and install
cd healthcheck-service
npm install

# 2. Configure
cp .env.example .env
# Edit .env with your Slack token, SMTP creds, etc.

# 3. Edit component targets
# Update src/config/components.json with real URLs

# 4. Run
npm start          # Start service + scheduler
npm run check:now  # One-off manual check
npm run dev        # Dev mode with auto-reload (Node 18+)
```

## Docker

```bash
# Build and run
docker compose up -d

# Or standalone
docker build -t veridid-healthcheck .
docker run -d \
  --env-file .env \
  -p 3000:3000 \
  -v healthcheck-data:/app/data \
  veridid-healthcheck
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | This service's own health status |
| `GET` | `/status` | Latest run summary + all component details |
| `GET` | `/history` | Paginated run history (`?limit=20&offset=0`) |
| `GET` | `/history/:runId` | Detailed results for a specific run |
| `GET` | `/component/:name` | Check history for a single component |
| `POST` | `/check` | Trigger an immediate health check |

## Testing with Dummy Services

```bash
# Terminal 1: Start dummy endpoints (healthy, slow, failing)
npm test

# Terminal 2: Update components.json with localhost URLs, then
npm run check:now
```

## Component Health Endpoint Contract

Each monitored service should expose a `GET /health` endpoint that:

- Returns **HTTP 200** when healthy
- Returns **HTTP 5xx** when unhealthy
- Responds within **5 seconds** (>5s = degraded, >10s = timeout/down)
- Optionally returns JSON: `{ "status": "ok", "details": { ... } }`

## Configuration

All config is via environment variables (see `.env.example`). Component targets live in `src/config/components.json`.

## Alerting Behavior

- **Slack**: Sends a Block Kit message every check cycle — green summary if all pass, red with failure details if any are down.
- **Email**: Sends an HTML report with a color-coded table of all component statuses.
- Both alerts fire in parallel after each check run.
- If Slack/email credentials aren't configured, that channel is silently skipped (logged as a warning).

## Cleanup Service

Runs on the 1st of every month at 3:00 AM:
1. Purges health check records older than 90 days.
2. Calls cleanup endpoints on components (configure URLs in `src/cleanup/cleanupRunner.js`).
