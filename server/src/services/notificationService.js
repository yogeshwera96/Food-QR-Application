import crypto from 'node:crypto';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import {
  AUDIT_ACTIONS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STATUS,
  formatWhatsAppNumber,
} from '@food-qr/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification } from '../models/Notification.js';
import { Attendee } from '../models/Attendee.js';
import { Event } from '../models/Event.js';
import { AppError } from '../middleware/errorHandler.js';
import { getActiveQRMaterialForAttendee, renderQRPngBuffer } from './qrService.js';
import { recordAudit } from './auditService.js';
import {
  getWhatsAppConfigSummary,
  sendTestWhatsAppMessage,
  sendWhatsAppQrInvitation,
} from './whatsappService.js';

let cachedTransporter = null;

function getMailTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (env.SMTP_HOST) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          }
        : undefined,
    });
  } else {
    // Local / test fallback: builds full MIME message without requiring external SMTP server
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }
  return cachedTransporter;
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseFromAddress(fromStr) {
  const match = String(fromStr || '').match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || 'Smart Food QR').trim(),
      email: match[2].trim(),
    };
  }
  return {
    name: 'Smart Food QR',
    email: String(fromStr || 'no-reply@conference.local').trim(),
  };
}

function buildEmailHtml({ event, attendee, qrData, eventDate, imgSrc }) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #0f766e; color: #ffffff; padding: 24px;">
        <h1 style="margin: 0; font-size: 22px;">${escapeHtml(event.name)}</h1>
        <p style="margin: 6px 0 0; opacity: 0.9;">Official Food Distribution Pass</p>
      </div>
      <div style="padding: 24px;">
        <p>Hello <strong>${escapeHtml(attendee.name)}</strong>,</p>
        <p>Your registration is confirmed. Present the QR code below at the food distribution counter.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 8px;">
          <tr><td style="padding: 8px 12px; color: #475569;">Attendee ID</td><td style="padding: 8px 12px; font-weight: bold;">${escapeHtml(attendee.attendeeCode)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #475569;">Event Date</td><td style="padding: 8px 12px;">${escapeHtml(eventDate)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #475569;">Venue</td><td style="padding: 8px 12px;">${escapeHtml(event.venue)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #475569;">Meal Eligibility</td><td style="padding: 8px 12px;">${attendee.lunchEligible ? 'Lunch' : ''}${attendee.lunchEligible && attendee.dinnerEligible ? ' & ' : ''}${attendee.dinnerEligible ? 'Dinner' : ''}${!attendee.lunchEligible && !attendee.dinnerEligible ? 'None' : ''}</td></tr>
        </table>
        <div style="text-align: center; margin: 24px 0;">
          <img src="${imgSrc}" alt="Food Pass QR Code" style="width: 240px; height: 240px; border: 8px solid #f1f5f9; border-radius: 12px;" />
        </div>
        <p style="font-size: 13px; color: #475569;">
          You can also open your mobile pass link anytime: <a href="${escapeHtml(qrData.passUrl)}">View Mobile QR Pass</a>
        </p>
        <p style="font-size: 12px; color: #64748b; margin-top: 20px;">
          Instructions: Keep this QR code ready on your phone or printed pass. Each eligible meal (Lunch and Dinner) can be collected once. Do not share this pass with others.
        </p>
      </div>
    </div>
  `;
}

export async function dispatchEmailNotification({ event, attendee, qrData }) {
  const qrBuffer = await renderQRPngBuffer(qrData.rawToken);
  const eventDate = new Date(event.date).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const subject = `[${event.name}] Your Food Distribution QR Pass (${attendee.attendeeCode})`;
  const textContent = `Hello ${attendee.name},\n\nEvent: ${event.name}\nAttendee ID: ${attendee.attendeeCode}\nDate: ${eventDate}\nVenue: ${event.venue}\n\nPresent the attached QR code at the food counter, or open: ${qrData.passUrl}`;

  if (env.BREVO_API_KEY && !env.isTest) {
    const base64Qr = qrBuffer.toString('base64');
    const htmlContent = buildEmailHtml({
      event,
      attendee,
      qrData,
      eventDate,
      imgSrc: `data:image/png;base64,${base64Qr}`,
    });
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: parseFromAddress(env.SMTP_FROM),
        to: [{ email: attendee.email, name: attendee.name }],
        subject,
        htmlContent,
        textContent,
        attachment: [
          {
            name: `food-pass-${attendee.attendeeCode}.png`,
            content: base64Qr,
          },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Brevo API error (${res.status})`);
    }
    return data.messageId || `brevo-${Date.now()}`;
  }

  const transporter = getMailTransporter();
  const html = buildEmailHtml({
    event,
    attendee,
    qrData,
    eventDate,
    imgSrc: 'cid:food-qr-pass',
  });

  const info = await transporter.sendMail({
    from: env.SMTP_FROM,
    to: attendee.email,
    subject,
    text: textContent,
    html,
    attachments: [
      {
        filename: `food-pass-${attendee.attendeeCode}.png`,
        content: qrBuffer,
        cid: 'food-qr-pass',
      },
    ],
  });

  return info.messageId || `mail-${Date.now()}`;
}

function formatRecipientPhone(phone) {
  const cleaned = String(phone || '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  const prefix = String(env.DEFAULT_PHONE_COUNTRY_CODE || '').trim();
  if (prefix) {
    return `${prefix.startsWith('+') ? prefix : `+${prefix}`}${cleaned}`;
  }
  return cleaned;
}

export async function dispatchSmsNotification({ event, attendee, qrData }) {
  const messageBody = `${event.name} Food Pass (${attendee.attendeeCode}): Open your QR pass at ${qrData.passUrl}`;
  const formattedPhone = formatRecipientPhone(attendee.phone);

  if (env.SMS_PROVIDER === 'mock') {
    logger.info({ to: formattedPhone, attendeeId: attendee._id, url: qrData.passUrl }, 'Mock SMS dispatched');
    return `mock-sms-${Date.now()}`;
  }

  if (env.SMS_PROVIDER === 'twilio') {
    if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM_NUMBER) {
      throw new Error('Twilio credentials are not configured');
    }
    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const body = new URLSearchParams({
      To: formattedPhone,
      From: env.TWILIO_FROM_NUMBER,
      Body: messageBody,
    });
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || `Twilio HTTP ${res.status}`);
    }
    return data.sid || `twilio-${Date.now()}`;
  }

  if (env.SMS_PROVIDER === 'webhook') {
    if (!env.SMS_WEBHOOK_URL) {
      throw new Error('SMS_WEBHOOK_URL is not configured');
    }
    const headers = { 'Content-Type': 'application/json' };
    if (env.SMS_WEBHOOK_TOKEN) {
      headers.Authorization = `Bearer ${env.SMS_WEBHOOK_TOKEN}`;
    }
    const res = await fetch(env.SMS_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: formattedPhone,
        message: messageBody,
        attendeeId: attendee._id,
        attendeeCode: attendee.attendeeCode,
        eventId: event._id,
        passUrl: qrData.passUrl,
      }),
    });
    if (!res.ok) {
      throw new Error(`SMS webhook failed with status ${res.status}`);
    }
    return `webhook-${Date.now()}`;
  }

  if (env.SMS_PROVIDER === 'brevo') {
    if (!env.BREVO_API_KEY) {
      throw new Error('BREVO_API_KEY is required for Brevo SMS');
    }
    const formattedRecipient = formattedPhone.startsWith('+')
      ? formattedPhone
      : `+91${formattedPhone}`;
    const res = await fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: env.BREVO_SMS_SENDER || 'FoodQR',
        recipient: formattedRecipient,
        content: messageBody,
        type: 'transactional',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Brevo SMS HTTP ${res.status}`);
    }
    return data.messageId || data.reference || `brevo-sms-${Date.now()}`;
  }

  throw new Error(`Unsupported SMS provider: ${env.SMS_PROVIDER}`);
}

export async function enqueueAttendeeNotificationsWithReport({
  eventId,
  attendee,
  qrTokenId,
  channels = [NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS],
  preventDuplicates = false,
  isResend = false,
  idempotencyNonce = '',
}) {
  const docs = [];
  const skipped = [];
  const activeStatuses = [
    NOTIFICATION_STATUS.PENDING,
    NOTIFICATION_STATUS.PROCESSING,
  ];
  const deliveredStatuses = [
    NOTIFICATION_STATUS.PENDING,
    NOTIFICATION_STATUS.PROCESSING,
    NOTIFICATION_STATUS.SENT,
    NOTIFICATION_STATUS.DELIVERED,
    NOTIFICATION_STATUS.READ,
  ];

  for (const channel of channels) {
    if (channel === NOTIFICATION_CHANNELS.WHATSAPP) {
      if (!attendee.whatsappOptIn) {
        skipped.push({
          attendeeId: attendee._id,
          name: attendee.name,
          channel,
          reason: 'Attendee has not opted in to WhatsApp notifications',
        });
        continue;
      }

      const formattedNumber = formatWhatsAppNumber(
        attendee.phone,
        env.DEFAULT_PHONE_COUNTRY_CODE || '91'
      );
      if (!formattedNumber) {
        skipped.push({
          attendeeId: attendee._id,
          name: attendee.name,
          channel,
          reason: 'Invalid mobile number for WhatsApp (valid country code / Indian 91 required)',
        });
        continue;
      }

      const statusSet = preventDuplicates || !isResend ? deliveredStatuses : activeStatuses;
      const existing = await Notification.findOne({
        attendeeId: attendee._id,
        qrTokenId,
        channel: NOTIFICATION_CHANNELS.WHATSAPP,
        status: { $in: statusSet },
      })
        .select('_id status')
        .lean();

      if (existing) {
        skipped.push({
          attendeeId: attendee._id,
          name: attendee.name,
          channel,
          reason: `Duplicate prevented: WhatsApp notification already ${existing.status}`,
        });
        continue;
      }

      const keySuffix = isResend
        ? idempotencyNonce || crypto.randomUUID()
        : 'initial';

      docs.push({
        eventId,
        attendeeId: attendee._id,
        qrTokenId,
        channel,
        recipient: formattedNumber,
        recipientNumber: formattedNumber,
        messageType: isResend ? 'qr_resend' : 'qr_invitation',
        templateName: env.WHATSAPP_TEMPLATE_NAME || '',
        templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE || 'en',
        idempotencyKey: `wa:${attendee._id}:${qrTokenId}:${keySuffix}`,
        status: NOTIFICATION_STATUS.PENDING,
        attempts: 0,
        maxAttempts: env.QUEUE_MAX_ATTEMPTS,
        nextRetryAt: new Date(),
      });
      continue;
    }

    const recipient = channel === NOTIFICATION_CHANNELS.EMAIL ? attendee.email : attendee.phone;
    if (!recipient) continue;

    if (preventDuplicates) {
      const existing = await Notification.findOne({
        attendeeId: attendee._id,
        qrTokenId,
        channel,
        status: { $in: deliveredStatuses },
      })
        .select('_id status')
        .lean();
      if (existing) {
        skipped.push({
          attendeeId: attendee._id,
          name: attendee.name,
          channel,
          reason: `Duplicate prevented: ${channel.toUpperCase()} notification already ${existing.status}`,
        });
        continue;
      }
    }

    docs.push({
      eventId,
      attendeeId: attendee._id,
      qrTokenId,
      channel,
      recipient,
      recipientNumber: channel === NOTIFICATION_CHANNELS.SMS ? recipient : '',
      messageType: isResend ? 'qr_resend' : 'qr_invitation',
      idempotencyKey: `${channel}:${attendee._id}:${qrTokenId}:${isResend ? idempotencyNonce || crypto.randomUUID() : 'initial'}`,
      status: NOTIFICATION_STATUS.PENDING,
      attempts: 0,
      maxAttempts: env.QUEUE_MAX_ATTEMPTS,
      nextRetryAt: new Date(),
    });
  }

  if (!docs.length) {
    return { notifications: [], skipped };
  }

  try {
    const notifications = await Notification.insertMany(docs, { ordered: false });
    return { notifications, skipped };
  } catch (err) {
    // Handle idempotency duplicate key race gracefully without failing whole batch
    if (err.code === 11000 && Array.isArray(err.insertedDocs)) {
      return { notifications: err.insertedDocs, skipped };
    }
    throw err;
  }
}

export async function enqueueAttendeeNotifications(options) {
  const { notifications } = await enqueueAttendeeNotificationsWithReport(options);
  return notifications;
}

export async function resendAttendeeNotifications(
  attendeeId,
  channels,
  actor,
  ipAddress = '',
  options = {}
) {
  const attendee = await Attendee.findById(attendeeId);
  if (!attendee) {
    throw new AppError('Attendee not found', 404, 'ATTENDEE_NOT_FOUND');
  }
  if (!attendee.isActive) {
    throw new AppError('Cannot send notifications to a deactivated attendee', 400, 'ATTENDEE_INACTIVE');
  }
  const qrData = await getActiveQRMaterialForAttendee(attendee._id);
  const targetChannels = channels?.length
    ? channels
    : [NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS];

  const isResend = options.isResend !== false;
  const { notifications: created, skipped } = await enqueueAttendeeNotificationsWithReport({
    eventId: attendee.eventId,
    attendee,
    qrTokenId: qrData.qrToken._id,
    channels: targetChannels,
    isResend,
    preventDuplicates: Boolean(options.preventDuplicates),
    idempotencyNonce: options.idempotencyKey || '',
  });

  if (
    created.length === 0 &&
    skipped.length > 0 &&
    targetChannels.length === 1 &&
    targetChannels[0] === NOTIFICATION_CHANNELS.WHATSAPP
  ) {
    throw new AppError(skipped[0].reason, 400, 'WHATSAPP_NOTIFICATION_SKIPPED');
  }

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_RESENT,
    entityType: 'Attendee',
    entityId: attendee._id,
    eventId: attendee.eventId,
    details: { channels: created.map((c) => c.channel), skippedCount: skipped.length },
    ipAddress,
  });

  return created;
}

export async function bulkResendNotifications(
  {
    attendeeIds = [],
    eventId = '',
    sendToAll = false,
    channels,
    preventDuplicates = false,
    isResend = true,
  },
  actor,
  ipAddress = ''
) {
  const targetChannels = channels?.length
    ? channels
    : [NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS];

  const filter = { isActive: true };
  if (sendToAll) {
    if (eventId) filter.eventId = eventId;
  } else {
    if (!attendeeIds.length) {
      throw new AppError('Select at least one attendee', 400, 'NO_ATTENDEES_SELECTED');
    }
    filter._id = { $in: attendeeIds };
  }

  const attendees = await Attendee.find(filter).lean();
  if (!attendees.length) {
    throw new AppError('No active attendees found for selection', 404, 'ATTENDEE_NOT_FOUND');
  }

  let queuedCount = 0;
  const skipped = [];

  for (const attendee of attendees) {
    try {
      const qrData = await getActiveQRMaterialForAttendee(attendee._id);
      const { notifications: created, skipped: attSkipped } =
        await enqueueAttendeeNotificationsWithReport({
          eventId: attendee.eventId,
          attendee,
          qrTokenId: qrData.qrToken._id,
          channels: targetChannels,
          isResend,
          preventDuplicates,
        });
      queuedCount += created.length;
      if (attSkipped.length) {
        skipped.push(...attSkipped);
      }
    } catch (err) {
      skipped.push({
        attendeeId: attendee._id,
        name: attendee.name,
        reason: err.message,
      });
    }
  }

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_RESENT,
    entityType: 'AttendeeBulk',
    eventId: eventId || null,
    details: {
      attendeeCount: attendees.length,
      queuedCount,
      skippedCount: skipped.length,
      channels: targetChannels,
      sendToAll,
      preventDuplicates,
    },
    ipAddress,
  });

  return {
    attendeeCount: attendees.length,
    queuedCount,
    skipped,
    smsProvider: env.SMS_PROVIDER,
    emailProvider: env.BREVO_API_KEY ? 'brevo' : env.SMTP_HOST ? 'smtp' : 'local_json',
    whatsappConfig: getWhatsAppConfigSummary(),
  };
}

export async function retryNotificationById(notificationId, actor, ipAddress = '') {
  const existing = await Notification.findById(notificationId);
  if (!existing) {
    throw new AppError('Notification record not found', 404, 'NOTIFICATION_NOT_FOUND');
  }

  const attendee = await Attendee.findById(existing.attendeeId);
  if (!attendee || !attendee.isActive) {
    throw new AppError('Attendee is inactive or missing', 400, 'ATTENDEE_INACTIVE');
  }

  const qrData = await getActiveQRMaterialForAttendee(attendee._id);
  existing.qrTokenId = qrData.qrToken._id;
  existing.recipient =
    existing.channel === NOTIFICATION_CHANNELS.EMAIL
      ? attendee.email
      : existing.channel === NOTIFICATION_CHANNELS.WHATSAPP
        ? formatWhatsAppNumber(attendee.phone, env.DEFAULT_PHONE_COUNTRY_CODE || '91') || attendee.phone
        : attendee.phone;
  if (existing.channel === NOTIFICATION_CHANNELS.WHATSAPP) {
    existing.recipientNumber = existing.recipient;
    existing.messageType = 'qr_resend';
    existing.deliveredAt = null;
    existing.readAt = null;
  }
  existing.status = NOTIFICATION_STATUS.PENDING;
  existing.attempts = 0;
  existing.nextRetryAt = new Date();
  existing.lastError = '';
  existing.errorMessage = '';
  existing.lockedAt = null;
  await existing.save();

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_RESENT,
    entityType: 'Notification',
    entityId: existing._id,
    eventId: existing.eventId,
    details: { channel: existing.channel, recipient: existing.recipient },
    ipAddress,
  });

  return existing;
}

export async function getWhatsAppDashboardStats({ eventId } = {}) {
  const match = { channel: NOTIFICATION_CHANNELS.WHATSAPP };
  if (eventId && mongoose.Types.ObjectId.isValid(eventId)) {
    match.eventId = new mongoose.Types.ObjectId(eventId);
  }

  const rows = await Notification.aggregate([
    { $match: match },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = {
    total: 0,
    pending: 0,
    processing: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
  };

  for (const row of rows) {
    if (row._id && Object.hasOwn(counts, row._id)) {
      counts[row._id] = row.count;
    }
    counts.total += row.count;
  }

  return counts;
}

export async function listNotifications({ eventId, channel, status, page = 1, limit = 25 }) {
  const filter = {};
  const aggregateMatch = {};
  if (eventId) {
    filter.eventId = eventId;
    if (mongoose.Types.ObjectId.isValid(eventId)) {
      aggregateMatch.eventId = new mongoose.Types.ObjectId(eventId);
    }
  }
  if (channel) filter.channel = String(channel).toLowerCase();
  if (status) filter.status = String(status).toLowerCase();

  const skip = (page - 1) * limit;
  const [items, total, summaryAgg, whatsappStats] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('attendeeId', 'name attendeeCode email phone whatsappOptIn')
      .populate('eventId', 'name date venue')
      .lean(),
    Notification.countDocuments(filter),
    Notification.aggregate([
      ...(Object.keys(aggregateMatch).length ? [{ $match: aggregateMatch }] : []),
      {
        $group: {
          _id: { channel: '$channel', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    getWhatsAppDashboardStats({ eventId }),
  ]);

  return {
    items,
    summary: summaryAgg,
    whatsappStats,
    whatsappConfig: getWhatsAppConfigSummary(),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function processSingleNotification(job) {
  const [event, attendee] = await Promise.all([
    Event.findById(job.eventId).lean(),
    Attendee.findById(job.attendeeId).lean(),
  ]);

  if (!event || !attendee || !attendee.isActive) {
    const err = new Error('Event or active attendee missing');
    err.isPermanent = true;
    throw err;
  }

  const qrData = await getActiveQRMaterialForAttendee(attendee._id);

  if (job.channel === NOTIFICATION_CHANNELS.EMAIL) {
    return dispatchEmailNotification({ event, attendee, qrData });
  }
  if (job.channel === NOTIFICATION_CHANNELS.WHATSAPP) {
    return sendWhatsAppQrInvitation({ event, attendee, qrData });
  }
  return dispatchSmsNotification({ event, attendee, qrData });
}

export async function sendTestWhatsApp({ to, templateName, languageCode, bodyParams }, actor, ipAddress = '') {
  const formattedTo = formatWhatsAppNumber(to, env.DEFAULT_PHONE_COUNTRY_CODE || '91');
  if (!formattedTo) {
    throw new AppError(
      'Invalid mobile number for WhatsApp. Use a 10-digit Indian number or E.164 with country code (e.g. 919876543210).',
      400,
      'INVALID_WHATSAPP_NUMBER'
    );
  }

  const resolvedTemplate = String(templateName || env.WHATSAPP_TEST_TEMPLATE_NAME || 'hello_world').trim();
  const resolvedLang = String(languageCode || env.WHATSAPP_TEST_TEMPLATE_LANGUAGE || 'en_US').trim();

  try {
    const result = await sendTestWhatsAppMessage({
      to: formattedTo,
      templateName: resolvedTemplate,
      languageCode: resolvedLang,
      bodyParams,
    });

    const record = await Notification.create({
      channel: NOTIFICATION_CHANNELS.WHATSAPP,
      recipient: result.recipientNumber,
      recipientNumber: result.recipientNumber,
      messageType: 'test',
      templateName: result.templateName,
      templateLanguage: result.templateLanguage,
      providerMessageId: result.providerMessageId,
      status: NOTIFICATION_STATUS.SENT,
      attempts: 1,
      maxAttempts: 1,
      sentAt: new Date(),
      idempotencyKey: `wa-test:${crypto.randomUUID()}`,
    });

    await recordAudit({
      actor,
      action: AUDIT_ACTIONS.WHATSAPP_TEST_SENT,
      entityType: 'Notification',
      entityId: record._id,
      details: {
        recipientNumber: result.recipientNumber,
        templateName: result.templateName,
        providerMessageId: result.providerMessageId,
      },
      ipAddress,
    });

    return record;
  } catch (err) {
    await Notification.create({
      channel: NOTIFICATION_CHANNELS.WHATSAPP,
      recipient: formattedTo,
      recipientNumber: formattedTo,
      messageType: 'test',
      templateName: resolvedTemplate,
      templateLanguage: resolvedLang,
      status: NOTIFICATION_STATUS.FAILED,
      attempts: 1,
      maxAttempts: 1,
      lastError: err.message,
      errorMessage: err.message,
      idempotencyKey: `wa-test-err:${crypto.randomUUID()}`,
    });

    throw new AppError(err.message, err.statusCode || 502, err.code || 'WHATSAPP_API_ERROR');
  }
}

export async function resendFailedWhatsAppNotifications({ eventId } = {}, actor, ipAddress = '') {
  const filter = {
    channel: NOTIFICATION_CHANNELS.WHATSAPP,
    status: NOTIFICATION_STATUS.FAILED,
    attendeeId: { $ne: null },
  };
  if (eventId) filter.eventId = eventId;

  const failedDocs = await Notification.find(filter).sort({ createdAt: -1 }).limit(200);
  if (!failedDocs.length) {
    return { requeuedCount: 0, skippedCount: 0 };
  }

  let requeuedCount = 0;
  let skippedCount = 0;

  for (const doc of failedDocs) {
    const attendee = await Attendee.findById(doc.attendeeId).lean();
    if (!attendee || !attendee.isActive || !attendee.whatsappOptIn) {
      skippedCount += 1;
      continue;
    }
    try {
      const qrData = await getActiveQRMaterialForAttendee(attendee._id);
      doc.qrTokenId = qrData.qrToken._id;
      const formatted = formatWhatsAppNumber(attendee.phone, env.DEFAULT_PHONE_COUNTRY_CODE || '91');
      doc.recipient = formatted || attendee.phone;
      doc.recipientNumber = formatted || attendee.phone;
      doc.status = NOTIFICATION_STATUS.PENDING;
      doc.attempts = 0;
      doc.nextRetryAt = new Date();
      doc.lastError = '';
      doc.errorMessage = '';
      doc.deliveredAt = null;
      doc.readAt = null;
      doc.lockedAt = null;
      await doc.save();
      requeuedCount += 1;
    } catch {
      skippedCount += 1;
    }
  }

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_RESENT,
    entityType: 'NotificationBulk',
    eventId: eventId || null,
    details: { channel: 'whatsapp', requeuedCount, skippedCount },
    ipAddress,
  });

  return { requeuedCount, skippedCount };
}

export async function deleteNotification(notificationId, actor, ipAddress = '') {
  const doc = await Notification.findById(notificationId);
  if (!doc) {
    throw new AppError('Notification record not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
  await Notification.deleteOne({ _id: doc._id });

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_DELETED,
    entityType: 'Notification',
    entityId: doc._id,
    eventId: doc.eventId,
    details: { channel: doc.channel, recipient: doc.recipient },
    ipAddress,
  });

  return { id: doc._id.toString() };
}

export async function clearNotifications({ eventId, status }, actor, ipAddress = '') {
  const filter = {};
  if (eventId) filter.eventId = eventId;
  if (status) filter.status = status;

  const result = await Notification.deleteMany(filter);

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.NOTIFICATION_DELETED,
    entityType: 'NotificationBulk',
    eventId: eventId || null,
    details: { deletedCount: result.deletedCount, status: status || 'all' },
    ipAddress,
  });

  return { deletedCount: result.deletedCount };
}
