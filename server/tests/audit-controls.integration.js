import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { prisma, makeCustomer, makeVariant, request, readJson } from './commerce-fixtures.js';

it('shares request limits between workers, publishes reviewed content, and revokes changed credentials', async () => {
  const { SharedRequestLimits } = await import('../src/services/request-limit.service.js');
  const scope = randomUUID();
  const stores = [new SharedRequestLimits(scope), new SharedRequestLimits(scope)];
  stores.forEach(store => store.init({ windowMs: 60000 }));
  const rows = await Promise.all(stores.map(store => store.increment('fixture-client')));
  assert.deepEqual(rows.map(row => row.totalHits).sort(), [1, 2]);
  await stores[0].resetKey('fixture-client');
  assert.equal((await stores[1].increment('fixture-client')).totalHits, 1);
  const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
  const review = await prisma.review.create({ data: { productId: variant.productId, userId: customer.user.id, body: scope, rating: 4 } });
  const path = '/admin/reviews/' + review.id;
  await readJson(await request(path, { method: 'PATCH', cookies: [customer.cookie], body: { isApproved: true } }), 403);
  await readJson(await request(path, { method: 'PATCH', cookies: [admin.cookie], body: { isApproved: true } }));
  const published = await readJson(await request('/products/' + variant.sku + '/reviews'));
  assert.ok(published.some(row => row.id === review.id));
  assert.equal(await prisma.adminAuditLog.count({ where: { entityId: review.id } }), 1);
  await readJson(await request('/account/change-password', { method: 'POST', cookies: [customer.cookie],
    body: { currentPassword: 'integration-test-password', newPassword: randomUUID() } }));
  await readJson(await request('/account/me', { cookies: [customer.cookie] }), 401);
});
