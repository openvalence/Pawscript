// dev/pan-smear-check.mjs -- paw-5jwv in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated
// clip (node dev/make-index-clip.mjs <out.mp4> 120 24) and the fake sidecar. The picture smeared when the timeline was panned:
// the Track tab's stroke lane piled up copies of the run's trace at every view it had been panned through.
//   1. a run with a dense trace (a sine, every frame) on the Track tab's stroke lane, the view on 30 s of it;
//   2. the painted pixels of the tracker layer (canvas "Tracker signals") at that view, freshly sized (a new backing store);
//   3. pan it: Shift+wheel and middle-drags over the lane, then the view back to exactly where it was;
//   4. the painted pixels again, then once more after a resize (a fresh repaint at the same view): all three must match.
//   node dev/pan-smear-check.mjs <clip>
import { resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
const clip = process.argv[2];
if (!clip) { console.error('usage: node dev/pan-smear-check.mjs <clip>'); process.exit(2); }
const { browser: b, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });

/** Painted px of the tracker layer (alpha > 40) and the most painted px in one column (one curve: a few px per column). */
const painted = () => ev(() => {
  const c = document.querySelector('.lrow[aria-label="stroke lane"] canvas[aria-label="Tracker signals"]');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0, col = 0;
  for (let x = 0; x < c.width; x++) { let k = 0; for (let y = 0; y < c.height; y++) if (d[(y * c.width + x) * 4 + 3] > 40) k++; n += k; if (k > col) col = k; }
  return { n, col, w: c.width, h: c.height };
});

try {
  const W = 1600, H = 1000;
  await page.setViewportSize({ width: W, height: H });
  await page.reload(); await page.waitForFunction(() => window.app?.project, null, { timeout: 30000 }); await wait(1500);
  for (let k = 0; k < 3; k++) {
    await ev(async (p) => {
      clearInterval(window.__noRecover);
      window.__noRecover = setInterval(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : /changed outside/.test(t) ? 'project' : /Save changes/.test(t) ? 'discard' : d.choices?.[0]?.id ?? null, { trusted: true }); }, 150);
      app.settings.set('lanes.hoverScrub', false);
      await app.project.openVideo(p, { force: true });
    }, resolve(clip));
    if (await page.waitForFunction(() => app.doc.media && (app.player.error || (app.player.ready && app.player.vw > 0)), null, { timeout: 20000 }).then(() => true, () => false)) break;
  }
  await wait(800);
  const v0 = { start: 20000, span: 30000 };
  // ---- 1: a run whose trace covers the whole clip (no seed: no mark in view, the path's only reset would be the trace's own) ----
  const pts = await ev((v0) => {
    const D = window.__pawDev, tr = D.trackingFor(app), dur = Math.round(app.durationMs);
    app.transact('check', () => { window.__pawDev.setScenes([{ start_ms: 0, end_ms: dur }]); app.doc.axes.stroke = []; });
    tr.runs = []; app.doc.ghosts = []; tr.select('');
    const proj = [];
    for (let t = 0; t <= dur; t += 1000 / 24) proj.push([Math.round(t), 0.5 + 0.4 * Math.sin(t / 210) * Math.sin(t / 2900)]);
    const run = D.makeRun({ n: 1, tracker: { id: 'flow_field', name: 'Flow field' }, params: {}, range: { start: 0, end: dur }, roi: null,
      result: { samples: proj, points: [{ at: 0, pos: 50 }, { at: dur, pos: 50 }], scenes: [{ start_ms: 0, end_ms: dur, sign: 1 }], channels: { proj } },
      frames: D.newFrames(), runs: tr.runs });
    run.points = run.points0 = D.pointsFromChannel(run, 'proj');
    // not selected (the owner's case: no run picked, or one without knots): no fit, no knot handles, nothing else in a paint resets the path
    tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select('');
    app.setMode('track'); app.player.pause(); app.player.seek(1000);
    app.layout.reset();
    app.setView(v0);
    return proj.length;
  }, v0);
  await page.waitForSelector('.lrow[aria-label="stroke lane"] canvas[aria-label="Tracker signals"]', { timeout: 15000 });
  await wait(1000);
  // ---- 2: fresh at v0 (a resize gives the canvas a new backing store) ----
  const fresh = async () => { await page.setViewportSize({ width: W - 37, height: H }); await wait(500); await page.setViewportSize({ width: W, height: H }); await wait(500); await ev((v) => app.setView(v), v0); await wait(500); return painted(); };
  const before = await fresh();
  ok(before.n > 500, `the run's trace (${pts} samples) is painted on the stroke lane at ${v0.start}-${v0.start + v0.span} ms: ${before.n} px, at most ${before.col} in a column (${before.w} x ${before.h})`);
  // ---- 3: pan with the wheel and middle-drags over the lane ----
  const box = await ev(() => { const r = document.querySelector('.lrow[aria-label="stroke lane"] .lane').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  await page.mouse.move(cx, cy);
  await page.keyboard.down('Shift');
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, i < 6 ? 120 : -90); await wait(60); }
  await page.keyboard.up('Shift');
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(cx, cy); await page.mouse.down({ button: 'middle' });
    for (let k = 1; k <= 8; k++) { await page.mouse.move(cx + (i % 2 ? -1 : 1) * k * 30, cy); await wait(30); }
    await page.mouse.up({ button: 'middle' }); await wait(80);
  }
  const moved = await ev(() => ({ ...app.view }));
  ok(Math.abs(moved.start - v0.start) > 1000, `panned (the view ended at ${Math.round(moved.start)} ms)`);
  // ---- 4: back to v0: the same painting as the fresh one ----
  await ev((v) => app.setView(v), v0); await wait(600);
  const after = await painted();
  const again = await fresh();
  const r1 = after.n / before.n, r2 = after.n / again.n;
  ok(r1 < 1.15 && r2 < 1.15 && after.col <= again.col * 1.5 + 2, `after panning, back at the same view: ${after.n} px (x${r1.toFixed(2)} the fresh paint before, x${r2.toFixed(2)} a fresh repaint after), at most ${after.col} in a column (fresh ${again.col})`);
} catch (e) { fails++; console.log('FAIL ' + (e?.stack || e)); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await b.close();
process.exit(fails ? 1 : 0);
