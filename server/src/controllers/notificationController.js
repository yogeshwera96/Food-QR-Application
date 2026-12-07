import { asyncHandler } from '../middleware/errorHandler.js';
import * as notificationService from '../services/notificationService.js';
import { triggerQueueDrain } from '../services/notificationQueue.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications({
    eventId: req.query.eventId,
    channel: req.query.channel,
    status: req.query.status,
    page: Number(req.query.page) || 1,
    limit: Math.min(100, Number(req.query.limit) || 25),
  });
  res.json({ success: true, data });
});

export const resendAttendeeNotifications = asyncHandler(async (req, res) => {
  const queued = await notificationService.resendAttendeeNotifications(
    req.params.attendeeId,
    req.body.channels,
    req.user,
    req.ip
  );
  triggerQueueDrain();
  res.json({ success: true, data: { queuedCount: queued.length } });
});

export const retryNotification = asyncHandler(async (req, res) => {
  const notification = await notificationService.retryNotificationById(
    req.params.notificationId,
    req.user,
    req.ip
  );
  triggerQueueDrain();
  res.json({ success: true, data: { notification } });
});
