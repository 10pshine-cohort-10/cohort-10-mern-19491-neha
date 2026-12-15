// @ts-check
const { z } = require('zod');
const { NOTE_TITLE_MAX_LENGTH, NOTE_CONTENT_MAX_LENGTH } = require('../models/note.model');

const MAX_TAGS = 10;
const TAG_MAX_LENGTH = 30;
const SEARCH_MAX_LENGTH = 100;
const DEFAULT_PAGE_LIMIT = 10;
const MAX_PAGE_LIMIT = 50;

// A MongoDB ObjectId is exactly 24 hex characters. (mongoose.isValidObjectId also
// accepts any 12-character string, so a regex is stricter here.)
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

/**
 * @param {string[]} tags
 * @returns {string[]}
 */
function removeDuplicateTags(tags) {
  return Array.from(new Set(tags));
}

const titleSchema = z
  .string({
    error: (issue) => (issue.input === undefined ? 'Title is required' : 'Title must be a string'),
  })
  .trim()
  .min(1, 'Title is required')
  .max(NOTE_TITLE_MAX_LENGTH, `Title must be at most ${NOTE_TITLE_MAX_LENGTH} characters`);

const contentSchema = z
  .string({ error: 'Content must be a string' })
  .max(NOTE_CONTENT_MAX_LENGTH, `Content must be at most ${NOTE_CONTENT_MAX_LENGTH} characters`);

const tagSchema = z
  .string({ error: 'Each tag must be a string' })
  .trim()
  .toLowerCase()
  .min(1, 'Tags cannot be empty')
  .max(TAG_MAX_LENGTH, `Each tag must be at most ${TAG_MAX_LENGTH} characters`);

const tagsSchema = z
  .array(tagSchema, { error: 'Tags must be an array of strings' })
  .max(MAX_TAGS, `A note can have at most ${MAX_TAGS} tags`)
  .transform(removeDuplicateTags);

const isPinnedSchema = z.boolean({ error: 'isPinned must be true or false' });

const noteIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, 'Invalid note id'),
});

// .strict() rejects unknown fields such as userId or _id.
const createNoteSchema = z
  .object({
    title: titleSchema,
    content: contentSchema.optional(),
    tags: tagsSchema.optional(),
    isPinned: isPinnedSchema.optional(),
  })
  .strict();

const updateNoteSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
    tags: tagsSchema.optional(),
    isPinned: isPinnedSchema.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    error: 'At least one field must be provided',
  });

const listNotesQuerySchema = z.object({
  page: z.coerce
    .number({ error: 'Page must be a number' })
    .int('Page must be a whole number')
    .min(1, 'Page must be at least 1')
    .default(1),
  limit: z.coerce
    .number({ error: 'Limit must be a number' })
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(MAX_PAGE_LIMIT, `Limit must be at most ${MAX_PAGE_LIMIT}`)
    .default(DEFAULT_PAGE_LIMIT),
  search: z
    .string({ error: 'Search must be a single string' })
    .trim()
    .max(SEARCH_MAX_LENGTH, `Search must be at most ${SEARCH_MAX_LENGTH} characters`)
    .optional(),
  tag: z
    .string({ error: 'Tag must be a single string' })
    .trim()
    .toLowerCase()
    .max(TAG_MAX_LENGTH, `Tag must be at most ${TAG_MAX_LENGTH} characters`)
    .optional(),
});

/**
 * @typedef {z.infer<typeof noteIdParamSchema>} NoteIdParams
 * @typedef {z.infer<typeof createNoteSchema>} CreateNoteBody
 * @typedef {z.infer<typeof updateNoteSchema>} UpdateNoteBody
 * @typedef {z.infer<typeof listNotesQuerySchema>} ListNotesQuery
 */

module.exports = {
  noteIdParamSchema,
  createNoteSchema,
  updateNoteSchema,
  listNotesQuerySchema,
  MAX_TAGS,
  TAG_MAX_LENGTH,
  MAX_PAGE_LIMIT,
};
