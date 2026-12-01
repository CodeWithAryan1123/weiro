import { prisma } from '../utils/prisma.js';
import { lockOrder } from './order-inventory.service.js';
import { recordAdminAudit } from './audit.service.js';

const returnWindow = 30 * 24 * 60 * 60 * 1000;
const conflict = (message) => Object.assign(new Error(message), { statusCode: 409 });

export async function recordShipment(tx, order, status, input) {
  if (status === 'SHIPPED') {
    const carrier = typeof input.carrier === 'string' && input.carrier.trim();
    const trackingCode = typeof input.trackingCode === 'string' && input.trackingCode.trim();
    if (!carrier || !trackingCode || carrier.length > 120 || trackingCode.length > 200) {
      throw Object.assign(new Error('Enter a carrier and tracking code'), { statusCode: 400 });
    }
    const data = { status, carrier, trackingCode, shippedAt: new Date() };
    await tx.shipment.upsert({ where: { orderId: order.id }, create: { orderId: order.id, ...data }, update: data });
  }
  if (status === 'DELIVERED') {
    const data = { status, deliveredAt: new Date() };
    await tx.shipment.upsert({ where: { orderId: order.id }, create: { orderId: order.id, ...data }, update: data });
  }
}

export async function openReturn(userId, orderId, orderItemId, reason) {
  if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 1000 || typeof orderItemId !== 'string') {
    throw Object.assign(new Error('Select an item and enter a reason of 5 to 1000 characters'), { statusCode: 400 });
  }
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const item = await tx.orderItem.findFirst({ where: { id: orderItemId, orderId, order: { userId } },
      include: { order: { include: { shipment: true } }, returnRequests: { select: { id: true } } } });
    if (!item) throw Object.assign(new Error('Order item not found'), { statusCode: 404 });
    const deliveredAt = item.order.shipment?.deliveredAt;
    const elapsed = Date.now() - deliveredAt?.getTime();
    if (item.order.status !== 'DELIVERED' || !deliveredAt || elapsed < 0 || elapsed > returnWindow) {
      throw conflict('Returns require a recorded delivery within the last 30 days');
    }
    if (item.returnRequests.length) throw conflict('A return already exists for this order line');
    return tx.returnRequest.create({ data: { userId, orderId, orderItemId, reason: reason.trim() } });
  });
}

// Allocate whole paise in stable line order so returning every line repays the discounted merchandise exactly.
export function returnLineValue(order, itemId) {
  if (order.subtotalCents <= 0) return 0;
  let gross = 0n;
  const net = BigInt(order.subtotalCents - order.discountCents);
  const subtotal = BigInt(order.subtotalCents);
  for (const item of [...order.items].sort((a, b) => a.id.localeCompare(b.id, 'en'))) {
    const before = gross * net / subtotal;
    gross += BigInt(item.quantity) * BigInt(item.unitPriceCents);
    if (item.id === itemId) return Number(gross * net / subtotal - before);
  }
  throw conflict('Return item does not belong to the order');
}

export async function reviewReturn({ adminId, orderId, returnId, status, restock, ipAddress }) {
  const from = { APPROVED: 'REQUESTED', REJECTED: 'REQUESTED', RECEIVED: 'APPROVED' };
  if (!Object.hasOwn(from, status) || (status === 'RECEIVED' && typeof restock !== 'boolean')) {
    throw Object.assign(new Error('Select a valid return action and stock disposition'), { statusCode: 400 });
  }
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const row = await tx.returnRequest.findFirst({ where: { id: returnId, orderId }, include: { orderItem: true } });
    if (!row) throw Object.assign(new Error('Return not found'), { statusCode: 404 });
    if (row.status === status) return row;
    if (row.status !== from[status]) throw conflict('Return is not eligible for this transition');
    if (status !== 'REJECTED' && await tx.returnRequest.count({ where: { orderItemId: row.orderItemId,
      id: { not: returnId }, status: { not: 'REJECTED' } } })) throw conflict('Reconcile duplicate return requests for this line first');
    if (status === 'RECEIVED' && restock) {
      const inventory = await tx.inventory.update({ where: { variantId: row.orderItem.variantId }, data: { quantity: { increment: row.orderItem.quantity } } });
      await tx.inventoryMovement.create({ data: { inventoryId: inventory.id, quantity: row.orderItem.quantity, reason: 'RETURN_RECEIVED', reference: returnId } });
    }
    const updated = await tx.returnRequest.update({ where: { id: returnId }, data: { status } });
    await recordAdminAudit({ adminId, entityType: 'ReturnRequest', entityId: returnId, action: 'RETURN_STATUS_UPDATED',
      previousValue: { status: row.status }, newValue: { status, restock }, ipAddress, transaction: tx });
    return updated;
  });
}
