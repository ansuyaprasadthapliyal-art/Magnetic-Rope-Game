import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 5189, strictPort: true } });
const origin = 'http://127.0.0.1:5189';
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.MRG_TEST_CHROMIUM || undefined,
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  for (const [name, viewport] of [['desktop', { width: 1366, height: 768 }], ['mobile', { width: 390, height: 844 }], ['small mobile', { width: 320, height: 640 }], ['landscape', { width: 844, height: 390 }]]) {
    const context = await browser.newContext({ viewport, hasTouch: name !== 'desktop', reducedMotion: 'reduce' });
    try {
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const visible = (locator) => locator.filter({ visible: true }).first();
      const button = (label) => visible(page.getByRole('button', { name: label }));
      const skip = async () => {
        await page.getByText('Skip (Offline Pass & Play Only)', { exact: true }).click();
        await button(/Local Play/).waitFor();
      };
      await page.goto(origin);
      await skip();
      assert.equal(await page.locator('.preloader').count(), 0);
      await page.getByText('Sign in or reconnect to play', { exact: true }).filter({ visible: true }).first().waitFor();
      await button('Profile').click();
      await page.getByRole('switch', { name: 'Haptics and vibration feedback' }).waitFor();
      assert.ok(await page.getByRole('switch', { name: 'Background music (coming soon)' }).isDisabled());
      await button('Home').click();
      assert.equal(await visible(page.getByRole('button', { name: /^Notifications/ })).count(), 1);
      await button(/^Notifications/).click();
      await page.getByText('Notifications', { exact: true }).filter({ visible: true }).first().waitFor();
      await page.keyboard.press('Escape');
      // Reload to close the inbox without depending on its animation or close-button copy.
      await page.reload();
      if (await page.getByText('Skip (Offline Pass & Play Only)', { exact: true }).count()) await skip();
      await button(/Local Play/).click();
      await page.getByText('Pass & Play Setup', { exact: true }).waitFor();
      if (name === 'landscape') await button('6P').click();
      await button('START MATCH').click();
      const board = page.locator('canvas[aria-label^="Game board"]');
      await board.waitFor();
      await board.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.arena-sr-only').innerText(), 'Aim canceled.');
      await page.keyboard.press('Enter');
      await page.getByText(/Clean drop!|CLOSE CALL!/).first().waitFor();
      if (name === 'landscape') assert.ok((await page.locator('body').innerText()).includes('6P Pass & Play'));
      if (name !== 'landscape') assert.ok((await page.locator('body').innerText()).includes('9 / 10'));
      await button('Pause Menu').click();
      await button('RESTART MATCH').click();
      await page.getByText(/Reset!/).first().waitFor();
      if (name !== 'landscape') assert.ok(!(await page.locator('body').innerText()).includes('9 / 10'));
      await button(/Draw Rope Shape/).click();
      const area = await board.boundingBox();
      await page.mouse.move(area.x + area.width * .4, area.y + area.height * .4);
      await page.mouse.down();
      await page.mouse.move(area.x + area.width * .6, area.y + area.height * .6, { steps: 12 });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.ok(await button(/Cancel Draw/).isVisible(), 'Canceled rope must not submit');
      await button(/Cancel Draw/).click();
      // Production service worker must cache the entire current shell on its first install.
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
      });
      const shellFiles = await page.evaluate(async () => {
        const name = (await caches.keys()).find(key => key.startsWith('mrg-shell-v9-'));
        return name ? (await (await caches.open(name)).keys()).map(request => request.url) : [];
      });
      assert.ok(shellFiles.some(url => url.includes('TabScreens-')));
      assert.ok(shellFiles.some(url => url.includes('RankLadderScreen-')));
      assert.ok(shellFiles.some(url => url.includes('physicsWorker-')));
      await context.setOffline(true);
      await page.reload();
      if (await page.getByText('Skip (Offline Pass & Play Only)', { exact: true }).count()) await skip();
      await button(/Local Play/).click();
      await page.getByText('Pass & Play Setup', { exact: true }).waitFor();
      await button('START MATCH').click();
      await board.waitFor();
      assert.deepEqual(errors, []);
      console.log(name + ': notifications, local setup, keyboard drop, restart, rope cancel and offline reload passed');
    } finally { await context.close(); }
  }
  // Replace the physics worker with a stalled test double. No live service is used.
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await context.addInitScript(() => {
      window.testWorkerPosts = 0;
      window.testWorkerStops = 0;
      window.Worker = class {
        postMessage() { window.testWorkerPosts += 1; }
        terminate() { window.testWorkerStops += 1; }
      };
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.getByText('Skip (Offline Pass & Play Only)', { exact: true }).click();
    await page.getByRole('button', { name: /Local Play/ }).filter({ visible: true }).first().click();
    await page.getByRole('button', { name: 'HUM', exact: true }).click();
    await page.getByRole('button', { name: 'START MATCH', exact: true }).click();
    await page.locator('canvas').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.testWorkerPosts === 1);
    await page.getByRole('button', { name: 'Pause Menu' }).click();
    await page.getByRole('button', { name: 'RESTART MATCH' }).click();
    await page.waitForFunction(() => window.testWorkerStops >= 1);
    assert.ok(!(await page.locator('body').innerText()).includes('9 / 10'));
    await page.locator('canvas').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.testWorkerPosts === 2);
    await page.waitForFunction(() => window.testWorkerStops >= 2, { timeout: 12000 });
    await page.getByText(/PLAYER 1'S TURN/i).first().waitFor({ timeout: 15000 });
    console.log('bot: restart canceled pending worker; stalled replacement fell back and advanced the turn');
  } finally { await context.close(); }
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
