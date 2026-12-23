// @ts-check
const http = require('http');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const { User } = require('./models/user.model');
const { RevokedToken } = require('./models/revokedToken.model');
const { Note } = require('./models/note.model');
const app = require('./app');
const { initSocket, closeSocket } = require('./realtime/socket');

/** @type {import('http').Server | undefined} */
let server;
let isShuttingDown = false;

/**
 * @returns {Promise<void>}
 */
async function startServer() {
  try {
    await connectDatabase();
    await Promise.all([User.init(), RevokedToken.init(), Note.init()]);
    // Express and Socket.IO share one HTTP server (and one port).
    server = http.createServer(app);
    initSocket(server);
    server.listen(env.PORT, () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Server listening');
    });
  } catch (err) {
    logger.fatal({ err }, 'Failed to start server');
    process.exit(1);
  }
}

/**
 * @param {NodeJS.Signals} signal
 * @returns {Promise<void>}
 */
async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'Shutdown signal received');
  try {
    // Close the sockets first: open WebSocket connections would keep the HTTP server open.
    await closeSocket();
    // io.close() above already closes the HTTP server, so only close it if it is still listening.
    if (server && server.listening) {
      const activeServer = server;
      await new Promise((resolve, reject) => {
        activeServer.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve(undefined);
        });
      });
    }
    await disconnectDatabase();
    process.exit(0);
  } catch (err) {
    logger.error({ err, signal }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

startServer();
