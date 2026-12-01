import { closeOrderReservation, lockOrder } from './order-inventory.service.js';
import { finishCouponHold } from './coupon-hold.service.js';

export async function applyPaymentObservation(transaction, orderId, observation, signature) {
  await lockOrder(transaction, orderId);
  const order = await transaction.order.findUniqueOrThrow({
    where: { id: orderId }, include: { payment: true, items: true },
  });
  const payment = order.payment;
  if (!payment || payment.razorpayOrderId !== observation.orderId) {
    throw Object.assign(new Error('Gateway order mapping is not available'), { statusCode: 503 });
  }

  const existingAttempt = await transaction.paymentAttempt.findUnique({
    where: { razorpayPaymentId: observation.paymentId },
  });
  if (existingAttempt && existingAttempt.paymentId !== payment.id) {
    return { payment, reviewReason: 'Provider payment is already linked to another order' };
  }

  const settled = ['PAID', 'REFUNDED'].includes(payment.status);
  const stale = (existingAttempt?.status === 'PAID' && observation.status !== 'PAID') ||
    (existingAttempt?.status === 'FAILED' && observation.status === 'AUTHORIZED');
  const attemptStatus = stale ? existingAttempt.status : observation.status;
  let reviewReason = null;
  if (observation.amount !== payment.amountCents || observation.amount !== order.totalCents || observation.currency !== 'INR') {
    reviewReason = 'Provider payment amount or currency does not match the order';
  } else if (observation.status === 'PAID' && settled && payment.razorpayPaymentId !== observation.paymentId) {
    reviewReason = 'An additional payment was captured for a settled order';
  } else if (observation.status === 'PAID' && !settled && (order.status !== 'PENDING' || order.inventoryStatus !== 'RESERVED')) {
    reviewReason = 'Payment was captured for an order without an active reservation';
  }

  const attemptData = { status: attemptStatus, amountCents: observation.amount, currency: observation.currency };
  await transaction.paymentAttempt.upsert({
    where: { razorpayPaymentId: observation.paymentId },
    create: { paymentId: payment.id, razorpayPaymentId: observation.paymentId, ...attemptData, reviewReason },
    update: stale ? {} : { ...attemptData, reviewReason },
  });
  if (reviewReason || settled || order.status !== 'PENDING') return { payment, reviewReason };

  if (observation.status === 'PAID') {
    await finishCouponHold(transaction, order.id, 'REDEEMED');
    await closeOrderReservation(transaction, order, 'PAYMENT_CAPTURED');
    await transaction.order.update({
      where: { id: order.id },
      data: { status: 'PAID', inventoryStatus: 'CONSUMED' },
    });
    const confirmed = await transaction.payment.update({
      where: { id: payment.id },
      data: { status: 'PAID', razorpayPaymentId: observation.paymentId, failureReason: null, ...(signature ? { signature } : {}) },
    });
    return { payment: confirmed };
  }

  if (attemptStatus === 'AUTHORIZED' && order.inventoryStatus === 'RESERVED') {
    const authorized = await transaction.payment.update({
      where: { id: payment.id }, data: { status: 'AUTHORIZED', failureReason: null },
    });
    return { payment: authorized };
  }
  if (attemptStatus === 'FAILED') {
    const authorized = await transaction.paymentAttempt.count({
      where: { paymentId: payment.id, status: 'AUTHORIZED', reviewReason: null },
    });
    if (!authorized) {
      const failed = await transaction.payment.update({
        where: { id: payment.id }, data: { status: 'FAILED', failureReason: observation.failureReason || 'Payment failed' },
      });
      return { payment: failed };
    }
  }
  return { payment };
}

export function normalizePayment(entity, status) {
  if (typeof entity?.id !== 'string' || !entity.id || typeof entity.order_id !== 'string' || !entity.order_id ||
      !Number.isInteger(entity.amount) || entity.amount <= 0 || entity.amount > 2147483647 ||
      typeof entity.currency !== 'string' || !/^[A-Z]{3}$/.test(entity.currency)) {
    throw Object.assign(new Error('Payment information is incomplete'), { statusCode: 400 });
  }
  return {
    paymentId: entity.id, orderId: entity.order_id, amount: entity.amount, currency: entity.currency, status,
    ...(status === 'FAILED' && typeof entity.error_description === 'string' ? { failureReason: entity.error_description.slice(0, 250) } : {}),
  };
}
