// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const { Types } = require('mongoose');
const logger = require('../../../src/config/logger');
const { Note } = require('../../../src/models/note.model');
const noteRepository = require('../../../src/repositories/note.repository');
const { ValidationError } = require('../../../src/utils/errors');

const USER_ID = '64b000000000000000000001';
const NOTE_ID = '64b0000000000000000000aa';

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
 * Matches an ObjectId instance with the given hex value.
 * @param {string} id
 */
function objectId(id) {
  return sinon.match(
    (value) => value instanceof Types.ObjectId && value.toString() === id,
    `ObjectId(${id})`
  );
}

/**
 * Passes a value of the wrong type through the repository's typed parameters,
 * the way a malicious request body or query string would.
 * @param {unknown} value
 * @returns {any}
 */
function untyped(value) {
  return value;
}

/**
 * A stand-in for a single-document Mongoose query (`.exec()` resolves the result).
 * @param {unknown} result
 * @returns {{ exec: import('sinon').SinonStub }}
 */
function fakeQuery(result) {
  return { exec: sinon.stub().resolves(result) };
}

/**
 * A stand-in for the list query `find().sort().skip().limit().select().lean()`.
 * Every method returns the same object, and `lean()` resolves the notes.
 * @param {unknown[]} notes
 */
function fakeListQuery(notes) {
  const query = {
    sort: sinon.stub(),
    skip: sinon.stub(),
    limit: sinon.stub(),
    select: sinon.stub(),
    lean: sinon.stub().resolves(notes),
  };
  query.sort.returns(query);
  query.skip.returns(query);
  query.limit.returns(query);
  query.select.returns(query);
  return query;
}

describe('note.repository', () => {
  /** @type {import('sinon').SinonStub} */
  let createStub;
  /** @type {import('sinon').SinonStub} */
  let findStub;
  /** @type {import('sinon').SinonStub} */
  let countStub;
  /** @type {import('sinon').SinonStub} */
  let findOneStub;
  /** @type {import('sinon').SinonStub} */
  let findOneAndUpdateStub;
  /** @type {import('sinon').SinonStub} */
  let findOneAndDeleteStub;

  const idFilter = { _id: objectId(NOTE_ID), userId: objectId(USER_ID) };

  beforeEach(() => {
    createStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(Note, 'create'));
    findStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(Note, 'find'));
    countStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(Note, 'countDocuments'));
    findOneStub = /** @type {import('sinon').SinonStub} */ (sinon.stub(Note, 'findOne'));
    findOneAndUpdateStub = /** @type {import('sinon').SinonStub} */ (
      sinon.stub(Note, 'findOneAndUpdate')
    );
    findOneAndDeleteStub = /** @type {import('sinon').SinonStub} */ (
      sinon.stub(Note, 'findOneAndDelete')
    );
  });

  afterEach(() => {
    sinon.restore();
  });

  /**
   * Asserts that no Note model method was called.
   * @returns {void}
   */
  function assertNoDatabaseCall() {
    sinon.assert.notCalled(createStub);
    sinon.assert.notCalled(findStub);
    sinon.assert.notCalled(countStub);
    sinon.assert.notCalled(findOneStub);
    sinon.assert.notCalled(findOneAndUpdateStub);
    sinon.assert.notCalled(findOneAndDeleteStub);
  }

  describe('createNote', () => {
    it('creates the note with the userId', async () => {
      const created = { _id: NOTE_ID, userId: USER_ID, title: 'Hello' };
      createStub.resolves(created);

      const result = await noteRepository.createNote(USER_ID, { title: 'Hello' });

      expect(result).to.equal(created);
      sinon.assert.calledOnceWithExactly(createStub, { title: 'Hello', userId: objectId(USER_ID) });
    });

    it('stores userId as an ObjectId and ignores extra keys', async () => {
      createStub.resolves({});
      const data = untyped({
        title: 'Hello',
        content: 'Body',
        tags: ['work'],
        isPinned: true,
        userId: '64b0000000000000000000ff',
        _id: NOTE_ID,
        $where: 'sleep(1000)',
      });

      await noteRepository.createNote(USER_ID, data);

      const stored = createStub.firstCall.args[0];
      expect(Object.keys(stored)).to.have.members([
        'title',
        'content',
        'tags',
        'isPinned',
        'userId',
      ]);
      expect(stored.userId).to.be.instanceOf(Types.ObjectId);
      expect(stored.userId.toString()).to.equal(USER_ID);
    });

    it('rejects a field of the wrong type without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.createNote(USER_ID, untyped({ title: { $gt: '' } }))
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('rethrows database errors', async () => {
      const dbError = new Error('write failed');
      createStub.rejects(dbError);

      const err = await captureRejection(noteRepository.createNote(USER_ID, { title: 'Hello' }));

      expect(err).to.equal(dbError);
    });

    it('does not log the note content when it fails', async () => {
      createStub.rejects(new Error('write failed: secret plans'));
      const errorLog = sinon.stub(logger, 'error');

      await captureRejection(noteRepository.createNote(USER_ID, { title: 'secret plans' }));

      sinon.assert.calledOnce(errorLog);
      expect(JSON.stringify(errorLog.firstCall.args)).to.not.include('secret plans');
    });
  });

  describe('findNotesByUser', () => {
    it('filters by userId, sorts pinned first and returns notes with the total', async () => {
      const notes = [{ title: 'A' }, { title: 'B' }];
      const query = fakeListQuery(notes);
      findStub.returns(query);
      countStub.returns(fakeQuery(2));

      const result = await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10 });

      expect(result).to.deep.equal({ notes, total: 2 });
      sinon.assert.calledOnceWithExactly(findStub, { userId: objectId(USER_ID) });
      sinon.assert.calledOnceWithExactly(countStub, { userId: objectId(USER_ID) });
      sinon.assert.calledOnceWithExactly(query.sort, { isPinned: -1, updatedAt: -1 });
    });

    it('skips (page - 1) * limit notes', async () => {
      const query = fakeListQuery([]);
      findStub.returns(query);
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 3, limit: 20 });

      sinon.assert.calledOnceWithExactly(query.skip, 40);
      sinon.assert.calledOnceWithExactly(query.limit, 20);
    });

    it('adds the tag to the filter when given', async () => {
      findStub.returns(fakeListQuery([]));
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, tag: 'work' });

      const expectedFilter = { userId: objectId(USER_ID), tags: { $eq: 'work' } };
      sinon.assert.calledOnceWithExactly(findStub, expectedFilter);
      sinon.assert.calledOnceWithExactly(countStub, expectedFilter);
    });

    it('searches title or content case-insensitively', async () => {
      findStub.returns(fakeListQuery([]));
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, search: 'meeting' });

      const filter = findStub.firstCall.args[0];
      expect(Object.keys(filter)).to.have.members(['userId', '$or']);
      expect(filter.$or).to.have.length(2);
      expect(filter.$or[0].title).to.be.instanceOf(RegExp);
      expect(filter.$or[0].title.source).to.equal('meeting');
      expect(filter.$or[0].title.flags).to.equal('i');
      expect(filter.$or[1].content).to.equal(filter.$or[0].title);
      expect(countStub.firstCall.args[0]).to.equal(filter);
    });

    it('escapes regex special characters in the search text', async () => {
      findStub.returns(fakeListQuery([]));
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, search: 'a.*(b)?' });

      const filter = findStub.firstCall.args[0];
      expect(filter.$or[0].title.source).to.equal('a\\.\\*\\(b\\)\\?');
      expect(filter.$or[1].content.source).to.equal('a\\.\\*\\(b\\)\\?');
      expect(filter.$or[0].title.test('xa.*(b)?y')).to.equal(true);
      expect(filter.$or[0].title.test('aaab')).to.equal(false);
    });

    it('rejects an operator object as the tag without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, tag: untyped({ $ne: null }) })
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('rejects an operator object as the search without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.findNotesByUser(USER_ID, {
          page: 1,
          limit: 10,
          search: untyped({ $regex: '.*' }),
        })
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('rejects an invalid userId without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.findNotesByUser(untyped({ $ne: null }), { page: 1, limit: 10 })
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    const badPagination = [
      { name: 'page 0', options: { page: 0, limit: 10 } },
      { name: 'a fractional page', options: { page: 1.5, limit: 10 } },
      { name: 'limit 0', options: { page: 1, limit: 0 } },
      { name: 'limit above 50', options: { page: 1, limit: 51 } },
      { name: 'an object as the limit', options: { page: 1, limit: untyped({ $gt: 0 }) } },
    ];
    for (const { name, options } of badPagination) {
      it(`rejects ${name} without calling the database`, async () => {
        const err = await captureRejection(noteRepository.findNotesByUser(USER_ID, options));

        expect(err).to.be.instanceOf(ValidationError);
        assertNoDatabaseCall();
      });
    }

    it('rethrows database errors', async () => {
      const dbError = new Error('read failed');
      const query = fakeListQuery([]);
      query.lean.rejects(dbError);
      findStub.returns(query);
      countStub.returns(fakeQuery(0));

      const err = await captureRejection(
        noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10 })
      );

      expect(err).to.equal(dbError);
    });
  });

  describe('findNoteByIdAndUser', () => {
    it('queries by both _id and userId', async () => {
      const note = { _id: NOTE_ID, userId: USER_ID };
      findOneStub.returns(fakeQuery(note));

      const result = await noteRepository.findNoteByIdAndUser(NOTE_ID, USER_ID);

      expect(result).to.equal(note);
      sinon.assert.calledOnceWithExactly(findOneStub, idFilter);
    });

    it('returns null when not found', async () => {
      findOneStub.returns(fakeQuery(null));

      const result = await noteRepository.findNoteByIdAndUser(NOTE_ID, USER_ID);

      expect(result).to.equal(null);
    });

    it('rejects an operator object as the noteId without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.findNoteByIdAndUser(untyped({ $ne: null }), USER_ID)
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('rejects an id string that is not 24 hex characters without calling the database', async () => {
      const err = await captureRejection(noteRepository.findNoteByIdAndUser('123', USER_ID));

      expect(err).to.be.instanceOf(ValidationError);
      expect(err).to.have.property('statusCode', 400);
      assertNoDatabaseCall();
    });

    it('rethrows database errors', async () => {
      const dbError = new Error('read failed');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      findOneStub.returns(query);

      const err = await captureRejection(noteRepository.findNoteByIdAndUser(NOTE_ID, USER_ID));

      expect(err).to.equal(dbError);
    });
  });

  describe('updateNoteByIdAndUser', () => {
    it('updates by both _id and userId and returns the new note', async () => {
      const updated = { _id: NOTE_ID, userId: USER_ID, title: 'New' };
      findOneAndUpdateStub.returns(fakeQuery(updated));

      const result = await noteRepository.updateNoteByIdAndUser(NOTE_ID, USER_ID, {
        title: 'New',
      });

      expect(result).to.equal(updated);
      sinon.assert.calledOnceWithExactly(
        findOneAndUpdateStub,
        idFilter,
        { $set: { title: 'New' } },
        { new: true, runValidators: true }
      );
    });

    it('drops unknown keys and only sets the allowed fields', async () => {
      findOneAndUpdateStub.returns(fakeQuery({}));
      const updates = untyped({
        title: 'New',
        isPinned: false,
        userId: '64b0000000000000000000ff',
        $where: 'sleep(1000)',
      });

      await noteRepository.updateNoteByIdAndUser(NOTE_ID, USER_ID, updates);

      sinon.assert.calledOnceWithExactly(
        findOneAndUpdateStub,
        idFilter,
        { $set: { title: 'New', isPinned: false } },
        { new: true, runValidators: true }
      );
    });

    it('rejects tags that are not all strings without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.updateNoteByIdAndUser(NOTE_ID, USER_ID, untyped({ tags: [{ $gt: '' }] }))
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('rejects an invalid noteId without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.updateNoteByIdAndUser(untyped({ $ne: null }), USER_ID, { title: 'New' })
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('returns null when not found', async () => {
      findOneAndUpdateStub.returns(fakeQuery(null));

      const result = await noteRepository.updateNoteByIdAndUser(NOTE_ID, USER_ID, {
        title: 'New',
      });

      expect(result).to.equal(null);
    });

    it('rethrows database errors', async () => {
      const dbError = new Error('write failed');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      findOneAndUpdateStub.returns(query);

      const err = await captureRejection(
        noteRepository.updateNoteByIdAndUser(NOTE_ID, USER_ID, { title: 'New' })
      );

      expect(err).to.equal(dbError);
    });
  });

  describe('deleteNoteByIdAndUser', () => {
    it('deletes by both _id and userId and returns the deleted note', async () => {
      const deleted = { _id: NOTE_ID, userId: USER_ID };
      findOneAndDeleteStub.returns(fakeQuery(deleted));

      const result = await noteRepository.deleteNoteByIdAndUser(NOTE_ID, USER_ID);

      expect(result).to.equal(deleted);
      sinon.assert.calledOnceWithExactly(findOneAndDeleteStub, idFilter);
    });

    it('rejects an invalid userId without calling the database', async () => {
      const err = await captureRejection(
        noteRepository.deleteNoteByIdAndUser(NOTE_ID, untyped(['64b000000000000000000001']))
      );

      expect(err).to.be.instanceOf(ValidationError);
      assertNoDatabaseCall();
    });

    it('returns null when not found', async () => {
      findOneAndDeleteStub.returns(fakeQuery(null));

      const result = await noteRepository.deleteNoteByIdAndUser(NOTE_ID, USER_ID);

      expect(result).to.equal(null);
    });

    it('rethrows database errors', async () => {
      const dbError = new Error('write failed');
      const query = fakeQuery(null);
      query.exec.rejects(dbError);
      findOneAndDeleteStub.returns(query);

      const err = await captureRejection(noteRepository.deleteNoteByIdAndUser(NOTE_ID, USER_ID));

      expect(err).to.equal(dbError);
    });
  });
});
