import { request } from './httpClient';

export const getOrders = () => request('/orders');
export const getOrder = (orderId) => request(`/orders/${encodeURIComponent(orderId)}`);
export const cancelOrder = (orderId) => request(`/orders/${orderId}/cancel`, { method: 'POST' });
export const requestReturn = (orderId, orderItemId, reason) => request(`/orders/${orderId}/returns`, { method: 'POST', body: JSON.stringify({ orderItemId, reason }) });
export const getWishlist = () => request('/wishlist');
export const toggleWishlist = (productId) => request('/wishlist/items', { method: 'POST', body: JSON.stringify({ productId }) });
export const getRecentlyViewed = () => request('/recently-viewed');
export const recordRecentlyViewed = (productId) => request('/recently-viewed', { method: 'POST', body: JSON.stringify({ productId }) });
export const requestAvailability = (productId, email) => request('/availability', { method: 'POST', body: JSON.stringify({ productId, email }) });
export const createReview = (payload) => request('/reviews', { method: 'POST', body: JSON.stringify(payload) });
export const subscribe = (email) => request('/newsletter', { method: 'POST', body: JSON.stringify({ email }) });
