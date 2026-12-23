// @ts-check
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../config/logger');
const userRepository = require('../repositories/user.repository');

// setTimeout can't wait longer than this (about 24.8 days). A longer delay fires at once.
const MAX_TIMER_DELAY_MS = 2147483647;

/** @type {import('socket.io').Server | null} */
let io = null;

/**
 * Each user has their own room, so note events only reach that user's tabs.
 * @param {string} userId
 * @returns {string}
 */
function userRoom(userId) {
  return 'user:' + userId;
}

/**
 * Logs why a socket was rejected. Never logs the token.
 * @param {import('socket.io').Socket} socket
 * @param {string} reason
 * @param {string} [userId]
 * @returns {void}
 */
function logRejection(socket, reason, userId) {
  logger.warn({ socketId: socket.id, reason, userId }, 'Socket authentication rejected');
}

/**
 * Socket.IO middleware. Checks the JWT from `handshake.auth.token` the same way
 * as auth.middleware.js (HS256 only, must have sub/jti/exp, must not be revoked).
 * On success the socket joins the user's room and is disconnected when the token expires.
 * @param {import('socket.io').Socket} socket
 * @param {(err?: Error) => void} next
 * @returns {Promise<void>}
 */
async function socketAuth(socket, next) {
  try {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') {
      logRejection(socket, 'missing_token');
      next(new Error('Unauthorized'));
      return;
    }

    /** @type {string | import('jsonwebtoken').JwtPayload} */
    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (verifyErr) {
      const errName = verifyErr instanceof Error ? verifyErr.name : 'unknown';
      logRejection(socket, `verify_failed:${errName}`);
      next(new Error('Unauthorized'));
      return;
    }

    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0 ||
      typeof payload.exp !== 'number'
    ) {
      logRejection(socket, 'missing_claims');
      next(new Error('Unauthorized'));
      return;
    }

    if (await userRepository.isTokenRevoked(payload.jti)) {
      logRejection(socket, 'revoked', payload.sub);
      next(new Error('Unauthorized'));
      return;
    }

    const userId = payload.sub;
    socket.data.userId = userId;
    socket.data.jti = payload.jti;
    socket.join(userRoom(userId));

    // Disconnect the socket when the token expires, like the REST API would start
    // answering 401. The timer is cleared if the socket disconnects first.
    const msUntilExpiry = Math.min(payload.exp * 1000 - Date.now(), MAX_TIMER_DELAY_MS);
    const expiryTimer = setTimeout(() => {
      logger.info({ userId, socketId: socket.id }, 'Socket token expired');
      socket.disconnect(true);
    }, msUntilExpiry);
    // Don't keep the Node process alive just for this timer.
    expiryTimer.unref();
    socket.on('disconnect', () => clearTimeout(expiryTimer));

    next();
  } catch (err) {
    // For example the database is down while checking the revoked list.
    const errName = err instanceof Error ? err.name : typeof err;
    logRejection(socket, `error:${errName}`);
    next(new Error('Unauthorized'));
  }
}

/**
 * @param {import('socket.io').Socket} socket
 * @returns {void}
 */
function handleConnection(socket) {
  const userId = socket.data.userId;
  logger.info({ userId, socketId: socket.id }, 'Socket connected');
  socket.on('disconnect', (reason) => {
    logger.info({ userId, socketId: socket.id, reason }, 'Socket disconnected');
  });
}

/**
 * Creates the Socket.IO server on the same HTTP server as Express.
 * @param {import('http').Server} httpServer
 * @returns {import('socket.io').Server}
 */
function initSocket(httpServer) {
  // Same CORS rules as Express in app.js.
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN,
      credentials: true,
    },
  });
  io.use(socketAuth);
  io.on('connection', handleConnection);
  return io;
}

/**
 * Sends an event to every socket of one user. Does nothing if Socket.IO is not
 * running (for example in unit tests). Never throws.
 * @param {string} userId
 * @param {string} event
 * @param {Record<string, unknown>} payload
 * @returns {void}
 */
function emitToUser(userId, event, payload) {
  if (!io) {
    return;
  }
  try {
    io.to(userRoom(userId)).emit(event, payload);
  } catch (err) {
    const errName = err instanceof Error ? err.name : typeof err;
    logger.warn({ userId, event, errName }, 'Socket emit failed');
  }
}

/**
 * @param {string} userId
 * @param {unknown} note The same note object the REST response sends.
 * @returns {void}
 */
function emitNoteCreated(userId, note) {
  emitToUser(userId, 'note:created', { note });
}

/**
 * @param {string} userId
 * @param {unknown} note The same note object the REST response sends.
 * @returns {void}
 */
function emitNoteUpdated(userId, note) {
  emitToUser(userId, 'note:updated', { note });
}

/**
 * @param {string} userId
 * @param {string} noteId
 * @returns {void}
 */
function emitNoteDeleted(userId, noteId) {
  emitToUser(userId, 'note:deleted', { noteId });
}

/**
 * Disconnects the sockets that were opened with one token (used after logout).
 * Other tabs logged in with a different token stay connected. Never throws.
 * @param {string} userId
 * @param {string} jti
 * @returns {Promise<void>}
 */
async function disconnectTokenSockets(userId, jti) {
  if (!io) {
    return;
  }
  try {
    const sockets = await io.in(userRoom(userId)).fetchSockets();
    for (const socket of sockets) {
      if (socket.data.jti === jti) {
        socket.disconnect(true);
      }
    }
  } catch (err) {
    const errName = err instanceof Error ? err.name : typeof err;
    logger.warn({ userId, errName }, 'Could not disconnect sockets after logout');
  }
}

/**
 * Closes all sockets and the Socket.IO server. Note: io.close() also closes the
 * HTTP server it is attached to.
 * @returns {Promise<void>}
 */
async function closeSocket() {
  if (!io) {
    return;
  }
  const activeIo = io;
  io = null;
  await new Promise((resolve) => {
    activeIo.close(() => resolve(undefined));
  });
}

/**
 * Only for unit tests: replaces the Socket.IO server with a fake one (or null).
 * @param {import('socket.io').Server | null} fakeIo
 * @returns {void}
 */
function setIoForTests(fakeIo) {
  io = fakeIo;
}

module.exports = {
  initSocket,
  socketAuth,
  emitNoteCreated,
  emitNoteUpdated,
  emitNoteDeleted,
  disconnectTokenSockets,
  closeSocket,
  setIoForTests,
};
