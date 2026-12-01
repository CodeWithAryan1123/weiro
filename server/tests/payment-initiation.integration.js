import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeCustomer, makeVariant, placeFixtureOrder, prisma } from './commerce-fixtures.js';

it('reconciles a lost gateway response and concurrent initiation by the original receipt', async () => {
  const { createGatewayOrder } = await import('../src/services/payment.service.js');
  const owner = await makeCustomer();
  const variant = await makeVariant();
  const order = await placeFixtureOrder(owner, variant);
  let release;
  let started;
  const creating = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let stored;
  let count = 0;
  const api = {
    all: async ({ receipt }) => ({ items: stored?.receipt === receipt ? [stored] : [] }),
    create: async input => {
      count += 1;
      started();
      await gate;
      stored = { ...input, id: 'gateway-' + order.id };
      throw new Error('Fixture connection closed after creation');
    },
  };
  const initiate = () => createGatewayOrder(owner.user.id, order.id, api);
  const first = initiate();
  await creating;
  try { await assert.rejects(initiate(), { statusCode: 503 }); } finally { release(); }
  await assert.rejects(first, { statusCode: 503 });
  const [a, b] = await Promise.all([initiate(), initiate()]);
  assert.equal(a.orderId, stored.id);
  assert.equal(b.orderId, stored.id);
  assert.equal(count, 1);
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } })).razorpayOrderId, stored.id);
});
