import { Router } from 'express';
import * as whatsappWebhookController from '../controllers/whatsappWebhookController.js';

const router = Router();

router.get('/', whatsappWebhookController.verifyWebhook);
router.post('/', whatsappWebhookController.handleWebhook);

export default router;
