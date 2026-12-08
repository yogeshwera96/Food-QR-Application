import QRCode from 'qrcode';
import { AUDIT_ACTIONS, QR_PAYLOAD_PREFIX, QR_STATUS } from '@food-qr/shared';
import { env } from '../config/env.js';
import { QRCodeToken } from '../models/QRCodeToken.js';
import { Attendee } from '../models/Attendee.js';
import { Event } from '../models/Event.js';
import { AppError } from '../middleware/errorHandler.js';
import { decryptToken, encryptToken, generateRandomToken, sha256 } from '../utils/crypto.js';
import { recordAudit } from './auditService.js';

function computeExpiration(event) {
  const candidates = [
    event.date ? new Date(event.date).getTime() : 0,
    event.lunch?.endTime ? new Date(event.lunch.endTime).getTime() : 0,
    event.dinner?.endTime ? new Date(event.dinner.endTime).getTime() : 0,
  ];
  const latest = Math.max(...candidates, Date.now());
  // Valid through end of event + 24 hours buffer
  return new Date(latest + 24 * 60 * 60 * 1000);
}

export function buildQRPayload(rawToken) {
  return `${QR_PAYLOAD_PREFIX}${rawToken}`;
}

export function buildPublicPassUrl(rawPassToken) {
  const base = env.PUBLIC_PASS_BASE_URL.replace(/\/+$/, '');
  return `${base}/${encodeURIComponent(rawPassToken)}`;
}

export async function renderQRDataUrl(rawToken) {
  return QRCode.toDataURL(buildQRPayload(rawToken), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 360,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function renderQRPngBuffer(rawToken) {
  return QRCode.toBuffer(buildQRPayload(rawToken), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 360,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function issueQRTokenForAttendee({
  event,
  attendee,
  actor = null,
  isRegeneration = false,
  ipAddress = '',
}) {
  let nextVersion = 1;

  if (isRegeneration) {
    const latest = await QRCodeToken.findOne({
      eventId: event._id,
      attendeeId: attendee._id,
    })
      .sort({ version: -1 })
      .lean();
    nextVersion = (latest?.version || 0) + 1;

    await QRCodeToken.updateMany(
      {
        eventId: event._id,
        attendeeId: attendee._id,
        status: QR_STATUS.ACTIVE,
      },
      {
        $set: {
          status: QR_STATUS.REVOKED,
          revokedAt: new Date(),
          revokedBy: actor?.id || null,
        },
      }
    );
  }

  const rawToken = generateRandomToken(32);
  const rawPassToken = generateRandomToken(32);

  const qrDoc = await QRCodeToken.create({
    eventId: event._id,
    attendeeId: attendee._id,
    tokenHash: sha256(rawToken),
    passTokenHash: sha256(rawPassToken),
    encryptedToken: encryptToken(rawToken),
    encryptedPassToken: encryptToken(rawPassToken),
    version: nextVersion,
    status: QR_STATUS.ACTIVE,
    expiresAt: computeExpiration(event),
    createdBy: actor?.id || null,
  });

  await recordAudit({
    actor,
    action: isRegeneration ? AUDIT_ACTIONS.QR_REVOKED_REGENERATED : AUDIT_ACTIONS.QR_GENERATED,
    entityType: 'QRCodeToken',
    entityId: qrDoc._id,
    eventId: event._id,
    details: {
      attendeeId: attendee._id,
      attendeeCode: attendee.attendeeCode,
      version: nextVersion,
    },
    ipAddress,
  });

  return {
    qrToken: qrDoc,
    rawToken,
    rawPassToken,
    passUrl: buildPublicPassUrl(rawPassToken),
  };
}

export async function getActiveQRMaterialForAttendee(attendeeId) {
  const qrDoc = await QRCodeToken.findOne({
    attendeeId,
    status: QR_STATUS.ACTIVE,
  })
    .select('+encryptedToken +encryptedPassToken')
    .sort({ version: -1 });

  if (!qrDoc) {
    throw new AppError('No active QR code found for attendee', 404, 'QR_NOT_FOUND');
  }

  const rawToken = decryptToken(qrDoc.encryptedToken);
  const rawPassToken = decryptToken(qrDoc.encryptedPassToken);

  return {
    qrToken: qrDoc,
    rawToken,
    rawPassToken,
    passUrl: buildPublicPassUrl(rawPassToken),
  };
}

export async function revokeAndRegenerateQR(attendeeId, actor, ipAddress = '') {
  const attendee = await Attendee.findById(attendeeId);
  if (!attendee) {
    throw new AppError('Attendee not found', 404, 'ATTENDEE_NOT_FOUND');
  }
  const event = await Event.findById(attendee.eventId);
  if (!event) {
    throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  }

  const issued = await issueQRTokenForAttendee({
    event,
    attendee,
    actor,
    isRegeneration: true,
    ipAddress,
  });

  const qrDataUrl = await renderQRDataUrl(issued.rawToken);

  return {
    attendee,
    event,
    qrToken: {
      id: issued.qrToken._id,
      version: issued.qrToken.version,
      status: issued.qrToken.status,
      expiresAt: issued.qrToken.expiresAt,
      createdAt: issued.qrToken.createdAt,
    },
    passUrl: issued.passUrl,
    qrDataUrl,
  };
}

export async function listQRTokens({ eventId, status, page = 1, limit = 25 }) {
  const filter = {};
  if (eventId) filter.eventId = eventId;
  if (status) filter.status = status;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    QRCodeToken.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('attendeeId', 'attendeeCode name email phone isActive lunchEligible dinnerEligible lunchCollectedAt dinnerCollectedAt')
      .populate('eventId', 'name date venue')
      .lean(),
    QRCodeToken.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getAdminQRPreview(attendeeId) {
  const attendee = await Attendee.findById(attendeeId).populate('eventId', 'name date venue').lean();
  if (!attendee) {
    throw new AppError('Attendee not found', 404, 'ATTENDEE_NOT_FOUND');
  }
  const material = await getActiveQRMaterialForAttendee(attendeeId);
  const qrDataUrl = await renderQRDataUrl(material.rawToken);
  return {
    attendee: {
      id: attendee._id,
      attendeeCode: attendee.attendeeCode,
      name: attendee.name,
      email: attendee.email,
      isActive: attendee.isActive,
    },
    event: attendee.eventId,
    version: material.qrToken.version,
    status: material.qrToken.status,
    expiresAt: material.qrToken.expiresAt,
    passUrl: material.passUrl,
    qrDataUrl,
  };
}

export async function getPublicPassByToken(rawPassToken) {
  if (!rawPassToken || rawPassToken.length < 20) {
    throw new AppError('Invalid QR pass link', 404, 'INVALID_PASS');
  }

  const passHash = sha256(rawPassToken.trim());
  const qrDoc = await QRCodeToken.findOne({ passTokenHash: passHash })
    .select('+encryptedToken')
    .populate('eventId', 'name date venue description isActive distributionEnabled lunch dinner')
    .populate('attendeeId', 'attendeeCode name photoUrl isActive lunchEligible dinnerEligible lunchCollectedAt dinnerCollectedAt');

  if (!qrDoc) {
    throw new AppError('QR pass not found', 404, 'INVALID_PASS');
  }

  if (qrDoc.status === QR_STATUS.REVOKED) {
    throw new AppError('This QR pass has been revoked. Please contact the event desk for your latest pass.', 410, 'PASS_REVOKED');
  }

  if (qrDoc.status === QR_STATUS.EXPIRED || new Date(qrDoc.expiresAt) < new Date()) {
    throw new AppError('This QR pass has expired', 410, 'PASS_EXPIRED');
  }

  if (!qrDoc.eventId || !qrDoc.eventId.isActive) {
    throw new AppError('Event is no longer active', 403, 'EVENT_INACTIVE');
  }

  if (!qrDoc.attendeeId || !qrDoc.attendeeId.isActive) {
    throw new AppError('Attendee pass has been deactivated', 403, 'ATTENDEE_INACTIVE');
  }

  const rawToken = decryptToken(qrDoc.encryptedToken);
  const qrDataUrl = await renderQRDataUrl(rawToken);

  return {
    event: {
      name: qrDoc.eventId.name,
      date: qrDoc.eventId.date,
      venue: qrDoc.eventId.venue,
      description: qrDoc.eventId.description,
      lunch: qrDoc.eventId.lunch,
      dinner: qrDoc.eventId.dinner,
    },
    attendee: {
      name: qrDoc.attendeeId.name,
      attendeeCode: qrDoc.attendeeId.attendeeCode,
      photoUrl: qrDoc.attendeeId.photoUrl,
      lunchEligible: qrDoc.attendeeId.lunchEligible,
      dinnerEligible: qrDoc.attendeeId.dinnerEligible,
      lunchCollectedAt: qrDoc.attendeeId.lunchCollectedAt,
      dinnerCollectedAt: qrDoc.attendeeId.dinnerCollectedAt,
    },
    qr: {
      version: qrDoc.version,
      expiresAt: qrDoc.expiresAt,
      qrDataUrl,
    },
  };
}

export async function deleteQRToken(tokenId, actor, ipAddress = '') {
  const token = await QRCodeToken.findById(tokenId);
  if (!token) {
    throw new AppError('QR token not found', 404, 'QR_NOT_FOUND');
  }

  await QRCodeToken.deleteOne({ _id: token._id });

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.QR_DELETED,
    entityType: 'QRCodeToken',
    entityId: token._id,
    eventId: token.eventId,
    details: { attendeeId: token.attendeeId, version: token.version, previousStatus: token.status },
    ipAddress,
  });

  return { id: token._id.toString() };
}
