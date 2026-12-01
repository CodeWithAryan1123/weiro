import { Router } from 'express';
import { createAddress, deleteAddress, listAddresses, updateAddress } from '../controllers/address.controller.js';

const router = Router();
router.get('/', listAddresses);
router.post('/', createAddress);
router.patch('/:addressId', updateAddress);
router.delete('/:addressId', deleteAddress);
export default router;
