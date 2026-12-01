import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { it } from 'node:test';
import jwt from 'jsonwebtoken';

const url = new URL(process.env.TEST_DATABASE_URL || process.env.LOCAL_VALIDATION_FIXTURE_URL);
if (!/(?:^|[_-])test(?:[_-]|$)/.test(url.pathname.slice(1)) &&
    !(url.href === process.env.LOCAL_VALIDATION_FIXTURE_URL && ['localhost', '127.0.0.1'].includes(url.hostname))) {
  throw new Error('Select a disposable database or explicitly configured local fixture database');
}
process.env.DATABASE_URL = url.href;
process.env.NODE_ENV = 'test';
const { env } = await import('../src/config/env.js');
const { prisma } = await import('../src/utils/prisma.js');
const { default: app } = await import('../src/app.js');

it('rejects invalid catalog, account and admin input and preserves data on conflicts', async () => {
  const id = randomUUID(), categoryId = randomUUID(), slug = randomUUID(), code = randomUUID().toUpperCase();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const token = jwt.sign({ sub: id }, env.accessSecret);
  async function api(path, status, body, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, { method,
      headers: { Origin: env.clientOrigin, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json();
    assert.equal(response.status, status, path + ' expected ' + status + ', got ' + response.status);
    if (status >= 400) assert.doesNotMatch(result.error, /Prisma|SQLSTATE|constraint failed|invocation/);
    return result;
  }
  try {
    await prisma.user.create({ data: { id, role: 'ADMIN', email: id + '@example.invalid', firstName: 'API', lastName: 'Fixture', passwordHash: 'unused' } });
    await prisma.category.create({ data: { id: categoryId, name: 'Validation fixture', slug: categoryId } });
    for (const query of ['page=oops', 'page=2junk', 'limit=0', 'limit=51', 'minPrice=invalid', 'minPrice=20&maxPrice=10', 'search=a&search=b', 'featured=yes']) {
      await api('/products?' + query, 400);
    }
    await api('/auth/login', 400, { email: {}, password: 'fixture' });
    await api('/auth/register', 400, { email: ['invalid'], password: 'fixture123', firstName: 'A', lastName: 'B' });
    await api('/account/profile', 400, { firstName: ['invalid'] }, 'PATCH');
    await api('/addresses', 400, { firstName: 'T', lastName: 'F', postalCode: '1234', country: 'India', city: 'Test', line1: 'Fixture', isDefault: 'false' });
    await api('/checkout/quote', 400, { couponCode: {} });
    const product = { categoryId, name: 'Fixture', slug, price: '19.95', description: 'Fixture', material: 'Silver', style: 'Plain',
      variants: [{ name: 'Size', sku: randomUUID(), quantity: '3' }] };
    await api('/admin/products', 400, { ...product, variants: [null] });
    await api('/admin/products', 400, { ...product, isActive: 'false' });
    await api('/admin/products', 400, { ...product, price: '0' });
    await api('/admin/products', 409, { ...product, categoryId: randomUUID() });
    const created = await api('/admin/products', 201, product);
    assert.equal(created.priceCents, 1995);
    await api('/admin/products', 409, product);
    const variantId = created.variants[0].id;
    await prisma.inventory.update({ where: { variantId }, data: { reserved: 2 } });
    const adjust = (quantity, status) => api('/admin/inventory/' + variantId, status, { quantity, reason: 'Fixture' }, 'PATCH');
    await adjust(false, 400);
    await adjust('-2', 409);
    assert.equal((await adjust('-1', 200)).quantity, 2);
    const coupon = { code, discountType: 'PERCENTAGE', discountValue: '10', maxUses: '' };
    await api('/admin/coupons', 400, { ...coupon, discountValue: 101 });
    await api('/admin/coupons', 400, { ...coupon, expiresAt: 'not a date' });
    assert.equal((await api('/admin/coupons', 201, coupon)).maxUses, null);
    await api('/admin/coupons', 409, coupon);
    assert.equal(await prisma.product.count({ where: { categoryId } }), 1);
    assert.equal(await prisma.address.count({ where: { userId: id } }), 0);
  } finally {
    try {
      await prisma.$transaction([prisma.adminAuditLog.deleteMany({ where: { adminId: id } }), prisma.coupon.deleteMany({ where: { code } }),
        prisma.product.deleteMany({ where: { categoryId } }), prisma.category.deleteMany({ where: { id: categoryId } }), prisma.user.deleteMany({ where: { id } })]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
    }
  }
});
