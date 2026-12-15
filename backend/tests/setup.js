// @ts-check
// Loaded by Mocha (see .mocharc.json) before any spec file, so it runs before
// src/config/env.js validates the environment at require time.
// These values are fake and only for tests. Never reuse them anywhere else.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-fake-jwt-secret-do-not-use-in-production-0123456789';
process.env.JWT_EXPIRES_IN = '1h';
