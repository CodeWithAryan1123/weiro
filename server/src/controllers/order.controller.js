import { integer, text } from '../utils/input.js';
import { openReturn } from '../services/fulfillment.service.js';
import { prisma } from '../utils/prisma.js';
import { createOrderFromItems } from '../services/checkout.service.js';
import { cancelPendingOrder, lockOrder } from '../services/order-inventory.service.js';

export async function listOrders(request, response, next) {
  try { response.json(await prisma.order.findMany({ where: { userId: request.userId }, include: { items: true, payment: true, shipment: true, returnRequests: { select: { id: true, status: true, orderItemId: true, refunds: { select: { status: true, amountCents: true } } } } }, orderBy: { createdAt: 'desc' } })); } catch (error) { next(error); }
}

export async function getOrder(request, response, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: request.params.orderId, userId: request.userId },
      include: {
        items: true,
        payment: {
          select: {
            status: true,
            paymentAttempts: { where: { status: 'PAID', reviewReason: { not: null } }, take: 1, select: { id: true } },
          },
        },
      },
    });
    if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
    const payment = order.payment && { status: order.payment.status, requiresReview: !!order.payment.paymentAttempts.length };
    response.set('Cache-Control', 'no-store').json({ ...order, payment });
  } catch (error) { next(error); }
}

export async function createOrder(request, response, next) {
  try {
    const { addressId, items, couponCode, shippingMethod, paymentMethod } = request.body;
    if (!addressId || !Array.isArray(items) || !items.length) { const error = new Error('addressId and at least one item are required'); error.statusCode = 400; throw error; }
    for (const item of items) {
      text(item?.variantId, 'variantId');
      integer(item.quantity, 'quantity', 1);
    }
    response.status(201).json(await createOrderFromItems(request.userId, { addressId, items, couponCode, shippingMethod, paymentMethod }, request.get('Idempotency-Key') || request.body.idempotencyKey));
  } catch (error) { next(error); }
}

export async function cancelOrder(request, response, next) {
  try {
    const order = await prisma.$transaction(async (transaction) => {
      const orderId = request.params.orderId;
      const owned = await transaction.order.findFirst({ where: { id: orderId, userId: request.userId }, select: { id: true } });
      if (!owned) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
      await lockOrder(transaction, orderId);
      const current = await transaction.order.findFirst({ where: { id: orderId, userId: request.userId }, include: { items: true, payment: true, shipment: true } });
      if (!current) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
      return cancelPendingOrder(transaction, current);
    });
    response.json(order);
  } catch (error) { next(error); }
}

export async function requestReturn(request, response, next) {
  try {
    response.status(201).json(await openReturn(request.userId, request.params.orderId, request.body.orderItemId, request.body.reason));
  } catch (error) { next(error); }
}
