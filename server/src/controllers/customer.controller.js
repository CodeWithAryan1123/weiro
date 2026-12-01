import { integer } from '../utils/input.js';
import { publishedProduct } from '../services/catalog-availability.service.js';
import { prisma } from '../utils/prisma.js';

export async function getWishlist(request, response, next) {
  try {
    const wishlist = await prisma.wishlist.upsert({ where: { userId: request.userId }, create: { userId: request.userId }, update: {}, include: { items: { where: { product: publishedProduct }, include: { product: { include: { images: true } } } } } });
    response.json(wishlist);
  } catch (error) { next(error); }
}

export async function toggleWishlist(request, response, next) {
  try {
    const wishlist = await prisma.wishlist.upsert({ where: { userId: request.userId }, create: { userId: request.userId }, update: {} });
    const existing = await prisma.wishlistItem.findUnique({ where: { wishlistId_productId: { wishlistId: wishlist.id, productId: request.body.productId } } });
    const item = existing ? await prisma.wishlistItem.delete({ where: { id: existing.id } }) : await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId: request.body.productId } });
    response.status(existing ? 200 : 201).json({ ...item, saved: !existing });
  } catch (error) { next(error); }
}

export async function subscribe(request, response, next) {
  try {
    const email = String(request.body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error('A valid email is required'), { statusCode: 400 });
    response.status(201).json(await prisma.newsletterSubscriber.upsert({ where: { email }, create: { email }, update: {} }));
  } catch (error) { next(error); }
}

export async function createReview(request, response, next) {
  try {
    const rating = integer(request.body.rating, 'rating', 1, 5);
    if (String(request.body.body || '').trim().length < 10) { const error = new Error('Review text must be at least 10 characters'); error.statusCode = 400; throw error; }
    const purchase = await prisma.orderItem.findFirst({ where: { productId: request.body.productId, order: { userId: request.userId, status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] } } } });
    if (!purchase) { const error = new Error('Reviews are available after purchasing this piece'); error.statusCode = 403; throw error; }
    response.status(201).json(await prisma.review.create({ data: { productId: request.body.productId, userId: request.userId, rating, title: request.body.title, body: request.body.body, verifiedPurchase: true } }));
  } catch (error) { next(error); }
}

export async function listRecentlyViewed(request, response, next) {
  try {
    response.json(await prisma.recentlyViewed.findMany({ where: { userId: request.userId, product: publishedProduct }, include: { product: { include: { images: { orderBy: { sortOrder: 'asc' } } } } }, orderBy: { viewedAt: 'desc' }, take: 12 }));
  } catch (error) { next(error); }
}

export async function recordRecentlyViewed(request, response, next) {
  try {
    const item = await prisma.recentlyViewed.upsert({ where: { userId_productId: { userId: request.userId, productId: request.body.productId } }, create: { userId: request.userId, productId: request.body.productId }, update: { viewedAt: new Date() } });
    response.status(201).json(item);
  } catch (error) { next(error); }
}

export async function requestAvailability(request, response, next) {
  try {
    const email = String(request.body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error('A valid email is required'), { statusCode: 400 });
    const item = await prisma.availabilityNotification.upsert({ where: { email_productId: { email, productId: request.body.productId } }, create: { email, productId: request.body.productId, userId: request.userId }, update: { userId: request.userId, notifiedAt: null } });
    response.status(201).json({ id: item.id, message: 'We will notify you when this piece is available.' });
  } catch (error) { next(error); }
}
