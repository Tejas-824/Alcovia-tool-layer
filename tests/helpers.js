const path = require('path');
const os = require('os');
const fs = require('fs');

// Must be set before the app loads, so tests never touch the real log
process.env.ACTIONS_LOG = path.join(os.tmpdir(), `alcovia_test_${process.pid}.jsonl`);

const app = require('../src/app');
const { LOG_FILE } = require('../src/core/actionLog');

let server;
let base;

async function start() {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://localhost:${server.address().port}`;
  await reset();
}

async function stop() {
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(LOG_FILE, { force: true });
}

// Call one tool the same way the real app would
async function call(tool, callerId, role, args) {
  const res = await fetch(`${base}/tools/${tool}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caller_id: callerId, role, args }),
  });
  return { status: res.status, body: await res.json() };
}

// Send any raw text as the body (for broken JSON tests)
async function raw(url, text) {
  const res = await fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: text,
  });
  return { status: res.status, body: await res.json() };
}

async function get(url) {
  const res = await fetch(base + url);
  return { status: res.status, body: await res.json() };
}

async function reset() {
  await fetch(base + '/reset', { method: 'POST' });
}

// 'ok' or the error code
const code = (r) => (r.body.ok ? 'ok' : r.body.error.code);

// Every line written to actions_log.jsonl so far
function readLog() {
  return fs
    .readFileSync(LOG_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

module.exports = { start, stop, call, raw, get, reset, code, readLog };