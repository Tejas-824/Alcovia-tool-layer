// One error type for every tool.
// The route will turn it into { ok: false, error: { code, message } }.
class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Short helpers so tools can write: throw forbidden('...')
const forbidden = (message) => new ToolError('forbidden', message);
const notFound = (message) => new ToolError('not_found', message);
const invalidRequest = (message) => new ToolError('invalid_request', message);
const needsClarification = (message) => new ToolError('needs_clarification', message);

module.exports = {
  ToolError,
  forbidden,
  notFound,
  invalidRequest,
  needsClarification,
};