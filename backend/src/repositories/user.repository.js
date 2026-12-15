// @ts-check
const mongoose = require('mongoose');
const logger = require('../config/logger');
const { User } = require('../models/user.model');
const { RevokedToken } = require('../models/revokedToken.model');
const { ConflictError } = require('../utils/errors');

const MONGO_DUPLICATE_KEY_CODE = 11000;

/**
 * @typedef {import('../models/user.model').UserDocument} UserDocument
 */

/**
 * @typedef {Object} CreateUserData
 * @property {string} email
 * @property {string} password Already-hashed password.
 * @property {string} name
 */

/**
 * @param {unknown} err
 * @returns {err is { code: number, keyPattern?: Record<string, unknown>, keyValue?: Record<string, unknown> }}
 */
function isDuplicateKeyError(err) {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    /** @type {{ code: unknown }} */ (err).code === MONGO_DUPLICATE_KEY_CODE
  );
}

/**
 * Logs a database failure without the raw error object: Mongo error messages can
 * echo query values (for example an email address in a duplicate-key message).
 * @param {string} operation
 * @param {unknown} err
 * @returns {void}
 */
function logDbError(operation, err) {
  const errName = err instanceof Error ? err.name : typeof err;
  const errCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? /** @type {{ code: unknown }} */ (err).code
      : undefined;
  logger.error({ operation, errName, errCode }, 'User repository operation failed');
}

/**
 * @param {string} email
 * @param {{ withPassword?: boolean }} [options]
 * @returns {Promise<UserDocument | null>}
 */
async function findByEmail(email, { withPassword = false } = {}) {
  try {
    const query = User.findOne({ email: email.trim().toLowerCase() });
    if (withPassword) {
      query.select('+password');
    }
    return await query.exec();
  } catch (err) {
    logDbError('findByEmail', err);
    throw err;
  }
}

/**
 * @param {string} id
 * @returns {Promise<UserDocument | null>}
 */
async function findById(id) {
  try {
    if (!mongoose.isValidObjectId(id)) {
      return null;
    }
    return await User.findById(id).exec();
  } catch (err) {
    logDbError('findById', err);
    throw err;
  }
}

/**
 * @param {CreateUserData} data
 * @returns {Promise<UserDocument>}
 */
async function createUser(data) {
  try {
    return await User.create(data);
  } catch (err) {
    if (isDuplicateKeyError(err) && 'email' in (err.keyPattern || err.keyValue || {})) {
      throw new ConflictError('Email is already registered');
    }
    logDbError('createUser', err);
    throw err;
  }
}

/**
 * Marks a token id as revoked. Idempotent: revoking an already-revoked token succeeds.
 * @param {string} jti
 * @param {Date} expiresAt
 * @returns {Promise<void>}
 */
async function revokeToken(jti, expiresAt) {
  try {
    await RevokedToken.create({ jti, expiresAt });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return;
    }
    logDbError('revokeToken', err);
    throw err;
  }
}

/**
 * @param {string} jti
 * @returns {Promise<boolean>}
 */
async function isTokenRevoked(jti) {
  try {
    const existing = await RevokedToken.exists({ jti }).exec();
    return existing !== null;
  } catch (err) {
    logDbError('isTokenRevoked', err);
    throw err;
  }
}

module.exports = {
  findByEmail,
  findById,
  createUser,
  revokeToken,
  isTokenRevoked,
};
