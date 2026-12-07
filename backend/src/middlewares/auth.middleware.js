// @ts-check
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../config/logger');
const userRepository = require('../repositories/user.repository');
const { UnauthorizedError } = require('../utils/errors');

const BEARER_PATTERN = /^Bearer ([^\s]+)$/i;
const INVALID_TOKEN_MESSAGE = 'Invalid or expired token';

/**
 * Logs why authentication failed. Only method, path and (if known) user id are
 * logged, never the token, the header, or the full URL.
 * @param {import('express').Request} req
 * @param {string} reason
 * @param {string} [userId]
 * @returns {void}
 */
function logRejection(req, reason, userId) {
  logger.debug({ method: req.method, path: req.path, reason, userId }, 'Authentication rejected');
}

/**
 * Requires `Authorization: Bearer <jwt>`. Verifies the signature (HS256 only) and
 * expiry, rejects revoked tokens, and attaches `req.user = { id, jti, exp }`.
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization;
    if (!header) {
      logRejection(req, 'missing_header');
      throw new UnauthorizedError('Authentication required');
    }

    const match = BEARER_PATTERN.exec(header);
    if (!match) {
      logRejection(req, 'malformed_header');
      throw new UnauthorizedError('Authentication required');
    }

    /** @type {string | import('jsonwebtoken').JwtPayload} */
    let payload;
    try {
      payload = jwt.verify(match[1], env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (verifyErr) {
      const errName = verifyErr instanceof Error ? verifyErr.name : 'unknown';
      logRejection(req, `verify_failed:${errName}`);
      throw new UnauthorizedError(INVALID_TOKEN_MESSAGE);
    }

    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0 ||
      typeof payload.exp !== 'number'
    ) {
      logRejection(req, 'missing_claims');
      throw new UnauthorizedError(INVALID_TOKEN_MESSAGE);
    }

    if (await userRepository.isTokenRevoked(payload.jti)) {
      logRejection(req, 'revoked', payload.sub);
      throw new UnauthorizedError(INVALID_TOKEN_MESSAGE);
    }

    req.user = { id: payload.sub, jti: payload.jti, exp: payload.exp };
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { authenticate, INVALID_TOKEN_MESSAGE };
