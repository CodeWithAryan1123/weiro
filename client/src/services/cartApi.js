import { request } from './httpClient';

let pendingWrite = Promise.resolve();
let pendingRead;
export function getCart() {
  const writes = pendingWrite;
  if (pendingRead?.writes === writes) return pendingRead.promise;
  const promise = writes.then(() => request('/cart')).finally(() => {
    if (pendingRead?.promise === promise) pendingRead = undefined;
  });
  pendingRead = { writes, promise };
  return promise;
}
const notifyCartChanged = (cart) => {
  window.dispatchEvent(new CustomEvent('cart-updated', { detail: cart }));
  return cart;
};
function writeCart(path, options) {
  // Serialize writes so each whole-cart response includes the preceding changes.
  const result = pendingWrite.then(() => request(path, options)).then(notifyCartChanged);
  pendingWrite = result.catch(() => {});
  return result;
}

export function addCartItem(variantId, quantity = 1) {
  return writeCart('/cart/items', {
    method: 'POST',
    body: JSON.stringify({ variantId, quantity }),
  });
}
export const updateCartItem = (itemId, quantity) => writeCart(`/cart/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) });
export const removeCartItem = (itemId) => writeCart(`/cart/items/${itemId}`, { method: 'DELETE' });
export const setShipping = (shippingMethod) => writeCart('/cart/shipping', { method: 'PATCH', body: JSON.stringify({ shippingMethod }) });
export const getCheckoutQuote = (data) => request('/checkout/quote', { method: 'POST', body: JSON.stringify(data) });
export const placeOrder = (data, idempotencyKey) => request('/checkout/confirm', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(data) });
export const recoverCheckout = (idempotencyKey) => request('/checkout/attempt', { headers: { 'Idempotency-Key': idempotencyKey } });
export const createPaymentOrder = (orderId) => request('/payments/order', { method: 'POST', body: JSON.stringify({ orderId }) });
export const verifyPayment = (data) => request('/payments/verify', { method: 'POST', body: JSON.stringify(data) });
export const validateCoupon = (code) => request('/coupons/validate', { method: 'POST', body: JSON.stringify({ code }) });
