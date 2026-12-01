import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { it } from 'node:test';
import bcrypt from 'bcryptjs';

const target = process.env.TEST_DATABASE_URL || process.env.LOCAL_CATALOG_FIXTURE_URL;
if (!target) throw new Error('Set TEST_DATABASE_URL or LOCAL_CATALOG_FIXTURE_URL for the catalog fixtures');
const database = new URL(target);
if (!/(?:^|[_-])test(?:[_-]|$)/.test(database.pathname.slice(1)) &&
    !(process.env.LOCAL_CATALOG_FIXTURE_URL === target && ['localhost', '127.0.0.1'].includes(database.hostname))) {
  throw new Error('Catalog fixtures require a test database or an explicitly selected loopback database');
}
Object.assign(process.env, { DATABASE_URL: target, NODE_ENV: 'test', COOKIE_SECURE: 'false',
  RAZORPAY_KEY_ID: 'fixture', RAZORPAY_KEY_SECRET: 'fixture', RAZORPAY_WEBHOOK_SECRET: 'fixture' });

it('enforces catalog publication across public reads, bags, new orders and payment resumption', async () => {
  const { default: app } = await import('../src/app.js');
  const { env } = await import('../src/config/env.js');
  const { prisma } = await import('../src/utils/prisma.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}/api`;
  const adminId = randomUUID(), buyerId = randomUUID(), catId = randomUUID(), productId = randomUUID();
  const guestCarts = [];
  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 4);

  async function api(path, status, { method, body, cookie } = {}) {
    const response = await fetch(root + path, { method: method || (body ? 'POST' : 'GET'),
      headers: { Origin: env.clientOrigin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body && JSON.stringify(body) });
    const data = await response.json();
    assert.equal(response.status, status, `${path}: ${data.error || response.status}`);
    return { data, cookie: response.headers.getSetCookie()[0]?.split(';')[0] };
  }
  async function login(id, role) {
    const email = id + '@example.invalid';
    await prisma.user.create({ data: { id, email, passwordHash, firstName: 'Catalog', lastName: 'Fixture', role } });
    return (await api('/auth/login', 200, { body: { email, password } })).cookie;
  }

  try {
    const admin = await login(adminId, 'ADMIN');
    const buyer = await login(buyerId, 'CUSTOMER');
    await prisma.category.create({ data: { id: catId, name: 'Catalog fixture', slug: catId } });
    await prisma.product.create({ data: { id: productId, slug: productId, categoryId: catId,
      name: 'Archive fixture', description: 'Fixture', material: 'Silver', style: 'Plain', priceCents: 100000 } });
    const variant = await prisma.productVariant.create({ data: { productId, name: 'Original', sku: randomUUID() } });
    const inventory = await prisma.inventory.create({ data: { productId, variantId: variant.id, quantity: 10 } });
    const address = await prisma.address.create({ data: { userId: buyerId, firstName: 'A', lastName: 'B',
      line1: 'Fixture', city: 'Mumbai', country: 'India', postalCode: '400001' } });
    const item = { variantId: variant.id, quantity: 1 };
    const checkout = { addressId: address.id };
    const direct = { ...checkout, items: [item] };
    const detail = '/products/' + productId;
    assert.equal((await api(detail, 200)).data.variants[0].id, variant.id);
    const wishlistItem = { cookie: buyer, body: { productId } };
    assert.equal((await api('/wishlist/items', 201, wishlistItem)).data.saved, true);
    assert.deepEqual((await api('/wishlist', 200, { cookie: buyer })).data.items.map((item) => item.productId), [productId]);
    assert.equal((await api('/wishlist/items', 200, wishlistItem)).data.saved, false);
    assert.deepEqual((await api('/wishlist', 200, { cookie: buyer })).data.items, []);
    const prior = (await api('/orders', 201, { cookie: buyer, body: direct })).data;
    await prisma.payment.update({ where: { orderId: prior.id }, data: { razorpayOrderId: randomUUID() } });
    const bag = (await api('/cart/items', 201, { cookie: buyer, body: item })).data;
    const guest = await api('/cart/items', 201, { body: item });
    guestCarts.push(guest.data.id);
    const line = '/cart/items/' + bag.items[0].id;

    async function verifyBlocked() {
      for (const suffix of ['', '/reviews', '/recommendations']) await api(detail + suffix, 404);
      assert.equal((await api('/products?category=' + catId, 200)).data.pagination.total, 0);
      await api('/cart/items', 404, { cookie: buyer, body: item });
      await api(line, 409, { method: 'PATCH', cookie: buyer, body: { quantity: 2 } });
      await api('/checkout', 409, { cookie: buyer, body: checkout });
      await api('/orders', 409, { cookie: buyer, body: direct });
      await api('/payments/order', 409, { cookie: buyer, body: { orderId: prior.id } });
      const stale = (await api('/cart', 200, { cookie: buyer })).data.items[0];
      assert.equal(stale.sellable, false);
      assert.equal(stale.available, 0);
      assert.equal(await prisma.order.count({ where: { userId: buyerId } }), 1);
      assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { id: inventory.id } })).reserved, 1);
    }

    await prisma.productVariant.update({ where: { id: variant.id }, data: { isActive: false } });
    await verifyBlocked();
    const sibling = await prisma.productVariant.create({ data: { productId, name: 'Alternate', sku: randomUUID() } });
    assert.deepEqual((await api(detail, 200)).data.variants.map((v) => v.id), [sibling.id]);
    await prisma.productVariant.update({ where: { id: variant.id }, data: { isActive: true } });
    await api('/admin/products/' + productId, 200, { cookie: admin, method: 'DELETE' });
    await verifyBlocked();
    const merged = (await api('/cart', 200, { cookie: buyer + '; ' + guest.cookie })).data;
    assert.equal(merged.items[0].quantity, 1);
    assert.deepEqual((await api('/orders/' + prior.id, 200, { cookie: buyer })).data.items, prior.items);
    assert.equal((await api(line, 200, { method: 'DELETE', cookie: buyer })).data.items.length, 0);
  } finally {
    try {
      await prisma.$transaction([
        prisma.adminAuditLog.deleteMany({ where: { adminId } }),
        prisma.order.deleteMany({ where: { userId: buyerId } }),
        prisma.cart.deleteMany({ where: { id: { in: guestCarts } } }),
        prisma.user.deleteMany({ where: { id: { in: [adminId, buyerId] } } }),
        prisma.product.deleteMany({ where: { id: productId } }),
        prisma.category.deleteMany({ where: { id: catId } }),
      ]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
    }
  }
});

it('keeps editorial flags, curated memberships and captured unit rankings independent', async () => {
  const { listProducts } = await import('../src/services/product.service.js');
  const { shopQuery } = await import('../../client/src/services/shopQuery.js');
  const { prisma } = await import('../src/utils/prisma.js');
  const category = randomUUID(), collection = randomUUID(), userId = randomUUID();
  try {
    await prisma.category.create({ data: { id: category, name: 'Merchandising fixture', slug: category } });
    await prisma.collection.create({ data: { id: collection, slug: collection, name: 'Merchandising fixture' } });
    await prisma.user.create({ data: { id: userId, email: userId + '@example.invalid', passwordHash: 'fixture', firstName: 'Sale', lastName: 'Fixture' } });
    const address = await prisma.address.create({ data: { userId, firstName: 'Sale', lastName: 'Fixture', line1: 'Fixture', city: 'Mumbai', country: 'India', postalCode: '400001' } });
    async function product(flags) {
      return prisma.product.create({ data: { slug: randomUUID(), categoryId: category, name: 'Fixture', description: 'Fixture',
        material: 'Silver', style: 'Plain', priceCents: 10000, variants: { create: { name: 'Size', sku: randomUUID() } }, ...flags }, include: { variants: true } });
    }
    const featured = await product({ isFeatured: true });
    const arrival = await product({ isNewArrival: true });
    const curated = await product({ collections: { create: { collectionId: collection } } });
    const archived = await product({ isActive: false, isFeatured: true });
    async function sale(p, quantity, status) {
      const totalCents = p.priceCents * quantity;
      await prisma.order.create({ data: { userId, orderNumber: randomUUID(), shippingAddressId: address.id,
        subtotalCents: totalCents, totalCents, payment: { create: { provider: 'fixture', amountCents: totalCents,
          status, razorpayPaymentId: status === 'PENDING' ? null : randomUUID() } },
        items: { create: { productId: p.id, variantId: p.variants[0].id, productName: p.name, sku: p.variants[0].sku, unitPriceCents: p.priceCents, quantity } } } });
    }
    await sale(arrival, 3, 'PAID');
    await sale(curated, 1, 'PAID');
    await sale(featured, 10, 'PENDING');
    await sale(featured, 8, 'REFUNDED');
    await sale(archived, 15, 'PAID');
    const list = (pathname, params = '', slug, extra = {}) => listProducts({
      ...shopQuery({ pathname, collection: slug, params: new URLSearchParams(params) }), category, ...extra,
    });
    const ids = (page) => page.items.map((p) => p.id);
    assert.deepEqual(ids(await list('/featured')), [featured.id]);
    assert.deepEqual(ids(await list('/new-arrivals')), [arrival.id]);
    assert.deepEqual(ids(await list('/collections/' + collection, '', collection)), [curated.id]);
    assert.deepEqual(shopQuery({ pathname: '/collections/featured', collection: 'featured', params: new URLSearchParams() }), { collection: 'featured', page: '1' });
    const top = await list('/best-sellers', '', undefined, { limit: '1' });
    assert.deepEqual(ids(top), [arrival.id]);
    assert.deepEqual(top.pagination, { total: 2, page: 1, pages: 2, limit: 1 });
    assert.deepEqual(ids(await list('/best-sellers', 'page=2', undefined, { limit: '1' })), [curated.id]);
    assert.deepEqual(ids(await list('/best-sellers', 'rating=4.8')), []);
    assert.equal((await list('/shop', 'sort=Best+selling')).items[0].id, arrival.id);
  } finally {
    await prisma.$transaction([
      prisma.order.deleteMany({ where: { userId } }), prisma.user.deleteMany({ where: { id: userId } }),
      prisma.product.deleteMany({ where: { categoryId: category } }), prisma.collection.deleteMany({ where: { id: collection } }),
      prisma.category.deleteMany({ where: { id: category } }),
    ]);
    await prisma.$disconnect();
  }
});


it('filters and sorts the whole catalog before slicing a twelve-item page', async () => {
  const { default: app } = await import('../src/app.js');
  const { prisma } = await import('../src/utils/prisma.js');
  const { shopQuery, correctedPageParams } = await import('../../client/src/services/shopQuery.js');
  const categoryId = randomUUID();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function browse(search) {
    const params = new URLSearchParams(search);
    const query = shopQuery({ pathname: '/shop', category: categoryId, params });
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/products?' + new URLSearchParams(query));
    assert.equal(response.status, 200);
    return response.json();
  }
  try {
    await prisma.category.create({ data: { id: categoryId, name: 'Pagination fixture', slug: categoryId } });
    const ids = [];
    for (let i = 0; i < 15; i++) {
      const id = categoryId + '-' + String(i).padStart(2, '0');
      ids.push(id);
      await prisma.product.create({ data: { id, slug: id, name: 'Page test', categoryId, description: 'Fixture',
        material: i === 14 ? 'Recycled Silver' : 'Sterling Silver', style: 'Plain', priceCents: i === 14 ? 20000 : 10000,
        createdAt: new Date(Date.UTC(2025, 0, i + 1)), variants: { create: { name: 'Size', sku: id } } } });
    }
    const price = 'sort=Price+low+to+high';
    const first = await browse(price);
    const second = await browse(price + '&page=2');
    assert.deepEqual(first.pagination, { total: 15, page: 1, pages: 2, limit: 12 });
    assert.deepEqual(first.items.concat(second.items).map((p) => p.id), ids);
    assert.equal((await browse('sort=Newest')).items[0].id, ids[14]);
    assert.equal((await browse('sort=Price+high+to+low')).items[0].id, ids[14]);
    const filter = 'material=Recycled+Silver';
    const match = await browse(filter);
    assert.deepEqual(match.items.map((p) => p.id), [ids[14]]);
    assert.equal(match.pagination.total, 1);
    const stale = new URLSearchParams(filter + '&page=8');
    const corrected = correctedPageParams(stale, (await browse(stale)).pagination);
    assert.equal(corrected.get('material'), 'Recycled Silver');
    assert.equal(corrected.has('page'), false);
    assert.deepEqual((await browse(corrected)).items.map((p) => p.id), [ids[14]]);
    assert.equal((await browse('page=2junk')).pagination.page, 1);
    assert.equal(correctedPageParams(new URLSearchParams('page=2'), second.pagination), null);
  } finally {
    try {
      await prisma.$transaction([prisma.product.deleteMany({ where: { categoryId } }),
        prisma.category.deleteMany({ where: { id: categoryId } })]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
    }
  }
});



it('publishes current merchandising and keeps listing, detail and filters consistent as stock is reserved', async () => {
  const { default: app } = await import('../src/app.js');
  const { prisma } = await import('../src/utils/prisma.js');
  const id = randomUUID();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function get(path) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path);
    assert.equal(response.status, 200);
    return response.json();
  }
  try {
    await prisma.category.create({ data: { id, slug: id, name: 'Storefront fixture' } });
    await prisma.product.create({ data: { id, slug: id, name: 'Fixture', description: 'Sample', priceCents: 500,
      categoryId: id, material: 'Silver', style: 'Plain', images: { create: { url: '/fixture.png' } },
      variants: { create: [{ id, name: 'Small', sku: id }, { id: id + '-m', name: 'Medium', sku: id + '-m' }] } } });
    await prisma.inventory.createMany({ data: [
      { productId: id, variantId: id, quantity: 3, reserved: 3 },
      { productId: id, variantId: id + '-m', quantity: 4, reserved: 2 },
    ] });
    const list = '/products?category=' + id;
    for (const product of [(await get(list)).items[0], await get('/products/' + id)]) {
      assert.equal(product.availability, 'In stock');
      assert.deepEqual(product.variants.filter(v => v.availableQuantity > 0).map(v => [v.id, v.availableQuantity]), [[id + '-m', 2]]);
      assert.equal(product.variants.find(v => v.id === id).availableQuantity, 0);
    }
    assert.equal((await get(list + '&availability=low-stock')).pagination.total, 1);
    await prisma.inventory.update({ where: { variantId: id + '-m' }, data: { reserved: 4 } });
    assert.equal((await get(list + '&availability=in-stock')).pagination.total, 0);
    assert.equal((await get('/products/' + id)).availability, 'Out of stock');
    const initial = await get('/storefront');
    assert.deepEqual(initial.categories.find(c => c.slug === id), { name: 'Storefront fixture', slug: id, image: '/fixture.png' });
    await prisma.banner.create({ data: { id, title: id, imageUrl: '/fixture.png', sortOrder: -2147483648 } });
    assert.equal((await get('/storefront')).banner.title, id);
    for (const changes of [{ endsAt: new Date(0) }, { endsAt: null, startsAt: new Date('2099-01-01') }, { startsAt: null, isActive: false }]) {
      await prisma.banner.update({ where: { id }, data: changes });
      assert.deepEqual((await get('/storefront')).banner, initial.banner);
    }
    await prisma.product.update({ where: { id }, data: { isActive: false } });
    assert.equal((await get('/storefront')).categories.some(c => c.slug === id), false);
  } finally {
    try {
      await prisma.$transaction([prisma.banner.deleteMany({ where: { id } }), prisma.product.deleteMany({ where: { id } }),
        prisma.category.deleteMany({ where: { id } })]);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await prisma.$disconnect();
    }
  }
});
