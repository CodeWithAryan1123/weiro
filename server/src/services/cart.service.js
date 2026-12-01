import { lockSellableVariants } from './catalog-availability.service.js';
import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { calculateShippingCents, getShippingOptions } from '../config/shipping.js';

const cartInclude = { items: { include: { product: { include: { images: { orderBy: { sortOrder: 'asc' } } } }, variant: { include: { inventory: true } } } } };
const createSessionToken = () => crypto.randomBytes(24).toString('hex');
const databaseConfigured = Boolean(process.env.DATABASE_URL);

function emptyCart() {
  return {
    id: null,
    status: 'ACTIVE',
    sessionToken: null,
    shippingMethod: 'STANDARD',
    items: [],
    subtotalCents: 0,
    discountCents: 0,
    shippingCents: 0,
    shippingOptions: getShippingOptions(0),
    totalCents: 0,
  };
}

function serialize(cart) {
  const items = cart.items.map((item) => {
    const unitPriceCents = item.variant.priceCents || item.product.priceCents;
    const sellable = item.product.isActive && item.variant.isActive && item.variant.productId === item.productId;
    const available = sellable ? (item.variant.inventory?.quantity || 0) - (item.variant.inventory?.reserved || 0) : 0;
    return { ...item, sellable, unitPriceCents, lineTotalCents: unitPriceCents * item.quantity, available, product: { ...item.product, image: item.product.images[0]?.url || null } };
  });
  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const shippingCents = subtotalCents
    ? calculateShippingCents({ shippingMethod: cart.shippingMethod, merchandiseCents: subtotalCents })
    : 0;
  return {
    ...cart,
    items,
    subtotalCents,
    discountCents: 0,
    shippingCents,
    shippingOptions: getShippingOptions(subtotalCents),
    totalCents: subtotalCents + shippingCents,
  };
}

export async function lockCartOwner(transaction, userId) {
  // The owner row exists even between carts, so first adds and checkout use the same lock.
  const [owner] = await transaction.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE
  `;
  if (!owner) throw Object.assign(new Error('Authentication session expired'), { statusCode: 401 });
}

async function lockGuestCart(transaction, sessionToken) {
  if (!sessionToken) return null;
  const [cart] = await transaction.$queryRaw`
    SELECT "id", "shippingMethod" FROM "Cart"
    WHERE "sessionToken" = ${sessionToken} AND "userId" IS NULL AND "status" = 'ACTIVE'
    FOR UPDATE
  `;
  return cart;
}

async function availableStock(transaction, variantId) {
  const [stock] = await transaction.$queryRaw`
    SELECT quantity - reserved AS available FROM "Inventory"
    WHERE "variantId" = ${variantId} FOR SHARE
  `;
  return stock?.available ?? 0;
}

async function addToLine(transaction, cartId, variantId, productId, quantity, { merge = false } = {}) {
  const where = { cartId_variantId: { cartId, variantId } };
  const line = await transaction.cartItem.findUnique({ where, select: { quantity: true } });
  const available = await availableStock(transaction, variantId);
  const current = line?.quantity ?? 0;
  const desired = current + quantity;
  if (!merge && desired > available) throw Object.assign(new Error('Insufficient inventory'), { statusCode: 409 });
  const total = Math.min(desired, available);
  if (total <= current) return;
  await transaction.cartItem.upsert({
    where, create: { cartId, productId, variantId, quantity: total }, update: { productId, quantity: total },
  });
}

async function getCustomerCart(transaction, userId, guestToken) {
  await lockCartOwner(transaction, userId);
  let cart = await transaction.cart.findFirst({ where: { userId, status: 'ACTIVE' }, select: { id: true } });
  const guestCart = await lockGuestCart(transaction, guestToken);
  if (!guestCart) return cart;

  const guestItems = await transaction.cartItem.findMany({ where: { cartId: guestCart.id }, orderBy: { variantId: 'asc' } });
  const variants = await lockSellableVariants(transaction, guestItems.map((item) => item.variantId));
  const items = guestItems.filter((item) => variants.get(item.variantId) === item.productId);
  if (items.length && !cart) {
    cart = await transaction.cart.create({ data: { userId, shippingMethod: guestCart.shippingMethod }, select: { id: true } });
  }
  for (const { productId, variantId, quantity } of items) {
    await addToLine(transaction, cart.id, variantId, productId, quantity, { merge: true });
  }
  await transaction.cart.update({ where: { id: guestCart.id }, data: { status: 'ABANDONED' } });
  return cart;
}

function withCart(context, operation, { create = false } = {}) {
  return prisma.$transaction(async (transaction) => {
    let cart = context.userId
      ? await getCustomerCart(transaction, context.userId, context.guestToken)
      : await lockGuestCart(transaction, context.sessionToken);

    if (!cart && create) {
      const data = context.userId ? { userId: context.userId } : { sessionToken: createSessionToken() };
      cart = await transaction.cart.create({ data, select: { id: true } });
    }

    await operation?.(transaction, cart?.id);
    if (!cart) return emptyCart();
    const result = await transaction.cart.findUniqueOrThrow({ where: { id: cart.id }, include: cartInclude });
    return serialize(result);
  });
}

export async function readCart(context) {
  if (!databaseConfigured || (!context.userId && !context.sessionToken)) return emptyCart();
  return withCart(context);
}

export async function addCartItem(context, { variantId, quantity }) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Object.assign(new Error('Quantity must be a positive integer'), { statusCode: 400 });
  if (typeof variantId !== 'string' || !variantId) throw Object.assign(new Error('Variant ID is required'), { statusCode: 400 });
  return withCart(context, async (transaction, cartId) => {
    const productId = (await lockSellableVariants(transaction, [variantId])).get(variantId);
    if (!productId) throw Object.assign(new Error('Variant not found'), { statusCode: 404 });
    await addToLine(transaction, cartId, variantId, productId, quantity);
  }, { create: true });
}

export async function updateCartItem(context, itemId, { quantity, variantId }) {
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw Object.assign(new Error('Quantity must be a non-negative integer'), { statusCode: 400 });
  if (variantId !== undefined && (typeof variantId !== 'string' || !variantId)) throw Object.assign(new Error('Invalid variant ID'), { statusCode: 400 });
  return withCart(context, async (transaction, cartId) => {
    const where = { id: itemId, cartId };
    const item = cartId && await transaction.cartItem.findUnique({ where, select: { variantId: true, variant: { select: { productId: true } } } });
    if (!item) throw Object.assign(new Error('Cart item not found'), { statusCode: 404 });
    if (quantity === 0) {
      await transaction.cartItem.delete({ where });
      return;
    }
    const target = variantId ?? item.variantId;
    const productId = (await lockSellableVariants(transaction, [target])).get(target);
    if (productId !== item.variant.productId) throw Object.assign(new Error('This selection is no longer available'), { statusCode: 409 });
    if (quantity > await availableStock(transaction, target)) throw Object.assign(new Error('Insufficient inventory'), { statusCode: 409 });
    if (target !== item.variantId && await transaction.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId: target } } })) {
      throw Object.assign(new Error('This variant is already in your bag'), { statusCode: 409 });
    }
    await transaction.cartItem.update({ where, data: { productId, variantId: target, quantity } });
  });
}

export async function removeCartItem(context, itemId) {
  return withCart(context, async (transaction, cartId) => {
    if (cartId) await transaction.cartItem.deleteMany({ where: { id: itemId, cartId } });
  });
}

export async function setCartShipping(context, shippingMethod) {
  if (!['STANDARD', 'EXPRESS'].includes(shippingMethod)) { const error = new Error('Unsupported shipping method'); error.statusCode = 400; throw error; }
  return withCart(context, async (transaction, cartId) => {
    await transaction.cart.update({ where: { id: cartId }, data: { shippingMethod } });
  }, { create: true });
}
