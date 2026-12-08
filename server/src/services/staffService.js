import { AUDIT_ACTIONS, ROLES, normalizeEmail } from '@food-qr/shared';
import { User } from '../models/User.js';
import { Event } from '../models/Event.js';
import { AppError } from '../middleware/errorHandler.js';
import { sanitizeUser } from './authService.js';
import { recordAudit } from './auditService.js';

async function validateAssignedEvents(eventIds = []) {
  if (!eventIds.length) return [];
  const count = await Event.countDocuments({ _id: { $in: eventIds } });
  if (count !== new Set(eventIds.map(String)).size) {
    throw new AppError('One or more assigned events do not exist', 400, 'INVALID_EVENT_LIST');
  }
  return eventIds;
}

export async function listStaff() {
  const staff = await User.find({ role: ROLES.STAFF })
    .populate('assignedEvents', 'name date venue isActive')
    .sort({ createdAt: -1 });
  return staff.map(sanitizeUser);
}

export async function createStaff({ name, email, password, assignedEvents = [] }, actor, ipAddress = '') {
  const normalized = normalizeEmail(email);
  const exists = await User.exists({ email: normalized });
  if (exists) {
    throw new AppError('A user with this email already exists', 409, 'EMAIL_EXISTS');
  }

  await validateAssignedEvents(assignedEvents);
  const passwordHash = await User.hashPassword(password);

  const staff = await User.create({
    name,
    email: normalized,
    passwordHash,
    role: ROLES.STAFF,
    assignedEvents,
    isActive: true,
  });

  const populated = await User.findById(staff._id).populate('assignedEvents', 'name date venue isActive');

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.STAFF_CREATED,
    entityType: 'User',
    entityId: staff._id,
    details: { name, email: normalized, assignedEvents },
    ipAddress,
  });

  return sanitizeUser(populated);
}

export async function updateStaff(staffId, updates, actor, ipAddress = '') {
  const staff = await User.findOne({ _id: staffId, role: ROLES.STAFF });
  if (!staff) {
    throw new AppError('Staff account not found', 404, 'STAFF_NOT_FOUND');
  }

  if (updates.assignedEvents) {
    await validateAssignedEvents(updates.assignedEvents);
    staff.assignedEvents = updates.assignedEvents;
  }
  if (updates.name !== undefined) staff.name = updates.name;
  if (updates.isActive !== undefined) staff.isActive = updates.isActive;
  if (updates.password) {
    staff.passwordHash = await User.hashPassword(updates.password);
  }

  await staff.save();
  const populated = await User.findById(staff._id).populate('assignedEvents', 'name date venue isActive');

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.STAFF_UPDATED,
    entityType: 'User',
    entityId: staff._id,
    details: {
      name: updates.name,
      isActive: updates.isActive,
      assignedEvents: updates.assignedEvents,
      passwordReset: Boolean(updates.password),
    },
    ipAddress,
  });

  return sanitizeUser(populated);
}

export async function deleteStaff(staffId, actor, ipAddress = '') {
  if (String(staffId) === String(actor.id)) {
    throw new AppError('You cannot delete your own account', 400, 'CANNOT_DELETE_SELF');
  }

  const staff = await User.findOne({ _id: staffId, role: ROLES.STAFF });
  if (!staff) {
    throw new AppError('Staff account not found', 404, 'STAFF_NOT_FOUND');
  }

  await User.deleteOne({ _id: staff._id });

  await recordAudit({
    actor,
    action: AUDIT_ACTIONS.STAFF_DELETED,
    entityType: 'User',
    entityId: staff._id,
    details: { name: staff.name, email: staff.email },
    ipAddress,
  });

  return { id: staff._id.toString(), email: staff.email };
}
