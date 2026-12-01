import { requireSellableItems } from './catalog-availability.service.js';
import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';
import { applyPaymentObservation, normalizePayment } from './payment-observation.service.js';
import { lockOrder, reserveOrderInventory } from './order-inventory.service.js';

function gateway() {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    const error = new Error('Razorpay test credentials are not configured');
    error.statusCode = 503;
    throw error;
  }
  return new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret });
}

function digest(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function sameSignature(expected, actual) {
  const expectedBuffer = Buffer.from(expected || '');
  const actualBuffer = Buffer.from(typeof actual === 'string' ? actual : '');
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

const payableOrderPayment = {
  include: { paymentAttempts: { where: { status: 'PAID', reviewReason: { not: null } }, take: 1, select: { id: true } } },
};

export async function createGatewayOrder(userId, orderId, ordersApi) {
  const order = await prisma.order.findFirst({ where: { id: orderId, userId }, include: { payment: payableOrderPayment, items: true } });
  if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
  assertPayable(order);
  await prisma.$transaction((transaction) => requireSellableItems(transaction, order.items));
  let providerId = order.payment.razorpayOrderId;
  if (!providerId) {
    const api = ordersApi || gateway().orders;
    const receipt = order.orderNumber;
    const pending = () => Object.assign(new Error('Payment setup is awaiting gateway confirmation. Retry this order shortly.'), { statusCode: 503 });
    // Recover even an order created before this version that lost its local mapping.
    const matches = await api.all({ receipt, count: 2 });
    if (!Array.isArray(matches?.items) || matches.items.length > 1) throw pending();
    let entity = matches.items[0];
    if (!entity) {
      // Commit the claim before the network call. An ambiguous outcome must only be looked up.
      const claim = await prisma.payment.updateMany({ where: { id: order.payment.id, razorpayOrderId: null, attempts: 0 },
        data: { attempts: { increment: 1 } } });
      if (!claim.count) throw pending();
      try {
        entity = await api.create({ amount: order.totalCents, currency: 'INR', receipt, notes: { internalOrderId: order.id } });
      } catch { throw pending(); }
    }
    if (!entity?.id || entity.receipt !== receipt || entity.notes?.internalOrderId !== order.id ||
        Number(entity.amount) !== order.totalCents || entity.currency !== 'INR') throw pending();
    providerId = entity.id;
  }
  return prisma.$transaction(async (transaction) => {
    await lockOrder(transaction, order.id);
    const current = await transaction.order.findUniqueOrThrow({
      where: { id: order.id }, include: { payment: payableOrderPayment, items: true },
    });
    assertPayable(current);
    await requireSellableItems(transaction, current.items);
    if (current.inventoryStatus === 'RELEASED') {
      await reserveOrderInventory(transaction, current.id, current.items);
      await transaction.order.update({ where: { id: current.id }, data: { inventoryStatus: 'RESERVED' } });
    }

    const existingId = current.payment.razorpayOrderId;
    if (!existingId) {
      await transaction.payment.update({
        where: { id: current.payment.id },
        data: { provider: 'razorpay', razorpayOrderId: providerId, status: 'PENDING' },
      });
    }
    return { keyId: env.razorpayKeyId, orderId: existingId || providerId, amount: current.totalCents, currency: 'INR', internalOrderId: current.id };
  });
}

function assertPayable(order) {
  if (order.status === 'EXPIRED' || (order.paymentExpiresAt && order.paymentExpiresAt <= new Date())) {
    throw Object.assign(new Error('This checkout expired. Start a new checkout to pay.'), { statusCode: 409 });
  }
  if (order.status !== 'PENDING' || !order.payment ||
      ['AUTHORIZED', 'PAID', 'REFUNDED'].includes(order.payment.status) ||
      order.payment.paymentAttempts.length ||
      !['RESERVED', 'RELEASED'].includes(order.inventoryStatus)) {
    throw Object.assign(new Error('This order is not ready for a new payment'), { statusCode: 409 });
  }
}

export async function verifyPayment(userId, input, fetchPayment = (paymentId) => gateway().payments.fetch(paymentId)) {
  const order = await prisma.order.findFirst({ where: { id: input.internalOrderId, userId }, include: { payment: true } });
  if (!order?.payment || order.payment.razorpayOrderId !== input.razorpayOrderId) {
    throw Object.assign(new Error('Payment order mismatch'), { statusCode: 400 });
  }
  if (!env.razorpayKeySecret) throw Object.assign(new Error('Razorpay is not configured'), { statusCode: 503 });
  const expected = digest(input.razorpayOrderId + '|' + input.razorpayPaymentId, env.razorpayKeySecret);
  if (!sameSignature(expected, input.signature)) throw Object.assign(new Error('Invalid payment signature'), { statusCode: 400 });

  const entity = await fetchPayment(input.razorpayPaymentId);
  if (entity?.id !== input.razorpayPaymentId || entity.order_id !== input.razorpayOrderId) {
    throw Object.assign(new Error('Gateway payment does not match the order'), { statusCode: 409 });
  }
  const status = { captured: 'PAID', authorized: 'AUTHORIZED', failed: 'FAILED' }[entity.status];
  if (!status) return { orderId: order.id, status: 'PENDING' };
  const observation = normalizePayment(entity, status);
  const result = await prisma.$transaction((transaction) => applyPaymentObservation(transaction, order.id, observation, input.signature));
  if (result.reviewReason) throw Object.assign(new Error('Payment requires reconciliation'), { statusCode: 409 });
  return { payment: result.payment, orderId: order.id, status: result.payment.status };
}

