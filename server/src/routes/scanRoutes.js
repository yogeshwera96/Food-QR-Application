import { Router } from 'express';
import { z } from 'zod';
import { MEAL_TYPES, ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { scanRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import * as scanController from '../controllers/scanController.js';

const router = Router();

const verifyScanSchema = z.object({
  qrPayload: z.string().min(5).max(512),
  eventId: z.string().min(12),
  mealType: z.enum([MEAL_TYPES.LUNCH, MEAL_TYPES.DINNER]),
});

router.use(authenticate);
router.post(
  '/verify',
  requireRole(ROLES.ADMIN, ROLES.STAFF),
  scanRateLimiter,
  validate(verifyScanSchema),
  scanController.verifyScan
);
router.get('/stats/:eventId', requireRole(ROLES.ADMIN, ROLES.STAFF), scanController.getScannerStats);
router.get('/logs', requireRole(ROLES.ADMIN), scanController.listScanLogs);

export default router;
