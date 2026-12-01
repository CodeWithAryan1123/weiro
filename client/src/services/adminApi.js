import { request } from './httpClient';

function getPage(path, filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value != null && value !== ''));
  return request('/admin/' + path + '?' + params);
}

export const getOverview = () => request('/admin/overview');
export const getReviews = filters => getPage('reviews', filters);
export const moderateReview = (id, isApproved) => request('/admin/reviews/' + id, { method: 'PATCH', body: JSON.stringify({ isApproved }) });
export const getAudit = ({ status, ...filters }) => getPage('audit', { ...filters, entityType: status });
export const getProducts = (filters = {}) => getPage('products', filters);
export const createProduct = (data) => request('/admin/products', { method: 'POST', body: JSON.stringify(data) });
export const updateProduct = (id, data) => request(`/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const archiveProduct = (id) => request(`/admin/products/${id}`, { method: 'DELETE' });
export const getOrders = (filters = {}) => getPage('orders', filters);
export const updateOrderStatus = (id, status, tracking = {}) => request(`/admin/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ ...tracking, status }) });
export const refundOrder = (orderId, amountCents, key) => request('/payments/refund', {
  method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ orderId, amountCents }),
});
export const getCustomers = (filters = {}) => getPage('customers', filters);
export const getInventory = (filters = {}) => getPage('inventory', filters);
export const adjustInventory = (variantId, quantity, reason) => request(`/admin/inventory/${variantId}`, { method: 'PATCH', body: JSON.stringify({ quantity, reason }) });
export const getCoupons = (filters = {}) => getPage('coupons', filters);
export const createCoupon = (data) => request('/admin/coupons', { method: 'POST', body: JSON.stringify(data) });
export const getNewsletter = (filters = {}) => getPage('newsletter', filters);
export const getTaxonomy = () => request('/admin/taxonomy');
export const getBanners = (filters = {}) => getPage('banners', filters);
export const createBanner = (data) => request('/admin/banners', { method: 'POST', body: JSON.stringify(data) });
export const archiveBanner = (id) => request(`/admin/banners/${id}`, { method: 'DELETE' });

export const getReturns = (page) => request('/admin/returns?page=' + page);
export const updateReturn = (row, data, key) => request('/admin/orders/' + row.orderId + '/returns/' + row.id, {
  method: 'PATCH', headers: key ? { 'Idempotency-Key': key } : {}, body: JSON.stringify(data),
});
