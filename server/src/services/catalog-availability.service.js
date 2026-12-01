import { Prisma } from '@prisma/client';

export const publishedProduct = { isActive: true, variants: { some: { isActive: true } } };

// Shared locks let buyers proceed together while serializing sales with archive operations.
export async function lockSellableVariants(transaction, variantIds) {
  if (!variantIds.length) return new Map();
  const rows = await transaction.$queryRaw`
    SELECT v.id, v."productId" FROM "ProductVariant" v
    JOIN "Product" p ON p.id = v."productId"
    WHERE v.id IN (${Prisma.join(variantIds)}) AND v."isActive" AND p."isActive"
    ORDER BY p.id, v.id FOR SHARE OF p, v
  `;
  return new Map(rows.map(({ id, productId }) => [id, productId]));
}

export async function requireSellableItems(transaction, items) {
  const variants = await lockSellableVariants(transaction, items.map((item) => item.variantId));
  if (items.some((item) => variants.get(item.variantId) !== item.productId)) {
    throw Object.assign(new Error('One or more items are no longer available for purchase'), { statusCode: 409 });
  }
}
