import { env } from '../config/env.js';
import { Notification } from '../models/Notification.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import * as notificationService from '../services/notificationService.js';
import * as whatsappService from '../services/whatsappService.js';
import { drainNotificationQueue, triggerQueueDrain } from '../services/notificationQueue.js';

async function finalizeImmediateDispatch(queuedCount, sinceDate) {
  if (!env.isTest && queuedCount > 0 && queuedCount <= 20) {
    await drainNotificationQueue(25);
    const recent = await Notification.find({ createdAt: { $gte: sinceDate } })
      .select('channel status lastError errorMessage')
      .lean();
    const sentCount = recent.filter((n) =>
      ['sent', 'delivered', 'read'].includes(n.status)
    ).length;
    const failed = recent.filter((n) => n.status === 'failed' || n.lastError || n.errorMessage);
    return {
      sentCount,
      failedCount: failed.length,
      errors: [
        ...new Set(
          failed
            .map((f) => `${f.channel.toUpperCase()}: ${f.errorMessage || f.lastError}`)
            .filter(Boolean)
        ),
      ],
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
    req.ip,
    {
      isResend: req.body.isResend !== false,
      preventDuplicates: Boolean(req.body.preventDuplicates),
      idempotencyKey: req.body.idempotencyKey || '',
    }
  );
  const dispatch = await finalizeImmediateDispatch(queued.length, startedAt);
  res.json({
    success: true,
    data: {
      queuedCount: queued.length,
      smsProvider: env.SMS_PROVIDER,
      whatsappConfig: whatsappService.getWhatsAppConfigSummary(),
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
      preventDuplicates: Boolean(req.body.preventDuplicates),
      isResend: req.body.isResend !== false,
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

export const getWhatsAppConfig = asyncHandler(async (req, res) => {
  const summary = whatsappService.getWhatsAppConfigSummary();
  const stats = await notificationService.getWhatsAppDashboardStats({
    eventId: req.query.eventId,
  });
  let templateLookup = null;
  if (req.query.checkTemplates === 'true') {
    templateLookup = await whatsappService.fetchConfiguredTemplates();
  }
  res.json({
    success: true,
    data: {
      config: summary,
      stats,
      ...(templateLookup ? { metaTemplates: templateLookup } : {}),
    },
  });
});

export const sendTestWhatsApp = asyncHandler(async (req, res) => {
  const record = await notificationService.sendTestWhatsApp(
    {
      to: req.body.to,
      templateName: req.body.templateName,
      languageCode: req.body.languageCode,
      bodyParams: req.body.bodyParams,
    },
    req.user,
    req.ip
  );
  res.json({
    success: true,
    data: {
      notification: record,
      message: `Test WhatsApp message (${record.templateName}) accepted by Meta Cloud API`,
    },
  });
});

export const resendFailedWhatsApp = asyncHandler(async (req, res) => {
  const startedAt = new Date();
  const result = await notificationService.resendFailedWhatsAppNotifications(
    { eventId: req.body?.eventId },
    req.user,
    req.ip
  );
  const dispatch = await finalizeImmediateDispatch(result.requeuedCount, startedAt);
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
