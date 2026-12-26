// dev/device-lines-check.mjs -- paw-fdryc in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints):
// a funscript of 0.6 s strokes opened alone, the Refine tab, The Handy profile, zoomed to 6 s. Reads the stroke lane's painted base canvas:
// per device-pixel column, the line's y (the pixels in the stroke color). Straight lines on: every segment is straight (its
// columns on the chord between its points); off (View > Straight lines): the segments bend off their chords, and the paint
// times of a 10-minute script zooming and scrolling stay within a frame. Every page exception and console error fails it.
//   node dev/device-lines-check.mjs <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [out] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/device-lines-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });

// 10 minutes: 0.6 s strokes 10 <-> 90 (a slow script: every profile follows it, so the bends are the interpolation)
const actions = Array.from({ length: 1000 }, (_, i) => ({ at: 1000 + i * 600, pos: i % 2 ? 90 : 10 }));
const file = resolve(out, 'device-lines.funscript');
writeFileSync(file, JSON.stringify({ version: '1.0', actions }));

/** Per column of a lane's base canvas (lane: 0 = the first, the stroke): the mean y of its colored pixels (the line; the
 *  grid and the text are gray); [x, y] where any. */
const trace = (lane = 0) => ev((n) => {
  const c = [...document.querySelectorAll('canvas.base')].filter((k) => k.width > 200 && k.height > 60)[n], g = c.getContext('2d');
  const { width: W, height: H } = c, d = g.getImageData(0, 0, W, H).data;
  const pts = [];
  for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (d[i + 2] > 140 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) { s += y; n++; } }
    if (n) pts.push([x, s / n]);
  }
  return { W, H, pts, dpr: devicePixelRatio };
}, lane);
/** The largest distance (device px) of the traced line, at 30 / 50 / 70 % of each stroke, from the straight line through
 *  its own traced points at 15 and 85 % (a knot's column holds its handle ring, so the knots themselves are not used):
 *  0 for a straight segment, the S of a curve otherwise. */
const bend = (tr, view) => {
  const k = tr.W / view.span, at = (t) => (t - view.start) * k, by = new Map(tr.pts.map(([x, y]) => [x, y]));
  let worst = 0, n = 0;
  for (let i = 0; i + 1 < actions.length; i++) {
    const x0 = at(actions[i].at), x1 = at(actions[i + 1].at);
    if (x0 < 4 || x1 > tr.W - 4) continue;
    const xa = Math.round(x0 + (x1 - x0) * 0.15), xb = Math.round(x0 + (x1 - x0) * 0.85), ya = by.get(xa), yb = by.get(xb);
    if (ya == null || yb == null) continue;
    for (const f of [0.3, 0.5, 0.7]) {
      const x = Math.round(x0 + (x1 - x0) * f), y = by.get(x);
      if (y != null) { n++; worst = Math.max(worst, Math.abs(y - (ya + ((yb - ya) * (x - xa)) / (xb - xa)))); }
    }
  }
  return n ? worst : NaN;
};

try {
  await page.waitForFunction(() => window.app?.tabs, null, { timeout: 60000 });
  await ev((f) => app.tabs.open([f]), file);
  for (let k = 0; k < 10 && !(await ev(() => !app.tabs.home && (app.doc.axes.stroke?.length ?? 0) > 0)); k++) {
    await wait(500);
    await ev(() => { const d = app.dialog; if (d) d.resolve(d.choices?.find((c) => /edit/i.test(c.id + c.label))?.id ?? d.choices?.[0]?.id ?? null); });
  }
  ok(await ev(() => app.doc.axes.stroke?.length === 1000), 'the funscript is open: ' + (await ev(() => app.doc.axes.stroke?.length)));
  await ev(() => { app.setMode('refine'); app.settings.set('review.profile', 'handy'); app.settings.set('view.showLinear', true); }); await wait(800);   // the lanes show in Refine
  const view = { start: 20000, span: 6000 };
  await ev((v) => { app.view = { ...app.view, ...v }; }, view); await wait(600);
  const on = await trace();
  ok(on.pts.length > on.W * 0.8, `Straight lines on: the line is painted (${on.pts.length} of ${on.W} columns)`);
  const bOn = bend(on, view);
  ok(bOn < 1.5, `Straight lines on: straight segments (max ${bOn.toFixed(2)} device px off the chords)`);
  await page.screenshot({ path: join(out, 'show-linear-on.png') });
  // the View menu command, as a user toggles it
  await ev(() => app.commands.run('view.showLinear')); await wait(800);
  ok(await ev(() => app.settings.get('view.showLinear') === false), 'View > Straight lines turns it off');
  const off = await trace(), bOff = bend(off, view);
  ok(bOff > 4, `Straight lines off: the segments bend (max ${bOff.toFixed(1)} device px off the chords)`);
  await page.screenshot({ path: join(out, 'show-linear-off.png') });
  // the Capstan: Kinetic2 on the raw points, also bent
  await ev(() => app.settings.set('review.profile', 'nucleus-capstan')); await wait(800);
  const cap = bend(await trace(), view);
  ok(cap > 3, `Capstan (Kinetic2): bent too (${cap.toFixed(1)} device px)`);
  // a second axis with the same points: the device plays the stroke, so the twist lane stays straight
  await ev(() => { app.settings.set('review.profile', 'handy'); app.edit('twist for the check', 'twist', app.doc.axes.stroke.map((q) => ({ ...q }))); }); await wait(800);
  const st = bend(await trace(0), view), tw = bend(await trace(1), view);
  ok(st > 4 && tw < 1.5, `only the played axis follows the device: stroke ${st.toFixed(1)} px, twist ${tw.toFixed(2)} px off the chords`);
  await page.screenshot({ path: join(out, 'played-axis-only.png') });
  await ev(() => app.undo());
  // paint times: zoom out to the whole 10 minutes and back, then scroll at 30 s and at 8 s (window.__lanesPerf.base, ms per base paint)
  const perf = {};
  for (const id of ['handy', 'nucleus-capstan']) for (const lin of [true, false]) {
    await ev(([p, l]) => { app.settings.set('review.profile', p); app.settings.set('view.showLinear', l); }, [id, lin]); await wait(300);
    perf[`${id} ${lin ? 'linear' : 'device'}`] = await ev(async () => {
      const P = window.__lanesPerf.base, got = [], frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      const phase = async (views) => { P.length = 0; for (const v of views) { app.view = { ...app.view, ...v }; await frame(); } got.push(...P); };   // the buffer keeps the last 600
      const zoom = [], s30 = [], s8 = [];
      for (let s = 600000; s > 4000; s /= 1.12) zoom.push({ start: 300000 - s / 2, span: s });
      for (let st = 100000; st < 220000; st += 500) s30.push({ start: st, span: 30000 });
      for (let st = 220000; st < 250000; st += 120) s8.push({ start: st, span: 8000 });
      await phase(zoom); await phase(s30); await phase(s8);
      got.sort((a, b) => a - b);
      const q = (f) => +got[Math.min(got.length - 1, Math.floor(f * got.length))].toFixed(2);
      return { paints: got.length, p50: q(0.5), p95: q(0.95), max: +got.at(-1).toFixed(2) };
    });
  }
  console.log('     base paint ms (zoom 10 min -> 4 s, scroll at 30 s and 8 s):');
  for (const [k, v] of Object.entries(perf)) console.log(`       ${k.padEnd(24)} ${JSON.stringify(v)}`);
  ok(Object.values(perf).every((v) => v.p95 < 16.7), 'p95 of every base paint under a 60 Hz frame');
  // a jump to a stretch nothing has planned yet (30 s on screen, 4 or 5 tiles): the first paint plans for its budget (12 ms,
  // a tile already started runs to its end), the rest lands between frames
  for (const id of ['handy', 'nucleus-capstan']) {
    const j = await ev(async (p) => {
      app.settings.set('review.profile', p); app.settings.set('view.showLinear', false);
      const P = window.__lanesPerf.base, out = [], fr = () => new Promise((r) => requestAnimationFrame(() => r()));
      for (const st of [470000, 510000, 550000, 430000]) { P.length = 0; app.view = { ...app.view, start: st, span: 30000 }; await fr(); await new Promise((r) => setTimeout(r, 250)); out.push(P.map((x) => +x.toFixed(1))); }
      return out;
    }, id);
    console.log(`     jump to an unplanned 30 s (${id}): base paints ms ${j.map((x) => x.join(' / ')).join(';  ')}`);
  }
  await ev(() => app.settings.set('view.showLinear', true));
} catch (e) { fails++; console.log('FAIL', e.stack || e); }
await browser.close().catch(() => {});
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
