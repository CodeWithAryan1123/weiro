import { API_URL } from './api';
import { request } from './httpClient';

export function getProducts(params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  return request(`/products?${query.toString()}`);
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

export const getStorefront = () => request('/storefront');
export const getRecommendations = slug => request('/products/' + encodeURIComponent(slug) + '/recommendations');
