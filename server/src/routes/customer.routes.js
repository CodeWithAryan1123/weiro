import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { createReview, getWishlist, listRecentlyViewed, recordRecentlyViewed, requestAvailability, toggleWishlist } from '../controllers/customer.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.get('/wishlist', requireAuth, getWishlist);
router.post('/wishlist/items', requireAuth, stringFields('productId'), requireFields(['productId']), toggleWishlist);
router.post('/reviews', requireAuth, stringFields('productId', 'body', 'title'), requireFields(['productId', 'rating', 'body']), createReview);
router.get('/recently-viewed', requireAuth, listRecentlyViewed);
router.post('/recently-viewed', requireAuth, stringFields('productId'), requireFields(['productId']), recordRecentlyViewed);
router.post('/availability', requireAuth, stringFields('productId', 'email'), requireFields(['productId', 'email']), requestAvailability);
export default router;
