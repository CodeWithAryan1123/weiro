import { Router } from 'express';
import { addItem, getCart, removeItem, updateItem, updateShipping } from '../controllers/cart.controller.js';
import { optionalAuth } from '../middlewares/auth.middleware.js';
import { requireFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use(optionalAuth);
router.get('/', getCart);
router.post('/items', requireFields(['variantId', 'quantity']), addItem);
router.patch('/items/:itemId', requireFields(['quantity']), updateItem);
router.delete('/items/:itemId', removeItem);
router.patch('/shipping', requireFields(['shippingMethod']), updateShipping);
export default router;
