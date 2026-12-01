export async function finishCouponHold(transaction, orderId, outcome) {
  const redemption = await transaction.couponRedemption.findUnique({ where: { orderId } });
  if (redemption?.status !== 'HELD') return;
  if (outcome === 'RELEASED') {
    await transaction.coupon.update({
      where: { id: redemption.couponId, uses: { gt: 0 } },
      data: { uses: { decrement: 1 } },
    });
  }
  await transaction.couponRedemption.update({ where: { orderId }, data: { status: outcome } });
}
