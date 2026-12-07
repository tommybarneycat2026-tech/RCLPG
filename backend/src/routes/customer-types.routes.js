import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import * as customerController from '../controllers/customerController.js';

const router = Router();
router.use(authenticate);
router.get('/', customerController.listCustomerTypes);

export default router;
