import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { makeAddress, makeCustomer, makeVariant, prisma, readCookie, readJson, request } from './commerce-fixtures.js';

it('authorizes admin operations after shared sign-in and audits variant and coupon edits', async () => {
  const [admin, customer, variant, other] = await Promise.all([
    makeCustomer('ADMIN'), makeCustomer(), makeVariant(), makeVariant(),
  ]);
  const credentials = email => ({ email, password: 'integration-test-password' });
  const customerLogin = await request('/auth/login', { method: 'POST', body: credentials(customer.user.email) });
  assert.equal((await readJson(customerLogin)).user.role, 'CUSTOMER');
  await readJson(await request('/admin/overview', { cookies: [readCookie(customerLogin, 'weiro_access')] }), 403);
  const login = await request('/auth/login', { method: 'POST', body: credentials(admin.user.email) });
  assert.equal((await readJson(login)).user.role, 'ADMIN');
  const cookies = [readCookie(login, 'weiro_access')];
  const call = (path, method, body, status = 200) => request(path, { method, body, cookies }).then(response => readJson(response, status));
  const updates = { sku: variant.sku, name: 'Wide band', size: '18 mm', price: '25.50' };
  await call('/admin/products/' + other.productId + '/variants/' + variant.id, 'PATCH', updates, 404);
  const revised = await call('/admin/products/' + variant.productId + '/variants/' + variant.id, 'PATCH', updates);
  assert.equal(revised.priceCents, 2550);
  assert.equal(revised.size, '18 mm');

  const code = randomUUID().toUpperCase();
  const coupon = await call('/admin/coupons', 'POST', { code, discountType: 'PERCENTAGE', discountValue: 10 }, 201);
  const edited = await call('/admin/coupons/' + coupon.id, 'PATCH', { discountValue: 12, isActive: false, maxUses: 2 });
  assert.equal(edited.isActive, false);
  assert.equal(edited.discountValue, 12);
  assert.equal(edited.code, code);
  for (const [search, action] of [[coupon.id, 'COUPON_UPDATED'], [variant.productId, 'VARIANT_UPDATED']]) {
    const response = await call('/admin/audit?search=' + search, 'GET');
    assert.ok(response.items.some(row => row.action === action));
  }
  await call('/admin/overview?range=7', 'GET');
  await call('/admin/overview?range=invalid', 'GET', undefined, 400);
});

it('connects admin catalogue, inventory, customer history, returns, notifications and audit filters', async () => {
  const [admin, buyer, other] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeCustomer()]);
  const address = await makeAddress(buyer);
  const slug = 'ops-' + randomUUID();
  const call = (path, method = 'GET', body, status = 200, actor = admin) =>
    request(path, { method, body, cookies: [actor.cookie] }).then(response => readJson(response, status));
  const category = await call('/admin/taxonomy/category', 'POST', { name: 'Operations fixture', slug }, 201);
  const collection = await call('/admin/taxonomy/collection', 'POST', { name: 'Operations collection', slug }, 201);
  const productInput = { name: slug, slug, categoryId: category.id, collectionIds: [collection.id],
    material: 'Silver', description: 'Fixture', style: 'Plain', price: 75, isActive: false };
  const product = await call('/admin/products', 'POST', productInput, 201);
  const variants = '/admin/products/' + product.id + '/variants';
  await call(variants, 'POST', { name: 'One', sku: slug, price: 0 }, 400);
  const variant = await call(variants, 'POST', { name: 'One', sku: slug, quantity: 3 }, 201);
  const inventory = '/admin/inventory/' + variant.id;
  await call(inventory, 'PATCH', { quantity: 0, lowStockAt: 3, reason: 'Set restock threshold' });
  const adjustments = await Promise.all([1, 2].map(() => request(inventory, {
    method: 'PATCH', cookies: [admin.cookie], body: { quantity: -2, reason: 'Cycle count' },
  })));
  assert.deepEqual(adjustments.map(response => response.status).sort(), [200, 409]);
  assert.equal((await call(inventory + '/movements?search=cycle')).pagination.total, 1);
  assert.equal((await call('/admin/products?status=Archived&search=' + slug)).pagination.total, 1);
  await call('/products/' + slug, 'GET', undefined, 404);
  const activeProduct = { ...productInput, isActive: true };
  await call('/admin/products/' + product.id, 'PATCH', activeProduct);
  assert.equal((await call('/products/' + slug)).variants[0].id, variant.id);
  assert.equal((await call('/collections')).find(row => row.id === collection.id)._count.products, 1);
  assert.equal((await call('/admin/inventory?status=Low+stock&search=' + slug + '&direction=asc')).items[0].quantity, 1);

  const order = await prisma.order.create({ data: { orderNumber: slug, status: 'DELIVERED', userId: buyer.user.id,
    totalCents: 7500, subtotalCents: 7500, shippingAddressId: address.id,
    items: { create: { productId: product.id, variantId: variant.id, productName: slug, sku: slug, unitPriceCents: 7500, quantity: 1 } },
  }, include: { items: true } });
  await prisma.returnRequest.create({ data: { orderId: order.id, orderItemId: order.items[0].id, userId: buyer.user.id, reason: 'Fixture return' } });
  assert.equal((await call('/admin/returns?status=REQUESTED&search=' + slug)).items[0].maximumCents, 7500);
  assert.equal((await call('/admin/orders?customerId=' + buyer.user.id)).items[0].id, order.id);
  assert.equal((await call('/admin/orders?customerId=' + other.user.id + '&search=' + slug)).pagination.total, 0);
  assert.equal((await call('/admin/orders/' + order.id)).items[0].unitPriceCents, 7500);
  await call('/admin/orders/' + order.id, 'GET', undefined, 403, buyer);

  const queue = await call('/admin/returns?status=REQUESTED&search=' + slug);
  const returnPath = '/admin/orders/' + order.id + '/returns/' + queue.items[0].id;
  await call(returnPath, 'PATCH', { status: 'REJECTED' });
  await call(returnPath, 'PATCH', { status: 'APPROVED' }, 409);
  assert.equal((await call('/admin/returns?status=REJECTED&search=' + slug)).pagination.total, 1);
  assert.equal((await call('/admin/inventory?search=' + slug)).items[0].quantity, 1);
  const subscription = { email: slug + '@example.invalid' };
  await call('/newsletter', 'POST', subscription, 201, buyer);
  await call('/newsletter', 'POST', { email: subscription.email.toUpperCase() }, 201, buyer);
  assert.equal((await call('/admin/newsletter?search=' + slug)).pagination.total, 1);

  const review = await prisma.review.create({ data: { userId: buyer.user.id, productId: product.id, rating: 5,
    title: slug, body: 'Fixture review', isApproved: false } });
  assert.equal((await call('/admin/reviews?status=Pending&search=' + slug)).items[0].id, review.id);
  const reviewsUrl = '/products/' + slug + '/reviews';
  assert.equal((await call(reviewsUrl)).some(row => row.id === review.id), false);
  await call('/admin/reviews/' + review.id, 'PATCH', { isApproved: true });
  assert.equal((await call('/admin/reviews?status=Published&search=' + slug)).items[0].id, review.id);
  assert.equal((await call(reviewsUrl)).some(row => row.id === review.id), true);
  await call('/admin/reviews/' + review.id, 'PATCH', { isApproved: false });
  assert.equal((await call(reviewsUrl)).some(row => row.id === review.id), false);

  const alerts = await call('/admin/notifications');
  assert.ok(alerts.orders && alerts.returns && alerts.reviews && alerts.lowStock);
  await call('/admin/notifications/read', 'POST', { through: alerts.snapshot });
  assert.equal((await call('/admin/notifications')).orders, 0);
  await prisma.user.update({ where: { id: other.user.id }, data: { role: 'ADMIN' } });
  const audit = await call('/admin/audit?' + new URLSearchParams({ actor: admin.user.email, action: 'INVENTORY_ADJUSTED', entityType: 'Inventory' }));
  assert.equal(audit.pagination.total, 2);
  assert.equal((await call('/admin/audit?entityType=User&search=' + other.user.id)).items[0].action, 'ROLE_CHANGED');
  await call('/admin/audit?from=2026-02-30', 'GET', undefined, 400);
  await call('/admin/products/' + product.id, 'DELETE');
});

it('stores JPEG photos and synchronizes draft, published, edited and archived homepage banners', async () => {
  const [admin, buyer] = await Promise.all([makeCustomer('ADMIN'), makeCustomer()]);
  const upload = cookie => request('/admin/images', { method: 'POST', cookies: [cookie],
    extraHeaders: { 'Content-Type': 'image/jpeg' }, rawBody: photo });
  const photo = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
  await readJson(await upload(buyer.cookie), 403);
  const { url } = await readJson(await upload(admin.cookie), 201);
  assert.equal((await readJson(await upload(admin.cookie), 201)).url, url);
  const media = await request(url.replace(/^\/api/, ''));
  assert.equal(media.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await media.arrayBuffer()), photo);
  const fallback = await request(url.slice(4) + '?width=360');
  assert.equal(fallback.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), photo);

  const call = (path, method = 'GET', body, status = 200) =>
    request(path, { method, body, cookies: [admin.cookie] }).then(response => readJson(response, status));
  const title = randomUUID();
  const body = { title, imageUrl: url, href: '/shop', sortOrder: -2147483648, isActive: false };
  const banner = await call('/admin/banners', 'POST', body, 201);
  assert.notEqual((await call('/storefront')).banner?.title, title);
  const path = '/admin/banners/' + banner.id;
  await call(path, 'PATCH', { isActive: true, title: title + '-live' });
  assert.equal((await call('/storefront')).banner.title, title + '-live');
  await call(path, 'DELETE');
  assert.notEqual((await call('/storefront')).banner?.title, title + '-live');
});
