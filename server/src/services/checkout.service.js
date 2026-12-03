import { lockSellableVariants, requireSellableItems } from './catalog-availability.service.js';
import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { calculateShippingCents, getShippingOptions } from '../config/shipping.js';
import { lockCartOwner } from './cart.service.js';
import { reserveOrderInventory } from './order-inventory.service.js';
import { checkoutHoldMs } from './checkout-expiry.service.js';
import { env } from '../config/env.js';

function createOrderNumber() {
  return `WEI-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

function normalizeIdempotencyKey(idempotencyKey) {
  if (idempotencyKey === undefined || idempotencyKey === null || idempotencyKey === '') return null;
  const normalized = String(idempotencyKey).trim();
  if (normalized.length < 8 || normalized.length > 128) {
    const error = new Error('Idempotency-Key must be between 8 and 128 characters');
    error.statusCode = 400;
    throw error;
  }
  return normalized;
}

function createRequestHash(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function assertIdempotencyMatch(order, requestHash) {
  if (order.idempotencyHash !== requestHash) {
    const error = new Error('This idempotency key was already used for a different checkout request');
    error.statusCode = 409;
    throw error;
  }
}

async function withIdempotency(userId, idempotencyKey, requestPayload, operation) {
  const normalizedKey = normalizeIdempotencyKey(idempotencyKey);
  const requestHash = createRequestHash(requestPayload);
  try {
    return await prisma.$transaction(async (transaction) => {
      await lockCartOwner(transaction, userId);
      if (normalizedKey) {
        const existing = await transaction.order.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey: normalizedKey } },
          include: { items: true, payment: true, shipment: true },
        });
        if (existing) {
          assertIdempotencyMatch(existing, requestHash);
          return existing;
        }
      }
      return operation(transaction, normalizedKey, requestHash);
    });
  } catch (error) {
    if (normalizedKey && error.code === 'P2002') {
      const existing = await prisma.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: normalizedKey } },
        include: { items: true, payment: true, shipment: true },
      });
      if (existing) {
        assertIdempotencyMatch(existing, requestHash);
        return existing;
      }
    }
    throw error;
  }
}

async function shippingAddress(transaction, userId, addressId) {
  const [address] = await transaction.$queryRaw`SELECT id, country FROM "Address"
    WHERE id = ${addressId} AND "userId" = ${userId} AND "archivedAt" IS NULL FOR SHARE`;
  if (!address) throw Object.assign(new Error('Shipping address not found'), { statusCode: 404 });
  const destinations = (process.env.SHIPPING_COUNTRIES || '').split(',').map(country => country.trim().toLowerCase()).filter(Boolean);
  if (destinations.length && !destinations.includes(address.country.trim().toLowerCase())) {
    throw Object.assign(new Error('Delivery is unavailable for this country. Select another shipping address.'), { statusCode: 400 });
  }
  return address;
}

function priceTotals(subtotalCents, discountCents, shippingMethod) {
  const shippingBaseCents = subtotalCents - discountCents;
  const shippingCents = calculateShippingCents({ shippingMethod, merchandiseCents: shippingBaseCents });
  const totalCents = shippingBaseCents + shippingCents;
  return { subtotalCents, discountCents, shippingCents, totalCents };
}

async function createOrderRecord(transaction, {
  userId,
  addressId,
  orderItems,
  subtotalCents,
  discountCents = 0,
  couponId,
  shippingMethod = 'STANDARD',
  paymentMethod = 'pending',
  giftWrap = false,
  giftMessage,
  certificateRequested = false,
  idempotencyKey,
  idempotencyHash,
}) {
  const { shippingCents, totalCents } = priceTotals(subtotalCents, discountCents, shippingMethod);
  const order = await transaction.order.create({
    data: {
      orderNumber: createOrderNumber(),
      inventoryStatus: 'RESERVED',
      paymentExpiresAt: new Date(Date.now() + checkoutHoldMs),
      userId,
      shippingAddressId: addressId,
      giftWrap: Boolean(giftWrap),
      giftMessage: giftMessage ? String(giftMessage).slice(0, 500) : null,
      certificateRequested: Boolean(certificateRequested),
      idempotencyKey,
      idempotencyHash,
      subtotalCents,
      discountCents,
      shippingCents,
      totalCents,
      items: { create: orderItems },
      payment: { create: { provider: paymentMethod, amountCents: totalCents } },
      ...(couponId ? { couponRedemption: { create: { couponId } } } : {}),
      shipment: { create: {} },
    },
    include: { items: true, payment: true, shipment: true },
  });

  await reserveOrderInventory(transaction, order.id, orderItems);

  return order;
}

async function priceCoupon(transaction, couponCode, subtotalCents, reserve) {
  if (!couponCode) return {};
  const now = new Date();
  const coupon = await transaction.coupon.findUnique({ where: { code: couponCode.toUpperCase() } });
  if (!coupon || !coupon.isActive || (coupon.expiresAt && coupon.expiresAt <= now) || subtotalCents < coupon.minimumCents) {
    const error = new Error('Coupon is invalid for this order');
    error.statusCode = 400;
    throw error;
  }
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) throw Object.assign(new Error('Coupon usage limit has been reached'), { statusCode: 409 });
  const discountCents = coupon.discountType === 'PERCENTAGE'
    ? Math.floor(subtotalCents * coupon.discountValue / 100)
    : Math.min(coupon.discountValue, subtotalCents);
  if (!reserve) return { discountCents, couponId: coupon.id, code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue, minimumCents: coupon.minimumCents };
  const usageUpdate = await transaction.coupon.updateMany({
    where: {
      id: coupon.id,
      isActive: true,
      expiresAt: coupon.expiresAt,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minimumCents: coupon.minimumCents,
      maxUses: coupon.maxUses,
      ...(coupon.maxUses === null ? {} : { uses: { lt: coupon.maxUses } }),
    },
    data: { uses: { increment: 1 } },
  });
  if (usageUpdate.count !== 1) {
    const error = new Error('The coupon changed or ran out. Review the latest checkout total.');
    error.statusCode = 409;
    throw error;
  }
  return { discountCents, couponId: coupon.id };
}

function mapOrderItems(items, variants) {
  let subtotalCents = 0;
  const orderItems = items.map((item) => {
    const variant = variants.find((candidate) => candidate.id === item.variantId);
    const quantity = Number(item.quantity);
    const available = (variant.inventory?.quantity || 0) - (variant.inventory?.reserved || 0);
    if (!Number.isInteger(quantity) || quantity < 1 || available < quantity) {
      const error = new Error(`Insufficient inventory for ${variant.product.name}`);
      error.statusCode = 409;
      throw error;
    }
    const unitPriceCents = variant.priceCents || variant.product.priceCents;
    subtotalCents += unitPriceCents * quantity;
    return { productId: variant.productId, variantId: variant.id, productName: variant.product.name, sku: variant.sku, unitPriceCents, quantity };
  });
  return { orderItems, subtotalCents };
}

async function priceCart(transaction, userId, { couponCode, shippingMethod }, reserve) {
  if (couponCode != null && typeof couponCode !== 'string') throw Object.assign(new Error('Invalid coupon code'), { statusCode: 400 });
  const cart = await transaction.cart.findFirst({ where: { userId, status: 'ACTIVE' }, include: { items: { orderBy: { id: 'asc' } } } });
  if (!cart || !cart.items.length) { const error = new Error('Your cart is empty'); error.statusCode = 400; throw error; }
  await requireSellableItems(transaction, cart.items);
  const variants = await transaction.productVariant.findMany({
    where: { id: { in: cart.items.map(item => item.variantId) } }, include: { product: true, inventory: true },
  });
  const { orderItems, subtotalCents } = mapOrderItems(cart.items, variants);
  const coupon = await priceCoupon(transaction, couponCode, subtotalCents, reserve);
  const method = shippingMethod ?? cart.shippingMethod;
  const items = orderItems.map((item) => ({ ...item, lineTotalCents: item.unitPriceCents * item.quantity }));
  const quote = { items, shippingMethod: method, couponCode: couponCode?.toUpperCase() || null,
    ...priceTotals(subtotalCents, coupon.discountCents || 0, method) };
  return { cartId: cart.id, orderItems, coupon, quote: { ...quote, quoteId: createRequestHash({ userId, cartId: cart.id, ...quote }) } };
}

export function getCheckoutQuote(userId, input) {
  return prisma.$transaction(async (transaction) => {
    await lockCartOwner(transaction, userId);
    const { quote, coupon } = await priceCart(transaction, userId, input, false);
    return { ...quote, shippingOptions: getShippingOptions(quote.subtotalCents - quote.discountCents), coupon: coupon.code ? coupon : null };
  });
}

export async function checkoutCart(userId, { addressId, paymentMethod = 'pending', couponCode, giftWrap = false, giftMessage, certificateRequested = false, shippingMethod, quoteId }, idempotencyKey) {
  return withIdempotency(userId, idempotencyKey, { ...(quoteId === undefined ? {} : { quoteId }), addressId, paymentMethod, couponCode: couponCode?.toUpperCase() || null, giftWrap: Boolean(giftWrap), giftMessage: giftMessage || null, certificateRequested: Boolean(certificateRequested), shippingMethod: shippingMethod || null }, async (transaction, normalizedKey, requestHash) => {
    if (!env.razorpayKeyId || !env.razorpayKeySecret || !env.razorpayWebhookSecret) {
      throw Object.assign(new Error('Checkout payments are temporarily unavailable'), { statusCode: 503 });
    }
    const address = await shippingAddress(transaction, userId, addressId);
    const { quote, coupon, cartId, orderItems } = await priceCart(transaction, userId, { couponCode, shippingMethod }, true);
    if (quoteId !== undefined && quoteId !== quote.quoteId) {
      throw Object.assign(new Error('Your checkout changed. Review the updated total before paying.'), { statusCode: 409 });
    }
    const order = await createOrderRecord(transaction, { userId, addressId: address.id, orderItems, subtotalCents: quote.subtotalCents, ...coupon, shippingMethod: quote.shippingMethod, paymentMethod, giftWrap, giftMessage, certificateRequested, idempotencyKey: normalizedKey, idempotencyHash: requestHash });
    await transaction.cart.update({ where: { id: cartId }, data: { status: 'CONVERTED' } });
    return order;
  });
}

export async function createOrderFromItems(userId, { addressId, items, couponCode, shippingMethod = 'STANDARD', paymentMethod = 'pending' }, idempotencyKey) {
  return withIdempotency(userId, idempotencyKey, { addressId, items, couponCode: couponCode?.toUpperCase() || null, shippingMethod, paymentMethod }, async (transaction, normalizedKey, requestHash) => {
    const address = await shippingAddress(transaction, userId, addressId);
    const activeVariants = await lockSellableVariants(transaction, items.map(item => item.variantId));
    if (activeVariants.size !== items.length) { const error = new Error('One or more variants are unavailable'); error.statusCode = 409; throw error; }
    const variants = await transaction.productVariant.findMany({ where: { id: { in: [...activeVariants.keys()] } }, include: { product: true, inventory: true } });
    const { orderItems, subtotalCents } = mapOrderItems(items, variants);
    const couponHold = await priceCoupon(transaction, couponCode, subtotalCents, true);
    return createOrderRecord(transaction, { userId, addressId: address.id, orderItems, subtotalCents, ...couponHold, shippingMethod, paymentMethod, idempotencyKey: normalizedKey, idempotencyHash: requestHash });
  });
}

export function findCheckoutAttempt(userId, idempotencyKey) {
  const key = normalizeIdempotencyKey(idempotencyKey);
  if (!key) throw Object.assign(new Error('Idempotency-Key is required'), { statusCode: 400 });
  return prisma.$transaction(async (transaction) => {
    await lockCartOwner(transaction, userId);
    return transaction.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: key } }, select: { id: true },
    });
  });
}
