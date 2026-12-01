import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

const requests = [];
const auditFilters = [];
const order = number => ({
  id: number, orderNumber: number, status: 'CANCELLED', createdAt: '2025-01-01',
  user: { email: 'buyer@example.invalid' }, totalCents: 500,
});

await withBrowser((path, req, json) => {
  if (path === '/api/account/me') return json({ id: 'admin', firstName: 'Test', role: 'ADMIN' });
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
  return json({});
}, async ({ origin, send, run, visible, press, until }) => {
  await send('Page.navigate', { url: origin + '/admin' });
  await visible('Overview');
  await press('Orders');
  await visible('ORDER-PAGE-1');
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
});
