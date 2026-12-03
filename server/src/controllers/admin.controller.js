import { publishedProduct } from '../services/catalog-availability.service.js';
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
  if (input.fitNotes != null && (typeof input.fitNotes !== 'string' || input.fitNotes.length > 600)) throw badInput('Measurements must be 600 characters or fewer');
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
    fitNotes: input.fitNotes === undefined ? undefined : input.fitNotes?.trim() || null,
    isFeatured: optionalBoolean(input.isFeatured, 'isFeatured', false),
    isNewArrival: optionalBoolean(input.isNewArrival, 'isNewArrival', false),
    isActive,
  };
}

function productImages(images, name) {
  if (!Array.isArray(images) || images.length > 12) throw badInput('Provide up to 12 product images');
  return images.map((image, sortOrder) => {
    const url = text(image?.url ?? image, 'image URL');
    const localImage = url.startsWith('/') && !url.startsWith('//') && !url.includes('\\');
    if (!localImage && (!URL.canParse(url) || new URL(url).protocol !== 'https:')) throw badInput('Use an HTTPS image URL or a local asset path');
    return { url, altText: text(image?.altText || name, 'image description'), sortOrder };
  });
}

function searchFilter(query) {
  if (query.search === undefined) return null;
  if (typeof query.search !== 'string' || query.search.length > 120) throw badInput('Invalid search');
  const term = query.search.trim();
  return term ? { contains: term.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } : null;
}

function stateFilter(value, options) {
  if (value !== undefined && !options.includes(value)) throw badInput('Invalid status filter');
  return value;
}

function auditDate(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badInput('Invalid date');
  const date = new Date(value);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) throw badInput('Invalid date');
  return date;
}

async function adminPage(query, model, where, select, sort = 'createdAt', direction = 'desc') {
  if (query.direction !== undefined) direction = stateFilter(query.direction, ['asc', 'desc']);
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

export async function overview(request, response, next) {
  try {
    const range = request.query.range ?? 'all';
    if (!['all', '7', '30', '90'].includes(range)) throw badInput('Invalid reporting period');
    const since = range === 'all' ? new Date(0) : new Date(Date.now() - Number(range) * 86400000);
    const [[revenue], [{ orders, pendingOrders, completedOrders }], customers, products, stockRows, recentTransactions, paymentExceptions, recentOrders, recentActivity, byStatus] = await Promise.all([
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
        JOIN "Order" AS customer_order ON customer_order.id = payment."orderId"
        LEFT JOIN refunds ON refunds."paymentId" = payment.id
        WHERE payment.status IN ('PAID', 'REFUNDED') AND payment."razorpayPaymentId" IS NOT NULL
          AND customer_order."createdAt" >= ${since}
      `,
      prisma.$queryRaw`
        SELECT count(*)::int AS orders,
          (count(*) FILTER (WHERE status IN ('PENDING', 'PAID', 'PROCESSING')))::int AS "pendingOrders",
          (count(*) FILTER (WHERE status = 'DELIVERED'))::int AS "completedOrders"
        FROM "Order"
      `,
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.product.count({ where: { isActive: true } }),
      prisma.$queryRaw`
        SELECT i.id, p.name AS product, v.name AS variant, i.quantity - i.reserved AS available,
          count(*) OVER ()::int AS total
        FROM "Inventory" i JOIN "ProductVariant" v ON v.id = i."variantId"
        JOIN "Product" p ON p.id = i."productId"
        WHERE v."isActive" AND p."isActive" AND i.quantity - i.reserved <= i."lowStockAt"
        ORDER BY available, i.id LIMIT 10
      `,
      prisma.payment.findMany({ select: { id: true, status: true, amountCents: true, order: { select: { orderNumber: true, user: { select: { email: true } } } } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 8 }),
      prisma.paymentAttempt.findMany({
        where: { reviewReason: { not: null } },
        select: { id: true, reviewReason: true, payment: { select: { order: { select: { orderNumber: true } } } } },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 8,
      }),
      prisma.order.findMany({ select: { id: true, orderNumber: true, totalCents: true, status: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 8 }),
      prisma.adminAuditLog.findMany({ select: { id: true, action: true, createdAt: true, admin: { select: { email: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 6 }),
      prisma.order.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true }),
    ]);
    response.json({
      recentOrders, recentActivity, byStatus,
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
      paymentExceptions,
    });
  } catch (error) { next(error); }
}

export async function listAudit(request, response, next) {
  try {
    const { entityType } = request.query;
    const entityTypes = ['Product', 'Inventory', 'Order', 'Coupon', 'Banner', 'PaymentRefund', 'ReturnRequest', 'Review', 'User', 'Category', 'Collection'];
    if (entityType !== undefined && !entityTypes.includes(entityType)) throw badInput('Invalid audit entity type');
    const match = searchFilter(request.query);
    const { actor, action, from, to } = request.query;
    const actorMatch = searchFilter({ search: actor }), actionMatch = searchFilter({ search: action });
    const start = auditDate(from), end = auditDate(to);
    if (start && end && start > end) throw badInput('Start date must precede end date');
    const where = {
      ...(actorMatch && { admin: { email: actorMatch } }),
      ...(actionMatch && { action: actionMatch }),
      createdAt: { gte: start, lt: end && new Date(+end + 86400000) },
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
    const status = stateFilter(request.query.status, ['Published', 'Pending']);
    if (status) where.isApproved = status === 'Published';
    response.json(await adminPage(request.query, 'review', where, {
      id: true, title: true, createdAt: true, body: true, rating: true, isApproved: true, product: { select: { name: true } },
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
    const status = stateFilter(request.query.status, ['Published', 'Archived']);
    if (status) where.isActive = status === 'Published';
    response.json(await adminPage(request.query, 'product', where, {
      id: true, name: true, slug: true, description: true, material: true, style: true, categoryId: true,
      priceCents: true, compareAtCents: true, silverPurity: true, weightGrams: true, fitNotes: true,
      images: { select: { url: true, altText: true }, orderBy: { sortOrder: 'asc' } },
      isFeatured: true, isNewArrival: true, isActive: true,
      category: { select: { name: true } }, collections: { select: { collectionId: true } },
      variants: { orderBy: { sku: 'asc' }, select: { id: true, sku: true, name: true, size: true, priceCents: true, isActive: true, inventory: { select: { quantity: true, reserved: true } } } },
    }, 'updatedAt'));
  } catch (error) { next(error); }
}

function collectionLinks(ids) {
  if (ids === undefined) return undefined;
  if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string' || !id)) throw badInput('Invalid collections');
  return [...new Set(ids)].map(collectionId => ({ collectionId }));
}

async function createVariantRow(tx, productId, variant) {
  const priceCents = variant?.price == null || variant.price === '' ? null : cents(variant.price);
  if (priceCents === 0) throw badInput('Variant price must be greater than zero');
  const row = await tx.productVariant.create({ data: { productId, name: text(variant?.name, 'variant name'),
    sku: text(variant?.sku, 'SKU'), size: variant.size ? text(variant.size, 'size') : null, priceCents } });
  await tx.inventory.create({ data: { productId, variantId: row.id, quantity: integer(variant.quantity === '' ? 0 : variant.quantity ?? 0, 'opening stock') } });
  return row;
}

export async function addVariant(req, res, next) {
  try {
    const row = await prisma.$transaction(async tx => {
      const variant = await createVariantRow(tx, req.params.id, req.body);
      await recordAdminAudit({ transaction: tx, adminId: req.userId, action: 'VARIANT_CREATED', entityType: 'Product',
        entityId: req.params.id, newValue: variant, ipAddress: req.ip });
      return variant;
    });
    res.status(201).json(row);
  } catch (error) { next(error); }
}

export async function createProduct(request, response, next) {
  try {
    const input = request.body;
    if ((input.images !== undefined && !Array.isArray(input.images)) || (input.variants !== undefined && !Array.isArray(input.variants))) throw badInput('Images and variants must be arrays');
    const product = await prisma.$transaction(async (transaction) => {
      const created = await transaction.product.create({ data: { ...productData(input), collections: { create: collectionLinks(input.collectionIds) } } });
      if (input.images?.length) {
        await transaction.productImage.createMany({ data: productImages(input.images, created.name).map(image => ({ ...image, productId: created.id })) });
      }
      for (const variant of input.variants || []) {
        await createVariantRow(transaction, created.id, variant);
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
    const images = request.body.images === undefined ? undefined : productImages(request.body.images, data.name);
    const product = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM "Product" WHERE id = ${request.params.id} FOR UPDATE`;
      const previous = await transaction.product.findUnique({ where: { id: request.params.id }, select: { name: true, slug: true, priceCents: true, compareAtCents: true, isActive: true } });
      if (!previous) throw Object.assign(new Error('Product not found'), { statusCode: 404 });
      const product = await transaction.product.update({
        where: { id: request.params.id },
        data: { ...data, ...(request.body.collectionIds !== undefined && { collections: { deleteMany: {}, create: collectionLinks(request.body.collectionIds) } }), ...(images && { images: { deleteMany: {}, create: images } }) },
        include: { category: true, images: true, variants: true },
      });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'PRODUCT_UPDATED', entityType: 'Product', entityId: product.id, previousValue: previous, newValue: { name: product.name, slug: product.slug, priceCents: product.priceCents, compareAtCents: product.compareAtCents, isActive: product.isActive }, ipAddress: request.ip });
      return product;
    });
    response.json(product);
  } catch (error) { next(error); }
}

export async function updateVariant(request, response, next) {
  try {
    const { id, variantId } = request.params;
    const { sku, name, size, price } = request.body;
    const data = { sku: text(sku, 'SKU'), name: text(name, 'variant name'),
      size: size == null || size === '' ? null : text(size, 'size'),
      priceCents: price == null || price === '' ? null : cents(price) };
    if (data.priceCents === 0) throw badInput('Variant price must be greater than zero');
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
      const previous = await tx.productVariant.findFirst({ where: { id: variantId, productId: id } });
      if (!previous) throw Object.assign(new Error('Variant not found for this product'), { statusCode: 404 });
      const updated = await tx.productVariant.update({ where: { id: variantId }, data });
      await recordAdminAudit({ transaction: tx, adminId: request.userId, action: 'VARIANT_UPDATED',
        entityType: 'Product', entityId: id, previousValue: previous, newValue: updated, ipAddress: request.ip });
      return updated;
    });
    response.json(result);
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
      status, ...(request.query.attention === 'payment' && { payment: { OR: [{ status: 'FAILED' }, { paymentAttempts: { some: { OR: [{ status: 'FAILED' }, { reviewReason: { not: null } }] } } }] } }),
      userId: request.query.customerId === undefined ? undefined : text(request.query.customerId, 'customer ID'),
      ...(match && { OR: [{ orderNumber: match }, { user: { email: match } }] }),
    };
    response.json(await adminPage(request.query, 'order', where, {
      id: true, orderNumber: true, createdAt: true, totalCents: true, status: true, inventoryStatus: true,
      user: { select: { email: true } },
      payment: { select: {
        status: true, amountCents: true, razorpayOrderId: true, razorpayPaymentId: true, refundLedgerComplete: true,
        paymentAttempts: { where: { OR: [{ reviewReason: { not: null } }, { status: 'FAILED' }] }, select: { id: true, status: true, razorpayPaymentId: true, reviewReason: true } },
        refunds: { select: { id: true, amountCents: true, status: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] },
      } },
    }));
  } catch (error) { next(error); }
}

export async function getOrderDetails(request, response, next) {
  try {
    const details = await prisma.order.findUnique({ where: { id: request.params.id }, select: {
      subtotalCents: true, shippingCents: true, discountCents: true, shippingSnapshot: true,
      shipment: { select: { carrier: true, trackingCode: true } },
      items: { select: { id: true, productName: true, sku: true, quantity: true, unitPriceCents: true } },
    } });
    if (!details) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
    response.set('Cache-Control', 'no-store').json(details);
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
    stateFilter(request.query.direction, ['asc', 'desc']);
    const where = match ? { OR: [{ product: { name: match } }, { variant: { name: match } }, { variant: { sku: match } }] } : {};
    if (stateFilter(request.query.status, ['Low stock'])) {
      const { page, limit } = getPagination({ limit: 20, ...request.query });
      const pattern = '%' + (match?.contains || '') + '%';
      const rows = await prisma.$queryRaw`
        WITH matching AS (
          SELECT i.id, i."variantId", i.quantity, i.reserved, i."lowStockAt", i."updatedAt",
            json_build_object('name', p.name) AS product, json_build_object('name', v.name, 'sku', v.sku) AS variant
          FROM "Inventory" i JOIN "Product" p ON p.id=i."productId" JOIN "ProductVariant" v ON v.id=i."variantId"
          WHERE p."isActive" AND v."isActive" AND i.quantity-i.reserved <= i."lowStockAt"
            AND (p.name ILIKE ${pattern} OR v.name ILIKE ${pattern} OR v.sku ILIKE ${pattern})
        ), summary AS (SELECT count(*)::int AS total FROM matching)
        SELECT summary.total, page_rows.* FROM summary LEFT JOIN LATERAL (
          SELECT * FROM matching ORDER BY CASE WHEN ${request.query.direction === 'asc'} THEN "updatedAt" END ASC,
            "updatedAt" DESC, id LIMIT ${limit} OFFSET LEAST(${page - 1}::bigint, GREATEST(0,(summary.total-1)/${limit})) * ${limit}
        ) page_rows ON true`;
      const total = rows[0].total, pages = Math.ceil(total / limit);
      return response.json({ items: rows.filter(row => row.id), pagination: { total, pages, limit, page: Math.min(page, pages || 1) } });
    }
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
    if (reason.length > 500) throw badInput('Keep the reason to 500 characters or fewer');
    const inventory = await prisma.$transaction(async (transaction) => {
      const [current] = await transaction.$queryRaw`SELECT quantity, reserved, "lowStockAt" FROM "Inventory" WHERE "variantId" = ${request.params.variantId} FOR UPDATE`;
      if (!current) throw Object.assign(new Error('Inventory not found'), { statusCode: 404 });
      if (current.quantity + amount < current.reserved || current.quantity + amount > 2147483647) throw Object.assign(new Error('Adjustment conflicts with available inventory'), { statusCode: 409 });
      const updated = await transaction.inventory.update({ where: { variantId: request.params.variantId }, data: { quantity: { increment: amount }, lowStockAt: request.body.lowStockAt === undefined ? undefined : integer(request.body.lowStockAt, 'low-stock threshold'), movements: { create: { quantity: amount, reason, reference: request.userId } } } });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'INVENTORY_ADJUSTED', entityType: 'Inventory', entityId: updated.id, previousValue: { quantity: current.quantity, reserved: current.reserved, lowStockAt: current.lowStockAt }, newValue: { quantity: updated.quantity, reserved: updated.reserved, lowStockAt: updated.lowStockAt, reason }, ipAddress: request.ip });
      return updated;
    });
    response.json(inventory);
  } catch (error) { next(error); }
}

export async function listCoupons(request, response, next) {
  try {
    const match = searchFilter(request.query);
    response.json(await adminPage(request.query, "coupon", match ? { code: match } : {}, { id: true, code: true, discountType: true, discountValue: true, uses: true, maxUses: true, minimumCents: true, expiresAt: true, isActive: true }));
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

export async function updateCoupon(request, response, next) {
  try {
    const { id } = request.params;
    const input = request.body;
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Coupon" WHERE id = ${id} FOR UPDATE`;
      const previous = await tx.coupon.findUnique({ where: { id } });
      if (!previous) throw Object.assign(new Error('Coupon not found'), { statusCode: 404 });
      const { discountType, discountValue, minimumCents, maxUses } = { ...previous, ...input };
      if (!['PERCENTAGE', 'FIXED'].includes(discountType)) throw badInput('Invalid discount type');
      const cap = maxUses == null || maxUses === '' ? null : integer(maxUses, 'maximum uses', 1);
      if (cap !== null && cap < previous.uses) throw badInput('Maximum uses cannot be below existing redemptions and holds');
      const expiresAt = input.expiresAt === undefined ? previous.expiresAt : input.expiresAt ? new Date(text(input.expiresAt, 'expiry date')) : null;
      if (expiresAt && !Number.isFinite(expiresAt.getTime())) throw badInput('Invalid expiry date');
      const updated = await tx.coupon.update({ where: { id }, data: {
        isActive: optionalBoolean(input.isActive, 'isActive', previous.isActive),
        discountType, discountValue: integer(discountValue, 'discount value', 1, discountType === 'PERCENTAGE' ? 100 : 2147483647),
        minimumCents: integer(minimumCents, 'minimum spend'), maxUses: cap, expiresAt,
      } });
      await recordAdminAudit({ transaction: tx, adminId: request.userId, action: 'COUPON_UPDATED',
        entityType: 'Coupon', entityId: id, previousValue: previous, newValue: updated, ipAddress: request.ip });
      return updated;
    });
    response.json(result);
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
    const [visibleCategories, visibleCollections] = await Promise.all([
      prisma.category.findMany({ select: { id: true, _count: { select: { products: { where: publishedProduct } } } } }),
      prisma.collection.findMany({ select: { id: true, _count: { select: { products: { where: { product: publishedProduct } } } } } }),
    ]);
    const withVisible = (rows, visible) => {
      const counts = new Map(visible.map(row => [row.id, row._count.products]));
      return rows.map(row => ({ ...row, publishedProducts: counts.get(row.id) ?? 0 }));
    };
    response.json({ categories: withVisible(categories, visibleCategories), collections: withVisible(collections, visibleCollections) });
  } catch (error) { next(error); }
}

function bannerData(input) {
  const imageUrl = productImages([input.imageUrl], 'Banner')[0].url;
  const href = input.href ? text(input.href, 'link') : null;
  if (href && (!href.startsWith('/') || href.startsWith('//') || href.includes('\\') || /\s/.test(href))) throw badInput('Use a storefront path beginning with /');
  return { title: text(input.title, 'title'), subtitle: input.subtitle ? text(input.subtitle, 'subtitle') : null,
    imageUrl, href, sortOrder: integer(input.sortOrder ?? 0, 'priority', -2147483648), isActive: optionalBoolean(input.isActive, 'publication', true) };
}

export async function updateBanner(req, res, next) {
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Banner" WHERE id = ${req.params.id} FOR UPDATE`;
      const before = await tx.banner.findUniqueOrThrow({ where: { id: req.params.id } });
      const after = await tx.banner.update({ where: { id: before.id }, data: bannerData({ ...before, ...req.body }) });
      await recordAdminAudit({ transaction: tx, adminId: req.userId, action: 'BANNER_UPDATED', entityType: 'Banner', entityId: before.id,
        previousValue: before, newValue: after, ipAddress: req.ip });
      return after;
    });
    res.json(result);
  } catch (error) { next(error); }
}

export async function createBanner(request, response, next) {
  try {
    const banner = await prisma.$transaction(async (transaction) => {
      const banner = await transaction.banner.create({ data: bannerData(request.body) });
      await recordAdminAudit({ transaction, adminId: request.userId, action: 'BANNER_CREATED', entityType: 'Banner', entityId: banner.id, newValue: { title: banner.title, href: banner.href }, ipAddress: request.ip });
      return banner;
    });
    response.status(201).json(banner);
  } catch (error) { next(error); }
}

export async function listBanners(request, response, next) {
  try {
    const match = searchFilter(request.query);
    response.json(await adminPage(request.query, "banner", match ? { title: match } : {}, { id: true, title: true, subtitle: true, href: true, imageUrl: true, isActive: true, sortOrder: true }, 'sortOrder', 'asc'));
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
    const match = searchFilter(request.query);
    const status = stateFilter(request.query.status, ['REQUESTED','APPROVED','REJECTED','RECEIVED','REFUNDED']);
    const where = { status, ...(match && { OR: [{ reason: match }, { order: { orderNumber: match } }, { orderItem: { productName: match } }] }) };
    const result = await adminPage({ limit: 25, ...request.query }, 'returnRequest', where, {
      id: true, orderId: true, orderItemId: true, reason: true, status: true, createdAt: true, updatedAt: true,
      order: { select: { orderNumber: true, subtotalCents: true, discountCents: true, items: true } },
      orderItem: true, refunds: { select: { status: true, amountCents: true } },
    });
    response.json({ total: result.pagination.total, pagination: result.pagination, items: result.items.map(({ order, ...row }) =>
      ({ ...row, orderNumber: order.orderNumber, maximumCents: returnLineValue(order, row.orderItemId) })) });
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

export async function listMovements(req, res, next) {
  try {
    const match = searchFilter(req.query);
    res.json(await adminPage(req.query, 'inventoryMovement', { inventory: { variantId: req.params.variantId }, ...(match && { reason: match }) },
      { id: true, createdAt: true, quantity: true, reason: true }));
  } catch (error) { next(error); }
}

export async function saveTaxonomy(req, res, next) {
  try {
    const { type, id } = req.params;
    const model = stateFilter(type, ['category', 'collection']);
    const data = { name: text(req.body.name, 'name'), slug: text(req.body.slug, 'slug'), description: req.body.description || null };
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) throw badInput('Use lowercase words separated by hyphens for the slug');
    if (data.description !== null && typeof data.description !== 'string') throw badInput('Invalid description');
    const result = await prisma.$transaction(async tx => {
      if (id && model === 'category') await tx.$queryRaw`SELECT id FROM "Category" WHERE id=${id} FOR UPDATE`;
      if (id && model === 'collection') await tx.$queryRaw`SELECT id FROM "Collection" WHERE id=${id} FOR UPDATE`;
      const before = id && await tx[model].findUniqueOrThrow({ where: { id } });
      const after = id ? await tx[model].update({ where: { id }, data }) : await tx[model].create({ data });
      await recordAdminAudit({ transaction: tx, adminId: req.userId, entityType: model === 'category' ? 'Category' : 'Collection',
        entityId: after.id, action: id ? 'TAXONOMY_UPDATED' : 'TAXONOMY_CREATED', previousValue: before, newValue: after });
      return after;
    });
    res.status(id ? 200 : 201).json(result);
  } catch (error) { next(error); }
}

export async function notifications(req, res, next) {
  try {
    const snapshot = new Date();
    const { adminReadAt } = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, select: { adminReadAt: true } });
    const window = { gt: adminReadAt ?? new Date(0), lte: snapshot };
    const [orders, returns, reviews, failedPayments, [stock]] = await Promise.all([
      prisma.order.count({ where: { createdAt: window } }),
      prisma.returnRequest.count({ where: { createdAt: window } }),
      prisma.review.count({ where: { createdAt: window } }),
      prisma.paymentAttempt.count({ where: { updatedAt: window, OR: [{ status: 'FAILED' }, { reviewReason: { not: null } }] } }),
      prisma.$queryRaw`SELECT count(*)::int AS count FROM "Inventory" i JOIN "ProductVariant" v ON v.id=i."variantId"
        JOIN "Product" p ON p.id=i."productId" WHERE p."isActive" AND v."isActive" AND i.quantity-i.reserved<=i."lowStockAt"
        AND i."updatedAt" > ${window.gt} AND i."updatedAt" <= ${snapshot}`,
    ]);
    res.json({ snapshot, orders, returns, reviews, failedPayments, lowStock: stock.count });
  } catch (error) { next(error); }
}

export async function readNotifications(req, res, next) {
  try {
    const through = new Date(text(req.body.through, 'notification timestamp'));
    if (!Number.isFinite(+through) || +through > Date.now()) throw badInput('Invalid notification timestamp');
    await prisma.user.updateMany({ where: { id: req.userId, OR: [{ adminReadAt: null }, { adminReadAt: { lt: through } }] }, data: { adminReadAt: through } });
    res.json({ through });
  } catch (error) { next(error); }
}
