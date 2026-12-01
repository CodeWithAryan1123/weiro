import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// This dataset includes publicly documented demo accounts.
const target = URL.canParse(process.env.DATABASE_URL) && new URL(process.env.DATABASE_URL);
if (process.env.NODE_ENV === 'production' || !target || !['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || target.searchParams.has('host')) {
  throw new Error('Demo seeding requires a local development database');
}
const prisma = new PrismaClient();
const products = [
  { slug: 'sculpted-dome-ring', name: 'The Sculpted Dome Ring', category: 'rings', material: 'Sterling Silver', style: 'Minimal', priceCents: 399900, compareAtCents: 499900, isFeatured: true, isNewArrival: false, image: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1000&q=80', description: 'A bold, polished dome with a softened profile. The everyday statement piece.' },
  { slug: 'orbit-huggie-hoops', name: 'Orbit Huggie Hoops', category: 'earrings', material: 'Sterling Silver', style: 'Everyday', priceCents: 299900, compareAtCents: 349900, isFeatured: true, isNewArrival: true, image: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1000&q=80', description: 'Small hoops with a smooth, weightless curve for all-day wear.' },
  { slug: 'luna-signet-pendant', name: 'Luna Signet Pendant', category: 'pendants', material: 'Sterling Silver', style: 'Sculptural', priceCents: 449900, compareAtCents: 549900, isFeatured: true, isNewArrival: true, image: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1000&q=80', description: 'A crescent-shaped pendant inspired by the quiet pull of the moon.' },
  { slug: 'organic-cuff', name: 'Organic Cuff', category: 'bracelets', material: 'Sterling Silver', style: 'Sculptural', priceCents: 799900, isFeatured: false, isNewArrival: true, image: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=1000&q=80', description: 'An open cuff with a naturally imperfect edge, finished by hand.' },
];

async function main() {
  const categoryIds = {};
  for (const name of ['Rings', 'Earrings', 'Necklaces', 'Bracelets', 'Pendants', 'Anklets']) {
    const category = await prisma.category.upsert({ where: { slug: name.toLowerCase() }, create: { name, slug: name.toLowerCase() }, update: { name } });
    categoryIds[category.slug] = category.id;
  }
  const collectionIds = {};
  for (const name of ['Best Sellers', 'New Arrivals', 'The Form']) {
    const collection = await prisma.collection.upsert({ where: { slug: name.toLowerCase().replaceAll(' ', '-') }, create: { name, slug: name.toLowerCase().replaceAll(' ', '-') }, update: { name } });
    collectionIds[collection.slug] = collection.id;
  }
  for (const item of products) {
    const data = { slug: item.slug, name: item.name, material: item.material, style: item.style, priceCents: item.priceCents, compareAtCents: item.compareAtCents, isFeatured: item.isFeatured, isNewArrival: item.isNewArrival, description: item.description, categoryId: categoryIds[item.category], weightGrams: 5.2 };
    const product = await prisma.product.upsert({ where: { slug: item.slug }, create: { ...data, images: { create: [{ url: item.image, altText: item.name, sortOrder: 0 }] }, variants: { create: { sku: `${item.slug}-default`, name: 'Default' } } }, update: { ...data, images: { deleteMany: {}, create: [{ url: item.image, altText: item.name, sortOrder: 0 }] } } });
    const variant = await prisma.productVariant.findFirst({ where: { productId: product.id } });
    if (variant) await prisma.inventory.upsert({ where: { variantId: variant.id }, create: { productId: product.id, variantId: variant.id, quantity: 20 }, update: { quantity: 20 } });
    await prisma.productCollection.createMany({ data: [{ productId: product.id, collectionId: collectionIds['the-form'] }], skipDuplicates: true });
    if (item.isFeatured) await prisma.productCollection.upsert({ where: { productId_collectionId: { productId: product.id, collectionId: collectionIds['best-sellers'] } }, create: { productId: product.id, collectionId: collectionIds['best-sellers'] }, update: {} });
    if (item.isNewArrival) await prisma.productCollection.upsert({ where: { productId_collectionId: { productId: product.id, collectionId: collectionIds['new-arrivals'] } }, create: { productId: product.id, collectionId: collectionIds['new-arrivals'] }, update: {} });
  }
  const adminPasswordHash = await bcrypt.hash('WeiroAdmin@2026!', 12);
  await prisma.user.upsert({
    where: { email: 'admin@weiro.com' },
    create: { email: 'admin@weiro.com', firstName: 'WEIRO', lastName: 'Admin', passwordHash: adminPasswordHash, role: 'ADMIN', emailVerifiedAt: new Date() },
    update: { role: 'ADMIN', passwordHash: adminPasswordHash, emailVerifiedAt: new Date() },
  });
  const customerPasswordHash = await bcrypt.hash('WeiroDemo@2026!', 12);
  await prisma.user.upsert({
    where: { email: 'demo@weiro.com' },
    create: { email: 'demo@weiro.com', firstName: 'Demo', lastName: 'Customer', passwordHash: customerPasswordHash, emailVerifiedAt: new Date() },
    update: { passwordHash: customerPasswordHash, emailVerifiedAt: new Date() },
  });
}

main().then(() => prisma.$disconnect()).catch(async (error) => { console.error(error); await prisma.$disconnect(); process.exit(1); });
