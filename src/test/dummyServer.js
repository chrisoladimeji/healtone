/**
 * Dummy server that simulates component health endpoints.
 * Spins up 3 fake services: one healthy, one slow (degraded), one failing.
 *
 * Usage: npm test   (or: node src/test/dummyServer.js)
 *
 * Then update components.json to point at these:
 *   http://localhost:4001/health  → always UP
 *   http://localhost:4002/health  → slow (degraded)
 *   http://localhost:4003/health  → always DOWN (500)
 */
const http = require('http');

// Service 1: Healthy
http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'dummy-healthy' }));
  } else {
    res.writeHead(404).end();
  }
}).listen(4001, () => console.log('✅ Healthy dummy on :4001'));

// Service 2: Slow / degraded (6 second delay)
http.createServer((req, res) => {
  if (req.url === '/health') {
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'dummy-slow' }));
    }, 6000);
  } else {
    res.writeHead(404).end();
  }
}).listen(4002, () => console.log('⚠️  Slow dummy on :4002'));

// Service 3: Failing
http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'error', message: 'Database connection failed' }));
  } else {
    res.writeHead(404).end();
  }
}).listen(4003, () => console.log('❌ Failing dummy on :4003'));

console.log('\nDummy services running. Update components.json to test:\n');
console.log('  { "name": "test-healthy",  "url": "http://localhost:4001/health" }');
console.log('  { "name": "test-slow",     "url": "http://localhost:4002/health" }');
console.log('  { "name": "test-failing",  "url": "http://localhost:4003/health" }');
console.log('\nThen run: npm run check:now\n');
