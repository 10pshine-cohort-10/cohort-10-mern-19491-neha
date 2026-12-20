// @ts-check
const { Types } = require('mongoose');
const logger = require('../config/logger');
const { User } = require('../models/user.model');
const { RevokedToken } = require('../models/revokedToken.model');
const { ConflictError, ValidationError } = require('../utils/errors');

const MONGO_DUPLICATE_KEY_CODE = 11000;

// A MongoDB ObjectId string is exactly 24 hex characters.
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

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
 * @param {unknown} value
 * @returns {boolean}
 */
function isObjectIdValue(value) {
  return (
    value instanceof Types.ObjectId || (typeof value === 'string' && OBJECT_ID_PATTERN.test(value))
  );
}

/**
 * Converts a trusted-looking id into an ObjectId, or throws.
 * Only a 24-hex string or an existing ObjectId is accepted, so an object such as
 * `{ $ne: null }` can never reach a query as an operator.
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {import('mongoose').Types.ObjectId}
 */
function toObjectId(value, fieldName) {
  if (value instanceof Types.ObjectId) {
    return value;
  }
  if (typeof value === 'string' && OBJECT_ID_PATTERN.test(value)) {
    return new Types.ObjectId(value);
  }
  throw new ValidationError(`Invalid ${fieldName}`);
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {string}
 */
function requireString(value, fieldName) {
  if (typeof value !== 'string') {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return value;
}

/**
 * @param {string} email
 * @param {{ withPassword?: boolean }} [options]
 * @returns {Promise<UserDocument | null>}
 */
async function findByEmail(email, { withPassword = false } = {}) {
  const safeEmail = requireString(email, 'email').trim().toLowerCase();
  try {
    const query = User.findOne({ email: { $eq: safeEmail } });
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
  // An id that cannot be an ObjectId cannot match a user.
  if (!isObjectIdValue(id)) {
    return null;
  }
  try {
    return await User.findById(toObjectId(id, 'user id')).exec();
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
  // Copy only the known fields, so extra keys in `data` never reach the database.
  const safeData = {
    email: requireString(data.email, 'email'),
    password: requireString(data.password, 'password'),
    name: requireString(data.name, 'name'),
  };
  try {
    return await User.create(safeData);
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
  const safeJti = requireString(jti, 'jti');
  if (!(expiresAt instanceof Date)) {
    throw new ValidationError('Invalid expiresAt');
  }
  try {
    await RevokedToken.create({ jti: safeJti, expiresAt });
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
  const safeJti = requireString(jti, 'jti');
  try {
    const existing = await RevokedToken.exists({ jti: { $eq: safeJti } }).exec();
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
