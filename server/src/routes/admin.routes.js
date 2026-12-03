import express, { Router } from 'express';
import {
  addVariant, listMovements, saveTaxonomy, notifications, readNotifications, updateBanner, adjustInventory, archiveProduct, createCoupon, createProduct, listCoupons, listCustomers, listInventory,
  listNewsletter, listReturns, manageReturn, listOrders, listProducts, listTaxonomy, overview, updateOrderStatus, updateProduct,
  archiveBanner, createBanner, listBanners, listAudit, listReviews, moderateReview,
  updateCoupon, updateVariant, getOrderDetails,
} from '../controllers/admin.controller.js';

import { uploadImage } from '../controllers/store-image.controller.js';

const router = Router();
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/images', express.raw({ type: 'image/jpeg', limit: '3mb' }), uploadImage);
router.get('/notifications', notifications);
router.post('/notifications/read', readNotifications);
router.get('/inventory/:variantId/movements', listMovements);
router.post('/products/:id/variants', addVariant);
router.patch('/banners/:id', updateBanner);
router.post('/taxonomy/:type', saveTaxonomy);
router.patch('/taxonomy/:type/:id', saveTaxonomy);
router.get('/overview', overview);
router.get('/audit', listAudit);
router.get('/reviews', listReviews);
router.patch('/reviews/:id', moderateReview);
router.get('/products', listProducts);
router.post('/products', createProduct);
router.patch('/products/:id', updateProduct);
router.patch('/products/:id/variants/:variantId', updateVariant);
router.delete('/products/:id', archiveProduct);
router.get('/returns', listReturns);
router.patch('/orders/:id/returns/:returnId', manageReturn);
router.get('/orders', listOrders);
router.get('/orders/:id', getOrderDetails);
router.patch('/orders/:id/status', updateOrderStatus);
router.get('/customers', listCustomers);
router.get('/inventory', listInventory);
router.patch('/inventory/:variantId', adjustInventory);
router.get('/coupons', listCoupons);
router.post('/coupons', createCoupon);
router.patch('/coupons/:id', updateCoupon);
router.get('/newsletter', listNewsletter);
router.get('/taxonomy', listTaxonomy);
router.get('/banners', listBanners);
router.post('/banners', createBanner);
router.delete('/banners/:id', archiveBanner);
export default router;
