// dev/long-run-heap-check.mjs -- paw-j5fa in the REAL window: a whole-video, single-shot points run (the fake's fake.grid: every
// frame in one burst after the inference, as tapnext_points sends a buffered scene) must land well under the renderer's 4 GB
// V8 heap. Your test instance started with FAKE_GRID=512 FAKE_GRID_GAP_MS=5000 (node dev/test-app.mjs start ...; the CDP_* env it
// prints). The JS heap (CDP Runtime.getHeapUsage, after a GC where it says so) at each stage, and its peak polled through the run:
//   A  the manual steps (job + appendFrames, the result, makeRun, the first save, lightenFrames, a pass reading every frame's
//      points), each measured after a GC
//   B  the real Track (tracking.runTrack) end to end, then its first save
// Each phase opens its own fresh copy of the clip (a clip opened before would bring back its autosaved runs).
//   node dev/long-run-heap-check.mjs <generated clip, ~428 s> <scratch dir for the project files> [--max-mb 1000]
import { connectTestApp } from './cdp-connect.mjs';
import { mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [clip0, dir] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
const mi = process.argv.indexOf('--max-mb'), maxMb = mi > 0 ? +process.argv[mi + 1] : 1000;
if (!clip0 || !dir) { console.error('usage: node dev/long-run-heap-check.mjs <clip> <scratch dir> [--max-mb N]'); process.exit(2); }
mkdirSync(dir, { recursive: true });
const { browser, page } = await connectTestApp();
const cdp = await page.context().newCDPSession(page);
const ev = (f, a) => page.evaluate(f, a);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
page.on('crash', () => { fails++; console.log('FAIL the renderer crashed'); });
const MB = (b) => Math.round(b / 1e6);
const used = async () => MB((await cdp.send('Runtime.getHeapUsage')).usedSize);
const gcUsed = async () => { await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); return used(); };
// the peak, polled while something runs (a CDP command waits for the main thread between tasks: a sample per task at worst):
// `peak` as the heap stood (garbage not yet collected counts), `live` the most found right after a forced GC (every 5th sample),
// which is what runs out at the 4 GB limit
const poll = () => {
  let on = true, peak = 0, live = 0, n = 0;
  const done = (async () => { while (on) { try { if (++n % 5) peak = Math.max(peak, await used()); else live = Math.max(live, await gcUsed()); } catch { break; } await new Promise((r) => setTimeout(r, 100)); } })();
  return { stop: async () => { on = false; await done; return { peak: Math.max(peak, live), live, n }; } };
};
const ready = async () => {
  const clip = resolve(join(dir, `clip-${Date.now()}.mp4`));
  copyFileSync(clip0, clip);
  await page.waitForFunction(() => window.appTabs && window.app?.project && window.__pawDev, null, { timeout: 90000 });
  for (const id of await ev(() => appTabs.list.map((t) => t.id))) await ev((id) => appTabs.appOf(id).project.close(), id);
  await ev((c) => appTabs.open([c]), clip);
  await page.waitForFunction((c) => app.doc.media?.path === c && app.player.ready, clip, { timeout: 60000 });
  await ev(async () => { const tr = __pawDev.trackingFor(app); await tr.list(); });
  return ev(() => { const t = __pawDev.trackingFor(app).trackers.find((x) => x.id === 'fake.grid'); return t ? { frames: Math.round(app.doc.media.durationMs / (1000 / app.doc.media.fps)) } : null; });
};
const req = { tracker: 'fake.grid', start_ms: 0, roi: { kind: 'box', x: 0.2, y: 0.2, w: 0.5, h: 0.6 } };
const out = {};
try {
  // ---- A: the steps one at a time, from a fresh page ----
  await page.reload();
  const media = await ready();
  if (!media) throw new Error('no fake.grid tracker: start the instance with FAKE_GRID=512');
  out.A = { before: await gcUsed() };
  let p = poll();
  await ev((req) => {
    const tr = __pawDev.trackingFor(app), frames = __pawDev.newFrames(), end_ms = app.doc.media.durationMs;
    window.__A = { frames, n: 0 };
    window.__A.job = tr.job('track', { cmd: 'track', video: app.doc.media.path, end_ms, params: {}, ...req }, { onFrames: (b) => { __pawDev.appendFrames(frames, b); __A.n += b.length; } })
      .then((r) => { __A.r = r; });
  }, req);
  // the burst is over when every frame is in (the fake waits FAKE_GRID_GAP_MS before its result)
  await page.waitForFunction((n) => __A.n >= n || __A.r, media.frames, { timeout: 600000, polling: 200 });
  ({ peak: out.A.burstPeak, live: out.A.burstLive } = await p.stop());
  out.A.afterBurst = await gcUsed();
  out.A.frames = await ev(() => __A.n);
  p = poll();
  await page.waitForFunction(() => __A.r, null, { timeout: 120000, polling: 200 });
  ({ peak: out.A.resultPeak, live: out.A.resultLive } = await p.stop());
  out.A.afterResult = await gcUsed();
  const err = await ev(() => __A.r.error || (__A.r.canceled ? 'canceled' : ''));
  if (err) throw new Error('job: ' + err);
  await ev(() => { const tr = __pawDev.trackingFor(app); __A.run = __pawDev.makeRun({ n: 99, tracker: tr.trackers.find((x) => x.id === 'fake.grid'), params: {}, range: { start: 0, end: app.doc.media.durationMs }, roi: null, result: __A.r.result, frames: __A.frames, runs: [] }); __A.r = null; __A.frames = null; });
  out.A.afterMakeRun = await gcUsed();
  // the first save: the store's own (copy-on-write) write of a project holding just this run, then its lighten pass
  p = poll();
  await ev(async (path) => { const tr = __pawDev.trackingFor(app); tr.runs = [__A.run]; await tr.saveRunsFile(path); }, resolve(join(dir, 'A.pawproj')));
  ({ peak: out.A.savePeak, live: out.A.saveLive } = await p.stop());
  out.A.afterSave = await gcUsed();
  await page.waitForTimeout(8000);   // lightenFrames runs after the write (sliced, in the background)
  out.A.afterLighten = await gcUsed();
  await ev(() => { for (const o of __A.run.frames.ov) void o?.pts; });   // every frame's points read once (the decoded ones held FIFO)
  out.A.afterReadAll = await gcUsed();
  out.A.check = await ev(() => { const ov = __A.run.frames.ov[100]; return { pts: ov.pts.length, points: ov.points.length, boxes: ov.boxes.length, q: ov.pts[0] }; });
  console.log('A', JSON.stringify(out.A));

  // ---- B: the real Track, from a fresh page ----
  await page.reload();
  await ready();
  out.B = { before: await gcUsed() };
  p = poll();
  const rb = await ev(async (req) => {
    const tr = __pawDev.trackingFor(app), t = tr.trackers.find((x) => x.id === 'fake.grid');
    const r = await tr.runTrack(t, { start: 0, end: app.doc.media.durationMs }, { box_points: 512 }, req.roi, [], { scenes: 'one', check: false });
    return { error: r.error || null, canceled: !!r.canceled, frames: r.run?.frames?.t?.length || 0, points: r.run?.points?.at?.length || 0 };
  }, req);
  ({ peak: out.B.trackPeak, live: out.B.trackLive } = await p.stop());
  out.B.afterTrack = await gcUsed();
  Object.assign(out.B, rb);
  p = poll();
  await ev(async (path) => { await __pawDev.trackingFor(app).saveRunsFile(path); }, resolve(join(dir, 'B.pawproj')));
  ({ peak: out.B.savePeak, live: out.B.saveLive } = await p.stop());
  await page.waitForTimeout(8000);
  out.B.afterSave = await gcUsed();
  console.log('B', JSON.stringify(out.B));
  ok(out.A.frames >= media.frames, `A: every frame arrived (${out.A.frames} of ${media.frames})`);
  ok(out.A.check.pts === 512 && out.A.check.points + out.A.check.boxes === 512, 'A: a stored frame still reads 512 pts, its points and boxes');
  ok(!rb.error && !rb.canceled && rb.frames >= media.frames, `B: Track landed a run (${rb.frames} frames, ${rb.points} script points)`);
  // live: what a GC keeps (the 4 GB limit is on that); the heap as it stood also counts garbage V8 had not collected yet
  const peak = Math.max(out.A.burstPeak, out.A.resultPeak, out.A.savePeak, out.B.trackPeak, out.B.savePeak);
  const live = Math.max(...Object.entries({ ...out.A, ...Object.fromEntries(Object.entries(out.B).map(([k, v]) => ['B' + k, v])) }).filter(([k, v]) => typeof v === 'number' && !/Peak$|frames|points/.test(k)).map(([, v]) => v));
  ok(live < maxMb, `live JS heap at most ${live} MB < ${maxMb} MB (the heap as it stood, garbage included: at most ${peak} MB)`);
} catch (e) { fails++; console.log('FAIL', e.message); console.log(JSON.stringify(out)); }
await browser.close().catch(() => {});
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
