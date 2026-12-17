const fs = require('fs');
const path = require('path');
const { now } = require('./clock');

// Tests can point this to another file with the ACTIONS_LOG variable.
const LOG_FILE =
  process.env.ACTIONS_LOG || path.join(__dirname, '..', '..', 'actions_log.jsonl');

// Add one line. The time comes from meta.json, not the system clock.
function logAction(entry) {
  const line = JSON.stringify({ at: now().toISOString(), ...entry });
  fs.appendFileSync(LOG_FILE, line + '\n');
}

// Used by /reset
function clearLog() {
  fs.writeFileSync(LOG_FILE, '');
}

module.exports = { logAction, clearLog, LOG_FILE };