import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';

const url = process.env.TEST_DATABASE_URL || process.env.LOCAL_CART_FIXTURE_URL;
if (!url) throw new Error('Select a test database or a local database for cart fixtures');
const db = new URL(url);
if (!/(?:^|[_-])test(?:[_-]|$)/.test(db.pathname.slice(1)) &&
    !(url === process.env.LOCAL_CART_FIXTURE_URL && ['localhost', '127.0.0.1'].includes(db.hostname))) {
  throw new Error('Cart fixtures require a test database or an explicitly selected loopback database');
}
Object.assign(process.env, { DATABASE_URL: url, RAZORPAY_KEY_ID: 'fixture', RAZORPAY_KEY_SECRET: 'fixture', RAZORPAY_WEBHOOK_SECRET: 'fixture' });
const { prisma } = await import('../src/utils/prisma.js');
const { addCartItem, updateCartItem, readCart } = await import('../src/services/cart.service.js');
const { checkoutCart, getCheckoutQuote } = await import('../src/services/checkout.service.js');

async function fixture(run) {
  const categoryId = randomUUID();
  const userIds = [randomUUID(), randomUUID()];
  const guestIds = [];
  const couponIds = [];
  const buyers = userIds.map((userId) => ({ userId }));
  try {
    await prisma.user.createMany({ data: userIds.map((id) => ({ id, email: id + '@example.invalid',
      passwordHash: 'fixture', firstName: 'Cart', lastName: 'Fixture' })) });
    await prisma.category.create({ data: { id: categoryId, name: 'Cart fixture', slug: categoryId } });
    async function variant(quantity, existingProduct) {
      const productId = existingProduct || (await prisma.product.create({ data: {
        categoryId, name: 'Cart fixture', slug: randomUUID(), description: 'Fixture', material: 'Silver', style: 'Plain', priceCents: 10000,
      } })).id;
      const row = await prisma.productVariant.create({ data: { productId, sku: randomUUID(), name: 'Cart size' } });
      await prisma.inventory.create({ data: { productId, variantId: row.id, quantity } });
      return row;
    }
    await run({ buyers, variant, guestIds, couponIds });
  } finally {
    await prisma.$transaction([
      prisma.order.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.coupon.deleteMany({ where: { id: { in: couponIds } } }),
      prisma.cart.deleteMany({ where: { id: { in: guestIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
      prisma.product.deleteMany({ where: { categoryId } }),
      prisma.category.deleteMany({ where: { id: categoryId } }),
    ]);
  }
}

it('checks accumulated quantities and atomically validates variant changes', () => fixture(async ({ buyers: [buyer], variant }) => {
  const first = await variant(4);
  const sibling = await variant(2, first.productId);
  const foreign = await variant(4);
  await prisma.inventory.update({ where: { variantId: first.id }, data: { reserved: 1 } });
  const add = (quantity) => addCartItem(buyer, { variantId: first.id, quantity });
  const cart = await add(2);
  const id = cart.items[0].id;
  await assert.rejects(add(2), { statusCode: 409 });
  const attempts = await Promise.allSettled([add(1), add(1)]);
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(attempts.find((r) => r.status === 'rejected').reason.statusCode, 409);
  const patch = (quantity, variantId) => updateCartItem(buyer, id, { quantity, variantId });
  for (const bad of [-1, 0.5, '2', null, true]) await assert.rejects(patch(bad, sibling.id), { statusCode: 400 });
  await assert.rejects(patch(4), { statusCode: 409 });
  await assert.rejects(patch(3, sibling.id), { statusCode: 409 });
  await assert.rejects(patch(1, foreign.id), { statusCode: 409 });
  const unchanged = await prisma.cartItem.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([unchanged.quantity, unchanged.variantId, unchanged.productId], [3, first.id, first.productId]);
  const changed = (await patch(2, sibling.id)).items[0];
  assert.deepEqual([changed.id, changed.quantity, changed.variant.id, changed.product.id], [id, 2, sibling.id, sibling.productId]);
  await add(1);
  await assert.rejects(patch(1, first.id), { statusCode: 409 });
  assert.equal((await patch(0)).items.length, 1);
}));

it('merges only available guest units once and handles competing checkouts', () => fixture(async ({ buyers, variant, guestIds }) => {
  const sku = await variant(3);
  const add = (owner, quantity) => addCartItem(owner, { variantId: sku.id, quantity });
  await add(buyers[0], 2);
  const guest = await add({}, 2);
  guestIds.push(guest.id);
  const context = { ...buyers[0], guestToken: guest.sessionToken };
  for (const cart of await Promise.all([readCart(context), readCart(context)])) assert.equal(cart.items[0].quantity, 3);
  await add(buyers[1], 3);
  const addresses = await Promise.all(buyers.map(({ userId }) => prisma.address.create({ data: {
    userId, firstName: 'Cart', lastName: 'Fixture', line1: 'Fixture', city: 'Mumbai', country: 'India', postalCode: '400001',
  } })));
  const attempts = await Promise.allSettled(buyers.map(({ userId }, i) => checkoutCart(userId, { addressId: addresses[i].id }, randomUUID())));
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(attempts.find((r) => r.status === 'rejected').reason.statusCode, 409);
  const users = buyers.map(({ userId }) => userId);
  assert.equal(await prisma.order.count({ where: { userId: { in: users } } }), 1);
  assert.equal(await prisma.cart.count({ where: { userId: { in: users }, status: 'ACTIVE' } }), 1);
  assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { variantId: sku.id } })).reserved, 3);
}));

it('requires review of a changed quote and charges the exact discounted total', () => fixture(async ({ buyers: [buyer], variant, couponIds }) => {
  const sku = await variant(10);
  await prisma.productVariant.update({ where: { id: sku.id }, data: { priceCents: 500025 } });
  await addCartItem(buyer, { variantId: sku.id, quantity: 1 });
  const address = await prisma.address.create({ data: { ...buyer, firstName: 'Quote', lastName: 'Fixture',
    line1: 'Fixture', city: 'Mumbai', country: 'India', postalCode: '400001' } });
  const id = randomUUID();
  couponIds.push(id);
  const code = id.toUpperCase();
  await prisma.coupon.create({ data: { id, code, discountType: 'FIXED', discountValue: 10000, minimumCents: 500026, maxUses: 1 } });
  const quote = (options) => getCheckoutQuote(buyer.userId, options);
  const plain = await quote({});
  assert.equal(plain.totalCents, 500025);
  assert.equal(plain.shippingCents, 0);
  const options = { couponCode: code, shippingMethod: 'STANDARD' };
  await assert.rejects(quote(options), { statusCode: 400 });
  await prisma.coupon.update({ where: { id }, data: { minimumCents: 500000 } });
  const reviewed = await quote(options);
  assert.deepEqual([reviewed.items[0].lineTotalCents, reviewed.discountCents, reviewed.shippingCents, reviewed.totalCents], [500025, 10000, 8000, 498025]);
  assert.equal((await quote({ ...options, shippingMethod: 'EXPRESS' })).totalCents, 508025);
  const key = randomUUID();
  const confirm = (quoteId) => checkoutCart(buyer.userId, { ...options, addressId: address.id, quoteId }, key);
  await prisma.productVariant.update({ where: { id: sku.id }, data: { priceCents: 500026 } });
  await assert.rejects(confirm(reviewed.quoteId), { statusCode: 409 });
  assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id } })).uses, 0);
  assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { variantId: sku.id } })).reserved, 0);
  assert.equal(await prisma.order.count({ where: buyer }), 0);
  const updated = await quote(options);
  assert.notEqual(updated.quoteId, reviewed.quoteId);
  const order = await confirm(updated.quoteId);
  assert.equal(order.payment.amountCents, 498026);
  assert.equal(order.totalCents, updated.totalCents);
  assert.equal((await confirm(updated.quoteId)).id, order.id);
  assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id } })).uses, 1);
  const { formatCurrency } = await import('../../client/src/utils/currency.js');
  assert.match(formatCurrency(order.totalCents / 100), /4,980\.26$/);
}));

