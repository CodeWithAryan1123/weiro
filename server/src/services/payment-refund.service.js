import { returnLineValue } from './fulfillment.service.js';
import { recordAdminAudit } from './audit.service.js';
import { lockOrder } from './order-inventory.service.js';
import { fetchRefundObservation, requireRefundGateway } from './razorpay-refund.service.js';
import { logError } from '../utils/logger.js';
import { prisma } from '../utils/prisma.js';

const openStatuses = ['REQUESTED', 'PENDING'];
const providerStatuses = new Map([['pending', 'PENDING'], ['processed', 'PROCESSED'], ['failed', 'FAILED']]);
const retryDelayMs = 60000;

export async function refundPayment({ adminId, orderId, amountCents, idempotencyKey, ipAddress, returnId = null }) {
  if (typeof orderId !== 'string' || !orderId || typeof idempotencyKey !== 'string' ||
      !/^[a-zA-Z0-9_-]{10,128}$/.test(idempotencyKey)) {
    throw Object.assign(new Error('Order ID and a valid Idempotency-Key are required'), { statusCode: 400 });
  }
  if (amountCents !== undefined && (!Number.isSafeInteger(amountCents) || amountCents <= 0)) {
    throw Object.assign(new Error('Refund amount must be a positive integer in paise'), { statusCode: 400 });
  }

  const refund = await prisma.$transaction(async (transaction) => {
    await lockOrder(transaction, orderId);
    const payment = await transaction.payment.findUnique({ where: { orderId } });
    if (!payment?.razorpayPaymentId || !['PAID', 'REFUNDED'].includes(payment.status)) {
      throw Object.assign(new Error('Captured Razorpay payment not found'), { statusCode: 404 });
    }
    const prior = await transaction.paymentRefund.findUnique({
      where: { paymentId_idempotencyKey: { paymentId: payment.id, idempotencyKey } },
    });
    if (prior) {
      if (prior.returnRequestId !== returnId || prior.requestedAmountCents !== (amountCents ?? null)) throw Object.assign(new Error('This refund key was already used for a different amount'), { statusCode: 409 });
      return prior;
    }

    if (returnId) {
      const row = await transaction.returnRequest.findFirst({ where: { id: returnId, orderId },
        include: { order: { include: { items: true } }, refunds: true } });
      if (!row || row.status !== 'RECEIVED') throw Object.assign(new Error('Receive the return before issuing its refund'), { statusCode: 409 });
      if (row.refunds.some((item) => item.status !== 'FAILED')) throw Object.assign(new Error('A refund already exists for this return'), { statusCode: 409 });
      if (amountCents > returnLineValue(row.order, row.orderItemId)) throw Object.assign(new Error('Amount exceeds the discounted value of the returned line'), { statusCode: 409 });
    }
    if (!payment.refundLedgerComplete) throw Object.assign(new Error('Reconcile the historical refund before issuing another one'), { statusCode: 409 });
    const allocated = await transaction.paymentRefund.aggregate({
      where: { paymentId: payment.id, status: { in: [...openStatuses, 'PROCESSED'] } }, _sum: { amountCents: true },
    });
    const remaining = payment.amountCents - (allocated._sum.amountCents || 0);
    const amount = amountCents ?? remaining;
    if (payment.status !== 'PAID' || amount <= 0 || amount > remaining) {
      throw Object.assign(new Error('Refund exceeds the available captured balance'), { statusCode: 409 });
    }
    requireRefundGateway();
    const created = await transaction.paymentRefund.create({
      data: {
        paymentId: payment.id, requestedById: adminId, returnRequestId: returnId, idempotencyKey, requestedAmountCents: amountCents ?? null,
        amountCents: amount, nextAttemptAt: new Date(),
      },
    });
    await recordAdminAudit({
      adminId, action: 'PAYMENT_REFUND_REQUESTED', entityType: 'PaymentRefund', entityId: created.id,
      newValue: { orderId, amountCents: amount }, ipAddress, transaction,
    });
    return created;
  });

  return openStatuses.includes(refund.status) ? processRefund(refund.id) : refund;
}

export function normalizeRefund(entity) {
  const status = providerStatuses.get(entity?.status);
  if (!status || typeof entity.id !== 'string' || !entity.id ||
      typeof entity.payment_id !== 'string' || !entity.payment_id ||
      !Number.isInteger(entity.amount) || entity.amount <= 0 || entity.amount > 2147483647 ||
      typeof entity.currency !== 'string') {
    throw Object.assign(new Error('Gateway refund data is incomplete'), { statusCode: 400 });
  }
  return {
    kind: 'refund', providerRefundId: entity.id, providerPaymentId: entity.payment_id,
    amountCents: entity.amount, currency: entity.currency, status,
    receipt: typeof entity.receipt === 'string' ? entity.receipt : null,
  };
}

export async function applyRefundObservation(transaction, observation, requestId) {
  const mapping = await transaction.payment.findUnique({
    where: { razorpayPaymentId: observation.providerPaymentId }, select: { orderId: true },
  });
  if (!mapping) {
    const attempt = await transaction.paymentAttempt.findUnique({
      where: { razorpayPaymentId: observation.providerPaymentId }, select: { reviewReason: true },
    });
    if (attempt?.reviewReason) return { reviewReason: 'Refund belongs to a capture under review' };
    throw Object.assign(new Error('Gateway payment mapping is not available'), { statusCode: 503 });
  }
  await lockOrder(transaction, mapping.orderId);
  const payment = await transaction.payment.findUniqueOrThrow({ where: { orderId: mapping.orderId } });
  if (observation.currency !== 'INR' || observation.providerPaymentId !== payment.razorpayPaymentId ||
      !['PAID', 'REFUNDED'].includes(payment.status)) {
    return { reviewReason: 'Refund does not match a recorded capture in INR' };
  }

  const byProvider = await transaction.paymentRefund.findUnique({ where: { razorpayRefundId: observation.providerRefundId } });
  const internalId = requestId || observation.receipt;
  const byRequest = internalId ? await transaction.paymentRefund.findFirst({ where: { id: internalId, paymentId: payment.id } }) : null;
  const refund = byProvider || byRequest;
  if ((requestId && (!byRequest || refund?.id !== requestId)) ||
      (byProvider && byRequest && byProvider.id !== byRequest.id) ||
      (refund && (refund.paymentId !== payment.id || refund.amountCents !== observation.amountCents ||
        (refund.razorpayRefundId && refund.razorpayRefundId !== observation.providerRefundId)))) {
    return { reviewReason: 'Gateway refund does not match the recorded refund request' };
  }
  if (refund?.status === 'PROCESSED' || (refund?.status === 'FAILED' && observation.status === 'PENDING')) return {};

  const processed = await transaction.paymentRefund.aggregate({
    where: { paymentId: payment.id, status: 'PROCESSED' }, _sum: { amountCents: true },
  });
  const settledAmount = (processed._sum.amountCents || 0) + (observation.status === 'PROCESSED' ? observation.amountCents : 0);
  if (observation.amountCents > payment.amountCents || settledAmount > payment.amountCents) {
    return { reviewReason: 'Gateway refunds exceed the captured amount' };
  }

  const data = {
    status: observation.status, razorpayRefundId: observation.providerRefundId,
    nextAttemptAt: observation.status === 'PENDING' ? new Date(Date.now() + retryDelayMs) : null,
  };
  if (refund) await transaction.paymentRefund.update({ where: { id: refund.id }, data });
  else await transaction.paymentRefund.create({ data: { ...data, paymentId: payment.id, amountCents: observation.amountCents } });

  if (refund?.returnRequestId && observation.status === 'PROCESSED') {
    await transaction.returnRequest.update({ where: { id: refund.returnRequestId }, data: { status: 'REFUNDED' } });
  }
  if (settledAmount === payment.amountCents && payment.status !== 'REFUNDED') {
    await transaction.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
  }
  return {};
}

async function processRefund(id) {
  const now = new Date();
  const claim = await prisma.paymentRefund.updateMany({
    where: { id, status: { in: openStatuses }, nextAttemptAt: { lte: now } },
    data: { nextAttemptAt: new Date(now.getTime() + retryDelayMs) },
  });
  const refund = await prisma.paymentRefund.findUniqueOrThrow({ where: { id }, include: { payment: true } });
  if (!claim.count || !openStatuses.includes(refund.status)) return refund;
  try {
    const observation = normalizeRefund(await fetchRefundObservation(refund));
    const result = await prisma.$transaction((transaction) => applyRefundObservation(transaction, observation, id));
    if (result.reviewReason) logError('refund_reconciliation_required', new Error(result.reviewReason), { refundId: id });
  } catch (error) {
    if (error.definitive) {
      await prisma.$transaction(async (transaction) => {
        await lockOrder(transaction, refund.payment.orderId);
        await transaction.paymentRefund.updateMany({
          where: { id, status: 'REQUESTED', razorpayRefundId: null },
          data: { status: 'FAILED', nextAttemptAt: null },
        });
      });
    } else {
      logError('refund_confirmation_delayed', new Error('Refund will be reconciled with Razorpay'), { refundId: id });
    }
  }
  return prisma.paymentRefund.findUniqueOrThrow({ where: { id } });
}

export async function retryDueRefunds() {
  const refunds = await prisma.paymentRefund.findMany({
    where: { status: { in: openStatuses }, nextAttemptAt: { lte: new Date() } },
    select: { id: true }, orderBy: { nextAttemptAt: 'asc' }, take: 5,
  });
  for (const { id } of refunds) {
    await processRefund(id).catch(() => logError('refund_retry_failed', new Error('Refund reconciliation failed'), { refundId: id }));
  }
}
