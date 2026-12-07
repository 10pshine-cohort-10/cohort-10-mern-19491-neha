// @ts-check
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { validate, signupSchema, loginSchema } = require('../validators/auth.validator');
const { TooManyRequestsError } = require('../utils/errors');

/**
 * Credential endpoints: 10 requests per 15 minutes per IP.
 * Rejections are forwarded to the global error handler so they use the standard
 * error envelope.
 * @type {Partial<import('express-rate-limit').Options>}
 */
const AUTH_RATE_LIMIT_OPTIONS = {
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, _res, next) {
    next(new TooManyRequestsError('Too many authentication attempts, please try again later'));
  },
};

/** @type {import('express').Router} */
const router = express.Router();

// Separate limiter instances so signup traffic does not use up the login budget.
router.post(
  '/signup',
  rateLimit(AUTH_RATE_LIMIT_OPTIONS),
  validate(signupSchema),
  authController.signup
);
router.post(
  '/login',
  rateLimit(AUTH_RATE_LIMIT_OPTIONS),
  validate(loginSchema),
  authController.login
);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);

module.exports = router;
