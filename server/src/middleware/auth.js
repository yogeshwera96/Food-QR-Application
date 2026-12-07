import jwt from 'jsonwebtoken';
import { ROLES } from '@food-qr/shared';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError, asyncHandler } from './errorHandler.js';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication token missing', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Authentication token missing', 401, 'UNAUTHORIZED');
  }

  const payload = jwt.verify(token, env.JWT_SECRET);
  const user = await User.findById(payload.sub).lean();
  if (!user || !user.isActive) {
    throw new AppError('User account is inactive or no longer exists', 401, 'UNAUTHORIZED');
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    assignedEvents: (user.assignedEvents || []).map((id) => id.toString()),
  };
  next();
});

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Insufficient permissions for this resource', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

export function hasEventAccess(user, eventId) {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  return user.assignedEvents.includes(String(eventId));
}
