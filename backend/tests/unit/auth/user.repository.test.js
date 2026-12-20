// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const mongoose = require('mongoose');
const logger = require('../../../src/config/logger');
const { User } = require('../../../src/models/user.model');
const { RevokedToken } = require('../../../src/models/revokedToken.model');
const userRepository = require('../../../src/repositories/user.repository');
const { ConflictError, ValidationError } = require('../../../src/utils/errors');

/**
 * Awaits a promise that is expected to reject and returns the rejection reason.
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
 * Passes a value of the wrong type through the repository's typed parameters,
 * the way a malicious request body or token claim would.
 * @param {unknown} value
 * @returns {any}
 */
function untyped(value) {
  return value;
}

/**
 * Builds a chainable stand-in for a Mongoose query.
 * @param {unknown} result Value `exec()` resolves to.
 * @returns {{ select: import('sinon').SinonStub, exec: import('sinon').SinonStub }}
 */
function fakeQuery(result) {
  const query = { select: sinon.stub(), exec: sinon.stub().resolves(result) };
  query.select.returns(query);
  return query;
}

/**
 * Builds a Mongo duplicate-key error like the driver throws.
 * @param {Record<string, unknown>} keyPattern
 * @returns {Error & { code: number, keyPattern: Record<string, unknown> }}
 */
function duplicateKeyError(keyPattern) {
  return Object.assign(new Error('E11000 duplicate key error'), { code: 11000, keyPattern });
}

describe('user.repository', () => {
  /** @type {import('sinon').SinonStub} */
  let findOneStub;
  /** @type {import('sinon').SinonStub} */
  let findByIdStub;
  /** @type {import('sinon').SinonStub} */
  let userCreateStub;
  /** @type {import('sinon').SinonStub} */
  let revokedCreateStub;
  /** @type {import('sinon').SinonStub} */
  let revokedExistsStub;

  const fakeUser = { _id: new mongoose.Types.ObjectId(), email: 'jane@example.com', name: 'Jane' };

  beforeEach(() => {
    findOneStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(User, 'findOne'));
    findByIdStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(User, 'findById'));
    userCreateStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(User, 'create'));
    revokedCreateStub = /** @type {import('sinon').SinonStub} */ (
      sinon.stub(RevokedToken, 'create')
    );
    revokedExistsStub = /** @type {import('sinon').SinonStub} */ (
      sinon.stub(RevokedToken, 'exists')
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  /**
   * Asserts that no User or RevokedToken model method was called.
   * @returns {void}
   */
  function assertNoDatabaseCall() {
    sinon.assert.notCalled(findOneStub);
    sinon.assert.notCalled(findByIdStub);
    sinon.assert.notCalled(userCreateStub);
    sinon.assert.notCalled(revokedCreateStub);
    sinon.assert.notCalled(revokedExistsStub);
  }

  describe('findByEmail', () => {
    it('returns the user, querying by normalized email without the password', async () => {
      const query = fakeQuery(fakeUser);
      findOneStub.returns(query);

      const result = await userRepository.findByEmail('  Jane@Example.COM ');

      expect(result).to.equal(fakeUser);
      sinon.assert.calledOnceWithExactly(findOneStub, { email: { $eq: 'jane@example.com' } });
      sinon.assert.notCalled(query.select);
    });

    it('selects the password when withPassword is true', async () => {
      const query = fakeQuery(fakeUser);
      findOneStub.returns(query);

      await userRepository.findByEmail('jane@example.com', { withPassword: true });

      sinon.assert.calledOnceWithExactly(query.select, '+password');
    });

    it('returns null when no user matches', async () => {
      findOneStub.returns(fakeQuery(null));

      const result = await userRepository.findByEmail('nobody@example.com');

      expect(result).to.equal(null);
    });

    it('rejects an operator object as the email without calling the database', async () => {
      const err = await captureRejection(userRepository.findByEmail(untyped({ $ne: null })));

      expect(err).to.be.instanceOf(ValidationError);
      expect(err).to.have.property('statusCode', 400);
      assertNoDatabaseCall();
    });

    it('propagates database errors', async () => {
      const dbError = new Error('connection lost');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      findOneStub.returns(query);

      const err = await captureRejection(userRepository.findByEmail('jane@example.com'));

      expect(err).to.equal(dbError);
    });
  });

  describe('findById', () => {
    it('returns the user for a valid id', async () => {
      findByIdStub.returns(fakeQuery(fakeUser));
      const id = String(fakeUser._id);

      const result = await userRepository.findById(id);

      expect(result).to.equal(fakeUser);
      sinon.assert.calledOnce(findByIdStub);
      const queriedId = findByIdStub.firstCall.args[0];
      expect(queriedId).to.be.instanceOf(mongoose.Types.ObjectId);
      expect(queriedId.toString()).to.equal(id);
    });

    it('returns null without querying when the id is not a valid ObjectId', async () => {
      const result = await userRepository.findById('not-an-object-id');

      expect(result).to.equal(null);
      sinon.assert.notCalled(findByIdStub);
    });

    it('returns null without querying for a short id or an operator object', async () => {
      expect(await userRepository.findById('123')).to.equal(null);
      expect(await userRepository.findById(untyped({ $ne: null }))).to.equal(null);
      assertNoDatabaseCall();
    });

    it('propagates database errors', async () => {
      const dbError = new Error('connection lost');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      findByIdStub.returns(query);

      const err = await captureRejection(userRepository.findById(String(fakeUser._id)));

      expect(err).to.equal(dbError);
    });
  });

  describe('createUser', () => {
    const data = { email: 'jane@example.com', password: 'hashed-value', name: 'Jane' };

    it('creates and returns the user', async () => {
      userCreateStub.resolves(fakeUser);

      const result = await userRepository.createUser(data);

      expect(result).to.equal(fakeUser);
      sinon.assert.calledOnceWithExactly(userCreateStub, data);
    });

    it('ignores extra keys', async () => {
      userCreateStub.resolves(fakeUser);

      await userRepository.createUser(untyped({ ...data, isAdmin: true, $where: 'sleep(1000)' }));

      sinon.assert.calledOnceWithExactly(userCreateStub, data);
    });

    it('rejects a field of the wrong type without calling the database', async () => {
      const err = await captureRejection(
        userRepository.createUser(untyped({ ...data, email: { $gt: '' } }))
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('maps a duplicate email to ConflictError', async () => {
      userCreateStub.rejects(duplicateKeyError({ email: 1 }));

      const err = await captureRejection(userRepository.createUser(data));

      expect(err).to.be.instanceOf(ConflictError);
      expect(err).to.have.property('statusCode', 409);
    });

    it('propagates other database errors and logs them without user data', async () => {
      const dbError = new Error('write failed for jane@example.com');
      userCreateStub.rejects(dbError);
      const errorLog = sinon.stub(logger, 'error');

      const err = await captureRejection(userRepository.createUser(data));

      expect(err).to.equal(dbError);
      sinon.assert.calledOnce(errorLog);
      expect(JSON.stringify(errorLog.firstCall.args)).not.to.include('jane@example.com');
    });
  });

  describe('revokeToken', () => {
    const expiresAt = new Date('2030-01-01T00:00:00Z');

    it('stores the jti with its expiry', async () => {
      revokedCreateStub.resolves({});

      await userRepository.revokeToken('jti-1', expiresAt);

      sinon.assert.calledOnceWithExactly(revokedCreateStub, { jti: 'jti-1', expiresAt });
    });

    it('rejects an operator object as the jti without calling the database', async () => {
      const err = await captureRejection(
        userRepository.revokeToken(untyped({ $gt: '' }), expiresAt)
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('is idempotent: an already-revoked jti resolves without error', async () => {
      revokedCreateStub.rejects(duplicateKeyError({ jti: 1 }));

      const result = await userRepository.revokeToken('jti-1', expiresAt);

      expect(result).to.equal(undefined);
    });

    it('propagates other database errors', async () => {
      const dbError = new Error('write failed');
      revokedCreateStub.rejects(dbError);

      const err = await captureRejection(userRepository.revokeToken('jti-1', expiresAt));

      expect(err).to.equal(dbError);
    });
  });

  describe('isTokenRevoked', () => {
    it('returns true when the jti is stored', async () => {
      revokedExistsStub.returns(fakeQuery({ _id: new mongoose.Types.ObjectId() }));

      expect(await userRepository.isTokenRevoked('jti-1')).to.equal(true);
      sinon.assert.calledOnceWithExactly(revokedExistsStub, { jti: { $eq: 'jti-1' } });
    });

    it('rejects an operator object as the jti without calling the database', async () => {
      const err = await captureRejection(userRepository.isTokenRevoked(untyped({ $gt: '' })));

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('returns false when the jti is not stored', async () => {
      revokedExistsStub.returns(fakeQuery(null));

      expect(await userRepository.isTokenRevoked('jti-1')).to.equal(false);
    });

    it('propagates database errors', async () => {
      const dbError = new Error('read failed');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      revokedExistsStub.returns(query);

      const err = await captureRejection(userRepository.isTokenRevoked('jti-1'));

      expect(err).to.equal(dbError);
    });
  });
});
