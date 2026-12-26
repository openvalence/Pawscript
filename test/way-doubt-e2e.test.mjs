// paw-7v261: the "?" on a shot Flow may have upside down, in the real store and Shots strip (as lost-parts-e2e.test.mjs: headless Edge on
// the mock backend): hover says it, a click goes to the shot, F there turns it over, Checked keeps it; either takes the "?" off.
// Skipped unless E2E=1:  E2E=1 node --test test/way-doubt-e2e.test.mjs      (SHOTS=<folder>: pictures of the strip)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('way doubt e2e', { skip: SKIP }, () => {
  let web, page;
  before(async () => {
    web = await serve('dev/shell.html');
    page = await (await web.browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(web.base + 'dev/shell.html?mode=edit', { timeout: 240000 });
    await page.waitForFunction(() => window.app?.doc, null, { timeout: 240000 });
    await page.evaluate(async () => {
      const R = await import('/src/lib/runs.js'), T = await import('/src/features/tracking/tracking.svelte.js'), tr = T.trackingFor(window.app);
      const shots = [[0, 3000], [3000, 7000], [7000, 10000]].map(([start_ms, end_ms]) => ({ start_ms, end_ms }));
      app.doc.media = { ...app.doc.media, durationMs: 10000, width: 1920, height: 1080 };
      app.doc.shots = shots.map((s) => ({ ...s }));
      app.doc.axes = { ...app.doc.axes, stroke: [] };
      const points = Array.from({ length: 25 }, (_, k) => ({ at: k * 400, pos: k % 2 ? 90 : 10 }));
      const run = R.makeRun({ n: 3, tracker: { id: 'flow_field', name: 'Flow field' }, params: {}, range: { start: 0, end: 10000 }, roi: null,
        result: { samples: points.map((p) => [p.at, p.pos / 100]), points, scenes: shots.map((s, k) => ({ ...s, sign: 1, ...(k ? { upside_down: k === 1 ? 0.7 : 0.64 } : {}) })), channels: {} }, frames: R.newFrames(), runs: [] });
      tr.runs = [run];
      app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
      app.doc.runRanges = [{ id: 'rr3', run: run.id, t0: 0, t1: 10000, layer: 0 }];
      tr.videoPath = 'C:/videos/synthetic.mp4';   // (F asks for one)
      app.setMode('scenes');
      app.view = { start: 0, span: 10000 };
      window.TR = tr;
      window.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      await sleep(300);
    });
  });
  after(() => web?.close());

  const asks = () => page.evaluate(() => TR.wayDoubts.map((q) => q.scene));
  const at = (ms) => page.evaluate((t) => { const c = document.querySelector('[data-tl-lane="scenes"] canvas').getBoundingClientRect(), v = app.view; return { x: c.x + ((t - v.start) / v.span) * c.width, y: c.y + 8, w: c.width, h: c.height, left: c.x }; }, ms);
  const shot = async (name) => { if (!process.env.SHOTS) return; const a = await at(0); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, clip: { x: Math.max(0, a.left - 120), y: Math.max(0, a.y - 150), width: Math.min(1500 - Math.max(0, a.left - 120), a.w + 130), height: 420 } }); };

  test('two doubtful shots wear it; hover says so', async () => {
    assert.deepEqual(await asks(), [1, 2]);
    const p = await at(5000);
    await page.mouse.move(p.x, p.y);
    await page.waitForFunction(() => /May be upside down/.test(document.body.innerText), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => document.querySelector('[data-tl-lane="scenes"] canvas').style.cursor), 'pointer');
    await page.evaluate(() => sleep(400));
    await shot('1-hover');
  });

  test('a click goes to the shot, nothing changes; F turns it over and the "?" goes', async () => {
    const p = await at(5000), was = await page.evaluate(() => JSON.stringify(Array.from(TR.runs[0].points.pos)));
    await page.mouse.click(p.x, p.y);
    assert.equal(await page.evaluate(() => app.mode), 'track', 'the Shots tab has no flip key');
    await page.waitForFunction(() => app.player.timeMs >= 3000 && app.player.timeMs < 7000, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => JSON.stringify(Array.from(TR.runs[0].points.pos))), was);
    assert.deepEqual(await asks(), [1, 2]);
    await page.waitForFunction(() => /runs backward here, F flips the shot/.test(document.body.innerText), null, { timeout: 5000 });
    await shot('2-click');
    await page.keyboard.press('f');
    await page.waitForFunction(() => TR.wayDoubts.length === 1, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => TR.runs[0].flips), [1]);
    await page.evaluate(() => sleep(400));
    await shot('3-flipped');
  });

  test('right-click: Flip or Checked; Checked keeps the strokes', async () => {
    const p = await at(8500), was = await page.evaluate(() => JSON.stringify(Array.from(TR.runs[0].points.pos)));
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.getByText('Checked: the right way up').waitFor({ timeout: 5000 });
    assert.ok(await page.getByText('Flip this shot').isVisible());
    await shot('4-menu');
    await page.getByText('Checked: the right way up').click();
    await page.waitForFunction(() => TR.wayDoubts.length === 0, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => JSON.stringify(Array.from(TR.runs[0].points.pos))), was);
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => TR.wayDoubts.length === 1, null, { timeout: 5000 });
  });
});
