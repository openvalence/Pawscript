// paw-xe4w: the "?" where Track lost its parts, in the real store and Shots strip (Playwright + Edge, dev/shell.html on the
// mock backend, headless, muted): a synthetic run whose penis share drops for 2 s; hover says who and why, a click opens
// painting on the stretch's first frame with the I-O range over it (nothing tracks by itself), right-click Checked hides it in
// one undo step.
// Skipped unless E2E=1:  E2E=1 node --test test/lost-parts-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('lost parts e2e', { skip: SKIP }, () => {
  let web, page;
  before(async () => {
    web = await serve('dev/shell.html');
    page = await (await web.browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(web.base + 'dev/shell.html?mode=edit', { timeout: 240000 });
    await page.waitForFunction(() => window.app?.doc, null, { timeout: 240000 });
    await page.evaluate(async () => {
      const R = await import('/src/lib/runs.js'), T = await import('/src/features/tracking/tracking.svelte.js');
      const tr = T.trackingFor(window.app);
      app.doc.media = { ...app.doc.media, durationMs: 10000, width: 1920, height: 1080 };
      app.doc.shots = [{ start_ms: 0, end_ms: 10000 }];
      app.doc.axes = { ...app.doc.axes, stroke: [] };   // the shell's demo script would be baked over the run
      const t = Array.from({ length: 300 }, (_, k) => k * 33);
      const pairs = (f) => t.map((x) => [x, f(x)]);
      const run = R.makeRun({ n: 3, tracker: { id: 'tapnext', name: 'TAPNext' }, params: {}, range: { start: 0, end: 9900 }, roi: null,
        result: { samples: pairs((x) => 50 + 40 * Math.sin(x / 300)), points: [{ at: 100, pos: 0 }, { at: 500, pos: 100 }, { at: 900, pos: 0 }], scenes: [{ start_ms: 0, end_ms: 9900, sign: 1 }],
          channels: { sem_penis_n: pairs((x) => (x >= 4000 && x < 6000 ? 0 : 0.1)), sem_balls_n: pairs(() => 0.05) } },
        frames: R.newFrames(), runs: [] });
      tr.runs = [run];
      app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
      app.doc.runRanges = [{ id: 'rr3', run: run.id, t0: 0, t1: 9900, layer: 0 }];
      app.view = { start: 0, span: 10000 };
      window.TR = tr;
      window.sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      await sleep(300);
    });
  });
  after(() => web?.close());

  /** The "?"'s middle on screen: the strip's canvas box and the stretch's middle (lane.js msToX). */
  const qAt = () => page.evaluate(() => {
    const q = TR.lost[0], c = document.querySelector('[data-tl-lane="scenes"] canvas').getBoundingClientRect(), v = app.view;
    return q && { x: c.x + (((q.t0 + q.t1) / 2 - v.start) / v.span) * c.width, y: c.y + 8, q: { t0: q.t0, t1: q.t1, parts: q.parts, why: q.why } };
  });

  test('the run that plays lost the penis for 2 s: one "?" over that stretch; hover says who and why', async () => {
    const at = await qAt();
    assert.ok(at, 'a "?": ' + JSON.stringify(await page.evaluate(async () => {
      const L = await import('/src/features/tracking/lost-parts.js'), r = TR.runs[0];
      return { gh: TR.ghosts.map((g) => [g.id, g.axis, (g.script || []).length]), rr: TR.runRanges, raw: TR.liveSpansOn("stroke").length, scenes: TR.scenes.length, spans: TR.liveOf('stroke')?.spans?.map((s) => [s.kind, s.id, s.t0, s.t1]), id: r.id, ch: Object.keys(r.channels || {}), st: L.lostStretches(r), n: r.channels?.sem_penis_n?.v?.slice(115, 125) };
    })));
    assert.deepEqual(at.q.parts, ['penis']);
    assert.ok(Math.abs(at.q.t0 - 4000) <= 33 && Math.abs(at.q.t1 - 6000) <= 33, JSON.stringify(at.q));
    await page.mouse.move(at.x, at.y);
    await page.waitForFunction(() => /Penis lost here/.test(document.body.innerText), null, { timeout: 5000 });
    const cur = await page.evaluate(() => document.querySelector('[data-tl-lane="scenes"] canvas').style.cursor);
    assert.equal(cur, 'pointer');
  });

  test('a click opens painting on its first frame, the I-O range over the stretch; nothing tracks', async () => {
    const at = await qAt(), runs0 = await page.evaluate(() => TR.runs.length);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => app.mode === 'track' && app.doc.range, null, { timeout: 5000 });
    await page.evaluate(() => sleep(500));
    const r = await page.evaluate(async () => {
      const G = (await import('/src/features/tracking/groups.svelte.js')).groupsFor(app);
      return { range: app.doc.range, at: Math.round(app.player.timeMs), groups: G.on, runs: TR.runs.length, busy: !!TR.busy };
    });
    assert.ok(Math.abs(r.range.t0 - at.q.t0) <= 34 && r.range.t1 === at.q.t1, JSON.stringify(r));
    assert.ok(Math.abs(r.at - r.range.t0) <= 1, JSON.stringify(r));
    assert.equal(r.groups, true);
    assert.equal(r.runs, runs0);
    assert.equal(r.busy, false);
  });

  test('right-click: Paint this stretch and Checked; Checked hides the "?" in one undo step', async () => {
    await page.evaluate(async () => { (await import('/src/features/tracking/groups.svelte.js')).groupsFor(app).toggle(false); app.setMode('edit'); });
    const at = await qAt(), n0 = await page.evaluate(() => app._history.index);
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.getByRole('menuitem', { name: /Paint this stretch/ }).waitFor({ timeout: 5000 });
    await page.getByRole('menuitem', { name: /Checked: hide this "\?"/ }).click();
    await page.waitForFunction(() => TR.lost.length === 0, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => app._history.index), n0 + 1);
    await page.evaluate(() => app.undo());
    await page.waitForFunction(() => TR.lost.length === 1, null, { timeout: 5000 });
  });
});
