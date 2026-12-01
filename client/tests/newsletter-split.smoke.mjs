import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createServer as createVite } from 'vite';
import { withBrowser } from './browser-fixture.mjs';

let submissions = 0;
let frontend;
const api = createServer(async (req, res) => {
  if (req.headers.origin !== frontend || req.url !== '/api/newsletter') {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', frontend);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.method === 'POST' && JSON.parse(body).email === 'fixture@example.invalid') submissions++;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ subscribed: true }));
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
let vite;
try {
  vite = await createVite({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('http://127.0.0.1:' + api.address().port + '/api') },
    server: { host: '127.0.0.1', port: 0, hmr: false },
    plugins: [{ name: 'newsletter-fixture', configureServer(server) {
      server.middlewares.use('/fixture', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<title>Newsletter fixture</title>');
      });
    } }],
  });
  await vite.listen();
  frontend = 'http://127.0.0.1:' + vite.httpServer.address().port;
  await withBrowser(() => {}, async ({ send, until, run }) => {
    await send('Page.navigate', { url: frontend + '/fixture' });
    await until(() => run("document.title === 'Newsletter fixture'"), 'Vite fixture unavailable');
    const result = await send('Runtime.evaluate', {
      expression: "import('/src/services/customerApi.js').then(api => api.subscribe('fixture@example.invalid'))",
      awaitPromise: true, returnByValue: true,
    });
    assert.equal(result.result.value?.subscribed, true, result.exceptionDetails?.exception?.description);
    assert.equal(submissions, 1);
  });
  console.log('Newsletter posted once across separate frontend and API origins.');
} finally {
  await vite?.close();
  api.closeAllConnections();
  api.close();
}
