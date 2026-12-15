// @ts-check
const { expect } = require('chai');
const sinon = require('sinon');
const dotenv = require('dotenv');

const ENV_PATH = require.resolve('../../../src/config/env');

/**
 * Re-evaluates env.js with the given overrides (undefined deletes the variable),
 * then restores process.env and the module cache. dotenv.config() is a no-op while
 * env.js reloads, so values from a local .env file cannot leak into the tests.
 * @param {Record<string, string | undefined>} overrides
 * @returns {import('../../../src/config/env').EnvConfig}
 */
function loadEnv(overrides) {
  /** @type {Record<string, string | undefined>} */
  const previous = {};
  const cached = require.cache[ENV_PATH];
  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  delete require.cache[ENV_PATH];
  const configStub = sinon.stub(dotenv, 'config').returns({ parsed: {} });
  try {
    return require(ENV_PATH);
  } finally {
    configStub.restore();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    require.cache[ENV_PATH] = cached;
  }
}

describe('config/env', () => {
  describe('JWT_EXPIRES_IN', () => {
    for (const value of ['0s', '0d']) {
      it(`rejects "${value}"`, () => {
        expect(() => loadEnv({ JWT_EXPIRES_IN: value })).to.throw(/JWT_EXPIRES_IN/);
      });
    }

    it('accepts "1d"', () => {
      expect(loadEnv({ JWT_EXPIRES_IN: '1d' }).JWT_EXPIRES_IN).to.equal('1d');
    });
  });

  describe('TRUST_PROXY', () => {
    for (const value of [undefined, '', '  ', 'false', 'FALSE']) {
      it(`is false for ${JSON.stringify(value)}`, () => {
        expect(loadEnv({ TRUST_PROXY: value }).TRUST_PROXY).to.equal(false);
      });
    }

    for (const value of ['true', 'TRUE', '1', '2']) {
      it(`rejects "${value}"`, () => {
        expect(() => loadEnv({ TRUST_PROXY: value })).to.throw(/TRUST_PROXY/);
      });
    }

    it('returns the trimmed proxy list', () => {
      expect(loadEnv({ TRUST_PROXY: ' loopback, 10.0.0.1 ' }).TRUST_PROXY).to.equal(
        'loopback, 10.0.0.1'
      );
    });
  });
});
