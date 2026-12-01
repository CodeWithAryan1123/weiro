import { Router } from 'express';
import { getProduct, getProductReviews, getProducts, getRecommendations } from '../controllers/product.controller.js';

const router = Router();
router.get('/', getProducts);
router.get('/:slug/reviews', getProductReviews);
router.get('/:slug/recommendations', getRecommendations);
router.get('/:slug', getProduct);
export default router;
