import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before } from 'node:test';
import bcrypt from 'bcryptjs';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || !/(?:^|[_-])test(?:[_-]|$)/.test(new URL(testDatabaseUrl).pathname.slice(1))) {
  throw new Error('Set TEST_DATABASE_URL to a disposable, migrated PostgreSQL database with a test name.');
}
process.env.DATABASE_URL = testDatabaseUrl;
process.env.COOKIE_SECURE = 'false';
process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = 'integration-only-key-id';
process.env.RAZORPAY_KEY_SECRET = 'integration-only-callback-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'integration-only-webhook-secret';

let prisma;
let server;
let api;
let origin;
let passwordHash;
let verifyPayment;
let retryDueWebhookEvents;
let expireDueCheckouts;
let paymentEnv;
let retryDueRefunds;
const password = 'integration-test-password';

before(async () => {
  const { default: app } = await import('../src/app.js');
  ({ prisma } = await import('../src/utils/prisma.js'));
  ({ env: paymentEnv } = await import('../src/config/env.js'));
  origin = paymentEnv.clientOrigin;
  ({ verifyPayment } = await import('../src/services/payment.service.js'));
  ({ retryDueWebhookEvents } = await import('../src/services/payment-webhook.service.js'));
  ({ expireDueCheckouts } = await import('../src/services/checkout-expiry.service.js'));
  ({ retryDueRefunds } = await import('../src/services/payment-refund.service.js'));
  passwordHash = await bcrypt.hash(password, 4);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  api = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await prisma?.$disconnect();
});

function request(path, { method = 'GET', body, cookies = [], key, extraHeaders, rawBody } = {}) {
  const headers = { Origin: origin, ...extraHeaders };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookies.length) headers.Cookie = cookies.join('; ');
  if (key) headers['Idempotency-Key'] = key;
  return fetch(`${api}${path}`, { method, headers, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
}

async function readJson(response, status = 200) {
  const result = await response.json();
  assert.equal(response.status, status, result.error || 'Unexpected response status');
  return result;
}

function readCookie(response, name) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `Expected a ${name} cookie`);
  return cookie.split(';')[0];
}

async function makeCustomer(role = 'CUSTOMER') {
  const user = await prisma.user.create({
    data: { email: `${randomUUID()}@example.invalid`, firstName: 'Cart', lastName: 'Test', passwordHash, role },
  });
  const response = await request('/auth/login', { method: 'POST', body: { email: user.email, password } });
  assert.equal((await readJson(response)).user.id, user.id);
  return { user, cookie: readCookie(response, 'weiro_access') };
}

async function makeVariant() {
  const id = randomUUID();
  const category = await prisma.category.create({ data: { name: 'Cart fixture', slug: id } });
  const product = await prisma.product.create({
    data: { categoryId: category.id, name: 'Test ring', description: 'Test ring', slug: id, material: 'Silver', style: 'Plain', priceCents: 180000 },
  });
  const variant = await prisma.productVariant.create({ data: { productId: product.id, sku: id, name: 'Size 7' } });
  await prisma.inventory.create({ data: { productId: product.id, variantId: variant.id, quantity: 20 } });
  return variant;
}

function add(variantId, cookies = [], quantity = 1) {
  return request('/cart/items', { method: 'POST', cookies, body: { variantId, quantity } });
}

function makeAddress(owner) {
  return prisma.address.create({
    data: { userId: owner.user.id, firstName: 'Cart', lastName: 'Test', line1: 'Test lane', city: 'Mumbai', postalCode: '400001', country: 'India' },
  });
}

async function placeFixtureOrder(owner, variant, quantity = 1, { couponCode, key = randomUUID() } = {}) {
  const address = await makeAddress(owner);
  await readJson(await add(variant.id, [owner.cookie], quantity), 201);
  return readJson(await request('/checkout', {
    method: 'POST', body: { addressId: address.id, couponCode }, cookies: [owner.cookie], key,
  }), 201);
}

function linkGatewayOrder(order, gatewayOrderId = randomUUID()) {
  return prisma.payment.update({ where: { orderId: order.id }, data: { razorpayOrderId: gatewayOrderId, provider: 'razorpay' } });
}

function webhook(event, entity, eventId = randomUUID()) {
  const body = { event, payload: { payment: { entity } } };
  const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(body)).digest('hex');
  return request('/payments/webhook', {
    method: 'POST', body,
    extraHeaders: { 'X-Razorpay-Signature': signature, 'X-Razorpay-Event-Id': eventId },
  });
}

function captureEntity(order, gatewayOrderId, paymentId = randomUUID()) {
  return { id: paymentId, order_id: gatewayOrderId, amount: order.totalCents, currency: 'INR', status: 'captured' };
}

async function checkOrder(order, variant, expected) {
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { payment: true } });
  const stock = await prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } });
  assert.deepEqual([current.status, current.payment.status, current.inventoryStatus, stock.quantity, stock.reserved], expected);
}

function makeCoupon(maxUses = 1) {
  return prisma.coupon.create({ data: { code: randomUUID().toUpperCase(), discountType: 'FIXED', discountValue: 10000, maxUses } });
}

function requestRefund(owner, order, amountCents, key = randomUUID()) {
  return request('/payments/refund', { method: 'POST', cookies: [owner.cookie], key, body: { orderId: order.id, amountCents } });
}

async function capturedFixture(owner, variant) {
  const order = await placeFixtureOrder(owner, variant);
  const payment = await linkGatewayOrder(order);
  const entity = captureEntity(order, payment.razorpayOrderId);
  await readJson(await webhook('payment.captured', entity));
  return { order, entity };
}

async function financials(admin) {
  const { metrics } = await readJson(await request('/admin/overview', { cookies: [admin.cookie] }));
  return [metrics.capturedCents, metrics.refundedCents, metrics.revenueCents, metrics.unreconciledRefunds];
}

function refundWebhook(event, entity, eventId = randomUUID()) {
  const body = { event, payload: { refund: { entity }, payment: { entity: { captured: true } } } };
  const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(body)).digest('hex');
  return request('/payments/webhook', { method: 'POST', body, extraHeaders: {
    'X-Razorpay-Signature': signature, 'X-Razorpay-Event-Id': eventId,
  } });
}

function stubRefundGateway(test, handler) {
  const localFetch = globalThis.fetch;
  return test.mock.method(globalThis, 'fetch', (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'api.razorpay.com') return handler(url, options);
    return localFetch(input, options);
  });
}

export { request, readJson, readCookie, makeCustomer, makeVariant, add, makeAddress, placeFixtureOrder, linkGatewayOrder, webhook, captureEntity, checkOrder, makeCoupon, requestRefund, capturedFixture, financials, refundWebhook, stubRefundGateway, prisma, verifyPayment, retryDueWebhookEvents, expireDueCheckouts, paymentEnv, retryDueRefunds };
