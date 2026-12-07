// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const {
  signupSchema,
  loginSchema,
  validate,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_BYTES,
} = require('../../../src/validators/auth.validator');
const { USER_NAME_MAX_LENGTH } = require('../../../src/models/user.model');
const { ValidationError } = require('../../../src/utils/errors');

/**
 * @typedef {import('../../../src/validators/auth.validator').FieldError} FieldError
 */

/**
 * @param {unknown} body
 * @returns {import('express').Request}
 */
function fakeRequest(body) {
  return /** @type {import('express').Request} */ (/** @type {unknown} */ ({ body }));
}

const res = /** @type {import('express').Response} */ (/** @type {unknown} */ ({}));

/**
 * Returns the field names of a failed parse, or [] if it succeeded.
 * @param {import('zod').ZodSafeParseResult<unknown>} result
 * @returns {string[]}
 */
function failedFields(result) {
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

const validSignup = { email: 'jane@example.com', password: 'password123', name: 'Jane' };

describe('auth.validator', () => {
  afterEach(() => {
    sinon.restore();
  });

  describe('signupSchema', () => {
    it('accepts a valid body', () => {
      const result = signupSchema.safeParse(validSignup);

      expect(result.success).to.equal(true);
    });

    it('trims and lowercases the email, and trims the name', () => {
      const result = signupSchema.parse({
        ...validSignup,
        email: '  Jane.Doe@Example.COM ',
        name: '  Jane  ',
      });

      expect(result.email).to.equal('jane.doe@example.com');
      expect(result.name).to.equal('Jane');
    });

    it('does not trim or otherwise alter the password', () => {
      const result = signupSchema.parse({ ...validSignup, password: '  spaced pass  ' });

      expect(result.password).to.equal('  spaced pass  ');
    });

    it('strips unknown fields', () => {
      const result = signupSchema.parse({ ...validSignup, role: 'admin' });

      expect(result).to.not.have.property('role');
    });

    it('rejects a missing or invalid email', () => {
      expect(
        failedFields(signupSchema.safeParse({ ...validSignup, email: undefined }))
      ).to.deep.equal(['email']);
      expect(
        failedFields(signupSchema.safeParse({ ...validSignup, email: 'not-an-email' }))
      ).to.deep.equal(['email']);
    });

    it(`enforces the ${PASSWORD_MIN_LENGTH}-character password minimum`, () => {
      const tooShort = 'a'.repeat(PASSWORD_MIN_LENGTH - 1);
      const minimum = 'a'.repeat(PASSWORD_MIN_LENGTH);

      expect(
        failedFields(signupSchema.safeParse({ ...validSignup, password: tooShort }))
      ).to.deep.equal(['password']);
      expect(signupSchema.safeParse({ ...validSignup, password: minimum }).success).to.equal(true);
    });

    it(`enforces the ${PASSWORD_MAX_BYTES}-character password maximum`, () => {
      const maximum = 'a'.repeat(PASSWORD_MAX_BYTES);
      const tooLong = 'a'.repeat(PASSWORD_MAX_BYTES + 1);

      expect(signupSchema.safeParse({ ...validSignup, password: maximum }).success).to.equal(true);
      expect(
        failedFields(signupSchema.safeParse({ ...validSignup, password: tooLong }))
      ).to.deep.equal(['password']);
    });

    it(`rejects passwords over ${PASSWORD_MAX_BYTES} UTF-8 bytes even when under the character limit`, () => {
      // 'é' is 2 bytes in UTF-8.
      const atByteLimit = 'é'.repeat(PASSWORD_MAX_BYTES / 2);
      const overByteLimit = 'é'.repeat(PASSWORD_MAX_BYTES / 2 + 1);

      expect(overByteLimit.length).to.be.below(PASSWORD_MAX_BYTES);
      expect(signupSchema.safeParse({ ...validSignup, password: atByteLimit }).success).to.equal(
        true
      );
      expect(
        failedFields(signupSchema.safeParse({ ...validSignup, password: overByteLimit }))
      ).to.deep.equal(['password']);
    });

    it('rejects a missing, blank or too-long name', () => {
      for (const name of [undefined, '   ', 'a'.repeat(USER_NAME_MAX_LENGTH + 1)]) {
        expect(failedFields(signupSchema.safeParse({ ...validSignup, name }))).to.deep.equal([
          'name',
        ]);
      }
      expect(
        signupSchema.safeParse({ ...validSignup, name: 'a'.repeat(USER_NAME_MAX_LENGTH) }).success
      ).to.equal(true);
    });

    it('rejects non-string values', () => {
      const result = signupSchema.safeParse({ email: 123, password: ['x'], name: { $ne: '' } });

      expect(new Set(failedFields(result))).to.deep.equal(new Set(['email', 'password', 'name']));
    });
  });

  describe('loginSchema', () => {
    it('accepts a valid body and normalizes the email', () => {
      const result = loginSchema.parse({ email: ' Jane@Example.com ', password: 'x' });

      expect(result).to.deep.equal({ email: 'jane@example.com', password: 'x' });
    });

    it('does not apply signup password rules (any non-empty password is accepted)', () => {
      expect(
        loginSchema.safeParse({ email: 'jane@example.com', password: 'short' }).success
      ).to.equal(true);
    });

    it('rejects a missing email and an empty password', () => {
      expect(failedFields(loginSchema.safeParse({ password: 'x' }))).to.deep.equal(['email']);
      expect(
        failedFields(loginSchema.safeParse({ email: 'jane@example.com', password: '' }))
      ).to.deep.equal(['password']);
    });
  });

  describe('validate middleware', () => {
    it('replaces req.body with the parsed data and calls next() with no error', () => {
      const next = sinon.spy();
      const req = fakeRequest({ ...validSignup, email: ' JANE@example.com', extra: true });

      validate(signupSchema)(req, res, next);

      sinon.assert.calledOnceWithExactly(next);
      expect(req.body).to.deep.equal({ ...validSignup, email: 'jane@example.com' });
    });

    it('forwards a ValidationError with field-level details', () => {
      const next = sinon.spy();
      const originalBody = { email: 'nope', password: 'short' };
      const req = fakeRequest(originalBody);

      validate(signupSchema)(req, res, next);

      sinon.assert.calledOnce(next);
      const err = next.firstCall.args[0];
      expect(err).to.be.instanceOf(ValidationError);
      expect(err).to.have.property('statusCode', 400);
      expect(err).to.have.property('message', 'Validation failed');

      const details = /** @type {FieldError[]} */ (err.details);
      expect(details.map((detail) => detail.field)).to.have.members(['email', 'password', 'name']);
      for (const detail of details) {
        expect(detail.message).to.be.a('string').and.not.equal('');
      }
      expect(req.body).to.equal(originalBody);
    });

    it('reports exactly one error per field, distinguishing missing from wrong type', () => {
      const next = sinon.spy();

      validate(signupSchema)(
        fakeRequest({ email: 123, password: ['x', 'y', 'z', 'a', 'b', 'c', 'd', 'e', 'f'] }),
        res,
        next
      );

      const details = /** @type {FieldError[]} */ (next.firstCall.args[0].details);
      expect(details).to.have.deep.members([
        { field: 'email', message: 'Email must be a string' },
        { field: 'password', message: 'Password must be a string' },
        { field: 'name', message: 'Name is required' },
      ]);
    });

    it('reports a single password error for an over-long password', () => {
      const next = sinon.spy();

      validate(signupSchema)(
        fakeRequest({ ...validSignup, password: 'a'.repeat(PASSWORD_MAX_BYTES + 1) }),
        res,
        next
      );

      const details = /** @type {FieldError[]} */ (next.firstCall.args[0].details);
      expect(details).to.deep.equal([
        { field: 'password', message: `Password must be at most ${PASSWORD_MAX_BYTES} characters` },
      ]);
    });

    it('never echoes the submitted password in error details', () => {
      const next = sinon.spy();
      const secretPassword = 'x'.repeat(PASSWORD_MAX_BYTES + 1);

      validate(signupSchema)(fakeRequest({ ...validSignup, password: secretPassword }), res, next);

      expect(JSON.stringify(next.firstCall.args[0].details)).to.not.include(secretPassword);
    });

    it('treats a missing body as an empty object', () => {
      const next = sinon.spy();

      validate(loginSchema)(fakeRequest(undefined), res, next);

      const err = next.firstCall.args[0];
      expect(err).to.be.instanceOf(ValidationError);
      expect(/** @type {FieldError[]} */ (err.details).map((d) => d.field)).to.have.members([
        'email',
        'password',
      ]);
    });
  });
});
