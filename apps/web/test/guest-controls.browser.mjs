// From apps/web, build the web app, then run: node test/guest-controls.browser.mjs
// If Playwright is not installed: npm install --no-save --package-lock=false playwright@1.64.1
// Run npx playwright install chromium or set MRG_TEST_CHROMIUM to a Chrome executable.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.MRG_TEST_CHROMIUM,
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  for (const [width, height] of [[1366, 768], [390, 844], [320, 640], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
    const click = name => button(name).click();
    const guest = () => page.getByText('Skip (Offline Pass & Play Only)', { exact: true }).click();
    const stored = key => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), key);

    await page.goto(origin);
    await guest();
    for (const [name, dismiss] of [['Settings', 'Done'], ['Private Room', 'Cancel'], ['Notifications', 'Close']]) {
      const trigger = button(new RegExp('^' + name));
      await trigger.click();
      const dialog = page.getByRole('dialog', { name });
      await dialog.waitFor();
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), name);
      if (name === 'Private Room') {
        const code = dialog.getByRole('textbox');
        await code.fill('AB');
        assert.ok(await button('Join Room').isDisabled());
        await code.fill('ABC123');
        assert.ok(await button('Join Room').isEnabled());
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
      await trigger.click();
      await click(dismiss);
      await dialog.waitFor({ state: 'detached' });
    }

    await click('Profile');
    assert.equal(await page.getByRole('checkbox', { name: /privacy policy/i }).count(), 0);
    const name = page.locator('input[maxlength="20"]');
    await name.fill('Local Player');
    await click('Save');
    await page.reload();
    await guest();
    await click('Profile');
    assert.equal(await name.inputValue(), 'Local Player');
    const extras = 'mrg_profile_extras_v1';
    const before = await stored(extras);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', {
      configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); },
    }));
    await click(/Share Profile/);
    await click(/Invite Friend to Room/);
    await guest();
    assert.equal((await stored(extras)).invitesSent, before.invitesSent);
    assert.equal((await stored(extras)).privateRoomsHosted, before.privateRoomsHosted);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} }));
    await click(/Share Profile/);
    await page.getByText('Profile shared.', { exact: true }).waitFor();
    assert.equal((await stored(extras)).invitesSent, before.invitesSent + 1);

    await click(/^Daily Tasks/);
    for (let attempt = 0; attempt < 2; attempt++) {
      await click(/TODAY.S PUZZLE/i);
      await page.getByRole('status').filter({ hasText: /Could not load today's puzzle/ }).waitFor();
    }
    const progress = 'mrg_progression_v2';
    const previous = await stored(progress);
    await click(/START SOLO MATCH/i);
    await click('Pause Menu');
    await click('EXIT TO TABLE HUB');
    const current = await stored(progress);
    for (const field of ['gamesPlayed', 'gamesWon', 'gold', 'xp', 'dailyChallengeProgress']) {
      assert.equal(current[field], previous[field], field);
    }
    assert.deepEqual(current.dailyTasks, previous.dailyTasks);
    assert.deepEqual(errors, []);
    console.log('PASS guest controls at ' + width + 'x' + height);
    await context.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
