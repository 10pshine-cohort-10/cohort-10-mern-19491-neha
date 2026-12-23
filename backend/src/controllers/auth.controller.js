// @ts-check
const logger = require('../config/logger');
const authService = require('../services/auth.service');
const { disconnectTokenSockets } = require('../realtime/socket');
const { UnauthorizedError } = require('../utils/errors');

/**
 * @typedef {import('../validators/auth.validator').SignupBody} SignupBody
 * @typedef {import('../validators/auth.validator').LoginBody} LoginBody
 * @typedef {import('../types/express').AuthUser} AuthUser
 */

/**
 * Returns the authenticated user set by the auth middleware, or throws if the
 * route was mounted without it.
 * @param {import('express').Request} req
 * @returns {AuthUser}
 */
function requireAuthUser(req) {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  return req.user;
}

/**
 * POST /api/auth/signup
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function signup(req, res, next) {
  try {
    const { email, password, name } = /** @type {SignupBody} */ (req.body);
    const user = await authService.signup({ email, password, name });
    logger.info({ userId: user.id }, 'User signed up');
    res.status(201).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function login(req, res, next) {
  try {
    const { email, password } = /** @type {LoginBody} */ (req.body);
    const { token, user } = await authService.login({ email, password });
    logger.info({ userId: user.id }, 'User logged in');
    res.status(200).json({ success: true, data: { token, user } });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function logout(req, res, next) {
  try {
    const { id, jti, exp } = requireAuthUser(req);
    await authService.logout({ jti, exp });
    logger.info({ userId: id }, 'User logged out');
    // Close the real-time connections of this token only. Other tabs with another token stay connected.
    try {
      await disconnectTokenSockets(id, jti);
    } catch {
      logger.warn({ userId: id }, 'Could not disconnect sockets after logout');
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function me(req, res, next) {
  try {
    const { id } = requireAuthUser(req);
    const user = await authService.getProfile(id);
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

module.exports = { signup, login, logout, me };
