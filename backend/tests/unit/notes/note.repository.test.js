// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const logger = require('../../../src/config/logger');
const { Note } = require('../../../src/models/note.model');
const noteRepository = require('../../../src/repositories/note.repository');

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

  describe('createNote', () => {
    it('creates the note with the userId', async () => {
      const created = { _id: NOTE_ID, userId: USER_ID, title: 'Hello' };
      createStub.resolves(created);

      const result = await noteRepository.createNote(USER_ID, { title: 'Hello' });

      expect(result).to.equal(created);
      sinon.assert.calledOnceWithExactly(createStub, { title: 'Hello', userId: USER_ID });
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
      sinon.assert.calledOnceWithExactly(findStub, { userId: USER_ID });
      sinon.assert.calledOnceWithExactly(countStub, { userId: USER_ID });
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

      const expectedFilter = { userId: USER_ID, tags: 'work' };
      sinon.assert.calledOnceWithExactly(findStub, expectedFilter);
      sinon.assert.calledOnceWithExactly(countStub, expectedFilter);
    });

    it('searches title or content case-insensitively', async () => {
      findStub.returns(fakeListQuery([]));
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, search: 'meeting' });

      sinon.assert.calledOnceWithExactly(findStub, {
        userId: USER_ID,
        $or: [
          { title: { $regex: 'meeting', $options: 'i' } },
          { content: { $regex: 'meeting', $options: 'i' } },
        ],
      });
    });

    it('escapes regex special characters in the search text', async () => {
      findStub.returns(fakeListQuery([]));
      countStub.returns(fakeQuery(0));

      await noteRepository.findNotesByUser(USER_ID, { page: 1, limit: 10, search: 'a.*(b)?' });

      const filter = findStub.firstCall.args[0];
      expect(filter.$or[0].title.$regex).to.equal('a\\.\\*\\(b\\)\\?');
      expect(filter.$or[1].content.$regex).to.equal('a\\.\\*\\(b\\)\\?');
    });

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
      sinon.assert.calledOnceWithExactly(findOneStub, { _id: NOTE_ID, userId: USER_ID });
    });

    it('returns null when not found', async () => {
      findOneStub.returns(fakeQuery(null));

      const result = await noteRepository.findNoteByIdAndUser(NOTE_ID, USER_ID);

      expect(result).to.equal(null);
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
        { _id: NOTE_ID, userId: USER_ID },
        { $set: { title: 'New' } },
        { new: true, runValidators: true }
      );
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
      sinon.assert.calledOnceWithExactly(findOneAndDeleteStub, { _id: NOTE_ID, userId: USER_ID });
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
