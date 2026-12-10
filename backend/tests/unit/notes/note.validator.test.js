// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const {
  noteIdParamSchema,
  createNoteSchema,
  updateNoteSchema,
  listNotesQuerySchema,
  MAX_TAGS,
  TAG_MAX_LENGTH,
  MAX_PAGE_LIMIT,
} = require('../../../src/validators/note.validator');
const { validate } = require('../../../src/validators/auth.validator');
const {
  NOTE_TITLE_MAX_LENGTH,
  NOTE_CONTENT_MAX_LENGTH,
} = require('../../../src/models/note.model');
const { ValidationError } = require('../../../src/utils/errors');

/**
 * @typedef {import('../../../src/validators/auth.validator').FieldError} FieldError
 */

const res = /** @type {import('express').Response} */ (/** @type {unknown} */ ({}));

/**
 * Returns the field names of a failed parse, or [] if it succeeded.
 * @param {import('zod').ZodSafeParseResult<unknown>} result
 * @returns {string[]}
 */
function failedFields(result) {
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('note.validator', () => {
  afterEach(() => {
    sinon.restore();
  });

  describe('createNoteSchema', () => {
    it('accepts a valid note', () => {
      const result = createNoteSchema.safeParse({
        title: 'Shopping',
        content: 'Milk and eggs',
        tags: ['home'],
        isPinned: true,
      });

      expect(result.success).to.equal(true);
    });

    it('accepts a note with only a title and trims it', () => {
      const result = createNoteSchema.parse({ title: '  Shopping  ' });

      expect(result).to.deep.equal({ title: 'Shopping' });
    });

    it('rejects a missing or blank title', () => {
      expect(failedFields(createNoteSchema.safeParse({}))).to.deep.equal(['title']);
      expect(failedFields(createNoteSchema.safeParse({ title: '   ' }))).to.deep.equal(['title']);
    });

    it(`rejects a title longer than ${NOTE_TITLE_MAX_LENGTH} characters`, () => {
      const maximum = 'a'.repeat(NOTE_TITLE_MAX_LENGTH);
      const tooLong = 'a'.repeat(NOTE_TITLE_MAX_LENGTH + 1);

      expect(createNoteSchema.safeParse({ title: maximum }).success).to.equal(true);
      expect(failedFields(createNoteSchema.safeParse({ title: tooLong }))).to.deep.equal(['title']);
    });

    it(`rejects content longer than ${NOTE_CONTENT_MAX_LENGTH} characters`, () => {
      const tooLong = 'a'.repeat(NOTE_CONTENT_MAX_LENGTH + 1);

      expect(
        failedFields(createNoteSchema.safeParse({ title: 'A', content: tooLong }))
      ).to.deep.equal(['content']);
    });

    it(`rejects more than ${MAX_TAGS} tags`, () => {
      const tags = [];
      for (let i = 0; i <= MAX_TAGS; i++) {
        tags.push(`tag${i}`);
      }

      expect(failedFields(createNoteSchema.safeParse({ title: 'A', tags }))).to.deep.equal([
        'tags',
      ]);
    });

    it('rejects empty or too-long tags', () => {
      const tooLong = 'a'.repeat(TAG_MAX_LENGTH + 1);

      expect(createNoteSchema.safeParse({ title: 'A', tags: ['  '] }).success).to.equal(false);
      expect(createNoteSchema.safeParse({ title: 'A', tags: [tooLong] }).success).to.equal(false);
    });

    it('trims, lowercases and removes duplicate tags', () => {
      const result = createNoteSchema.parse({
        title: 'A',
        tags: [' Work ', 'work', 'URGENT', 'urgent '],
      });

      expect(result.tags).to.deep.equal(['work', 'urgent']);
    });

    it('rejects a non-boolean isPinned', () => {
      expect(
        failedFields(createNoteSchema.safeParse({ title: 'A', isPinned: 'yes' }))
      ).to.deep.equal(['isPinned']);
    });

    it('rejects unknown fields such as userId and _id', () => {
      const withUserId = createNoteSchema.safeParse({
        title: 'A',
        userId: '64b000000000000000000002',
      });
      const withId = createNoteSchema.safeParse({ title: 'A', _id: '64b000000000000000000002' });

      expect(withUserId.success).to.equal(false);
      expect(withId.success).to.equal(false);
    });
  });

  describe('updateNoteSchema', () => {
    it('accepts a single field', () => {
      const result = updateNoteSchema.parse({ isPinned: true });

      expect(result).to.deep.equal({ isPinned: true });
    });

    it('rejects an empty body', () => {
      expect(updateNoteSchema.safeParse({}).success).to.equal(false);
    });

    it('rejects a blank title', () => {
      expect(failedFields(updateNoteSchema.safeParse({ title: '  ' }))).to.deep.equal(['title']);
    });

    it('rejects unknown fields such as userId', () => {
      const result = updateNoteSchema.safeParse({ title: 'A', userId: '64b000000000000000000002' });

      expect(result.success).to.equal(false);
    });

    it('lowercases and removes duplicate tags', () => {
      const result = updateNoteSchema.parse({ tags: ['Home', 'home'] });

      expect(result.tags).to.deep.equal(['home']);
    });
  });

  describe('noteIdParamSchema', () => {
    it('accepts a 24-character hex id', () => {
      expect(noteIdParamSchema.safeParse({ id: '64b0000000000000000000aa' }).success).to.equal(
        true
      );
    });

    it('rejects invalid ids', () => {
      for (const id of ['123', 'not-an-object-id', 'zzzzzzzzzzzzzzzzzzzzzzzz', 'abcdefghijkl']) {
        expect(noteIdParamSchema.safeParse({ id }).success).to.equal(false);
      }
    });
  });

  describe('listNotesQuerySchema', () => {
    it('uses page 1 and limit 10 by default', () => {
      const result = listNotesQuerySchema.parse({});

      expect(result).to.deep.equal({ page: 1, limit: 10 });
    });

    it('converts page and limit from strings to numbers', () => {
      const result = listNotesQuerySchema.parse({ page: '2', limit: '25' });

      expect(result.page).to.equal(2);
      expect(result.limit).to.equal(25);
    });

    it('rejects page below 1 and non-numeric page', () => {
      expect(failedFields(listNotesQuerySchema.safeParse({ page: '0' }))).to.deep.equal(['page']);
      expect(failedFields(listNotesQuerySchema.safeParse({ page: 'abc' }))).to.deep.equal(['page']);
      expect(failedFields(listNotesQuerySchema.safeParse({ page: '1.5' }))).to.deep.equal(['page']);
    });

    it(`rejects limit below 1 or above ${MAX_PAGE_LIMIT}`, () => {
      const overMax = String(MAX_PAGE_LIMIT + 1);

      expect(failedFields(listNotesQuerySchema.safeParse({ limit: '0' }))).to.deep.equal(['limit']);
      expect(failedFields(listNotesQuerySchema.safeParse({ limit: overMax }))).to.deep.equal([
        'limit',
      ]);
      expect(listNotesQuerySchema.safeParse({ limit: String(MAX_PAGE_LIMIT) }).success).to.equal(
        true
      );
    });

    it('trims search and trims + lowercases tag', () => {
      const result = listNotesQuerySchema.parse({ search: '  hello  ', tag: ' Work ' });

      expect(result.search).to.equal('hello');
      expect(result.tag).to.equal('work');
    });

    it('rejects a search longer than 100 characters', () => {
      const result = listNotesQuerySchema.safeParse({ search: 'a'.repeat(101) });

      expect(failedFields(result)).to.deep.equal(['search']);
    });

    it('rejects a repeated query parameter (array value)', () => {
      const result = listNotesQuerySchema.safeParse({ tag: ['a', 'b'] });

      expect(failedFields(result)).to.deep.equal(['tag']);
    });
  });

  describe('validate middleware with params and query', () => {
    it('replaces req.query with the parsed values', () => {
      const next = sinon.spy();
      const req = /** @type {import('express').Request} */ (
        /** @type {unknown} */ ({ query: { page: '3' } })
      );

      validate(listNotesQuerySchema, 'query')(req, res, next);

      sinon.assert.calledOnceWithExactly(next);
      expect(req.query).to.deep.equal({ page: 3, limit: 10 });
    });

    it('forwards a ValidationError for an invalid note id in params', () => {
      const next = sinon.spy();
      const req = /** @type {import('express').Request} */ (
        /** @type {unknown} */ ({ params: { id: 'bad-id' } })
      );

      validate(noteIdParamSchema, 'params')(req, res, next);

      const err = next.firstCall.args[0];
      expect(err).to.be.instanceOf(ValidationError);
      expect(err).to.have.property('statusCode', 400);
      expect(/** @type {FieldError[]} */ (err.details)).to.deep.equal([
        { field: 'id', message: 'Invalid note id' },
      ]);
    });

    it('reports an empty PATCH body as a 400 on the body', () => {
      const next = sinon.spy();
      const req = /** @type {import('express').Request} */ (/** @type {unknown} */ ({ body: {} }));

      validate(updateNoteSchema)(req, res, next);

      const err = next.firstCall.args[0];
      expect(err).to.be.instanceOf(ValidationError);
      expect(/** @type {FieldError[]} */ (err.details)).to.deep.equal([
        { field: 'body', message: 'At least one field must be provided' },
      ]);
    });
  });
});
