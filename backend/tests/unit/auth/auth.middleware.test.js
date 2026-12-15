// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const userRepository = require('../../../src/repositories/user.repository');
const { authenticate, INVALID_TOKEN_MESSAGE } = require('../../../src/middlewares/auth.middleware');
const { UnauthorizedError } = require('../../../src/utils/errors');

const USER_ID = '64b000000000000000000001';
const WRONG_SECRET = 'a-different-fake-secret-that-is-also-long-enough-000000';

/**
 * @param {string | undefined} authorization
 * @returns {import('express').Request}
 */
function fakeRequest(authorization) {
  const headers = authorization === undefined ? {} : { authorization };
  return /** @type {import('express').Request} */ (
    /** @type {unknown} */ ({ headers, method: 'GET', path: '/api/auth/me' })
  );
}

const res = /** @type {import('express').Response} */ (/** @type {unknown} */ ({}));

/**
 * Signs a token with the test secret, or another secret if given.
 * @param {Record<string, unknown>} payload
 * @param {import('jsonwebtoken').SignOptions} [options]
 * @param {string} [secret]
 * @returns {string}
 */
function signToken(payload, options = {}, secret = env.JWT_SECRET) {
  return jwt.sign(payload, secret, { algorithm: 'HS256', ...options });
}

/**
 * Asserts `next` was called once with a 401 UnauthorizedError and returns it.
 * @param {import('sinon').SinonSpy} next
 * @returns {InstanceType<typeof UnauthorizedError>}
 */
function expectUnauthorized(next) {
  sinon.assert.calledOnce(next);
  const err = next.firstCall.args[0];
  expect(err).to.be.instanceOf(UnauthorizedError);
  expect(err).to.have.property('statusCode', 401);
  return err;
}

describe('auth.middleware authenticate', () => {
  /** @type {import('sinon').SinonSpy} */
  let next;
  /** @type {import('sinon').SinonStub} */
  let isTokenRevoked;

  beforeEach(() => {
    next = sinon.spy();
    isTokenRevoked = /** @type {import('sinon').SinonStub} */ (
      sinon.stub(userRepository, 'isTokenRevoked')
    );
    isTokenRevoked.resolves(false);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('rejects a request with no Authorization header', async () => {
    const req = fakeRequest(undefined);

    await authenticate(req, res, next);

    expectUnauthorized(next);
    expect(req.user).to.equal(undefined);
    sinon.assert.notCalled(isTokenRevoked);
  });

  for (const header of ['Basic dXNlcjpwYXNz', 'Bearer', 'Bearer ', 'Bearer a b']) {
    it(`rejects a malformed Authorization header: "${header}"`, async () => {
      const req = fakeRequest(header);

      await authenticate(req, res, next);

      expectUnauthorized(next);
      expect(req.user).to.equal(undefined);
      sinon.assert.notCalled(isTokenRevoked);
    });
  }

  it('rejects a token with an invalid signature', async () => {
    const token = signToken({ sub: USER_ID }, { jwtid: 'jti-1', expiresIn: '1h' }, WRONG_SECRET);

    await authenticate(fakeRequest(`Bearer ${token}`), res, next);

    const err = expectUnauthorized(next);
    expect(err.message).to.equal(INVALID_TOKEN_MESSAGE);
    sinon.assert.notCalled(isTokenRevoked);
  });

  it('rejects an expired token', async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const token = signToken({
      sub: USER_ID,
      jti: 'jti-1',
      iat: nowSeconds - 7200,
      exp: nowSeconds - 3600,
    });

    await authenticate(fakeRequest(`Bearer ${token}`), res, next);

    const err = expectUnauthorized(next);
    expect(err.message).to.equal(INVALID_TOKEN_MESSAGE);
    sinon.assert.notCalled(isTokenRevoked);
  });

  it('rejects an unsigned token (alg: none)', async () => {
    const token = jwt.sign({ sub: USER_ID, jti: 'jti-1' }, '', {
      algorithm: 'none',
      expiresIn: '1h',
    });

    await authenticate(fakeRequest(`Bearer ${token}`), res, next);

    expectUnauthorized(next);
    sinon.assert.notCalled(isTokenRevoked);
  });

  it('rejects a token without a jti', async () => {
    const token = signToken({ sub: USER_ID }, { expiresIn: '1h' });

    await authenticate(fakeRequest(`Bearer ${token}`), res, next);

    expectUnauthorized(next);
    sinon.assert.notCalled(isTokenRevoked);
  });

  it('rejects a revoked token', async () => {
    isTokenRevoked.resolves(true);
    const token = signToken({ sub: USER_ID }, { jwtid: 'jti-revoked', expiresIn: '1h' });
    const req = fakeRequest(`Bearer ${token}`);

    await authenticate(req, res, next);

    expectUnauthorized(next);
    sinon.assert.calledOnceWithExactly(isTokenRevoked, 'jti-revoked');
    expect(req.user).to.equal(undefined);
  });

  it('does not leak the jwt library error message to the client', async () => {
    sinon.stub(jwt, 'verify').throws(new Error('internal jwt detail: invalid signature xyz'));

    await authenticate(fakeRequest('Bearer some.token.value'), res, next);

    const err = expectUnauthorized(next);
    expect(err.message).to.equal(INVALID_TOKEN_MESSAGE);
  });

  it('verifies with the HS256 algorithm allowlist and the configured secret', async () => {
    const verify = /** @type {import('sinon').SinonStub} */ (sinon.stub(jwt, 'verify'));
    verify.returns({ sub: USER_ID, jti: 'jti-1', exp: 1893456000 });

    await authenticate(fakeRequest('Bearer some.token.value'), res, next);

    sinon.assert.calledOnceWithExactly(verify, 'some.token.value', env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
  });

  it('forwards repository errors to next', async () => {
    const dbError = new Error('read failed');
    isTokenRevoked.rejects(dbError);
    const token = signToken({ sub: USER_ID }, { jwtid: 'jti-1', expiresIn: '1h' });

    await authenticate(fakeRequest(`Bearer ${token}`), res, next);

    sinon.assert.calledOnceWithExactly(next, dbError);
  });

  it('accepts a lowercase "bearer" scheme', async () => {
    const token = signToken({ sub: USER_ID }, { jwtid: 'jti-lower', expiresIn: '1h' });
    const req = fakeRequest(`bearer ${token}`);

    await authenticate(req, res, next);

    sinon.assert.calledOnceWithExactly(next);
    expect(req.user).to.include({ id: USER_ID, jti: 'jti-lower' });
  });

  it('attaches req.user and calls next() for a valid token', async () => {
    const token = signToken({ sub: USER_ID }, { jwtid: 'jti-valid', expiresIn: '1h' });
    const decoded = /** @type {import('jsonwebtoken').JwtPayload} */ (jwt.decode(token));
    const req = fakeRequest(`Bearer ${token}`);

    await authenticate(req, res, next);

    sinon.assert.calledOnceWithExactly(next);
    sinon.assert.calledOnceWithExactly(isTokenRevoked, 'jti-valid');
    expect(req.user).to.deep.equal({ id: USER_ID, jti: 'jti-valid', exp: decoded.exp });
  });
});
