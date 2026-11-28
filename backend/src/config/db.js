// @ts-check
const mongoose = require('mongoose');
const env = require('./env');
const logger = require('./logger');

/**
 * @returns {Promise<typeof mongoose>}
 */
async function connectDatabase() {
  try {
    const connection = await mongoose.connect(env.MONGODB_URI);
    logger.info({ host: connection.connection.host }, 'MongoDB connected');
    return connection;
  } catch (err) {
    logger.error({ err }, 'MongoDB connection failed');
    throw err;
  }
}

/**
 * @returns {Promise<void>}
 */
async function disconnectDatabase() {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  } catch (err) {
    logger.error({ err }, 'MongoDB disconnection failed');
    throw err;
  }
}

module.exports = { connectDatabase, disconnectDatabase };
