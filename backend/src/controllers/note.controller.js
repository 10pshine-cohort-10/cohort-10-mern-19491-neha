// @ts-check
const logger = require('../config/logger');
const noteService = require('../services/note.service');
const { emitNoteCreated, emitNoteUpdated, emitNoteDeleted } = require('../realtime/socket');
const { UnauthorizedError } = require('../utils/errors');

/**
 * @typedef {import('../validators/note.validator').NoteIdParams} NoteIdParams
 * @typedef {import('../validators/note.validator').CreateNoteBody} CreateNoteBody
 * @typedef {import('../validators/note.validator').UpdateNoteBody} UpdateNoteBody
 * @typedef {import('../validators/note.validator').ListNotesQuery} ListNotesQuery
 * @typedef {import('../types/express').AuthUser} AuthUser
 */

/**
 * Returns the authenticated user set by the auth middleware, or throws if the
 * route was mounted without it.
 * @param {import('express').Request} req
 * @returns {AuthUser}
 */
function requireAuthUser(req) {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  return req.user;
}

/**
 * POST /api/notes
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function createNote(req, res, next) {
  try {
    const { id: userId } = requireAuthUser(req);
    const body = /** @type {CreateNoteBody} */ (req.body);
    const note = await noteService.createNote(userId, body);
    logger.info({ userId, noteId: String(note._id) }, 'Note created');
    // A real-time update must never fail the HTTP request.
    try {
      emitNoteCreated(userId, note);
    } catch {
      logger.warn({ userId, noteId: String(note._id) }, 'Could not emit note:created');
    }
    res.status(201).json({ success: true, data: { note } });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/notes
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function getNotes(req, res, next) {
  try {
    const { id: userId } = requireAuthUser(req);
    const query = /** @type {ListNotesQuery} */ (/** @type {unknown} */ (req.query));
    const { notes, pagination } = await noteService.getNotes(userId, query);
    res.status(200).json({ success: true, data: { notes, pagination } });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/notes/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function getNoteById(req, res, next) {
  try {
    const { id: userId } = requireAuthUser(req);
    const { id: noteId } = /** @type {NoteIdParams} */ (req.params);
    const note = await noteService.getNoteById(userId, noteId);
    res.status(200).json({ success: true, data: { note } });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/notes/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function updateNote(req, res, next) {
  try {
    const { id: userId } = requireAuthUser(req);
    const { id: noteId } = /** @type {NoteIdParams} */ (req.params);
    const updates = /** @type {UpdateNoteBody} */ (req.body);
    const note = await noteService.updateNote(userId, noteId, updates);
    logger.info({ userId, noteId }, 'Note updated');
    try {
      emitNoteUpdated(userId, note);
    } catch {
      logger.warn({ userId, noteId }, 'Could not emit note:updated');
    }
    res.status(200).json({ success: true, data: { note } });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/notes/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
async function deleteNote(req, res, next) {
  try {
    const { id: userId } = requireAuthUser(req);
    const { id: noteId } = /** @type {NoteIdParams} */ (req.params);
    await noteService.deleteNote(userId, noteId);
    logger.info({ userId, noteId }, 'Note deleted');
    try {
      emitNoteDeleted(userId, noteId);
    } catch {
      logger.warn({ userId, noteId }, 'Could not emit note:deleted');
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

module.exports = { createNote, getNotes, getNoteById, updateNote, deleteNote };
