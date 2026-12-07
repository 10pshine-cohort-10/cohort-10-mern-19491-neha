// @ts-check
const mongoose = require('mongoose');

const USER_NAME_MAX_LENGTH = 50;

/**
 * @typedef {Object} UserAttrs
 * @property {string} email
 * @property {string} password bcrypt hash; never selected unless explicitly requested
 * @property {string} name
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * @typedef {import('mongoose').HydratedDocument<UserAttrs>} UserDocument
 */

/** @type {import('mongoose').Schema<UserAttrs>} */
const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: USER_NAME_MAX_LENGTH,
    },
  },
  {
    timestamps: true,
    toJSON: {
      /**
       * @param {unknown} _doc
       * @param {Record<string, unknown>} ret
       * @returns {Record<string, unknown>}
       */
      transform(_doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

/** @type {import('mongoose').Model<UserAttrs>} */
const User = mongoose.model('User', userSchema);

module.exports = { User, USER_NAME_MAX_LENGTH };
