// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const userRepository = require('../../../src/repositories/user.repository');
const {
  socketAuth,
  emitNoteCreated,
  emitNoteUpdated,
  emitNoteDeleted,
  disconnectTokenSockets,
  setIoForTests,
} = require('../../../src/realtime/socket');

const USER_ID = '64b000000000000000000001';
const NOTE_ID = '64b0000000000000000000aa';
const WRONG_SECRET = 'a-different-fake-secret-that-is-also-long-enough-000000';

/**
 * @typedef {Object} FakeSocket
 * @property {string} id
 * @property {{ auth: Record<string, unknown> }} handshake
 * @property {Record<string, unknown>} data
 * @property {import('sinon').SinonSpy} join
 * @property {import('sinon').SinonSpy} on
 * @property {import('sinon').SinonSpy} disconnect
 */

/**
 * @param {Record<string, unknown>} auth
 * @returns {{ socket: import('socket.io').Socket, fake: FakeSocket }}
 */
function fakeSocket(auth) {
  /** @type {FakeSocket} */
  const fake = {
    id: 'socket-1',
    handshake: { auth },
    data: {},
    join: sinon.spy(),
    on: sinon.spy(),
    disconnect: sinon.spy(),
  };
  return {
    socket: /** @type {import('socket.io').Socket} */ (/** @type {unknown} */ (fake)),
    fake,
  };
}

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
 * A valid token for USER_ID with the given jti.
 * @param {string} [jti]
 * @returns {string}
 */
function validToken(jti = 'jti-1') {
  return signToken({ sub: USER_ID }, { expiresIn: '1h', jwtid: jti });
}

/**
 * Asserts `next` was called once with the generic "Unauthorized" error.
 * @param {import('sinon').SinonSpy} next
 * @returns {void}
 */
function expectUnauthorized(next) {
  sinon.assert.calledOnce(next);
  const err = next.firstCall.args[0];
  expect(err).to.be.instanceOf(Error);
  expect(err.message).to.equal('Unauthorized');
}

/**
 * Calls every 'disconnect' handler the code registered on the fake socket.
 * @param {FakeSocket} fake
 * @returns {void}
 */
function runDisconnectHandlers(fake) {
  for (const call of fake.on.getCalls()) {
    if (call.args[0] === 'disconnect') {
      call.args[1]('client namespace disconnect');
    }
  }
}

describe('realtime/socket', () => {
  afterEach(() => {
    sinon.restore();
    setIoForTests(null);
  });

  describe('socketAuth', () => {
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

    it('rejects a handshake with no token', async () => {
      const { socket, fake } = fakeSocket({});

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
      sinon.assert.notCalled(isTokenRevoked);
    });

    it('rejects a token that is not a string', async () => {
      const { socket, fake } = fakeSocket({ token: 12345 });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
    });

    it('rejects a malformed token', async () => {
      const { socket, fake } = fakeSocket({ token: 'not-a-jwt' });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
    });

    it('rejects a token signed with the wrong secret', async () => {
      const token = signToken({ sub: USER_ID }, { expiresIn: '1h', jwtid: 'jti-1' }, WRONG_SECRET);
      const { socket, fake } = fakeSocket({ token });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
    });

    it('rejects an expired token', async () => {
      const exp = Math.floor(Date.now() / 1000) - 60;
      const token = signToken({ sub: USER_ID, exp }, { jwtid: 'jti-1' });
      const { socket, fake } = fakeSocket({ token });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
    });

    it('rejects a token without a jti', async () => {
      const token = signToken({ sub: USER_ID }, { expiresIn: '1h' });
      const { socket, fake } = fakeSocket({ token });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
      sinon.assert.notCalled(isTokenRevoked);
    });

    it('rejects a revoked token', async () => {
      isTokenRevoked.resolves(true);
      const { socket, fake } = fakeSocket({ token: validToken('revoked-jti') });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.calledOnceWithExactly(isTokenRevoked, 'revoked-jti');
      sinon.assert.notCalled(fake.join);
    });

    it('rejects the handshake if the revoked-token check fails', async () => {
      isTokenRevoked.rejects(new Error('db down'));
      const { socket, fake } = fakeSocket({ token: validToken() });

      await socketAuth(socket, next);

      expectUnauthorized(next);
      sinon.assert.notCalled(fake.join);
    });

    it('accepts a valid token and joins the user room', async () => {
      const { socket, fake } = fakeSocket({ token: validToken('jti-1') });

      await socketAuth(socket, next);

      sinon.assert.calledOnceWithExactly(next);
      expect(fake.data).to.deep.equal({ userId: USER_ID, jti: 'jti-1' });
      sinon.assert.calledOnceWithExactly(fake.join, 'user:' + USER_ID);
      runDisconnectHandlers(fake);
    });

    it('disconnects the socket when the token expires', async () => {
      const clock = sinon.useFakeTimers({
        now: Date.now(),
        toFake: ['setTimeout', 'clearTimeout'],
      });
      const { socket, fake } = fakeSocket({ token: validToken() });

      await socketAuth(socket, next);
      clock.tick(59 * 60 * 1000);
      sinon.assert.notCalled(fake.disconnect);
      clock.tick(61 * 1000);

      sinon.assert.calledOnceWithExactly(fake.disconnect, true);
    });

    it('does not disconnect at expiry if the socket already disconnected', async () => {
      const clock = sinon.useFakeTimers({
        now: Date.now(),
        toFake: ['setTimeout', 'clearTimeout'],
      });
      const { socket, fake } = fakeSocket({ token: validToken() });

      await socketAuth(socket, next);
      runDisconnectHandlers(fake);
      clock.tick(2 * 60 * 60 * 1000);

      sinon.assert.notCalled(fake.disconnect);
    });
  });

  describe('emitters', () => {
    /** @type {import('sinon').SinonSpy} */
    let emit;
    /** @type {import('sinon').SinonStub} */
    let to;

    beforeEach(() => {
      emit = sinon.spy();
      to = sinon.stub().returns({ emit });
      setIoForTests(/** @type {import('socket.io').Server} */ (/** @type {unknown} */ ({ to })));
    });

    it('emitNoteCreated sends note:created to the user room', () => {
      const note = { _id: NOTE_ID, title: 'Hello' };

      emitNoteCreated(USER_ID, note);

      sinon.assert.calledOnceWithExactly(to, 'user:' + USER_ID);
      sinon.assert.calledOnceWithExactly(emit, 'note:created', { note });
    });

    it('emitNoteUpdated sends note:updated to the user room', () => {
      const note = { _id: NOTE_ID, title: 'Changed' };

      emitNoteUpdated(USER_ID, note);

      sinon.assert.calledOnceWithExactly(to, 'user:' + USER_ID);
      sinon.assert.calledOnceWithExactly(emit, 'note:updated', { note });
    });

    it('emitNoteDeleted sends note:deleted with only the note id', () => {
      emitNoteDeleted(USER_ID, NOTE_ID);

      sinon.assert.calledOnceWithExactly(to, 'user:' + USER_ID);
      sinon.assert.calledOnceWithExactly(emit, 'note:deleted', { noteId: NOTE_ID });
    });

    it('does not throw if emitting fails', () => {
      to.throws(new Error('adapter error'));

      expect(() => emitNoteCreated(USER_ID, {})).to.not.throw();
    });

    it('do nothing and do not throw when Socket.IO is not initialized', () => {
      setIoForTests(null);

      expect(() => emitNoteCreated(USER_ID, {})).to.not.throw();
      expect(() => emitNoteUpdated(USER_ID, {})).to.not.throw();
      expect(() => emitNoteDeleted(USER_ID, NOTE_ID)).to.not.throw();
      sinon.assert.notCalled(to);
    });
  });

  describe('disconnectTokenSockets', () => {
    it('disconnects only the sockets opened with the given jti', async () => {
      const sameToken = { data: { jti: 'jti-1' }, disconnect: sinon.spy() };
      const sameTokenOtherTab = { data: { jti: 'jti-1' }, disconnect: sinon.spy() };
      const otherToken = { data: { jti: 'jti-2' }, disconnect: sinon.spy() };
      const fetchSockets = sinon.stub().resolves([sameToken, otherToken, sameTokenOtherTab]);
      const inRoom = sinon.stub().returns({ fetchSockets });
      setIoForTests(
        /** @type {import('socket.io').Server} */ (/** @type {unknown} */ ({ in: inRoom }))
      );

      await disconnectTokenSockets(USER_ID, 'jti-1');

      sinon.assert.calledOnceWithExactly(inRoom, 'user:' + USER_ID);
      sinon.assert.calledOnceWithExactly(sameToken.disconnect, true);
      sinon.assert.calledOnceWithExactly(sameTokenOtherTab.disconnect, true);
      sinon.assert.notCalled(otherToken.disconnect);
    });

    it('does not throw if fetching the sockets fails', async () => {
      const fetchSockets = sinon.stub().rejects(new Error('adapter error'));
      setIoForTests(
        /** @type {import('socket.io').Server} */ (
          /** @type {unknown} */ ({ in: () => ({ fetchSockets }) })
        )
      );

      await disconnectTokenSockets(USER_ID, 'jti-1');
    });

    it('does nothing when Socket.IO is not initialized', async () => {
      await disconnectTokenSockets(USER_ID, 'jti-1');
    });
  });
});
