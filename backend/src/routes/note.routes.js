// @ts-check
const express = require('express');
const noteController = require('../controllers/note.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { validate } = require('../validators/auth.validator');
const {
  noteIdParamSchema,
  createNoteSchema,
  updateNoteSchema,
  listNotesQuerySchema,
} = require('../validators/note.validator');

/** @type {import('express').Router} */
const router = express.Router();

// Every notes route requires a logged-in user.
router.use(authenticate);

router.post('/', validate(createNoteSchema), noteController.createNote);
router.get('/', validate(listNotesQuerySchema, 'query'), noteController.getNotes);
router.get('/:id', validate(noteIdParamSchema, 'params'), noteController.getNoteById);
router.patch(
  '/:id',
  validate(noteIdParamSchema, 'params'),
  validate(updateNoteSchema),
  noteController.updateNote
);
router.delete('/:id', validate(noteIdParamSchema, 'params'), noteController.deleteNote);

module.exports = router;
