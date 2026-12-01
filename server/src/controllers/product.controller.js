import { getProductBySlug, listProducts, listProductReviews, listRecommendations } from '../services/product.service.js';

export async function getProducts(request, response, next) {
  try { response.json(await listProducts(request.query)); } catch (error) { next(error); }
}

export async function getProduct(request, response, next) {
  try { response.json(await getProductBySlug(request.params.slug)); } catch (error) { next(error); }
}

export async function getProductReviews(request, response, next) {
  try { response.json(await listProductReviews(request.params.slug)); } catch (error) { next(error); }
}

export async function getRecommendations(request, response, next) {
  try { response.json(await listRecommendations(request.params.slug)); } catch (error) { next(error); }
}
