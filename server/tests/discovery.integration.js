import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { it } from 'node:test';
import { prisma, makeVariant } from './commerce-fixtures.js';

it('serves published sitemap entries and escaped product metadata on direct visits', async () => {
  const { default: app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const variant = await makeVariant();
    const slug = randomUUID();
    await prisma.product.update({ where: { id: variant.productId }, data: { slug, name: 'Ring & chain', description: 'Light <silver>' } });
    assert.ok((await (await fetch(base + '/sitemap.xml')).text()).includes('/product/' + slug));
    const robots = await (await fetch(base + '/robots.txt')).text();
    const { env } = await import('../src/config/env.js');
    assert.ok(robots.includes('Sitemap: ' + new URL(env.clientOrigin).origin + '/sitemap.xml'));
    const page = await fetch(base + '/product/' + slug);
    assert.match(page.headers.get('content-security-policy'), /script-src [^;]*https:\/\/checkout\.razorpay\.com/);
    const html = await page.text();
    assert.ok(html.includes('content="Ring &amp; chain | WEIRO"'));
    assert.ok(html.includes('content="Light &lt;silver&gt;"'));
    assert.ok(html.includes('rel="canonical"'));
    await prisma.product.update({ where: { id: variant.productId }, data: { isActive: false } });
    assert.ok(!(await (await fetch(base + '/sitemap.xml')).text()).includes(slug));
    assert.equal((await fetch(base + '/product/' + slug)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
