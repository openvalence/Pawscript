// dev/sam-add-check.mjs -- paw-08206 "the sam run doesn't show for a sam run on top of tapnext", in YOUR test instance
// (FAKE_GRID=64 FAKE_GRID_SEM=1 node dev/test-app.mjs start ...; T's grid tracker stubbed to fake.grid), on the groups-hide clip
// (dev/groups-hide-check.mjs --make <clip>: 1280 x 720, 4 s, one shot, an orange and a green box on blue). Real strokes paint,
// real keys press Ctrl+T; asserted on the store and on what the overlay canvas PAINTS:
//  1. the hips painted on the orange box, T: one points run;
//  2. the Top penis painted on the green box, Ctrl+T (the Groups tool on it): SAM tracks it and adds it into that run (no second run);
//  3. the run's frames carry SAM's outline of the penis (mask_part) where SAM tracked it;
//  4. the overlay paints that outline (a translucent fill over most of it; in the Tracker view the shaft gauge's capsule, drawn over
//     every layer, keeps them off its part of it) in the Tracker view and the Direction trails.
//   node dev/sam-add-check.mjs <clip.mp4> <out dir>      (screenshots <out>/sam-add-*.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/sam-add-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : /Save changes/.test(t) ? 'discard' : d.choices?.[0]?.id ?? null); });
const seek = async (t) => { await ev((t) => { app.player.pause(); app.player.seek(t, { exact: true }); }, t); await page.waitForFunction((t) => Math.abs(app.player.timeMs - t) < 20 && !app.player.el?.seeking, t, { timeout: 15000 }); await wait(500); };
const toolOn = async () => { await ev(() => { if (!window.__pawDev.groupsFor(app).on) app.commands.run('tracking.groups'); }); await page.waitForFunction(() => !!document.querySelector('[data-testid="groups-tools"]'), null, { timeout: 10000 }); await wait(300); };
const toolOff = async () => { await ev(() => { if (window.__pawDev.groupsFor(app).on) app.commands.run('tracking.groups'); }); await page.waitForFunction(() => !window.__pawDev.groupsFor(app).on, null, { timeout: 10000 }); await wait(300); };
const vbox = () => ev(() => { const r = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const stroke = async (nx, ny) => {
  const b = await vbox(), at = (x, y) => [b.x + x * b.w, b.y + y * b.h];
  await page.mouse.move(...at(nx, ny)); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(...at(nx + 0.006 * k, ny + 0.004 * k));
  await page.mouse.up(); await wait(500);
};
const idle = () => page.waitForFunction(() => !window.__pawDev.trackingFor(app).busy, null, { timeout: 90000 }).then(() => wait(800));
const runs = () => ev(() => __pawDev.trackingFor(app).runs.filter((r) => !r.tag).map((r) => ({ id: r.id, tracker: r.tracker?.id ?? r.tracker })));
// the outline the overlay should paint now: the shown frame's penis polygon, and the share of the overlay's pixels inside it
// that are a translucent fill (alpha ~0.3: the outline's fill; points and trails are opaque, nothing is transparent)
const painted = () => ev(() => {
  const tr = __pawDev.trackingFor(app), c = tr.overlayFrame(app.player.timeMs), o = c?.fr?.ov?.[c.i];
  const q = (o?.mask_part || []).indexOf('c2_penis'), poly = q >= 0 ? o.masks[q] : null;
  if (!poly) return { poly: null };
  const cv = document.querySelector('[data-testid="video-stage"] canvas.ov'), r = cv.getBoundingClientRect(), k = cv.width / r.width, v = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect();
  const X = (nx) => (v.x - r.x + nx * v.width) * k, Y = (ny) => (v.y - r.y + ny * v.height) * k;
  const inside = (x, y) => { let s = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b]; if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) s = !s; } return s; };
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const img = cv.getContext('2d').getImageData(Math.floor(X(x0)), Math.floor(Y(y0)), Math.ceil(X(x1) - X(x0)) + 1, Math.ceil(Y(y1) - Y(y0)) + 1), W = img.width;
  let n = 0, fill = 0;
  const rgb = new Map();
  for (let j = 0; j < img.height; j++) for (let i = 0; i < W; i++) {
    const nx = x0 + ((i + 0.5) / W) * (x1 - x0), ny = y0 + ((j + 0.5) / img.height) * (y1 - y0);
    if (!inside(nx, ny)) continue;
    n++;
    const d = img.data, p = 4 * (j * W + i);
    if (d[p + 3] >= 50 && d[p + 3] <= 110) { fill++; const key = `${d[p]},${d[p + 1]},${d[p + 2]}`; rgb.set(key, (rgb.get(key) || 0) + 1); }
  }
  return { poly: poly.length, share: n ? fill / n : 0, rgb: [...rgb].sort((a, b) => b[1] - a[1])[0]?.[0] || '' };
});

try {
  await page.waitForFunction(() => window.app && window.__pawDev?.groupsFor, null, { timeout: 30000 });
  const p0 = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await p0.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  const D = await ev(() => app.durationMs);
  await ev((D) => {
    app.setMode('track'); app.player.pause();
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: D }]);
    for (const [k, v] of [['tracking.groups.snap', false], ['tracking.groups.circle', false], ['tracking.groups.grow', false], ['tracking.groups.askAfter', false], ['tracking.groups.brush', 0.05], ['tracking.scenes', 'document'], ['tracking.trails', 'blobs']]) app.settings.set(k, v);
    const tr = window.__pawDev.trackingFor(app);
    tr.runs = []; app.doc.ghosts = (app.doc.ghosts || []).filter((g) => g.source?.kind !== 'tracker');
    tr.selectTracker('fake.grid');
    if (!Object.getOwnPropertyDescriptor(tr, 'gridTracker')) Object.defineProperty(tr, 'gridTracker', { get: () => tr.trackers.find((x) => x.id === 'fake.grid') });   // (a rerun: already there) T's grid is TAPNext; the fake sidecar has fake.grid
    app.doc.range = null;
    app.setView({ start: 0, span: D });
  }, D);
  await page.waitForFunction(() => window.__pawDev.trackingFor(app).listed && window.__pawDev.trackingFor(app).trackerId === 'fake.grid', null, { timeout: 30000 });

  // ---- 1. the hips on the orange box, T: a points run ----
  await seek(1000); await toolOn();
  await ev(() => { const g = window.__pawDev.groupsFor(app); g.setWho('c1'); g.pickPart('hips'); });
  await stroke(0.28, 0.47);
  await toolOff();
  await ev(() => app.commands.run('track.gridFrame')); await wait(500); await idle();
  let R = await runs();
  ok(R.length === 1 && R[0].tracker === 'fake.grid', `T: one points run (${JSON.stringify(R)})`);

  // ---- 2. the Top penis on the green box, Ctrl+T: added into that run ----
  await seek(2000); await toolOn();
  await ev(() => { const g = window.__pawDev.groupsFor(app); g.disarm?.(); g.active = -1; g.setWho('c2'); g.pickPart('penis'); });
  await stroke(0.64, 0.37);
  // the Groups tool open on the part: Ctrl+T tracks it (no menu: dev/roi-check.mjs 5)
  await ev(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+t'); await wait(500); await idle();
  await toolOff();
  R = await runs();
  const run = await ev(() => { const r = __pawDev.trackingFor(app).runs.find((x) => !x.tag); return { seeds: (r.groupSeeds || []).map((s) => s.name), chans: Object.keys(r.channels).filter((k) => k.startsWith('sem_c2_penis_')), outl: r.frames.ov.filter((o) => o?.mask_part?.includes('c2_penis')).length, frames: r.frames.t.length }; });
  ok(R.length === 1 && R[0].tracker === 'fake.grid' && run.seeds.includes('c2_penis'), `Ctrl+T: the penis added into the points run, no run of its own (${JSON.stringify(R)}, seeds ${run.seeds})`);
  ok(run.chans.includes('sem_c2_penis_x') && run.chans.includes('sem_c2_penis_proj'), `its channels in the run: ${run.chans.join(' ')}`);
  // ---- 3. its outlines on the run's frames ----
  ok(run.outl > 0.8 * run.frames, `SAM's outline of it on ${run.outl} of the run's ${run.frames} frames`);

  // ---- 4. painted: the Tracker view, then the Direction trails ----
  for (const [mode, t] of [['blobs', 2000], ['blobs', 3000], ['direction', 2500]]) {
    await ev((m) => app.settings.set('tracking.trails', m), mode); await seek(t);
    const p = await painted();
    ok(p.poly && p.share > (mode === 'blobs' ? 0.3 : 0.6), `${mode} at ${t} ms: the penis outline painted over ${Math.round(100 * (p.share || 0))} % of it (fill ${p.rgb})`);
    await page.screenshot({ path: `${out}/sam-add-${mode}-${t}.png` });
  }
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
