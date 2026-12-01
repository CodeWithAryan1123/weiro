import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

async function until(check, description) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await check()) return;
    await delay(100);
  }
  assert.fail(description);
}

export async function withBrowser(handleApi, scenario) {
  // Build the client first, then run with CHROME_BIN pointing to a Chromium executable.
  const chromeBin = process.env.CHROME_BIN;
  assert.ok(chromeBin, 'Set CHROME_BIN to a local Chromium executable');
  const dist = new URL('../dist/', import.meta.url);
  const index = await readFile(new URL('index.html', dist));
  const profile = await mkdtemp(join(tmpdir(), 'product-detail-'));
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      const json = (data, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      return handleApi(path, req, json);
    }
    if (path.startsWith('/assets/')) {
      res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'text/css');
      res.end(await readFile(new URL('.' + path, dist)));
      return;
    }
    if (path.endsWith('.svg')) {
      res.setHeader('Content-Type', 'image/svg+xml');
      return res.end('<svg xmlns="http://www.w3.org/2000/svg"/>');
    }
    res.setHeader('Content-Type', 'text/html');
    res.end(index);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const chrome = spawn(chromeBin, ['--headless=new', '--disable-background-networking', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let socket;
  let launchError;
  chrome.on('error', error => { launchError = error; });

  try {
    let port;
    await until(async () => {
      if (launchError) throw launchError;
      port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(data => data.split('\n')[0]).catch(() => null);
      return port;
    }, 'Chrome did not open its debugging port');
    const pages = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json());
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let nextId = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      pending.get(message.id)?.(message);
    };
    async function send(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 8000);
        pending.set(id, message => {
          clearTimeout(timer);
          pending.delete(id);
          if (message.error) reject(new Error(message.error.message));
          else resolve(message.result);
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    const visible = value => until(() => run('document.body.innerText.includes(' + JSON.stringify(value) + ')'), 'Missing text: ' + value);
    const click = selector => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const press = label => run('Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === ' + JSON.stringify(label) + ').click()');

    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await scenario({ origin, send, run, visible, click, press, until });
  } finally {
    socket?.close();
    if (chrome.pid && chrome.exitCode === null) {
      const closed = once(chrome, 'exit');
      chrome.kill();
      await closed;
    }
    server.closeAllConnections();
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
