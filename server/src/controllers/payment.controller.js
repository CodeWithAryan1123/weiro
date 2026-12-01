import { createGatewayOrder, verifyPayment } from '../services/payment.service.js';
import { refundPayment } from '../services/payment-refund.service.js';
import { handleWebhook } from '../services/payment-webhook.service.js';

export async function createPaymentOrder(request, response, next) { try { response.status(201).json(await createGatewayOrder(request.userId, request.body.orderId)); } catch (error) { next(error); } }
export async function verifyPaymentCallback(request, response, next) {
  try {
    const result = await verifyPayment(request.userId, request.body);
    response.status(['AUTHORIZED', 'PENDING'].includes(result.status) ? 202 : 200).json(result);
  } catch (error) { next(error); }
}
export async function webhook(request, response, next) { try { response.json(await handleWebhook(request.body, request.header('x-razorpay-signature'), request.header('x-razorpay-event-id'))); } catch (error) { next(error); } }
export async function refund(request, response, next) {
  try {
    const result = await refundPayment({
      adminId: request.userId, orderId: request.body.orderId, amountCents: request.body.amountCents,
      idempotencyKey: request.get('Idempotency-Key'), ipAddress: request.ip,
    });
    const { id, amountCents, status, razorpayRefundId } = result;
    response.status(['REQUESTED', 'PENDING'].includes(status) ? 202 : 200)
      .json({ id, amountCents, status, razorpayRefundId });
  } catch (error) { next(error); }
}
