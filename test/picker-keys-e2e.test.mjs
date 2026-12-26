// The part picker's two modes in a real browser (Playwright + Edge, its own Vite), in the labeling workspace and in the scene's Groups
// tool: A opens it for clicking (the field not focused, the painter's keys swallowed), A again closes it; Shift+A opens it for typing
// (an "a" types), or turns an open one to typing; a click into the field types too.
// Skipped unless E2E=1:  E2E=1 node --test test/picker-keys-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('picker keys e2e', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve('dev/shell.html', 'dev/tracking.html');
  });
  after(() => web?.close());

  // the same checks on either surface; G() reads the surface's groups store in the page
  async function modes(page, G) {
    const ev = (f, a) => page.evaluate(f, a);
    const state = () => ev(new Function(`const G = ${G}; const p = document.querySelector('[data-testid="groups-picker"]'), f = p?.querySelector('input.flt');
      return { open: !!G.picker, type: G.picker?.type ?? null, shown: !!p, focused: !!f && document.activeElement === f, value: f?.value ?? null, xf: !!G.xf, n: G.groups.length, name: G.groups[G.active]?.name };`));
    const press = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(150); };
    const was = (await state()).name;
    await press('a');
    let s = await state();
    assert.ok(s.open && s.shown && s.type === false && !s.focused, `A opens it for clicking, the field not focused ${JSON.stringify(s)}`);
    await press('Enter');
    s = await state();
    assert.ok(s.open && s.name === was, `Enter takes nothing he did not pick or type ${JSON.stringify(s)}`);
    await page.hover('[data-testid="groups-picker"] [data-drop-part="thigh"][data-drop-side="l"]');
    await press('Enter');
    s = await state();
    assert.ok(s.open && s.name === was, `nor the part the pointer happens to be over ${JSON.stringify(s)}`);
    await page.mouse.move(5, 700);
    await press('p'); await press('e');
    s = await state();
    assert.ok(s.open && !s.xf && s.type === true && s.focused && s.value === 'pe', `a letter types into the filter, as after Shift+A ${JSON.stringify(s)}`);
    await press('Escape'); await press('a'); await press('g');
    s = await state();
    assert.ok(s.open && !s.xf && s.value === 'g', `a painter key (G) is a letter too, it moves nothing ${JSON.stringify(s)}`);
    await press('Escape'); await press('a'); await press('a');
    s = await state();
    assert.ok(!s.open && !s.shown, `A again closes it ${JSON.stringify(s)}`);
    await press('a'); await press('Shift+A');
    s = await state();
    assert.ok(s.open && s.type === true && s.focused && s.value === '', `Shift+A in click mode: typing, still open, nothing typed ${JSON.stringify(s)}`);
    await press('a'); await press('n');
    s = await state();
    assert.ok(s.open && s.value === 'an', `in type mode an "a" types ${JSON.stringify(s)}`);
    await press('Escape');
    s = await state();
    assert.ok(!s.open, 'Escape closes it');
    await press('Shift+A');
    s = await state();
    assert.ok(s.open && s.type === true && s.focused, `Shift+A opens it for typing ${JSON.stringify(s)}`);
    await press('Escape');
    await press('a');
    await page.locator('[data-testid="groups-picker"] input.flt').click();
    await page.waitForTimeout(150);
    s = await state();
    assert.ok(s.open && s.type === true && s.focused, `a click into the field: typing ${JSON.stringify(s)}`);
    await press('Enter');
    s = await state();
    assert.ok(s.open && s.name === was, `typing with nothing typed: Enter takes nothing ${JSON.stringify(s)}`);
    await press('ArrowDown'); await press('Escape'); await press('a'); await press('p'); await press('e'); await press('Enter');
    s = await state();
    assert.ok(!s.open && /penis$/.test(s.name), `A, pe, Enter names the penis ${JSON.stringify(s)}`);
  }

  test('labeling workspace', async () => {
    const page = await (await web.browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${web.base}dev/shell.html`);
    await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const c = new OffscreenCanvas(640, 480), x = c.getContext('2d');
      x.fillStyle = '#4c5a66'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#c8b18a'; x.fillRect(200, 150, 160, 200);
      window.app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
      window.app.backend.appPaths = async () => ({ data_dir: '/data' });
      window.app.settings.set('labeling.shuffle', false);
      await window.app.commands.run('labeling.open', { folder: '/imgs' });
    });
    await page.waitForFunction(() => window.app.labeling?.on && window.app.labeling.ready, null, { timeout: 30000 });
    await page.evaluate(() => { const G = window.app.labeling.G; G.disarm(); G.active = -1; G.begin(0.4, 0.4, false); for (let y = 0.4; y <= 0.6; y += 0.02) { G.move(0.35, y); G.move(0.55, y); } G.end(); });
    await page.mouse.move(5, 700);
    await modes(page, 'window.app.labeling.G');
    assert.deepEqual(errors, []);
  });

  test("the scene's Groups tool", async () => {
    const page = await (await web.browser.newContext({ viewport: { width: 1500, height: 940 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${web.base}dev/tracking.html?video=1`);
    await page.waitForFunction(() => window.H?.groups, null, { timeout: 60000 });
    await page.evaluate(() => { const H = window.H; H.app.doc.shots = [{ start_ms: 0, end_ms: 10010 }, { start_ms: 10010, end_ms: 20020 }]; H.tr.selectTracker('fake.pinned'); H.app.player.seek(12000); });
    await page.waitForTimeout(400);
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => window.H.groups.on, null, { timeout: 10000 });
    await page.evaluate(() => { const G = window.H.groups; G.disarm(); G.active = -1; G.begin(0.4, 0.4, false); for (let y = 0.4; y <= 0.6; y += 0.02) { G.move(0.35, y); G.move(0.55, y); } G.end(); });
    await page.waitForTimeout(200);
    await modes(page, 'window.H.groups');
    assert.deepEqual(errors, []);
  });
});
