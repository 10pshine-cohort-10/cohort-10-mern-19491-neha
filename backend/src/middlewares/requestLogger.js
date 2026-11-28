// @ts-check
const pinoHttp = /** @type {typeof import('pino-http').default} */ (
  /** @type {unknown} */ (require('pino-http'))
);
const logger = require('../config/logger');

/** @type {import('pino-http').HttpLogger} */
const requestLogger = pinoHttp({
  logger,
  /**
   * @param {import('http').IncomingMessage} _req
   * @param {import('http').ServerResponse} res
   * @param {Error | undefined} err
   * @returns {import('pino').LevelWithSilent}
   */
  customLogLevel(_req, res, err) {
    if (res.statusCode >= 500 || err) {
      return 'error';
    }
    if (res.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  /**
   * @param {import('http').IncomingMessage} req
   * @param {import('http').ServerResponse} res
   * @returns {string}
   */
  customSuccessMessage(req, res) {
    return `${req.method} ${req.url} -> ${res.statusCode}`;
  },
  /**
   * @param {import('http').IncomingMessage} req
   * @param {import('http').ServerResponse} res
   * @param {Error} err
   * @returns {string}
   */
  customErrorMessage(req, res, err) {
    return `${req.method} ${req.url} -> ${res.statusCode} (${err.message})`;
  },
});

module.exports = requestLogger;
