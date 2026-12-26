// paw-wjpsx: the device's stop key (Shift+Esc, Pause) in a real browser, on the whole app. Panels, menus and drags listen for Escape
// on window in the capture phase and stop it there, which was before the key guard on document looked for the stop key: with one
// of them up Shift+Esc closed it and the device ran on. The stop key is now the window's first listener (boot.js).
// Skipped unless E2E=1:  E2E=1 node --test test/stop-key-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('stop key e2e', { skip: SKIP }, () => {
  let web, page;
  before(async () => {
    web = await serve('dev/shell.html');
    page = await web.browser.newPage();
    await page.goto(web.base + 'dev/shell.html');
    await page.waitForFunction(() => window.app?.commands?.get('playback.panic'));
    await page.evaluate(() => {
      window.panics = 0;
      app._registry.byId.get('playback.panic').run = () => { window.panics++; };
    });
  }, { timeout: 300000 });
  after(() => web?.close());

  async function stops(where) {
    for (const key of ['Shift+Escape', 'Pause']) {
      const n = await page.evaluate(() => window.panics);
      await page.keyboard.press(key);
      assert.equal(await page.evaluate(() => window.panics), n + 1, `${key} ${where}`);
    }
  }

  test('on the page, in a text field and in a dialog', async () => {
    await stops('on the page');
    await page.evaluate(() => { const i = document.createElement('input'); i.id = 'stop-field'; document.body.append(i); i.focus(); });
    await stops('in a text field');
    await page.evaluate(() => { document.getElementById('stop-field').remove(); app.choose({ title: 'Check', message: 'A dialog', choices: [{ id: 'ok', label: 'OK' }] }); });
    await page.waitForSelector('dialog[open]');
    await stops('in a dialog');
    assert.ok(await page.$('dialog[open]'), 'the dialog does not take the key too');
    await page.evaluate(() => app.dialog?.resolve(null));
  });

  test('while a shortcut is being recorded (the key-capture cell owns the keyboard)', async () => {
    await page.evaluate(() => app.commands.run('palette.keys'));
    await page.locator('button.findkey').click();
    await page.waitForSelector('button.findkey.on');
    await stops('while a shortcut is recorded');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  });

  test('with a window listener that keeps every key, as a drag or a strip does', async () => {
    await page.evaluate(() => { window.swallowed = 0; window.addEventListener('keydown', (e) => { if (/^(Escape|Pause)$/.test(e.key)) window.swallowed++; e.preventDefault(); e.stopImmediatePropagation(); }, true); });
    await stops('under a listener that keeps every key');
    assert.equal(await page.evaluate(() => window.swallowed), 0, 'the stop key goes to nothing else');
  });
});
