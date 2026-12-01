import { getCheckoutQuote } from '../services/checkout.service.js';

export async function validateCoupon(request, response, next) {
  try {
    const code = request.body.code;
    if (!code || typeof code !== 'string') { const error = new Error('Coupon code is required'); error.statusCode = 400; throw error; }
    const { coupon } = await getCheckoutQuote(request.userId, { couponCode: code.trim() });
    if (!coupon) throw Object.assign(new Error('Coupon code is required'), { statusCode: 400 });
    response.json(coupon);
  } catch (error) { next(error); }
}
