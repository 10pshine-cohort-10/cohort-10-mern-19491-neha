// @ts-check
const logger = require('../config/logger');
const { Note } = require('../models/note.model');

/**
 * @typedef {import('../models/note.model').NoteAttrs} NoteAttrs
 * @typedef {import('../models/note.model').NoteDocument} NoteDocument
 */

/**
 * @typedef {Object} NoteInput
 * @property {string} [title]
 * @property {string} [content]
 * @property {string[]} [tags]
 * @property {boolean} [isPinned]
 */

/**
 * @typedef {Object} FindNotesOptions
 * @property {number} page
 * @property {number} limit
 * @property {string} [search]
 * @property {string} [tag]
 */

/**
 * @typedef {Object} FindNotesResult
 * @property {unknown[]} notes Plain objects (from `.lean()`).
 * @property {number} total
 */

/**
 * Logs a database failure without the raw error, which can echo note content.
 * @param {string} operation
 * @param {unknown} err
 * @returns {void}
 */
function logDbError(operation, err) {
  const errName = err instanceof Error ? err.name : typeof err;
  const errCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? /** @type {{ code: unknown }} */ (err).code
      : undefined;
  logger.error({ operation, errName, errCode }, 'Note repository operation failed');
}

/**
 * Escapes regex special characters so user input is matched literally.
 * @param {string} text
 * @returns {string}
 */
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {string} userId
 * @param {NoteInput} data
 * @returns {Promise<NoteDocument>}
 */
async function createNote(userId, data) {
  try {
    // userId goes last so it can never be overwritten by data.
    return await Note.create({ ...data, userId });
  } catch (err) {
    logDbError('createNote', err);
    throw err;
  }
}

/**
 * @param {string} userId
 * @param {FindNotesOptions} options
 * @returns {Promise<FindNotesResult>}
 */
async function findNotesByUser(userId, { page, limit, search, tag }) {
  try {
    /** @type {Record<string, unknown>} */
    const filter = { userId };

    if (tag) {
      filter.tags = tag;
    }

    if (search) {
      const pattern = escapeRegex(search);
      filter.$or = [
        { title: { $regex: pattern, $options: 'i' } },
        { content: { $regex: pattern, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;

    const [notes, total] = await Promise.all([
      Note.find(filter)
        .sort({ isPinned: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-__v')
        .lean(),
      Note.countDocuments(filter).exec(),
    ]);

    return { notes, total };
  } catch (err) {
    logDbError('findNotesByUser', err);
    throw err;
  }
}

/**
 * @param {string} noteId
 * @param {string} userId
 * @returns {Promise<NoteDocument | null>}
 */
async function findNoteByIdAndUser(noteId, userId) {
  try {
    return await Note.findOne({ _id: noteId, userId }).exec();
  } catch (err) {
    logDbError('findNoteByIdAndUser', err);
    throw err;
  }
}

/**
 * @param {string} noteId
 * @param {string} userId
 * @param {NoteInput} updates
 * @returns {Promise<NoteDocument | null>}
 */
async function updateNoteByIdAndUser(noteId, userId, updates) {
  try {
    return await Note.findOneAndUpdate(
      { _id: noteId, userId },
      { $set: updates },
      { new: true, runValidators: true }
    ).exec();
  } catch (err) {
    logDbError('updateNoteByIdAndUser', err);
    throw err;
  }
}

/**
 * @param {string} noteId
 * @param {string} userId
 * @returns {Promise<NoteDocument | null>}
 */
async function deleteNoteByIdAndUser(noteId, userId) {
  try {
    return await Note.findOneAndDelete({ _id: noteId, userId }).exec();
  } catch (err) {
    logDbError('deleteNoteByIdAndUser', err);
    throw err;
  }
}

module.exports = {
  createNote,
  findNotesByUser,
  findNoteByIdAndUser,
  updateNoteByIdAndUser,
  deleteNoteByIdAndUser,
};
