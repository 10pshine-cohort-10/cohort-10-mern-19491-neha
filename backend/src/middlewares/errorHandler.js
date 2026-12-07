// @ts-check
const logger = require('../config/logger');
const { AppError, NotFoundError } = require('../utils/errors');

/**
 * @typedef {Error & {
 *   status?: number,
 *   type?: string,
 *   code?: number,
 *   path?: string,
 *   value?: unknown,
 *   keyValue?: Record<string, unknown>,
 *   errors?: Record<string, { path: string, message: string }>
 * }} UnknownError
 */

/**
 * @param {UnknownError} err
 * @returns {InstanceType<typeof AppError>}
 */
function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err.name === 'ValidationError' && err.errors) {
    const details = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    return new AppError('Validation failed', 400, 'VALIDATION_ERROR', details);
  }

  if (err.name === 'CastError') {
    return new AppError(`Invalid ${err.path}: ${String(err.value)}`, 400, 'INVALID_ID');
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return new AppError(`Duplicate value for ${field}`, 409, 'DUPLICATE_KEY');
  }

  if (err.type === 'entity.too.large') {
    return new AppError('Payload too large', 413, 'PAYLOAD_TOO_LARGE');
  }

  if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported') {
    return new AppError('Unsupported media type', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return new AppError('Invalid JSON payload', 400, 'INVALID_JSON');
  }

  return new AppError('Internal server error', 500, 'INTERNAL_ERROR');
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function notFoundHandler(req, _res, next) {
  // req.path, not req.originalUrl: the message is logged and returned to the client,
  // and query strings can contain tokens or personal data.
  next(new NotFoundError(`Route not found: ${req.method} ${req.path}`));
}

/**
 * @param {UnknownError} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 * @returns {void}
 */
function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);
  const log =
    /** @type {import('express').Request & { log?: import('pino').Logger }} */ (req).log || logger;

  if (normalized.statusCode >= 500) {
    log.error({ err, statusCode: normalized.statusCode }, normalized.message);
  } else {
    log.warn({ err: normalized, statusCode: normalized.statusCode }, normalized.message);
  }

  /** @type {{ success: false, error: { message: string, code: string, details?: unknown } }} */
  const payload = {
    success: false,
    error: {
      message: normalized.message,
      code: normalized.code,
    },
  };

  if (normalized.details !== undefined) {
    payload.error.details = normalized.details;
  }

  res.status(normalized.statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
