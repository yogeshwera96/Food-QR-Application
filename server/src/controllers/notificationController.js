import { env } from '../config/env.js';
import { Notification } from '../models/Notification.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import * as notificationService from '../services/notificationService.js';
import { drainNotificationQueue, triggerQueueDrain } from '../services/notificationQueue.js';

async function finalizeImmediateDispatch(queuedCount, sinceDate) {
  if (!env.isTest && queuedCount > 0 && queuedCount <= 20) {
    await drainNotificationQueue(25);
    const recent = await Notification.find({ createdAt: { $gte: sinceDate } })
      .select('channel status lastError')
      .lean();
    const sentCount = recent.filter((n) => n.status === 'sent').length;
    const failed = recent.filter((n) => n.status === 'failed' || n.lastError);
    return {
      sentCount,
      failedCount: failed.length,
      errors: [...new Set(failed.map((f) => `${f.channel.toUpperCase()}: ${f.lastError}`).filter(Boolean))],
    };
  }
  triggerQueueDrain();
  return { sentCount: 0, failedCount: 0, errors: [] };
}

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
  const startedAt = new Date();
  const queued = await notificationService.resendAttendeeNotifications(
    req.params.attendeeId,
    req.body.channels,
    req.user,
    req.ip
  );
  const dispatch = await finalizeImmediateDispatch(queued.length, startedAt);
  res.json({
    success: true,
    data: {
      queuedCount: queued.length,
      smsProvider: env.SMS_PROVIDER,
      emailProvider: env.BREVO_API_KEY ? 'brevo' : env.SMTP_HOST ? 'smtp' : 'local_json',
      ...dispatch,
    },
  });
});

export const bulkResendNotifications = asyncHandler(async (req, res) => {
  const startedAt = new Date();
  const result = await notificationService.bulkResendNotifications(
    {
      attendeeIds: req.body.attendeeIds,
      eventId: req.body.eventId,
      sendToAll: req.body.sendToAll,
      channels: req.body.channels,
    },
    req.user,
    req.ip
  );
  const dispatch = await finalizeImmediateDispatch(result.queuedCount, startedAt);
  res.json({
    success: true,
    data: {
      ...result,
      ...dispatch,
    },
  });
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

export const deleteNotification = asyncHandler(async (req, res) => {
  const result = await notificationService.deleteNotification(
    req.params.notificationId,
    req.user,
    req.ip
  );
  res.json({ success: true, data: result });
});

export const clearNotifications = asyncHandler(async (req, res) => {
  const result = await notificationService.clearNotifications(
    { eventId: req.query.eventId, status: req.query.status },
    req.user,
    req.ip
  );
  res.json({ success: true, data: result });
});
