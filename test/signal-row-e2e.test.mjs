// paw-9qm: the signal row under the run in the real store and lane (Playwright + Edge headless, dev/shell.html on the mock
// backend): the source picker (Fused first, the old motion groups last), Pair by two clicks (one undo step), measured
// against (paw-o3o6t: no range overrides any more, a split does it); no g1..g4 chips anywhere (paw-57dw: the sidecar sends no motion-group channels).
// Skipped unless E2E=1:  E2E=1 node --test test/signal-row-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';
import { runCtl } from '../dev/run-bar.mjs';   // paw-o3o6t: on the Track tab the row under the run strip


describe('signal row e2e', { skip: SKIP }, () => {
  let web, page;
  const errs = [], res = {};
  before(async () => {
    web = await serve('dev/shell.html');
    page = await (await web.browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
    page.on('pageerror', (e) => errs.push(e.message));
  });
  after(() => web?.close());

  test('source, pair, against; undo; no g1..g4 chips', async () => {
      await page.goto(web.base + 'dev/shell.html?mode=track');
      await page.waitForFunction(() => window.app?.doc);
      await page.evaluate(async () => {
        const R = await import('/src/lib/runs.js'), T = await import('/src/features/tracking/tracking.svelte.js'), S = await import('/src/features/timeline/state.svelte.js');
        const fx = await (await fetch('/test/fixtures/rederive-run.json')).json();
        const tr = T.trackingFor(window.app), c = fx.auto.channels;
        app.doc.media = { ...app.doc.media, width: 1920, height: 1080 };
        app.doc.shots = [{ start_ms: 0, end_ms: 8000 }, { start_ms: 8000, end_ms: 14000 }];
        // painted parts for two characters (from the fixture's bodies)
        for (const [to, from, dy] of [['sem_c1_hips', 'who_c1', 0], ['sem_c2_hips', 'who_c2', 0], ['sem_c1_penis', 'who_c1', 0.03]]) {
          c[to + '_x'] = c[from + '_x'].map(([t, v]) => [t, v == null ? null : v + 0.01]);
          c[to + '_y'] = c[from + '_y'].map(([t, v]) => [t, v == null ? null : v + dy]);
          c[to + '_n'] = c[from + '_n'];
        }
        const notes = [0, 1].map((k) => ({ code: 'primary', scene_index: k, message: 'proj', data: { chosen: 'proj' } }));
        const run = R.makeRun({ n: 7, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: fx.auto.params, range: { start: 0, end: 14000 }, roi: null,
          result: { samples: c.proj, points: [{ at: 100, pos: 0 }, { at: 7000, pos: 100 }], scenes: fx.scenes.map((s) => ({ ...s, sign: 1 })), channels: c, notes }, frames: R.newFrames(), runs: [] });
        const RC = await import('/src/lib/runs-channel.js');
        run.points = run.points0 = RC.pointsFromChannel(run, 'proj');
        tr.runs = [run];
        app.doc.runRanges = [{ id: 'rr7', run: run.id, t0: 0, t1: 14000, layer: 0 }];   // paw-168y.4: the run's controls are the tray on its box: it plays somewhere
        app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
        tr.select(run.id);
        S.setSel?.({ active: 0, shots: [0] });
        window.TR = tr; window.RID = run.id;
        app.setView({ start: 0, span: 14000 });
        window.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      });
      await runCtl(page);
      await page.waitForSelector('.pick .src', { timeout: 8000 });
      res.row = await page.locator('.pick').first().innerText();
      // 1. the source picker: sections, the old groups last; pick Fused
      await page.locator('.pick .src').click();
      await page.waitForSelector('[role=menu]');
      res.menu = await page.locator('[role=menu]').first().innerText();
        const n0 = await page.evaluate(() => app._history.index);
      await page.getByRole('menuitemradio', { name: /^Fused/ }).click();
      await page.waitForTimeout(200);
      res.fused = await page.evaluate((n0) => ({ derive: (app.doc.shots[0].derives?.[RID] ?? app.doc.shots[0].derive), entries: app._history.index - n0, btn: document.querySelector('.pick .src').textContent.trim(), state: TR.signalState(3000)?.source, weights: Object.keys(TR.signalState(3000)?.fusion?.weightsAt || {}).length }), n0);
      // 2. Pair: two clicks in the popover
      await runCtl(page); await page.locator('.pick button', { hasText: /Pair/ }).click();   // (a string matches the depth chip pair too)
      await page.waitForSelector('.pairpop');
        await page.locator('.pairpop .k-chip', { hasText: 'Bottom penis' }).click();
      await page.locator('.pairpop .k-chip', { hasText: 'Top hips' }).click();
      await page.waitForTimeout(200);
      res.pair = await page.evaluate(() => ({ derive: (app.doc.shots[0].derives?.[RID] ?? app.doc.shots[0].derive), derive1: (app.doc.shots[1].derives?.[RID] ?? app.doc.shots[1].derive) ?? null, row: document.querySelector('.pick').innerText, state: TR.signalState(3000)?.pair, ghost: (TR.ghost(RID).script || []).length }));
      await page.evaluate(() => app.undo()); await page.waitForTimeout(100);
      res.pairUndo = await page.evaluate(() => (app.doc.shots[0].derives?.[RID] ?? app.doc.shots[0].derive)?.source ?? null);
    // the overlay's flow (paw-ufv): pairPick, then two tracker clicks
    res.pick = await page.evaluate(async () => { TR.pairPick = { first: '' }; const one = TR.pickPairPart('sem_c2_hips'); TR.pickPairPart('sem_c1_hips'); await sleep(50); const out = { one, src: (app.doc.shots[0].derives?.[RID] ?? app.doc.shots[0].derive)?.source, pick: TR.pairPick }; app.undo(); await sleep(50); return out; });
      // 3. against: none
      await runCtl(page); await page.locator('.pick button', { hasText: /^\s*vs / }).click();
      await page.getByRole('menuitemradio', { name: /^None/ }).click();
      await page.waitForTimeout(150);
      res.against = await page.evaluate(() => (app.doc.shots[0].derives?.[RID] ?? app.doc.shots[0].derive));
      // 5. g1..g4: none in the Tracker panel legend or the Shot popover
      res.gChips = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^g[1-4]( \d+%)?$/.test(b.textContent.trim())).length);
      assert.deepEqual(errs, []);
    assert.match(res.menu, /Fused[\s\S]*PARTS/i, 'Fused first, then the parts');
    assert.doesNotMatch(res.menu, /OLD MOTION GROUPS/i, 'no old motion groups submenu');
    assert.deepEqual(res.fused, { derive: { inherit: true, source: 'fused', match: true }, entries: 1, btn: 'Fused', state: 'fused', weights: res.fused.weights });
    assert.ok(res.fused.weights > 0, 'the fusion weights at t (signalState)');
    assert.deepEqual(res.pair.derive, { inherit: true, source: 'rel:sem_c1_penis:sem_c2_hips', match: true });
    assert.deepEqual(res.pair.state, { a: 'sem_c1_penis', b: 'sem_c2_hips' });
    assert.equal(res.pairUndo, 'fused', 'the pair is one undo step');
    assert.deepEqual(res.pick, { one: true, src: 'rel:sem_c2_hips:sem_c1_hips', pick: null });
    assert.deepEqual(res.against, { inherit: true, source: 'fused', against: 'none', match: true });
    assert.equal(res.gChips, 0);
  });
});
