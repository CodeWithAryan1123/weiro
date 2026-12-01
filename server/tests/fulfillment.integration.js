import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { request, readJson, makeCustomer, makeVariant, placeFixtureOrder, linkGatewayOrder, webhook, captureEntity, makeCoupon, refundWebhook, stubRefundGateway, prisma } from './commerce-fixtures.js';

describe('Tracked fulfillment and customer returns', () => {
  it('ships, enforces delivery eligibility, receives once and reconciles a pending return refund', async (test) => {
    const [admin, buyer, variant, coupon] = await Promise.all([makeCustomer('ADMIN'), makeCustomer(), makeVariant(), makeCoupon()]);
    const order = await placeFixtureOrder(buyer, variant, 2, { couponCode: coupon.code });
    const payment = await linkGatewayOrder(order);
    const entity = captureEntity(order, payment.razorpayOrderId);
    await readJson(await webhook('payment.captured', entity));
    const ship = (status, tracking = {}) => request('/admin/orders/' + order.id + '/status', {
      method: 'PATCH', cookies: [admin.cookie], body: { status, ...tracking },
    });
    const open = (cookie = buyer.cookie) => request('/orders/' + order.id + '/returns', {
      method: 'POST', cookies: [cookie], body: { orderItemId: order.items[0].id, reason: 'Return all units' },
    });
    await readJson(await open(), 409);
    await readJson(await ship('PROCESSING'));
    await readJson(await ship('SHIPPED'), 400);
    const shipped = await readJson(await ship('SHIPPED', { carrier: 'Fixture carrier', trackingCode: 'FIX-001' }));
    assert.ok(shipped.shipment.shippedAt);
    assert.equal(shipped.shipment.trackingCode, 'FIX-001');
    const delivered = await readJson(await ship('DELIVERED'));
    assert.ok(delivered.shipment.deliveredAt);
    await prisma.shipment.update({ where: { orderId: order.id }, data: { deliveredAt: new Date(Date.now() - 31 * 86400000) } });
    await readJson(await open(), 409);
    await prisma.shipment.update({ where: { orderId: order.id }, data: { deliveredAt: new Date() } });
    await readJson(await open(admin.cookie), 404);
    const replies = await Promise.all([open(), open()]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
    const row = await replies.find((r) => r.status === 201).json();
    const key = randomUUID();
    const act = (status, input = {}, cookie = admin.cookie) => request('/admin/orders/' + order.id + '/returns/' + row.id,
      { method: 'PATCH', cookies: [cookie], body: { status, ...input }, key });
    await readJson(await act('APPROVED', {}, buyer.cookie), 403);
    await readJson(await act('RECEIVED', { restock: true }), 409);
    await readJson(await act('APPROVED'));
    await Promise.all([0, 1].map(async () => readJson(await act('RECEIVED', { restock: true }))));
    assert.equal((await prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } })).quantity, 20);
    assert.equal(await prisma.inventoryMovement.count({ where: { reference: row.id, reason: 'RETURN_RECEIVED' } }), 1);
    const queue = await readJson(await request('/admin/returns', { cookies: [admin.cookie] }));
    const amount = order.subtotalCents - order.discountCents;
    assert.equal(queue.items.find((r) => r.id === row.id).maximumCents, amount);
    await readJson(await act('REFUNDED', { amountCents: amount + 1 }), 409);
    let observation;
    let calls = 0;
    stubRefundGateway(test, (_url, options) => {
      const { amount: value, receipt } = JSON.parse(options.body);
      calls++;
      observation = { amount: value, receipt, currency: 'INR', id: randomUUID(), payment_id: entity.id, status: 'pending' };
      return Response.json(observation);
    });
    await readJson(await act('REFUNDED', { amountCents: amount }), 202);
    await readJson(await act('REFUNDED', { amountCents: amount }), 202);
    assert.equal(calls, 1);
    assert.equal((await prisma.returnRequest.findUniqueOrThrow({ where: { id: row.id } })).status, 'RECEIVED');
    await readJson(await refundWebhook('refund.processed', { ...observation, status: 'processed' }));
    const orders = await readJson(await request('/orders', { cookies: [buyer.cookie] }));
    const returned = orders.find((item) => item.id === order.id).returnRequests[0];
    assert.equal(returned.status, 'REFUNDED');
    assert.deepEqual(returned.refunds, [{ status: 'PROCESSED', amountCents: amount }]);
    await readJson(await open(), 409);
  });
});
