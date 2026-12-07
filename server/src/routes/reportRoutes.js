import { Router } from 'express';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as reportController from '../controllers/reportController.js';

const router = Router();

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/dashboard', reportController.getDashboard);
router.get('/', reportController.getReport);
router.get('/export', reportController.exportReport);

export default router;
