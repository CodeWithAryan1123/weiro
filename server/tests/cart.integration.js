import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { request, readJson, readCookie, makeCustomer, makeVariant, add, makeAddress, placeFixtureOrder, linkGatewayOrder, webhook, captureEntity, checkOrder, makeCoupon, requestRefund, capturedFixture, financials, refundWebhook, stubRefundGateway, prisma, verifyPayment, retryDueWebhookEvents, expireDueCheckouts, paymentEnv, retryDueRefunds } from './commerce-fixtures.js';

describe('Cart ownership and repeat checkout over HTTP', () => {
  it('creates one signed-in cart across concurrent writes and isolates it by customer', async () => {
    const [owner, other, variant] = await Promise.all([makeCustomer(), makeCustomer(), makeVariant()]);
    const [first, second] = await Promise.all([
      add(variant.id, [owner.cookie]).then((response) => readJson(response, 201)),
      add(variant.id, [owner.cookie]).then((response) => readJson(response, 201)),
    ]);
    assert.equal(first.id, second.id);
    assert.equal(first.userId, owner.user.id);
    assert.equal(Object.hasOwn(first, 'sessionToken'), false);

    const own = await readJson(await request('/cart', { cookies: [owner.cookie] }));
    assert.equal(own.items[0].quantity, 2);
    assert.deepEqual((await readJson(await request('/cart', { cookies: [other.cookie] }))).items, []);
    await readJson(await request(`/cart/items/${own.items[0].id}`, {
      method: 'PATCH', cookies: [other.cookie], body: { quantity: 3 },
    }), 404);
    await assert.rejects(prisma.cart.create({ data: { userId: owner.user.id } }), { code: 'P2002' });
    assert.equal(await prisma.cart.count({ where: { userId: owner.user.id, status: 'ACTIVE' } }), 1);
  });

  it('merges an existing guest bag only once under concurrent requests', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const owned = await readJson(await add(variant.id, [owner.cookie]), 201);
    const guestResponse = await add(variant.id, [], 2);
    const guest = await readJson(guestResponse, 201);
    const guestCookie = readCookie(guestResponse, 'weiro_guest_cart');
    const cookies = [owner.cookie, guestCookie];
    const results = await Promise.all([
      request('/cart', { cookies }),
      request('/cart', { cookies }),
    ]);

    for (const response of results) {
      assert.equal(readCookie(response, 'weiro_guest_cart'), 'weiro_guest_cart=');
      const bag = await readJson(response);
      assert.equal(bag.id, owned.id);
      assert.equal(bag.items.length, 1);
      assert.equal(bag.items[0].quantity, 3);
    }
    assert.equal((await prisma.cart.findUniqueOrThrow({ where: { id: guest.id } })).status, 'ABANDONED');
    assert.deepEqual((await readJson(await request('/cart', { cookies: [guestCookie] }))).items, []);

    const fresh = await add(variant.id, [guestCookie]);
    assert.notEqual(readCookie(fresh, 'weiro_guest_cart'), guestCookie);
    const freshCart = await readJson(fresh, 201);
    assert.notEqual(freshCart.id, guest.id);
    assert.equal(freshCart.items[0].quantity, 1);
  });

  it('merges on the first signed-in mutation and carries over guest shipping for a new customer cart', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const guestResponse = await add(variant.id);
    await readJson(guestResponse, 201);
    const guestCookie = readCookie(guestResponse, 'weiro_guest_cart');
    await readJson(await request('/cart/shipping', {
      method: 'PATCH', cookies: [guestCookie], body: { shippingMethod: 'EXPRESS' },
    }));

    const response = await add(variant.id, [owner.cookie, guestCookie]);
    assert.equal(readCookie(response, 'weiro_guest_cart'), 'weiro_guest_cart=');
    const bag = await readJson(response, 201);
    assert.equal(bag.userId, owner.user.id);
    assert.equal(bag.items[0].quantity, 2);
    assert.equal(bag.shippingMethod, 'EXPRESS');
  });

  it('converts two separate carts for the same buyer and replays a concurrent idempotent checkout', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const address = await prisma.address.create({
      data: { userId: owner.user.id, firstName: 'Cart', lastName: 'Test', line1: 'Test lane', city: 'Mumbai', postalCode: '400001', country: 'India' },
    });
    const checkout = (key) => request('/checkout', {
      method: 'POST', cookies: [owner.cookie], key, body: { addressId: address.id },
    });
    const firstBag = await readJson(await add(variant.id, [owner.cookie]), 201);
    const firstKey = randomUUID();
    const [firstOrder, replay] = await Promise.all([
      checkout(firstKey).then((response) => readJson(response, 201)),
      checkout(firstKey).then((response) => readJson(response, 201)),
    ]);
    assert.equal(firstOrder.id, replay.id);
    assert.equal(firstOrder.items[0].quantity, 1);
    assert.deepEqual((await readJson(await request('/cart', { cookies: [owner.cookie] }))).items, []);

    const secondBag = await readJson(await add(variant.id, [owner.cookie], 2), 201);
    assert.notEqual(secondBag.id, firstBag.id);
    const secondOrder = await readJson(await checkout(randomUUID()), 201);
    assert.notEqual(secondOrder.id, firstOrder.id);
    assert.equal(secondOrder.items[0].quantity, 2);

    assert.equal(await prisma.order.count({ where: { userId: owner.user.id } }), 2);
    assert.equal(await prisma.cart.count({ where: { userId: owner.user.id, status: 'CONVERTED' } }), 2);
    assert.equal(await prisma.cart.count({ where: { userId: owner.user.id, status: 'ACTIVE' } }), 0);
    assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } })).reserved, 3);
  });
});

describe('Payment webhook retries and order settlement', () => {
  it('keeps an unmatched capture for automatic replay and deduplicates subsequent delivery', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const order = await placeFixtureOrder(owner, variant);
    const eventId = randomUUID();
    const entity = captureEntity(order, randomUUID());
    await readJson(await webhook('payment.captured', entity, eventId), 503);
    const failed = await prisma.paymentWebhookEvent.findUniqueOrThrow({ where: { eventId } });
    assert.equal(failed.status, 'FAILED');
    assert.equal(failed.attempts, 1);
    assert.ok(failed.nextAttemptAt);
    await checkOrder(order, variant, ['PENDING', 'PENDING', 'RESERVED', 20, 1]);

    await linkGatewayOrder(order, entity.order_id);
    await prisma.paymentWebhookEvent.update({ where: { eventId }, data: { nextAttemptAt: new Date() } });
    await retryDueWebhookEvents();
    assert.deepEqual(await readJson(await webhook('payment.captured', entity, eventId)), { duplicate: true });
    const processed = await prisma.paymentWebhookEvent.findUniqueOrThrow({ where: { eventId } });
    assert.equal(processed.status, 'PROCESSED');
    assert.equal(processed.attempts, 2);
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 19, 0]);
  });

  it('recovers a redelivered legacy event that has no stored payload', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const order = await placeFixtureOrder(owner, variant);
    const payment = await linkGatewayOrder(order);
    const eventId = randomUUID();
    await prisma.paymentWebhookEvent.create({
      data: { eventId, eventType: 'order.paid', status: 'PROCESSED', processedAt: new Date() },
    });
    assert.deepEqual(await readJson(await webhook('order.paid', captureEntity(order, payment.razorpayOrderId), eventId)), { processed: true });
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 19, 0]);
  });

  it('rolls back a failed settlement and handles parallel redeliveries exactly once', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const order = await placeFixtureOrder(owner, variant);
    const payment = await linkGatewayOrder(order);
    const entity = captureEntity(order, payment.razorpayOrderId);
    const eventId = randomUUID();
    await prisma.inventory.update({ where: { variantId: variant.id }, data: { reserved: 0 } });
    await readJson(await webhook('payment.captured', entity, eventId), 503);
    assert.equal(await prisma.paymentAttempt.count({ where: { paymentId: payment.id } }), 0);
    await checkOrder(order, variant, ['PENDING', 'PENDING', 'RESERVED', 20, 0]);

    await prisma.inventory.update({ where: { variantId: variant.id }, data: { reserved: 1 } });
    const results = await Promise.all([
      webhook('payment.captured', entity, eventId).then((response) => readJson(response)),
      webhook('payment.captured', entity, eventId).then((response) => readJson(response)),
    ]);
    assert.equal(results.filter((result) => result.processed).length, 1);
    assert.equal(results.filter((result) => result.duplicate).length, 1);
    assert.equal(await prisma.inventoryMovement.count({ where: { reference: order.id, reason: 'PAYMENT_CAPTURED' } }), 1);
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 19, 0]);
  });

  it('retains the reservation after a failed attempt and accepts a later capture without regressing', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const order = await placeFixtureOrder(owner, variant, 2);
    const payment = await linkGatewayOrder(order);
    const captured = captureEntity(order, payment.razorpayOrderId);
    const failed = { ...captureEntity(order, payment.razorpayOrderId), status: 'failed' };
    await readJson(await webhook('payment.failed', failed));
    await checkOrder(order, variant, ['PENDING', 'FAILED', 'RESERVED', 20, 2]);
    const retried = await readJson(await request('/payments/order', { method: 'POST', cookies: [owner.cookie], body: { orderId: order.id } }), 201);
    assert.equal(retried.orderId, payment.razorpayOrderId);
    await readJson(await webhook('payment.captured', captured));
    await readJson(await webhook('payment.failed', failed));
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 18, 0]);
    assert.equal(await prisma.paymentAttempt.count({ where: { paymentId: payment.id } }), 2);
  });

  it('confirms the browser callback only after provider capture and matching totals', async () => {
    const [owner, variant] = await Promise.all([makeCustomer(), makeVariant()]);
    const order = await placeFixtureOrder(owner, variant);
    const payment = await linkGatewayOrder(order);
    const entity = captureEntity(order, payment.razorpayOrderId);
    const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${entity.order_id}|${entity.id}`).digest('hex');
    const data = { internalOrderId: order.id, razorpayOrderId: entity.order_id, razorpayPaymentId: entity.id, signature };

    await assert.rejects(verifyPayment(owner.user.id, data, async () => ({ ...entity, currency: 'USD' })), { statusCode: 409 });
    await checkOrder(order, variant, ['PENDING', 'PENDING', 'RESERVED', 20, 1]);
    await readJson(await request('/payments/order', {
      method: 'POST', cookies: [owner.cookie], body: { orderId: order.id },
    }), 409);
    const authorizationEntity = { ...entity, id: randomUUID(), status: 'authorized' };
    const authorizationData = {
      ...data,
      razorpayPaymentId: authorizationEntity.id,
      signature: createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(`${authorizationEntity.order_id}|${authorizationEntity.id}`).digest('hex'),
    };
    const authorized = await verifyPayment(owner.user.id, authorizationData, async () => authorizationEntity);
    assert.equal(authorized.status, 'AUTHORIZED');
    await checkOrder(order, variant, ['PENDING', 'AUTHORIZED', 'RESERVED', 20, 1]);
    const confirmed = await verifyPayment(owner.user.id, authorizationData, async () => ({ ...authorizationEntity, status: 'captured' }));
    assert.equal(confirmed.status, 'PAID');
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 19, 0]);
  });

  it('blocks unsafe cancellation and isolates a late legacy capture from another order reservation', async () => {
    const [owner, other, admin, variant] = await Promise.all([makeCustomer(), makeCustomer(), makeCustomer('ADMIN'), makeVariant()]);
    const cancelled = await placeFixtureOrder(owner, variant, 2);
    const otherOrder = await placeFixtureOrder(other, variant, 3);
    const otherPayment = await linkGatewayOrder(otherOrder);
    const cancel = (order, customer) => request(`/orders/${order.id}/cancel`, { method: 'POST', cookies: [customer.cookie] });
    await readJson(await cancel(otherOrder, other), 409);
    await readJson(await request(`/admin/orders/${otherOrder.id}/status`, {
      method: 'PATCH', cookies: [admin.cookie], body: { status: 'PAID' },
    }), 409);
    await readJson(await cancel(cancelled, owner));
    await readJson(await cancel(cancelled, owner));
    const legacyPayment = await linkGatewayOrder(cancelled);
    const entity = captureEntity(cancelled, legacyPayment.razorpayOrderId);
    assert.deepEqual(await readJson(await webhook('payment.captured', entity)), { reconciliationRequired: true });
    assert.ok((await prisma.paymentAttempt.findUniqueOrThrow({ where: { razorpayPaymentId: entity.id } })).reviewReason);
    await checkOrder(cancelled, variant, ['CANCELLED', 'PENDING', 'RELEASED', 20, 3]);

    await readJson(await webhook('payment.captured', captureEntity(otherOrder, otherPayment.razorpayOrderId)));
    await readJson(await cancel(otherOrder, other), 409);
    const reviews = await readJson(await request('/admin/orders', { cookies: [admin.cookie] }));
    assert.equal(reviews.items.find((order) => order.id === cancelled.id).payment.paymentAttempts.length, 1);
    await checkOrder(otherOrder, variant, ['PAID', 'PAID', 'CONSUMED', 17, 0]);
  });
});

describe('Resumable checkout and expiring holds', () => {
  it('recovers the saved order by key and resumes payment without using the active cart', async () => {
    const [owner, other, variant, coupon] = await Promise.all([makeCustomer(), makeCustomer(), makeVariant(), makeCoupon()]);
    const key = randomUUID();
    const address = await makeAddress(owner);
    await readJson(await add(variant.id, [owner.cookie], 2), 201);
    const quoteInputs = { couponCode: coupon.code, shippingMethod: 'EXPRESS' };
    const quote = await readJson(await request('/checkout/quote', { method: 'POST', cookies: [owner.cookie], body: quoteInputs }));
    const confirm = (body) => request('/checkout/confirm', { method: 'POST', cookies: [owner.cookie], key, body: { addressId: address.id, ...quoteInputs, ...body } });
    await readJson(await confirm({}), 400);
    await readJson(await confirm({ quoteId: quote.quoteId, shippingMethod: 'STANDARD' }), 409);
    const order = await readJson(await confirm({ quoteId: quote.quoteId }), 201);
    assert.equal(order.payment.amountCents, quote.totalCents);
    const payment = await linkGatewayOrder(order);
    const recovered = await readJson(await request('/checkout/attempt', { cookies: [owner.cookie], key }));
    assert.equal(recovered.orderId, order.id);
    assert.equal((await readJson(await request('/checkout/attempt', { cookies: [other.cookie], key }))).orderId, null);
    await readJson(await request(`/orders/${order.id}`, { cookies: [other.cookie] }), 404);

    const saved = await readJson(await request(`/orders/${order.id}`, { cookies: [owner.cookie] }));
    assert.equal(saved.items[0].quantity, 2);
    assert.equal(saved.discountCents, 10000);
    const holdMs = new Date(saved.paymentExpiresAt) - new Date(saved.createdAt);
    assert.ok(Math.abs(holdMs - 30 * 60 * 1000) < 5000);
    await readJson(await add(variant.id, [owner.cookie], 1), 201);
    const resumed = await readJson(await request('/payments/order', {
      method: 'POST', body: { orderId: order.id }, cookies: [owner.cookie],
    }), 201);
    assert.equal(resumed.orderId, payment.razorpayOrderId);
    assert.equal(resumed.amount, order.totalCents);
    assert.equal(await prisma.order.count({ where: { userId: owner.user.id } }), 1);
    assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).uses, 1);
    await checkOrder(order, variant, ['PENDING', 'PENDING', 'RESERVED', 20, 2]);
  });

  it('leaves the cart, stock and coupon untouched when payment configuration is missing', async () => {
    const [owner, variant, coupon] = await Promise.all([makeCustomer(), makeVariant(), makeCoupon()]);
    const address = await makeAddress(owner);
    const cart = await readJson(await add(variant.id, [owner.cookie]), 201);
    const configuredKey = paymentEnv.razorpayKeyId;
    try {
      paymentEnv.razorpayKeyId = '';
      await readJson(await request('/checkout', {
        method: 'POST', body: { addressId: address.id, couponCode: coupon.code }, cookies: [owner.cookie], key: randomUUID(),
      }), 503);
    } finally { paymentEnv.razorpayKeyId = configuredKey; }
    assert.equal((await readJson(await request('/cart', { cookies: [owner.cookie] }))).id, cart.id);
    assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).uses, 0);
    assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } })).reserved, 0);
    assert.equal(await prisma.order.count({ where: { userId: owner.user.id } }), 0);
  });

  it('expires each hold once, reopens coupon capacity, and preserves another order’s stock', async () => {
    const [owner, other, variant, coupon] = await Promise.all([makeCustomer(), makeCustomer(), makeVariant(), makeCoupon(2)]);
    const expiring = await placeFixtureOrder(owner, variant, 2, { couponCode: coupon.code });
    const payment = await linkGatewayOrder(expiring);
    const untouched = await placeFixtureOrder(other, variant, 3, { couponCode: coupon.code });
    const expiredAt = new Date(Date.now() - 1000);
    await prisma.order.update({ where: { id: expiring.id }, data: { paymentExpiresAt: expiredAt } });
    await readJson(await request('/payments/order', {
      method: 'POST', body: { orderId: expiring.id }, cookies: [owner.cookie],
    }), 409);
    await Promise.all([expireDueCheckouts(), expireDueCheckouts()]);
    await checkOrder(expiring, variant, ['EXPIRED', 'PENDING', 'RELEASED', 20, 3]);
    await checkOrder(untouched, variant, ['PENDING', 'PENDING', 'RESERVED', 20, 3]);
    assert.equal(await prisma.inventoryMovement.count({ where: { reference: expiring.id, reason: 'ORDER_EXPIRED' } }), 1);
    assert.equal((await prisma.couponRedemption.findUniqueOrThrow({ where: { orderId: expiring.id } })).status, 'RELEASED');
    assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).uses, 1);
    const replacement = await placeFixtureOrder(owner, variant, 1, { couponCode: coupon.code });
    assert.notEqual(replacement.id, expiring.id);
    assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).uses, 2);

    assert.deepEqual(await readJson(await webhook('payment.captured', captureEntity(expiring, payment.razorpayOrderId))), { reconciliationRequired: true });
    assert.equal((await readJson(await request(`/orders/${expiring.id}`, { cookies: [owner.cookie] }))).payment.requiresReview, true);
    await checkOrder(expiring, variant, ['EXPIRED', 'PENDING', 'RELEASED', 20, 4]);
  });

  it('keeps a captured coupon redeemed after the deadline and releases a cancelled order coupon', async () => {
    const [owner, other, variant, coupon] = await Promise.all([makeCustomer(), makeCustomer(), makeVariant(), makeCoupon(2)]);
    const paid = await placeFixtureOrder(owner, variant, 2, { couponCode: coupon.code });
    const payment = await linkGatewayOrder(paid);
    const cancelled = await placeFixtureOrder(other, variant, 1, { couponCode: coupon.code });
    await readJson(await webhook('payment.captured', captureEntity(paid, payment.razorpayOrderId)));
    await readJson(await request(`/orders/${cancelled.id}/cancel`, { method: 'POST', cookies: [other.cookie] }));
    await prisma.order.updateMany({
      where: { id: { in: [paid.id, cancelled.id] } }, data: { paymentExpiresAt: new Date(0) },
    });
    await expireDueCheckouts();
    await checkOrder(paid, variant, ['PAID', 'PAID', 'CONSUMED', 18, 0]);
    await checkOrder(cancelled, variant, ['CANCELLED', 'PENDING', 'RELEASED', 18, 0]);
    assert.equal((await prisma.couponRedemption.findUniqueOrThrow({ where: { orderId: paid.id } })).status, 'REDEEMED');
    assert.equal((await prisma.couponRedemption.findUniqueOrThrow({ where: { orderId: cancelled.id } })).status, 'RELEASED');
    assert.equal((await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).uses, 1);
  });
});

describe('Admin refunds and captured revenue', () => {
  it('refunds a customer order as admin, preserves partial capture, and refunds the remaining balance once', async (test) => {
    const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
    const baseline = await financials(admin);
    await placeFixtureOrder(customer, variant);
    const { order, entity } = await capturedFixture(customer, variant);
    assert.deepEqual(await financials(admin), [baseline[0] + order.totalCents, baseline[1], baseline[2] + order.totalCents, baseline[3]]);
    const submitted = [];
    stubRefundGateway(test, (url, options) => {
      assert.equal(url.pathname, `/v1/payments/${entity.id}/refund`);
      assert.equal(options.method, 'POST');
      const data = JSON.parse(options.body);
      assert.equal(options.headers['X-Refund-Idempotency'], data.receipt);
      submitted.push(data.amount);
      return Response.json({ id: randomUUID(), receipt: data.receipt, status: 'processed', amount: data.amount, payment_id: entity.id, currency: 'INR' });
    });
    await readJson(await requestRefund(customer, order, 1000), 403);
    await readJson(await requestRefund(admin, order, null), 400);
    await readJson(await requestRefund(admin, order, order.totalCents + 1), 409);

    const key = randomUUID();
    const partial = await readJson(await requestRefund(admin, order, 12050, key));
    assert.equal(partial.status, 'PROCESSED');
    assert.equal((await readJson(await requestRefund(admin, order, 12050, key))).id, partial.id);
    await readJson(await requestRefund(admin, order, 12051, key), 409);
    await checkOrder(order, variant, ['PAID', 'PAID', 'CONSUMED', 19, 1]);
    assert.deepEqual(await financials(admin), [baseline[0] + order.totalCents, baseline[1] + 12050, baseline[2] + order.totalCents - 12050, baseline[3]]);
    assert.equal((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: partial.id } })).requestedById, admin.user.id);
    assert.equal(await prisma.adminAuditLog.count({ where: { entityId: partial.id, action: 'PAYMENT_REFUND_REQUESTED' } }), 1);

    const remaining = await readJson(await requestRefund(admin, order));
    assert.equal(remaining.amountCents, order.totalCents - 12050);
    assert.deepEqual(submitted, [12050, order.totalCents - 12050]);
    await checkOrder(order, variant, ['PAID', 'REFUNDED', 'CONSUMED', 19, 1]);
    await readJson(await requestRefund(admin, order, 100), 409);
    assert.deepEqual(await financials(admin), [baseline[0] + order.totalCents, baseline[1] + order.totalCents, baseline[2], baseline[3]]);
  });

  it('holds the refundable balance while pending and counts a processed webhook only once', async (test) => {
    const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
    const { order, entity } = await capturedFixture(customer, variant);
    const baseline = await financials(admin);
    let result;
    stubRefundGateway(test, (_url, options) => {
      const data = JSON.parse(options.body);
      result = { id: randomUUID(), receipt: data.receipt, status: 'pending', amount: data.amount, payment_id: entity.id, currency: 'INR' };
      return Response.json(result);
    });
    const pending = await readJson(await requestRefund(admin, order, 5000), 202);
    assert.equal(pending.status, 'PENDING');
    assert.deepEqual(await financials(admin), baseline);
    await readJson(await requestRefund(admin, order, order.totalCents - 4999), 409);
    const eventId = randomUUID();
    const processed = { ...result, status: 'processed' };
    assert.deepEqual(await readJson(await refundWebhook('refund.processed', processed, eventId)), { processed: true });
    assert.deepEqual(await readJson(await refundWebhook('refund.processed', processed, eventId)), { duplicate: true });
    await readJson(await refundWebhook('refund.failed', { ...processed, status: 'failed' }));
    assert.equal((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: pending.id } })).status, 'PROCESSED');
    assert.deepEqual(await financials(admin), [baseline[0], baseline[1] + 5000, baseline[2] - 5000, baseline[3]]);

    const outside = { ...processed, id: randomUUID(), receipt: null, amount: 4000 };
    await readJson(await refundWebhook('refund.processed', outside));
    assert.deepEqual(await financials(admin), [baseline[0], baseline[1] + 9000, baseline[2] - 9000, baseline[3]]);
  });

  it('reuses the same provider request after a lost response and does not subtract pending or rejected refunds', async (test) => {
    const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
    const { order, entity } = await capturedFixture(customer, variant);
    const baseline = await financials(admin);
    const calls = [];
    const providerId = randomUUID();
    stubRefundGateway(test, (_url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ body, key: options.headers['X-Refund-Idempotency'] });
      if (calls.length === 1) throw new Error('Fixture lost the accepted response');
      if (body.amount === 100) return Response.json({ error: { description: 'Fixture rejected this payment method' } }, { status: 400 });
      return Response.json({ id: providerId, status: 'processed', amount: body.amount, payment_id: entity.id, currency: 'INR', receipt: body.receipt });
    });
    const key = randomUUID();
    const submitted = await readJson(await requestRefund(admin, order, 1200, key), 202);
    assert.equal(submitted.status, 'REQUESTED');
    assert.deepEqual(await financials(admin), baseline);
    assert.equal((await readJson(await requestRefund(admin, order, 1200, key), 202)).id, submitted.id);
    assert.equal(calls.length, 1);
    await prisma.paymentRefund.update({ where: { id: submitted.id }, data: { nextAttemptAt: new Date(0) } });
    await retryDueRefunds();
    assert.deepEqual(calls[1], calls[0]);
    assert.equal((await readJson(await requestRefund(admin, order, 1200, key))).razorpayRefundId, providerId);
    const rejected = await readJson(await requestRefund(admin, order, 100));
    assert.equal(rejected.status, 'FAILED');
    assert.deepEqual(await financials(admin), [baseline[0], baseline[1] + 1200, baseline[2] - 1200, baseline[3]]);
  });

  it('identifies historical refunds whose recorded data cannot establish net revenue', async () => {
    const [admin, customer, variant] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant()]);
    const baseline = await financials(admin);
    const { order } = await capturedFixture(customer, variant);
    await prisma.payment.update({ where: { orderId: order.id }, data: { status: 'REFUNDED', refundLedgerComplete: false } });
    assert.deepEqual(await financials(admin), [baseline[0] + order.totalCents, baseline[1], baseline[2], baseline[3] + 1]);
    await readJson(await requestRefund(admin, order, 1000), 409);
  });
});
