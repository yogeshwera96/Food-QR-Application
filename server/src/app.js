import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoose from 'mongoose';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { apiRateLimiter, publicPassRateLimiter } from './middleware/rateLimiter.js';
import { sanitizeBody } from './middleware/validate.js';
import { AppError, errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getHealth } from './controllers/healthController.js';
import { getPublicPass } from './controllers/qrController.js';

import authRoutes from './routes/authRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import attendeeRoutes from './routes/attendeeRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import qrRoutes from './routes/qrRoutes.js';
import scanRoutes from './routes/scanRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import whatsappWebhookRoutes from './routes/whatsappWebhookRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  const corsOptions = {
    origin(origin, callback) {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
      const isLocalDevOrigin =
        env.isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin);
      if (
        !origin ||
        env.allowedOrigins.includes(normalizedOrigin) ||
        isLocalDevOrigin ||
        env.isTest
      ) {
        return callback(null, true);
      }
      return callback(new AppError('CORS origin not allowed', 403, 'CORS_NOT_ALLOWED'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(helmet());

  if (!env.isTest) {
    app.use(pinoHttp({ logger }));
  }

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(sanitizeBody);

  // Health check endpoint (as required at /api/health)
  app.get('/api/health', getHealth);

  app.use('/api', apiRateLimiter);

  // Fail fast with clear 503 if DB is disconnected instead of buffering/timing out
  const requireDbReady = (req, res, next) => {
    if (req.method === 'GET' && req.path.startsWith('/webhooks/whatsapp')) {
      return next();
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        message:
          'Database is not connected. Verify MongoDB Atlas IP Access List and MONGODB_URI.',
      });
    }
    return next();
  };

  app.use('/api/webhooks/whatsapp', requireDbReady, whatsappWebhookRoutes);
  app.use('/api/v1', requireDbReady);

  // Meta WhatsApp Webhook under /api/v1/webhooks/whatsapp
  app.use('/api/v1/webhooks/whatsapp', whatsappWebhookRoutes);

  // Read-only public pass viewer (never creates/generates new tokens)
  app.get('/api/v1/pass/:passToken', publicPassRateLimiter, getPublicPass);

  // Authenticated API routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/events', eventRoutes);
  app.use('/api/v1/attendees', attendeeRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/qr', qrRoutes);
  app.use('/api/v1/scans', scanRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
