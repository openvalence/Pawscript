// dev/progress-field-check.mjs -- paw-svg5: the timeline's progress field in YOUR test instance with the REAL sidecar (node
// dev/test-app.mjs start ... --real-tracker --gb 1, PYTHONPATH=<this checkout>\trackers; the CDP_* env it prints), on a
// synthetic clip whose activity is known by part (make it with dev/progress-field-clip.py: still 0-20 s, fast 20-50, slow 50-75,
// medium 75-110, still 110-130, fast 130-180; hard cuts between). Asserts on the Scenes lane's painted canvas pixels:
//   1. Detect scenes: the front (the rightmost column in the stage or hot ink: the dim ink ahead of it is the idle field that
//      breathes while the job has no place yet or its count stalls, paw-ysxd) advances in many small steps, never back, no big jump;
//      behind it the columns are low over the still parts and tall over the fast ones; the cuts are full-height lines.
//   2. Track with Flow field over the whole clip: the same front checks; the columns of a fast part vary (the
//      frame change, then the tracker's signal once its rows come).
//   node dev/progress-field-check.mjs <activity.mp4> <out-dir>     exits 1 on any FAIL; writes lane PNGs at a few moments
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, basename, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
import { KT, KR } from '../src/ui/kit/dither-progress.js';
import { KF } from '../src/features/timeline/progress-field.js';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node dev/progress-field-check.mjs <activity.mp4> <out-dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const clip = join(dirname(resolve(src)), 'pfield-' + basename(src));
copyFileSync(src, clip);
// an earlier run's project beside the copy would open instead of a fresh one (already tracked: nothing to measure). Run again
// right after a run, the instance can still be writing that run's files: retried for a few seconds, then it is an error
for (const x of ['.pawproj', '.pawruns', '.pawhistory']) rmSync(clip.replace(/\.[^.\\/]+$/, x), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
const PARTS = [[0, 20, 'still'], [20, 50, 'fast'], [50, 75, 'slow'], [75, 110, 'medium'], [110, 130, 'still'], [130, 180, 'fast']];
const CUTS = [20, 50, 75, 110, 130];
const { browser, page } = await connectTestApp();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);

/** One painted sample of the Scenes lane: per css column (2 px) the topmost pixel in one of the field's inks (the stage ink of
 *  the job: --intent for detect, --reality for track; mixed toward the ground / the text as ScenesLane paintField does), the
 *  band's height, the view, the job state. */
const sample = (key) => ev(({ key, FIELD, TINT }) => {
  const c = document.querySelector('[data-tl-lane="scenes"] canvas'), g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, dpr = W / c.clientWidth;
  const rgb = (col) => { const k = document.createElement('canvas').getContext('2d'); k.fillStyle = col; const h = k.fillStyle; return h[0] === '#' ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : h.match(/[\d.]+/g).slice(0, 3).map(Number); };
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const ink = rgb(css(key === 'track' ? '--reality' : '--intent')), bg = rgb(css('--bg-sunken')), hi = rgb(css('--tx-hi'));
  // drawRange's 7 % --reality wash lies over the field where the document range is (a track's range)
  const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), re = rgb(css('--reality'));
  const inks = [mix(ink, bg, FIELD), ink, mix(ink, hi, 0.55)].flatMap((k) => [k, mix(k, re, 0.07)]);
  // the confidence mass of a run already there (ScenesLane: --reality toward the ground by KT.TINT) is not the job's: under the
  // range wash it is within a few levels of the field ink, so each pixel is the nearest of all the inks
  const conf = mix(re, bg, TINT), cands = [...inks, conf, mix(conf, re, 0.07)];
  const d = g.getImageData(0, 0, W, H).data, step = Math.max(1, Math.round(2 * dpr)), cols = [];
  const dist = (q, k) => Math.max(Math.abs(d[q] - k[0]), Math.abs(d[q + 1] - k[1]), Math.abs(d[q + 2] - k[2]));
  // the nearest ink's index in cands: 0-1 field, 2-3 stage, 4-5 hot, 6-7 confidence; -1 none
  const near = (q) => { let b = -1, bd = 4; cands.forEach((k, i) => { const e = dist(q, k); if (e < bd) { bd = e; b = i; } }); return b; };
  const hots = [];   // per column the height (px) in the hot ink: a cut found is a full-height line of it
  let front = 0;   // the rightmost column in the stage / hot ink: never the idle field's dim ink
  for (let x = 0; x < W - 110 * dpr; x += step) {   // not under the legend button at the right end
    let top = -1, hot = 0, lit = false;
    for (let y = 0; y < H - 3 * dpr; y++) { const b = near((y * W + x) * 4); if (b < 0 || b > 5) continue; if (top < 0) top = y; if (b >= 2) lit = true; if (b >= 4) hot++; }
    cols.push(top < 0 ? 0 : (H - 3 * dpr - top) / dpr); hots.push(hot / dpr);
    if (lit) front = cols.length - 1;
  }
  const tr = __pawDev.trackingFor(app), fr = tr.live?.frames, sig = [];
  if (fr?.t?.length) for (let k = 0; k < cols.length; k++) {   // the tracker's streamed value, its peak per column (as the field reads it)
    const a = app.view.start + (k * step / dpr) / c.clientWidth * app.view.span, b = a + (step / dpr) / c.clientWidth * app.view.span;
    let m = NaN;
    for (let i = 0; i < fr.t.length; i++) if (fr.t[i] >= a && fr.t[i] <= b && !(fr.v[i] <= m)) m = fr.v[i];
    sig.push(m);
  }
  return { t: performance.now(), front, cols, hots, holes: window.__fieldHoles || [], cuts: (tr.feed?.cuts || []).map((x) => x.t), sig, cw: step / dpr, w: c.clientWidth, band: (H - 3 * dpr) / dpr, view: { start: app.view.start, span: app.view.span }, busy: tr.busy, id: tr.startedAt, range: tr.busyRange, done: tr.progress.done, total: tr.progress.total, stage: tr.progress.stage };
}, { key, FIELD: KT.FIELD, TINT: KT.TINT });
const frontOf = (s) => s.front * s.cw;
const xOf = (s, sec) => (sec * 1000 - s.view.start) / s.view.span * s.w;
/** The lane's canvas as a PNG, read in the page (never a CDP screenshot: inside the sampling loop one can hold the loop for
 *  seconds on a busy machine, and a whole shot's samples are lost). */
async function shot(name) {
  const url = await ev(() => document.querySelector('[data-tl-lane="scenes"] canvas').toDataURL());
  writeFileSync(join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
}

/** Run a job (start() kicks it off), sampling the lane every ~60 ms until it ends; the lane's PNG at a few shares. */
async function watch(name, key, start) {
  const ss = [];
  await ev(start);
  await page.waitForFunction(() => !!__pawDev.trackingFor(app).busy, null, { timeout: 20000 }).catch(() => {});
  const shots = new Set([0.25, 0.5, 0.75]);
  for (let k = 0; k < 6000; k++) {
    const s = await sample(key);
    ss.push(s);
    const f = s.total ? s.done / s.total : 0;
    for (const p of [...shots]) if (f >= p) { shots.delete(p); await shot(`${name}-${Math.round(p * 100)}`); }
    if (!s.busy || (key === 'scenes' && s.busy !== key)) break;   // detect: its own job (the loop search after it is another)
    await wait(40);
  }
  return ss;
}
function frontChecks(name, key, ss) {
  // a job whose field is drawn, while its front moves (a job's tail after its last frame: points, result, the app reading it).
  // Not while its front is still under the label at its start (text is never dithered under: ScenesLane's holes); once it has
  // shown past the label every sample is kept: the front dropping out, or reading back under the label, is a step back
  const underLabel = (s) => s.range && s.holes.some(([x0, , x1]) => x0 - 16 <= xOf(s, s.range.t0 / 1000) && xOf(s, s.range.t0 / 1000) <= x1 && frontOf(s) < x1 + 8);
  const mine = ss.filter((s) => s.busy === key && s.done > 0), shown = new Set();
  const state = mine.map((s) => (shown.has(s.id) ? 'in' : underLabel(s) ? 'hid' : frontOf(s) > 0 ? (shown.add(s.id), 'in') : 'out'));
  const hid = state.filter((x) => x === 'hid').length, all = mine.filter((_, k) => state[k] === 'in'), endOf = new Map();
  for (const s of all) endOf.set(s.id, Math.max(endOf.get(s.id) ?? 0, frontOf(s)));
  const ran = all.filter((s) => frontOf(s) < endOf.get(s.id) - 4);
  // the front's steps until the last count (after it the front runs on under the legend button, its heat leaving the sampled lane)
  const run = ran.filter((s) => s.done < s.total), fx = run.map(frontOf), w = run[0]?.w || 1;
  const steps = fx.slice(1).map((x, k) => (run[k + 1].id === run[k].id ? x - fx[k] : 0));   // within a job (a track runs one per shot)
  const med = (a) => { const b = [...a].sort((p, q) => p - q); return b[b.length >> 1] ?? 0; };
  // a sample after a gap far over the cadence (a busy machine can hold the page or this loop for seconds; a
  // track's tail between its shots is not sampled): the front's travel over that gap is not one step of the app's, so it is left
  // out of the rate measures below (never out of the step-back one)
  const gap = steps.map((_, k) => run[k + 1].t - run[k].t), cad = med(gap), held = gap.map((g) => g > 3 * cad);
  const ms = steps.filter((_, k) => !held[k]);
  const adv = ms.filter((d) => d > 0).length, back = Math.min(0, ...steps), big = Math.max(0, ...ms);
  // the painted front moves in the cells' grain (~8 px): a job slower than that per sample can advance on `room` samples at most
  const pos = ms.filter((d) => d > 0).sort((a, b) => b - a), travel = pos.reduce((a, b) => a + b, 0), room = Math.min(ms.length, travel / 8);
  // how much of the front's travel came in its biggest tenth of those steps: ~10-30 % for a steady advance, near 100 % when it
  // only moves at the progress events (a sample in ten)
  const top = pos.slice(0, Math.max(1, Math.round(room / 10))).reduce((a, b) => a + b, 0) / (travel || 1);
  const events = new Set(run.map((s) => s.id + ':' + s.done)).size;
  console.log(`     ${name}: ${run.length} samples, ${events} distinct progress counts, front ${Math.round(fx[0])} -> ${Math.round(fx.at(-1))} px of ${w}; ${hid} under a shot's label; ${held.filter(Boolean).length} samples after a gap over ${Math.round(3 * cad)} ms (a held sample; a track's tail between shots) not measured for rate`);
  ok(adv >= 0.6 * room && adv > 1.5 * events, `${name}: the front advances on ${adv} of ${ms.length} samples (${events} progress events)`);
  // the edge's wobble (KT.EDGE_AMP: up to ~13 px) and one boiling hot cell at its tip (4 px)
  ok(back >= -20, `${name}: never steps back (worst ${back.toFixed(1)} px: the edge's wobble only)`);
  // and no sample's step is far over the job's mean speed times its own gap (the page's main thread can stall a sample: the
  // front then moves as far as the time that passed)
  // the speed (px / ms) against its neighbors' median (the work's own rate changes along a job: a still shot decodes faster)
  const sp = steps.map((d, k) => d / Math.max(1, gap[k]));
  // left out, as the front clock eases up to a new rate over ~3 x KF.TAU_MS by design: a job's start until that long after its
  // second count (the clock learns the rate from it; a track's shot can hold its first count while its tracker warms up) and the
  // same after a count burst (a count advancing over twice its median)
  const first = new Map(), second = new Map();
  for (const s of run) { if (!first.has(s.id)) first.set(s.id, s.done); else if (!second.has(s.id) && s.done !== first.get(s.id)) second.set(s.id, s.t); }
  const inc = run.map((s, k) => (k && run[k - 1].id === s.id ? s.done - run[k - 1].done : 0)), mInc = med(inc.filter((d) => d > 0));
  let burstAt = -Infinity;
  const caught = run.map((s, k) => { if (inc[k] > 2 * mInc) burstAt = s.t; return s.t - burstAt < 3 * KF.TAU_MS; });
  const ratio = Math.max(0, ...sp.map((v, k) => (held[k] || caught[k + 1] || !(run[k + 1].t >= (second.get(run[k + 1].id) ?? Infinity) + 3 * KF.TAU_MS) ? 0 : v / Math.max(8 / 50, med(sp.slice(Math.max(0, k - 6), k + 7).filter((_, j) => !held[Math.max(0, k - 6) + j]))))));   // 8 px a sample: the cells' grain
  ok(top <= 0.4 && ratio <= 4, `${name}: no jumps: the biggest tenth of the steps carry ${(100 * top).toFixed(0)} % of the travel; the fastest sample (largest step ${big.toFixed(0)} px = ${(100 * big / w).toFixed(1)} % of the lane) is ${ratio.toFixed(1)} x its neighbors' median speed`);
  writeFileSync(join(out, name + '-front.json'), JSON.stringify(run.map((s, k) => ({ t: Math.round(s.t - run[0].t), x: Math.round(fx[k]), id: s.id, range: s.range, done: s.done, total: s.total, stage: s.stage }))));
  return ran;
}
/** Each column's height once the front is well past it (the last such sample before the job ended). */
function settledCols(run) {   // the most a column showed once its job's front was 80 px past it (a track runs a job per shot)
  if (!run.length) throw new Error('no samples with a moving front: nothing to measure');
  const last = run.at(-1), hs = new Array(last.cols.length).fill(NaN);
  // not while a cut's ring plays (KR.MS from when the front reached the cut): a transient over the columns, not their height
  const landed = (last.cuts || []).map((ms) => run.find((s) => frontOf(s) >= xOf(s, ms / 1000))?.t).filter(Number.isFinite);
  for (const s of run) {
    if (landed.some((t) => s.t >= t - 50 && s.t < t + KR.MS + 150)) continue;
    const fx = frontOf(s); s.cols.forEach((h, i) => { if (i * s.cw < fx - 80) hs[i] = Math.max(Number.isFinite(hs[i]) ? hs[i] : 0, h); });
  }
  return { hs, s: last };
}
const meanOver = ({ hs, s }, a, b) => { const v = hs.filter((h, i) => Number.isFinite(h) && i * s.cw > xOf(s, a) + 4 && i * s.cw < xOf(s, b) - 4); return { m: v.reduce((p, q) => p + q, 0) / (v.length || 1), sd: Math.sqrt(v.reduce((p, q) => p + q * q, 0) / (v.length || 1) - (v.reduce((p, q) => p + q, 0) / (v.length || 1)) ** 2), n: v.length }; };

try {
  await page.reload();
  await page.waitForFunction(() => window.app?.doc && window.__pawDev, null, { timeout: 60000 });
  await ev(async () => { for (const c of (await app.backend.autosaveList()) || []) await app.backend.autosaveClear(c.id); });
  const answer = () => { const d = app.dialog; if (d) d.resolve(/^Recover|Save changes/.test(d.title || '') ? 'discard' : /^Replace/.test(d.title || '') ? 'replace' : d.choices?.[0]?.id ?? null); };
  // the app reopens the tabs it had at quit (tabs.svelte.js restore), some frames after the page is up: an open before that has
  // finished is refused ("Busy: open") or the old clip opens over it
  for (let k = 0; k < 120 && !(await ev(() => !window.appTabs || appTabs.restored)); k++) { await ev(answer); await wait(500); }
  const opening = ev((p) => app.project.openVideo(p, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await ev(answer); }
  if (!(await opening) || (await ev(() => __pawDev.trackingFor(app).videoPath)) !== clip) throw new Error('the clip did not open: ' + clip);
  await page.waitForFunction(() => (app.doc.media?.durationMs || 0) > 100000 && app.player.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => __pawDev.trackingFor(app).trackers.some((t) => t.id === 'flow_field'), null, { timeout: 120000 });
  await ev(() => { app.view.start = 0; app.view.span = app.doc.media.durationMs; });
  await wait(800);

  // 1. Detect scenes
  const ss = await watch('detect', 'scenes', () => { window.__det = __pawDev.trackingFor(app).detectScenes(); });
  const run = frontChecks('detect', 'scenes', ss), cs = settledCols(run), band = cs.s.band;
  const by = Object.fromEntries(['still', 'slow', 'medium', 'fast'].map((k) => [k, PARTS.filter((p) => p[2] === k).map(([a, b]) => meanOver(cs, a, b))]));
  const m = (k) => by[k].reduce((p, q) => p + q.m, 0) / by[k].length;
  console.log('     by part: ' + PARTS.map(([a, b, k]) => `${a}-${b} ${k} ${meanOver(cs, a, b).m.toFixed(1)}`).join(', '));
  writeFileSync(join(out, 'detect-cols.json'), JSON.stringify({ cw: cs.s.cw, w: cs.s.w, view: cs.s.view, hs: cs.hs }));
  // (read from the job's own samples: once it ends the next job, the loop search, starts a fresh feed)
  console.log('     cuts streamed: ' + (ss.filter((s) => s.busy === 'scenes').at(-1)?.cuts || []).map((t) => (t / 1000).toFixed(1)).join(', '));
  console.log(`     detect column heights (px of a ${band.toFixed(0)} px band): still ${m('still').toFixed(1)}, slow ${m('slow').toFixed(1)}, medium ${m('medium').toFixed(1)}, fast ${m('fast').toFixed(1)}`);
  ok(m('fast') > 0.4 * band && m('still') < 0.2 * band && m('fast') > 2.5 * m('still'), 'detect: tall over the fast parts, low over the still ones');
  ok(m('fast') > m('slow'), 'detect: the fast parts stand over the slow one');
  // in the hot ink, once the front (its heat ~40 px long) is well past: the frame change at a hard cut is a tall column too, so
  // height alone cannot tell a cut line from it
  const full = CUTS.filter((sec) => run.some((s) => frontOf(s) > xOf(s, sec) + 60 && s.hots.some((h, i) => Math.abs(i * s.cw - xOf(s, sec)) <= 4 && h > 0.7 * s.band)));
  ok(full.length === CUTS.length, `detect: each cut is a full-height line once found (${full.join(', ')} s of ${CUTS.join(', ')})`);
  const det = await ev(() => window.__det);
  console.log('     detected shots start at: ' + (det?.scenes || []).map((x) => (x.start_ms / 1000).toFixed(1)).join(', '));
  await page.waitForFunction(() => !__pawDev.trackingFor(app).busy, null, { timeout: 120000 });
  await wait(2500);   // the drain

  // 2. Track with Flow field over the whole clip
  await ev(() => { const tr = __pawDev.trackingFor(app); tr.selectTracker('flow_field'); tr.setRange(0, app.doc.media.durationMs); });
  const ts = await watch('track', 'track', () => { window.__trk = __pawDev.trackingFor(app).track(); });
  const trun = frontChecks('track', 'track', ts), tc = settledCols(trun);
  const f2 = meanOver(tc, 20, 50), f6 = meanOver(tc, 130, 180);
  console.log(`     track column heights over the fast parts: mean ${f2.m.toFixed(1)} / ${f6.m.toFixed(1)} px, spread ${f2.sd.toFixed(1)} / ${f6.sd.toFixed(1)} px`);
  ok(f2.sd > 3 && f6.sd > 3, 'track: the columns over a fast part rise and fall (its signal), not a flat block');
  await ev(() => window.__trk);
  await page.waitForFunction(() => !__pawDev.trackingFor(app).busy, null, { timeout: 120000 });
  await wait(2500);

  // 3. A streaming tracker (lk_box, CPU) over 20-30 s, zoomed in: its rows come frame by frame, so the columns behind the front
  //    are its signal: the blob's 1.6 Hz bob, one cycle per ~100 px at this zoom
  await ev(() => { app.view.start = 20000; app.view.span = 10000; });
  await wait(600);
  const ls = await watch('lk', 'track', () => {
    const tr = __pawDev.trackingFor(app), t = tr.trackers.find((x) => x.id === 'lk_box');
    window.__lk = tr.runTrack(t, { start: 20000, end: 30000 }, {}, { kind: 'box', x: 270 / 640, y: 130 / 360, w: 100 / 640, h: 100 / 360, t_ms: 20000 }, [], { scenes: 'one' });
  });
  const lrun = frontChecks('lk', 'track', ls), lc = settledCols(lrun);
  const hs = lc.hs.map((h) => (Number.isFinite(h) ? h : NaN)), xs = hs.map((_, i) => i * lc.s.cw);
  const inner = hs.map((h, i) => [xs[i], h]).filter(([x, h]) => Number.isFinite(h) && x > 20 && x < lrun.at(-1).w - 150);
  const last = lrun.at(-1), sv = last.sig || [], pairs = inner.map(([x, h]) => [h, sv[Math.round(x / lc.s.cw)]]).filter(([, g]) => Number.isFinite(g));
  const mean = (a) => a.reduce((p, q) => p + q, 0) / (a.length || 1), mh = mean(pairs.map((p) => p[0])), mg = mean(pairs.map((p) => p[1]));
  const r = pairs.reduce((p, [h, g]) => p + (h - mh) * (g - mg), 0) / Math.sqrt(pairs.reduce((p, [h]) => p + (h - mh) ** 2, 0) * pairs.reduce((p, [, g]) => p + (g - mg) ** 2, 0) || 1);
  console.log(`     lk: painted column heights vs the streamed values per column: r = ${r.toFixed(2)} over ${pairs.length} columns`);
  ok(r > 0.7, 'lk: the painted heights follow the tracker values it streamed');
  let peaks = 0;
  for (let k = 3; k < inner.length - 3; k++) { const h = inner[k][1]; if (h > 0.6 * lc.s.band && h >= Math.max(...inner.slice(k - 3, k + 4).map((p) => p[1])) && !(inner[k - 1][1] === h)) peaks++; }
  const lo = Math.min(...inner.map((p) => p[1])), hi = Math.max(...inner.map((p) => p[1])), cover = (inner.at(-1)?.[0] || 0) - (inner[0]?.[0] || 0);
  console.log(`     lk columns over ${Math.round(cover)} px: ${lo.toFixed(0)}..${hi.toFixed(0)} px tall, ${peaks} crests (the bob: ~${(cover / 100).toFixed(0)} cycles)`);
  ok(hi - lo > 0.6 * lc.s.band && peaks >= 0.65 * cover / 100, 'lk: the columns rise and fall with the bob (a crest at least every cycle)');
  await shot('lk-end');
  await ev(() => window.__lk);
} catch (e) { fails++; console.log('FAIL', e.stack || e); }
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
