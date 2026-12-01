import { badInput, integer, decimal, optionalBoolean, text } from '../utils/input.js';
import { recordShipment, reviewReturn, returnLineValue } from '../services/fulfillment.service.js';
import { refundPayment } from '../services/payment-refund.service.js';
import { getPagination } from '../utils/pagination.js';
import { prisma } from '../utils/prisma.js';
import { recordAdminAudit } from '../services/audit.service.js';
import { cancelPendingOrder, lockOrder } from '../services/order-inventory.service.js';

const orderStatuses = new Set(['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'EXPIRED']);
const nextFulfillmentStatus = { PAID: 'PROCESSING', PROCESSING: 'SHIPPED', SHIPPED: 'DELIVERED' };

function cents(value) {
  return Math.round(decimal(value, 'price', 21474836.47) * 100);
}

function productData(input) {
  const priceCents = cents(input.price);
  if (!priceCents) throw badInput('Product price must be greater than zero');
  const material = text(input.material, 'material');
  const silverPurity = text(input.silverPurity ?? '925 Sterling Silver', 'silverPurity');
  const isActive = optionalBoolean(input.isActive, 'isActive', true);
  if (isActive && [material, silverPurity].some(value => /recycled/i.test(value))) {
    throw badInput('Products identified as recycled silver must remain archived.');
  }
  return {
    name: text(input.name, 'name'),
    slug: text(input.slug, 'slug'),
    description: text(input.description, 'description'),
    material,
    style: text(input.style, 'style'),
    categoryId: text(input.categoryId, 'categoryId'),
    priceCents,
    compareAtCents: input.compareAtPrice == null || input.compareAtPrice === '' ? null : cents(input.compareAtPrice),
    silverPurity,
    weightGrams: input.weightGrams == null || input.weightGrams === '' ? null : decimal(input.weightGrams, 'weightGrams', 999999.99),
    isFeatured: optionalBoolean(input.isFeatured, 'isFeatured', false),
    isNewArrival: optionalBoolean(input.isNewArrival, 'isNewArrival', false),
    isActive,
  };
}

function searchFilter(query) {
  if (query.search === undefined) return null;
  if (typeof query.search !== 'string' || query.search.length > 120) throw badInput('Invalid search');
  const term = query.search.trim();
  return term ? { contains: term.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } : null;
}

async function adminPage(query, model, where, select, sort = 'createdAt', direction = 'desc') {
  const { page, limit } = getPagination({ limit: 20, ...query });
  return prisma.$transaction(async tx => {
    const total = await tx[model].count({ where });
    const pages = Math.ceil(total / limit);
    const selectedPage = Math.min(page, Math.max(1, pages));
    const items = await tx[model].findMany({
      where, select, orderBy: [{ [sort]: direction }, { id: 'asc' }],
      take: limit, skip: (selectedPage - 1) * limit,
    });
    return { items, pagination: { total, page: selectedPage, limit, pages } };
  }, { isolationLevel: 'RepeatableRead' });
}

export async function overview(_request, response, next) {
  try {
    const [[revenue], orders, customers, products, pendingOrders, completedOrders, stockRows, recentTransactions] = await Promise.all([
      prisma.$queryRaw`
        WITH refunds AS (
          SELECT "paymentId", SUM("amountCents") AS settled
          FROM "PaymentRefund"
          WHERE status = 'PROCESSED'
          GROUP BY "paymentId"
        )
        SELECT COALESCE(SUM(payment."amountCents"), 0) AS captured,
          COALESCE(SUM(refunds.settled), 0) AS refunded,
          COALESCE(SUM(payment."amountCents" - COALESCE(refunds.settled, 0))
            FILTER (WHERE payment."refundLedgerComplete"), 0) AS net,
          COUNT(*) FILTER (WHERE NOT payment."refundLedgerComplete") AS unreconciled
        FROM "Payment" AS payment
        LEFT JOIN refunds ON refunds."paymentId" = payment.id
        WHERE payment.status IN ('PAID', 'REFUNDED') AND payment."razorpayPaymentId" IS NOT NULL
      `,
      prisma.order.count(),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.product.count({ where: { isActive: true } }),
      prisma.order.count({ where: { status: { in: ['PENDING', 'PAID', 'PROCESSING'] } } }),
      prisma.order.count({ where: { status: { in: ['DELIVERED'] } } }),
      prisma.$queryRaw`
        SELECT i.id, p.name AS product, v.name AS variant, i.quantity - i.reserved AS available,
          count(*) OVER ()::int AS total
        FROM "Inventory" i JOIN "ProductVariant" v ON v.id = i."variantId"
        JOIN "Product" p ON p.id = i."productId"
        WHERE v."isActive" AND p."isActive" AND i.quantity - i.reserved <= i."lowStockAt"
        ORDER BY available, i.id LIMIT 10
      `,
      prisma.payment.findMany({ select: { status: true, amountCents: true, order: { select: { orderNumber: true, user: { select: { email: true } } } } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 8 }),
    ]);
    response.json({
      metrics: {
        revenueCents: Number(revenue.net),
        capturedCents: Number(revenue.captured),
        refundedCents: Number(revenue.refunded),
        unreconciledRefunds: Number(revenue.unreconciled),
        orders,
        customers,
        products,
        pendingOrders,
        completedOrders,
        lowStock: stockRows[0]?.total ?? 0,
      },
      lowStock: stockRows.map(({ id, product, variant, available }) => ({ id, product: { name: product }, variant: { name: variant }, available })),
      recentTransactions,
    });
  } catch (error) { next(error); }
}

export async function listAudit(request, response, next) {
  try {
    const { entityType } = request.query;
    const entityTypes = ['Product', 'Inventory', 'Order', 'Coupon', 'Banner', 'PaymentRefund', 'ReturnRequest', 'Review'];
    if (entityType !== undefined && !entityTypes.includes(entityType)) throw badInput('Invalid audit entity type');
    const match = searchFilter(request.query);
    const where = {
      entityType,
      ...(match && { OR: [{ action: match }, { entityId: match }, { admin: { email: match } }] }),
    };
    response.set('Cache-Control', 'no-store').json(await adminPage(request.query, 'adminAuditLog', where, {
      id: true, action: true, entityType: true, entityId: true, createdAt: true,
      previousValue: true, newValue: true, admin: { select: { email: true } },
    }));
  } catch (error) { next(error); }
}

export async function listReviews(request, response, next) {
  try {
    const match = searchFilter(request.query);
    const where = match ? { OR: [{ body: match }, { title: match }, { product: { name: match } }] } : {};
    response.json(await adminPage(request.query, 'review', where, {
      id: true, title: true, body: true, rating: true, isApproved: true, product: { select: { name: true } },
    }));
  } catch (error) { next(error); }
}

export async function moderateReview(request, response, next) {
  try {
    const { isApproved } = request.body;
    if (typeof isApproved !== 'boolean') throw badInput('Choose a review publication state');
    const id = request.params.id;
    await prisma.$transaction(async transaction => {
      const [row] = await transaction.$queryRaw`SELECT "isApproved" FROM "Review" WHERE id = ${id} FOR UPDATE`;
      if (!row) throw Object.assign(new Error('Review not found'), { statusCode: 404 });
      if (row.isApproved === isApproved) return;
      await transaction.review.update({ where: { id }, data: { isApproved } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'REVIEW_PUBLICATION_UPDATED',
        entityType: 'Review', entityId: id, previousValue: row, newValue: { isApproved }, ipAddress: request.ip });
    });
    response.json({ id, isApproved });
  } catch (error) { next(error); }
}

export async function listProducts(request, response, next) {
  try {
    const match = searchFilter(request.query);
    const where = match ? { OR: [{ name: match }, { slug: match }, { variants: { some: { sku: match } } }] } : {};
    response.json(await adminPage(request.query, 'product', where, {
      id: true, name: true, slug: true, description: true, material: true, style: true, categoryId: true,
      priceCents: true, compareAtCents: true, silverPurity: true, weightGrams: true,
      isFeatured: true, isNewArrival: true, isActive: true,
      category: { select: { name: true } },
      variants: { where: { isActive: true }, select: { inventory: { select: { quantity: true, reserved: true } } } },
    }, 'updatedAt'));
  } catch (error) { next(error); }
}

export async function createProduct(request, response, next) {
  try {
    const input = request.body;
    if ((input.images !== undefined && !Array.isArray(input.images)) || (input.variants !== undefined && !Array.isArray(input.variants))) throw badInput('Images and variants must be arrays');
    const product = await prisma.$transaction(async (transaction) => {
      const created = await transaction.product.create({ data: productData(input) });
      if (input.images?.length) {
        await transaction.productImage.createMany({ data: input.images.map((image, index) => ({ productId: created.id, url: text(image?.url ?? image, 'image URL'), altText: text(image?.altText || input.name, 'image description'), sortOrder: index })) });
      }
      for (const variant of input.variants || []) {
        const createdVariant = await transaction.productVariant.create({ data: { productId: created.id, name: text(variant?.name, 'variant name'), size: variant.size ? text(variant.size, 'size') : null, sku: text(variant.sku, 'SKU'), priceCents: variant.price == null || variant.price === '' ? null : cents(variant.price) } });
        await transaction.inventory.create({ data: { productId: created.id, variantId: createdVariant.id, quantity: integer(variant.quantity === '' ? 0 : variant.quantity ?? 0, 'variant stock') } });
      }
      const result = await transaction.product.findUnique({ where: { id: created.id }, include: { images: true, variants: { include: { inventory: true } } } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'PRODUCT_CREATED', entityType: 'Product', entityId: created.id, newValue: { name: result.name, slug: result.slug, priceCents: result.priceCents }, ipAddress: request.ip });
      return result;
    });
    response.status(201).json(product);
  } catch (error) { next(error); }
}

export async function updateProduct(request, response, next) {
  try {
    const data = productData(request.body);
    const product = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM "Product" WHERE id = ${request.params.id} FOR UPDATE`;
      const previous = await transaction.product.findUnique({ where: { id: request.params.id }, select: { name: true, slug: true, priceCents: true, compareAtCents: true, isActive: true } });
      if (!previous) throw Object.assign(new Error('Product not found'), { statusCode: 404 });
      const product = await transaction.product.update({ where: { id: request.params.id }, data, include: { category: true, images: true, variants: true } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'PRODUCT_UPDATED', entityType: 'Product', entityId: product.id, previousValue: previous, newValue: { name: product.name, slug: product.slug, priceCents: product.priceCents, compareAtCents: product.compareAtCents, isActive: product.isActive }, ipAddress: request.ip });
      return product;
    });
    response.json(product);
  } catch (error) { next(error); }
}

export async function archiveProduct(request, response, next) {
  try {
    const product = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM "Product" WHERE id = ${request.params.id} FOR UPDATE`;
      const previous = await transaction.product.findUnique({ where: { id: request.params.id }, select: { isActive: true } });
      if (!previous) throw Object.assign(new Error('Product not found'), { statusCode: 404 });
      const product = await transaction.product.update({ where: { id: request.params.id }, data: { isActive: false } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'PRODUCT_ARCHIVED', entityType: 'Product', entityId: product.id, previousValue: previous, newValue: { isActive: false }, ipAddress: request.ip });
      return product;
    });
    response.json(product);
  } catch (error) { next(error); }
}

export async function listOrders(request, response, next) {
  try {
    const { status } = request.query;
    if (status !== undefined && !orderStatuses.has(status)) throw badInput('Invalid order status');
    const match = searchFilter(request.query);
    const where = {
      status,
      ...(match && { OR: [{ orderNumber: match }, { user: { email: match } }] }),
    };
    response.json(await adminPage(request.query, 'order', where, {
      id: true, orderNumber: true, createdAt: true, totalCents: true, status: true, inventoryStatus: true,
      user: { select: { email: true } },
      payment: { select: {
        status: true, amountCents: true, razorpayOrderId: true, razorpayPaymentId: true, refundLedgerComplete: true,
        paymentAttempts: { where: { reviewReason: { not: null } }, select: { id: true, razorpayPaymentId: true, reviewReason: true } },
        refunds: { select: { id: true, amountCents: true, status: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] },
      } },
    }));
  } catch (error) { next(error); }
}

export async function updateOrderStatus(request, response, next) {
  try {
    if (!orderStatuses.has(request.body.status)) throw Object.assign(new Error('Invalid order status'), { statusCode: 400 });
    const order = await prisma.$transaction(async (transaction) => {
      const id = request.params.id;
      await lockOrder(transaction, id);
      const current = await transaction.order.findUnique({ where: { id }, include: { items: true, payment: true, shipment: true } });
      if (!current) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
      const { status } = request.body;
      if (status === current.status) return current;
      if (status !== 'CANCELLED' && (nextFulfillmentStatus[current.status] !== status ||
          (current.payment?.status !== 'PAID' && !(status === 'DELIVERED' && current.payment?.status === 'REFUNDED')) || current.inventoryStatus !== 'CONSUMED')) {
        throw Object.assign(new Error('This order cannot move to the selected status'), { statusCode: 409 });
      }
      await recordShipment(transaction, current, status, request.body);
      const updated = status === 'CANCELLED'
        ? await cancelPendingOrder(transaction, current)
        : await transaction.order.update({ where: { id }, data: { status }, include: { payment: true, shipment: true } });
      await recordAdminAudit({
        adminId: request.userId, action: 'ORDER_STATUS_UPDATED', entityType: 'Order', entityId: id,
        previousValue: { status: current.status }, newValue: { status }, ipAddress: request.ip, transaction,
      });
      return updated;
    });
    response.json(order);
  } catch (error) { next(error); }
}

export async function listCustomers(request, response, next) {
  try {
    const match = searchFilter(request.query);
    const where = { role: 'CUSTOMER', ...(match && { OR: [{ firstName: match }, { lastName: match }, { email: match }] }) };
    response.json(await adminPage(request.query, 'user', where, {
      id: true, email: true, firstName: true, lastName: true, createdAt: true, _count: { select: { orders: true } },
    }));
  } catch (error) { next(error); }
}

export async function listInventory(request, response, next) {
  try {
    const match = searchFilter(request.query);
    const where = match ? { OR: [{ product: { name: match } }, { variant: { name: match } }, { variant: { sku: match } }] } : {};
    response.json(await adminPage(request.query, 'inventory', where, {
      id: true, variantId: true, quantity: true, reserved: true, lowStockAt: true,
      product: { select: { name: true } }, variant: { select: { name: true, sku: true } },
    }, 'updatedAt'));
  } catch (error) { next(error); }
}

export async function adjustInventory(request, response, next) {
  try {
    const amount = integer(request.body.quantity, 'inventory adjustment', -2147483647);
    const reason = text(request.body.reason, 'reason');
    const inventory = await prisma.$transaction(async (transaction) => {
      const [current] = await transaction.$queryRaw`SELECT quantity, reserved FROM "Inventory" WHERE "variantId" = ${request.params.variantId} FOR UPDATE`;
      if (!current) throw Object.assign(new Error('Inventory not found'), { statusCode: 404 });
      if (current.quantity + amount < current.reserved || current.quantity + amount > 2147483647) throw Object.assign(new Error('Adjustment conflicts with available inventory'), { statusCode: 409 });
      const updated = await transaction.inventory.update({ where: { variantId: request.params.variantId }, data: { quantity: { increment: amount }, movements: { create: { quantity: amount, reason, reference: request.userId } } } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'INVENTORY_ADJUSTED', entityType: 'Inventory', entityId: updated.id, previousValue: { quantity: current.quantity, reserved: current.reserved }, newValue: { quantity: updated.quantity, reserved: updated.reserved, reason }, ipAddress: request.ip });
      return updated;
    });
    response.json(inventory);
  } catch (error) { next(error); }
}

export async function listCoupons(request, response, next) {
  try {
    const match = searchFilter(request.query);
    response.json(await adminPage(request.query, "coupon", match ? { code: match } : {}, { id: true, code: true, discountType: true, discountValue: true, uses: true, maxUses: true }));
  } catch (error) { next(error); }
}

export async function createCoupon(request, response, next) {
  try {
    const { code, discountType, discountValue, minimumCents, maxUses, expiresAt } = request.body;
    if (!['FIXED', 'PERCENTAGE'].includes(discountType)) throw badInput('Invalid discount type');
    const expiry = expiresAt == null || expiresAt === '' ? null : new Date(text(expiresAt, 'expiry date'));
    if (expiry && !Number.isFinite(expiry.getTime())) throw badInput('Invalid expiry date');
    const coupon = await prisma.$transaction(async (transaction) => {
      const coupon = await transaction.coupon.create({ data: { code: text(code, 'coupon code').toUpperCase(), discountType,
        discountValue: integer(discountValue, 'discount value', 1, discountType === 'PERCENTAGE' ? 100 : 2147483647),
        minimumCents: integer(minimumCents ?? 0, 'minimum spend'),
        maxUses: maxUses == null || maxUses === '' ? null : integer(maxUses, 'maximum uses', 1), expiresAt: expiry } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'COUPON_CREATED', entityType: 'Coupon', entityId: coupon.id, newValue: { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue, maxUses: coupon.maxUses }, ipAddress: request.ip });
      return coupon;
    });
    response.status(201).json(coupon);
  } catch (error) { next(error); }
}

export async function listNewsletter(request, response, next) {
  try {
    const match = searchFilter(request.query);
    response.json(await adminPage(request.query, "newsletterSubscriber", match ? { email: match } : {}, { id: true, email: true, isConfirmed: true, createdAt: true }));
  } catch (error) { next(error); }
}

export async function listTaxonomy(_request, response, next) {
  try {
    const [categories, collections] = await Promise.all([
      prisma.category.findMany({ include: { _count: { select: { products: true } } }, orderBy: { name: 'asc' } }),
      prisma.collection.findMany({ include: { _count: { select: { products: true } } }, orderBy: { name: 'asc' } }),
    ]);
    response.json({ categories, collections });
  } catch (error) { next(error); }
}

export async function createBanner(request, response, next) {
  try {
    const { title, subtitle, imageUrl, href, sortOrder } = request.body;
    if ([subtitle, href].some((value) => value != null && typeof value !== 'string')) throw badInput('Invalid banner description or link');
    if (!title || !imageUrl) throw Object.assign(new Error('Banner title and image URL are required'), { statusCode: 400 });
    const banner = await prisma.$transaction(async (transaction) => {
      const banner = await transaction.banner.create({ data: { title: text(title, 'title'), subtitle, imageUrl: text(imageUrl, 'image URL'), href, sortOrder: integer(sortOrder ?? 0, 'sort order', -2147483648) } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'BANNER_CREATED', entityType: 'Banner', entityId: banner.id, newValue: { title: banner.title, href: banner.href }, ipAddress: request.ip });
      return banner;
    });
    response.status(201).json(banner);
  } catch (error) { next(error); }
}

export async function listBanners(request, response, next) {
  try {
    const match = searchFilter(request.query);
    response.json(await adminPage(request.query, "banner", match ? { title: match } : {}, { id: true, title: true, imageUrl: true, isActive: true, sortOrder: true }, 'sortOrder', 'asc'));
  } catch (error) { next(error); }
}

export async function archiveBanner(request, response, next) {
  try {
    const banner = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM "Banner" WHERE id = ${request.params.id} FOR UPDATE`;
      const previous = await transaction.banner.findUnique({ where: { id: request.params.id }, select: { isActive: true } });
      if (!previous) throw Object.assign(new Error('Banner not found'), { statusCode: 404 });
      const banner = await transaction.banner.update({ where: { id: request.params.id }, data: { isActive: false } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'BANNER_ARCHIVED', entityType: 'Banner', entityId: banner.id, previousValue: previous, newValue: { isActive: false }, ipAddress: request.ip });
      return banner;
    });
    response.json(banner);
  } catch (error) { next(error); }
}

export async function listReturns(request, response, next) {
  try {
    const page = integer(request.query.page ?? 1, 'page', 1, 1000000);
    const [rows, total] = await prisma.$transaction([prisma.returnRequest.findMany({
      include: { order: { select: { orderNumber: true, subtotalCents: true, discountCents: true, items: true } },
        orderItem: true, refunds: { select: { status: true, amountCents: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 25, skip: (page - 1) * 25,
    }), prisma.returnRequest.count()]);
    response.json({ total, items: rows.map(({ order, ...row }) => ({ ...row, orderNumber: order.orderNumber, maximumCents: returnLineValue(order, row.orderItemId) })) });
  } catch (error) { next(error); }
}

export async function manageReturn(request, response, next) {
  try {
    const { id: orderId, returnId } = request.params;
    const context = { orderId, returnId, adminId: request.userId, ipAddress: request.ip };
    if (request.body.status === 'REFUNDED') {
      if (!Number.isSafeInteger(request.body.amountCents) || request.body.amountCents <= 0) throw Object.assign(new Error('Enter a positive refund amount in paise'), { statusCode: 400 });
      const refund = await refundPayment({ ...context, amountCents: request.body.amountCents, idempotencyKey: request.get('Idempotency-Key') });
      response.status(['REQUESTED','PENDING'].includes(refund.status) ? 202 : 200).json({ status: refund.status, amountCents: refund.amountCents });
    } else response.json(await reviewReturn({ ...context, status: request.body.status, restock: request.body.restock }));
  } catch (error) { next(error); }
}
