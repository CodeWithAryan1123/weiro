import { env } from '../config/env.js';

export function requireRefundGateway() {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw Object.assign(new Error('Razorpay refunds are temporarily unavailable'), { statusCode: 503 });
  }
}

export async function fetchRefundObservation(refund) {
  requireRefundGateway();
  const paymentId = encodeURIComponent(refund.payment.razorpayPaymentId);
  const creating = !refund.razorpayRefundId;
  const endpoint = creating ? 'refund' : `refunds/${encodeURIComponent(refund.razorpayRefundId)}`;
  const credentials = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
  // The installed SDK drops refund idempotency headers.
  const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}/${endpoint}`, {
    method: creating ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${credentials}`,
      ...(creating ? { 'Content-Type': 'application/json', 'X-Refund-Idempotency': refund.id } : {}),
    },
    body: creating ? JSON.stringify({ amount: refund.amountCents, receipt: refund.id, speed: 'normal' }) : undefined,
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const description = result?.error?.description;
    const definitive = creating && response.status === 400 && typeof description === 'string' &&
      !/duplicate|already|concurrent|idempotenc|in progress/i.test(description);
    throw Object.assign(new Error(definitive ? 'Razorpay rejected this refund' : 'Refund confirmation is unavailable'), { definitive });
  }
  return result;
}
