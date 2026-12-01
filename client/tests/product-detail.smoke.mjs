import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser } from './browser-fixture.mjs';

let saved = true;
let holdReviews = true;
let delayedReviews = [];
let unavailableWishlist = true;
const portrait = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="silver"/></svg>');
const cartWrites = [];
const product = slug => ({
  id: slug, slug, name: slug + ' ring', category: 'Rings', description: slug,
  price: 100, images: [portrait, '/second.svg'], rating: 5, availability: 'In stock',
  variants: [{ id: slug, name: 'Small', availableQuantity: 3 }, { id: slug + '-large', name: 'Large', priceCents: 15000, availableQuantity: 3 }],
});
const review = slug => [{ id: slug, rating: 5, body: slug + ' review', createdAt: '2025-01-01' }];
await withBrowser(async (path, req, json) => {
  if (path === '/api/account/me') return json({ id: 'fixture', firstName: 'Test' });
  if (path === '/api/wishlist') {
    if (unavailableWishlist) return json({}, 503);
    return json({ items: saved ? [{ productId: 'beta' }] : [] });
  }
  if (path === '/api/wishlist/items' && req.method === 'POST') {
    saved = !saved;
    return json({ productId: 'beta', saved }, saved ? 201 : 200);
  }
  if (path === '/api/cart/items') {
    let body = '';
    for await (const chunk of req) body += chunk;
    cartWrites.push(JSON.parse(body));
    return json({ items: [{ quantity: 2 }] });
  }
  if (path === '/api/products/alpha/reviews' && holdReviews) {
    delayedReviews.push(() => json(review('alpha')));
    return;
  }
  if (path.startsWith('/api/products/')) {
    const [, , , slug, section] = path.split('/');
    if (slug === 'missing') return json({}, 404);
    return json(section === 'reviews' ? review(slug) : product(slug));
  }
  if (path === '/api/recently-viewed' && req.method === 'GET') {
    return json([{ id: 'beta', product: { ...product('beta'), priceCents: 10000 } }]);
  }
  return json({});
}, async ({ origin, send, run, visible, click, press, until }) => {
  await send('Page.navigate', { url: origin + '/product/missing' });
  await visible('Piece unavailable');
  await run("history.pushState(null, '', '/product/alpha'); dispatchEvent(new PopStateEvent('popstate'))");
  await visible('alpha ring');
  await until(() => delayedReviews.length, 'Alpha review request did not start');
  await click('button[aria-label="Increase quantity"]');
  await click('button img[alt="alpha ring view 2"]');
  await run(`(() => {
    const field = document.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'Unsent draft');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await until(() => run("Boolean(document.querySelector('a[href=\"/product/beta\"]'))"), 'Missing client-side product link');
  await click('a[href="/product/beta"]');
  await until(() => run("document.querySelector('h1')?.textContent === 'beta ring'"), 'Beta product never loaded');
  await visible('beta review');
  await visible('Unable to load wishlist status');
  unavailableWishlist = false;
  await press('Retry wishlist');
  await until(() => run("document.querySelector('[aria-label=\"Remove from wishlist\"]')?.getAttribute('aria-pressed') === 'true'"), 'Saved status did not load');
  holdReviews = false;
  delayedReviews.forEach(release => release());
  await delay(150);
  assert.equal(await run("document.body.innerText.includes('alpha review')"), false);
  assert.equal(await run("document.querySelector('textarea').value"), '');
  assert.equal(await run("document.querySelector('img[alt=\"beta ring\"]').getAttribute('src')"), portrait);
  for (const width of [1440, 320]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await until(() => run(`document.querySelector('img[alt="beta ring"]').naturalHeight === 900`), 'Missing portrait photo');
    assert.ok(await run(`(() => {
      const photo = document.querySelector('img[alt="beta ring"]');
      const frame = photo.parentElement.getBoundingClientRect();
      const bounds = photo.getBoundingClientRect();
      return getComputedStyle(photo).objectFit === 'contain' &&
        bounds.top >= frame.top && bounds.bottom <= frame.bottom &&
        bounds.left >= frame.left && bounds.right <= frame.right;
    })()`), 'Portrait photo clipped at width ' + width);
  }
  assert.equal(await run("document.querySelector('[aria-label=\"Increase quantity\"]').previousElementSibling.textContent"), '1');
  await click('button[aria-label="Remove from wishlist"]');
  await until(() => run("document.querySelector('[aria-label=\"Add to wishlist\"]')?.getAttribute('aria-pressed') === 'false'"), 'Removal was not reflected');
  await send('Page.reload');
  await visible('beta review');
  await until(() => run("document.querySelector('[aria-label=\"Add to wishlist\"]')?.getAttribute('aria-pressed') === 'false'"), 'Removed state did not survive reload');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
  await press('Large');
  await visible('₹150');
  await click('button[aria-label="Increase quantity"]');
  await press('Add to bag');
  await visible('Added to your bag');
  assert.deepEqual(cartWrites, [{ variantId: 'beta-large', quantity: 2 }]);
  assert.ok(await run("!!document.querySelector('main [role=status] a[href=\"/cart\"]')"));
  assert.equal(await run('document.documentElement.scrollWidth'), await run('document.documentElement.clientWidth'));
  console.log('Product detail regression passed.');
});
