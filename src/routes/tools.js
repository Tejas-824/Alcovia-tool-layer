const express = require('express');
const store = require('../data/store');
const tools = require('../tools');
const { resolveCaller } = require('../core/access');
const { argsObject } = require('../core/validate');
const { clearLog } = require('../core/actionLog');
const { ToolError, notFound, invalidRequest } = require('../core/errors');

const router = express.Router();

const HTTP_STATUS = {
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  needs_clarification: 422,
};

// Every failure leaves here in the same shape
function fail(res, err) {
  if (err instanceof ToolError) {
    return res
      .status(HTTP_STATUS[err.code] || 400)
      .json({ ok: false, error: { code: err.code, message: err.message } });
  }
  console.error(err);
  return res.status(500).json({
    ok: false,
    error: {
      code: 'invalid_request',
      message: 'Unexpected server error. If this was an action, do not assume it happened.',
    },
  });
}

router.get('/tools', (req, res) => {
  res.json({ tools: tools.describeAll() });
});

router.post('/tools/:name', (req, res) => {
  try {
    const tool = tools.byName.get(req.params.name);
    if (!tool) throw notFound(`There is no tool called ${req.params.name}. See GET /tools.`);

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw invalidRequest('The request body must be a JSON object.');
    }

    // Who is calling comes only from caller_id and role, never from args
    const caller = resolveCaller(body.caller_id, body.role);
    const args = argsObject(body.args);

    const data = tool.run(caller, args);
    res.json({ ok: true, data });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/reset', (req, res) => {
  try {
    store.reset();
    clearLog();
    res.json({ ok: true, data: { message: 'Data reset to the original files. Action log cleared.' } });
  } catch (err) {
    fail(res, err);
  }
});

module.exports = router;