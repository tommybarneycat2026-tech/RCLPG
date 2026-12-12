import { Router } from 'express';
import { withValidation } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import * as brandController from '../controllers/brandController.js';

const router = Router();

router.use(authenticate);

router.get('/', brandController.listBrands);
router.post('/', ...withValidation(brandController.createBrand));

export default router;
