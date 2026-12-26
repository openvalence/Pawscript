// dev/progress-ripple-check.mjs -- paw-ysxd: a cut landing and the idle field, on the Scenes lane's painted canvas, in YOUR test
// instance with the REAL sidecar (node dev/test-app.mjs start ... --real-tracker --gb 1, PYTHONPATH=<this checkout>\trackers; the
// CDP_* env it prints), on the synthetic activity clip (still 0-20 s, fast 20-50, ...; hard cut at 20 s; see
// dev/progress-field-check.mjs). Every painted frame is read in the page (requestAnimationFrame), so nothing between samples is lost.
//   1. Detect scenes: the cut at 20 s lands as a hit at the cut, then a disturbance in the upper half of the band over the still
//      shot left of it (where the columns are low, so only the ripple can paint there) that runs outward and dies down.
//   2. Before the detect's first count: the whole row is painted and changing.
//   3. A held loading state (the store set to a Track in its "model load" stage, no counts): the whole row breathes in the dim
//      ink only, low and changing; then counts flow and it gives way to the front (none of it left behind the front).
//   node dev/progress-ripple-check.mjs <activity.mp4> <out-dir>     exits 1 on any FAIL; writes lane PNGs
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, basename, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node dev/progress-ripple-check.mjs <activity.mp4> <out-dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const clip = join(dirname(resolve(src)), 'pripple-' + basename(src));
copyFileSync(src, clip);
// an earlier run's project beside the copy would open instead of a fresh one (its shots already detected)
for (const x of ['.pawproj', '.pawruns', '.pawhistory']) rmSync(clip.replace(/\.[^.\\/]+$/, x), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
const { browser, page } = await connectTestApp();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
async function shot(name) { const box = await page.locator('[data-tl-lane="scenes"]').boundingBox(); if (box) await page.screenshot({ path: join(out, name + '.png'), clip: box }); }

/** Start recording every painted frame of the lane in the page: per 2 css px column, the field's ink pixels (by ink: dim / stage /
 *  hot) in the band's upper half and in all of it, plus the job state. key: the stage ink (--intent detect, --reality track). */
const record = (key) => ev((key) => {
  const c = document.querySelector('[data-tl-lane="scenes"] canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const rgb = (col) => { const k = document.createElement('canvas').getContext('2d'); k.fillStyle = col; const h = k.fillStyle; return h[0] === '#' ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : h.match(/[\d.]+/g).slice(0, 3).map(Number); };
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const ink = rgb(css(key === 'track' ? '--reality' : '--intent')), bg = rgb(css('--bg-sunken')), hi = rgb(css('--tx-hi')), re = rgb(css('--reality'));
  const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), base = [mix(ink, bg, 0.7), ink, mix(ink, hi, 0.55)];
  const inks = base.map((k) => [k, mix(k, re, 0.07)]);   // drawRange's 7 % wash over a document range
  const kind = (d, q) => { for (let n = 0; n < 3; n++) for (const k of inks[n]) if (Math.abs(d[q] - k[0]) < 4 && Math.abs(d[q + 1] - k[1]) < 4 && Math.abs(d[q + 2] - k[2]) < 4) return n + 1; return 0; };
  const R = (window.__rec = { frames: [], on: true, snaps: [], snapUntil: 0, lastSnap: 0 });
  const tick = () => {
    if (!R.on) return;
    // full pixel stats only where the checks look (the first 8 s, before the first count, around the 20 s cut): a slow
    // detect on a busy machine otherwise piles up hundreds of MB of samples and takes the page down
    const tr0 = __pawDev.trackingFor(app), t0 = performance.now(); R.t0 ??= t0;
    if (key === 'scenes' && !R.snapUntil && tr0.feed.cuts.some((x) => x.t > 19000)) R.snapUntil = t0 + 1300;
    if (!(t0 - R.t0 < 8000 || !tr0.progress.done || (R.snapUntil && t0 < R.snapUntil + 700))) { R.frames.push({ t: t0, light: true, busy: tr0.busy, done: tr0.progress.done, cuts: [] }); requestAnimationFrame(tick); return; }
    const W = c.width, H = c.height, dpr = W / c.clientWidth, d = g.getImageData(0, 0, W, H).data, step = Math.max(1, Math.round(2 * dpr)), band = H - 3 * dpr;
    const up = [], all = [], hot = [], dim = [], sig = [];
    for (let x = 0; x < W - 110 * dpr; x += step) {
      let u = 0, a = 0, ho = 0, di = 0, h = 0;
      for (let y = 0; y < band; y += Math.max(1, Math.round(dpr))) { const k = kind(d, (y * W + x) * 4); if (!k) continue; a++; h = (h * 31 + y) % 65521; if (y < band / 2) u++; if (k === 3) ho++; if (k === 1) di++; }
      up.push(u); all.push(a); hot.push(ho); dim.push(di); sig.push(h);
    }
    const tr = __pawDev.trackingFor(app), now = performance.now();
    // the painted canvas itself for 1.3 s once the 20 s cut is in the feed (the frame strip)
    if (key === 'scenes' && !R.snapUntil && tr.feed.cuts.some((x) => x.t > 19000)) R.snapUntil = now + 1300;
    if (now < R.snapUntil && now - R.lastSnap >= 38) { R.lastSnap = now; R.snaps.push({ t: now, url: c.toDataURL() }); }
    R.frames.push({ t: now, rows: Math.ceil(band / Math.max(1, Math.round(dpr))), up, all, hot, dim, sig, cw: step / dpr, w: c.clientWidth, view: { start: app.view.start, span: app.view.span }, busy: tr.busy, done: tr.progress.done, total: tr.progress.total, stage: tr.progress.stage, cuts: tr.feed.cuts.map((x) => x.t) });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, key);
const stop = () => ev(() => { window.__rec.on = false; return window.__rec.frames; });
const snaps = () => ev(() => window.__rec.snaps);
// coverage in 24 css px buckets (the ordered dither leaves single columns empty at low cover), and how often
// the picture differs from the one 120 ms later (the field paints at 25 fps, rAF samples faster)
const cover = (f) => { const n = Math.round(24 / f.cw); let on = 0, all = 0; for (let i = 0; i + n <= f.all.length; i += n, all++) if (sum(f.all, i, i + n) > 0) on++; return on / all; };
const moving = (fs) => { let n = 0, d = 0; for (let i = 0; i < fs.length; i++) { const j = fs.findIndex((g) => g.t >= fs[i].t + 120); if (j < 0) break; n++; if (fs[j].sig.some((s, k) => s !== fs[i].sig[k])) d++; } return n ? d / n : 0; };
const xOf = (f, sec) => (sec * 1000 - f.view.start) / f.view.span * f.w;
const sum = (a, i0, i1) => { let s = 0; for (let i = Math.max(0, i0); i < Math.min(a.length, i1); i++) s += a[i]; return s; };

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
  await page.waitForFunction(() => !__pawDev.trackingFor(app).busy, null, { timeout: 400000 });
  await ev(() => { app.view.start = 0; app.view.span = app.doc.media.durationMs; });
  await wait(1500);

  // 1 + 2. Detect
  await record('scenes');
  await ev(() => { window.__det = __pawDev.trackingFor(app).detectScenes(); });
  for (let k = 0; k < 120 && !(await ev(() => __pawDev.trackingFor(app).feed.cuts.some((c) => c.t > 19000))); k++) await wait(25);
  await wait(120); await shot('cut-120ms'); await wait(180); await shot('cut-300ms'); await wait(500); await shot('cut-800ms');
  await page.waitForFunction(() => __pawDev.trackingFor(app).busy !== 'scenes', null, { timeout: 400000 });
  const fr = (await stop()).filter((f) => !f.light && (f.busy === 'scenes' || f.busy === ''));
  const sn = await snaps();
  writeFileSync(join(out, 'detect-frames.json'), JSON.stringify(fr.map((f) => ({ t: Math.round(f.t), done: f.done, stage: f.stage, up: f.up.join(','), hot: f.hot.join(',') }))));
  // 2. before the first count
  const firstBusy = fr.findIndex((f) => f.busy === 'scenes'), firstCount = fr.findIndex((f) => f.busy === 'scenes' && f.done > 0);
  const pre = fr.slice(firstBusy, firstCount > 0 ? firstCount : firstBusy);
  if (pre.length >= 2) {
    const late = pre.filter((f) => f.t - pre[0].t > 500), cv = Math.min(...late.map(cover)), mv = moving(pre);
    console.log(`     detect before its first count: ${pre.length} frames over ${Math.round(pre.at(-1).t - pre[0].t)} ms; after the first 0.5 s the row painted across >= ${(100 * cv).toFixed(0)} % of 24 px buckets, ${(100 * mv).toFixed(0)} % of 120 ms steps changed`);
    ok(late.length > 10 && cv > 0.9 && mv > 0.8, 'detect: alive across the whole row before its first count');
  } else console.log(`     detect: its first count came within ${pre.length} painted frame(s): too quick to judge (part 3 holds the state)`);
  // 1. the cut at 20 s
  // the hit peaks ~30 ms after the clunk (KR.ATTACK): take the hottest frame at the cut in the 0.8 s after the cut is in the feed
  const inFeed = fr.findIndex((f) => f.cuts.some((c) => Math.abs(c - 20000) < 100));
  const hotAt = (f) => { const i = Math.round(xOf(f, 20) / f.cw); return sum(f.hot, i - 3, i + 4); };
  let peakAt = inFeed;
  for (let k = inFeed; k >= 0 && k < fr.length && fr[k].t - fr[inFeed].t < 800; k++) if (hotAt(fr[k]) > hotAt(fr[peakAt])) peakAt = k;
  const hitAt = inFeed < 0 ? -1 : fr.findIndex((f) => f.t >= fr[peakAt].t - 30);
  const pre150 = hitAt > 0 ? fr.findLast((f) => f.t <= fr[hitAt].t - 150) || fr[0] : null;
  ok(hitAt > 0 && hotAt(fr[peakAt]) > 1.5 * hotAt(pre150), `the cut at 20 s lands with a hit (frame ${hitAt}, ${Math.round(fr[peakAt]?.t - fr[inFeed]?.t)} ms after it is in the feed, ${hotAt(fr[peakAt] || fr[0])} hot cells at the peak, ${pre150 ? hotAt(pre150) : '-'} 150 ms before)`);
  if (hitAt > 0) {
    const f0 = fr[hitAt], cx = xOf(f0, 20), ci = Math.round(cx / f0.cw), left = (f) => f.up.map((u, i) => [i, u]).filter(([i]) => i < ci - 4 && i > ci - Math.round(170 / f.cw));
    const at = (ms) => fr.reduce((b, f) => (Math.abs(f.t - f0.t - ms) < Math.abs(b.t - f0.t - ms) ? f : b), f0);
    const dist = (f) => { const l = left(f), n = l.reduce((p, [, u]) => p + u, 0); let far = 0; for (const [i, u] of l) if (u > 0) far = Math.max(far, (ci - i) * f.cw); return { n, far }; };
    const before = dist(fr[Math.max(0, hitAt - 3)]), series = [40, 100, 200, 300, 450, 650, 1000].map((ms) => ({ ms, ...dist(at(ms)), dt: Math.round(at(ms).t - f0.t) }));
    console.log(`     upper-half cells over the still shot left of the cut (${Math.round(cx)} px): before ${before.n}; ` + series.map((s) => `+${s.dt} ms: ${s.n} cells to ${Math.round(s.far)} px`).join(', '));
    const peak = Math.max(...series.map((s) => s.n)), early = series.find((s) => s.ms === 100), mid = series.find((s) => s.ms === 300), late = series.at(-1);
    ok(before.n <= 0.3 * peak && peak >= 8, `a disturbance where nothing was (${before.n} -> peak ${peak} cells)`);
    ok(mid.far > early.far, `it runs outward from the cut (${Math.round(early.far)} px at +${early.dt} ms, ${Math.round(mid.far)} px at +${mid.dt} ms)`);
    ok(late.n <= Math.max(2, 0.15 * peak), `and dies down (${late.n} cells at +${late.dt} ms)`);
    const hits = [0, 60, 150, 300].map((ms) => sum(at(ms).hot, ci - 3, ci + 4));
    for (const ms of [-40, 40, 120, 200, 320, 480, 700, 950]) {
      const s = sn.reduce((b, q) => (Math.abs(q.t - f0.t - ms) < Math.abs(b.t - f0.t - ms) ? q : b), sn[0]);
      if (s) writeFileSync(join(out, `snap-${String(Math.round(s.t - f0.t)).replace('-', 'm')}ms.png`), Buffer.from(s.url.split(',')[1], 'base64'));
    }
    writeFileSync(join(out, 'snap-meta.json'), JSON.stringify({ cutX: cx, width: f0.w }));
    console.log(`     hot cells at the cut: ${hits.map((h, k) => `+${[0, 60, 150, 300][k]} ms ${h}`).join(', ')}`);
  }
  await ev(() => window.__det);
  await page.waitForFunction(() => !__pawDev.trackingFor(app).busy, null, { timeout: 400000 });
  await wait(2500);

  // 3. A held loading state: the store as a Track in its model load, no counts (no sidecar job runs meanwhile)
  await record('track');
  await ev(() => { const tr = __pawDev.trackingFor(app); tr.feed = { trace: { t: [], v: [] }, cuts: [], done: [] }; tr.progress = { done: 0, total: 0, stage: 'model load', rate: 0 }; tr.busyRange = { t0: 20000, t1: 110000 }; tr.startedAt = Date.now(); tr.busy = 'track'; });
  await wait(1800); await shot('loading-a'); await wait(700); await shot('loading-b'); await wait(500);
  // counts flow: 5 % a 250 ms
  for (let k = 1; k <= 8; k++) { await ev((k) => { const tr = __pawDev.trackingFor(app); tr.progress = { done: 45 * k, total: 900, stage: 'tracking', rate: 0 }; }, k); await wait(250); }
  await wait(500); await shot('handover');
  const lf = (await stop()).filter((f) => !f.light);
  await ev(() => { const tr = __pawDev.trackingFor(app); tr.busy = ''; tr.busyRange = null; tr.progress = { done: 0, total: 0, stage: '', rate: 0 }; });
  const held = lf.filter((f) => f.busy === 'track' && f.done === 0 && f.t - lf[0].t > 800);
  const cv = Math.min(...held.map(cover)), mv = moving(held);
  const share = Math.max(...held.map((f) => f.all.reduce((a, b) => a + b, 0) / (f.all.length * f.rows)));
  const notDim = held.reduce((a, f) => a + f.all.reduce((p, q, i) => p + q - f.dim[i], 0), 0);
  console.log(`     loading (${held.length} frames over ${held.length ? Math.round(held.at(-1).t - held[0].t) : 0} ms): the row painted across >= ${(100 * cv).toFixed(0)} % of 24 px buckets, ${(100 * mv).toFixed(0)} % of 120 ms steps changed, at most ${(100 * share).toFixed(0)} % of the band's pixels, ${notDim} pixels not in the dim ink`);
  // the field leaves the Shots labels' boxes unpainted (holes); since c260bc35 a label also names the shot's type and tag
  // ('1 Static — intro'): ~14 % of the row's buckets on the activity clip's six shots
  ok(held.length > 20 && cv > 0.8, 'loading: the whole row is painted (but the labels)');
  ok(mv > 0.8, 'loading: it moves (breathing, drifting)');
  ok(share < 0.4 && notDim === 0, 'loading: low, in the dim ink only (never a column rim or a front)');
  // 550 ms after the last count (the idle field wakes again once a count has stood still for a second)
  const c360 = lf.filter((f) => f.busy === 'track' && f.done === 360), last = c360.find((f) => f.t - c360[0].t > 550);
  if (last) {
    const fx = xOf(last, 20 + 0.4 * 90), lo = Math.round(xOf(last, 22) / last.cw), hi = Math.round((fx - 60) / last.cw);
    const i0 = Math.round((fx + 120) / last.cw), behind = sum(last.all, lo, hi), ahead = sum(last.all, i0, last.all.length);
    const heldAhead = Math.max(...held.map((f) => sum(f.all, i0, f.all.length)));
    console.log(`     after the counts: ${behind} field pixels behind the front (no data streamed: the plain done field), ${ahead} ahead of it (${heldAhead} there while loading)`);
    ok(ahead < 0.1 * heldAhead, 'handover: the idle field has faded once the counts flow');
  }
} catch (e) { fails++; console.log('FAIL', e.stack || e); }
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
