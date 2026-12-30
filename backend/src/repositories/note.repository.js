// @ts-check
const { Types } = require('mongoose');
const logger = require('../config/logger');
const { Note } = require('../models/note.model');
const { MAX_PAGE_LIMIT } = require('../validators/note.validator');
const { ValidationError } = require('../utils/errors');

// A MongoDB ObjectId string is exactly 24 hex characters.
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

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
 * Converts a trusted-looking id into an ObjectId, or throws.
 * Only a 24-hex string or an existing ObjectId is accepted, so an object such as
 * `{ $ne: null }` can never reach a query as an operator.
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {import('mongoose').Types.ObjectId}
 */
function toObjectId(value, fieldName) {
  if (value instanceof Types.ObjectId) {
    return value;
  }
  if (typeof value === 'string' && OBJECT_ID_PATTERN.test(value)) {
    return new Types.ObjectId(value);
  }
  throw new ValidationError(`Invalid ${fieldName}`);
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {string}
 */
function requireString(value, fieldName) {
  if (typeof value !== 'string') {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return value;
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {boolean}
 */
function requireBoolean(value, fieldName) {
  if (typeof value !== 'boolean') {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return value;
}

/**
 * Returns a new array that holds only strings.
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {string[]}
 */
function requireStringArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return value.map((item) => requireString(item, fieldName));
}

/**
 * Converts a value to a whole number within [min, max], or throws.
 * @param {unknown} value
 * @param {string} fieldName
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function toIntegerInRange(value, fieldName, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new ValidationError(`Invalid ${fieldName}`);
  }
  return number;
}

/**
 * Builds a new note object from the allowed fields only, checking each type.
 * Unknown keys (such as userId, _id or $where) are dropped.
 * @param {unknown} input
 * @returns {NoteInput}
 */
function pickNoteFields(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ValidationError('Invalid note data');
  }
  const source = /** @type {Record<string, unknown>} */ (input);

  /** @type {NoteInput} */
  const fields = {};
  if (source.title !== undefined) {
    fields.title = requireString(source.title, 'title');
  }
  if (source.content !== undefined) {
    fields.content = requireString(source.content, 'content');
  }
  if (source.tags !== undefined) {
    fields.tags = requireStringArray(source.tags, 'tags');
  }
  if (source.isPinned !== undefined) {
    fields.isPinned = requireBoolean(source.isPinned, 'isPinned');
  }
  return fields;
}

/**
 * @param {string} userId
 * @param {NoteInput} data
 * @returns {Promise<NoteDocument>}
 */
async function createNote(userId, data) {
  const safeUserId = toObjectId(userId, 'user id');
  const safeData = pickNoteFields(data);
  try {
    return await Note.create({ ...safeData, userId: safeUserId });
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
  /** @type {Record<string, unknown>} */
  const filter = { userId: toObjectId(userId, 'user id') };

  if (tag) {
    filter.tags = { $eq: requireString(tag, 'tag') };
  }

  if (search) {
    const regex = new RegExp(escapeRegex(requireString(search, 'search')), 'i');
    filter.$or = [{ title: regex }, { content: regex }];
  }

  const safePage = toIntegerInRange(page, 'page', 1, Number.MAX_SAFE_INTEGER);
  const safeLimit = toIntegerInRange(limit, 'limit', 1, MAX_PAGE_LIMIT);
  const skip = (safePage - 1) * safeLimit;

  try {
    const [notes, total] = await Promise.all([
      Note.find(filter)
        .sort({ isPinned: -1, updatedAt: -1 })
        .skip(skip)
        .limit(safeLimit)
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
  const filter = { _id: toObjectId(noteId, 'note id'), userId: toObjectId(userId, 'user id') };
  try {
    return await Note.findOne(filter).exec();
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
  const filter = { _id: toObjectId(noteId, 'note id'), userId: toObjectId(userId, 'user id') };
  const safeUpdates = pickNoteFields(updates);
  try {
    return await Note.findOneAndUpdate(
      filter,
      { $set: safeUpdates },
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
  const filter = { _id: toObjectId(noteId, 'note id'), userId: toObjectId(userId, 'user id') };
  try {
    return await Note.findOneAndDelete(filter).exec();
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
