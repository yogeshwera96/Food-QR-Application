import { Router } from 'express';
import { z } from 'zod';
import { NOTIFICATION_CHANNELS, ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { notificationDispatchRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import * as notificationController from '../controllers/notificationController.js';

const router = Router();

const channelEnum = z.enum([
  NOTIFICATION_CHANNELS.EMAIL,
  NOTIFICATION_CHANNELS.SMS,
  NOTIFICATION_CHANNELS.WHATSAPP,
]);

const resendSchema = z.object({
  channels: z.array(channelEnum).optional(),
  isResend: z.boolean().optional(),
  preventDuplicates: z.boolean().optional(),
  idempotencyKey: z.string().max(120).optional(),
});

const bulkResendSchema = z.object({
  attendeeIds: z.array(z.string().min(12)).max(500).optional().default([]),
  eventId: z.string().optional().default(''),
  sendToAll: z.boolean().optional().default(false),
  channels: z.array(channelEnum).optional(),
  preventDuplicates: z.boolean().optional(),
  isResend: z.boolean().optional(),
});

const testWhatsAppSchema = z.object({
  to: z.string().min(10).max(24),
  templateName: z.string().max(120).optional(),
  languageCode: z.string().max(20).optional(),
  bodyParams: z.array(z.string().max(250)).max(6).optional(),
});

const resendFailedWhatsAppSchema = z.object({
  eventId: z.string().optional().default(''),
});

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', notificationController.listNotifications);
router.get('/whatsapp/config', notificationController.getWhatsAppConfig);
router.post(
  '/whatsapp/test',
  notificationDispatchRateLimiter,
  validate(testWhatsAppSchema),
  notificationController.sendTestWhatsApp
);
router.post(
  '/whatsapp/resend-failed',
  notificationDispatchRateLimiter,
  validate(resendFailedWhatsAppSchema),
  notificationController.resendFailedWhatsApp
);
router.delete('/', notificationController.clearNotifications);
router.post(
  '/bulk-resend',
  notificationDispatchRateLimiter,
  validate(bulkResendSchema),
  notificationController.bulkResendNotifications
);
router.post(
  '/attendee/:attendeeId/resend',
  validate(resendSchema),
  notificationController.resendAttendeeNotifications
);
router.post('/:notificationId/retry', notificationController.retryNotification);
router.delete('/:notificationId', notificationController.deleteNotification);

export default router;
