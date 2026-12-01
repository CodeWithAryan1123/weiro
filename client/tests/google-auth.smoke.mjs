import assert from 'node:assert/strict';
import { withBrowser } from './browser-fixture.mjs';

const user = { id: 'fixture', firstName: 'Google', lastName: 'Buyer', role: 'CUSTOMER' };
let signedIn = false;
let linked = false;
await withBrowser(async (path, req, json) => {
  if (path === '/api/auth/google/config') return json({ enabled: true });
  if (path === '/api/auth/google/challenge') return json({ clientId: 'fixture', nonce: 'local-nonce' });
  if (path === '/api/auth/google/login' || path === '/api/auth/google/link') {
    let body = '';
    for await (const chunk of req) body += chunk;
    assert.equal(JSON.parse(body).credential, 'fixture-local-nonce');
    if (path.endsWith('/link')) linked = true;
    signedIn = true;
    return json({ user });
  }
  if (path === '/api/account/me') return signedIn ? json(user) : json({}, 401);
  if (path === '/api/auth/refresh') return json({ session: 'guest' }, 401);
  return json([]);
}, async ({ origin, send, visible, press, until, run }) => {
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    let options;
    window.google = {accounts:{id:{
      initialize(config) { options = config; },
      renderButton(target) {
        const button = document.createElement('button');
        button.textContent = 'Continue with Google';
        button.onclick = () => options.callback({credential:options.client_id+'-'+options.nonce});
        target.append(button);
      }
    }}};
  ` });
  await send('Page.navigate', { url: origin + '/account?tab=profile' });
  await visible('Welcome back');
  await until(() => run("Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Continue with Google')"), 'Google login button missing');
  await press('Continue with Google');
  await visible('Edit profile');
  await until(() => run("Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Continue with Google')"), 'Google profile button missing');
  await press('Continue with Google');
  await visible('Google account linked.');
  assert.ok(signedIn && linked);
  console.log('Google sign-in, intended destination and account linking passed with the local browser fixture.');
});
