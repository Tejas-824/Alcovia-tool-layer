const fs = require('fs');
const path = require('path');

const metaPath = path.join(__dirname, '..', '..', 'data', 'meta.json');
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));

// "Now" always comes from meta.json. We never use the system clock.
function now() {
  return new Date(meta.now);
}

// Turn a datetime string into a Date. Returns null if it is not valid.
// A timezone (Z or +05:30) is required, so we never have to guess.
function parseDateTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/
  );
  if (!match) return null;

  const date = new Date(value);
  if (isNaN(date.getTime())) return null;

  // Reject dates like 2026-02-30 that JavaScript would quietly roll over
  const [, y, m, d] = match;
  const check = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (check.getUTCMonth() !== Number(m) - 1 || check.getUTCDate() !== Number(d)) return null;

  return date;
}

// Show any moment in IST, like 2026-12-21T11:30:00+05:30
function toIST(date) {
  const shifted = new Date(date.getTime() + 330 * 60 * 1000);
  return shifted.toISOString().slice(0, 19) + '+05:30';
}

module.exports = { now, parseDateTime, toIST };