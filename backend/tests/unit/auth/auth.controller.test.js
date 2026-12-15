// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const authService = require('../../../src/services/auth.service');
const authController = require('../../../src/controllers/auth.controller');
const { ConflictError, UnauthorizedError } = require('../../../src/utils/errors');

/**
 * @typedef {Object} FakeResponse
 * @property {import('sinon').SinonStub} status
 * @property {import('sinon').SinonStub} json
 * @property {import('sinon').SinonStub} send
 * @property {import('sinon').SinonStub} end
 */

/**
 * @param {Record<string, unknown>} props
 * @returns {import('express').Request}
 */
function fakeRequest(props) {
  return /** @type {import('express').Request} */ (/** @type {unknown} */ (props));
}

/**
 * @returns {{ res: import('express').Response, fake: FakeResponse }}
 */
function fakeResponse() {
  /** @type {FakeResponse} */
  const fake = {
    status: sinon.stub(),
    json: sinon.stub(),
    send: sinon.stub(),
    end: sinon.stub(),
  };
  fake.status.returns(fake);
  fake.json.returns(fake);
  fake.send.returns(fake);
  fake.end.returns(fake);
  return { res: /** @type {import('express').Response} */ (/** @type {unknown} */ (fake)), fake };
}

/**
 * Asserts the response was never written to.
 * @param {FakeResponse} fake
 * @returns {void}
 */
function assertNothingSent(fake) {
  sinon.assert.notCalled(fake.status);
  sinon.assert.notCalled(fake.json);
  sinon.assert.notCalled(fake.send);
  sinon.assert.notCalled(fake.end);
}

const safeUser = {
  id: '64b000000000000000000001',
  email: 'jane@example.com',
  name: 'Jane',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};
const authUser = { id: safeUser.id, jti: 'jti-1', exp: 1893456000 };

describe('auth.controller', () => {
  /** @type {import('sinon').SinonSpy} */
  let next;

  beforeEach(() => {
    next = sinon.spy();
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('signup', () => {
    const body = { email: 'jane@example.com', password: 'password123', name: 'Jane' };

    it('responds 201 with the created user', async () => {
      const signup = sinon.stub(authService, 'signup').resolves(safeUser);
      const { res, fake } = fakeResponse();

      await authController.signup(fakeRequest({ body }), res, next);

      sinon.assert.calledOnceWithExactly(signup, body);
      sinon.assert.calledOnceWithExactly(fake.status, 201);
      sinon.assert.calledOnceWithExactly(fake.json, { success: true, data: { user: safeUser } });
      sinon.assert.notCalled(next);
    });

    it('forwards service errors to next without responding', async () => {
      const conflict = new ConflictError('Email is already registered');
      sinon.stub(authService, 'signup').rejects(conflict);
      const { res, fake } = fakeResponse();

      await authController.signup(fakeRequest({ body }), res, next);

      sinon.assert.calledOnceWithExactly(next, conflict);
      assertNothingSent(fake);
    });
  });

  describe('login', () => {
    const body = { email: 'jane@example.com', password: 'password123' };

    it('responds 200 with the token and user', async () => {
      const login = sinon
        .stub(authService, 'login')
        .resolves({ token: 'signed.jwt', user: safeUser });
      const { res, fake } = fakeResponse();

      await authController.login(fakeRequest({ body }), res, next);

      sinon.assert.calledOnceWithExactly(login, body);
      sinon.assert.calledOnceWithExactly(fake.status, 200);
      sinon.assert.calledOnceWithExactly(fake.json, {
        success: true,
        data: { token: 'signed.jwt', user: safeUser },
      });
      sinon.assert.notCalled(next);
    });

    it('forwards service errors to next without responding', async () => {
      const unauthorized = new UnauthorizedError('Invalid email or password');
      sinon.stub(authService, 'login').rejects(unauthorized);
      const { res, fake } = fakeResponse();

      await authController.login(fakeRequest({ body }), res, next);

      sinon.assert.calledOnceWithExactly(next, unauthorized);
      assertNothingSent(fake);
    });
  });

  describe('logout', () => {
    it('revokes the current token and responds 204 with no body', async () => {
      const logout = sinon.stub(authService, 'logout').resolves();
      const { res, fake } = fakeResponse();

      await authController.logout(fakeRequest({ user: authUser }), res, next);

      sinon.assert.calledOnceWithExactly(logout, { jti: authUser.jti, exp: authUser.exp });
      sinon.assert.calledOnceWithExactly(fake.status, 204);
      sinon.assert.calledOnce(fake.end);
      sinon.assert.notCalled(fake.json);
      sinon.assert.notCalled(next);
    });

    it('forwards service errors to next without responding', async () => {
      const dbError = new Error('write failed');
      sinon.stub(authService, 'logout').rejects(dbError);
      const { res, fake } = fakeResponse();

      await authController.logout(fakeRequest({ user: authUser }), res, next);

      sinon.assert.calledOnceWithExactly(next, dbError);
      assertNothingSent(fake);
    });

    it('forwards UnauthorizedError when req.user is missing', async () => {
      const logout = sinon.stub(authService, 'logout');
      const { res, fake } = fakeResponse();

      await authController.logout(fakeRequest({}), res, next);

      sinon.assert.notCalled(logout);
      sinon.assert.calledOnce(next);
      expect(next.firstCall.args[0]).to.be.instanceOf(UnauthorizedError);
      assertNothingSent(fake);
    });
  });

  describe('me', () => {
    it('responds 200 with the current user', async () => {
      const getProfile = sinon.stub(authService, 'getProfile').resolves(safeUser);
      const { res, fake } = fakeResponse();

      await authController.me(fakeRequest({ user: authUser }), res, next);

      sinon.assert.calledOnceWithExactly(getProfile, authUser.id);
      sinon.assert.calledOnceWithExactly(fake.status, 200);
      sinon.assert.calledOnceWithExactly(fake.json, { success: true, data: { user: safeUser } });
      sinon.assert.notCalled(next);
    });

    it('forwards service errors to next without responding', async () => {
      const unauthorized = new UnauthorizedError('User no longer exists');
      sinon.stub(authService, 'getProfile').rejects(unauthorized);
      const { res, fake } = fakeResponse();

      await authController.me(fakeRequest({ user: authUser }), res, next);

      sinon.assert.calledOnceWithExactly(next, unauthorized);
      assertNothingSent(fake);
    });
  });
});
