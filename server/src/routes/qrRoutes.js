import { Router } from 'express';
import { ROLES } from '@food-qr/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as qrController from '../controllers/qrController.js';

const router = Router();

router.use(authenticate, requireRole(ROLES.ADMIN));
router.get('/', qrController.listQRTokens);
router.get('/attendee/:attendeeId', qrController.getAdminQRPreview);
router.post('/attendee/:attendeeId/regenerate', qrController.regenerateQR);
router.delete('/:tokenId', qrController.deleteQRToken);

export default router;
