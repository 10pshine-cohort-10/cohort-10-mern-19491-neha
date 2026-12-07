// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const env = require('../../../src/config/env');
const userRepository = require('../../../src/repositories/user.repository');
const authService = require('../../../src/services/auth.service');
const { ConflictError, UnauthorizedError } = require('../../../src/utils/errors');

/**
 * @typedef {import('../../../src/models/user.model').UserDocument} UserDocument
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * @param {Promise<unknown>} promise
 * @returns {Promise<unknown>}
 */
async function captureRejection(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('Expected promise to reject, but it resolved');
}

/**
 * Builds an object shaped like a hydrated user document.
 * @param {{ email?: string, name?: string, password?: string }} [overrides]
 * @returns {UserDocument}
 */
function fakeUserDoc(overrides = {}) {
  const now = new Date('2026-01-01T00:00:00Z');
  return /** @type {UserDocument} */ (
    /** @type {unknown} */ ({
      _id: new mongoose.Types.ObjectId(),
      email: 'jane@example.com',
      name: 'Jane',
      createdAt: now,
      updatedAt: now,
      ...overrides,
    })
  );
}

describe('auth.service', () => {
  const plainPassword = 'correct horse battery';
  /** @type {string} */
  let storedHash;

  before(async () => {
    // Low cost factor keeps the suite fast; the service's own cost is asserted separately.
    storedHash = await bcrypt.hash(plainPassword, 4);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('uses a bcrypt cost factor of at least 12', () => {
    expect(authService.BCRYPT_SALT_ROUNDS).to.be.at.least(12);
  });

  describe('signup', () => {
    it('stores a bcrypt hash (never the plain password) and returns no hash', async () => {
      const createUser = sinon
        .stub(userRepository, 'createUser')
        .callsFake(async (data) => fakeUserDoc({ email: data.email, name: data.name }));

      const user = await authService.signup({
        email: 'jane@example.com',
        password: plainPassword,
        name: 'Jane',
      });

      sinon.assert.calledOnce(createUser);
      const saved = createUser.firstCall.args[0];
      expect(saved.password).to.not.equal(plainPassword);
      expect(bcrypt.getRounds(saved.password)).to.equal(authService.BCRYPT_SALT_ROUNDS);
      expect(await bcrypt.compare(plainPassword, saved.password)).to.equal(true);

      expect(user).to.have.all.keys('id', 'email', 'name', 'createdAt', 'updatedAt');
      expect(user).to.not.have.property('password');
      expect(user.email).to.equal('jane@example.com');
    });

    it('propagates ConflictError for a duplicate email', async () => {
      const conflict = new ConflictError('Email is already registered');
      sinon.stub(userRepository, 'createUser').rejects(conflict);

      const err = await captureRejection(
        authService.signup({ email: 'jane@example.com', password: plainPassword, name: 'Jane' })
      );

      expect(err).to.equal(conflict);
    });
  });

  describe('login', () => {
    it('returns a verifiable HS256 token with sub and jti, plus the safe user', async () => {
      const doc = fakeUserDoc({ password: storedHash });
      const findByEmail = sinon.stub(userRepository, 'findByEmail').resolves(doc);

      const { token, user } = await authService.login({
        email: 'jane@example.com',
        password: plainPassword,
      });

      sinon.assert.calledOnceWithExactly(findByEmail, 'jane@example.com', { withPassword: true });

      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
      if (typeof decoded === 'string') {
        throw new Error('Expected an object payload');
      }
      expect(decoded.sub).to.equal(String(doc._id));
      expect(decoded.jti).to.match(UUID_PATTERN);
      expect(Number(decoded.exp) - Number(decoded.iat)).to.equal(60 * 60);
      expect(jwt.decode(token, { complete: true })?.header.alg).to.equal('HS256');

      expect(user.id).to.equal(String(doc._id));
      expect(user).to.not.have.property('password');
    });

    it('issues a different jti on every login', async () => {
      sinon.stub(userRepository, 'findByEmail').resolves(fakeUserDoc({ password: storedHash }));
      const credentials = { email: 'jane@example.com', password: plainPassword };

      const first = jwt.decode((await authService.login(credentials)).token);
      const second = jwt.decode((await authService.login(credentials)).token);

      expect(first).to.be.an('object');
      expect(second).to.be.an('object');
      expect(/** @type {{ jti: string }} */ (first).jti).to.not.equal(
        /** @type {{ jti: string }} */ (second).jti
      );
    });

    it('throws the identical error for an unknown email and a wrong password', async () => {
      const findByEmail = sinon.stub(userRepository, 'findByEmail');

      findByEmail.resolves(null);
      const unknownEmailErr = await captureRejection(
        authService.login({ email: 'nobody@example.com', password: plainPassword })
      );

      findByEmail.resolves(fakeUserDoc({ password: storedHash }));
      const wrongPasswordErr = await captureRejection(
        authService.login({ email: 'jane@example.com', password: 'wrong password!' })
      );

      for (const err of [unknownEmailErr, wrongPasswordErr]) {
        expect(err).to.be.instanceOf(UnauthorizedError);
        expect(err).to.have.property('message', 'Invalid email or password');
        expect(err).to.have.property('statusCode', 401);
        expect(err).to.have.property('code', 'UNAUTHORIZED');
      }
    });

    it('propagates unexpected repository errors', async () => {
      const dbError = new Error('connection lost');
      sinon.stub(userRepository, 'findByEmail').rejects(dbError);

      const err = await captureRejection(
        authService.login({ email: 'jane@example.com', password: plainPassword })
      );

      expect(err).to.equal(dbError);
    });
  });

  describe('logout', () => {
    it('revokes the jti until the token expiry (exp seconds -> Date)', async () => {
      const revokeToken = sinon.stub(userRepository, 'revokeToken').resolves();
      const exp = 1893456000; // 2030-01-01T00:00:00Z

      await authService.logout({ jti: 'jti-1', exp });

      sinon.assert.calledOnce(revokeToken);
      const [jti, expiresAt] = revokeToken.firstCall.args;
      expect(jti).to.equal('jti-1');
      expect(expiresAt.toISOString()).to.equal('2030-01-01T00:00:00.000Z');
    });

    it('propagates repository errors', async () => {
      const dbError = new Error('write failed');
      sinon.stub(userRepository, 'revokeToken').rejects(dbError);

      const err = await captureRejection(authService.logout({ jti: 'jti-1', exp: 1893456000 }));

      expect(err).to.equal(dbError);
    });
  });

  describe('getProfile', () => {
    it('returns the safe user when found', async () => {
      const doc = fakeUserDoc({ password: storedHash });
      sinon.stub(userRepository, 'findById').resolves(doc);

      const user = await authService.getProfile(String(doc._id));

      expect(user).to.deep.equal({
        id: String(doc._id),
        email: doc.email,
        name: doc.name,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      });
    });

    it('throws UnauthorizedError when the user no longer exists', async () => {
      sinon.stub(userRepository, 'findById').resolves(null);

      const err = await captureRejection(authService.getProfile('64b000000000000000000000'));

      expect(err).to.be.instanceOf(UnauthorizedError);
    });
  });
});
