import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

let session = 'offline';
let refreshes = 0;
let loginAttempts = 0;
let user = { id: 'fixture', role: 'CUSTOMER', firstName: 'Asha', lastName: 'Rao' };
const product = {
  id: 'ring', slug: 'ring', name: 'Silver ring', price: 10, category: 'Rings',
  images: ['/fixture.svg'], variants: [{ id: 'variant', name: 'One', availableQuantity: 1 }],
};

await withBrowser((path, _request, json) => {
  if (path === '/api/account/me') return session === 'signed-in' ? json(user) : json({}, 401);
  if (path === '/api/auth/refresh') {
    refreshes += 1;
    if (session === 'offline') return json({}, 503);
    return json({ session, error: 'No refresh available' }, 401);
  }
  if (path === '/api/auth/login' && ++loginAttempts === 1) return json({ error: 'Invalid email or password' }, 401);
  if (path === '/api/auth/login' || path === '/api/auth/register') {
    session = 'signed-in';
    return json({ user });
  }
  if (path === '/api/account/profile') {
    user = { ...user, firstName: 'Kiran' };
    return json(user);
  }
  if (path === '/api/orders') return json([{
    id: 'unpaid', orderNumber: 'WEIRO-100', status: 'PENDING', totalCents: 2000, createdAt: '2026-01-01',
    paymentExpiresAt: new Date(Date.now() + 60000).toISOString(), inventoryStatus: 'RESERVED',
    payment: { status: 'PENDING' }, items: [{ id: 'item', productName: 'Silver ring', quantity: 2, unitPriceCents: 1000 }],
  }, {
    id: 'shipped', orderNumber: 'WEIRO-101', status: 'SHIPPED', totalCents: 2000, createdAt: '2026-01-02',
    shipment: { status: 'SHIPPED', carrier: 'Fixture carrier', trackingCode: 'TEST-123' }, items: [],
  }]);
  if (path === '/api/wishlist') return json({ items: [{ id: 'saved', product }] });
  if (path === '/api/addresses' || path === '/api/products/ring/reviews' || path === '/api/recently-viewed') return json([]);
  if (path === '/api/products/ring') return json(product);
  return json({ items: [] });
}, async ({ origin, send, run, visible, press, click, until }) => {
  const open = path => send('Page.navigate', { url: origin + path });
  const at = path => until(() => run('location.pathname + location.search + location.hash === ' + JSON.stringify(path)), 'Unexpected destination: ' + path);
  async function fill(selector, value) {
    await run(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  }
  async function credentials() {
    await fill('input[type=email]', 'buyer@example.invalid');
    await fill('input[type=password]', 'fixture-password');
  }

  await open('/account?tab=profile');
  await visible('Unable to check your session');
  await at('/account?tab=profile');
  session = 'guest';
  await press('Retry session check');
  await visible('Welcome back');
  await at('/login');
  assert.equal(await run("document.body.innerText.includes('Your session expired')"), false);
  await credentials();
  const beforeLogin = refreshes;
  await press('Sign in');
  await visible('Invalid email or password');
  assert.equal(refreshes, beforeLogin);
  await press('Sign in');
  await at('/account?tab=profile');
  await visible('Hello, Asha');
  await fill('input[autocomplete="given-name"]', 'Kiran');
  await press('Update profile');
  await visible('Profile updated successfully.');
  await visible('Hello, Kiran');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
  await click('nav[aria-label="Account"] button:nth-child(2)');
  await visible('Awaiting payment');
  assert.equal(await run(`document.querySelector('a[href="/checkout?order=unpaid"]').textContent`), 'Resume checkout');
  await click('summary');
  await visible('Quantity 2');
  await click('article:nth-of-type(2) summary');
  await visible('Tracking number TEST-123');
  await run("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedTracking=text}}})");
  await press('Copy tracking number');
  await visible('Tracking number copied.');
  assert.equal(await run('window.copiedTracking'), 'TEST-123');
  await click('nav[aria-label="Account"] button:nth-child(3)');
  await visible('No saved addresses yet');
  await press('Add address');
  assert.equal(await run(`document.querySelector('input[autocomplete="address-line1"]').labels[0].textContent`), 'Street address');
  assert.ok(await run('document.documentElement.scrollWidth <= document.documentElement.clientWidth'));
  await click('nav[aria-label="Account"] button:nth-child(4)');
  await visible('Silver ring');

  session = 'expired';
  await open('/checkout?order=unpaid');
  await visible('Your session expired');
  await at('/login');
  await credentials();
  await press('Sign in');
  await at('/checkout?order=unpaid');

  session = 'guest';
  await open('/product/ring?from=shop#details');
  await visible('Silver ring');
  await until(() => run('!document.querySelector(\'[aria-label="Add to wishlist"]\')?.disabled'), 'Wishlist action stayed disabled');
  await click('button[aria-label="Add to wishlist"]');
  await at('/login');
  await visible('Create an account');
  await click('a[href="/register"]');
  await visible('Create account');
  await fill('input[autocomplete="given-name"]', 'Kiran');
  await fill('input[autocomplete="family-name"]', 'Rao');
  await credentials();
  await press('Create account');
  await at('/product/ring?from=shop#details');
  await visible('Silver ring');
  console.log('Account journey regression passed.');
});
