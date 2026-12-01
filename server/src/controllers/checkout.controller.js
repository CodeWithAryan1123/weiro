import { optionalBoolean } from '../utils/input.js';
import { checkoutCart, findCheckoutAttempt, getCheckoutQuote } from '../services/checkout.service.js';

export async function quoteCheckout(request, response, next) {
  try { response.set('Cache-Control', 'no-store').json(await getCheckoutQuote(request.userId, request.body)); } catch (error) { next(error); }
}

export async function checkout(request, response, next) {
  try {
    for (const field of ['giftWrap', 'certificateRequested']) optionalBoolean(request.body[field], field);
    response.status(201).json(await checkoutCart(request.userId, request.body, request.get('Idempotency-Key') || request.body.idempotencyKey)); } catch (error) { next(error); }
}

export async function recoverCheckout(request, response, next) {
  try {
    const order = await findCheckoutAttempt(request.userId, request.get('Idempotency-Key'));
    response.set('Cache-Control', 'no-store').json({ orderId: order?.id || null });
  } catch (error) { next(error); }
}
