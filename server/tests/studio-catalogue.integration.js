import assert from 'node:assert/strict';
import { it } from 'node:test';
import { importCatalogue } from '../prisma/catalogue/import.js';
import { request, readJson, makeCustomer, makeAddress, prisma, add } from './commerce-fixtures.js';

it('publishes the studio catalogue, preserves edits and prices the selected length through checkout', async () => {
  await importCatalogue(prisma);
  const buyer = await makeCustomer();
  const admin = await makeCustomer('ADMIN');
  const call = async (path, method = 'GET', body, status = 200) =>
    readJson(await request(path, { method, body, cookies: [admin.cookie] }), status);
  const rows = await prisma.product.findMany({ where: { id: { startsWith: 'weiro-studio-' } }, include: { category: true } });
  assert.equal(rows.length, 44);
  const full = await call('/products?category=necklaces&sort=price-asc');
  const cards = await call('/products?category=necklaces&sort=price-asc&view=card');
  assert.deepEqual(cards.pagination, full.pagination);
  for (const [index, card] of cards.items.entries()) {
    const original = full.items[index];
    for (const key of ['id','name','slug','price','originalPrice','category','tag','image','availability','reviews','rating']) {
      assert.equal(card[key], original[key]);
    }
    assert.deepEqual(card.variants, original.variants.map(({ id, availableQuantity }) => ({ id, availableQuantity })));
  }
  assert.ok(JSON.stringify(cards).length < JSON.stringify(full).length);
  const images = new Set();
  for (const row of rows) {
    const product = await call('/products/' + row.slug);
    assert.equal(product.category, row.category.name);
    assert.ok(product.variants.every(v => v.availableQuantity > 0 && v.productId === row.id));
    images.add(product.image);
    const photo = await request(product.image.slice(4));
    assert.equal(photo.status, 200);
    const thumb = await request(product.image.slice(4) + '?width=360');
    assert.equal(thumb.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await thumb.arrayBuffer()).toString('ascii', 8, 12), 'WEBP');
    assert.ok((await photo.arrayBuffer()).byteLength > 5000);
  }
  assert.equal(images.size, rows.length);
  const storefront = await call('/storefront');
  for (const [slug, code] of [['earrings', 'W115'], ['rings', 'W118'], ['pendants', 'W143']]) {
    const row = rows.find(item => item.id === 'weiro-studio-' + code);
    const product = await call('/products/' + row.slug);
    assert.equal(storefront.categories.find(category => category.slug === slug)?.image, product.image);
  }
  const gold = await call('/products?category=necklaces&colour=Gold&availability=in-stock&sort=price-asc');
  assert.ok(gold.items.length >= 3);
  assert.ok(gold.items.every(row => row.material.includes('Gold')));
  assert.deepEqual(gold.items.map(row => row.price), gold.items.map(row => row.price).sort((a,b) => a-b));
  assert.ok((await call('/products?collection=gifts')).pagination.total >= 9);
  await call('/products?sort=trending');
  const product = await call('/products/sol-disc-necklace');
  const variant = product.variants.find(row => row.size === '50 cm');
  const cart = await readJson(await add(variant.id, [buyer.cookie]), 201);
  assert.equal(cart.subtotalCents, 279000);
  const quote = await readJson(await request('/checkout/quote', { method: 'POST', cookies: [buyer.cookie], body: {} }));
  assert.equal(quote.subtotalCents, cart.subtotalCents);
  const address = await makeAddress(buyer);
  const order = await readJson(await request('/checkout/confirm', { method: 'POST', cookies: [buyer.cookie],
    body: { addressId: address.id, quoteId: quote.quoteId }, key: crypto.randomUUID() }), 201);
  assert.equal(order.items[0].sku, variant.sku);
  assert.equal(order.items[0].unitPriceCents, 279000);
  const path = '/admin/products/' + product.id;
  const listed = (await call('/admin/products?search=' + variant.sku)).items[0];
  const fields = { ...listed, price: 2500, images: [product.image, '/second.jpg'], isActive: false };
  await call(path, 'PATCH', fields);
  await call('/products/' + product.slug, 'GET', undefined, 404);
  await call(path, 'PATCH', { ...fields, isActive: true });
  assert.equal((await call('/products/' + product.slug)).images.length, 2);
  await call(path + '/variants/' + variant.id, 'PATCH', { ...variant, price: 2800 });
  await call('/admin/inventory/' + variant.id, 'PATCH', { quantity: 2, reason: 'Fixture count' });
  await call(path, 'DELETE');
  assert.deepEqual(await importCatalogue(prisma), { added: 0, skipped: 44 });
  const saved = (await call('/admin/products?search=' + variant.sku)).items[0];
  assert.equal(saved.isActive, false);
  assert.equal(saved.priceCents, 250000);
  const edited = saved.variants.find(row => row.id === variant.id);
  assert.equal(edited.priceCents, 280000);
  assert.equal(edited.inventory.quantity, 7);
  assert.equal(edited.inventory.reserved, 1);
});
