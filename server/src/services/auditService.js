import { AuditLog } from '../models/AuditLog.js';
import { logger } from '../config/logger.js';

export async function recordAudit({
  actor = null,
  action,
  entityType = '',
  entityId = '',
  eventId = null,
  details = {},
  ipAddress = '',
}) {
  try {
    await AuditLog.create({
      actorId: actor?.id || actor?._id || null,
      actorRole: actor?.role || 'system',
      actorEmail: actor?.email || '',
      action,
      entityType,
      entityId: entityId ? String(entityId) : '',
      eventId: eventId || null,
      details,
      ipAddress,
    });
  } catch (err) {
    logger.warn({ err, action }, 'Failed to write audit log');
  }
}

export async function queryAuditLogs({ eventId, action, page = 1, limit = 25 }) {
  const filter = {};
  if (eventId) filter.eventId = eventId;
  if (action) filter.action = action;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actorId', 'name email role')
      .populate('eventId', 'name')
      .lean(),
    AuditLog.countDocuments(filter),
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
