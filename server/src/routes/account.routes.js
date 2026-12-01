import { Router } from 'express';
import { changePassword, currentUser, updateProfile } from '../controllers/auth.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use(stringFields('firstName', 'lastName', 'currentPassword', 'newPassword'));
router.get('/me', currentUser);
router.patch('/profile', updateProfile);
router.post('/change-password', requireFields(['currentPassword', 'newPassword']), changePassword);
export default router;
