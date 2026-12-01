import { readFile } from 'node:fs/promises';
import { Router } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';
import { publishedProduct } from '../services/catalog-availability.service.js';

const router = Router();
const origin = new URL(env.clientOrigin).origin;
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[char]);
const collectionWhere = { products: { some: { product: publishedProduct } } };

router.get('/robots.txt', (_request, response) => {
  response.type('text/plain').send(['User-agent: *', 'Allow: /', 'Disallow: /admin',
    'Disallow: /account', 'Disallow: /cart', 'Disallow: /checkout', 'Sitemap: ' + origin + '/sitemap.xml', ''].join('\n'));
});

router.get('/sitemap.xml', async (_request, response, next) => {
  try {
    const select = { slug: true };
    const [products, collections] = await Promise.all([
      prisma.product.findMany({ where: publishedProduct, select, orderBy: { slug: 'asc' } }),
      prisma.collection.findMany({ where: collectionWhere, select, orderBy: { slug: 'asc' } }),
    ]);
    const paths = ['/', '/about-us', '/shop', '/best-sellers', '/new-arrivals', '/featured', '/care',
      ...products.map(row => '/product/' + encodeURIComponent(row.slug)),
      ...collections.map(row => '/collections/' + encodeURIComponent(row.slug))];
    response.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      paths.map(path => '<url><loc>' + escape(origin + path) + '</loc></url>').join('') + '</urlset>');
  } catch (error) { next(error); }
});

router.get(['/product/:slug', '/collections/:slug'], async (request, response, next) => {
  try {
    const slug = request.params.slug;
    const isProduct = request.path.startsWith('/product/');
    const record = isProduct
      ? await prisma.product.findFirst({ where: { slug, ...publishedProduct }, select: {
        name: true, description: true, images: { select: { url: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
      } })
      : await prisma.collection.findFirst({ where: { slug, ...collectionWhere }, select: { name: true, description: true } });
    const template = await readFile(new URL('../../../client/dist/index.html', import.meta.url), 'utf8');
    if (!record) return response.status(404).type('html').send(template);
    const canonical = origin + (isProduct ? '/product/' : '/collections/') + encodeURIComponent(slug);
    const title = escape(record.name + ' | WEIRO');
    const description = escape(record.description || record.name);
    const image = record.images?.[0]?.url;
    const html = template.replace(/<title>.*?<\/title>/, () => '<title>' + title + '</title>')
      .replace(/<meta name="description"[^>]*>/, () => '<meta name="description" content="' + description + '">')
      .replace(/<meta property="og:[^>]+>/g, '')
      .replace('</head>', () => '<link rel="canonical" href="' + escape(canonical) + '">' +
        '<meta property="og:url" content="' + escape(canonical) + '">' +
        '<meta property="og:type" content="' + (isProduct ? 'product' : 'website') + '">' +
        '<meta property="og:title" content="' + title + '">' +
        '<meta property="og:description" content="' + description + '">' +
        (image ? '<meta property="og:image" content="' + escape(new URL(image, origin).href) + '">' : '') + '</head>');
    response.type('html').send(html);
  } catch (error) { next(error); }
});
export default router;
