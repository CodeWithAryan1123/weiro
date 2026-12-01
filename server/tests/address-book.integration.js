import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { it } from 'node:test';
import jwt from 'jsonwebtoken';

const url = new URL(process.env.TEST_DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/(?:^|[_-])test(?:[_-]|$)/.test(url.pathname.slice(1))) {
  throw new Error('Address fixtures require a disposable local test database');
}
Object.assign(process.env, { DATABASE_URL: url.href, NODE_ENV: 'test', RAZORPAY_KEY_ID: 'fixture',
  RAZORPAY_KEY_SECRET: 'fixture', RAZORPAY_WEBHOOK_SECRET: 'fixture' });
const { env } = await import('../src/config/env.js');
const { prisma } = await import('../src/utils/prisma.js');
const { default: app } = await import('../src/app.js');

it('persists one default through concurrent changes and preserves shipping details after editing and removal', async () => {
  const owner = randomUUID(), other = randomUUID(), categoryId = randomUUID(), productId = randomUUID();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const input = { firstName: 'A', lastName: 'B', line1: 'Original street', city: 'Mumbai', postalCode: '400001', country: 'India' };
  async function api(path, method = 'GET', body, status = 200, user = owner) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, { method,
      headers: { Origin: env.clientOrigin, Authorization: 'Bearer ' + jwt.sign({ sub: user }, env.accessSecret), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body) });
    assert.equal(response.status, status, path + ' ' + response.status);
    if (status !== 204) return response.json();
  }
  try {
    await prisma.user.createMany({ data: [owner, other].map(id => ({ id, email: id + '@example.invalid', passwordHash: 'unused', firstName: 'A', lastName: 'B' })) });
    const first = await api('/addresses', 'POST', input, 201);
    assert.equal(first.isDefault, true);
    const alternatives = await Promise.all([1, 2].map(i => api('/addresses', 'POST', { ...input, label: String(i), isDefault: true }, 201)));
    const listed = await api('/addresses');
    assert.equal(listed.filter(row => row.isDefault).length, 1);
    assert.ok(alternatives.some(row => row.id === listed[0].id));
    const path = '/addresses/' + first.id;
    await api(path, 'PATCH', { isDefault: true });
    assert.equal((await api('/addresses'))[0].id, first.id);
    await api(path, 'PATCH', { line1: '' }, 400);
    await api(path, 'PATCH', { line1: 'Elsewhere' }, 404, other);
    await api(path, 'DELETE', undefined, 404, other);
    await prisma.category.create({ data: { id: categoryId, slug: categoryId, name: 'Fixture' } });
    await prisma.product.create({ data: { id: productId, slug: productId, categoryId, name: 'Fixture', description: 'Test',
      material: 'Silver', style: 'Plain', priceCents: 1000, variants: { create: { id: productId, name: 'One', sku: productId } } } });
    await prisma.inventory.create({ data: { productId, variantId: productId, quantity: 5 } });
    const items = [{ variantId: productId, quantity: 1 }];
    const direct = { addressId: first.id, items };
    const old = await api('/orders', 'POST', direct, 201);
    await api(path, 'PATCH', { line1: 'New street' });
    await api('/cart/items', 'POST', items[0], 201);
    const recent = await api('/checkout', 'POST', { addressId: first.id }, 201);
    await api(path, 'DELETE', undefined, 204);
    const book = await api('/addresses');
    assert.equal(book.length, 2);
    assert.equal(book.filter(row => row.isDefault).length, 1);
    assert.ok(book.every(row => row.id !== first.id));
    await api('/orders', 'POST', direct, 404);
    await api('/checkout', 'POST', { addressId: first.id }, 404);
    assert.equal((await api('/orders/' + old.id)).shippingSnapshot.line1, input.line1);
    assert.equal((await api('/orders/' + recent.id)).shippingSnapshot.line1, 'New street');
    await assert.rejects(prisma.order.update({ where: { id: old.id }, data: { shippingSnapshot: {} } }), /immutable/);
    for (const row of book) await api('/addresses/' + row.id, 'DELETE', undefined, 204);
    assert.deepEqual(await api('/addresses'), []);
  } finally {
    try {
      await prisma.$transaction([prisma.order.deleteMany({ where: { userId: owner } }),
        prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }),
        prisma.product.deleteMany({ where: { id: productId } }), prisma.category.deleteMany({ where: { id: categoryId } })]);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await prisma.$disconnect();
    }
  }
});
