// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const noteService = require('../../../src/services/note.service');
const noteController = require('../../../src/controllers/note.controller');
const { NotFoundError, UnauthorizedError } = require('../../../src/utils/errors');

/**
 * @typedef {import('../../../src/models/note.model').NoteDocument} NoteDocument
 */

/**
 * @typedef {Object} FakeResponse
 * @property {import('sinon').SinonStub} status
 * @property {import('sinon').SinonStub} json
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
    end: sinon.stub(),
  };
  fake.status.returns(fake);
  fake.json.returns(fake);
  fake.end.returns(fake);
  return { res: /** @type {import('express').Response} */ (/** @type {unknown} */ (fake)), fake };
}

const USER_ID = '64b000000000000000000001';
const NOTE_ID = '64b0000000000000000000aa';
const authUser = { id: USER_ID, jti: 'jti-1', exp: 1893456000 };
const fakeNote = /** @type {NoteDocument} */ (
  /** @type {unknown} */ ({ _id: NOTE_ID, userId: USER_ID, title: 'Hello' })
);

describe('note.controller', () => {
  /** @type {import('sinon').SinonSpy} */
  let next;

  beforeEach(() => {
    next = sinon.spy();
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('createNote', () => {
    it('responds 201 with the created note', async () => {
      const createNote = sinon.stub(noteService, 'createNote').resolves(fakeNote);
      const { res, fake } = fakeResponse();
      const body = { title: 'Hello' };

      await noteController.createNote(fakeRequest({ user: authUser, body }), res, next);

      sinon.assert.calledOnceWithExactly(createNote, USER_ID, body);
      sinon.assert.calledOnceWithExactly(fake.status, 201);
      sinon.assert.calledOnceWithExactly(fake.json, { success: true, data: { note: fakeNote } });
      sinon.assert.notCalled(next);
    });

    it('forwards service errors to next', async () => {
      const dbError = new Error('write failed');
      sinon.stub(noteService, 'createNote').rejects(dbError);
      const { res, fake } = fakeResponse();

      await noteController.createNote(
        fakeRequest({ user: authUser, body: { title: 'Hello' } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(next, dbError);
      sinon.assert.notCalled(fake.status);
    });

    it('forwards UnauthorizedError when req.user is missing', async () => {
      const createNote = sinon.stub(noteService, 'createNote');
      const { res } = fakeResponse();

      await noteController.createNote(fakeRequest({ body: { title: 'Hello' } }), res, next);

      sinon.assert.notCalled(createNote);
      expect(next.firstCall.args[0]).to.be.instanceOf(UnauthorizedError);
    });
  });

  describe('getNotes', () => {
    it('responds 200 with notes and pagination', async () => {
      const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
      const getNotes = sinon
        .stub(noteService, 'getNotes')
        .resolves({ notes: [fakeNote], pagination });
      const { res, fake } = fakeResponse();
      const query = { page: 1, limit: 10 };

      await noteController.getNotes(fakeRequest({ user: authUser, query }), res, next);

      sinon.assert.calledOnceWithExactly(getNotes, USER_ID, query);
      sinon.assert.calledOnceWithExactly(fake.status, 200);
      sinon.assert.calledOnceWithExactly(fake.json, {
        success: true,
        data: { notes: [fakeNote], pagination },
      });
    });

    it('forwards service errors to next', async () => {
      const dbError = new Error('read failed');
      sinon.stub(noteService, 'getNotes').rejects(dbError);
      const { res, fake } = fakeResponse();

      await noteController.getNotes(fakeRequest({ user: authUser, query: {} }), res, next);

      sinon.assert.calledOnceWithExactly(next, dbError);
      sinon.assert.notCalled(fake.status);
    });
  });

  describe('getNoteById', () => {
    it('responds 200 with the note', async () => {
      const getNoteById = sinon.stub(noteService, 'getNoteById').resolves(fakeNote);
      const { res, fake } = fakeResponse();

      await noteController.getNoteById(
        fakeRequest({ user: authUser, params: { id: NOTE_ID } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(getNoteById, USER_ID, NOTE_ID);
      sinon.assert.calledOnceWithExactly(fake.status, 200);
      sinon.assert.calledOnceWithExactly(fake.json, { success: true, data: { note: fakeNote } });
    });

    it('forwards a NotFoundError to next', async () => {
      const notFound = new NotFoundError('Note not found');
      sinon.stub(noteService, 'getNoteById').rejects(notFound);
      const { res, fake } = fakeResponse();

      await noteController.getNoteById(
        fakeRequest({ user: authUser, params: { id: NOTE_ID } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(next, notFound);
      sinon.assert.notCalled(fake.status);
    });
  });

  describe('updateNote', () => {
    it('responds 200 with the updated note', async () => {
      const updateNote = sinon.stub(noteService, 'updateNote').resolves(fakeNote);
      const { res, fake } = fakeResponse();
      const body = { isPinned: true };

      await noteController.updateNote(
        fakeRequest({ user: authUser, params: { id: NOTE_ID }, body }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(updateNote, USER_ID, NOTE_ID, body);
      sinon.assert.calledOnceWithExactly(fake.status, 200);
      sinon.assert.calledOnceWithExactly(fake.json, { success: true, data: { note: fakeNote } });
    });

    it('forwards a NotFoundError to next', async () => {
      const notFound = new NotFoundError('Note not found');
      sinon.stub(noteService, 'updateNote').rejects(notFound);
      const { res, fake } = fakeResponse();

      await noteController.updateNote(
        fakeRequest({ user: authUser, params: { id: NOTE_ID }, body: { isPinned: true } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(next, notFound);
      sinon.assert.notCalled(fake.status);
    });
  });

  describe('deleteNote', () => {
    it('responds 204 with no body', async () => {
      const deleteNote = sinon.stub(noteService, 'deleteNote').resolves();
      const { res, fake } = fakeResponse();

      await noteController.deleteNote(
        fakeRequest({ user: authUser, params: { id: NOTE_ID } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(deleteNote, USER_ID, NOTE_ID);
      sinon.assert.calledOnceWithExactly(fake.status, 204);
      sinon.assert.calledOnce(fake.end);
      sinon.assert.notCalled(fake.json);
    });

    it('forwards a NotFoundError to next', async () => {
      const notFound = new NotFoundError('Note not found');
      sinon.stub(noteService, 'deleteNote').rejects(notFound);
      const { res, fake } = fakeResponse();

      await noteController.deleteNote(
        fakeRequest({ user: authUser, params: { id: NOTE_ID } }),
        res,
        next
      );

      sinon.assert.calledOnceWithExactly(next, notFound);
      sinon.assert.notCalled(fake.status);
    });
  });
});
