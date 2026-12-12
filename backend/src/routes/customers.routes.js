import { Router } from 'express';
import { withValidation } from '../middleware/validate.js';
import { authenticate, requireAdministrator, requireAllBranchAccess } from '../middleware/auth.js';
import * as customerController from '../controllers/customerController.js';

const router = Router();

router.use(authenticate);
router.get('/purchase-insights', ...withValidation(customerController.getPurchaseInsights));
router.get('/export', requireAllBranchAccess, ...withValidation(customerController.downloadCustomerList));
router.get('/', ...withValidation(customerController.listCustomers));
router.post('/', ...withValidation(customerController.createCustomer));
router.put('/:customerId', requireAdministrator, ...withValidation(customerController.updateCustomer));
router.patch('/:customerId/archive', requireAdministrator, ...withValidation(customerController.archiveCustomer));

export default router;
