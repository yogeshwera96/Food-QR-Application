import {
  AUDIT_ACTIONS,
  NOTIFICATION_CHANNELS,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
} from '@food-qr/shared';
import { Event } from '../models/Event.js';
import { Attendee } from '../models/Attendee.js';
import { QRCodeToken } from '../models/QRCodeToken.js';
import { FoodRedemption } from '../models/FoodRedemption.js';
import { Notification } from '../models/Notification.js';
import { ScanLog } from '../models/ScanLog.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateRandomToken } from '../utils/crypto.js';
import { parseSpreadsheetBuffer } from '../utils/csvExcel.js';
import { issueQRTokenForAttendee } from './qrService.js';
import { enqueueAttendeeNotifications } from './notificationService.js';
import { triggerQueueDrain } from './notificationQueue.js';
import { recordAudit } from './auditService.js';

function generateAttendeeCode() {
  return `ATT-${generateRandomToken(4).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6).padEnd(6, 'X')}`;
}

function parseBoolFlag(val, defaultVal = true) {
  if (val === undefined || val === null || val === '') return defaultVal;
  const s = String(val).trim().toLowerCase();
  if (['false', '0', 'no', 'n'].includes(s)) return false;
  if (['true', '1', 'yes', 'y'].includes(s)) return true;
  return defaultVal;
}

function extractRowFields(rawRow) {
  const lowered = {};
  for (const [k, v] of Object.entries(rawRow)) {
    lowered[String(k).trim().toLowerCase().replace(/[\s_-]+/g, '')] = v;
  }

  const name = String(lowered.name || lowered.fullname || lowered.attendeename || '').trim();
  const email = normalizeEmail(lowered.email || lowered.emailaddress || '');
  const phone = normalizePhone(lowered.phone || lowered.mobile || lowered.mobilenumber || lowered.phonenumber || '');
  const attendeeCode = String(lowered.attendeeid || lowered.attendeecode || lowered.id || '').trim().toUpperCase();
  const photoUrl = String(lowered.photourl || lowered.photo || '').trim();
  const lunchEligible = parseBoolFlag(lowered.luncheligible ?? lowered.lunch, true);
  const dinnerEligible = parseBoolFlag(lowered.dinnereligible ?? lowered.dinner, true);
  const whatsappOptIn = parseBoolFlag(
    lowered.whatsappoptin ?? lowered.whatsapp ?? lowered.whatsappconsent ?? lowered.optin,
    false
  );

  return { name, email, phone, attendeeCode, photoUrl, lunchEligible, dinnerEligible, whatsappOptIn };
}

async function reserveEventCapacity(eventId, count = 1) {
  const updated = await Event.findOneAndUpdate(
    {
      _id: eventId,
      isActive: true,
      $expr: {
        $lte: [{ $add: ['$registeredCount', count] }, '$maxAttendees'],
      },
    },
    { $inc: { registeredCount: count } },
    { new: true }
  );
  if (!updated) {
    const ev = await Event.findById(eventId).lean();
    if (!ev) throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
    if (!ev.isActive) throw new AppError('Event is inactive', 400, 'EVENT_INACTIVE');
    const remaining = Math.max(0, ev.maxAttendees - ev.registeredCount);
    throw new AppError(
      `Event capacity reached. Remaining slots: ${remaining}`,
      400,
      'CAPACITY_EXCEEDED',
      { maxAttendees: ev.maxAttendees, registeredCount: ev.registeredCount, remaining }
    );
  }
  return updated;
}

async function releaseEventCapacity(eventId, count = 1) {
  await Event.updateOne(
    { _id: eventId, registeredCount: { $gte: count } },
    { $inc: { registeredCount: -count } }
  );
}

export async function createAttendee({ eventId, data, actor, ipAddress = '' }) {
  const email = normalizeEmail(data.email);
  const phone = normalizePhone(data.phone);
  const attendeeCode = data.attendeeCode ? data.attendeeCode.trim().toUpperCase() : generateAttendeeCode();

  if (!isValidEmail(email)) {
    throw new AppError('Invalid email address', 400, 'INVALID_EMAIL');
  }
  if (!isValidPhone(phone)) {
    throw new AppError('Invalid mobile number (include country code or 7-15 digits)', 400, 'INVALID_PHONE');
  }

  const event = await reserveEventCapacity(eventId, 1);

  try {
    const whatsappOptIn = Boolean(data.whatsappOptIn);
    const attendee = await Attendee.create({
      eventId: event._id,
      attendeeCode,
      name: data.name.trim(),
      email,
      phone,
      photoUrl: data.photoUrl || '',
      lunchEligible: data.lunchEligible ?? true,
      dinnerEligible: data.dinnerEligible ?? true,
      whatsappOptIn,
      whatsappOptInAt: whatsappOptIn ? new Date() : null,
    });

    const issued = await issueQRTokenForAttendee({
      event,
      attendee,
      actor,
      isRegeneration: false,
      ipAddress,
    });

    const registrationChannels = [NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS];
    if (attendee.whatsappOptIn) {
      registrationChannels.push(NOTIFICATION_CHANNELS.WHATSAPP);
    }

    await enqueueAttendeeNotifications({
      eventId: event._id,
      attendee,
      qrTokenId: issued.qrToken._id,
      channels: registrationChannels,
      preventDuplicates: true,
    });
    triggerQueueDrain();

    await recordAudit({
      actor,
      action: AUDIT_ACTIONS.ATTENDEE_CREATED,
      entityType: 'Attendee',
      entityId: attendee._id,
      eventId: event._id,
      details: { attendeeCode: attendee.attendeeCode, email: attendee.email },
      ipAddress,
    });

    return {
      attendee,
      passUrl: issued.passUrl,
    };
  } catch (err) {
    await releaseEventCapacity(eventId, 1);
    if (err.code === 11000) {
      throw new AppError(
        'Duplicate attendee: email, mobile number, or attendee ID already registered for this event',
        409,
        'DUPLICATE_ATTENDEE'
      );
    }
    throw err;
  }
}

export async function validateBulkUpload({ eventId, buffer, filename }) {
  const event = await Event.findById(eventId).lean();
  if (!event) throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');

  const rawRows = await parseSpreadsheetBuffer(buffer, filename);
  if (!rawRows.length) {
    throw new AppError('Uploaded file contains no rows', 400, 'EMPTY_FILE');
  }

  const existingAttendees = await Attendee.find({ eventId }).select('email phone attendeeCode').lean();
  const existingEmails = new Set(existingAttendees.map((a) => a.email));
  const existingPhones = new Set(existingAttendees.map((a) => a.phone));
  const existingCodes = new Set(existingAttendees.map((a) => a.attendeeCode));

  const seenEmails = new Set();
  const seenPhones = new Set();
  const seenCodes = new Set();

  const validRows = [];
  const duplicateRows = [];
  const invalidRows = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const parsed = extractRowFields(raw);
    const errors = [];

    if (!parsed.name || parsed.name.length < 2) errors.push('Name is required');
    if (!isValidEmail(parsed.email)) errors.push('Invalid email');
    if (!isValidPhone(parsed.phone)) errors.push('Invalid mobile number');

    if (errors.length > 0) {
      invalidRows.push({ rowNumber, ...parsed, reasons: errors });
      return;
    }

    const dupReasons = [];
    if (existingEmails.has(parsed.email) || seenEmails.has(parsed.email)) {
      dupReasons.push('Duplicate email in event or file');
    }
    if (existingPhones.has(parsed.phone) || seenPhones.has(parsed.phone)) {
      dupReasons.push('Duplicate mobile number in event or file');
    }
    if (parsed.attendeeCode && (existingCodes.has(parsed.attendeeCode) || seenCodes.has(parsed.attendeeCode))) {
      dupReasons.push('Duplicate attendee ID in event or file');
    }

    if (dupReasons.length > 0) {
      duplicateRows.push({ rowNumber, ...parsed, reasons: dupReasons });
      return;
    }

    const finalCode = parsed.attendeeCode || generateAttendeeCode();
    seenEmails.add(parsed.email);
    seenPhones.add(parsed.phone);
    seenCodes.add(finalCode);

    validRows.push({
      rowNumber,
      ...parsed,
      attendeeCode: finalCode,
    });
  });

  const remainingCapacity = Math.max(0, event.maxAttendees - event.registeredCount);

  return {
    totalRows: rawRows.length,
    validCount: validRows.length,
    duplicateCount: duplicateRows.length,
    invalidCount: invalidRows.length,
    remainingCapacity,
    exceedsCapacity: validRows.length > remainingCapacity,
    validRows,
    duplicateRows,
    invalidRows,
  };
}

export async function bulkImportAttendees({ eventId, buffer, filename, actor, ipAddress = '' }) {
  const preview = await validateBulkUpload({ eventId, buffer, filename });

  if (!preview.validRows.length) {
    return {
      ...preview,
      importedCount: 0,
    };
  }

  if (preview.exceedsCapacity) {
    throw new AppError(
      `Import has ${preview.validCount} valid attendees, but only ${preview.remainingCapacity} capacity slots remain.`,
      400,
      'CAPACITY_EXCEEDED',
      {
        validCount: preview.validCount,
        remainingCapacity: preview.remainingCapacity,
        duplicateRows: preview.duplicateRows,
        invalidRows: preview.invalidRows,
      }
    );
  }

  const event = await reserveEventCapacity(eventId, preview.validRows.length);
  const imported = [];
  const failedAtInsert = [];

  try {
    for (const row of preview.validRows) {
      try {
        const attendee = await Attendee.create({
          eventId: event._id,
          attendeeCode: row.attendeeCode,
          name: row.name,
          email: row.email,
          phone: row.phone,
          photoUrl: row.photoUrl || '',
          lunchEligible: row.lunchEligible,
          dinnerEligible: row.dinnerEligible,
          whatsappOptIn: Boolean(row.whatsappOptIn),
          whatsappOptInAt: row.whatsappOptIn ? new Date() : null,
        });

        const issued = await issueQRTokenForAttendee({
          event,
          attendee,
          actor,
          isRegeneration: false,
          ipAddress,
        });

        const rowChannels = [NOTIFICATION_CHANNELS.EMAIL, NOTIFICATION_CHANNELS.SMS];
        if (attendee.whatsappOptIn) {
          rowChannels.push(NOTIFICATION_CHANNELS.WHATSAPP);
        }

        await enqueueAttendeeNotifications({
          eventId: event._id,
          attendee,
          qrTokenId: issued.qrToken._id,
          channels: rowChannels,
          preventDuplicates: true,
        });

        imported.push(attendee);
      } catch (err) {
        failedAtInsert.push({ ...row, reasons: [err.message] });
      }
    }

    const unusedSlots = preview.validRows.length - imported.length;
    if (unusedSlots > 0) {
      await releaseEventCapacity(eventId, unusedSlots);
    }

    if (imported.length > 0) {
      triggerQueueDrain();
      await recordAudit({
        actor,
        action: AUDIT_ACTIONS.ATTENDEE_BULK_IMPORTED,
        entityType: 'Event',
        entityId: event._id,
        eventId: event._id,
        details: {
          importedCount: imported.length,
          duplicateCount: preview.duplicateCount,
          invalidCount: preview.invalidCount,
        },
        ipAddress,
      });
    }

    return {
      totalRows: preview.totalRows,
      importedCount: imported.length,
      duplicateCount: preview.duplicateCount,
      invalidCount: preview.invalidCount + failedAtInsert.length,
      duplicateRows: preview.duplicateRows,
      invalidRows: [...preview.invalidRows, ...failedAtInsert],
    };
  } catch (err) {
    const unusedSlots = preview.validRows.length - imported.length;
    if (unusedSlots > 0) {
      await releaseEventCapacity(eventId, unusedSlots);
    }
    throw err;
  }
}

export async function listAttendees({
  eventId,
  search = '',
  mealStatus = 'all',
  isActive,
  page = 1,
  limit = 25,
}) {
  const filter = {};
  if (eventId) filter.eventId = eventId;
  if (isActive !== undefined && isActive !== 'all') {
    filter.isActive = isActive === true || isActive === 'true';
  }
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { name: regex },
      { email: regex },
      { phone: regex },
      { attendeeCode: regex },
    ];
  }

  if (mealStatus === 'lunch_collected') filter.lunchCollectedAt = { $ne: null };
  if (mealStatus === 'dinner_collected') filter.dinnerCollectedAt = { $ne: null };
  if (mealStatus === 'both_collected') {
    filter.lunchCollectedAt = { $ne: null };
    filter.dinnerCollectedAt = { $ne: null };
  }
  if (mealStatus === 'none_collected') {
    filter.lunchCollectedAt = null;
    filter.dinnerCollectedAt = null;
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Attendee.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('eventId', 'name date venue')
      .lean(),
    Attendee.countDocuments(filter),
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

export async function updateAttendee(attendeeId, updates, actor, ipAddress = '') {
  const attendee = await Attendee.findById(attendeeId);
  if (!attendee) {
    throw new AppError('Attendee not found', 404, 'ATTENDEE_NOT_FOUND');
  }

  if (updates.email !== undefined) {
    const normalized = normalizeEmail(updates.email);
    if (!isValidEmail(normalized)) throw new AppError('Invalid email address', 400, 'INVALID_EMAIL');
    attendee.email = normalized;
  }
  if (updates.phone !== undefined) {
    const normalized = normalizePhone(updates.phone);
    if (!isValidPhone(normalized)) throw new AppError('Invalid mobile number', 400, 'INVALID_PHONE');
    attendee.phone = normalized;
  }
  if (updates.name !== undefined) attendee.name = updates.name.trim();
  if (updates.photoUrl !== undefined) attendee.photoUrl = updates.photoUrl;
  if (updates.lunchEligible !== undefined) attendee.lunchEligible = updates.lunchEligible;
  if (updates.dinnerEligible !== undefined) attendee.dinnerEligible = updates.dinnerEligible;
  if (updates.whatsappOptIn !== undefined) {
    attendee.whatsappOptIn = Boolean(updates.whatsappOptIn);
    attendee.whatsappOptInAt = attendee.whatsappOptIn ? attendee.whatsappOptInAt || new Date() : null;
  }
  if (updates.isActive !== undefined) attendee.isActive = updates.isActive;

  try {
    await attendee.save();
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('Email or mobile number already exists for another attendee in this event', 409, 'DUPLICATE_ATTENDEE');
    }
    throw err;
  }

  await recordAudit({
    actor,
    action:
      updates.isActive === false
        ? AUDIT_ACTIONS.ATTENDEE_DEACTIVATED
        : AUDIT_ACTIONS.ATTENDEE_UPDATED,
    entityType: 'Attendee',
    entityId: attendee._id,
    eventId: attendee.eventId,
    details: updates,
    ipAddress,
  });

  return attendee;
}

export async function deleteAttendee(attendeeId, actor, ipAddress = '') {
  const attendee = await Attendee.findById(attendeeId);
  if (!attendee) {
    throw new AppError('Attendee not found', 404, 'ATTENDEE_NOT_FOUND');
  }

  await Promise.all([
    QRCodeToken.deleteMany({ attendeeId: attendee._id }),
    FoodRedemption.deleteMany({ attendeeId: attendee._id }),
    Notification.deleteMany({ attendeeId: attendee._id }),
    ScanLog.deleteMany({ attendeeId: attendee._id }),
    Attendee.deleteOne({ _id: attendee._id }),
    releaseEventCapacity(attendee.eventId, 1),
  ]);

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.ATTENDEE_DELETED,
    entityType: 'Attendee',
    entityId: attendee._id,
    eventId: attendee.eventId,
    details: { name: attendee.name, attendeeCode: attendee.attendeeCode, email: attendee.email },
    ipAddress,
  });

  return { id: attendee._id.toString(), name: attendee.name };
}

export async function bulkDeleteAttendees(attendeeIds = [], actor, ipAddress = '') {
  if (!attendeeIds.length) {
    throw new AppError('Select at least one attendee to delete', 400, 'NO_ATTENDEES_SELECTED');
  }

  const attendees = await Attendee.find({ _id: { $in: attendeeIds } }).lean();
  if (!attendees.length) {
    throw new AppError('No matching attendees found', 404, 'ATTENDEE_NOT_FOUND');
  }

  const ids = attendees.map((a) => a._id);
  const countByEvent = new Map();
  for (const att of attendees) {
    const evId = att.eventId.toString();
    countByEvent.set(evId, (countByEvent.get(evId) || 0) + 1);
  }

  await Promise.all([
    QRCodeToken.deleteMany({ attendeeId: { $in: ids } }),
    FoodRedemption.deleteMany({ attendeeId: { $in: ids } }),
    Notification.deleteMany({ attendeeId: { $in: ids } }),
    ScanLog.deleteMany({ attendeeId: { $in: ids } }),
    Attendee.deleteMany({ _id: { $in: ids } }),
    ...Array.from(countByEvent.entries()).map(([evId, count]) => releaseEventCapacity(evId, count)),
  ]);

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.ATTENDEE_DELETED,
    entityType: 'AttendeeBulk',
    details: { deletedCount: attendees.length, attendeeIds: ids.map(String) },
    ipAddress,
  });

  return { deletedCount: attendees.length };
}
