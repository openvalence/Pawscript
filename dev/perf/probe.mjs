// dev/perf/probe.mjs -- paw-o60v: measuring helpers for a CDP-driven test instance (dev/test-app.mjs): page-side recorder (frame
// deltas, long tasks, Event Timing = input to next paint), the V8 CPU profiler (self time per function, mapped through the build's
// source maps to src/ file:line) and a devtools.timeline trace (script / style+layout / paint split on the renderer main thread).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';

/** Installs window.__perf in the page (idempotent). */
export async function install(page) {
  await page.evaluate(() => {
    if (window.__perf?.v === 2) return;
    const T = (window.__perf = { v: 2, frames: [], long: [], events: [], last: 0, on: true });
    const loop = (t) => { if (T.last) T.frames.push([t, t - T.last]); T.last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    new PerformanceObserver((l) => { for (const e of l.getEntries()) T.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: false });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) T.events.push({ name: e.name, start: e.startTime, dur: e.duration, wait: e.processingStart - e.startTime, proc: e.processingEnd - e.processingStart, id: e.interactionId || 0 }); }).observe({ type: 'event', durationThreshold: 16, buffered: false });
    // paw-juql: Event Timing leaves out pointermove and wheel (a drag, a scrub, a zoom): per such input, its time stamp to the
    // first task after the next animation frame (= that frame's paint done, roughly), measured here so no CDP round trip counts
    T.lat = [];
    for (const type of ['pointermove', 'wheel', 'keydown']) addEventListener(type, (e) => {
      if (!e.isTrusted) return;
      const t0 = e.timeStamp;
      requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => T.lat.push([type, performance.now() - t0]); ch.port2.postMessage(0); });
    }, { capture: true, passive: true });
  });
}
/** Clears the recorder; returns the page clock. */
export const mark = (page) => page.evaluate(() => { const T = window.__perf; T.frames = []; T.long = []; T.events = []; T.lat = []; performance.mark('__perf_mark'); (function __perfCal() { const e = performance.now() + 5; while (performance.now() < e); })(); return (T.cal = performance.now()); });
const q = (xs, p) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] : 0);
const r1 = (x) => Math.round(x * 10) / 10;
/** Frame deltas / long tasks / event timings since mark. */
export async function read(page) {
  const T = await page.evaluate(() => { const T = window.__perf; return { frames: T.frames.map((f) => f[1]), long: T.long.map((l) => l[1]), events: T.events, lat: T.lat, heap: performance.memory?.usedJSHeapSize || 0, dom: document.getElementsByTagName('*').length, canvases: document.querySelectorAll('canvas').length }; });
  const f = T.frames.slice().sort((a, b) => a - b), span = T.frames.reduce((a, b) => a + b, 0);
  const dropped = T.frames.reduce((s, d) => s + Math.max(0, Math.round(d / 16.67) - 1), 0);
  const ev = T.events.slice().sort((a, b) => a.dur - b.dur), ia = new Map();
  // one interaction (click, key) = its slowest event: input to the next paint. Not keyup: a key whose result paints nothing
  // (or the same pixels) gets no presentation, so its keyup entry runs on to whatever frame paints next (0.6-0.8 s on an idle page)
  for (const e of T.events) if (e.id && e.name !== 'keyup') ia.set(e.id, Math.max(ia.get(e.id) || 0, e.dur));
  const it = [...ia.values()].sort((a, b) => a - b);
  return {
    frames: f.length, fps: span ? r1((1000 * f.length) / span) : 0, p50: r1(q(f, 0.5)), p95: r1(q(f, 0.95)), max: r1(f.at(-1) || 0), dropped,
    long: T.long.length, longMs: Math.round(T.long.reduce((a, b) => a + b, 0)), longMax: Math.round(Math.max(0, ...T.long)), longs: T.long.map(Math.round),
    interactions: it.length, inpP50: Math.round(q(it, 0.5)), inpP90: Math.round(q(it, 0.9)), inpMax: Math.round(it.at(-1) || 0),
    events: ev.length, evP50: Math.round(q(ev.map((e) => e.dur), 0.5)), evMax: Math.round(ev.at(-1)?.dur || 0), evKinds: [...new Set(ev.map((e) => e.name))].join(','),
    ...Object.fromEntries(['pointermove', 'wheel', 'keydown'].map((k) => { const l = T.lat.filter((x) => x[0] === k).map((x) => x[1]).sort((a, b) => a - b); return [k, l.length ? { n: l.length, p50: r1(q(l, 0.5)), p95: r1(q(l, 0.95)), max: r1(l.at(-1)) } : undefined]; })),
    heapMB: Math.round(T.heap / 1e6), dom: T.dom, canvases: T.canvases,
  };
}
/** Time from now to the start of the second animation frame after fn() resolves (= the frame that shows its result). */
export const timed = (page, fn, arg) => page.evaluate(async ([src, a]) => {
  const f = (0, eval)('(' + src + ')'), t0 = performance.now();
  await f(a);
  const t1 = performance.now();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { call: Math.round(t1 - t0), paint: Math.round(performance.now() - t0) };
}, [fn.toString(), arg]);

// ---- CPU profile ----
export async function cdp(page) { return page.context().newCDPSession(page); }
export async function profStart(s, us = 250) { await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: us }); await s.send('Profiler.start'); }
const maps = new Map();
function mapper(dist, url) {
  const file = url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0];
  if (!maps.has(file)) { const p = join(dist, file + '.map'); maps.set(file, existsSync(p) ? new SourceMapConsumer(JSON.parse(readFileSync(p, 'utf8'))) : null); }
  return maps.get(file);
}
/** Stops the profiler; -> {total ms, top: [{self ms, %, fn, at: src file:line}], byFile: [{file, self ms}], incl: [src/ functions by inclusive ms]}. dist: the build's folder,
 *  or 'http' to fetch each script's map from where the page loaded it (a test instance's hidden maps, dev/test-app.mjs; the rig's). */
export async function profStop(s, dist, n = 15, { cal = 0, longs = [] } = {}) {
  const { profile } = await s.send('Profiler.stop');
  if (dist === 'http') for (const url of new Set(profile.nodes.map((x) => x.callFrame.url).filter((u) => /^https?:.*\.js(\?|$)/.test(u)))) {
    const file = url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0];
    if (!maps.has(file)) maps.set(file, await fetch(url.split('?')[0] + '.map').then((r) => (r.ok ? r.json() : null)).then((j) => (j ? new SourceMapConsumer(j) : null), () => null));
  }
  const self = new Map(), dt = new Map(), byId = new Map(profile.nodes.map((x) => [x.id, x]));
  for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) || 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000);
  let total = 0;
  const files = new Map(), keys = new Map(), parent = new Map(), incl = new Map();
  for (const nd of profile.nodes) for (const c of nd.children || []) parent.set(c, nd.id);
  const keyOf = (id) => {
    if (keys.has(id)) return keys.get(id);
    const cf = byId.get(id).callFrame;
    let at = cf.url ? cf.url.replace(/^https?:\/\/[^/]+\//, '') + ':' + (cf.lineNumber + 1) : '(' + (cf.functionName || 'native') + ')';
    let fn = cf.functionName || '(anon)';
    if (cf.url && dist) { const m = mapper(dist, cf.url); if (m) { const o = m.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber }); if (o.source) { at = o.source.replace(/^.*?\/(src|node_modules)\//, '$1/') + ':' + o.line; if (o.name && fn === '(anon)') fn = o.name; } } }
    const k = [fn, at];
    keys.set(id, k);
    return k;
  };
  for (const [id, ms] of dt) {
    const [fn, at] = keyOf(id), key = fn + ' ' + at;
    self.set(key, (self.get(key) || 0) + ms);
    if (!/^\((idle|program|garbage collector)\)/.test(fn)) for (let p = id, seen = new Set(); p != null; p = parent.get(p)) { const k = keyOf(p).join(' '); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + ms); } }
    if (!/^\((idle|program|garbage collector)\)/.test(fn)) total += ms;
    const file = at.replace(/:\d+$/, '');
    files.set(file, (files.get(file) || 0) + ms);
  }
  const top = [...self].filter(([k]) => !/^\(idle\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => ({ ms: r1(ms), pct: total ? Math.round((100 * ms) / total) : 0, fn: k }));
  const byFile = [...files].filter(([f]) => !/\(idle\)/.test(f)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f, ms]) => ({ ms: r1(ms), file: f }));
  const inclTop = [...incl].filter(([k]) => /src\//.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 2 * n).map(([k, ms]) => ({ ms: r1(ms), pct: total ? Math.round((100 * ms) / total) : 0, fn: k }));
  // the page's longest tasks (longs: [start, ms] on its clock, tied to the profiler's by mark's __perfCal), each with its functions by inclusive ms
  const calIds = new Set(profile.nodes.filter((x) => x.callFrame.functionName === '__perfCal').map((x) => x.id)), at = []; let tt = 0, calEnd = null;
  for (let i = 0; i < profile.samples.length; i++) { at.push(tt); tt += (profile.timeDeltas[i + 1] ?? 0) / 1000; if (calIds.has(profile.samples[i])) calEnd = tt; }
  const long = calEnd == null ? [] : [...longs].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t0, ms]) => {
    const a = t0 - cal + calEnd, by = new Map();
    for (let i = 0; i < at.length; i++) if (at[i] >= a && at[i] < a + ms) { const d = (profile.timeDeltas[i + 1] ?? 0) / 1000; for (let p = profile.samples[i], seen = new Set(); p != null; p = parent.get(p)) { const k = keyOf(p).join(' '); if (!seen.has(k)) { seen.add(k); by.set(k, (by.get(k) || 0) + d); } } }
    return { at: Math.round(t0 - cal), ms: Math.round(ms), in: [...by].filter(([k, x]) => x > 0.02 * ms && !/^\(root\)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 120).map(([k, x]) => `${r1(x)} ${k}`) };
  });
  return { busy: Math.round(total), top, byFile, incl: inclTop, blocks: long };
}

// ---- trace (script / style+layout / paint split) ----
export async function traceStart(s) {
  s._ev = [];
  if (!s._tr) { s._tr = true; s.on('Tracing.dataCollected', (d) => { for (const e of d.value) s._ev.push(e); }); }
  await s.send('Tracing.start', { categories: 'devtools.timeline,blink.user_timing', transferMode: 'ReportEvents' });
}
export async function traceStop(s) {
  const done = new Promise((r) => s.once('Tracing.tracingComplete', r));
  await s.send('Tracing.end'); await done;
  const ev = s._ev, busy = new Map();
  for (const e of ev) if (e.ph === 'X' && e.dur) busy.set(e.pid + ':' + e.tid, (busy.get(e.pid + ':' + e.tid) || 0) + 1);
  const main = ev.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain').sort((a, b) => (busy.get(b.pid + ':' + b.tid) || 0) - (busy.get(a.pid + ':' + a.tid) || 0))[0];
  s._ev = [];
  if (!main) return null;
  const cat = { script: ['FunctionCall', 'EvaluateScript', 'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'v8.compile', 'RunMicrotasks', 'v8.callFunction'], style: ['UpdateLayoutTree', 'RecalculateStyles', 'ParseAuthorStyleSheet'], layout: ['Layout'], paint: ['Paint', 'PrePaint', 'Layerize', 'UpdateLayer', 'CompositeLayers', 'Commit', 'PaintImage', 'RasterTask'], gc: ['MajorGC', 'MinorGC', 'V8.GCScavenger', 'V8.GCFinalizeMC', 'BlinkGC.AtomicPhase'] };
  const out = {};
  const m0 = ev.filter((e) => e.name === '__perf_mark').reduce((a, e) => Math.max(a, e.ts), 0);
  const mine = ev.filter((e) => e.pid === main.pid && e.tid === main.tid && e.ph === 'X' && e.dur && e.ts >= m0);
  for (const [k, names] of Object.entries(cat)) {
    const xs = mine.filter((e) => names.includes(e.name)).sort((a, b) => a.ts - b.ts);
    let sum = 0, end = 0;   // the union of the intervals (nested events of one kind count once)
    for (const e of xs) { const a = Math.max(e.ts, end), b = e.ts + e.dur; if (b > a) sum += b - a; end = Math.max(end, b); }
    out[k] = Math.round(sum / 1000);
  }
  const tasks = mine.filter((e) => e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask');
  out.busy = Math.round(tasks.reduce((a, e) => a + e.dur, 0) / 1000);
  let lo = Infinity, hi = -Infinity; for (const e of mine) { lo = Math.min(lo, e.ts); hi = Math.max(hi, e.ts + e.dur); }
  out.span = mine.length ? Math.round((hi - lo) / 1000) : 0;
  return out;
}
