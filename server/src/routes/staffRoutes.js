import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as staffController from '../controllers/staffController.js';

const router = Router();

const createStaffSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  assignedEvents: z.array(z.string()).optional().default([]),
});

const updateStaffSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  password: z.string().min(8).max(128).optional(),
  assignedEvents: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', staffController.listStaff);
router.post('/', validate(createStaffSchema), staffController.createStaff);
router.patch('/:staffId', validate(updateStaffSchema), staffController.updateStaff);
router.delete('/:staffId', staffController.deleteStaff);

export default router;
