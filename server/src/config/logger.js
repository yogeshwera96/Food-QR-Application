import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.isProd ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.body.password',
      'req.body.currentPassword',
      'req.body.newPassword',
      'passwordHash',
      'encryptedToken',
    ],
    remove: true,
  },
  base: {
    service: 'smart-food-qr-api',
    env: env.NODE_ENV,
  },
});
