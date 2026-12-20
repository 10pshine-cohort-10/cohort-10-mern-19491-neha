// @ts-check
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../config/logger');
const userRepository = require('../repositories/user.repository');
const { AppError, UnauthorizedError } = require('../utils/errors');

const BCRYPT_SALT_ROUNDS = 12;
const JWT_ALGORITHM = 'HS256';
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

/**
 * @typedef {import('../models/user.model').UserDocument} UserDocument
 */

/**
 * Public representation of a user. Never contains the password hash.
 * @typedef {Object} SafeUser
 * @property {string} id
 * @property {string} email
 * @property {string} name
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * @typedef {Object} SignupInput
 * @property {string} email
 * @property {string} password
 * @property {string} name
 */

/**
 * @typedef {Object} LoginInput
 * @property {string} email
 * @property {string} password
 */

/**
 * @typedef {Object} LoginResult
 * @property {string} token
 * @property {SafeUser} user
 */

/**
 * @typedef {Object} LogoutInput
 * @property {string} jti
 * @property {number} exp Unix timestamp in seconds.
 */

/** @type {Promise<string> | undefined} */
let dummyHashPromise;

/**
 * A hash of a random value, compared against when the email is unknown so that
 * login takes about the same time whether or not the account exists.
 * @returns {Promise<string>}
 */
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash(crypto.randomUUID(), BCRYPT_SALT_ROUNDS);
  }
  return dummyHashPromise;
}

/**
 * Allowlists public fields, so new sensitive fields never leak by default.
 * @param {UserDocument} user
 * @returns {SafeUser}
 */
function toSafeUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Rethrows AppErrors as-is; logs anything unexpected (without the raw error,
 * which may carry user data) and rethrows it for the global error handler.
 * @param {string} operation
 * @param {unknown} err
 * @returns {never}
 */
function rethrow(operation, err) {
  if (!(err instanceof AppError)) {
    const errName = err instanceof Error ? err.name : typeof err;
    logger.error({ operation, errName }, 'Auth service operation failed');
  }
  throw err;
}

/**
 * @param {SignupInput} input
 * @returns {Promise<SafeUser>}
 */
async function signup({ email, password, name }) {
  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const user = await userRepository.createUser({ email, password: passwordHash, name });
    return toSafeUser(user);
  } catch (err) {
    return rethrow('signup', err);
  }
}

/**
 * @param {LoginInput} input
 * @returns {Promise<LoginResult>}
 */
async function login({ email, password }) {
  try {
    const user = await userRepository.findByEmail(email, { withPassword: true });
    if (!user) {
      await bcrypt.compare(password, await getDummyHash());
      // No email in the log: it is personal data.
      logger.info('Login failed');
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      logger.info('Login failed');
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const userId = String(user._id);
    const token = jwt.sign({ sub: userId }, env.JWT_SECRET, {
      algorithm: JWT_ALGORITHM,
      // Format is validated against /^\d+[smhd]$/ in config/env.js.
      expiresIn: /** @type {import('jsonwebtoken').SignOptions['expiresIn']} */ (
        env.JWT_EXPIRES_IN
      ),
      jwtid: crypto.randomUUID(),
    });

    return { token, user: toSafeUser(user) };
  } catch (err) {
    return rethrow('login', err);
  }
}

/**
 * @param {LogoutInput} input
 * @returns {Promise<void>}
 */
async function logout({ jti, exp }) {
  try {
    await userRepository.revokeToken(jti, new Date(exp * 1000));
  } catch (err) {
    rethrow('logout', err);
  }
}

/**
 * @param {string} userId
 * @returns {Promise<SafeUser>}
 */
async function getProfile(userId) {
  try {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User no longer exists');
    }
    return toSafeUser(user);
  } catch (err) {
    return rethrow('getProfile', err);
  }
}

module.exports = {
  signup,
  login,
  logout,
  getProfile,
  BCRYPT_SALT_ROUNDS,
  JWT_ALGORITHM,
  INVALID_CREDENTIALS_MESSAGE,
};
