import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as attendeeController from '../controllers/attendeeController.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const createAttendeeSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(24),
  attendeeCode: z.string().max(40).optional(),
  photoUrl: z.string().max(500).optional().default(''),
  lunchEligible: z.boolean().optional().default(true),
  dinnerEligible: z.boolean().optional().default(true),
  whatsappOptIn: z.boolean().optional().default(false),
});

const updateAttendeeSchema = createAttendeeSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const bulkDeleteSchema = z.object({
  attendeeIds: z.array(z.string().min(12)).min(1).max(500),
});

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', attendeeController.listAttendees);
router.post('/bulk-delete', validate(bulkDeleteSchema), attendeeController.bulkDeleteAttendees);
router.post('/event/:eventId', validate(createAttendeeSchema), attendeeController.createAttendee);
router.post(
  '/event/:eventId/validate-upload',
  upload.single('file'),
  attendeeController.validateBulkUpload
);
router.post(
  '/event/:eventId/bulk-import',
  upload.single('file'),
  attendeeController.bulkImportAttendees
);
router.patch('/:attendeeId', validate(updateAttendeeSchema), attendeeController.updateAttendee);
router.delete('/:attendeeId', attendeeController.deleteAttendee);

export default router;
