// @ts-check
const express = require('express');
const helmet = /** @type {typeof import('helmet').default} */ (
  /** @type {unknown} */ (require('helmet'))
);
const cors = require('cors');
const mongoSanitize = require('express-mongo-sanitize');
const env = require('./config/env');
const requestLogger = require('./middlewares/requestLogger');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const noteRoutes = require('./routes/note.routes');

/** @type {import('express').Express} */
const app = express();

app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(mongoSanitize());
app.use(requestLogger);

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/notes', noteRoutes);

// Must stay last: 404 for unmatched routes, then the global error handler.
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
