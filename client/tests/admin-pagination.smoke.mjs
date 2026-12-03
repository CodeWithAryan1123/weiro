import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

const requests = [];
const auditFilters = [];
const fulfillmentCalls = [];
const bannerWrites = [];
let unreadOrders = 2;
const banner = { id: 'banner-1', title: 'Spring banner', imageUrl: '/test.jpg', sortOrder: 1, isActive: false };
let firstStatus = 'PAID';
const order = number => ({
  id: number, orderNumber: number, status: number === 'ORDER-PAGE-1' ? firstStatus : 'CANCELLED', createdAt: '2025-01-01',
  user: { email: 'buyer@example.invalid' }, totalCents: 500,
  inventoryStatus: 'CONSUMED', payment: { status: 'PAID', refunds: [] },
});

await withBrowser(async (path, req, json) => {
  if (path === '/api/account/me') return json({ id: 'admin', firstName: 'Test', role: 'ADMIN' });
  if (path === '/api/admin/notifications') return json({ snapshot: '2026-12-02T00:00:00Z', orders: unreadOrders });
  if (path === '/api/admin/notifications/read') { unreadOrders = 0; return json({}); }
  if (path === '/api/admin/banners') return json({ items: [banner], pagination: { page: 1, pages: 1, total: 1 } });
  if (path === '/api/admin/banners/banner-1') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const changes = JSON.parse(body);
    bannerWrites.push(changes);
    Object.assign(banner, changes);
    return json(banner);
  }
  if (path === '/api/admin/taxonomy') return json({ categories: [], collections: [] });
  if (['/api/admin/coupons', '/api/admin/newsletter'].includes(path)) return json({ items: [], pagination: { page: 1, pages: 0, total: 0 } });
  if (path === '/api/admin/audit') {
    const params = new URL(req.url, 'http://localhost').searchParams;
    auditFilters.push(params.get('entityType'));
    return json({
      items: [{ id: 'audit1', action: 'PRODUCT_UPDATED', entityType: 'Product', entityId: 'ring1',
        admin: { email: 'admin@example.invalid' }, createdAt: '2025-01-01',
        previousValue: '{"name":"Old ring"}', newValue: '{"name":"New ring"}' }],
      pagination: { page: 1, pages: 1, total: 1, limit: 20 },
    });
  }
  if (path === '/api/admin/orders') {
    const params = new URL(req.url, 'http://localhost').searchParams;
    const page = Number(params.get('page'));
    const search = params.get('search');
    const status = params.get('status');
    requests.push({ page, search, status });
    return json({ items: [order(search ? 'SEARCH-RESULT' : 'ORDER-PAGE-' + page)],
      pagination: { page, pages: search ? 1 : 6, total: search ? 1 : 105, limit: 20 } });
  }
  if (path === '/api/admin/orders/ORDER-PAGE-1/status') {
    let body = '';
    for await (const chunk of req) body += chunk;
    firstStatus = JSON.parse(body).status;
    fulfillmentCalls.push(firstStatus);
    return json({});
  }
  if (path === '/api/admin/orders/ORDER-PAGE-1') {
    return json({ items: [{ id: 'first-item', productName: 'Fixture ring', quantity: 1 }] });
  }
  return json({});
}, async ({ origin, send, run, visible, press, until }) => {
  await send('Page.navigate', { url: origin + '/admin' });
  await visible('Overview');
  await visible('2 unread');
  await press('Mark all as read');
  await press('Confirm');
  await until(() => unreadOrders === 0, 'Notification acknowledgement did not submit');
  await press('Orders');
  await visible('ORDER-PAGE-1');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
  await run("document.querySelector('details summary').click()");
  await visible('Refunds');
  await visible('Fixture ring');
  assert.equal(await run('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0);
  await press('Start preparing');
  await visible('Confirm');
  await press('Cancel');
  assert.equal(fulfillmentCalls.length, 0);
  await press('Start preparing');
  await press('Confirm');
  await until(() => fulfillmentCalls.length === 1, 'Confirmed action did not submit');
  assert.deepEqual(fulfillmentCalls, ['PROCESSING']);
  await until(() => run("document.querySelector('details summary')?.textContent.includes('processing') && !document.querySelector('dialog')"), 'Confirmed status was not shown');
  await press('Next');
  await visible('ORDER-PAGE-2');
  await run(`(() => {
    const input = document.querySelector('[aria-label="Search orders"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'buyer');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await press('Search');
  await visible('SEARCH-RESULT');
  await run(`(() => {
    const select = document.querySelector('select');
    select.value = 'CANCELLED';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await until(() => requests.some(row => row.status === 'CANCELLED'), 'Order status filter was not sent');
  assert.ok(requests.some(row => row.page === 2 && !row.search));
  assert.deepEqual(requests.at(-1), { page: 1, search: 'buyer', status: 'CANCELLED' });
  console.log('Admin pagination regression passed.');

  await run("document.querySelector('button[aria-label=\"Open navigation\"]').click()");
  await press('Audit history');
  await visible('PRODUCT_UPDATED');
  await run(`(() => {
    const select = document.querySelector('select');
    select.value = 'Product';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await until(() => auditFilters.includes('Product'), 'Audit entity filter was not sent');
  await visible('PRODUCT_UPDATED');
  await run("document.querySelector('details summary').click()");
  await visible('Old ring');
  await visible('New ring');
  const download = await run("document.querySelector('a[download=\"weiro-audit-page.json\"]').getAttribute('href')");
  const exported = JSON.parse(decodeURIComponent(download.split(',').slice(1).join(',')));
  assert.equal(exported[0].action, 'PRODUCT_UPDATED');
  assert.ok(JSON.stringify(exported[0]).includes('New ring'));
  console.log('Admin audit history regression passed.');

  await run("document.querySelector('button[aria-label=\"Open navigation\"]').click()");
  await press('Marketing');
  await visible('Spring banner');
  await press('Edit banner');
  await run("document.querySelector('input[name=published]').click()");
  await press('Save banner');
  await until(() => bannerWrites.length === 1, 'Banner update did not submit');
  assert.equal(bannerWrites[0].isActive, true);
  assert.equal(bannerWrites[0].title, 'Spring banner');
  await visible('Archive banner');
  assert.equal(await run('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0);
  console.log('Admin notification and marketing regression passed.');

});
