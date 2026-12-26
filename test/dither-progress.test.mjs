// The live progress dither (src/ui/kit/dither-progress.js, src/features/timeline/progress-field.js; paw-rcjp): the bar's loop stops
// once nothing is in progress, reduced motion is one still frame, the timeline field is still (and empty without data) when idle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { K, KT, KR, barLife, setValue, advance, barPhase, barActive, barCells, fieldCells, frameLoop, mixRgb, FRAME_MS, rippleAt, hitAt } from '../src/ui/kit/dither-progress.js';
import { jobOf, seriesAt, seriesPeak, progressField, frontClock, liveCols, jobData, feedEvent, KF, PENDING } from '../src/features/timeline/progress-field.js';

/** A fake frame clock: tick() calls every subscriber once and advances time by one frame. */
function clock() {
  const subs = new Set(), c = { t: 0, subs, on: (f) => { subs.add(f); return () => subs.delete(f); }, now: () => c.t,
    run(ms) { for (const end = c.t + ms; c.t < end;) { c.t += FRAME_MS; for (const f of [...subs]) f(); } } };
  return c;
}

test('bar: the loop runs while the job advances and stops after the completion pulse; 0 and 1 are still', () => {
  const c = clock(), L = barLife();
  let frames = 0;
  const loop = frameLoop((t) => { frames++; advance(L, t); return barActive(L, t); }, c.on, c.now);
  setValue(L, 0, c.t);
  assert.equal(barActive(L, c.t), false, 'queued (0) is still');
  setValue(L, 0.3, c.t); loop.kick(); c.run(400);
  assert.ok(loop.running && frames > 5);
  setValue(L, 0.7, c.t); c.run(400);
  assert.ok(loop.running);
  setValue(L, 1, c.t);
  c.run(200);
  assert.ok(barPhase(L, c.t).pu > 0, 'the pulse plays');
  c.run(K.PULSE_MS + 2000);
  assert.equal(loop.running, false, 'the loop stopped');
  assert.equal(c.subs.size, 0, 'no frame subscription stays alive');
  const n = frames; c.run(1000);
  assert.equal(frames, n);
  assert.equal(barActive(L, c.t), false);
});

test('bar: a drop to a lower value drains the old fill, then the loop stops again', () => {
  const c = clock(), L = barLife();
  const loop = frameLoop((t) => { advance(L, t); return barActive(L, t); }, c.on, c.now);
  setValue(L, 0.9, 0); setValue(L, 0.1, 10);
  assert.ok(L.drain && L.drain.p > 0.8);
  loop.kick(); c.run(K.PULSE_MS + 200);
  assert.ok(barPhase(L, c.t).drain.q >= 0);
  setValue(L, 0, c.t); c.run(K.DRAIN_MS + 400);
  assert.equal(loop.running, false);
});

test('bar: reduced motion is one still frame: no easing, no pulse, no drain, nothing to animate', () => {
  const L = barLife();
  setValue(L, 0.2, 0); setValue(L, 1, 50); advance(L, 60, true);
  assert.equal(L.p, 1);
  assert.equal(barPhase(L, 60).pu, 0);
  setValue(L, 0.3, 70); advance(L, 80, true);
  assert.equal(L.drain, null);
  // the component draws the threshold at t = 0 under reduced motion: the same frame whenever it draws
  const a = barCells(300, 16, 1.5, 0, barPhase(L, 80)), b = barCells(300, 16, 1.5, 0, barPhase(L, 5000));
  assert.deepEqual([...a.cells], [...b.cells]);
});

test('bar: cells only on or off in three inks; full-strength hot cells only near the front; queued is gray dots', () => {
  const L = barLife();
  setValue(L, 0.5, 0);
  const W = 400, r = barCells(W, 16, 1, 1234, barPhase(L, 0));
  assert.ok(r.cells.every((c) => c <= 3));
  r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd + r.cd / 2; if (c === 3) assert.ok(Math.abs(x - W / 2) < 90, `hot cell at ${x}`); if (x > W / 2 + 40) assert.ok(c <= 1); });
  assert.ok(r.cells.some((c) => c === 3) && r.cells.some((c) => c === 2));
  const Q = barLife(); setValue(Q, 0, 0);
  assert.ok(barCells(W, 16, 1, 0, barPhase(Q, 0)).cells.every((c) => c <= 1));
  const I = barLife(); setValue(I, null, 0);
  assert.ok(barPhase(I, 0).ind && barActive(I, 0));
});

test('timeline: no job and no confidence draws nothing; confidence alone is still', () => {
  assert.ok(fieldCells(800, 56, 1.5, 0, { job: null, conf: [] }).cells.every((c) => c === 0));
  const conf = [{ x0: 100, x1: 500, at: (x) => (x > 300 && x < 360 ? 0.2 : 0.9) }];
  const a = fieldCells(800, 56, 1.5, 0, { y0: 0, y1: 53, job: null, conf }), b = fieldCells(800, 56, 1.5, 7777, { y0: 0, y1: 53, job: null, conf });
  assert.deepEqual([...a.cells], [...b.cells]);
  assert.ok(a.cells.some((c) => c === 4));
  a.cells.forEach((c, q) => { const x = ((q % a.nx) * a.cd + a.cd / 2) / 1.5; if (c) assert.ok(x >= 100 && x < 500); });
  // text holes stay empty
  const h = fieldCells(800, 56, 1.5, 0, { y0: 0, y1: 53, job: null, conf, holes: [[0, 0, 800, 56]] });
  assert.ok(h.cells.every((c) => c === 0));
});

test('timeline: the field clock ticks only while a job runs or drains, never when idle or under reduced motion', () => {
  const c = clock();
  let ticks = 0;
  const pf = progressField(() => ticks++, c.on, c.now);
  pf.set(null); c.run(1000);
  assert.equal(ticks, 0); assert.equal(pf.running, false);
  const job = { key: 'track', id: 1, t0: 0, t1: 1000, frac: 0.4, pass: 'main', map: (f) => ({ lo: 0, hi: f * 1000, fronts: [[f * 1000, 1]] }) };
  pf.set(job); c.run(400);
  assert.ok(ticks > 5 && pf.running);
  assert.ok(pf.geom(c.t, (ms) => ms).fronts.length === 1);
  pf.set(null); c.run(200);
  assert.ok(pf.geom(c.t, (ms) => ms).pu > 0, 'the pulse plays');
  c.run(K.PULSE_MS + KT.DRAIN_MS + 200);
  assert.equal(pf.running, false); assert.equal(c.subs.size, 0);
  assert.equal(pf.geom(c.t, (ms) => ms), null);
  const n = ticks; c.run(1000); assert.equal(ticks, n);
  pf.set(job, true); c.run(400);
  assert.equal(pf.running, false, 'reduced motion: drawn on progress changes only');
  pf.set(null, true);
  assert.equal(pf.geom(c.t, (ms) => ms), null, 'reduced motion: no pulse, no drain');
});

test('timeline: the job geometry comes from the real job: detect covers the video, Describe all walks its scenes', () => {
  assert.equal(jobOf({ busy: '' }, 1000), null);
  assert.equal(jobOf({ busy: 'list', busyRange: { t0: 0, t1: 9 } }, 1000), null);
  const d = jobOf({ busy: 'scenes', busyRange: null, progressFrac: 0.25 }, 8000), dm = d.map(d.frac);
  assert.deepEqual([d.t0, d.t1, dm.hi, dm.fronts[0][0]], [0, 8000, 2000, 2000]);
  const pf = progressField(() => {}, () => () => {}, () => 0);
  pf.set(jobOf({ busy: 'describe', busyRange: { t0: 0, t1: 100 }, progressFrac: 0 }, 1000));
  assert.equal(pf.geom(0, (ms) => ms).fade, 0, 'no position yet: no front');
  // paw-svg5: a stage that counts its own share (groups, shaft, inference: of 1000) is no place in the job: the front holds
  assert.equal(jobOf({ busy: 'track', busyRange: { t0: 0, t1: 9 }, progressFrac: 0.9, progress: { stage: 'groups' } }, 9).frac, null);
  // Describe all walks its scenes: half the job is the end of the first of two
  const da = jobOf({ busy: 'describe', jobSpans: [{ start_ms: 0, end_ms: 1000 }, { start_ms: 4000, end_ms: 6000 }], busyRange: { t0: 4000, t1: 6000 }, progressFrac: 0.75 }, 9000);
  assert.deepEqual([da.t0, da.t1, da.map(0.25).hi, da.map(0.75).hi], [0, 6000, 500, 5000]);
});

test('timeline: a track run under another label (the camera check) restarts its front after its cut pass, no false stall', () => {
  let t = 0;
  const pf = progressField(() => {}, () => () => {}, () => t), X = (ms) => ms / 10;
  const tr = (stage, done) => ({ busy: 'camera', startedAt: 7, busyRange: { t0: 0, t1: 10000 }, progress: { stage }, progressFrac: done / 100 });
  for (let d = 0; d <= 100; d += 10, t += 250) pf.set(jobOf(tr('scenes', d), 10000));
  for (let d = 0; d <= 40; d += 4, t += 250) { pf.set(jobOf(tr('tracking', d), 10000)); for (let k = 0; k < 5; k++) pf.geom(t + 50 * k, X); }
  const g = pf.geom(t, X);
  assert.ok(g.idle.w < 0.2, `the tracking count advances: no stall (idle ${g.idle.w.toFixed(2)})`);
  assert.ok(g.f > 0.3 && g.f < 0.5, `the front follows the tracking count (${g.f.toFixed(2)})`);
  assert.equal(jobOf({ busy: 'scenes', busyRange: null, progress: { stage: 'scenes' }, progressFrac: 0.5 }, 9).pass, 'main', 'Detect\'s own count is the main pass');
});

test('helpers: series lookup and color mixing', () => {
  const s = { t: [0, 10, 20], v: [0, 1, 0] };
  assert.equal(seriesAt(s, 5), 0.5); assert.equal(seriesAt(s, -5), 0); assert.equal(seriesAt(s, 99), 0); assert.ok(Number.isNaN(seriesAt({ t: [] }, 1)));
  assert.equal(mixRgb('#000000', 'rgb(200, 100, 50)', 0.5), 'rgb(100, 50, 25)');
  assert.equal(mixRgb('#fff', '#000', 0), 'rgb(255, 255, 255)');
});

// ---- paw-svg5: the smooth front and the live columns

/** Drive a front clock with events every `every` ms at `rate` (share per ms) for `ms`, sampling it every 40 ms. */
function drive(fc, { rate, every = 250, ms = 4000, t = 0, events = null }) {
  const out = [];
  for (let now = t; now <= t + ms; now += 40) {
    if (events) { for (const [at, f] of events) if (at > now - 40 && at <= now) fc.push(f, at); }
    else if (Math.floor(now / every) !== Math.floor((now - 40) / every) || now === t) fc.push(Math.min(1, Math.floor(now / every) * every * rate), now);
    out.push({ now, f: fc.at(now), tgt: fc.target });
  }
  return out;
}

test('front clock: advances in many small steps between 4 Hz events, never backwards, never far past the real count', () => {
  const rate = 0.1 / 1000, s = drive(frontClock(), { rate, ms: 6000 });
  for (let k = 1; k < s.length; k++) assert.ok(s[k].f >= s[k - 1].f, `monotonic at ${s[k].now}`);
  for (const p of s) assert.ok(p.f <= p.tgt + Math.min(KF.LEAD_MAX, 1.05 * rate * KF.LEAD_MS) + 1e-9, `bounded lead at ${p.now}: ${p.f} vs ${p.tgt}`);
  const steps = s.slice(25).map((p, k, a) => (k ? p.f - a[k - 1].f : 0)).slice(1);
  assert.ok(Math.max(...steps) < 0.012, `no jump: largest step ${Math.max(...steps)} (an event is 0.05)`);
  assert.ok(steps.filter((d) => d > 1e-5).length > 0.9 * steps.length, 'it moves on nearly every frame');
  assert.ok(Math.abs(s.at(-1).f - s.at(-1).tgt) < 0.06, 'and keeps up');
});

test('front clock: a stall stops it within its lead; a burst is caught up smoothly; a count stepping back is ignored', () => {
  const fc = frontClock(), rate = 0.1 / 1000;
  drive(fc, { rate, ms: 2000 });
  const at = fc.target, s = drive(fc, { rate, ms: 3000, t: 2040, events: [] });   // no events: stalled
  assert.ok(s.at(-1).f <= at + Math.min(KF.LEAD_MAX, fc.rate * KF.LEAD_MS) + 1e-9, 'held within its lead (KF.LEAD_MS of its measured rate)');
  assert.ok(s.at(-1).f - at < 0.07, 'a small margin');
  fc.push(0.2, 5100);   // steps back: nothing
  assert.equal(fc.target, at);
  fc.push(0.8, 5100);   // a burst (a buffered scene's frames)
  const b = drive(fc, { rate, ms: 1000, t: 5120, events: [] });
  for (let k = 1; k < b.length; k++) assert.ok(b[k].f - b[k - 1].f < 0.35, 'no single-frame jump to the burst');
  assert.ok(b[12].f > 0.75, `caught up within half a second: ${b[12].f}`);
  const after = drive(fc, { rate, ms: 3000, t: 6160, events: [] }).at(-1).f;
  assert.ok(after - fc.target < 0.12, `after the burst, a stall still holds within a small margin (the lead at under 2 x the rate) (${(after - fc.target).toFixed(3)})`);
  const st = frontClock(); st.push(0.3, 0); assert.equal(st.at(10, true), 0.3, 'reduced motion: exactly the count');
});

test('series peak: the samples in a column, a sparse series read between its samples, nothing past its ends', () => {
  const s = { t: [0, 10, 20, 30], v: [1, 5, 2, NaN] };
  assert.equal(seriesPeak(s, 5, 12), 5);
  assert.equal(seriesPeak(s, 40, 50), NaN);
  const sp = { t: [0, 1000, 2000], v: [0, 10, 0] };
  assert.equal(seriesPeak(sp, 400, 600), 5);
  assert.equal(seriesPeak({ t: [0, 100, 200, 300, 5000], v: [1, 1, 1, 1, 1] }, 2000, 2100), NaN, 'a gap far over its spacing stays empty');
});

test('live columns: heights follow the data; a closed stretch settles toward its level; a passed loop repeats its first pass', () => {
  const t = [], v = [];
  for (let ms = 0; ms < 4000; ms += 33) { t.push(ms); v.push(ms < 2000 ? 1 + Math.sin(ms / 100) : 10 + 8 * Math.sin(ms / 100)); }
  const s = { t, v }, hs = [];
  let c = liveCols({ layers: [{ s, kind: 'level' }] });
  for (let ms = 0; ms < 4000; ms += 50) hs.push(c(ms, ms + 50));
  assert.ok(hs.every((h) => h >= 0 && h <= 1));
  const lo = Math.max(...hs.slice(0, 35)), hi = Math.max(...hs.slice(45));
  assert.ok(lo < 0.4 && hi > 0.9, `quiet low (${lo}), busy tall (${hi})`);
  // settled: the busy stretch's columns pulled toward its mean
  const spread = (cc) => { const a = []; for (let ms = 2100; ms < 3900; ms += 50) a.push(cc(ms, ms + 50)); return Math.max(...a) - Math.min(...a); };
  const st = [{ t0: 2000, t1: 4000, at: 0 }];
  assert.ok(spread(liveCols({ layers: [{ s, kind: 'level' }], stretches: st, now: 0 })) > spread(liveCols({ layers: [{ s, kind: 'level' }], stretches: st, now: KF.SHOT_MS })) * 2);
  // a loop: repeats copy the first pass and have a gap at each repeat
  c = liveCols({ layers: [{ s, kind: 'level' }], loops: [{ t0: 2000, t1: 4000, P: 500, at: 0 }], now: KF.LOOP_MS, gapMs: 20 });
  assert.equal(c(2495, 2505), -1, 'gap at the first repeat');
  assert.ok(Math.abs(c(2700, 2720) - c(2200, 2220)) < 1e-9, 'the repeat has the first pass\'s shape');
  assert.ok(Number.isNaN(liveCols({ layers: [{ s: { t: [], v: [] }, kind: 'level' }] })(0, 10)), 'no data: NaN (the plain field)');
  assert.equal(liveCols({ layers: [{ s, kind: 'level' }] })(5000, 5050), PENDING, 'past its data: pending (the front only)');
  // track: its signal wins where its rows are; the frame change where they have not come yet
  const d = jobData({ key: 'track', feed: { trace: { t: [3000, 3100], v: [5, 6] }, cuts: [], done: [] }, frames: { t: [0, 100], v: [0, 1] }, t0: 0, t1: 4000 });
  const ct = liveCols(d);
  assert.equal(ct(90, 110), 1); assert.ok(Number.isFinite(ct(3000, 3050)));
});

test('job data: detect closes each shot with the cut found after it, describe each scene as it is described', () => {
  const feed = { trace: { t: [], v: [] }, cuts: [{ t: 3000, at: 10 }, { t: 1000, at: 5 }], done: [{ range: 1, at: 7 }] };
  assert.deepEqual(jobData({ key: 'scenes', feed, t0: 0, t1: 5000 }).stretches, [{ t0: 0, t1: 1000, at: 5 }, { t0: 1000, t1: 3000, at: 10 }]);
  assert.equal(jobData({ key: 'scenes', feed, t0: 0, t1: 5000, endAt: 99 }).stretches.at(-1).t1, 5000);
  assert.deepEqual(jobData({ key: 'describe', feed, spans: [{ start_ms: 0, end_ms: 9 }, { start_ms: 20, end_ms: 40 }], t0: 0, t1: 40 }).stretches, [{ t0: 20, t1: 40, at: 7 }]);
});

test('feed: progress trace and cuts land in rising time, once each', () => {
  const f = { trace: { t: [], v: [] }, cuts: [], done: [] };
  feedEvent(f, { trace: [[0, 1], [33, 2]], cuts: [33] }, 5);
  feedEvent(f, { trace: [[66, null], [33, 9], [10, 4]] }, 6);
  assert.deepEqual(f.trace.t, [0, 10, 33, 66]);
  assert.deepEqual(f.trace.v.slice(0, 3), [1, 4, 9]); assert.ok(Number.isNaN(f.trace.v[3]));
  assert.deepEqual(f.cuts, [{ t: 33, at: 5 }]);
});

test('timeline field: live columns paint their heights from the foot, cuts are full-height lines, no data is the plain field', () => {
  const W = 600, H = 56, dpr = 1, job = { x0: 0, x1: 600, lo: 0, hi: 500, fronts: [[500, 1]], fade: 1, pu: 0, P: 0, q: -1 };
  const col = (a) => (a < 250 ? 0.1 : 0.9);
  const r = fieldCells(W, H, dpr, 0, { y0: 0, y1: 53, job, col, cuts: [300] });
  const topOf = (x0, x1) => { let top = Infinity; r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd + r.cd / 2, y = Math.floor(q / r.nx) * r.cd + r.cd / 2; if (c && x >= x0 && x < x1 && y < top) top = y; }); return top; };
  assert.ok(topOf(60, 200) > 40, `quiet columns low: top ${topOf(60, 200)}`);
  assert.ok(topOf(340, 420) < 15, `busy columns tall: top ${topOf(340, 420)}`);
  const cutCol = [];
  r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd + r.cd / 2; if (Math.abs(x - 300) < r.cd && c === 3) cutCol.push(q); });
  assert.ok(cutCol.length > 0.6 * (53 / r.cd), `the cut is a full-height line of hot cells (${cutCol.length})`);
  const pend = fieldCells(W, H, dpr, 0, { y0: 0, y1: 53, job: { ...job, fade: 0 }, col: () => PENDING });
  assert.ok(pend.cells.every((c) => c === 0), 'data on its way (and no front heat): nothing drawn');
  const plain = fieldCells(W, H, dpr, 0, { y0: 0, y1: 53, job });
  assert.ok(topOf.call(null, 60, 200) > 40 && plain.cells.some((c, q) => c && Math.floor(q / plain.nx) * plain.cd < 12 && (q % plain.nx) * plain.cd < 200), 'without data the done region is the full-height plain field');
});

test('timeline field: the front stays painted where it is when the data catches up to it over a still stretch', () => {
  // a burst of counts puts the data edge past the shown front: the low columns there must not hide the front
  const W = 600, H = 44, F = 400, job = { x0: 0, x1: 600, lo: 0, hi: F, fronts: [[F, 1]], fade: 1, pu: 0, P: 0, q: -1 };
  const tip = (edge, t) => {
    const r = fieldCells(W, H, 1.25, t, { y0: 0, y1: 41, job, col: (a, b) => (b > edge ? PENDING : 0) });
    let m = -1, n = 0; r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd / 1.25; if (c >= 2 && x > F - 60) { n++; m = Math.max(m, x); } });
    return { m, n };
  };
  for (let t = 0; t < 3000; t += 47) {
    const behind = tip(F - 30, t), ahead = tip(F + 120, t);
    assert.ok(ahead.n >= 4, `the front shows over the low columns at ${t} ms (${ahead.n} cells)`);
    assert.ok(Math.abs(ahead.m - behind.m) <= 8, `at ${t} ms the front's tip is where it was (${behind.m} -> ${ahead.m} px)`);
  }
});

test('timeline field: over a tracked shot the confidence mass above a live column keeps its own ink, the column reads', () => {
  const W = 600, H = 56, job = { x0: 0, x1: 600, lo: 0, hi: 500, fronts: [[500, 1]], fade: 1, pu: 0, P: 0, q: -1 };
  const r = fieldCells(W, H, 1, 0, { y0: 0, y1: 53, job, col: () => 0.1, conf: [{ x0: 0, x1: 600, at: () => 1 }] });
  const inkTop = (x0, x1, k) => { let top = Infinity; r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd + r.cd / 2, y = Math.floor(q / r.nx) * r.cd + r.cd / 2; if ((c === 1 || c === 2) === k && c && x >= x0 && x < x1 && y < top) top = y; }); return top; };
  assert.ok(inkTop(60, 400, true) > 40, `the job's ink stops at the low column's top (${inkTop(60, 400, true)})`);
  assert.ok(inkTop(60, 400, false) < 30, `the confidence mass shows above it in its own ink (${inkTop(60, 400, false)})`);
});

// ---- paw-ysxd: a cut lands with a ripple; the idle field while the job has no place to show

test('ripple: bounded, nothing past its wavefront or after it ends, expanding, decaying, falling off with distance', () => {
  let worst = 0;
  for (let age = 0; age <= KR.MS + 50; age += 10) for (let dx = -400; dx <= 400; dx += 3) for (const dy of [-26, 0, 13]) {
    const w = rippleAt(dx, dy, age), r = Math.hypot(dx, dy);
    worst = Math.max(worst, Math.abs(w));
    if (r > KR.V * age + KR.LAMBDA / 2 || age <= 0 || age >= KR.MS) assert.equal(w, 0, `quiet at r ${r}, age ${age}`);
  }
  assert.ok(worst <= KR.A + 1e-9 && worst > 0.5 * KR.A, `bounded by its amplitude (${worst})`);
  const peak = (age, r0 = 0, r1 = 500) => { let m = 0; for (let r = r0; r <= r1; r += 1) m = Math.max(m, Math.abs(rippleAt(r, 0, age))); return m; };
  const reach = (age) => { let o = 0; for (let r = 0; r <= 600; r += 1) if (Math.abs(rippleAt(r, 0, age)) > 0.01) o = r; return o; };
  assert.ok(reach(60) < reach(200) && reach(200) < reach(400), `the ring runs out: ${reach(60)} < ${reach(200)} < ${reach(400)} px`);
  assert.ok(peak(800) < 0.15 * peak(60), `it dies down: ${peak(800).toFixed(3)} vs ${peak(60).toFixed(3)}`);
  assert.ok(peak(300, 0, 40) > peak(300, 120, 160), 'weaker farther from the cut');
  assert.ok(rippleAt(0, 0, 100) * rippleAt(KR.LAMBDA / 2, 0, 100) < 0, 'crests and troughs: an oscillation, not a bump');
  assert.ok(hitAt(0, KR.ATTACK) > 0.7 * KR.HIT && hitAt(0, 2) < hitAt(0, KR.ATTACK), 'the hit: a quick attack');
  assert.ok(hitAt(0, 400) < 0.02 * KR.HIT && hitAt(40, KR.ATTACK) < 0.05 * KR.HIT, 'gone in a fraction of a second, narrow at the cut');
});

test('ripple: a transient over the field; once it has passed the cells are the settled ones', () => {
  const job = { x0: 0, x1: 800, lo: 0, hi: 700, fronts: [[700, 1]], fade: 1, pu: 0, P: 0, q: -1 }, col = (a) => 0.2 + 0.5 * (a > 400);
  const base = fieldCells(800, 56, 1, 500, { y0: 0, y1: 53, job, col, cuts: [300] });
  const at = (age) => fieldCells(800, 56, 1, 500, { y0: 0, y1: 53, job, col, cuts: [300], ripples: [{ x: 300, y: 26.5, age }] });
  const diff = (r) => { let n = 0, far = 0; r.cells.forEach((c, q) => { if (c !== base.cells[q]) { n++; far = Math.max(far, Math.abs((q % r.nx) * r.cd + r.cd / 2 - 300)); } }); return { n, far }; };
  const d1 = diff(at(60)), d2 = diff(at(250));
  assert.ok(d1.n > 20 && d2.far > d1.far, `it disturbs the cells and spreads (${d1.n} cells to ${d1.far} px, then to ${d2.far} px)`);
  assert.equal(diff(at(KR.MS)).n, 0, 'nothing left once it has passed');
});

test('ripple: sent back over the done span, never ahead of the front (a crest there reads as the front jumping)', () => {
  const job = { x0: 0, x1: 800, lo: 0, hi: 400, fronts: [[400, 1]], fade: 1, pu: 0, P: 0, q: -1 }, col = () => 0.1;
  const base = fieldCells(800, 56, 1, 500, { y0: 0, y1: 53, job, col, cuts: [370] });
  for (const age of [100, 200, 300]) {
    const r = fieldCells(800, 56, 1, 500, { y0: 0, y1: 53, job, col, cuts: [370], ripples: [{ x: 370, y: 26.5, age }] });
    let back = 0, ahead = 0;
    r.cells.forEach((c, q) => { const x = (q % r.nx) * r.cd + r.cd / 2; if (c !== base.cells[q]) { if (x < 380) back++; else if (x > 420) ahead++; } });
    assert.ok(back > 5 && ahead === 0, `at ${age} ms the ring moves ${back} cells behind the front, ${ahead} ahead of it`);
  }
  // the hit is at the cut, and the cut lands when the front reaches it: 24 ms on, the front 3 px past, the hit still flashes
  const at = { ...job, hi: 373, fronts: [[373, 1]] }, still = (x) => (x < 370 ? 0 : 0.8), f = { y0: 0, y1: 53, job: at, col: still, cuts: [370] };
  const b0 = Uint8Array.from(fieldCells(800, 56, 1, 500, f).cells), hit = fieldCells(800, 56, 1, 500, { ...f, ripples: [{ x: 370, y: 26.5, age: KR.ATTACK }] });
  let hot = 0; hit.cells.forEach((c, q) => { if (c === 3 && b0[q] !== 3 && Math.abs((q % hit.nx + 0.5) * hit.cd - 370) <= 16) hot++; });
  assert.ok(hot >= 20, `the hit lights the cut as it lands at the front (${hot} more hot cells)`);
});

test('idle: the whole row breathes while the job has no place to show, then hands over to the front', () => {
  let tt = 0;
  const pf = progressField(() => {}, () => () => {}, () => tt);
  const X = (ms) => ms / 10, job = (frac, stage = '') => ({ key: 'track', id: 1, t0: 0, t1: 8000, frac, pass: 'main', map: (f) => ({ lo: 0, hi: f * 8000, fronts: [[f * 8000, 1]] }) });
  pf.set(job(0)); let g;
  for (; tt < 1500; tt += 40) { pf.set(job(0)); g = pf.geom(tt, X); }
  assert.ok(g.idle.w > 0.95 && g.idle.from === -Infinity, `loading: the whole row (${g.idle.w.toFixed(2)})`);
  const a = fieldCells(800, 56, 1, 1000, { y0: 0, y1: 53, job: g, idle: g.idle }), b = fieldCells(800, 56, 1, 1700, { y0: 0, y1: 53, job: g, idle: g.idle });
  // in pairs of cell columns: at a low cover the ordered dither lights every other column
  const cols = (r) => { const n = new Array(r.nx >> 1).fill(0); r.cells.forEach((c, q) => { if (c) n[(q % r.nx) >> 1]++; }); return n; };
  const ca = cols(a), on = ca.filter((n) => n > 0).length;
  assert.ok(on > 0.9 * ca.length, `cells across the whole band (${on} of ${ca.length} column pairs)`);
  assert.ok(a.cells.every((c) => c === 0 || c === 1), 'one dim ink: never the rim of a data column or a front');
  assert.ok(a.cells.some((c, q) => c !== b.cells[q]), 'it moves');
  const share = a.cells.filter(Boolean).length / a.cells.length;
  assert.ok(share > 0.03 && share < 0.35, `low and even (${(100 * share).toFixed(0)} % of the cells)`);
  for (let k = 1; tt < 3200; tt += 40, k++) { pf.set(job(Math.min(1, k * 0.004))); g = pf.geom(tt, X); }
  assert.ok(g.idle.w < 0.05 && g.idle.from > 0, `counts flowing: it has handed over (${g.idle.w.toFixed(3)}, from ${g.idle.from.toFixed(0)} px)`);
  for (let k = 0; k < 40; k++, tt += 40) { pf.set(job(null)); g = pf.geom(tt, X); }   // a stage counting its own share
  assert.ok(g.idle.w > 0.9 && g.idle.from === g.hi, 'a hold: alive again ahead of the front');
});
