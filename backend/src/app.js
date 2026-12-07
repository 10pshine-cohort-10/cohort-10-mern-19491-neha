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

/** @type {import('express').Express} */
const app = express();

// Trust exactly one reverse proxy hop so req.ip (used by the auth rate limiter) is the
// real client IP from X-Forwarded-For. Without a proxy in front, clients could spoof
// that header, so keep this in step with the deployment topology.
app.set('trust proxy', 1);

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

// Must stay last: 404 for unmatched routes, then the global error handler.
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
