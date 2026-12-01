import { publishedProduct } from '../services/catalog-availability.service.js';
import { prisma } from '../utils/prisma.js';

export async function getCategories(_request, response, next) {
  try { response.json(await prisma.category.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: { where: publishedProduct } } } } })); } catch (error) { next(error); }
}

export async function getCollections(_request, response, next) {
  try { response.json(await prisma.collection.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: { where: { product: publishedProduct } } } } } })); } catch (error) { next(error); }
}

export async function getStorefront(_request, response, next) {
  try {
    const now = new Date();
    const [banner, categories] = await Promise.all([
      prisma.banner.findFirst({
        where: { isActive: true, AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ] },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { title: true, subtitle: true, imageUrl: true, href: true },
      }),
      prisma.category.findMany({
        where: { products: { some: publishedProduct } }, orderBy: { name: 'asc' },
        select: { name: true, slug: true, products: {
          where: { ...publishedProduct, images: { some: {} } }, orderBy: [{ isFeatured: 'desc' }, { id: 'asc' }], take: 1,
          select: { images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } } },
        } },
      }),
    ]);
    response.json({ banner, categories: categories.map(({ name, slug, products }) => ({
      name, slug, image: products[0]?.images[0]?.url || null,
    })) });
  } catch (error) { next(error); }
}
