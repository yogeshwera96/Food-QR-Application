import mongoose from 'mongoose';
import {
  AUDIT_ACTIONS,
  MEAL_TYPES,
  QR_PAYLOAD_PREFIX,
  QR_STATUS,
  ROLES,
  SCAN_RESULTS,
} from '@food-qr/shared';
import { QRCodeToken } from '../models/QRCodeToken.js';
import { Attendee } from '../models/Attendee.js';
import { Event } from '../models/Event.js';
import { FoodRedemption } from '../models/FoodRedemption.js';
import { ScanLog } from '../models/ScanLog.js';
import { sha256 } from '../utils/crypto.js';
import { hasEventAccess } from '../middleware/auth.js';
import { recordAudit } from './auditService.js';

function extractRawToken(qrPayload) {
  const trimmed = String(qrPayload || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(QR_PAYLOAD_PREFIX)) {
    return trimmed.slice(QR_PAYLOAD_PREFIX.length).trim();
  }
  return trimmed;
}

async function logScanAttempt({
  eventId = null,
  attendeeId = null,
  qrTokenId = null,
  staffId,
  mealType,
  result,
  reason = '',
  scannedTokenHash = '',
  ipAddress = '',
  userAgent = '',
}) {
  return ScanLog.create({
    eventId,
    attendeeId,
    qrTokenId,
    staffId,
    mealType,
    result,
    reason,
    scannedTokenHash,
    ipAddress,
    userAgent,
    scannedAt: new Date(),
  });
}

function buildDeniedPayload({ result, reason, message = 'INVALID QR CODE - ACCESS DENIED', attendee = null, event = null, mealType }) {
  return {
    statusCode: result === SCAN_RESULTS.UNAUTHORIZED ? 403 : 400,
    body: {
      success: false,
      result,
      headline: message,
      reason,
      mealType,
      ...(attendee
        ? {
            attendee: {
              id: attendee._id,
              name: attendee.name,
              attendeeCode: attendee.attendeeCode,
              photoUrl: attendee.photoUrl || '',
            },
          }
        : {}),
      ...(event ? { event: { id: event._id, name: event.name } } : {}),
    },
  };
}

async function buildDuplicateResponse({
  existingRedemption,
  attendee,
  event,
  qrDoc,
  mealType,
  staffUser,
  scannedTokenHash,
  ipAddress,
  userAgent,
}) {
  const populated = existingRedemption.verifiedBy?.name
    ? existingRedemption
    : await FoodRedemption.findById(existingRedemption._id).populate('verifiedBy', 'name email').lean();

  await logScanAttempt({
    eventId: event._id,
    attendeeId: attendee._id,
    qrTokenId: qrDoc._id,
    staffId: staffUser.id,
    mealType,
    result: SCAN_RESULTS.DUPLICATE,
    reason: `${mealType} already collected at ${populated.collectedAt.toISOString()}`,
    scannedTokenHash,
    ipAddress,
    userAgent,
  });

  return {
    statusCode: 409,
    body: {
      success: false,
      result: SCAN_RESULTS.DUPLICATE,
      headline: 'FOOD ALREADY COLLECTED',
      reason: `This attendee has already collected ${mealType}.`,
      mealType,
      event: {
        id: event._id,
        name: event.name,
      },
      attendee: {
        id: attendee._id,
        name: attendee.name,
        attendeeCode: attendee.attendeeCode,
        photoUrl: attendee.photoUrl || '',
      },
      previousRedemption: {
        collectedAt: populated.collectedAt,
        verifiedBy: populated.verifiedBy
          ? {
              id: populated.verifiedBy._id,
              name: populated.verifiedBy.name,
              email: populated.verifiedBy.email,
            }
          : null,
      },
    },
  };
}

export async function verifyAndRedeemMeal({
  qrPayload,
  eventId,
  mealType,
  staffUser,
  ipAddress = '',
  userAgent = '',
}) {
  const rawToken = extractRawToken(qrPayload);
  const scannedTokenHash = rawToken ? sha256(rawToken) : '';

  // 0. Staff event permission check
  if (!hasEventAccess(staffUser, eventId)) {
    await logScanAttempt({
      eventId,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.UNAUTHORIZED,
      reason: 'Staff user is not assigned to this event',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.UNAUTHORIZED,
      reason: 'You are not authorized to scan for this event',
      message: 'UNAUTHORIZED ACCESS - DENIED',
      mealType,
    });
  }

  // 1. Does the QR code exist?
  if (!rawToken || !qrPayload.startsWith(QR_PAYLOAD_PREFIX)) {
    await logScanAttempt({
      eventId,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'Unrecognized QR token format',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'Unrecognized or forged QR code format',
      mealType,
    });
  }

  const qrDoc = await QRCodeToken.findOne({ tokenHash: scannedTokenHash }).lean();
  if (!qrDoc) {
    await logScanAttempt({
      eventId,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'QR token does not exist',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'QR code does not exist in system',
      mealType,
    });
  }

  // 2. Is the QR code valid (active & unexpired)?
  if (qrDoc.status === QR_STATUS.REVOKED) {
    await logScanAttempt({
      eventId,
      attendeeId: qrDoc.attendeeId,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.REVOKED_QR,
      reason: 'QR code has been revoked/regenerated',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.REVOKED_QR,
      reason: 'QR code has been revoked and replaced',
      mealType,
    });
  }

  const now = new Date();
  if (qrDoc.status === QR_STATUS.EXPIRED || new Date(qrDoc.expiresAt) < now) {
    await logScanAttempt({
      eventId,
      attendeeId: qrDoc.attendeeId,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.EXPIRED_QR,
      reason: 'QR code has expired',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.EXPIRED_QR,
      reason: 'QR code has expired',
      mealType,
    });
  }

  // 3. Is the attendee registered for this event?
  if (qrDoc.eventId.toString() !== String(eventId)) {
    await logScanAttempt({
      eventId,
      attendeeId: qrDoc.attendeeId,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'QR code belongs to a different event',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'QR code is not valid for the selected event',
      mealType,
    });
  }

  const [attendee, event] = await Promise.all([
    Attendee.findOne({ _id: qrDoc.attendeeId, eventId }).lean(),
    Event.findById(eventId).lean(),
  ]);

  if (!attendee) {
    await logScanAttempt({
      eventId,
      attendeeId: qrDoc.attendeeId,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'Attendee record missing for this event',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.INVALID_QR,
      reason: 'Attendee is not registered for this event',
      mealType,
    });
  }

  // 4. Is the attendee active?
  if (!attendee.isActive) {
    await logScanAttempt({
      eventId,
      attendeeId: attendee._id,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.ATTENDEE_INACTIVE,
      reason: 'Attendee record is deactivated',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.ATTENDEE_INACTIVE,
      reason: 'Attendee pass is deactivated',
      attendee,
      event,
      mealType,
    });
  }

  // 5. Is the event currently active & distribution enabled?
  if (!event || !event.isActive || !event.distributionEnabled) {
    await logScanAttempt({
      eventId,
      attendeeId: attendee._id,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.EVENT_INACTIVE,
      reason: 'Event is inactive or food distribution is disabled',
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.EVENT_INACTIVE,
      reason: 'Food distribution is currently disabled for this event',
      message: 'DISTRIBUTION PAUSED - ACCESS DENIED',
      attendee,
      event,
      mealType,
    });
  }

  // 6. Is the attendee eligible for this meal (and meal enabled on event)?
  const mealConfig = mealType === MEAL_TYPES.LUNCH ? event.lunch : event.dinner;
  const isAttendeeEligible =
    mealType === MEAL_TYPES.LUNCH ? attendee.lunchEligible : attendee.dinnerEligible;

  if (!mealConfig?.enabled || !isAttendeeEligible) {
    await logScanAttempt({
      eventId,
      attendeeId: attendee._id,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.NOT_ELIGIBLE,
      reason: `Attendee or event is not eligible for ${mealType}`,
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.NOT_ELIGIBLE,
      reason: `Attendee is not eligible for ${mealType}`,
      message: 'NOT ELIGIBLE FOR THIS MEAL',
      attendee,
      event,
      mealType,
    });
  }

  // 7. Is the distribution time window valid?
  const windowStart = new Date(mealConfig.startTime);
  const windowEnd = new Date(mealConfig.endTime);
  if (now < windowStart || now > windowEnd) {
    await logScanAttempt({
      eventId,
      attendeeId: attendee._id,
      qrTokenId: qrDoc._id,
      staffId: staffUser.id,
      mealType,
      result: SCAN_RESULTS.OUTSIDE_WINDOW,
      reason: `Current time is outside ${mealType} window (${windowStart.toISOString()} - ${windowEnd.toISOString()})`,
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
    return buildDeniedPayload({
      result: SCAN_RESULTS.OUTSIDE_WINDOW,
      reason: `${mealType.toUpperCase()} distribution window is closed`,
      message: 'OUTSIDE MEAL TIME WINDOW',
      attendee,
      event,
      mealType,
    });
  }

  // 8. Check & Atomically Redeem (Unique compound index { eventId, attendeeId, mealType } guarantees zero double-redemption under race conditions)
  const existing = await FoodRedemption.findOne({
    eventId: event._id,
    attendeeId: attendee._id,
    mealType,
  })
    .populate('verifiedBy', 'name email')
    .lean();

  if (existing) {
    return buildDuplicateResponse({
      existingRedemption: existing,
      attendee,
      event,
      qrDoc,
      mealType,
      staffUser,
      scannedTokenHash,
      ipAddress,
      userAgent,
    });
  }

  try {
    const redemption = await FoodRedemption.create({
      eventId: event._id,
      attendeeId: attendee._id,
      qrTokenId: qrDoc._id,
      mealType,
      verifiedBy: staffUser.id,
      collectedAt: now,
    });

    const updateField = mealType === MEAL_TYPES.LUNCH ? 'lunchCollectedAt' : 'dinnerCollectedAt';
    await Attendee.updateOne(
      { _id: attendee._id },
      { $set: { [updateField]: now } }
    );

    await Promise.all([
      logScanAttempt({
        eventId: event._id,
        attendeeId: attendee._id,
        qrTokenId: qrDoc._id,
        staffId: staffUser.id,
        mealType,
        result: SCAN_RESULTS.SUCCESS,
        reason: `${mealType} redeemed successfully`,
        scannedTokenHash,
        ipAddress,
        userAgent,
      }),
      recordAudit({
        actor: staffUser,
        action: AUDIT_ACTIONS.SCAN_ATTEMPT,
        entityType: 'FoodRedemption',
        entityId: redemption._id,
        eventId: event._id,
        details: { attendeeCode: attendee.attendeeCode, mealType, result: SCAN_RESULTS.SUCCESS },
        ipAddress,
      }),
    ]);

    return {
      statusCode: 200,
      body: {
        success: true,
        result: SCAN_RESULTS.SUCCESS,
        headline: 'SUCCESS',
        reason: `${mealType.toUpperCase()} verified and recorded`,
        mealType,
        collectedAt: redemption.collectedAt,
        event: {
          id: event._id,
          name: event.name,
        },
        attendee: {
          id: attendee._id,
          name: attendee.name,
          attendeeCode: attendee.attendeeCode,
          photoUrl: attendee.photoUrl || '',
        },
        verifiedBy: {
          id: staffUser.id,
          name: staffUser.name,
        },
      },
    };
  } catch (err) {
    // Concurrent race condition caught atomically by MongoDB unique index
    if (err.code === 11000) {
      const winner = await FoodRedemption.findOne({
        eventId: event._id,
        attendeeId: attendee._id,
        mealType,
      })
        .populate('verifiedBy', 'name email')
        .lean();

      if (winner) {
        return buildDuplicateResponse({
          existingRedemption: winner,
          attendee,
          event,
          qrDoc,
          mealType,
          staffUser,
          scannedTokenHash,
          ipAddress,
          userAgent,
        });
      }
    }
    throw err;
  }
}

export async function getStaffScannerStats({ eventId, staffUser }) {
  if (!hasEventAccess(staffUser, eventId)) {
    return null;
  }

  const [event, attendeeAgg, redemptionAgg, recentScans] = await Promise.all([
    Event.findById(eventId).lean(),
    Attendee.aggregate([
      { $match: { eventId: new mongoose.Types.ObjectId(eventId), isActive: true } },
      {
        $group: {
          _id: null,
          totalActive: { $sum: 1 },
          lunchEligible: { $sum: { $cond: ['$lunchEligible', 1, 0] } },
          dinnerEligible: { $sum: { $cond: ['$dinnerEligible', 1, 0] } },
        },
      },
    ]),
    FoodRedemption.aggregate([
      { $match: { eventId: new mongoose.Types.ObjectId(eventId) } },
      {
        $group: {
          _id: '$mealType',
          count: { $sum: 1 },
        },
      },
    ]),
    ScanLog.find({
      eventId,
      ...(staffUser.role === ROLES.STAFF ? { staffId: staffUser.id } : {}),
    })
      .sort({ scannedAt: -1 })
      .limit(20)
      .populate('attendeeId', 'name attendeeCode')
      .populate('staffId', 'name')
      .lean(),
  ]);

  const att = attendeeAgg[0] || { totalActive: 0, lunchEligible: 0, dinnerEligible: 0 };
  const redMap = new Map(redemptionAgg.map((r) => [r._id, r.count]));
  const lunchDistributed = redMap.get(MEAL_TYPES.LUNCH) || 0;
  const dinnerDistributed = redMap.get(MEAL_TYPES.DINNER) || 0;

  return {
    event,
    totals: {
      totalActiveAttendees: att.totalActive,
      lunchEligible: att.lunchEligible,
      dinnerEligible: att.dinnerEligible,
      lunchDistributed,
      dinnerDistributed,
      remainingLunch: Math.max(0, att.lunchEligible - lunchDistributed),
      remainingDinner: Math.max(0, att.dinnerEligible - dinnerDistributed),
    },
    recentScans,
  };
}
