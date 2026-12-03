import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

let quantity = 1;
let otherQuantity = 1;
let rejectNext = false;
let release;
let pending = [];
const requests = [];
const quoteQuantities = [];
const item = (id, count) => ({
  id, quantity: count, sellable: true, available: 5, lineTotalCents: count * 10000,
  product: { name: id, image: '/fixture.svg' }, variant: { name: 'Standard' },
});
const cart = () => ({
  items: [item('Ring', quantity), item('Bracelet', otherQuantity)].filter(row => row.quantity),
  subtotalCents: (quantity + otherQuantity) * 10000,
  totalCents: (quantity + otherQuantity) * 10000,
  shippingCents: 0, shippingMethod: 'STANDARD',
});

await withBrowser(async (path, req, json) => {
  if (path === '/api/account/me') return json({ id: 'fixture', firstName: 'Test' });
  if (path === '/api/addresses' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const address = JSON.parse(body);
    assert.equal(address.line1, '123 Fixture Lane');
    return json({ id: 'new-address', ...address }, 201);
  }
  if (path === '/api/addresses') return json([]);
  if (path === '/api/cart') return json(cart());
  if (path === '/api/checkout/quote') {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (JSON.parse(body).couponCode === 'UNKNOWN') return json({ error: 'Unknown coupon code' }, 400);
    quoteQuantities.push(quantity);
    return json(cart());
  }
  if (path.startsWith('/api/cart/items/')) {
    const id = path.split('/').at(-1);
    let body = '';
    for await (const chunk of req) body += chunk;
    const next = req.method === 'DELETE' ? 0 : JSON.parse(body).quantity;
    requests.push([id, next]);
    pending.push(() => {
      if (rejectNext) {
        rejectNext = false;
        return json({ error: 'Stock changed' }, 409);
      }
      if (id === 'Ring') quantity = next;
      else otherQuantity = next;
      json(cart());
    });
    release = () => pending.shift()?.();
    return;
  }
  return json({});
}, async ({ origin, send, run, visible, click, press, until }) => {
  const canCheckout = () => run("Boolean(document.querySelector('a[href=\"/checkout\"]'))");
  const ringQuantity = () => run("document.querySelector('article button[aria-label=\"Increase\"]').previousElementSibling.textContent");
  await send('Page.navigate', { url: origin + '/cart' });
  await until(canCheckout, 'Checkout link did not appear');
  for (const width of [320, 768, 1440, 1920]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    const layout = await run(`(() => {
      const items = document.querySelector('main section').getBoundingClientRect();
      const summary = document.querySelector('main aside').getBoundingClientRect();
      return {
        startsAligned: Math.abs(items.top - summary.top) < 1,
        stacked: items.bottom < summary.top,
        footerGap: document.querySelector('#footer').getBoundingClientRect().top - Math.max(items.bottom, summary.bottom),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    })()`);
    assert.equal(width <= 760 ? layout.stacked : layout.startsAligned, true, 'Cart alignment at ' + width);
    assert.ok(layout.footerGap >= 30 && layout.overflow <= 1, 'Cart spacing at ' + width);
  }
  await click('article button[aria-label="Increase"]');
  await until(() => requests.length === 1, 'First update did not start');
  assert.equal(await canCheckout(), false);
  await click('article button[aria-label="Increase"]');
  await click('article:nth-of-type(2) button[aria-label="Remove item"]');
  await until(async () => await ringQuantity() === '3', 'Optimistic quantity did not include both clicks');
  assert.deepEqual(requests, [['Ring', 2]]);
  release();
  await until(() => requests.length === 2, 'Second update did not start');
  assert.equal(await ringQuantity(), '3');
  assert.equal(await canCheckout(), false);
  release();
  await until(() => requests.length === 3, 'Removal did not start');
  assert.deepEqual(requests, [['Ring', 2], ['Ring', 3], ['Bracelet', 0]]);
  assert.equal(await canCheckout(), false);
  release();
  await until(canCheckout, 'Checkout did not unlock after the final write');

  rejectNext = true;
  await click('article button[aria-label="Increase"]');
  await until(() => requests.length === 4, 'Rejected update did not start');
  release();
  await visible('Stock changed');
  assert.equal(await canCheckout(), false);
  await press('Reload bag');
  await until(canCheckout, 'Checkout did not unlock after a successful reload');
  assert.equal(await ringQuantity(), '3');
  await click('a[href="/checkout"]');
  await until(() => quoteQuantities.length > 0, 'Checkout did not request a quote');
  assert.ok(quoteQuantities.every(count => count === 3));

  await send('Page.navigate', { url: origin + '/cart' });
  await until(canCheckout, 'Bag did not load again');
  await click('article button[aria-label="Increase"]');
  await until(() => requests.length === 5, 'Update before navigation did not start');
  const quotesBefore = quoteQuantities.length;
  await run("history.pushState(null, '', '/checkout'); dispatchEvent(new PopStateEvent('popstate'))");
  await until(() => run("location.pathname === '/checkout'"), 'Checkout navigation failed');
  assert.equal(quoteQuantities.length, quotesBefore);
  release();
  await until(() => quoteQuantities.includes(4), 'Checkout read the bag before the last write settled');
  await until(() => run("!!document.querySelector('input[name=line1]')"), 'Inline delivery form missing');
  await run(`for (const [name,value] of Object.entries({lastName:'Buyer',line1:'123 Fixture Lane',city:'Fixture',postalCode:'10000',country:'Fixture'})) {
    document.querySelector('input[name="'+name+'"]').value=value;
  }`);
  await press('Save address');
  await visible('123 Fixture Lane');
  assert.equal(await run("document.querySelector('input[name=checkoutAddress]').checked"), true);
  await press('Continue');
  await visible('Choose shipping');
  assert.equal(await run('document.activeElement.textContent'), 'Choose shipping');
  assert.equal(await run(`document.querySelector('[aria-current="step"]').textContent`), '2 Shipping');
  await press('Continue');
  await visible('Review & pay');
  assert.equal(await run('document.activeElement.textContent'), 'Review & pay');
  await click('label[for="checkout-coupon"]');
  assert.equal(await run('document.activeElement.id'), 'checkout-coupon');
  await run(`const coupon=document.activeElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(coupon,'UNKNOWN'); coupon.dispatchEvent(new Event('input',{bubbles:true}));`);
  await press('Apply');
  await visible('Unknown coupon code');
  assert.equal(await run("document.getElementById(document.querySelector('#checkout-coupon').getAttribute('aria-describedby')).textContent"), 'Unknown coupon code');
  await visible('123 Fixture Lane');
  for (const width of [320, 375, 768, 1024, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    const overflow = await run('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 1, 'Checkout review overflow at ' + width + 'px: ' + overflow);
  }
  console.log('Cart regression passed.');
});
