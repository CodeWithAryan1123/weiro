import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { makeAddress, makeCustomer, makeVariant, prisma, readJson, request } from './commerce-fixtures.js';

it('pages past 100 orders, searches admin lists and counts low stock after reservations', async () => {
  const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
  const address = await makeAddress(customer);
  const tag = randomUUID();
  const createdAt = new Date('2025-01-01');
  const path = (resource, params = {}) => '/admin/' + resource + '?' + new URLSearchParams(params);
  const get = (resource, params, status = 200, cookie = admin.cookie) =>
    request(path(resource, params), { cookies: [cookie] }).then(response => readJson(response, status));

  const orderRows = Array.from({ length: 105 }, (_, index) => {
    const suffix = String(index).padStart(3, '0');
    return { id: tag + suffix, orderNumber: tag + suffix, status: index === 104 ? 'CANCELLED' : 'PENDING',
      userId: customer.user.id, shippingAddressId: address.id, subtotalCents: 100, totalCents: 100, createdAt };
  });
  await prisma.order.createMany({ data: orderRows });
  const pages = await Promise.all([1, 2, 3].map(page => get('orders', { search: tag, page, limit: 50 })));
  assert.deepEqual(pages.map(result => result.items.length), [50, 50, 5]);
  assert.deepEqual(pages.flatMap(result => result.items.map(row => row.id)), orderRows.map(row => row.id));
  assert.deepEqual(pages[2].pagination, { page: 3, limit: 50, total: 105, pages: 3 });
  assert.equal((await get('orders', { search: tag, page: 999, limit: 50 })).pagination.page, 3);
  const cancelled = await get('orders', { search: customer.user.email, status: 'CANCELLED' });
  assert.equal(cancelled.items[0].id, orderRows[104].id);
  assert.equal(cancelled.pagination.total, 1);
  assert.ok(!('shippingSnapshot' in cancelled.items[0]) && !('items' in cancelled.items[0]));
  await get('orders', { page: 0 }, 400);
  await get('orders', { limit: 51 }, 400);
  await get('orders', { status: 'INVALID' }, 400);
  await get('orders', [['search', 'one'], ['search', 'two']], 400);
  await get('orders', {}, 403, customer.cookie);
  assert.equal((await get('customers', { search: customer.user.email })).items[0]._count.orders, 105);

  const variants = await Promise.all(Array.from({ length: 13 }, (_, index) =>
    prisma.productVariant.create({ data: { productId: variant.productId, name: 'Reserved ' + index, sku: tag + index, isActive: index !== 12 } })));
  await prisma.inventory.createMany({ data: variants.map(row => ({
    variantId: row.id, productId: row.productId, quantity: 20, reserved: 18, lowStockAt: 2,
  })) });
  const inventory = await get('inventory', { search: tag, limit: 2, page: 2 });
  assert.equal(inventory.pagination.total, 13);
  assert.equal(inventory.items.length, 2);
  assert.ok(!('movements' in inventory.items[0]));
  const overview = await get('overview');
  assert.equal(overview.metrics.lowStock, 12);
  assert.equal(overview.lowStock.length, 10);
  assert.ok(overview.lowStock.every(row => row.available === 2));
  assert.equal((await get('products', { search: variants[0].sku })).items[0].id, variant.productId);

  await prisma.coupon.create({ data: { code: 'Coupon_%' + tag, discountType: 'FIXED', discountValue: 1 } });
  await prisma.newsletterSubscriber.create({ data: { email: tag + '@example.invalid' } });
  await prisma.banner.create({ data: { title: tag, imageUrl: '/fixture.svg' } });
  assert.equal((await get('coupons', { search: '_%' })).pagination.total, 1);
  assert.equal((await get('newsletter', { search: tag })).pagination.total, 1);
  assert.equal((await get('banners', { search: tag })).pagination.total, 1);
});
