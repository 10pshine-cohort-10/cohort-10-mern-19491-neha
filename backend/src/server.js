// @ts-check
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const { User } = require('./models/user.model');
const { RevokedToken } = require('./models/revokedToken.model');
const { Note } = require('./models/note.model');
const app = require('./app');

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
    server = app.listen(env.PORT, () => {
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
    if (server) {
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

/**
 * Signal listeners cannot return a promise, so a failed shutdown is handled here.
 * @param {NodeJS.Signals} signal
 * @returns {void}
 */
function handleShutdownSignal(signal) {
  shutdown(signal).catch((err) => {
    logger.error({ err, signal }, 'Error during graceful shutdown');
    process.exit(1);
  });
}

process.on('SIGINT', handleShutdownSignal);
process.on('SIGTERM', handleShutdownSignal);
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

startServer().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
