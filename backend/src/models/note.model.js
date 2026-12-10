// @ts-check
const mongoose = require('mongoose');

const NOTE_TITLE_MAX_LENGTH = 150;
const NOTE_CONTENT_MAX_LENGTH = 10000;

/**
 * @typedef {Object} NoteAttrs
 * @property {import('mongoose').Types.ObjectId} userId
 * @property {string} title
 * @property {string} content
 * @property {string[]} tags
 * @property {boolean} isPinned
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * @typedef {import('mongoose').HydratedDocument<NoteAttrs>} NoteDocument
 */

/** @type {import('mongoose').Schema<NoteAttrs>} */
const noteSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: NOTE_TITLE_MAX_LENGTH,
    },
    content: {
      type: String,
      default: '',
      maxlength: NOTE_CONTENT_MAX_LENGTH,
    },
    tags: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: [],
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      /**
       * @param {unknown} _doc
       * @param {Record<string, unknown>} ret
       * @returns {Record<string, unknown>}
       */
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Matches the list query: one user's notes, pinned first, newest first.
noteSchema.index({ userId: 1, isPinned: -1, updatedAt: -1 });

/** @type {import('mongoose').Model<NoteAttrs>} */
const Note = mongoose.model('Note', noteSchema);

module.exports = { Note, NOTE_TITLE_MAX_LENGTH, NOTE_CONTENT_MAX_LENGTH };
