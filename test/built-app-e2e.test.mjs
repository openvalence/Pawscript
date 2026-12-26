// The app as it ships: a real `vite build` (not the dev server), opened in headless Edge on the mock backend. The bundler puts modules
// in an order of its own, so a link between two features can be dead there and nowhere else (0.3.0: the timeline had no tracking store).
// Skipped unless E2E=1:  E2E=1 node --test test/built-app-e2e.test.mjs      (SHOTS=<folder>: pictures)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKIP, edge } from './e2e.mjs';

describe('the built app', { skip: SKIP }, () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), errors = [];
  let out, server, browser, page;
  before(async () => {
    const { build, preview } = await import('vite');
    process.env.VITE_EXPOSE_APP = '1';   // window.app and __pawDev, as in dev/test-app.mjs
    out = mkdtempSync(join(tmpdir(), 'paw-built-'));
    await build({ root, logLevel: 'error', build: { outDir: out, emptyOutDir: true, minify: false } });   // names stay readable for the first test; the order is the shipped one
    server = await preview({ root, logLevel: 'error', build: { outDir: out }, preview: { port: 0, strictPort: false } });
    browser = await edge();
    page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0], { timeout: 60000 });
    await page.waitForFunction(() => window.app?.doc && window.__pawDev, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const D = window.__pawDev, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), shots = [[0, 3000], [3000, 7000], [7000, 10000]].map(([start_ms, end_ms]) => ({ start_ms, end_ms }));
      const points = Array.from({ length: 25 }, (_, k) => ({ at: k * 400, pos: k % 2 ? 90 : 10 }));
      app.load({ axes: { stroke: [] }, media: { path: 'C:/Videos/clip.mp4', name: 'clip.mp4', durationMs: 10000, fps: 30, isVfr: false, width: 1280, height: 720 } });
      app.setMode('track');
      window.TR = D.trackingFor(app);
      await sleep(500);   // the store has taken the video: its runs start empty
      app.doc.shots = shots.map((s) => ({ ...s }));
      const tr = TR, run = D.makeRun({ n: 1, tracker: { id: 'flow_field', name: 'Flow' }, params: {}, range: { start: 0, end: 10000 }, roi: null,
        result: { samples: points.map((p) => [p.at, p.pos / 100]), points, scenes: shots.map((s) => ({ ...s, sign: 1 })), channels: {} }, frames: D.newFrames(), runs: [] });
      tr.runs = [run];
      app.doc.ghosts = [tr.ghostOf(run)];
      app.doc.runRanges = [{ id: 'rr1', run: run.id, t0: 0, t1: 10000, layer: 0 }];
      app.view = { start: 0, span: 10000 };
      await sleep(300);
    });
  });
  after(async () => { await browser?.close(); await server?.close(); if (out) rmSync(out, { recursive: true, force: true }); });
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

  test('no eager glob holds a module the bundler defines after it', () => {
    let seen = 0;
    const late = readdirSync(join(out, 'assets')).filter((f) => f.endsWith('.js')).flatMap((f) => {
      const s = readFileSync(join(out, 'assets', f), 'utf8');
      return [...s.matchAll(/Object\.assign\(\{([^}]*)\}\)/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)": ([\w$]+)/g)].filter(([, , name]) => {
        const at = s.search(new RegExp(`^(?:var|let|const) ${name.replaceAll('$', '\\$')} =`, 'm'));
        seen++;
        return at > m.index;
      }).map(([, path]) => `${path} in ${f}`));
    });
    assert.ok(seen > 20, 'the globs are found in the build');
    assert.deepEqual(late, []);
  });

  test('a tracked shot says what it plays', async () => {
    const p = await page.evaluate(() => { const c = document.querySelector('[data-tl-lane="scenes"] canvas').getBoundingClientRect(); return { x: c.x + c.width / 2, y: c.y + c.height / 2 }; });
    await page.mouse.move(p.x, p.y);
    await page.waitForFunction(() => /Live: plays its run|Not tracked yet/.test(document.body.innerText), null, { timeout: 5000 });
    await shot('1-shot');
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Not tracked yet/);
    await page.mouse.move(5, 5);
  });

  test('Delete removes a Re-normalize mark', async () => {
    await page.evaluate(() => TR.addRenorm(5000));
    await page.locator('[data-testid="renorm-marker"]').click();
    await shot('2-renorm');
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !app.doc.renorm?.length, null, { timeout: 5000 });
  });

  test('Delete removes a flipped stretch', async () => {
    await page.evaluate(() => { TR.invertRange('rr1', 4000, 6000); TR.polSel = { rid: 'rr1', st: [4000, 6000, 4000, 6000] }; });
    assert.deepEqual(await page.evaluate(() => TR.flipsOf(TR.run('run1'))), [[4000, 6000]]);
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !TR.flipsOf(TR.run('run1')).length, null, { timeout: 5000 });
  });

  test('an action offers to track the part it needs', async () => {
    await page.evaluate(() => { app.player.seek(5000); });
    await page.keyboard.press('Shift+A');
    await page.keyboard.type('fellatio');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => app.doc.marks?.length, null, { timeout: 5000 });
    assert.ok(await page.evaluate(() => TR.actChips.length), 'the store has a chip');
    await page.locator('[data-testid="act-chip"]').first().waitFor({ timeout: 5000 });
    await shot('3-chip');
  });

  test('nothing threw', () => assert.deepEqual(errors, []));
});
