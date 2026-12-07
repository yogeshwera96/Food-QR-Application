import jwt from 'jsonwebtoken';
import { AUDIT_ACTIONS, normalizeEmail } from '@food-qr/shared';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAudit } from './auditService.js';

function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    assignedEvents: (user.assignedEvents || []).map((e) =>
      typeof e === 'object' && e._id ? { id: e._id.toString(), name: e.name } : e.toString()
    ),
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export async function login({ email, password, ipAddress = '' }) {
  const normalized = normalizeEmail(email);
  const user = await User.findOne({ email: normalized }).select('+passwordHash');

  if (!user || !user.isActive) {
    await recordAudit({
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: 'User',
      details: { email: normalized, reason: 'User not found or inactive' },
      ipAddress,
    });
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    await recordAudit({
      actor: { id: user._id, role: user.role, email: user.email },
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entityType: 'User',
      entityId: user._id,
      details: { email: normalized, reason: 'Incorrect password' },
      ipAddress,
    });
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const populated = await User.findById(user._id).populate('assignedEvents', 'name date venue isActive');
  const token = signToken(user);

  await recordAudit({
    actor: { id: user._id, role: user.role, email: user.email },
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
    entityType: 'User',
    entityId: user._id,
    ipAddress,
  });

  return {
    token,
    user: sanitizeUser(populated),
  };
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId).populate('assignedEvents', 'name date venue isActive distributionEnabled lunch dinner');
  if (!user || !user.isActive) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  return sanitizeUser(user);
}

export async function changePassword({ userId, currentPassword, newPassword, ipAddress = '' }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const valid = await user.comparePassword(currentPassword);
  if (!valid) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
  }

  user.passwordHash = await User.hashPassword(newPassword);
  await user.save();

  await recordAudit({
    actor: { id: user._id, role: user.role, email: user.email },
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    entityType: 'User',
    entityId: user._id,
    ipAddress,
  });
}
