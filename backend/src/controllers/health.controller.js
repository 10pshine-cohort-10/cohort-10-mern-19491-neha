// @ts-check
const mongoose = require('mongoose');

/** @type {Record<number, string>} */
const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 * @returns {void}
 */
function getHealth(_req, res) {
  const dbState = DB_STATES[mongoose.connection.readyState] || 'unknown';

  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      db: dbState,
    },
  });
}

module.exports = { getHealth };
