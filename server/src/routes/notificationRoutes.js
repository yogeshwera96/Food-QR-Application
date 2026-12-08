import { Router } from 'express';
import { z } from 'zod';
import { NOTIFICATION_CHANNELS, ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as notificationController from '../controllers/notificationController.js';

const router = Router();

const resendSchema = z.object({
  channels: z
    .array(z.enum([NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS]))
    .optional(),
});

const bulkResendSchema = z.object({
  attendeeIds: z.array(z.string().min(12)).max(500).optional().default([]),
  eventId: z.string().optional().default(''),
  sendToAll: z.boolean().optional().default(false),
  channels: z
    .array(z.enum([NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS]))
    .optional(),
});

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', notificationController.listNotifications);
router.delete('/', notificationController.clearNotifications);
router.post(
  '/bulk-resend',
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
