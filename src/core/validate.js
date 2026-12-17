const { invalidRequest } = require('./errors');

// args must be an object. A missing args is treated as {}.
function argsObject(args) {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) {
    throw invalidRequest('args must be an object.');
  }
  return args;
}

// A non-empty string. Spaces at the ends are removed.
// If required is false, a missing value gives undefined.
function text(args, key, { required = true, max = 2000 } = {}) {
  const value = args[key];
  if (value === undefined || value === null) {
    if (required) throw invalidRequest(`${key} is required.`);
    return undefined;
  }
  if (typeof value !== 'string') throw invalidRequest(`${key} must be a string.`);
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) throw invalidRequest(`${key} must not be empty.`);
    return undefined;
  }
  if (trimmed.length > max) throw invalidRequest(`${key} is too long (max ${max} characters).`);
  return trimmed;
}

// Optional date in YYYY-MM-DD form. Impossible dates like 2026-02-30 are refused.
function dateOnly(args, key) {
  const value = text(args, key, { required: false, max: 10 });
  if (value === undefined) return undefined;
  const real =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  if (!real) throw invalidRequest(`${key} must be a real date in YYYY-MM-DD format.`);
  return value;
}

// Optional value that must be one of a fixed list.
function oneOf(args, key, allowed) {
  const value = text(args, key, { required: false, max: 50 });
  if (value === undefined) return undefined;
  if (!allowed.includes(value)) {
    throw invalidRequest(`${key} must be one of: ${allowed.join(', ')}.`);
  }
  return value;
}

module.exports = { argsObject, text, dateOnly, oneOf };