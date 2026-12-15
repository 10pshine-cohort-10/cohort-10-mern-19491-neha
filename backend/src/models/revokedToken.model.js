// @ts-check
const mongoose = require('mongoose');

/**
 * A revoked JWT, identified only by its `jti` claim. The raw token is never stored.
 * Documents are removed automatically by MongoDB's TTL monitor once `expiresAt` passes,
 * at which point the token would be rejected as expired anyway.
 *
 * @typedef {Object} RevokedTokenAttrs
 * @property {string} jti
 * @property {Date} expiresAt
 */

/** @type {import('mongoose').Schema<RevokedTokenAttrs>} */
const revokedTokenSchema = new mongoose.Schema({
  jti: {
    type: String,
    required: true,
    unique: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
});

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** @type {import('mongoose').Model<RevokedTokenAttrs>} */
const RevokedToken = mongoose.model('RevokedToken', revokedTokenSchema);

module.exports = { RevokedToken };
