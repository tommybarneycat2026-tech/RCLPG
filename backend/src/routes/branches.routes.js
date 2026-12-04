import { Router } from 'express';
import { authenticate, requireOwner } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as branchController from '../controllers/branchController.js';

const router=Router();
router.use(authenticate);
router.get('/', branchController.listBranches);
router.post('/', requireOwner, ...branchController.createBranch, validate);
router.put('/:branchId', requireOwner, ...branchController.updateBranch, validate);
router.patch('/:branchId/deactivate', requireOwner, ...branchController.deactivateBranch, validate);
export default router;
