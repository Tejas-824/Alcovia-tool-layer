const app = require('./app');

// Render and other hosts set PORT. We use 3000 on your machine.
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Alcovia tool layer running on port ${port}`);
});