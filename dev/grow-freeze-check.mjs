// dev/grow-freeze-check.mjs -- the main thread after a SAM grow stroke in the labeling workspace (owner: "the mouse freeze after grow
// is back"). dev/shell.html on its own vite, headless Edge, the in-memory mock backend, a GENERATED 3840 x 2160 picture with a dozen
// painted regions, the Cards pane and the layers open (the Color layer on the picture), the sidecar's segment answer stubbed. Reports
// the long tasks and a CPU profile (inclusive ms per function) after one grow stroke settles and during pointer moves.
// Budget: no long task over 50 ms after the stroke settles; pointer moves stay under a frame (16.7 ms per task).
//   node dev/grow-freeze-check.mjs [top N functions]
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// the owner's suspects by function: (1) From paint, (2) the Color layer, (3) the card guesses, (4) the layer strip, (5) the region look,
// (6) the label autosave, (7) the grow path
const SUSPECTS = { fromPaint: /^fromPaint /, colorLayer: /^colorPixels /, guesses: /^get guessesNow |^allGuesses /, strip: /^miniBase |^layerPx |^pixels src\/features\/labeling\/heat/, look: /^drawLook |^ditherCanvas /, overlayDraw: /^draw src\/features\/tracking\/GroupsOverlay/, autosave: /^flush src\/features\/labeling|^#save|^save src\/features\/labeling/, cleanMask: /^cleanMask /, growRun: /^#growRun / };
const TOP = +(process.argv[2] || 18), SETTLE_MS = 50, MOVE_MS = 16.7;
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-grow-freeze-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.25 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
await ev(async () => {
  const W = 3840, H = 2160, c = new OffscreenCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#3c4650'; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 12; k++) { const cx = 360 + (k % 4) * 960, cy = 360 + Math.floor(k / 4) * 720; x.fillStyle = k < 6 ? (k % 2 ? '#96582a' : '#ebdcbe') : (k % 2 ? '#8a8f98' : '#d2506e'); x.beginPath(); x.ellipse(cx, cy, 300, 220, 0, 0, 2 * Math.PI); x.fill(); }
  ['#2f9e44', '#1c7ed6', '#f59f00', '#9c36b5'].forEach((c, k) => { x.fillStyle = c; x.beginPath(); x.ellipse(k < 3 ? 480 + k * 960 : 480, k < 3 ? 720 : 1440, 240, 170, 0, 0, 2 * Math.PI); x.fill(); });   // where the named dabs land: a new color each
  app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { window.__toasts = []; const t = app.toast.bind(app); app.toast = (m, k) => { window.__toasts.push(String(m)); return t(m, k); }; });
await ev(() => { app.settings.set('labeling.shuffle', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready && app.labeling.player.bmp, null, { timeout: 60000 });
const n = await ev(() => {
  const ws = app.labeling, G = ws.G;
  app.settings.set('tracking.groups.grow', false);
  const parts = ['torso', 'thigh', 'calf', 'forearm', 'head', 'tail'];
  for (let k = 0; k < 12; k++) {
    const cx = (360 + (k % 4) * 960) / 3840, cy = (360 + Math.floor(k / 4) * 720) / 2160, r = 0.02;
    G.setWho(k < 6 ? 'c1' : 'c2'); G.setRadius(r); G.pickPart(parts[k % 6]);
    const pts = []; for (let y = cy - 0.08; y <= cy + 0.08; y += r) pts.push([cx - 0.06, y], [cx + 0.06, y]);
    G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm();
  }
  const Wm = 60, Hm = 34, blob = (cx) => Array.from({ length: Wm * Hm }, (_, k) => Math.round(255 * Math.max(0, 1 - Math.abs((k % Wm) - cx) / 14)));
  ws.heatJob = async () => ({ result: { heat: { parts: {}, tags: {}, card: { feral: { w: Wm, h: Hm, map: blob(15), p: 0.7 }, anthro: { w: Wm, h: Hm, map: blob(42), p: 0.8 } }, card_scores: { feral: 0.7, anthro: 0.8, penis: 0.9 } }, ms: 50 } });
  ws.setCards(true); ws.setLayers(true);
  return G.groups.length;
});
ok(n === 12, `${n} regions painted`);
await wait(1500);
await ev(() => { if (app.labeling.layer !== 'color') app.labeling.pickLayer('color'); });   // the Color layer from the guessed palettes
await wait(1000);
// the sidecar's SAM, stubbed: an ellipse round the first prompt point
await ev(async () => {
  const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
  const tr = trackingFor(app.labeling.G.app.real || app), job = tr.job.bind(tr);
  tr.job = (label, req, o) => {
    if (label !== 'segment') return job(label, req, o);
    const mw = req.mask_w || 320, mh = Math.round((mw * 9) / 16), a = new Float32Array(mw * mh), [px, py] = req.pos[0];
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (Math.hypot(((x + 0.5) / mw - px) / 0.07, ((y + 0.5) / mh - py) / 0.09) < 1) a[y * mw + x] = 1;
    const rle = []; let v = -1, c = 0; for (const f of a) { const q = Math.round(f * 15); if (q === v) c++; else { if (c) rle.push(v, c); v = q; c = 1; } } if (c) rle.push(v, c);
    return Promise.resolve({ result: { frame_wh: [3840, 2160], mask_wh: [mw, mh], cached: true, ms: { embed: 0, decode: 1 }, masks: [{ mask: { w: mw, h: mh, rle }, score: 0.9 }] } });
  };
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
const profile = async (label, act) => {
  await ev(() => { window.__long = []; });
  await cdp.send('Profiler.start');
  await act();
  const { profile: P } = await cdp.send('Profiler.stop');
  const long = await ev(() => window.__long.slice());
  // inclusive time per function (a recursive frame counted once per sample)
  const byId = new Map(P.nodes.map((nd) => [nd.id, nd])), parent = new Map();
  for (const nd of P.nodes) for (const c of nd.children || []) parent.set(c, nd.id);
  const dt = new Map(); P.samples.forEach((s, i) => dt.set(i, (P.timeDeltas[i + 1] ?? P.timeDeltas[i]) / 1000));
  const incl = new Map();
  P.samples.forEach((s, i) => {
    const seen = new Set();
    for (let id = s; id != null; id = parent.get(id)) {
      const cf = byId.get(id).callFrame, url = cf.url.replace(/^.*\/(src|dev|node_modules)\//, '$1/').replace(/\?.*$/, '');
      if (!url || !(url.startsWith('src/') || url.startsWith('dev/'))) continue;
      const k = `${cf.functionName || '(anon)'} ${url}:${cf.lineNumber + 1}`;
      if (seen.has(k)) continue; seen.add(k);
      incl.set(k, (incl.get(k) || 0) + dt.get(i));
    }
  });
  console.log(`\n== ${label}: long tasks ${JSON.stringify(long)} (max ${long.length ? Math.max(...long) : 0} ms)`);
  [...incl].sort((a, b) => b[1] - a[1]).slice(0, TOP).forEach(([k, v]) => console.log(`  ${v.toFixed(1).padStart(8)} ms  ${k}`));
  const sum = (re) => Math.max(0, ...[...incl].filter(([k]) => re.test(k)).map(([, v]) => v));
  console.log('  suspects (inclusive ms, largest frame matching):', JSON.stringify(Object.fromEntries(Object.entries(SUSPECTS).map(([n, re]) => [n, +sum(re).toFixed(1)]))));
  return long;
};
const stage = await page.getByTestId('label-stage').boundingBox();
const at = async (fx, fy) => { const r = await ev(() => { const b = app.labeling.player.bmp, s = document.querySelector('[data-testid="label-stage"]').getBoundingClientRect(); return { x: s.x, y: s.y, w: s.width, h: s.height, iw: b.width, ih: b.height }; }), s = Math.min(r.w / r.iw, r.h / r.ih); return [r.x + (r.w - r.iw * s) / 2 + fx * r.iw * s, r.y + (r.h - r.ih * s) / 2 + fy * r.ih * s]; };
ok(!!stage, 'label stage shown');
await ev(() => app.settings.set('tracking.groups.grow', true));
// the longest main-thread task in a window, under 50 ms too: the largest gap between MessageChannel ping-pongs
await ev(() => { const ch = new MessageChannel(); let last = performance.now(); window.__gap = 0; window.__gaps = []; ch.port1.onmessage = () => { const t = performance.now(); if (t - last > 15) window.__gaps.push([Math.round(last - window.__t0), Math.round(t - last)]); window.__gap = Math.max(window.__gap, t - last); last = t; ch.port2.postMessage(0); }; ch.port2.postMessage(0); });
const dabAt = async (fx, fy) => { const [x, y] = await at(fx, fy); await page.mouse.move(x, y); await ev(() => { window.__long = []; window.__gap = 0; window.__gaps = []; window.__t0 = performance.now(); }); await page.mouse.down(); await page.mouse.up(); await wait(1200); return ev(() => ({ long: window.__long.slice(), gap: Math.round(window.__gap), tasks: window.__gaps.slice() })); };
// NAMED grow dabs (never under the Cards pane on the picture's right edge): each a new part of a character (c1 / c2 in turn) on the slate ground, so that character's guessed palette changes
const palOf = () => ev(() => JSON.stringify(Object.fromEntries(['c1', 'c2'].map((w) => [w, Object.entries(app.labeling.guessesNow[w] || {}).filter(([f]) => f.startsWith('palette.')).map(([f, v]) => [f, v.value.c])]))));
const named = [];
let palChanged = 0;
for (const [k, [fx, fy]] of [[0.125, 0.33], [0.375, 0.33], [0.625, 0.33], [0.125, 0.66]].entries()) {
  const before = await palOf();
  await ev(([who, part]) => { const G = app.labeling.G; G.active = -1; G.setWho(who); G.pickPart(part); }, [k % 2 ? 'c2' : 'c1', ['shoulder', 'shoulder', 'neck', 'neck'][k]]);
  const r = await dabAt(fx, fy);
  await ev(() => app.labeling.G.disarm());
  if ((await palOf()) !== before) palChanged++;
  named.push(r);
}
console.log('named dabs: long tasks, the longest task, every task over 15 ms as [ms after the press, ms long]:'); for (const r of named) console.log('  ', JSON.stringify(r));
await ev(() => { const G = app.labeling.G; G.active = -1; G.setWho('c1'); G.pickPart('thigh', 'r'); });
await profile('one more NAMED grow dab (c1 R thigh), profiled, then 1.2 s', async () => { const [x, y] = await at(0.375, 0.66); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); await wait(1200); });
await ev(() => app.labeling.G.disarm());
ok(await ev(() => ['c1_shoulder_l', 'c2_shoulder_l', 'c1_neck', 'c2_neck', 'c1_thigh_r'].every((n) => app.labeling.G.groups.some((g) => g.name === n))), 'the named dabs made named regions (new parts)');
ok(palChanged >= 2, `a character's guessed palette changed on ${palChanged} of 4 named dabs`);
ok(named.every((r) => !r.long.some((d) => d > SETTLE_MS) && r.gap <= SETTLE_MS), `named dabs: no task over ${SETTLE_MS} ms (longest ${Math.max(...named.map((r) => r.gap))} ms)`);
// six grow dabs between the regions, unprofiled: every long task after each
const spots = [[0.25, 0.33], [0.5, 0.33], [0.75, 0.33], [0.25, 0.66], [0.5, 0.66], [0.75, 0.66]], all = [];
for (const [fx, fy] of spots) { const r = await dabAt(fx, fy); all.push(r.long.length ? r.long : r.gap > SETTLE_MS ? [r.gap] : []); }
console.log('long tasks per grow dab (ms):', JSON.stringify(all), 'regions', await ev(() => app.labeling.G.groups.map((g) => g.name).join(' ')), await ev(() => [...new Set(window.__toasts)].slice(-6)));
ok(await ev(() => app.labeling.G.groups.length) === 23, 'every grow dab made a region');
ok(!all.flat().some((d) => d > SETTLE_MS), `after a grow stroke no long task over ${SETTLE_MS} ms`);
await profile('one more grow dab, profiled, then 1.2 s', async () => {
  const [x, y] = await at(0.5, 0.5);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up();
  await wait(1200);
});
// pointer moves: each pointermove's handler time (Event Timing), over a dozen-plus regions
await ev(() => { window.__ev = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'pointermove') window.__ev.push(e.processingEnd - e.processingStart); })).observe({ type: 'event', durationThreshold: 16, buffered: false }); });
const moveLong = await profile('60 pointer moves over the regions', async () => {
  for (let k = 0; k < 60; k++) { const [x, y] = await at(0.1 + (0.8 * k) / 60, 0.3 + 0.4 * Math.sin(k / 6)); await page.mouse.move(x, y); }
  await wait(300);
});
const evs = await ev(() => window.__ev.slice());
console.log(`pointermove handlers over 16 ms: ${evs.length} ${JSON.stringify(evs.map(Math.round))}`);
ok(!moveLong.length && !evs.some((d) => d > MOVE_MS), `pointer moves stay under a frame (${MOVE_MS} ms)`);
// a drag on the look panel's Cell size (every region's dither rebuilt as it moves, once a frame at most): frames over 16.7 ms while dragging
await page.getByTestId('groups-options').click(); await wait(500);
const cell = page.locator('[data-prop="tracking.groups.ditherCell"]').first(), cb = await cell.boundingBox();
if (!cb) { fails++; console.log('FAIL no Cell size control'); } else {
  await ev(() => { window.__frames = []; window.__long = []; let last = 0; const loop = (t) => { if (last) window.__frames.push(t - last); last = t; if (window.__frames.length < 2000) window.__fr = requestAnimationFrame(loop); }; window.__fr = requestAnimationFrame(loop); });
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down();
  for (let k = 1; k <= 40; k++) await page.mouse.move(cb.x + cb.width / 2 + (k % 20) * 5, cb.y + cb.height / 2);
  await page.mouse.up(); await wait(200);
  const fr = await ev(() => { cancelAnimationFrame(window.__fr); return { frames: window.__frames.length, slow: window.__frames.filter((d) => d > 16.7 * 1.5).map(Math.round), long: window.__long.slice() }; });
  console.log(`Cell size drag: ${fr.frames} frames, over a frame and a half: ${fr.slow.length} ${JSON.stringify(fr.slow.slice(0, 12))}, long tasks ${JSON.stringify(fr.long)}`);
  ok(!fr.long.some((d) => d > SETTLE_MS), `dragging Cell size: no task over ${SETTLE_MS} ms`);
  await ev(() => app.settings.reset(['tracking.groups.ditherCell']));
}
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);
