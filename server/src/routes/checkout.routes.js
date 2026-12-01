import { Router } from 'express';
import { checkout, quoteCheckout, recoverCheckout } from '../controllers/checkout.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use(stringFields('addressId', 'couponCode', 'giftMessage', 'paymentMethod', 'shippingMethod', 'idempotencyKey', 'quoteId'));
router.get('/attempt', recoverCheckout);
router.post('/quote', quoteCheckout);
router.post('/confirm', requireFields(['addressId', 'quoteId']), checkout);
router.post('/', requireFields(['addressId']), checkout);
export default router;
