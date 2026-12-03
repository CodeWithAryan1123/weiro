import { Prisma } from '@prisma/client';
import { publishedProduct } from './catalog-availability.service.js';
import { prisma } from '../utils/prisma.js';
import { getPagination } from '../utils/pagination.js';

const { sql } = Prisma;

const productInclude = {
  category: { select: { name: true } },
  images: { orderBy: { sortOrder: 'asc' }, select: { url: true } },
  variants: { where: { isActive: true }, include: { inventory: true } },
  collections: { select: { collection: { select: { slug: true } } } },
};

// Public cards only need the first image, a review summary and enough variant data for quick add.
const cardSelect = {
  id: true, slug: true, name: true, priceCents: true, compareAtCents: true,
  isNewArrival: true, isFeatured: true, category: productInclude.category,
  images: { ...productInclude.images, take: 1 },
  variants: { where: { isActive: true }, select: {
    id: true, sku: true, priceCents: true,
    inventory: { select: { quantity: true, reserved: true } },
  } },
};

function mapProduct(product, summary, cards = false) {
  const reviews = summary?._count.rating ?? 0;
  const average = summary?._avg.rating ?? 0;
  const rating = Number(average.toFixed(1));
  const variants = product.variants.map((variant) => ({
    ...variant, availableQuantity: (variant.inventory?.quantity || 0) - (variant.inventory?.reserved || 0),
  }));
  variants.sort((a, b) => (a.priceCents ?? product.priceCents) - (b.priceCents ?? product.priceCents) || a.sku.localeCompare(b.sku));
  const first = variants.find(item => item.availableQuantity > 0) || variants[0];
  const displayPrice = first?.priceCents ?? product.priceCents;
  const common = {
    id: product.id, slug: product.slug, name: product.name, category: product.category.name,
    price: displayPrice / 100,
    originalPrice: product.compareAtCents > displayPrice ? product.compareAtCents / 100 : null,
    rating, reviews, image: product.images[0]?.url || null,
    availability: first?.availableQuantity > 0 ? 'In stock' : 'Out of stock',
    tag: product.isNewArrival ? 'New' : product.isFeatured ? 'Featured' : '',
  };
  if (cards) {
    return { ...common, variants: variants.map(({ id, availableQuantity }) => ({ id, availableQuantity })) };
  }
  return {
    ...product, ...common, variants, images: product.images.map(image => image.url),
    sizes: product.variants.map(variant => variant.size || variant.name),
    weight: product.weightGrams?.toString() || '—', delivery: 'Arrives in 3–5 business days',
    care: 'Polish gently with a soft cloth and store in the supplied pouch.',
    collections: product.collections.map(({ collection }) => collection.slug),
  };
}


function numberFilter(value, label, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value) > max) {
    throw Object.assign(new Error('Invalid ' + label), { statusCode: 400 });
  }
  return Number(value);
}

export async function listProducts(query) {
  const { page, limit, skip } = getPagination(query);
  for (const key of ['category', 'collection', 'colour', 'material', 'style', 'search', 'sort', 'minPrice', 'maxPrice', 'minRating', 'availability']) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || !query[key].trim())) throw Object.assign(new Error('Invalid ' + key), { statusCode: 400 });
  }
  for (const key of ['featured', 'newArrivals', 'bestSellers']) {
    if (query[key] !== undefined && !['true', 'false'].includes(query[key])) throw Object.assign(new Error('Invalid ' + key), { statusCode: 400 });
  }
  if (query.minPrice && query.maxPrice && Number(query.minPrice) > Number(query.maxPrice)) throw Object.assign(new Error('Minimum price exceeds maximum price'), { statusCode: 400 });
  const filters = [sql`p."isActive"`, sql`EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p.id AND v."isActive")`];
  if (query.featured === 'true') filters.push(sql`p."isFeatured"`);
  if (query.newArrivals === 'true') filters.push(sql`p."isNewArrival"`);
  if (query.collection) filters.push(sql`EXISTS (SELECT 1 FROM "ProductCollection" pc JOIN "Collection" c ON c.id = pc."collectionId" WHERE pc."productId" = p.id AND c.slug = ${query.collection})`);
  if (query.category) filters.push(sql`EXISTS (SELECT 1 FROM "Category" c WHERE c.id = p."categoryId" AND c.slug = ${query.category})`);
  if (query.material) filters.push(sql`p.material = ${query.material}`);
  if (query.colour) {
    if (query.colour === 'Gold') filters.push(sql`p.material ILIKE '%gold%'`);
    else if (query.colour === 'Silver') filters.push(sql`p.material ILIKE '%silver%' AND p.material NOT ILIKE '%gold%'`);
    else throw Object.assign(new Error('Unknown metal colour'), { statusCode: 400 });
  }
  if (query.style) filters.push(sql`p.style = ${query.style}`);
  if (query.search) filters.push(sql`(strpos(lower(p.name), lower(${query.search})) > 0 OR strpos(lower(p.description), lower(${query.search})) > 0)`);
  if (query.minPrice) filters.push(sql`offer.price >= ${Math.round(numberFilter(query.minPrice, 'minimum price', 21474836.47) * 100)}`);
  if (query.maxPrice) filters.push(sql`offer.price <= ${Math.round(numberFilter(query.maxPrice, 'maximum price', 21474836.47) * 100)}`);

  // Refunds have monetary amounts only. Count units on captured payments until fully refunded.
  const recent = query.sort === 'trending' ? sql`AND pay."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days'` : Prisma.empty;
  const sold = sql`COALESCE((SELECT SUM(i.quantity) FROM "OrderItem" i JOIN "Payment" pay ON pay."orderId" = i."orderId"
    WHERE i."productId" = p.id AND pay.status = 'PAID' AND pay."razorpayPaymentId" IS NOT NULL ${recent}), 0)`;
  const rating = sql`COALESCE((SELECT round(avg(r.rating), 1) FROM "Review" r WHERE r."productId" = p.id AND r."isApproved"), 0)`;
  const best = query.bestSellers === 'true';
  const sort = query.sort || (best ? 'best-selling' : query.newArrivals === 'true' ? 'newest' : 'featured');
  const orders = new Map([
    ['featured', sql`"isFeatured" DESC, "createdAt" DESC`], ['newest', sql`"createdAt" DESC`],
    ['price-asc', sql`"priceCents" ASC`], ['price-desc', sql`"priceCents" DESC`],
    ['trending', sql`units DESC, "createdAt" DESC`], ['best-selling', sql`units DESC`], ['top-rated', sql`stars DESC`],
  ]);
  if (!orders.has(sort)) throw Object.assign(new Error('Unknown catalog sort'), { statusCode: 400 });
  const eligibility = [sql`TRUE`];
  if (best) eligibility.push(sql`units > 0`);
  if (query.minRating) eligibility.push(sql`stars >= ${numberFilter(query.minRating, 'rating', 5)}`);
  if (query.availability) {
    const stock = sql`(SELECT COALESCE(sum(i.quantity - i.reserved), 0) FROM "ProductVariant" v
      JOIN "Inventory" i ON i."variantId" = v.id WHERE v."productId" = p.id AND v."isActive")`;
    if (query.availability === 'in-stock') filters.push(sql`${stock} > 0`);
    else if (query.availability === 'low-stock') filters.push(sql`${stock} BETWEEN 1 AND 3`);
    else throw Object.assign(new Error('Unknown availability filter'), { statusCode: 400 });
  }
  // Only price-based requests need to rank variants across the full candidate set.
  const needsPrice = query.minPrice || query.maxPrice || sort === 'price-asc' || sort === 'price-desc';
  const priceJoin = needsPrice ? sql`CROSS JOIN LATERAL (
    SELECT COALESCE(v."priceCents", p."priceCents") AS price
    FROM "ProductVariant" v LEFT JOIN "Inventory" i ON i."variantId" = v.id
    WHERE v."productId" = p.id AND v."isActive"
    ORDER BY COALESCE(i.quantity > i.reserved, false) DESC, price, v.sku LIMIT 1
  ) offer` : Prisma.empty;
  return prisma.$transaction(async (tx) => {
    const [result] = await tx.$queryRaw`
      WITH candidates AS (
        SELECT p.id, p."isFeatured", p."createdAt", ${needsPrice ? sql`offer.price` : sql`p."priceCents"`} AS "priceCents",
          ${best || sort === 'best-selling' || sort === 'trending' ? sold : sql`0`} AS units,
          ${query.minRating || sort === 'top-rated' ? rating : sql`0`} AS stars
        FROM "Product" p
        ${priceJoin} WHERE ${Prisma.join(filters, ' AND ')}
      ), eligible AS (SELECT * FROM candidates WHERE ${Prisma.join(eligibility, ' AND ')})
      SELECT (SELECT count(*)::int FROM eligible) AS total,
        ARRAY(SELECT id FROM eligible ORDER BY ${orders.get(sort)}, id LIMIT ${limit} OFFSET ${skip}) AS ids
    `;
    const pagination = { page, limit, total: result.total, pages: Math.ceil(result.total / limit) };
    if (!result.ids.length) return { items: [], pagination };
    const cards = query.view === 'card';
    const rows = await tx.product.findMany({
      where: { id: { in: result.ids } },
      ...(cards ? { select: cardSelect } : { include: productInclude }),
    });
    const ratings = await tx.review.groupBy({
      by: ['productId'], where: { productId: { in: result.ids }, isApproved: true },
      _avg: { rating: true }, _count: { rating: true },
    });
    const summaries = new Map(ratings.map(row => [row.productId, row]));
    const byId = new Map(rows.map(row => [row.id, row]));
    const items = result.ids.map(id => mapProduct(byId.get(id), summaries.get(id), cards));
    return { items, pagination };
  }, { isolationLevel: 'RepeatableRead' });
}
export async function getProductBySlug(slug) {
  const product = await prisma.product.findUnique({ where: { slug, ...publishedProduct }, include: productInclude });
  if (!product) {
    const error = new Error('Product not found');
    error.statusCode = 404;
    throw error;
  }

  const summary = await prisma.review.aggregate({
    where: { productId: product.id, isApproved: true }, _avg: { rating: true }, _count: { rating: true },
  });
  return mapProduct(product, summary);
}

export async function listProductReviews(slug) {
  const product = await prisma.product.findUnique({ where: { slug, ...publishedProduct }, select: { id: true } });
  if (!product) { const error = new Error('Product not found'); error.statusCode = 404; throw error; }
  return prisma.review.findMany({ where: { productId: product.id, isApproved: true }, include: { user: { select: { firstName: true } } }, orderBy: { createdAt: 'desc' } });
}

export async function listRecommendations(slug) {
  const product = await prisma.product.findUnique({ where: { slug, ...publishedProduct }, select: { id: true, categoryId: true, collections: { select: { collectionId: true } } } });
  if (!product) { const error = new Error('Product not found'); error.statusCode = 404; throw error; }
  return prisma.product.findMany({
    where: { ...publishedProduct, id: { not: product.id }, OR: [{ categoryId: product.categoryId }, { collections: { some: { collectionId: { in: product.collections.map((item) => item.collectionId) } } } }] },
    select: { id: true, slug: true, name: true, priceCents: true, images: { select: { url: true }, orderBy: { sortOrder: 'asc' }, take: 1 } },
    take: 4,
    orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
  });
}
