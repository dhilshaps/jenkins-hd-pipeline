const express = require('express');

const app = express();

app.get('/', (_, res) => res.json({ ok: true, msg: 'Hello from CI/CD!' }));

app.get('/health', (_, res) => res.status(200).send('OK'));

module.exports = app;

