import { Router } from 'express';
import { authenticate, requireAdministrator } from '../middleware/auth.js';
import { withValidation } from '../middleware/validate.js';
import * as adminController from '../controllers/adminController.js';

const router = Router();

router.use(authenticate);
router.get('/me', adminController.getOwnProfile);
router.post('/', requireAdministrator, ...withValidation(adminController.createUser));
router.put('/me', ...withValidation(adminController.updateOwnProfile));

router.get('/', requireAdministrator, ...withValidation(adminController.listUsers));
router.get('/:adminId', requireAdministrator, ...withValidation(adminController.getUser));
router.put('/:adminId', requireAdministrator, ...withValidation(adminController.updateUser));
router.delete('/:adminId', requireAdministrator, ...withValidation(adminController.deleteUser));
router.patch('/:adminId/archive', requireAdministrator, ...withValidation(adminController.archiveUser));

export default router;
