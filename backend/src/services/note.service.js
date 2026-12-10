// @ts-check
const logger = require('../config/logger');
const noteRepository = require('../repositories/note.repository');
const { AppError, NotFoundError } = require('../utils/errors');

const NOTE_NOT_FOUND_MESSAGE = 'Note not found';

/**
 * @typedef {import('../models/note.model').NoteDocument} NoteDocument
 * @typedef {import('../repositories/note.repository').NoteInput} NoteInput
 * @typedef {import('../repositories/note.repository').FindNotesOptions} FindNotesOptions
 */

/**
 * @typedef {Object} Pagination
 * @property {number} page
 * @property {number} limit
 * @property {number} total
 * @property {number} totalPages
 */

/**
 * @typedef {Object} NotesPage
 * @property {unknown[]} notes
 * @property {Pagination} pagination
 */

/**
 * Rethrows AppErrors as-is; logs anything unexpected (without the raw error)
 * and rethrows it for the global error handler.
 * @param {string} operation
 * @param {unknown} err
 * @returns {never}
 */
function rethrow(operation, err) {
  if (!(err instanceof AppError)) {
    const errName = err instanceof Error ? err.name : typeof err;
    logger.error({ operation, errName }, 'Note service operation failed');
  }
  throw err;
}

/**
 * @param {string} userId
 * @param {NoteInput} data
 * @returns {Promise<NoteDocument>}
 */
async function createNote(userId, data) {
  try {
    return await noteRepository.createNote(userId, data);
  } catch (err) {
    return rethrow('createNote', err);
  }
}

/**
 * @param {string} userId
 * @param {FindNotesOptions} options
 * @returns {Promise<NotesPage>}
 */
async function getNotes(userId, { page, limit, search, tag }) {
  try {
    const { notes, total } = await noteRepository.findNotesByUser(userId, {
      page,
      limit,
      search,
      tag,
    });
    const totalPages = Math.ceil(total / limit);
    return { notes, pagination: { page, limit, total, totalPages } };
  } catch (err) {
    return rethrow('getNotes', err);
  }
}

/**
 * The same 404 is used when the note does not exist and when it belongs to
 * another user, so note ids of other users are not revealed.
 * @param {string} userId
 * @param {string} noteId
 * @returns {Promise<NoteDocument>}
 */
async function getNoteById(userId, noteId) {
  try {
    const note = await noteRepository.findNoteByIdAndUser(noteId, userId);
    if (!note) {
      throw new NotFoundError(NOTE_NOT_FOUND_MESSAGE);
    }
    return note;
  } catch (err) {
    return rethrow('getNoteById', err);
  }
}

/**
 * @param {string} userId
 * @param {string} noteId
 * @param {NoteInput} updates
 * @returns {Promise<NoteDocument>}
 */
async function updateNote(userId, noteId, updates) {
  try {
    const note = await noteRepository.updateNoteByIdAndUser(noteId, userId, updates);
    if (!note) {
      throw new NotFoundError(NOTE_NOT_FOUND_MESSAGE);
    }
    return note;
  } catch (err) {
    return rethrow('updateNote', err);
  }
}

/**
 * @param {string} userId
 * @param {string} noteId
 * @returns {Promise<void>}
 */
async function deleteNote(userId, noteId) {
  try {
    const deleted = await noteRepository.deleteNoteByIdAndUser(noteId, userId);
    if (!deleted) {
      throw new NotFoundError(NOTE_NOT_FOUND_MESSAGE);
    }
  } catch (err) {
    rethrow('deleteNote', err);
  }
}

module.exports = {
  createNote,
  getNotes,
  getNoteById,
  updateNote,
  deleteNote,
  NOTE_NOT_FOUND_MESSAGE,
};
