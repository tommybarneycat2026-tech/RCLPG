import { Router } from 'express';
import { withValidation } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import * as authController from '../controllers/authController.js';

const router = Router();

// Use the spread operator (...) to cleanly inject the controller arrays
router.post('/register', ...withValidation(authController.register));
router.post('/login', ...withValidation(authController.login));

router.get('/me', authenticate, authController.me);

export default router;
