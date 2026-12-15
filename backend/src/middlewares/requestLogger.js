// @ts-check
const pinoHttp = /** @type {typeof import('pino-http').default} */ (
  /** @type {unknown} */ (require('pino-http'))
);
const logger = require('../config/logger');

/**
 * Returns the request path without the query string. Express's `req.path` is used
 * when available; otherwise the query string is stripped from the raw URL.
 * Query strings can carry tokens or personal data, so they are never logged.
 * @param {import('http').IncomingMessage & { path?: unknown }} req
 * @returns {string}
 */
function getPath(req) {
  if (typeof req.path === 'string') {
    return req.path;
  }
  return (req.url || '').split('?')[0];
}

/**
 * @typedef {Object} LoggedRequest
 * @property {string | undefined} id
 * @property {string} method
 * @property {string} path
 * @property {Record<string, string>} headers Sensitive headers are redacted by the logger config.
 * @property {string} remoteAddress
 * @property {number} remotePort
 */

/** @type {import('pino-http').HttpLogger} */
const requestLogger = pinoHttp({
  logger,
  serializers: {
    /**
     * Replaces pino's default request serializer, which logs `originalUrl` and `query`.
     * @param {import('pino-std-serializers').SerializedRequest} req
     * @returns {LoggedRequest}
     */
    req(req) {
      return {
        id: req.id,
        method: req.method,
        path: getPath(req.raw),
        headers: req.headers,
        remoteAddress: req.remoteAddress,
        remotePort: req.remotePort,
      };
    },
  },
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
    return `${req.method} ${getPath(req)} -> ${res.statusCode}`;
  },
  /**
   * @param {import('http').IncomingMessage} req
   * @param {import('http').ServerResponse} res
   * @param {Error} err
   * @returns {string}
   */
  customErrorMessage(req, res, err) {
    return `${req.method} ${getPath(req)} -> ${res.statusCode} (${err.message})`;
  },
});

module.exports = requestLogger;
