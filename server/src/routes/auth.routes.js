import { Router } from 'express';
import googleRoutes from './google-auth.routes.js';
import { forgotPassword, loginUser, logoutUser, refreshSession, registerUser, resetPassword, resendVerification, verifyEmail } from '../controllers/auth.controller.js';
import { requireFields, stringFields } from '../middlewares/validation.middleware.js';

const router = Router();
router.use('/google', googleRoutes);
router.use(stringFields('email', 'password', 'firstName', 'lastName', 'token'));
router.post('/register', requireFields(['email', 'password', 'firstName', 'lastName']), registerUser);
router.post('/login', requireFields(['email', 'password']), loginUser);
router.post('/refresh', refreshSession);
router.post('/logout', logoutUser);
router.post('/resend-verification', requireFields(['email']), resendVerification);
router.post('/verify-email', requireFields(['token']), verifyEmail);
router.post('/forgot-password', requireFields(['email']), forgotPassword);
router.post('/reset-password', requireFields(['token', 'password']), resetPassword);
export default router;
