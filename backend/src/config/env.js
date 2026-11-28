const dotenv = require('dotenv');

dotenv.config();

const DEFAULT_PORT = 5000;
const parsedPort = Number.parseInt(process.env.PORT, 10);

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number.isNaN(parsedPort) ? DEFAULT_PORT : parsedPort,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/notes_app',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
};

if (env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI environment variable is required in production');
}

module.exports = env;
