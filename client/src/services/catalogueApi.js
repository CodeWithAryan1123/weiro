import { API_URL } from './api';
import { request } from './httpClient';

// Share only simultaneous public reads. A later navigation always sees fresh stock.
const pending = new Map();
function publicRead(path) {
  if (!pending.has(path)) pending.set(path, request(path).finally(() => pending.delete(path)));
  return pending.get(path);
}

export function getProducts(params = {}, signal) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  query.set('view', 'card');
  const path = '/products?' + query;
  return signal ? request(path, { signal }) : publicRead(path);
}

export function getProduct(slug) {
  return request(`/products/${slug}`);
}

export function getProductReviews(slug) {
  const url = `${API_URL}/products/${slug}/reviews`;
  return fetch(url).then((response) => {
    if (!response.ok) throw new Error('Unable to load reviews');
    return response.json();
  });
}

export const getStorefront = () => publicRead('/storefront');
export const getRecommendations = slug => request('/products/' + encodeURIComponent(slug) + '/recommendations');
