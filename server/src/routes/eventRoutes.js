import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as eventController from '../controllers/eventController.js';

const router = Router();

const mealWindowSchema = z.object({
  enabled: z.boolean().default(true),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
});

const createEventSchema = z.object({
  name: z.string().min(2).max(160),
  date: z.coerce.date(),
  venue: z.string().min(2).max(200),
  description: z.string().max(1500).optional().default(''),
  maxAttendees: z.coerce.number().int().min(1).max(500000),
  lunch: mealWindowSchema,
  dinner: mealWindowSchema,
  distributionEnabled: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const updateEventSchema = createEventSchema.partial();

const toggleDistributionSchema = z.object({
  distributionEnabled: z.boolean(),
});

router.use(authenticate);
router.get('/', eventController.listEvents);
router.get('/:eventId', eventController.getEvent);
router.post('/', requireRole(ROLES.ADMIN), validate(createEventSchema), eventController.createEvent);
router.patch('/:eventId', requireRole(ROLES.ADMIN), validate(updateEventSchema), eventController.updateEvent);
router.patch(
  '/:eventId/distribution',
  requireRole(ROLES.ADMIN),
  validate(toggleDistributionSchema),
  eventController.toggleDistribution
);
router.delete('/:eventId', requireRole(ROLES.ADMIN), eventController.deleteEvent);

export default router;
