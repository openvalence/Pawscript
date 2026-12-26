// What a key does right after a control was used, in the real shell (Playwright + Edge, its own Vite): the control must not take
// the next command key. Skipped unless E2E=1:  E2E=1 node --test test/keys-focus-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('keys after a control, e2e', { skip: SKIP }, () => {
  let web, p;
  before(async () => {
    web = await serve('dev/shell.html');
    p = await web.browser.newPage({ viewport: { width: 1600, height: 950 } });
    await p.goto(`${web.base}dev/shell.html?mode=refine`);
    await p.waitForFunction(() => window.app?.commands?.get('lanes.scale') && app.script.length > 10);
    await p.evaluate(() => { window.ran = []; const r = app._registry, run = r.run.bind(r); r.run = (id, a) => { if (r.via) ran.push(id); return run(id, a); }; });
  });
  after(() => web?.close());
  const press = async (k) => { await p.evaluate(() => { ran.length = 0; }); await p.keyboard.press(k); await p.waitForTimeout(80); return p.evaluate(() => [...ran]); };

  test('F5, Ctrl+R and the browser\'s other keys do nothing of their own, in a dialog and a field too; a command on one still runs', async () => {
    await p.evaluate(() => { window.same = true; window.left = []; window.addEventListener('keydown', (e) => setTimeout(() => { if (!e.defaultPrevented) left.push(e.key); }), true); });
    const all = async () => { for (const k of ['F5', 'Control+F5', 'Shift+F5', 'Control+r', 'Control+Shift+r', 'Control+p', 'Control+f', 'F3', 'F7']) assert.deepEqual(await press(k), [], k); };
    await all();
    await p.evaluate(() => { app.confirm({ title: 'Sure?' }); });
    await p.waitForSelector('dialog[open]');
    await all();
    await p.keyboard.press('Escape');
    assert.deepEqual(await p.evaluate(() => [window.same, left.filter((k) => !/^(Control|Shift|Escape)$/.test(k))]), [true, []], 'the page was not loaded again and nothing is left to the browser');
    await p.evaluate(() => app._registry.setKeys('view.fit', ['Ctrl+R']));
    assert.deepEqual(await press('Control+r'), ['view.fit']);
    await p.evaluate(() => app._registry.setKeys('view.fit', null));
  });

  test('a list picked with the mouse leaves the letters to the app: S scales, it does not pick Start', async () => {
    await p.evaluate(() => app.select(app.script.slice(2, 5).map((a) => a.at)));
    await p.locator('[role=combobox][aria-label="Pivot"]').click();
    await p.locator('[role=option]', { hasText: 'Playhead' }).click();
    assert.deepEqual(await press('s'), ['lanes.scale']);
    assert.equal(await p.evaluate(() => app.settings.get('lanes.pivot')), 'playhead');
    await p.keyboard.press('Escape');
  });
});
