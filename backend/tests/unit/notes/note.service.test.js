// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const noteRepository = require('../../../src/repositories/note.repository');
const noteService = require('../../../src/services/note.service');
const { NotFoundError } = require('../../../src/utils/errors');

/**
 * @typedef {import('../../../src/models/note.model').NoteDocument} NoteDocument
 */

const USER_ID = '64b000000000000000000001';
const NOTE_ID = '64b0000000000000000000aa';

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

const fakeNote = /** @type {NoteDocument} */ (
  /** @type {unknown} */ ({ _id: NOTE_ID, userId: USER_ID, title: 'Hello', content: '' })
);

describe('note.service', () => {
  afterEach(() => {
    sinon.restore();
  });

  describe('createNote', () => {
    it('creates the note for the user and returns it', async () => {
      const createNote = sinon.stub(noteRepository, 'createNote').resolves(fakeNote);

      const result = await noteService.createNote(USER_ID, { title: 'Hello' });

      expect(result).to.equal(fakeNote);
      sinon.assert.calledOnceWithExactly(createNote, USER_ID, { title: 'Hello' });
    });

    it('rethrows repository errors', async () => {
      const dbError = new Error('write failed');
      sinon.stub(noteRepository, 'createNote').rejects(dbError);

      const err = await captureRejection(noteService.createNote(USER_ID, { title: 'Hello' }));

      expect(err).to.equal(dbError);
    });
  });

  describe('getNotes', () => {
    it('returns the notes with pagination info', async () => {
      const findNotesByUser = sinon
        .stub(noteRepository, 'findNotesByUser')
        .resolves({ notes: [fakeNote], total: 1 });

      const result = await noteService.getNotes(USER_ID, { page: 1, limit: 10, search: 'hi' });

      expect(result).to.deep.equal({
        notes: [fakeNote],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
      sinon.assert.calledOnceWithExactly(findNotesByUser, USER_ID, {
        page: 1,
        limit: 10,
        search: 'hi',
        tag: undefined,
      });
    });

    it('rounds totalPages up', async () => {
      sinon.stub(noteRepository, 'findNotesByUser').resolves({ notes: [], total: 21 });

      const result = await noteService.getNotes(USER_ID, { page: 1, limit: 10 });

      expect(result.pagination.totalPages).to.equal(3);
    });

    it('returns totalPages 0 when the user has no notes', async () => {
      sinon.stub(noteRepository, 'findNotesByUser').resolves({ notes: [], total: 0 });

      const result = await noteService.getNotes(USER_ID, { page: 1, limit: 10 });

      expect(result.pagination.totalPages).to.equal(0);
    });

    it('rethrows repository errors', async () => {
      const dbError = new Error('read failed');
      sinon.stub(noteRepository, 'findNotesByUser').rejects(dbError);

      const err = await captureRejection(noteService.getNotes(USER_ID, { page: 1, limit: 10 }));

      expect(err).to.equal(dbError);
    });
  });

  describe('getNoteById', () => {
    it('returns the note when the user owns it', async () => {
      const findNote = sinon.stub(noteRepository, 'findNoteByIdAndUser').resolves(fakeNote);

      const result = await noteService.getNoteById(USER_ID, NOTE_ID);

      expect(result).to.equal(fakeNote);
      sinon.assert.calledOnceWithExactly(findNote, NOTE_ID, USER_ID);
    });

    it('throws a 404 NotFoundError when the note is missing or owned by another user', async () => {
      // The repository filters by userId, so both cases look the same: it returns null.
      sinon.stub(noteRepository, 'findNoteByIdAndUser').resolves(null);

      const err = await captureRejection(noteService.getNoteById(USER_ID, NOTE_ID));

      expect(err).to.be.instanceOf(NotFoundError);
      expect(err).to.have.property('statusCode', 404);
      expect(err).to.have.property('message', 'Note not found');
    });
  });

  describe('updateNote', () => {
    it('returns the updated note', async () => {
      const update = sinon.stub(noteRepository, 'updateNoteByIdAndUser').resolves(fakeNote);

      const result = await noteService.updateNote(USER_ID, NOTE_ID, { isPinned: true });

      expect(result).to.equal(fakeNote);
      sinon.assert.calledOnceWithExactly(update, NOTE_ID, USER_ID, { isPinned: true });
    });

    it('throws a 404 NotFoundError when the note is missing or owned by another user', async () => {
      sinon.stub(noteRepository, 'updateNoteByIdAndUser').resolves(null);

      const err = await captureRejection(
        noteService.updateNote(USER_ID, NOTE_ID, { isPinned: true })
      );

      expect(err).to.be.instanceOf(NotFoundError);
      expect(err).to.have.property('statusCode', 404);
    });
  });

  describe('deleteNote', () => {
    it('deletes the note', async () => {
      const remove = sinon.stub(noteRepository, 'deleteNoteByIdAndUser').resolves(fakeNote);

      const result = await noteService.deleteNote(USER_ID, NOTE_ID);

      expect(result).to.equal(undefined);
      sinon.assert.calledOnceWithExactly(remove, NOTE_ID, USER_ID);
    });

    it('throws a 404 NotFoundError when the note is missing or owned by another user', async () => {
      sinon.stub(noteRepository, 'deleteNoteByIdAndUser').resolves(null);

      const err = await captureRejection(noteService.deleteNote(USER_ID, NOTE_ID));

      expect(err).to.be.instanceOf(NotFoundError);
      expect(err).to.have.property('statusCode', 404);
    });
  });
});
