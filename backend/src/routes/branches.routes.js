import { Router } from 'express';
import { authenticate, requireOwner } from '../middleware/auth.js';
import { withValidation } from '../middleware/validate.js';
import * as branchController from '../controllers/branchController.js';

const router=Router();
router.use(authenticate);
router.get('/', branchController.listBranches);
router.post('/', requireOwner, ...withValidation(branchController.createBranch));
router.put('/:branchId', requireOwner, ...withValidation(branchController.updateBranch));
router.patch('/:branchId/deactivate', requireOwner, ...withValidation(branchController.deactivateBranch));
export default router;
