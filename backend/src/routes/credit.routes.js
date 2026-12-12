import { Router } from 'express';
import { withValidation } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import * as creditController from '../controllers/creditController.js';

const router = Router();

router.use(authenticate);

router.get('/', creditController.listCreditRegister);
router.get('/:saleId/summary', ...withValidation(creditController.getCreditSummary));
router.get('/:saleId/history', ...withValidation(creditController.getPaymentHistory));
router.post('/:saleId/payments', ...withValidation(creditController.createPayment));
router.put('/:creditId', ...withValidation(creditController.updateCreditPayment));
router.delete('/:creditId', ...withValidation(creditController.deleteCreditPayment));

export default router;
