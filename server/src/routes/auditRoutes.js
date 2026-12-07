import { Router } from 'express';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as auditController from '../controllers/auditController.js';

const router = Router();

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', auditController.listAuditLogs);

export default router;
