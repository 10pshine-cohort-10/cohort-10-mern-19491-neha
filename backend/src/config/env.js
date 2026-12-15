// @ts-check
const dotenv = require('dotenv');

dotenv.config();

/**
 * @typedef {Object} EnvConfig
 * @property {string} NODE_ENV
 * @property {number} PORT
 * @property {string} MONGODB_URI
 * @property {string} CORS_ORIGIN
 * @property {string} LOG_LEVEL
 * @property {string} JWT_SECRET
 * @property {string} JWT_EXPIRES_IN
 * @property {false | string} TRUST_PROXY
 */

const DEFAULT_PORT = 5000;
const JWT_SECRET_MIN_LENGTH = 32;
const JWT_EXPIRES_IN_PATTERN = /^[1-9]\d*[smhd]$/;

const parsedPort = Number.parseInt(process.env.PORT || '', 10);

/**
 * Validates JWT_SECRET. The error message never includes the secret's value.
 * @param {string | undefined} value
 * @returns {string}
 */
function requireJwtSecret(value) {
  if (typeof value !== 'string' || value.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `JWT_SECRET environment variable is required and must be at least ${JWT_SECRET_MIN_LENGTH} characters long (generate one with: openssl rand -hex 32)`
    );
  }
  return value;
}

/**
 * @param {string | undefined} value
 * @returns {string}
 */
function requireJwtExpiresIn(value) {
  if (typeof value !== 'string' || !JWT_EXPIRES_IN_PATTERN.test(value)) {
    throw new Error(
      'JWT_EXPIRES_IN environment variable is required and must look like <positive number><s|m|h|d> (e.g. 15m, 1h, 7d)'
    );
  }
  return value;
}

/**
 * @param {string | undefined} value
 * @returns {false | string}
 */
function parseTrustProxy(value) {
  const trimmed = (value || '').trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'false') {
    return false;
  }
  if (trimmed.toLowerCase() === 'true' || /^\d+$/.test(trimmed)) {
    throw new Error(
      'TRUST_PROXY must be empty, "false", or a proxy address/subnet list (e.g. loopback, 10.0.0.1)'
    );
  }
  return trimmed;
}

/** @type {EnvConfig} */
const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number.isNaN(parsedPort) ? DEFAULT_PORT : parsedPort,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/notes_app',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  JWT_SECRET: requireJwtSecret(process.env.JWT_SECRET),
  JWT_EXPIRES_IN: requireJwtExpiresIn(process.env.JWT_EXPIRES_IN),
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
};

if (env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI environment variable is required in production');
}

module.exports = env;
