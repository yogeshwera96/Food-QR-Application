import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.isProd ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-hub-signature-256"]',
      'req.body.password',
      'req.body.currentPassword',
      'req.body.newPassword',
      'passwordHash',
      'encryptedToken',
      'encryptedPassToken',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_APP_SECRET',
      'accessToken',
    ],
    remove: true,
  },
  base: {
    service: 'smart-food-qr-api',
    env: env.NODE_ENV,
  },
});
