import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

const fits = {
  chain: ['40 cm', '45 cm', '50 cm'], layer: ['40 / 45 cm'], strand: ['42 cm', '46 cm'],
  collar: ['36 cm', '40 cm'], pair: ['Pair'], ring: ['US 5', 'US 6', 'US 7', 'US 8', 'US 9'],
  open: ['Adjustable'], wrist: ['16 cm', '18 cm', '20 cm'], cuff: ['55 mm', '60 mm'],
  bangle: ['2-4', '2-6', '2-8'], slider: ['Adjustable'], ankle: ['23 cm', '25 cm', '27 cm'],
  set: ['Matching set'], pin: ['Single stud'], clip: ['One clip'], pendant: ['Pendant only'],
};
const featured = new Set(['W101','W106','W115','W116','W123','W126','W135','W137']);
const arrivals = new Set(['W103','W107','W112','W116','W119','W123','W129','W135','W137','W138','W142','W144']);
const gifts = new Set(['W102','W110','W115','W120','W128','W136','W137','W142','W144']);
const slugify = name => name.toLowerCase().replaceAll(' ', '-');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export async function importCatalogue(prisma) {
  const rows = JSON.parse(await readFile(new URL('./products.json', import.meta.url), 'utf8'));
  const photos = new Map();
  for (const row of rows) {
    const content = await readFile(new URL('./' + row.code + '.jpg', import.meta.url));
    photos.set(row.code, { id: hash(content), content });
  }
  if (new Set([...photos.values()].map(photo => photo.id)).size !== rows.length) throw Error('Duplicate catalogue image or code');
  return prisma.$transaction(async tx => {
    // Serialize repeat imports and keep administrator edits, including renamed slugs and SKUs.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(718203)`;
    let added = 0;
    for (const row of rows) {
      const id = 'weiro-studio-' + row.code;
      if (await tx.product.findUnique({ where: { id }, select: { id: true } })) continue;
      const slug = slugify(row.name);
      const categorySlug = slugify(row.category);
      const category = await tx.category.findFirst({ where: { OR: [{ slug: categorySlug }, { name: { equals: row.category, mode: 'insensitive' } }] } })
        ?? await tx.category.create({ data: { slug: categorySlug, name: row.category } });
      const photo = photos.get(row.code);
      await tx.storeImage.upsert({ where: { id: photo.id }, create: photo, update: {}, select: { id: true } });
      const material = row.metal === 'G' ? 'Gold-plated sterling silver' : 'Sterling Silver';
      const sizes = fits[row.fit];
      const product = await tx.product.create({ data: {
        id, slug, name: row.name, description: row.description, categoryId: category.id, material, style: row.style,
        priceCents: row.price * 100, isActive: true, isFeatured: featured.has(row.code), isNewArrival: arrivals.has(row.code),
        fitNotes: sizes.join(' / '), images: { create: { url: '/api/media/' + photo.id, altText: row.name + ' in ' + material } },
      } });
      for (const [index, size] of sizes.entries()) {
        const variant = await tx.productVariant.create({ data: {
          productId: id, sku: 'WEIRO-' + row.code + '-' + (index + 1), name: size, size: sizes.length > 1 ? size : null,
          priceCents: row.fit === 'chain' && index === 2 ? product.priceCents + 30000 : null,
        } });
        await tx.inventory.create({ data: { productId: id, variantId: variant.id, quantity: row.price >= 6000 ? 3 : sizes.length > 1 ? 5 : 12 } });
      }
      const edits = [];
      if (gifts.has(row.code)) edits.push(['gifts', 'Gifts']);
      if (['Minimal','Everyday'].includes(row.style)) edits.push(['the-form', 'Everyday Silver']);
      for (const [slug, name] of edits) {
        const collection = await tx.collection.upsert({ where: { slug }, create: { slug, name }, update: {} });
        await tx.productCollection.create({ data: { productId: id, collectionId: collection.id } });
      }
      added++;
    }
    return { added, skipped: rows.length - added };
  }, { timeout: 120000 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = new URL(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === 'production' || !['localhost','127.0.0.1','[::1]'].includes(target.hostname) || target.searchParams.has('host')) {
    throw Error('Sample inventory requires a local development database');
  }
  const prisma = new PrismaClient();
  try { console.log(await importCatalogue(prisma)); }
  finally { await prisma.$disconnect(); }
}
