import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.isTest ? 10000 : env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests, please try again shortly.',
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.isTest ? 1000 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'AUTH_RATE_LIMIT',
    message: 'Too many login attempts. Please wait a minute before trying again.',
  },
});

export const scanRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.isTest ? 5000 : env.SCAN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'SCAN_RATE_LIMIT',
    message: 'Scanning rate limit exceeded. Please pause briefly.',
  },
});

export const publicPassRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.isTest ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'PASS_RATE_LIMIT',
    message: 'Too many requests for QR pass.',
  },
});

export const notificationDispatchRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.isTest ? 1000 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'NOTIFICATION_RATE_LIMIT',
    message: 'Too many bulk or WhatsApp send requests. Please wait a minute before retrying.',
  },
});
