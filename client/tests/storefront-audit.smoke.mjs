import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

let finish;
let submissions = 0;
const product = { id: 'ring', slug: 'ring', name: 'Silver ring', category: 'Rings', images: [], variants: [], price: 25 };
const categories = ['Rings', 'Earrings', 'Bracelets', 'Pendants'].map(name => ({
  name, slug: name.toLowerCase(), image: '/' + name.toLowerCase() + '.svg',
}));
await withBrowser((path, _req, json) => {
  if (path === '/api/account/me') return json({ id: 'buyer', firstName: 'Asha', lastName: 'Test' });
  if (path === '/api/storefront') return json({ categories, banner: null });
  if (path === '/api/newsletter') {
    submissions++;
    finish = () => json({ message: 'Subscribed' });
    return;
  }
  if (path === '/api/products/ring') return json(product);
  if (['/api/products/ring/reviews', '/api/recently-viewed', '/api/orders', '/api/addresses'].includes(path)) return json([]);
  if (path === '/api/products') return json({ items: [product], pagination: { total: 1, page: 1, pages: 1 } });
  return json({ items: [] });
}, async ({ origin, send, run, visible, click, until }) => {
  const open = path => send('Page.navigate', { url: origin + path });
  const widths = [320, 375, 768, 1024, 1440];
  const overflow = [];
  for (const width of widths) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const [route, label] of [['/', 'Silver, worn your way'], ['/shop', 'All jewellery'], ['/collections/the-form', 'Everyday Silver'], ['/product/ring', 'Product specifications'],
      ['/account?tab=unknown', 'Account overview'], ['/login', 'Welcome back'], ['/register', 'Create account'], ['/cart', 'Your bag'], ['/care', 'Client care']]) {
      await open(route);
      await until(() => run('document.body.textContent.toLowerCase().includes(' + JSON.stringify(label.toLowerCase()) + ')'), 'Missing ' + route + ' ' + label);
      if (route === '/shop' || route === '/collections/the-form') {
        await until(() => run('document.querySelector("#catalogue-title")?.textContent === ' + JSON.stringify(label)), 'Missing catalogue heading');
        assert.equal(await run(`document.querySelector('nav[aria-label="Browse jewellery"] [aria-current="page"]')?.getAttribute('href')`), route);
      }
      const excess = await run('document.documentElement.scrollWidth - document.documentElement.clientWidth');
      if (route === '/register') {
        const seen = [];
        for (let i = 0; i < 30 && seen.length < 4; i++) {
          for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          const field = await run("(() => {const el=document.activeElement; return el.matches('form input:focus-visible') && parseFloat(getComputedStyle(el).outlineWidth)>=2 && getComputedStyle(el).outlineStyle!=='none' && el.autocomplete})()");
          if (field) seen.push(field);
        }
        assert.deepEqual(seen, ['given-name', 'family-name', 'email', 'new-password']);
        const targets = await run("Array.from(document.querySelectorAll('header a[aria-label], header button[aria-label=Search]'), a=>a.getBoundingClientRect().toJSON())");
        assert.equal(targets.length, 4);
        assert.ok(targets.every((r,i)=>r.width>=44 && r.height>=44 && r.left>=0 && r.right<=width && (!i || r.left>=targets[i-1].right)));
      }
      if (excess > 1) overflow.push([width, route, excess, await run("Array.from(document.querySelectorAll('body *')).filter(e=>e.getBoundingClientRect().right>document.documentElement.clientWidth+1).slice(0,8).map(e=>e.tagName+'.'+e.className).join(',')")]);
    }
  }
  assert.deepEqual(overflow, []);
  await open('/shop?availability=In+stock&sort=Newest');
  await until(() => run(`!!document.querySelector('button[aria-label="Remove Availability filter"]')`), 'Active filter missing');
  await click('button[aria-label="Remove Availability filter"]');
  await until(() => run("location.search === '?sort=Newest'"), 'Clearing a filter changed the selected sort');
  await click('header button[aria-label="Search"]');
  await visible('Suggested searches');
  assert.equal(await run("document.activeElement.getAttribute('aria-label')"), 'Search products');
  await click('dialog button:nth-of-type(2)');
  await until(() => run("document.querySelector('dialog [role=status]')?.textContent === 'Showing 1 match'"), 'Search result count missing');
  await click('dialog button[aria-label="Close search"]');
  await until(() => run("!document.querySelector('dialog')"), 'Search did not close');
  assert.equal(await run("document.activeElement.getAttribute('aria-label')"), 'Search');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
  await open('/');
  await visible('Silver, worn your way');
  await visible('Shop by category');
  assert.equal(await run(`document.querySelector('main a[href="/shop"]').textContent.trim()`), 'Shop jewellery');
  await click('main a[href="#shop"]');
  await until(() => run("location.hash === '#shop'"), 'Category shortcut did not stay on the homepage');
  await click('#shop a[href="/category/rings"]');
  await until(() => run("location.pathname === '/category/rings'"), 'Category card did not open the catalogue');
  for (const { slug, name, image } of categories) {
    await open('/category/' + slug + '?availability=In+stock');
    await until(() => run(`(() => {
      const heading = document.querySelector('#catalogue-title');
      const banner = heading?.closest('section').querySelector('img');
      return heading?.textContent === ${JSON.stringify(name)} &&
        banner?.getAttribute('src') === ${JSON.stringify(image)} &&
        banner.complete && banner.naturalWidth > 0 &&
        document.title.startsWith(${JSON.stringify(name + ' |')});
    })()`), 'Incorrect category presentation for ' + slug);
  }
  await open('/category/anklets');
  await until(() => run("document.querySelector('#catalogue-title')?.textContent === 'Anklets' && document.body.innerText.includes('1 piece')"), 'Missing heading for category without an image');
  assert.equal(await run("!!document.querySelector('#catalogue-title').closest('section').querySelector('img')"), false);
  await open('/');
  await visible('Silver, worn your way');
  await click('button[aria-label="Open navigation"]');
  await until(() => run("!!document.querySelector('dialog[open]')"), 'Drawer did not open');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(() => run("!document.querySelector('dialog')"), 'Drawer did not close');
  await run("document.querySelector('#email').value='fixture@example.invalid'; document.querySelector('#newsletter form').requestSubmit()");
  await until(() => submissions === 1, 'Newsletter request did not reach /api/newsletter');
  assert.ok(await run("document.querySelector('#newsletter button').disabled"));
  finish();
  await until(() => run("!document.querySelector('#newsletter form')"), 'Newsletter success missing');
  console.log('Storefront viewport, drawer and newsletter regression passed.');
});
