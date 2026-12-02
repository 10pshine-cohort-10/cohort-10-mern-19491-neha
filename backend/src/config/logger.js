// @ts-check
const pino = require('pino');
const env = require('./env');

const isDevelopment = env.NODE_ENV === 'development';

/** @type {import('pino').LoggerOptions} */
const loggerOptions = {
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.refreshToken',
    ],
    censor: '[REDACTED]',
  },
  transport: isDevelopment
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
};

/** @type {import('pino').Logger} */
const logger = pino(loggerOptions);

module.exports = logger;
