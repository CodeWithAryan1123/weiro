import { Router } from 'express';
import { cancelOrder, createOrder, getOrder, listOrders, requestReturn } from '../controllers/order.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use(stringFields('addressId', 'couponCode', 'paymentMethod', 'shippingMethod', 'idempotencyKey'));
router.get('/', listOrders);
router.get('/:orderId', getOrder);
router.post('/', requireFields(['addressId', 'items']), createOrder);
router.post('/:orderId/cancel', cancelOrder);
router.post('/:orderId/returns', requireFields(['orderItemId', 'reason']), requestReturn);
export default router;
