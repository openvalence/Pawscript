// dev/scrub-check.mjs -- paw-5r5s in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated
// clip (dev/make-loop-clip.mjs <clip> --secs 60). The owner: "when dragging ranges or regions or anything the timeline should always
// scrub; clicking on an action or really any region should take the playhead there" (and select its range), and the pills a selected
// action's effect showed on the expanded Actions row belong on the stroke lane, over the strokes. Builds his screenshot's state (a
// split anal penetration, a handjob secondary with Blend, a selected Knotting, the Actions row expanded), then with real pointer input:
//   - where the selected Knotting's handles are painted (the Actions row's hosted layer vs the stroke lane's);
//   - a click on an action: the playhead on its start, its range;
//   - mid-drag of an action's end edge, a body, a cut, a range edge: the playhead on the dragged time;
//   - a stroke-lane handle of the Knotting dragged (its envelope's in: knot cycles have no pop, 0111066f): its param changes, the playhead follows.
//   node dev/scrub-check.mjs <clip.mp4> <out dir>
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/scrub-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
let browser, page;
for (let k = 0; ; k++) { try { ({ browser, page } = await connectTestApp()); break; } catch (e) { if (k > 150) throw e; await new Promise((r) => setTimeout(r, 2000)); } }
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const rect = (sel) => ev((s) => { const c = document.querySelector(s); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const ACT = '[data-tl-lane="actions"] canvas', RU = '[data-tl-lane="ruler"] canvas';
const V = { start: 44000, span: 6000 };
const xAt = (b, t) => b.x + ((t - V.start) / V.span) * b.w;
const now = () => ev(() => Math.round(app.player.playheadMs));   // the playhead, there at once; timeMs is the picture, seconds later on a slow file
const near = (a, b, tol = 40) => Number.isFinite(a) && Math.abs(a - b) <= tol;

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev(() => {
    app.player.pause();
    const s = [];   // synthetic strokes: what the handles shape
    for (let t = 0, k = 0; t < 60000; t += 350, k++) s.push({ at: t, pos: k % 2 ? 85 - (k % 3) * 4 : 12 + (k % 4) * 3 });
    app.transact('Synthetic strokes', () => { app.doc.axes = { ...app.doc.axes, stroke: s }; });
    app.setMode('refine');
    app.settings.set('timeline.actionsExpanded', true);
    app.layout.size('timeline', 620);   // room for the expanded row's four lanes in a 1000 px window
    const pick = (p, t) => app.commands.run('timeline.add.pick', { pick: p, t });
    pick({ type: 'base', tag: 'AN1' }, 40000);
    pick({ type: 'base', tag: 'AN1' }, 45000);   // the same act again: a split (the double edge)
    pick({ type: 'second', tag: 'handjob', t1: 53000 }, 46300);
    pick({ type: 'mod', tag: 'knotting', t1: 49000 }, 45000);
    window.__pawDev.tl.openMark = null;
  });
  await ev((V) => app.setView(V), V);
  await wait(800);
  const marks = await ev(() => app.doc.marks.map((m) => ({ id: m.id, kind: m.kind, tag: m.tag, t0: m.t0, t1: m.t1, mode: m.mode })));
  console.log('marks:', JSON.stringify(marks), 'owned fx:', JSON.stringify(await ev(() => app.doc.fx.map((e) => [e.kind, e.on, e.t0, e.t1]))));
  const knot = marks.find((m) => m.tag === 'knotting'), hand = marks.find((m) => m.kind === 'second');
  const A = await rect(ACT);
  const lanes = await ev(() => { const c = document.querySelector('[data-tl-lane="actions"] canvas'); return { h: c.clientHeight }; });
  console.log('actions row', JSON.stringify(A), JSON.stringify(lanes));
  // the expanded row's lanes: base 44, secondary 30, modifiers 30, moments 30 (action-rail.js)
  const laneY = { base: A.y + 22, secondary: A.y + 44 + 15, modifiers: A.y + 74 + 15, moments: A.y + 104 + 15 };

  // 1. click the Knotting: selected; the playhead on its start, its range selected
  await ev(() => { app.player.seek(30000); app.doc.range = null; });
  await wait(400);
  await page.mouse.click(xAt(A, 47000), laneY.modifiers);
  await wait(600);
  const sel = await ev(() => ({ mark: window.__pawDev.tl.mark, range: app.doc.range, t: Math.round(app.player.playheadMs) }));
  ok(sel.mark === knot.id, `click selects the Knotting (${sel.mark})`);
  ok(near(sel.t, 45000), `click on the Knotting: playhead at its start 45000 (got ${sel.t})`);
  ok(sel.range?.t0 === 45000 && sel.range?.t1 === 49000, `click on the Knotting: range ${JSON.stringify(sel.range)} (want 45000..49000)`);
  await page.mouse.move(10, 10); await wait(500);
  await page.screenshot({ path: `${out}/knotting-selected.png` });
  const TL = await rect('[data-tl-lane="ruler"]');
  if (TL) await page.screenshot({ path: `${out}/knotting-selected-timeline.png`, clip: { x: 0, y: Math.max(0, TL.y - 260), width: 1600, height: Math.min(1000 - Math.max(0, TL.y - 260), 700) } });

  // 2. the Knotting's handles: on the stroke lane (ModHandles: window.__modHandles), none painted on the Actions row
  const where = await ev(() => {
    const out = [];
    for (const c of document.querySelectorAll('canvas.mods')) {
      const r = c.getBoundingClientRect(), g = c.getContext('2d'), d = c.width / Math.max(1, c.clientWidth);
      let ink = 0; const img = g.getImageData(0, 0, c.width, c.height).data;
      for (let k = 3; k < img.length; k += 4) if (img[k] > 0) ink++;
      out.push({ inActions: !!c.closest('[data-tl-lane="actions"]'), y: Math.round(r.y), h: Math.round(r.height), inkPx: Math.round(ink / (d * d)) });
    }
    return { layers: out, stroke: window.__modHandles ? { sel: window.__modHandles.sel, at: window.__modHandles.at } : null };
  });
  console.log('handle layers:', JSON.stringify(where.layers));
  console.log('stroke-lane handles:', JSON.stringify(where.stroke?.sel), JSON.stringify(where.stroke?.at?.map((q) => [q.id, q.glyph, Math.round(q.x), Math.round(q.y)]) ?? null));
  const onRow = where.layers.filter((l) => l.inActions && l.inkPx > 0);
  ok(!onRow.length, `nothing painted by a handle layer on the Actions row (${onRow.map((l) => l.inkPx + ' px').join(', ') || 'none'})`);
  const fxId = await ev((id) => app.doc.fx.find((e) => e.on === id)?.id ?? null, knot.id);
  ok(where.stroke?.sel === fxId && where.stroke.at.length >= 3, `the Knotting's handles on the stroke lane (${where.stroke?.at?.length ?? 0})`);

  // 3. a stroke-lane handle dragged: its param changes, the playhead follows
  const ML = await ev(() => { for (const c of document.querySelectorAll('canvas.mods')) if (!c.closest('[data-tl-lane="actions"]')) { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; } return null; });
  // 0111066f (paw-x11iy): a Knotting is knot cycles, no pop: the last dot of its amount is the one that moves in time (paw-bmlb6.5)
  const pop = where.stroke?.at?.find((q) => q.id === 'env1');
  if (ML && pop) {
    const p0 = await ev((id) => JSON.stringify(app.doc.fx.find((e) => e.id === id) ?? null), fxId);
    const x = ML.x + pop.x, y = ML.y + pop.y;
    await page.mouse.move(x, y); await wait(200); await page.mouse.down();
    for (let k = 1; k <= 8; k++) { await page.mouse.move(x - (60 * k) / 8, y + k); await wait(40); }
    const tMid = await now(), handleT = await ev(() => window.__modHandles.at.find((q) => q.id === 'env1')?.x), want = V.start + ((handleT) / ML.w) * V.span;
    await page.screenshot({ path: `${out}/stroke-handle-drag.png`, clip: { x: 0, y: Math.max(0, ML.y - 20), width: 1600, height: ML.h + 40 } });
    await page.mouse.up(); await wait(400);
    const p1 = await ev((id) => JSON.stringify(app.doc.fx.find((e) => e.id === id) ?? null), fxId);
    ok(p1 !== p0, `the amount's end dot dragged on the stroke lane: ${p0} -> ${p1}`);
    ok(near(tMid, want, 80), `mid handle drag: playhead ${tMid} at the handle's time ${Math.round(want)}`);
  } else ok(false, 'no stroke-lane envelope handle to drag');

  // 4. drags scrub: the Knotting's end edge, the handjob body, a range edge
  async function dragAt(sel, b, y, t0, t1, label, want) {
    await ev(() => app.player.seek(20000)); await wait(300);
    await page.mouse.move(xAt(b, t0), y); await wait(150); await page.mouse.down();
    for (let k = 1; k <= 10; k++) { await page.mouse.move(xAt(b, t0 + ((t1 - t0) * k) / 10), y); await wait(40); }
    await wait(250);
    const mid = await now();
    await page.mouse.up(); await wait(400);
    const after = await now();
    ok(near(mid, want(), 60), `${label}: mid-drag playhead ${mid} (want ~${Math.round(want())}); after release ${after}`);
  }
  await dragAt(ACT, A, laneY.modifiers, 49000, 49600, 'Knotting end edge drag', () => 49600);
  await dragAt(ACT, A, laneY.secondary, 48000, 48500, 'handjob body drag', () => hand.t0 + 500);
  // a range edge on the ruler band
  await ev(() => { app.doc.range = { t0: 45000, t1: 48000 }; }); await wait(300);
  const R = await rect(RU);
  if (R) await dragAt(RU, R, R.y + 19, 48000, 48700, 'range end edge drag (ruler band)', () => 48700);
  await page.mouse.move(10, 10); await wait(400);
  await page.screenshot({ path: `${out}/end.png` });
} finally {
  console.log(fails ? `${fails} FAILED` : 'all ok');
  await browser.close().catch(() => {});
  process.exitCode = fails ? 1 : 0;
}
