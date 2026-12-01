import { Router } from 'express';
import {
  adjustInventory, archiveProduct, createCoupon, createProduct, listCoupons, listCustomers, listInventory,
  listNewsletter, listReturns, manageReturn, listOrders, listProducts, listTaxonomy, overview, updateOrderStatus, updateProduct,
  archiveBanner, createBanner, listBanners, listAudit, listReviews, moderateReview,
} from '../controllers/admin.controller.js';

const router = Router();
router.get('/overview', overview);
router.get('/audit', listAudit);
router.get('/reviews', listReviews);
router.patch('/reviews/:id', moderateReview);
router.get('/products', listProducts);
router.post('/products', createProduct);
router.patch('/products/:id', updateProduct);
router.delete('/products/:id', archiveProduct);
router.get('/returns', listReturns);
router.patch('/orders/:id/returns/:returnId', manageReturn);
router.get('/orders', listOrders);
router.patch('/orders/:id/status', updateOrderStatus);
router.get('/customers', listCustomers);
router.get('/inventory', listInventory);
router.patch('/inventory/:variantId', adjustInventory);
router.get('/coupons', listCoupons);
router.post('/coupons', createCoupon);
router.get('/newsletter', listNewsletter);
router.get('/taxonomy', listTaxonomy);
router.get('/banners', listBanners);
router.post('/banners', createBanner);
router.delete('/banners/:id', archiveBanner);
export default router;
