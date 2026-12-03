// Run after npm run build with CHROME_BIN set and the local catalogue API running.
import { withBrowser } from './browser-fixture.mjs';

const base = 'http://localhost:5000/api/';
const detail = 'products/azure-drop-set';
const data = {};
for (const path of ['products', 'products?sort=price-asc', 'storefront', detail,
  'products?view=card', 'products?sort=price-asc&view=card']) {
  const times = [];
  let bytes;
  for (let i = 0; i < 23; i++) {
    const start = performance.now();
    const response = await fetch(base + path);
    if (!response.ok) throw Error(path + ' returned ' + response.status);
    bytes = await response.arrayBuffer();
    if (i >= 3) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(path, { bytes: bytes.byteLength, medianMs: (times[9] + times[10]) / 2, p95Ms: times[18] });
  data[path] = JSON.parse(Buffer.from(bytes).toString());
}
for (const filter of ['bestSellers', 'featured']) {
  const path = 'products?' + filter + '=true&limit=4&view=card';
  data[path] = await (await fetch(base + path)).json();
}

await withBrowser((path, req, json) => {
  if (path === '/api/account/me') return json({}, 401);
  if (path === '/api/auth/refresh') return json({ session: 'guest' }, 401);
  if (path === '/api/cart') return json({ items: [], subtotalCents: 0 });
  const key = req.url.slice(5);
  json(data[key] ?? (key.includes('view=card') ? data['products?view=card'] : data[path.slice(5)]) ?? []);
}, async ({ origin, send, run }) => {
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['https://*', '*/api/media/*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.m = { lcp: 0, shift: 0 };
    new PerformanceObserver(list => m.lcp = list.getEntries().at(-1).startTime)
      .observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => list.getEntries().forEach(e => { if (!e.hadRecentInput) m.shift += e.value; }))
      .observe({ type: 'layout-shift', buffered: true });
  ` });
  for (let i = 0; i < 3; i++) {
    for (const path of ['/', '/shop', '/product/azure-drop-set', '/cart']) {
      await send('Page.navigate', { url: origin + path });
      await new Promise(resolve => setTimeout(resolve, 1500));
      const sample = await run(`({
        title: document.querySelector('h1')?.innerText,
        fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        ...window.m,
        js: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js'))
          .reduce((sum, r) => sum + r.decodedBodySize, 0)
      })`);
      if (!sample?.title || !sample.fcp || !sample.lcp) throw Error('Incomplete sample for ' + path);
      console.log(path, sample);
    }
  }
});
