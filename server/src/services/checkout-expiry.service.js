import { logError } from '../utils/logger.js';
import { prisma } from '../utils/prisma.js';
import { finishCouponHold } from './coupon-hold.service.js';
import { closeOrderReservation, lockOrder } from './order-inventory.service.js';

export const checkoutHoldMs = 30 * 60 * 1000;
const expirablePaymentStatuses = ['PENDING', 'AUTHORIZED', 'FAILED'];
const trackedInventoryStatuses = ['RESERVED', 'RELEASED'];

export async function expireDueCheckouts(now = new Date()) {
  const eligible = {
    status: 'PENDING', paymentExpiresAt: { lte: now },
    inventoryStatus: { in: trackedInventoryStatuses },
    payment: { status: { in: expirablePaymentStatuses } },
  };
  const orders = await prisma.order.findMany({
    where: eligible, select: { id: true }, orderBy: [{ paymentExpiresAt: 'asc' }, { id: 'asc' }], take: 30,
  });
  for (const { id } of orders) {
    try {
      await prisma.$transaction(async (transaction) => {
        await lockOrder(transaction, id);
        const order = await transaction.order.findFirst({ where: { ...eligible, id }, include: { items: true } });
        if (!order) return;
        await finishCouponHold(transaction, id, 'RELEASED');
        if (order.inventoryStatus === 'RESERVED') await closeOrderReservation(transaction, order, 'ORDER_EXPIRED');
        await transaction.order.update({
          where: { id }, data: { status: 'EXPIRED', inventoryStatus: 'RELEASED' },
        });
      });
    } catch (error) {
      logError('checkout_hold_release_failed', error, { orderId: id });
    }
  }
}
