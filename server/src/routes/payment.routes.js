import { Router } from 'express';
import { createPaymentOrder, refund, verifyPaymentCallback } from '../controllers/payment.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';
import { requireRole } from '../middlewares/auth.middleware.js';

const router = Router();
router.use(stringFields('orderId', 'internalOrderId', 'razorpayOrderId', 'razorpayPaymentId', 'signature'));
router.post('/order', requireFields(['orderId']), createPaymentOrder);
router.post('/verify', requireFields(['internalOrderId', 'razorpayOrderId', 'razorpayPaymentId', 'signature']), verifyPaymentCallback);
router.post('/refund', requireRole('ADMIN'), requireFields(['orderId']), refund);
export default router;
