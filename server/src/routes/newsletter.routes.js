import { Router } from 'express';
import { subscribe } from '../controllers/customer.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use(stringFields('email'));
router.post('/', requireFields(['email']), subscribe);
export default router;
