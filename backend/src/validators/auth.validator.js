// @ts-check
const { z } = require('zod');
const { USER_NAME_MAX_LENGTH } = require('../models/user.model');
const { ValidationError } = require('../utils/errors');

const PASSWORD_MIN_LENGTH = 8;
/** bcrypt only uses the first 72 bytes of its input. */
const PASSWORD_MAX_BYTES = 72;

/**
 * A string schema whose type error distinguishes a missing value from a wrong type.
 * @param {string} label Field label used in messages, e.g. 'Password'.
 * @returns {z.ZodString}
 */
function requiredString(label) {
  return z.string({
    error: (issue) =>
      issue.input === undefined ? `${label} is required` : `${label} must be a string`,
  });
}

const emailSchema = requiredString('Email')
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Email must be a valid email address' }));

const signupSchema = z.object({
  email: emailSchema,
  password: requiredString('Password')
    // `abort` stops later checks once a length check fails, so a too-long password
    // reports one error rather than both the character and the byte error.
    .min(PASSWORD_MIN_LENGTH, {
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
      abort: true,
    })
    .max(PASSWORD_MAX_BYTES, {
      error: `Password must be at most ${PASSWORD_MAX_BYTES} characters`,
      abort: true,
    })
    .refine((value) => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES, {
      error: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
    }),
  name: requiredString('Name')
    .trim()
    .min(1, 'Name is required')
    .max(USER_NAME_MAX_LENGTH, `Name must be at most ${USER_NAME_MAX_LENGTH} characters`),
});

const loginSchema = z.object({
  email: emailSchema,
  password: requiredString('Password').min(1, 'Password is required'),
});

/**
 * @typedef {z.infer<typeof signupSchema>} SignupBody
 * @typedef {z.infer<typeof loginSchema>} LoginBody
 */

/**
 * @typedef {Object} FieldError
 * @property {string} field
 * @property {string} message
 */

/**
 * @typedef {'body' | 'params' | 'query'} RequestSource
 */

/**
 * Builds middleware that validates `req[source]` (default `req.body`) against `schema`
 * and replaces it with the parsed (normalized) result. Failures go to the error handler
 * as a ValidationError with field-level details.
 * @param {z.ZodType} schema
 * @param {RequestSource} [source='body']
 * @returns {import('express').RequestHandler}
 */
function validate(schema, source = 'body') {
  return function validateRequest(req, _res, next) {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      // Zod can report several issues for one field (for example a type error and a
      // length error); only the first, most fundamental one is returned per field.
      /** @type {Map<string, FieldError>} */
      const byField = new Map();
      for (const issue of result.error.issues) {
        const field = issue.path.map(String).join('.') || source;
        if (!byField.has(field)) {
          byField.set(field, { field, message: issue.message });
        }
      }
      const details = [...byField.values()];
      next(new ValidationError('Validation failed', details));
      return;
    }
    // Express 4 lets us overwrite params and query; the casts are needed because
    // Express types them as string maps, but the parsed data can hold numbers.
    if (source === 'params') {
      req.params = /** @type {import('express').Request['params']} */ (result.data);
    } else if (source === 'query') {
      req.query = /** @type {import('express').Request['query']} */ (result.data);
    } else {
      req.body = result.data;
    }
    next();
  };
}

module.exports = {
  signupSchema,
  loginSchema,
  validate,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_BYTES,
};
