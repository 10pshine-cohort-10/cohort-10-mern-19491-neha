const env = require('../config/env');
const logger = require('../config/logger');
const { AppError, NotFoundError } = require('../utils/errors');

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
    return new AppError(`Invalid ${err.path}: ${err.value}`, 400, 'INVALID_ID');
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return new AppError(`Duplicate value for ${field}`, 409, 'DUPLICATE_KEY');
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return new AppError('Invalid JSON payload', 400, 'INVALID_JSON');
  }

  return new AppError('Internal server error', 500, 'INTERNAL_ERROR');
}

function notFoundHandler(req, _res, next) {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);
  const log = req.log || logger;

  if (normalized.statusCode >= 500) {
    log.error({ err, statusCode: normalized.statusCode }, normalized.message);
  } else {
    log.warn({ err: normalized, statusCode: normalized.statusCode }, normalized.message);
  }

  const payload = {
    success: false,
    error: {
      message: normalized.message,
      code: normalized.code,
    },
  };

  if (normalized.details) {
    payload.error.details = normalized.details;
  }

  if (env.NODE_ENV === 'development') {
    payload.error.stack = err.stack;
  }

  res.status(normalized.statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
