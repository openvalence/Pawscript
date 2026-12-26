// progress-field.js -- the timeline as the progress surface (paw-rcjp, mockup v9-timeline v9c) on the Scenes row: the running
// tracker job's done region and fronts at their real times (dither-progress.js fieldCells), the pulse and the drain when it ends,
// and the tracker's confidence inside tracked shots (still). Pure except the default clock; test/dither-progress.test.mjs.
// paw-svg5 (owner: "jumpy and doesn't really show any live data, it should be a smooth advance"; "have some verticality"):
//  - the front is a clock (frontClock) that runs at the job's measured rate between the sidecar's progress events (4 a second),
//    never more than a short lead ahead of the last real count, never backwards;
//  - behind it each column rises with what the job found there (liveCols): the frame change the scene pass, a loop search or
//    a buffering tracker measured, the tracker's own signal once its rows come, the tags describe saw on its frames; cuts are
//    full-height lines as they are found; a finished stretch (a shot closed by its cut, a described scene) settles toward its
//    level (the shot look), and a loop the front has passed repeats its first pass's shape with a gap at each repeat (the loop
//    look). Only real data: where none has come yet the done region is the plain field.
// paw-ysxd (owner: "the cuts should spread from the center with some weight, like a firm clunk sending a ripple back, while the
// tracker is loading the whole space should be alive"): a cut lands when the front reaches it, a hit and a damped ring from the
// band's middle (dither-progress.js KR: a transient, gone in under a second); while the job has no place to show (no count yet,
// a stage counting its own share, a count stalled for a second) the row ahead of any front breathes in the dim ink (KI: low,
// even, drifting: it never reads as data) and fades out as the counts come.
import { ss } from '../../ui/kit/dither-fx.js';
import { jobGeom, endPhase, frameLoop } from '../../ui/kit/dither-progress.js';

/** liveCols: a column the job's data has not reached yet. */
export const PENDING = -2;

export const KF = {
  LEAD_MS: 400,     // the front may run this much of the job's work ahead of the last count (the sidecar sends 4 a second)
  LEAD_MAX: 0.25,   // and never more than this share of the job (a 2 s job's events are a fifth of it apart)
  TAU_MS: 120,      // the shown front follows its estimate with this time constant (a burst is caught up in ~3 x this)
  RATE_A: 0.35,     // the rate EMA's weight per advancing event
  SHOT_MS: 700, SHOT_FLAT: 0.6,   // a closed stretch settles this far toward its level over this long
  LOOP_MS: 700,     // a passed loop takes its repeating look over this long
  STALL_MS: 1000,   // paw-ysxd: a count still this long (a stage with no frames: a model load, a PCA, a result) wakes the idle field
  IDLE_MS: 350,     // the idle field fades in and out with this time constant (it hands over to the front and columns)
};
const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

/** The front's clock in job shares (0..1). push(f, now) on every progress event; at(now, still) -> the share to draw: the last
 *  count plus the measured rate's run since, at most KF.LEAD_MS of work (and KF.LEAD_MAX) ahead, eased, never decreasing. */
export function frontClock() {
  let tgt = 0, tAt = 0, rate = 0, shown = 0, last = null, any = false;
  return {
    push(f, now) {
      if (!Number.isFinite(f)) return;
      if (!any) { any = true; tgt = Math.max(tgt, f); tAt = now; return; }
      if (f <= tgt) return;   // a count that does not advance (or steps back) changes nothing
      // a burst (a buffered scene's rows, a stage that stalled then caught up) counts at most 3 x the rate so far: it must not
      // let the front run far ahead of the next counts
      if (now > tAt) { const r = (f - tgt) / (now - tAt); rate = rate ? rate + KF.RATE_A * (Math.min(r, 3 * rate) - rate) : r; }
      tgt = f; tAt = now;
    },
    at(now, still = false) {
      if (still) { last = now; return (shown = Math.max(shown, tgt)); }
      const lead = Math.min(KF.LEAD_MAX, rate * KF.LEAD_MS), est = Math.min(1, tgt + Math.min(lead, rate * Math.max(0, now - tAt)));
      const dt = last == null ? Infinity : Math.max(0, now - last);
      last = now;
      shown = Math.min(Math.max(shown, shown + (est - shown) * (1 - Math.exp(-dt / KF.TAU_MS))), Math.max(shown, tgt + lead));
      return shown;
    },
    get target() { return tgt; },
    get rate() { return rate; },
    get movedAt() { return tAt; },   // when the count last advanced (or first came)
  };
}

/** Stages whose done / total are the stage's own share (of 1000), not a place in the job: the front holds through them. */
const HOLD = new Set(['groups', 'shaft', 'inference']);

/** The running job of a tracking store: {key, id, t0, t1 (ms), frac (0..1, null: hold), pass, map(f) -> {lo, hi, fronts}} | null.
 *  Detect (no range) covers the whole video; Describe all covers its scenes, the share walking them in turn (tr.jobSpans). */
export function jobOf(tr, durationMs) {
  if (!tr?.busy || tr.busy === 'list') return null;
  const spans = tr.busy === 'describe' && tr.jobSpans?.length > 1 ? tr.jobSpans : null;
  const r = spans ? { t0: spans[0].start_ms, t1: spans[spans.length - 1].end_ms }
    : tr.busyRange ?? (tr.busy === 'scenes' && durationMs > 0 ? { t0: 0, t1: durationMs } : null);
  if (!r || !(r.t1 > r.t0)) return null;
  const stage = tr.progress?.stage || '', f = Math.min(1, Math.max(0, tr.progressFrac || 0));
  const map = (f) => {
    let hi = r.t0 + f * (r.t1 - r.t0);
    if (spans) { const x = f * spans.length, i = Math.min(spans.length - 1, Math.floor(x)), s = spans[i]; hi = s.start_ms + (x - i) * (s.end_ms - s.start_ms); }
    return { lo: r.t0, hi, fronts: [[hi, 1]] };
  };
  return { key: tr.busy, id: tr.startedAt || 0, t0: r.t0, t1: r.t1, frac: HOLD.has(stage) ? null : f,
    // a track's own cut pass counts 0..n, then its tracking counts again from 0: the clock restarts there. Any job that runs a
    // track does (the camera check's whole-frame run too); Detect's own count is its 'scenes' stage throughout.
    pass: tr.busy !== 'scenes' && stage === 'scenes' ? 'cuts' : 'main', map };
}

/** The last index with t[i] <= ms (t ascending, t[0] <= ms). */
function below(t, ms) {
  let lo = 0, hi = t.length - 1;
  if (t[hi] <= ms) return hi;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= ms) lo = m; else hi = m; }
  return lo;
}
/** A series {t, v} (t ascending) at time ms, linear between samples, held at the ends; NaN when empty. */
export function seriesAt(s, ms) {
  const t = s?.t, n = t?.length || 0;
  if (!n) return NaN;
  if (ms <= t[0]) return s.v[0];
  if (ms >= t[n - 1]) return s.v[n - 1];
  const lo = below(t, ms), u = (ms - t[lo]) / (t[lo + 1] - t[lo] || 1);
  return s.v[lo] + (s.v[lo + 1] - s.v[lo]) * u;
}

/** A series' peak over [a, b] ms (its samples there), else, between two samples closer than 3 x its mean spacing (describe's
 *  few frames a scene), the line between them; NaN where it has nothing. Non-finite samples are skipped. */
export function seriesPeak(s, a, b) {
  const t = s?.t, n = t?.length || 0;
  if (!n || b < t[0] || a > t[n - 1]) return NaN;
  let i = a <= t[0] ? 0 : below(t, a), m = -Infinity;
  if (t[i] < a) i++;
  for (; i < n && t[i] <= b; i++) if (s.v[i] > m) m = s.v[i];
  if (m > -Infinity) return m;
  const j = below(t, a), gap = n > 1 ? 3 * (t[n - 1] - t[0]) / (n - 1) : 0;
  if (j + 1 >= n || t[j + 1] - t[j] > gap || !Number.isFinite(s.v[j]) || !Number.isFinite(s.v[j + 1])) return NaN;
  return s.v[j] + (s.v[j + 1] - s.v[j]) * ((a + b) / 2 - t[j]) / (t[j + 1] - t[j] || 1);
}

const scales = new WeakMap();
// one gray level of mean frame change (a still shot's codec noise is ~0.1 at the scan width; motion is from ~1 up); one tag seen
const LEVEL_FLOOR = 1;
/** A series scaled 0..1 for the field: 'level' (frame change, tags seen: v / its 95th percentile, at least LEVEL_FLOOR, so a
 *  job that starts on a still shot shows its noise low, not as tall as the busiest frames so far) or 'signal' (a tracker's
 *  value: its 2nd..98th percentile). The percentiles are refreshed as the series grows by an eighth. -> v => 0..1 */
export function scaler(s, kind) {
  const n = s?.v?.length || 0;
  let c = scales.get(s);
  if (!c || c.kind !== kind || n > c.n * 1.125 + 8 || n < c.n) {
    const v = Array.from(s?.v || []).filter(Number.isFinite).sort((p, q) => p - q), q = (p) => (v.length ? v[Math.min(v.length - 1, Math.floor(p * v.length))] : 0);
    c = { kind, n, lo: kind === 'signal' ? q(0.02) : 0, hi: kind === 'signal' ? q(0.98) : Math.max(LEVEL_FLOOR, q(0.95)) };
    scales.set(s, c);
  }
  const d = c.hi - c.lo;
  return (v) => (d > 1e-9 ? Math.min(1, Math.max(0, (v - c.lo) / d)) : v > c.lo ? 1 : 0);
}

/** The columns behind the front: (a, b) ms -> height 0..1, NaN (the job streams no data: the plain field), PENDING (it does,
 *  but not this far yet: only the front's heat) or -1 (a loop's repeat gap: nothing).
 *  layers: [{s: {t, v}, kind: 'level' | 'signal'}] (the first with data in the column wins), stretches: [{t0, t1, at}] (closed:
 *  they settle toward their mean from `at`), loops: [{t0, t1 (its extent's end), P (ms), at}] (the repeating look from `at`),
 *  now, still (no motion: settled at once), gapMs (a repeat gap's width). */
export function liveCols({ layers = [], stretches = [], loops = [], now = 0, still = false, gapMs = 0 }) {
  const ls = layers.filter((l) => l.s?.t?.length).map((l) => ({ s: l.s, f: scaler(l.s, l.kind) }));
  const raw = (a, b) => { for (const l of ls) { const p = seriesPeak(l.s, a, b); if (Number.isFinite(p)) return l.f(p); } return ls.length ? PENDING : NaN; };
  const level = (st) => {
    if (st.mean === undefined) {
      let sum = 0, k = 0;
      const step = Math.max(1, (st.t1 - st.t0) / 64);
      for (let x = st.t0; x < st.t1; x += step) { const h = raw(x, x + step); if (h >= 0) { sum += h; k++; } }
      st.mean = k ? sum / k : NaN;
    }
    return st.mean;
  };
  const u = (at, ms) => (still ? 1 : ease((now - at) / ms));
  const settled = (a, b) => {
    let h = raw(a, b);
    const m = (a + b) / 2, st = stretches.find((x) => m >= x.t0 && m < x.t1);
    if (st && h >= 0) { const L = level(st); if (Number.isFinite(L)) h += (L - h) * KF.SHOT_FLAT * u(st.at, KF.SHOT_MS); }
    return h;
  };
  return (a, b) => {
    const m = (a + b) / 2, lp = loops.find((l) => l.P > 0 && m >= l.t0 + l.P && m < l.t1);
    if (!lp) return settled(a, b);
    const w = u(lp.at, KF.LOOP_MS), k = Math.floor((m - lp.t0) / lp.P), ph = m - lp.t0 - k * lp.P;
    if (w > 0.5 && (ph < gapMs / 2 || lp.P - ph < gapMs / 2)) return -1;
    const h = settled(a, b), h1 = settled(a - k * lp.P, b - k * lp.P);   // the same moment of the first pass
    if (h >= 0 && h1 >= 0) return h + (h1 - h) * w;
    return w > 0.5 && h1 >= 0 ? h1 : h;
  };
}

/** paw-svg5: a progress event's streamed data into a job's feed (the tracking store's `feed`): `trace` [[t_ms, v | null], ...] kept in
 *  rising time (a repeated time replaces), `cuts` [t_ms] with the time they came (now). */
export function feedEvent(feed, e, now) {
  const tr = feed.trace;
  if (Array.isArray(e.trace)) for (const p of e.trace) {
    const t = +p?.[0], v = p?.[1] == null ? NaN : +p[1], n = tr.t.length;
    if (!Number.isFinite(t)) continue;
    if (!n || t > tr.t[n - 1]) { tr.t.push(t); tr.v.push(v); continue; }
    let i = 0, j = n;
    while (i < j) { const m = (i + j) >> 1; if (tr.t[m] < t) i = m + 1; else j = m; }
    if (tr.t[i] === t) tr.v[i] = v; else { tr.t.splice(i, 0, t); tr.v.splice(i, 0, v); }
  }
  if (Array.isArray(e.cuts)) for (const t of e.cuts) if (Number.isFinite(+t)) feed.cuts.push({ t: +t, at: now });
}

/** A job's live data for liveCols, from the tracking store: key, feed (tracking `feed`), frames (a track's rows so far, {t, v}),
 *  spans (Describe all's scenes), t0 / t1 (the job's extent), endAt (when it ended, while it drains). -> {layers, stretches,
 *  cuts: [ms]}. Track: its signal where its rows are, the frame change where they have not come yet; detect: the frame change,
 *  each shot closed by the cut found after it (the last one by the job's end); describe: the tags seen, each scene closed when
 *  it is described. */
export function jobData({ key, feed, frames = null, spans = null, t0, t1, endAt = null }) {
  const level = { s: feed?.trace, kind: 'level' }, cuts = (feed?.cuts || []).map((c) => c.t);
  const layers = key === 'track' ? [{ s: frames, kind: 'signal' }, level] : [level];
  let stretches = [];
  if (key === 'scenes') {
    const cs = [...(feed?.cuts || [])].filter((c) => c.t > t0 && c.t < t1).sort((a, b) => a.t - b.t);
    stretches = cs.map((c, k) => ({ t0: k ? cs[k - 1].t : t0, t1: c.t, at: c.at }));
    if (endAt != null) stretches.push({ t0: cs.length ? cs[cs.length - 1].t : t0, t1, at: endAt });
  } else if (key === 'describe') {
    stretches = spans ? (feed?.done || []).filter((d) => spans[d.range]).map((d) => ({ t0: spans[d.range].start_ms, t1: spans[d.range].end_ms, at: d.at }))
      : endAt != null ? [{ t0, t1, at: endAt }] : [];
  }
  return { layers, stretches, cuts };
}

/** The field's clock: set(job, still) on every change; geom(now, X) for the painter. onTick runs at most every FRAME_MS while a
 *  job runs or its pulse and drain play, never otherwise (still: never). since(key, now) -> when key was first asked for in
 *  this job (a loop's or a stretch's morph start); endAt: when the last job ended while it drains (its last stretch closes). */
export function progressField(onTick, on, now = () => performance.now()) {
  let run = null, end = null, still = false, clock = frontClock(), seen = new Map(), idleW = 0, idleT = null;
  const live = (t) => !still && (!!run || (!!end && !!endPhase(end.at, t)));
  const loop = frameLoop((t) => { onTick(); return live(t); }, on, now);
  /** paw-ysxd: the idle field's weight at t, easing toward 1 while the job has no place to show (no count yet, a stage that
   *  counts its own share, a stall), toward 0 otherwise. */
  const idleAt = (t, loading) => {
    const dt = idleT == null ? Infinity : Math.max(0, t - idleT);
    idleT = t;
    idleW += ((loading ? 1 : 0) - idleW) * (still ? 1 : 1 - Math.exp(-dt / KF.IDLE_MS));
    return idleW;
  };
  const geomOf = (r, f, e, fade, X) => ({ ...jobGeom({ ...r, ...r.map(f) }, e, fade, X), key: r.key, f });
  return {
    set(job, isStill = false) {
      const t = now();
      still = isStill;
      if (job) {
        const fresh = !run || job.id !== run.id || job.key !== run.key;
        if (fresh || job.pass !== run.pass) clock = frontClock();
        if (fresh) seen = new Map();
        if (job.frac != null) clock.push(job.frac, t);
        run = job; end = null;
      } else if (run) { end = still ? null : { at: t, run }; run = null; }
      if (live(t)) loop.kick(); else loop.stop();
    },
    /** fieldCells' job at time t (X: ms -> px), with its key and the share drawn (f); null when nothing runs or drains. */
    geom(t, X) {
      if (run) {
        const f = clock.at(t, still), g = geomOf(run, f, null, ss(0, 0.04, f), X), placed = clock.target > 0;
        const w = idleAt(t, run.frac == null || !placed || t - clock.movedAt > KF.STALL_MS);
        return { ...g, idle: { w, from: placed ? g.hi : -Infinity } };   // no place yet: the whole row
      }
      const e = end && endPhase(end.at, t, still), w = idleAt(t, false);
      if (!e) { end = null; return null; }
      return { ...geomOf(end.run, 1, e, e.fade, X), idle: { w, from: -Infinity } };
    },
    since(key, t) { if (!seen.has(key)) seen.set(key, t); return seen.get(key); },
    get endAt() { return end?.at ?? null; },
    get running() { return loop.running; },
  };
}
