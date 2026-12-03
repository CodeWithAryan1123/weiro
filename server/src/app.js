import { serveImage } from './controllers/store-image.controller.js';
import discoveryRoutes from './routes/discovery.routes.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import { jsonObject } from './middlewares/validation.middleware.js';
import productRoutes from './routes/product.routes.js';
import taxonomyRoutes from './routes/taxonomy.routes.js';
import cartRoutes from './routes/cart.routes.js';
import customerRoutes from './routes/customer.routes.js';
import newsletterRoutes from './routes/newsletter.routes.js';
import orderRoutes from './routes/order.routes.js';
import addressRoutes from './routes/address.routes.js';
import couponRoutes from './routes/coupon.routes.js';
import cookieParser from 'cookie-parser';
import { limitRequests } from './services/request-limit.service.js';
import authRoutes from './routes/auth.routes.js';
import accountRoutes from './routes/account.routes.js';
import checkoutRoutes from './routes/checkout.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import { webhook } from './controllers/payment.controller.js';
import { refreshSession } from './controllers/auth.controller.js';
import { requireAuth } from './middlewares/auth.middleware.js';
import { errorHandler, notFound } from './middlewares/error.middleware.js';
import adminRoutes from './routes/admin.routes.js';
import { requireRole } from './middlewares/auth.middleware.js';
import { requireTrustedMutationOrigin } from './middlewares/origin.middleware.js';

const app = express();
if (process.env.TRUSTED_PROXY_CIDRS) app.set('trust proxy', process.env.TRUSTED_PROXY_CIDRS.split(',').map(value => value.trim()));
app.use(helmet({ contentSecurityPolicy: { directives: {
  scriptSrc: ["'self'", 'https://checkout.razorpay.com', 'https://accounts.google.com/gsi/client'],
  frameSrc: ["'self'", 'https://*.razorpay.com', 'https://accounts.google.com/gsi/'],
  connectSrc: ["'self'", 'https://*.razorpay.com', 'https://accounts.google.com/gsi/'],
  imgSrc: ["'self'", 'data:', 'https:'],
  upgradeInsecureRequests: env.nodeEnv === 'production' ? [] : null,
} }, crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' } }));
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || env.clientOrigins.includes(origin)) return callback(null, true);
    return callback(Object.assign(new Error('CORS origin is not allowed'), { statusCode: 403 }));
  },
  credentials: true,
  exposedHeaders: ['Retry-After'],
}));
app.get('/api/media/:id', serveImage);
app.use(cookieParser());
app.post('/api/payments/webhook', limitRequests('webhook', { windowMs: 60000, limit: 600, standardHeaders: true, legacyHeaders: false }),
  express.raw({ type: 'application/json', limit: '100kb' }), webhook);
app.use(express.json({ limit: '100kb' }));
app.use(jsonObject);
const authLimiter = limitRequests('auth', { windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const refreshLimiter = limitRequests('refresh', { windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });
const paymentLimiter = limitRequests('payment', { windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const mutationLimiter = limitRequests('mutation', { windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false, skip: (request) => ['GET', 'HEAD', 'OPTIONS'].includes(request.method) });
app.use('/api', requireTrustedMutationOrigin);
app.post('/api/auth/refresh', (request, response, next) => {
  if (request.cookies?.weiro_refresh) return next();
  response.set('Cache-Control', 'no-store').status(401).json({ error: 'Refresh session not found', session: 'guest' });
}, refreshLimiter, refreshSession);
app.use('/api', mutationLimiter);
app.use(discoveryRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/products', productRoutes);
app.use('/api', taxonomyRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/newsletter', newsletterRoutes);
app.use('/api', customerRoutes);
app.use('/api/orders', requireAuth, orderRoutes);
app.use('/api/checkout', requireAuth, checkoutRoutes);
app.use('/api/payments', paymentLimiter, requireAuth, paymentRoutes);
app.use('/api/addresses', requireAuth, addressRoutes);
app.use('/api/coupons', requireAuth, couponRoutes);
app.use('/api/account', requireAuth, accountRoutes);
app.use('/api/admin', requireAuth, requireRole('ADMIN'), adminRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
