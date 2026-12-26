// Run from the repository root after npm ci. Playwright is optional:
// npm install --no-save --package-lock=false playwright@1.64.1
// VITE_GOOGLE_CLIENT_ID=dummy-local-client VITE_API_URL=/qa-api npm run build
// node apps/web/test/private-room.browser.mjs
// Install Chromium with Playwright or set MRG_TEST_CHROMIUM to a local executable.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { chromium } from 'playwright';
import { preview } from 'vite';

const clientId = 'dummy-local-client';
const users = ['host', 'friend'];
const bundle = await build({ entryPoints: ['apps/cf-ws/src/index.ts'], bundle: true, write: false,
  format: 'esm', conditions: ['worker', 'browser'], external: ['cloudflare:workers'] });
const worker = new Miniflare({
  script: bundle.outputFiles[0].text, modules: true, compatibilityDate: '2025-02-04', host: '127.0.0.1', port: 0,
  durableObjects: { ROOM_RELAY: { className: 'RoomRelayDO', useSQLite: true } },
  bindings: { GOOGLE_CLIENT_ID: clientId, JWT_SECRET: randomBytes(32).toString('hex'), PUBLIC_WS_URL: 'wss://example.invalid/ws' },
  outboundService: async request => {
    const url = new URL(request.url);
    const id = url.searchParams.get('id_token');
    if (url.origin === 'https://oauth2.googleapis.com' && url.pathname === '/tokeninfo' && users.includes(id)) {
      return Response.json({ aud: clientId, sub: id, name: id });
    }
    return new Response(null, { status: 403 });
  },
});
let server, browser;
try {
  const workerURL = await worker.ready;
  server = await preview({ root: 'apps/web', preview: { host: '127.0.0.1', port: 0 } });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ executablePath: process.env.MRG_TEST_CHROMIUM,
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const errors = [];
  async function player(id, touch = false) {
    const context = await browser.newContext({ hasTouch: touch, isMobile: touch, serviceWorkers: 'block',
      viewport: touch ? { width: 390, height: 844 } : { width: 1366, height: 768 } });
    await context.addInitScript(({ id, port }) => {
      let signIn;
      window.google = { accounts: { id: { initialize: cfg => { signIn = cfg.callback; }, renderButton: node => {
        const button = document.createElement('button');
        button.textContent = 'Use dummy account';
        button.onclick = () => signIn({ credential: id });
        node.replaceChildren(button);
      } } } };
      const WebSocketImpl = window.WebSocket;
      window.WebSocket = class extends WebSocketImpl {
        constructor(address, ...args) {
          const u = new URL(address);
          if (u.hostname !== 'magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev') throw Error('External WebSocket disabled');
          super('ws://127.0.0.1:' + port + u.pathname + u.search, ...args);
        }
      };
      Object.defineProperty(window, 'RTCPeerConnection', { value: undefined });
    }, { id, port: workerURL.port });
    await context.route('**/*', async route => {
      const request = route.request();
      const u = new URL(request.url());
      if (u.origin !== origin) return route.abort();
      if (!u.pathname.startsWith('/qa-api/')) return route.continue();
      const response = await worker.dispatchFetch(new URL(u.pathname.slice(7) + u.search, workerURL),
        { method: request.method(), headers: request.headers(), body: request.postData() ?? undefined });
      await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror', e => errors.push(e.message));
    return page;
  }
  const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
  async function signIn(page, id, path = '/') {
    await page.goto(origin + path);
    await button(page, 'Use dummy account').click();
    const name = page.getByPlaceholder('Your player name');
    await name.fill(id);
    await button(page, 'SAVE & CONTINUE').click();
    await name.waitFor({ state: 'detached' });
  }
  const host = await player(users[0]);
  const friend = await player(users[1], true);
  await signIn(host, users[0]);
  await button(host, /^Private Room/).click();
  const [created] = await Promise.all([host.waitForResponse(r => r.url().endsWith('/qa-api/v1/rooms') && r.ok()),
    button(host, /Create New Room/).click()]);
  const { roomCode } = await created.json();
  await signIn(friend, users[1], '/join/' + roomCode);
  await button(friend, 'MARK READY').waitFor();
  assert.equal(new URL(friend.url()).pathname, '/');
  await friend.reload();
  // Polling must not restart the animation and trap a returning player behind the intro.
  await button(friend, 'MARK READY').click();
  const [started] = await Promise.all([host.waitForResponse(r => r.url().endsWith('/start')),
    button(host, 'START MATCH').click()]);
  assert.equal(started.status(), 200);
  await Promise.all([host, friend].map(page => button(page, 'READY').click()));
  await Promise.all([host, friend].map(page => button(page, 'Pause Menu').waitFor()));
  assert.deepEqual(errors, []);
  console.log('Passed: shared link after sign-in, lobby reload, two players ready and in the arena.');
} finally {
  await browser?.close();
  await worker.dispose();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
}
