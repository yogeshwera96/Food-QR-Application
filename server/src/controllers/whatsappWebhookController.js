import crypto from 'node:crypto';
import { AUDIT_ACTIONS, NOTIFICATION_CHANNELS, NOTIFICATION_STATUS } from '@food-qr/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification } from '../models/Notification.js';
import { WhatsAppWebhookEvent } from '../models/WhatsAppWebhookEvent.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { recordAudit } from '../services/auditService.js';

const STATUS_RANK = {
  [NOTIFICATION_STATUS.PENDING]: 0,
  [NOTIFICATION_STATUS.PROCESSING]: 1,
  [NOTIFICATION_STATUS.SENT]: 2,
  [NOTIFICATION_STATUS.FAILED]: 2,
  [NOTIFICATION_STATUS.DELIVERED]: 3,
  [NOTIFICATION_STATUS.READ]: 4,
};

function timingSafeMatch(expected, received) {
  const a = Buffer.from(String(expected || ''), 'utf8');
  const b = Buffer.from(String(received || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function mapMetaStatus(metaStatus) {
  const normalized = String(metaStatus || '').toLowerCase();
  if (normalized === 'sent') return NOTIFICATION_STATUS.SENT;
  if (normalized === 'delivered') return NOTIFICATION_STATUS.DELIVERED;
  if (normalized === 'read') return NOTIFICATION_STATUS.READ;
  if (normalized === 'failed') return NOTIFICATION_STATUS.FAILED;
  return null;
}

export const verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (
    mode === 'subscribe' &&
    env.WHATSAPP_WEBHOOK_VERIFY_TOKEN &&
    timingSafeMatch(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN, token)
  ) {
    return res.status(200).type('text/plain').send(String(challenge || ''));
  }

  logger.warn({ mode }, 'Meta WhatsApp webhook verification rejected');
  return res.status(403).json({
    success: false,
    code: 'WEBHOOK_VERIFICATION_FAILED',
    message: 'Webhook verification token mismatch',
  });
};

export const handleWebhook = asyncHandler(async (req, res) => {
  if (!env.WHATSAPP_APP_SECRET) {
    logger.error('WHATSAPP_APP_SECRET is not configured; rejecting webhook POST');
    return res.status(503).json({
      success: false,
      code: 'WEBHOOK_SECRET_NOT_CONFIGURED',
      message: 'WhatsApp webhook app secret is not configured on the server',
    });
  }

  const signatureHeader = String(req.headers['x-hub-signature-256'] || '');
  const rawBody = req.rawBody;

  if (!signatureHeader || !rawBody || !Buffer.isBuffer(rawBody)) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_WEBHOOK_SIGNATURE',
      message: 'Missing webhook signature or raw payload',
    });
  }

  const expectedSignature = `sha256=${crypto
    .createHmac('sha256', env.WHATSAPP_APP_SECRET)
    .update(rawBody)
    .digest('hex')}`;

  if (!timingSafeMatch(expectedSignature, signatureHeader)) {
    logger.warn('Rejected WhatsApp webhook due to invalid X-Hub-Signature-256');
    return res.status(401).json({
      success: false,
      code: 'INVALID_WEBHOOK_SIGNATURE',
      message: 'Webhook signature verification failed',
    });
  }

  const payload = req.body || {};
  if (payload.object && payload.object !== 'whatsapp_business_account') {
    return res.status(200).json({ success: true, ignored: true });
  }

  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  let processed = 0;
  let duplicatesIgnored = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};
      const statuses = Array.isArray(value.statuses) ? value.statuses : [];

      for (const statusItem of statuses) {
        const providerMessageId = String(statusItem?.id || '').trim();
        const mappedStatus = mapMetaStatus(statusItem?.status);
        const timestampSec = Number(statusItem?.timestamp) || Math.floor(Date.now() / 1000);
        const eventTimestamp = new Date(timestampSec * 1000);

        if (!providerMessageId || !mappedStatus) continue;

        const eventKey = `${providerMessageId}:${mappedStatus}:${timestampSec}`;
        const firstError = Array.isArray(statusItem.errors) ? statusItem.errors[0] : null;
        const errorCode = firstError?.code ? String(firstError.code) : '';
        const errorMessage = firstError
          ? firstError.error_data?.details || firstError.message || firstError.title || `Meta error ${errorCode}`
          : '';

        const notification = await Notification.findOne({
          providerMessageId,
          channel: NOTIFICATION_CHANNELS.WHATSAPP,
        });

        try {
          await WhatsAppWebhookEvent.create({
            eventKey,
            providerMessageId,
            notificationId: notification?._id || null,
            recipientNumber: String(statusItem.recipient_id || ''),
            status: mappedStatus,
            eventTimestamp,
            errorCode,
            errorMessage,
            rawStatus: {
              id: providerMessageId,
              status: statusItem.status,
              timestamp: statusItem.timestamp,
              recipient_id: statusItem.recipient_id,
              errors: statusItem.errors || [],
            },
          });
        } catch (err) {
          if (err.code === 11000) {
            duplicatesIgnored += 1;
            continue;
          }
          throw err;
        }

        if (notification) {
          const alreadyLogged = notification.webhookEvents?.some((ev) => ev.eventKey === eventKey);
          if (alreadyLogged) {
            duplicatesIgnored += 1;
            continue;
          }

          const currentRank = STATUS_RANK[notification.status] ?? 0;
          const nextRank = STATUS_RANK[mappedStatus] ?? 0;

          if (
            nextRank > currentRank ||
            (mappedStatus === NOTIFICATION_STATUS.FAILED &&
              notification.status !== NOTIFICATION_STATUS.DELIVERED &&
              notification.status !== NOTIFICATION_STATUS.READ)
          ) {
            notification.status = mappedStatus;
          }

          if (mappedStatus === NOTIFICATION_STATUS.SENT && !notification.sentAt) {
            notification.sentAt = eventTimestamp;
          }
          if (mappedStatus === NOTIFICATION_STATUS.DELIVERED) {
            notification.deliveredAt = notification.deliveredAt || eventTimestamp;
            if (!notification.sentAt) notification.sentAt = eventTimestamp;
          }
          if (mappedStatus === NOTIFICATION_STATUS.READ) {
            notification.readAt = notification.readAt || eventTimestamp;
            notification.deliveredAt = notification.deliveredAt || eventTimestamp;
            if (!notification.sentAt) notification.sentAt = eventTimestamp;
          }
          if (mappedStatus === NOTIFICATION_STATUS.FAILED && errorMessage) {
            notification.errorMessage = errorMessage;
            notification.lastError = errorMessage;
          }

          notification.webhookEvents.push({
            eventKey,
            status: mappedStatus,
            timestamp: eventTimestamp,
            errorCode,
            errorMessage,
          });

          await notification.save();
          processed += 1;
        } else {
          processed += 1;
        }
      }
    }
  }

  if (processed > 0) {
    await recordAudit({
      actor: null,
      action: AUDIT_ACTIONS.WHATSAPP_WEBHOOK_PROCESSED,
      entityType: 'WhatsAppWebhook',
      details: { processed, duplicatesIgnored },
      ipAddress: req.ip,
    });
  }

  return res.status(200).json({
    success: true,
    received: true,
    processed,
    duplicatesIgnored,
  });
});
