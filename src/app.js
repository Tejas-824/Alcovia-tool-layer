const express = require('express');
const toolsRouter = require('./routes/tools');

const app = express();

app.use(express.json({ limit: '100kb' }));
app.use(toolsRouter);

// Any other address
app.use((req, res) => {
  res.status(404).json({ ok: false, error: { code: 'not_found', message: 'No such endpoint.' } });
});

// Broken JSON, or a body that is too big
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(400).json({
      ok: false,
      error: { code: 'invalid_request', message: 'The request body is not valid JSON or is too large.' },
    });
  }
  console.error(err);
  return res.status(500).json({
    ok: false,
    error: { code: 'invalid_request', message: 'Unexpected server error.' },
  });
});

module.exports = app;