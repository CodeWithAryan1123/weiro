import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { makeCustomer, makeVariant, prisma, readJson, request } from './commerce-fixtures.js';

it('rolls back catalog and marketing writes when audit insertion fails and exposes committed history', async () => {
  const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
  const original = await prisma.product.findUniqueOrThrow({ where: { id: variant.productId } });
  const banner = await prisma.banner.create({ data: { title: 'Existing banner', imageUrl: '/test.svg' } });
  const id = randomUUID();
  const productPath = '/admin/products/' + original.id;
  const bannerPath = '/admin/banners/' + banner.id;
  const { categoryId, slug, description, material, style } = original;
  const edit = { name: 'Edited ring', price: 25, categoryId, slug, description, material, style, fitNotes: 'Band width: 4 mm.', images: ['/ring-front.svg', '/ring-side.svg'] };
  const create = { ...edit, slug: id, images: ['/fixture.svg'], variants: [{ name: 'One', sku: id, quantity: 4 }] };
  const coupon = { code: id.toUpperCase(), discountType: 'FIXED', discountValue: 10 };
  const newBanner = { title: id, imageUrl: '/new.svg' };
  const call = (path, method, body, status, actor = admin) =>
    request(path, { method, body, cookies: [actor.cookie] }).then(response => readJson(response, status));
  const changes = [
    ['/admin/products', 'POST', create, 201],
    [productPath, 'PATCH', edit, 200],
    [productPath, 'DELETE', undefined, 200],
    ['/admin/coupons', 'POST', coupon, 201],
    ['/admin/banners', 'POST', newBanner, 201],
    [bannerPath, 'DELETE', undefined, 200],
  ];

  // An unvalidated constraint rejects new audit entries in this disposable database.
  await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" ADD CONSTRAINT fixture_audit_unavailable CHECK (false) NOT VALID`;
  try {
    for (const [path, method, body] of changes) await call(path, method, body, 500);
  } finally {
    await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" DROP CONSTRAINT fixture_audit_unavailable`;
  }
  assert.equal(await prisma.product.count({ where: { slug: id } }), 0);
  assert.equal(await prisma.productVariant.count({ where: { sku: id } }), 0);
  assert.equal(await prisma.productImage.count({ where: { productId: original.id } }), 0);
  const unchanged = await prisma.product.findUniqueOrThrow({ where: { id: original.id } });
  assert.deepEqual([unchanged.name, unchanged.priceCents, unchanged.isActive], [original.name, original.priceCents, true]);
  assert.equal(await prisma.coupon.count({ where: { code: coupon.code } }), 0);
  assert.equal(await prisma.banner.count({ where: { title: id } }), 0);
  assert.equal((await prisma.banner.findUniqueOrThrow({ where: { id: banner.id } })).isActive, true);
  assert.equal(await prisma.adminAuditLog.count({ where: { adminId: admin.user.id } }), 0);

  for (const args of changes) await call(...args);
  const saved = await prisma.product.findUniqueOrThrow({ where: { id: original.id }, include: { images: { orderBy: { sortOrder: 'asc' } } } });
  assert.equal(saved.fitNotes, edit.fitNotes);
  assert.deepEqual(saved.images.map(image => image.url), edit.images);
  const page = await call('/admin/audit?' + new URLSearchParams({ search: admin.user.email, limit: 2, page: 2 }), 'GET', undefined, 200);
  assert.equal(page.pagination.total, 6);
  assert.equal(page.items.length, 2);
  assert.ok(page.items.every(entry => entry.admin.email === admin.user.email && !('ipAddress' in entry)));
  const productAudit = await call('/admin/audit?' + new URLSearchParams({ entityType: 'Product', search: original.id }), 'GET', undefined, 200);
  assert.equal(productAudit.pagination.total, 2);
  const updated = productAudit.items.find(entry => entry.action === 'PRODUCT_UPDATED');
  assert.equal(JSON.parse(updated.previousValue).name, original.name);
  assert.equal(JSON.parse(updated.newValue).name, edit.name);
  await call('/admin/audit?entityType=invalid', 'GET', undefined, 400);
  await call('/admin/audit', 'GET', undefined, 403, customer);
});
