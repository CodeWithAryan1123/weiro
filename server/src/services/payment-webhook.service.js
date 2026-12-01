import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { logError } from '../utils/logger.js';
import { prisma } from '../utils/prisma.js';
import { applyPaymentObservation, normalizePayment } from './payment-observation.service.js';
import { applyRefundObservation, normalizeRefund } from './payment-refund.service.js';

const observedStatuses = new Map([
  ['payment.captured', 'PAID'],
  ['order.paid', 'PAID'],
  ['payment.failed', 'FAILED'],
  ['payment.authorized', 'AUTHORIZED'],
]);
const refundEvents = new Set(['refund.created', 'refund.processed', 'refund.failed', 'refund.speed_changed']);

export async function handleWebhook(rawBody, signature, eventId) {
  if (!env.razorpayWebhookSecret || !Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) {
    throw Object.assign(new Error('Invalid webhook signature'), { statusCode: 401 });
  }
  const digest = createHmac('sha256', env.razorpayWebhookSecret).update(rawBody).digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, 'hex'))) {
    throw Object.assign(new Error('Invalid webhook signature'), { statusCode: 401 });
  }

  let event;
  try { event = JSON.parse(rawBody.toString('utf8')); } catch {
    throw Object.assign(new Error('Invalid webhook payload'), { statusCode: 400 });
  }
  if (typeof event?.event !== 'string' || !event.event) {
    throw Object.assign(new Error('Webhook event is required'), { statusCode: 400 });
  }
  const status = observedStatuses.get(event.event);
  const isRefund = refundEvents.has(event.event);
  if ((!status && !isRefund) || (isRefund && event.payload?.payment?.entity?.captured === false)) return { ignored: true };

  const observation = isRefund
    ? normalizeRefund(event.payload?.refund?.entity)
    : normalizePayment(event.payload?.payment?.entity, status);
  const payload = JSON.stringify(observation);
  const uniqueEventId = eventId || digest.toString('hex');
  await prisma.paymentWebhookEvent.createMany({
    data: { eventId: uniqueEventId, eventType: event.event, payload, nextAttemptAt: new Date() },
    skipDuplicates: true,
  });
  // Older rows have no replay data. A valid redelivery can recover them.
  await prisma.paymentWebhookEvent.updateMany({
    where: { eventId: uniqueEventId, eventType: event.event, payload: null },
    data: { payload, status: 'RECEIVED', processedAt: null, nextAttemptAt: new Date() },
  });
  return processWebhookEvent(uniqueEventId, true);
}

async function processWebhookEvent(eventId, redelivered) {
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const [event] = await transaction.$queryRaw`
        SELECT status, payload, "nextAttemptAt" FROM "PaymentWebhookEvent"
        WHERE "eventId" = ${eventId} FOR UPDATE
      `;
      if (!event?.payload || ['PROCESSED', 'REVIEW_REQUIRED'].includes(event.status)) return { duplicate: true };
      if (!redelivered && event.nextAttemptAt > new Date()) return { deferred: true };

      const observation = JSON.parse(event.payload);
      const { reviewReason } = await applyObservation(transaction, observation);
      await transaction.paymentWebhookEvent.update({
        where: { eventId },
        data: {
          status: reviewReason ? 'REVIEW_REQUIRED' : 'PROCESSED', errorMessage: reviewReason || null,
          processedAt: new Date(), nextAttemptAt: null, attempts: { increment: 1 },
        },
      });
      return reviewReason ? { reconciliationRequired: true, reviewReason } : { processed: true };
    });
    if (result.reviewReason) {
      logError('payment_reconciliation_required', new Error(result.reviewReason), { eventId });
      return { reconciliationRequired: true };
    }
    return result;
  } catch (error) {
    const event = await prisma.paymentWebhookEvent.findUnique({ where: { eventId }, select: { attempts: true } });
    const delay = Math.min(300000, 15000 * 2 ** Math.min(event?.attempts || 0, 5));
    await prisma.paymentWebhookEvent.updateMany({
      where: { eventId, status: { in: ['RECEIVED', 'FAILED'] } },
      data: {
        status: 'FAILED', errorMessage: error.statusCode === 503 ? 'Gateway order or payment mapping is not available' : 'Payment settlement must be retried',
        attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + delay),
      },
    });
    throw Object.assign(new Error('Payment webhook could not be processed yet'), { statusCode: 503 });
  }
}

async function applyObservation(transaction, observation) {
  if (observation.kind === 'refund') return applyRefundObservation(transaction, observation);
  const mapping = await transaction.payment.findUnique({
    where: { razorpayOrderId: observation.orderId }, select: { orderId: true },
  });
  if (!mapping) throw Object.assign(new Error('Gateway order mapping is not available'), { statusCode: 503 });
  return applyPaymentObservation(transaction, mapping.orderId, observation);
}

export async function retryDueWebhookEvents() {
  const events = await prisma.paymentWebhookEvent.findMany({
    where: { status: { in: ['RECEIVED', 'FAILED'] }, nextAttemptAt: { lte: new Date() }, payload: { not: null } },
    select: { eventId: true }, orderBy: { nextAttemptAt: 'asc' }, take: 10,
  });
  for (const { eventId } of events) {
    await processWebhookEvent(eventId, false).catch((error) => logError('payment_webhook_retry_failed', error, { eventId }));
  }
}
