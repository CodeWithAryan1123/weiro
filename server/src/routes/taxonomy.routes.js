import { Router } from 'express';
import { getCategories, getCollections, getStorefront } from '../controllers/taxonomy.controller.js';

const router = Router();
router.get('/storefront', getStorefront);
router.get('/categories', getCategories);
router.get('/collections', getCollections);
export default router;
