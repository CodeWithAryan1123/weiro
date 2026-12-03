import { publishedProduct } from '../services/catalog-availability.service.js';
import { prisma } from '../utils/prisma.js';

const categoryCovers = new Map([
  ['earrings', 'weiro-studio-W115'],
  ['rings', 'weiro-studio-W118'],
  ['pendants', 'weiro-studio-W143'],
]);
const firstImage = { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } };

export async function getCategories(_request, response, next) {
  try { response.json(await prisma.category.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: { where: publishedProduct } } } } })); } catch (error) { next(error); }
}

export async function getCollections(_request, response, next) {
  try { response.json(await prisma.collection.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: { where: { product: publishedProduct } } } } } })); } catch (error) { next(error); }
}

export async function getStorefront(_request, response, next) {
  try {
    const now = new Date();
    const [banner, materials, categories, covers] = await Promise.all([
      prisma.banner.findFirst({
        where: { isActive: true, AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ] },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { title: true, subtitle: true, imageUrl: true, href: true },
      }),
      prisma.product.groupBy({ by: ['material'], where: publishedProduct, orderBy: { material: 'asc' } }),
      prisma.category.findMany({
        where: { products: { some: publishedProduct } }, orderBy: { name: 'asc' },
        select: { name: true, slug: true, products: {
          where: { ...publishedProduct, images: { some: {} } }, orderBy: [{ isFeatured: 'desc' }, { id: 'asc' }], take: 1,
          select: { images: firstImage },
        } },
      }),
      prisma.product.findMany({
        where: { ...publishedProduct, id: { in: [...categoryCovers.values()] } },
        select: { id: true, category: { select: { slug: true } }, images: firstImage },
      }),
    ]);
    // Fall back to a current category product when a cover is archived, moved or loses its photo.
    const photos = new Map(covers.filter(p => categoryCovers.get(p.category.slug) === p.id)
      .map(p => [p.category.slug, p.images[0]?.url]));
    response.json({ banner, materials: materials.map(row => row.material), categories: categories.map(({ name, slug, products }) => ({
      name, slug, image: photos.get(slug) || products[0]?.images[0]?.url || null,
    })) });
  } catch (error) { next(error); }
}
