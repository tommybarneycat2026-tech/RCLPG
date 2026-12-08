import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { authenticate, requireAdministrator } from '../middleware/auth.js';
import * as customerController from '../controllers/customerController.js';

const router = Router();

router.use(authenticate);
router.get('/purchase-insights', ...customerController.getPurchaseInsights, validate);
router.get('/export', ...customerController.downloadCustomerList, validate);
router.get('/', ...customerController.listCustomers, validate);
router.post('/', requireAdministrator, ...customerController.createCustomer, validate);
router.put('/:customerId', requireAdministrator, ...customerController.updateCustomer, validate);
router.patch('/:customerId/archive', requireAdministrator, ...customerController.archiveCustomer, validate);

export default router;
