import { finishCouponHold } from './coupon-hold.service.js';

export async function lockOrder(transaction, orderId) {
  await transaction.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR NO KEY UPDATE`;
}

export async function reserveOrderInventory(transaction, orderId, items) {
  for (const item of [...items].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
    const [inventory] = await transaction.$queryRaw`
      UPDATE "Inventory"
      SET reserved = reserved + ${item.quantity}, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "variantId" = ${item.variantId} AND reserved <= quantity - ${item.quantity}
      RETURNING id
    `;
    if (!inventory) throw Object.assign(new Error('Order stock is no longer available'), { statusCode: 409 });
    await transaction.inventoryMovement.create({
      data: { inventoryId: inventory.id, quantity: -item.quantity, reason: 'ORDER_RESERVED', reference: orderId },
    });
  }
}

export async function closeOrderReservation(transaction, order, reason) {
  const capture = reason === 'PAYMENT_CAPTURED';
  if (order.inventoryStatus !== 'RESERVED') {
    throw Object.assign(new Error('Order inventory reservation requires review'), { statusCode: 409 });
  }
  for (const item of [...order.items].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
    const inventory = await transaction.inventory.update({
      where: { variantId: item.variantId, reserved: { gte: item.quantity } },
      data: {
        reserved: { decrement: item.quantity },
        ...(capture ? { quantity: { decrement: item.quantity } } : {}),
      },
    });
    await transaction.inventoryMovement.create({
      data: {
        inventoryId: inventory.id, quantity: capture ? -item.quantity : item.quantity,
        reason, reference: order.id,
      },
    });
  }
}

export async function cancelPendingOrder(transaction, order) {
  if (order.status === 'CANCELLED') return order;
  if (order.status !== 'PENDING' || order.payment?.razorpayOrderId ||
      ['AUTHORIZED', 'PAID', 'REFUNDED'].includes(order.payment?.status)) {
    throw Object.assign(new Error('Only unpaid orders without an open payment can be cancelled'), { statusCode: 409 });
  }
  await finishCouponHold(transaction, order.id, 'RELEASED');
  if (order.inventoryStatus !== 'RELEASED') await closeOrderReservation(transaction, order, 'ORDER_CANCELLED');
  return transaction.order.update({
    where: { id: order.id },
    data: { status: 'CANCELLED', inventoryStatus: 'RELEASED' },
    include: { payment: true, shipment: true },
  });
}
