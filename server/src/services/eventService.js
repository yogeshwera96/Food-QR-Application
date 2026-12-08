import { AUDIT_ACTIONS, ROLES } from '@food-qr/shared';
import { Event } from '../models/Event.js';
import { Attendee } from '../models/Attendee.js';
import { FoodRedemption } from '../models/FoodRedemption.js';
import { QRCodeToken } from '../models/QRCodeToken.js';
import { Notification } from '../models/Notification.js';
import { ScanLog } from '../models/ScanLog.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAudit } from './auditService.js';

function validateMealWindows(lunch, dinner) {
  if (new Date(lunch.startTime) >= new Date(lunch.endTime)) {
    throw new AppError('Lunch start time must be before lunch end time', 400, 'INVALID_WINDOW');
  }
  if (new Date(dinner.startTime) >= new Date(dinner.endTime)) {
    throw new AppError('Dinner start time must be before dinner end time', 400, 'INVALID_WINDOW');
  }
}

export async function createEvent(data, actor, ipAddress = '') {
  validateMealWindows(data.lunch, data.dinner);

  const event = await Event.create({
    ...data,
    createdBy: actor.id,
  });

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.EVENT_CREATED,
    entityType: 'Event',
    entityId: event._id,
    eventId: event._id,
    details: { name: event.name, maxAttendees: event.maxAttendees },
    ipAddress,
  });

  return event;
}

export async function listEvents(user) {
  const filter = {};
  if (user.role === ROLES.STAFF) {
    filter._id = { $in: user.assignedEvents };
    filter.isActive = true;
  }

  const events = await Event.find(filter).sort({ date: -1, createdAt: -1 }).lean();
  const eventIds = events.map((e) => e._id);

  const [attendeeCounts, redemptionCounts] = await Promise.all([
    Attendee.aggregate([
      { $match: { eventId: { $in: eventIds }, isActive: true } },
      {
        $group: {
          _id: '$eventId',
          activeAttendees: { $sum: 1 },
          lunchEligible: { $sum: { $cond: ['$lunchEligible', 1, 0] } },
          dinnerEligible: { $sum: { $cond: ['$dinnerEligible', 1, 0] } },
        },
      },
    ]),
    FoodRedemption.aggregate([
      { $match: { eventId: { $in: eventIds } } },
      {
        $group: {
          _id: { eventId: '$eventId', mealType: '$mealType' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const attendeeMap = new Map(attendeeCounts.map((row) => [row._id.toString(), row]));
  const redemptionMap = new Map();
  for (const r of redemptionCounts) {
    const key = r._id.eventId.toString();
    if (!redemptionMap.has(key)) redemptionMap.set(key, { lunch: 0, dinner: 0 });
    redemptionMap.get(key)[r._id.mealType] = r.count;
  }

  return events.map((ev) => {
    const id = ev._id.toString();
    const att = attendeeMap.get(id) || { activeAttendees: 0, lunchEligible: 0, dinnerEligible: 0 };
    const red = redemptionMap.get(id) || { lunch: 0, dinner: 0 };
    return {
      ...ev,
      stats: {
        activeAttendees: att.activeAttendees,
        lunchEligible: att.lunchEligible,
        dinnerEligible: att.dinnerEligible,
        lunchDistributed: red.lunch,
        dinnerDistributed: red.dinner,
        remainingLunch: Math.max(0, att.lunchEligible - red.lunch),
        remainingDinner: Math.max(0, att.dinnerEligible - red.dinner),
      },
    };
  });
}

export async function getEventById(eventId) {
  const event = await Event.findById(eventId).lean();
  if (!event) {
    throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  }
  return event;
}

export async function updateEvent(eventId, updates, actor, ipAddress = '') {
  const existing = await Event.findById(eventId);
  if (!existing) {
    throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  }

  if (updates.maxAttendees !== undefined && updates.maxAttendees < existing.registeredCount) {
    throw new AppError(
      `Maximum capacity (${updates.maxAttendees}) cannot be lower than current registered attendees (${existing.registeredCount})`,
      400,
      'CAPACITY_BELOW_REGISTERED'
    );
  }

  const nextLunch = updates.lunch ? { ...existing.lunch.toObject(), ...updates.lunch } : existing.lunch;
  const nextDinner = updates.dinner ? { ...existing.dinner.toObject(), ...updates.dinner } : existing.dinner;
  validateMealWindows(nextLunch, nextDinner);

  Object.assign(existing, {
    ...updates,
    lunch: nextLunch,
    dinner: nextDinner,
  });
  await existing.save();

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.EVENT_UPDATED,
    entityType: 'Event',
    entityId: existing._id,
    eventId: existing._id,
    details: updates,
    ipAddress,
  });

  return existing;
}

export async function toggleDistribution(eventId, distributionEnabled, actor, ipAddress = '') {
  const event = await Event.findByIdAndUpdate(
    eventId,
    { $set: { distributionEnabled } },
    { new: true }
  );
  if (!event) {
    throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  }

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.EVENT_DISTRIBUTION_TOGGLED,
    entityType: 'Event',
    entityId: event._id,
    eventId: event._id,
    details: { distributionEnabled },
    ipAddress,
  });

  return event;
}

export async function deleteEvent(eventId, actor, ipAddress = '') {
  const event = await Event.findById(eventId);
  if (!event) {
    throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  }

  await Promise.all([
    QRCodeToken.deleteMany({ eventId: event._id }),
    FoodRedemption.deleteMany({ eventId: event._id }),
    Notification.deleteMany({ eventId: event._id }),
    ScanLog.deleteMany({ eventId: event._id }),
    Attendee.deleteMany({ eventId: event._id }),
    User.updateMany({ assignedEvents: event._id }, { $pull: { assignedEvents: event._id } }),
  ]);

  await Event.deleteOne({ _id: event._id });

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.EVENT_DELETED,
    entityType: 'Event',
    entityId: event._id,
    details: { name: event.name, venue: event.venue },
    ipAddress,
  });

  return { id: event._id.toString(), name: event.name };
}
