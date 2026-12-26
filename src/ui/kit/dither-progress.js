// dither-progress.js -- live progress in the dither identity (paw-rcjp): the kit ProgressBar (mockup v8-bar) and the timeline's
// progress field (mockup v9-timeline, v9c). Pure except paintCells (a canvas) and frameLoop's default clock; test/dither-progress.test.mjs.
// The rule of dither-fx.js: a cell is on when V > T, T = a * wave + (1 - a) * Bayer. V moves only with real progress (the fill, the
// fronts, the pulse, the drain); the wave is the only thing that moves on its own, and only while something is in progress.
import { TAU, cl, ss, BF, B2F, vnoise, fbm, ditherGeom, onFrame } from './dither-fx.js';

export const K = {
  BASE: 0.07,                 // coverage everywhere: the empty bar's sparse gray dots
  DONE: 0.34,                 // coverage behind the front
  HOT: 0.5,                   // the front's bump
  PULSE: 0.2,                 // extra coverage at the pulse peak
  IND: 0.14,                  // indeterminate: a held field, no front (no position to show)
  A_CALM: 0.22, A_HOT: 0.5,   // wave weight in T: calm areas, at a front
  WAVE_PX: 160, WAVE_MS: 2000, BOIL_PX: 10, BOIL_MS: 400,
  SIG_BEHIND: 40, SIG_AHEAD: 12,   // front shape: a long tail into the done region, a sharp lead edge
  PULSE_MS: 400, DRAIN_MS: 800, DRAIN_EDGE: 48,
  EASE_MS: 160,               // the fill follows the value with this time constant, so a progress event never jumps the front
};
/** The timeline field's constants (v9c, scaled where the mockup's band was 273 px tall). */
export const KT = {
  DONE: 0.34, WAVE_PX: 240, SIG_BEHIND: 40, SIG_AHEAD: 14, TRACK_BEHIND: 30,   // paw-svg5: a tighter front (72 / 18 / 40 read as a blob)
  DRAIN_MS: 1200, DRAIN_EDGE: 96, DRAIN_MARGIN: 220, PULSE_INK: 0.1, PULSE_W: 420,
  FIELD: 0.7,                 // the done region's ink: the stage hue mixed this far toward the ground
  TINT: 0.74,                 // the confidence mass: --reality mixed this far toward the ground
  EDGE_AMP: 10, EDGE_PY: 46, EDGE_PX: 260, EDGE_MS: 2000, EDGE_R: 0.9,   // a front's edge bulges and lags along the band's height (paw-svg5: 40 wobbled the front)
  RAG: 90, DIAG: 0.35,        // the pulse and drain edges: raggedness (px) and slant
  BAND: 273,                  // the mockup's band height: the mass sizes below are in its px
  DATA: 0.62, HMIN: 6, HMAX_C: 170, SOFT: 10, DMIN: 0.3, CONF_ROUGH: 6, SHAKY_ROUGH: 60,
  // paw-svg5: the live columns behind the front (progress-field.js liveCols): a column of height h (0..1 of the band) rises
  // from the band's foot, at least COL_MIN px, its top COL_RIM px in the stage ink; a cut is a full-height line
  COL: 0.5, COL_MIN: 2, COL_RIM: 2.5, CUT: 0.9,
};
/** paw-ysxd (owner: "the cuts should spread from the center with some weight, like a firm clunk sending a ripple back"): a cut
 *  found lands as a hit (a full-height flash at the cut: a 24 ms attack, gone in ~0.3 s) and a ring that runs out from the band's
 *  middle at the cut, a damped wave: V px a ms, LAMBDA px between crests, its amplitude A falling with age (TAU ms) and distance
 *  (L px), nothing past its wavefront, nothing after MS, nothing ahead of the front (fieldCells: back over the done span). A
 *  transient over the columns: when it has passed they are what they were. */
export const KR = { V: 0.5, LAMBDA: 40, A: 0.9, TAU: 300, L: 420, MS: 1100, ATTACK: 24, HIT: 1.2, HIT_MS: 90, SQUASH: 9 };
/** The ring's coverage change at (dx, dy) px from a cut's center, age ms after it landed: -KR.A..KR.A. */
export function rippleAt(dx, dy, age) {
  if (!(age > 0) || age >= KR.MS) return 0;
  const r = Math.hypot(dx, dy), front = KR.V * age, half = KR.LAMBDA / 2;
  if (r > front + half) return 0;
  const env = ss(0, KR.ATTACK, age) * Math.exp(-age / KR.TAU) * Math.exp(-r / KR.L) * (1 - ss(0.7 * KR.MS, KR.MS, age));
  return KR.A * env * ss(front + half, front - half, r) * Math.cos(TAU * (r - front) / KR.LAMBDA);
}
/** The hit at the cut itself (dx px from it): full height, a quick attack, a fast decay, a little wider as it fades. 0..KR.HIT */
export function hitAt(dx, age) {
  if (!(age > 0) || age >= KR.MS) return 0;
  return KR.HIT * ss(0, KR.ATTACK, age) * Math.exp(-age / KR.HIT_MS) * Math.exp(-((dx / (KR.SQUASH * (1 + age / 120))) ** 2));
}
/** paw-ysxd (owner: "while the tracker is loading the whole space should be alive"): the idle field, before a job has a place
 *  to show (loading, warming, a stage counting its own share, a stall): low, even, full height, drifting and breathing, one ink,
 *  never rising from the foot like a data column. */
export const KI = { BASE: 0.17, AMP: 0.2, DRIFT_PX: 90, DRIFT_MS: 1800, BREATH_MS: 2600, EDGE: 30 };
const idleAt = (x, y, t) => {
  const b = 0.55 + 0.45 * Math.sin(TAU * t / KI.BREATH_MS);
  return KI.BASE + KI.AMP * b * fbm(x / KI.DRIFT_PX - t / KI.DRIFT_MS, y / 26 + t / (3 * KI.DRIFT_MS));
};

/** At most 25 frames a second: the mockups' rate. */
export const FRAME_MS = 40;

const ease = (u) => u * u * (3 - 2 * u);
const bump = (sd, behind, ahead) => Math.exp(-((sd / (sd < 0 ? behind : ahead)) ** 2));

// ---- the bar's life: the fill eases to the value; reaching 1 pulses once; a drop (the next stage) drains the old fill

export function barLife() { return { p: 0, v: null, at: 0, done: -1, drain: null, set: false }; }
/** A new value (0..1, or null = indeterminate) at time now. */
export function setValue(L, v, now) {
  const ind = v == null || !Number.isFinite(v);
  const nv = ind ? null : cl(v);
  if (!L.set) { L.set = true; L.v = nv; L.p = nv ?? 0; L.at = now; return; }   // mounted at a value: no fill-in, no pulse
  if (nv != null && L.v != null && nv < L.v - 0.02 && L.p > 0.02) { L.drain = { at: now, p: L.p }; L.p = nv; }
  if (nv != null && nv >= 1 && !(L.v >= 1)) L.done = now;
  if (nv == null || nv < 1) L.done = -1;
  L.v = nv;
}
/** Move the fill toward the value. still: reduced motion (no easing, no pulse, no drain). */
export function advance(L, now, still = false) {
  const dt = Math.max(0, now - L.at);
  L.at = now;
  if (still) { L.p = L.v ?? 0; L.drain = null; L.done = -1; return; }
  if (L.v != null) { L.p += (L.v - L.p) * (1 - Math.exp(-dt / K.EASE_MS)); if (Math.abs(L.v - L.p) < 1e-3) L.p = L.v; }
  if (L.drain && now - L.drain.at >= K.PULSE_MS + K.DRAIN_MS) L.drain = null;
}
/** What the bar shows at now: {ind, p, fade (front strength), pu (pulse 0..1..0), drain: {p, pu, q (sweep 0..1, -1 while it pulses)} | null}. */
export function barPhase(L, now) {
  if (L.v == null) return { ind: true, p: 0, fade: 0, pu: 0, drain: null };
  const e = L.done >= 0 ? now - L.done : Infinity, pu = e < K.PULSE_MS ? Math.sin(Math.PI * e / K.PULSE_MS) : 0;
  const fade = L.v >= 1 ? (e < K.PULSE_MS ? 1 - e / K.PULSE_MS : 0) : ss(0, 0.04, L.p);
  let drain = null;
  if (L.drain) { const d = now - L.drain.at; drain = { p: L.drain.p, pu: d < K.PULSE_MS ? Math.sin(Math.PI * d / K.PULSE_MS) : 0, q: d < K.PULSE_MS ? -1 : ease(cl((d - K.PULSE_MS) / K.DRAIN_MS)) }; }
  return { ind: false, p: L.p, fade, pu, drain };
}
/** Something is in progress, so the wave runs: indeterminate, a fill under way or easing, a pulse or a drain playing.
 *  0 (queued) and a finished 1 are still. */
export function barActive(L, now) {
  if (L.v == null) return true;
  if (L.v > 0 && L.v < 1) return true;
  if (Math.abs(L.v - L.p) >= 1e-3 || L.drain) return true;
  return L.done >= 0 && now - L.done < K.PULSE_MS;
}

/** The bar's cells for a W x H css px canvas at time t (still: pass a fixed t). -> {nx, ny, cd, cells: 0 off, 1 gray, 2 stage ink, 3 hot ink} */
export function barCells(W, H, dpr, t, ph, prev = null) {
  const { cd } = ditherGeom(4, 100, dpr), nx = Math.max(1, Math.ceil(W * dpr / cd)), ny = Math.max(1, Math.ceil(H * dpr / cd));
  const cells = prev && prev.nx === nx && prev.ny === ny ? prev.cells : new Uint8Array(nx * ny);
  const X = ph.p * W, dr = ph.drain, Xo = dr ? dr.p * W : 0;
  const D = dr && dr.q >= 0 ? -K.DRAIN_EDGE + dr.q * (W + 2 * K.DRAIN_EDGE) : 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (i * cd + cd / 2) / dpr, y = (j * cd + cd / 2) / dpr, q = (j & 3) * 4 + (i & 3), B = BF[q];
    let part, c = 0, hc = 0;
    if (ph.ind) part = K.IND;
    else {
      c = 1 - ss(X - 24, X + 4, x);
      const hv = ph.fade * bump(x - X, K.SIG_BEHIND, K.SIG_AHEAD);
      hc = Math.min(1, hv);
      part = K.DONE * c + K.HOT * hv + K.PULSE * ph.pu * c;
      if (dr) { const keep = dr.q >= 0 ? ss(D - K.DRAIN_EDGE, D + K.DRAIN_EDGE, x) : 1; part = Math.max(part, keep * (K.DONE + K.PULSE * dr.pu) * (1 - ss(Xo - 24, Xo + 4, x))); }
    }
    const V = K.BASE + part, a = K.A_CALM + (K.A_HOT - K.A_CALM) * hc;
    const slow = 0.5 + 0.5 * Math.cos(TAU * (x / K.WAVE_PX - y / (K.WAVE_PX * 1.6) - t / K.WAVE_MS));
    const boil = hc > 0.01 ? 0.5 + 0.5 * Math.sin(TAU * (3 * vnoise(x / K.BOIL_PX, y / K.BOIL_PX) + t / K.BOIL_MS)) : slow;
    cells[j * nx + i] = !(V > a * (slow + (boil - slow) * hc) + (1 - a) * B) ? 0 : part < 0.06 ? 1 : 1.3 * hc + 0.45 * ph.pu * c > B2F[q] ? 3 : 2;
  }
  return { nx, ny, cd, cells };
}

// ---- the timeline field (v9c): the running job's done region and fronts at their real times, the pulse and the drain when it
// ends, and the tracker's confidence inside tracked shots (still). No field where there is no data.

/** A front edge that bulges and lags along the band's height; tt frozen at 0 under reduced motion. */
const edgeAt = (tt) => {
  const a = TAU * tt / KT.EDGE_MS, ex = KT.EDGE_R * Math.cos(a), ey = KT.EDGE_R * Math.sin(a);
  return (x, y) => (fbm(y / KT.EDGE_PY + ex, x / KT.EDGE_PX + ey) - 0.5) * 2.5 * KT.EDGE_AMP;
};
const ragAt = (yc) => (x, y) => KT.DIAG * (y - yc) + (fbm(y / 40 + 7, x / 180 + 3) - 0.5) * 2.5 * KT.RAG;
const span = (x, lo, hi) => ss(lo - 4, lo + 24, x) * (1 - ss(hi - 24, hi + 4, x));

/** The confidence mass at (x, y): rising from the band's foot, tall and calm where sure, low and torn into holes where not. s: band / KT.BAND. */
function confCov(x, y, v, foot, s) {
  const h = (KT.HMIN + KT.HMAX_C * v) * s, rough = (KT.CONF_ROUGH + KT.SHAKY_ROUGH * (1 - v) ** 2) * s;
  const top = foot - h + rough * (fbm(x / 46 + 5, y / 32 + 2) - 0.5) * 2.4, soft = Math.max(2, KT.SOFT * s), inside = ss(top - soft, top + soft, y);
  if (inside <= 0) return 0;
  return inside * (KT.DMIN + (1 - KT.DMIN) * v) * (0.7 + 0.3 * cl((y - top) / Math.max(24 * s, h))) * ss(0.83 - v, 1.07 - v, fbm(x / 12 + 9, y / 12 + 4));
}

/** The timeline field's cells over a W x H css px lane. f: {y0, y1 (the band), job: null | {lo, hi (the done span, px), fronts:
 *  [[x, dir]] (dir 1 = moving right), fade, pu, P (the pulse crest's x), q (drain sweep 0..1, -1 = none), x0, x1 (the job's
 *  extent)}, conf: [{x0, x1, at(x) -> 0..1}], holes: [[x0, y0, x1, y1]] (text: never dithered under), col: (x0, x1) -> the
 *  column's live height 0..1 | NaN (none: the plain field) | -1 (empty) | -2 (not yet: the front's heat only) (paw-svg5), cuts: [x] (full-height lines in the done
 *  span), ripples: [{x, y, age}] (cuts landing: KR), idle: {w 0..1, from (px: it shows right of this)} (loading: KI)}.
 *  t: the clock (fixed when still). -> {nx, ny, cd, cells: 0 off, 1 field, 2 stage ink, 3 hot ink, 4 confidence} */
export function fieldCells(W, H, dpr, t, f, prev = null) {
  const { cd } = ditherGeom(4, 100, dpr), nx = Math.max(1, Math.ceil(W * dpr / cd)), ny = Math.max(1, Math.ceil(H * dpr / cd));
  const cells = prev && prev.nx === nx && prev.ny === ny ? prev.cells : new Uint8Array(nx * ny);
  cells.fill(0);
  const job = f.job, conf = f.conf || [], holes = f.holes || [], y0 = f.y0 ?? 0, y1 = f.y1 ?? H, s = (y1 - y0) / KT.BAND;
  if (!job && !conf.length) return { nx, ny, cd, cells };
  const rips = f.ripples || [], idle = f.idle?.w > 0.01 ? f.idle : null;
  const E = edgeAt(t), rag = ragAt((y0 + y1) / 2);
  let D = 0;
  if (job && job.q >= 0) D = job.x0 - KT.DRAIN_EDGE - KT.DRAIN_MARGIN + job.q * (job.x1 - job.x0 + 2 * KT.DRAIN_EDGE + 2 * KT.DRAIN_MARGIN);
  const jx0 = job ? job.x0 - KT.EDGE_AMP * 2 - 30 : 0, jx1 = job ? job.x1 + KT.EDGE_AMP * 2 + 30 : 0;
  // paw-svg5: each column's live height and cut, once (columns past the done span stay NaN: nothing is known there)
  const cw = cd / dpr, colTop = new Float32Array(nx).fill(NaN), cut = new Uint8Array(nx);
  if (job) for (let i = 0; i < nx; i++) {
    const a = i * cw, b = a + cw;
    if (b < job.lo - 4 || a > job.hi + 4) continue;
    const h = f.col ? f.col(a, b) : NaN;   // -2: data not here yet (no fill, the front's heat full height); -1: empty
    colTop[i] = h === -2 ? -Infinity : h < 0 ? Infinity : Number.isFinite(h) ? y1 - KT.COL_MIN - cl(h) * (y1 - y0 - KT.COL_MIN) : NaN;
    for (const x of f.cuts || []) if (x >= a && x < b && x >= job.lo - 1 && x <= job.hi + 1) cut[i] = 1;
  }
  for (let j = 0; j < ny; j++) {
    const y = (j * cd + cd / 2) / dpr;
    if (y < y0 || y > y1) continue;
    for (let i = 0; i < nx; i++) {
      const x = (i * cd + cd / 2) / dpr;
      let hole = false;
      for (const h of holes) if (x > h[0] && x < h[2] && y > h[1] && y < h[3]) { hole = true; break; }
      if (hole) continue;
      let dc = 0;
      for (const g of conf) if (x >= g.x0 && x < g.x1) { dc = confCov(x, y, cl(g.at(x)), y1, s); break; }
      let c = 0, hv = 0, k = 1, pu = 0, fill = KT.DONE, rim = 0, cu = 0, rm = 0;
      if (job && x > jx0 && x < jx1) {
        const e = E(x, y), xe = x + e, top = colTop[i];
        c = span(xe, job.lo, job.hi);
        rm = ss(job.lo - KT.SIG_AHEAD, job.lo, xe) * (1 - ss(job.hi, job.hi + KT.SIG_AHEAD, xe));   // the done span, up to the front's own lead edge
        let lead = 0;   // the front itself and its lead edge: full height over any column, so the front never drops out
        for (const [X, dir] of job.fronts) { const sd = (xe - X) * dir, b = bump(sd, dir > 0 ? KT.SIG_BEHIND : KT.TRACK_BEHIND, KT.SIG_AHEAD); if (sd >= 0) lead += b; else hv += b; }
        if (top === -Infinity) fill = 0;   // its data is on the way: only the front
        else if (!Number.isNaN(top)) {   // a live column: filled from the foot to its height, nothing above (the front's tail too)
          const inside = top === Infinity ? 0 : ss(top - 1.5, top + 1.5, y);
          fill = KT.COL * inside; hv *= inside; rim = inside * (y < top + KT.COL_RIM ? 1 : 0);
        }
        hv = (hv + lead) * job.fade;
        if (cut[i]) { cu = KT.CUT * c; c = Math.max(c, cu); }
        if (job.q >= 0) k = ss(D - KT.DRAIN_EDGE, D + KT.DRAIN_EDGE, x + rag(x, y));
        if (job.pu > 0) pu = job.pu * Math.exp(-(((x + rag(x, y) - job.P) / KT.PULSE_W) ** 2));
      }
      let rp = 0, iv = 0;
      for (const r of rips) rp += rippleAt(x - r.x, y - r.y, r.age) + hitAt(x - r.x, r.age);   // a cut landing
      // sent back over the done span only: ahead of the front a crest would read as the front jumping on and back. Up to the front
      // itself, not the fill's soft shoulder (c: ~0 for 24 px behind the front), or the hit at a cut landing there is lost
      rp *= rm;
      if (idle) iv = idle.w * (idle.from > -1e9 ? ss(idle.from, idle.from + KI.EDGE, x) : 1) * idleAt(x, y, t);   // loading: ahead of any front
      const V = KT.DATA * dc + k * (fill * c + K.HOT * hv + K.PULSE * pu * c + cu) + rp + iv;
      if (V <= 0.02) continue;
      const hc = Math.min(1, hv), a = K.A_CALM + (K.A_HOT - K.A_CALM) * hc, calm = fbm(x / 70 + 21, y / 50 + 4);   // a static threshold: nothing flips unless V changes or a front boils
      const boil = hc > 0.01 ? 0.5 + 0.5 * Math.sin(TAU * (3 * vnoise(x / K.BOIL_PX, y / K.BOIL_PX) + t / K.BOIL_MS)) : calm;
      const q = (j & 3) * 4 + (i & 3), B = BF[q];
      if (!(V > a * (calm + (boil - calm) * hc) + (1 - a) * B)) continue;
      const r1 = B2F[q], r2 = (B * 13) % 1;
      cells[j * nx + i] = k * 1.3 * hc > r1 ? (k * hc > 0.55 + 0.45 * r2 ? 3 : 2)   // full-strength cells only at the working fronts
        : k * cu > 0.5 || rp > 0.5 ? 3   // a cut found; the hit and the ripple's strong crests
        : rp > 0.2 ? 2
        // a live column's top in the stage ink; above a live column (no fill) the confidence mass of the run there keeps its own
        // ink: in the field's it would read as the column, a re-tracked shot's columns a full-height block
        : k * c > 0.5 && (fill > 0 || !(dc > 0)) ? (k * KT.PULSE_INK * pu * c > r1 || rim * c > 0.5 ? 2 : 1)
        : dc > 0 ? 4 : 1;
    }
  }
  return { nx, ny, cd, cells };
}

/** The job's field geometry in px for fieldCells, from its times: run {t0, t1, lo, hi (done span ms), fronts: [[ms, dir]]},
 *  the end state {pu, q, P (0..1 of the pulse's travel)} or null, the strength of the fronts and X (ms -> px). */
export function jobGeom(run, end, fade, X) {
  const x0 = X(run.t0), x1 = X(run.t1);
  return { x0, x1, lo: X(run.lo), hi: X(run.hi), fronts: run.fronts.map(([t, d]) => [X(t), d]), fade, pu: end?.pu || 0,
    P: x0 - 300 + (end?.P || 0) * (x1 - x0 + 600), q: end ? end.q : -1 };
}
/** The pulse and drain after a job ended at `at`: {pu, q, P, fade} at now, or null once drained. still: none at all. */
export function endPhase(at, now, still = false) {
  const e = now - at;
  if (still || e >= K.PULSE_MS + KT.DRAIN_MS) return null;
  return { pu: e < K.PULSE_MS ? Math.sin(Math.PI * e / K.PULSE_MS) : 0, P: cl(e / K.PULSE_MS), q: e < K.PULSE_MS ? -1 : ease(cl((e - K.PULSE_MS) / KT.DRAIN_MS)), fade: 1 - cl(e / K.PULSE_MS) };
}

// ---- drawing and the clock

/** Two colors ('rgb(r, g, b)' or '#rrggbb' / '#rgb') mixed: f = 0 is a, 1 is b. -> 'rgb(r, g, b)' */
export function mixRgb(a, b, f) {
  const p = (c) => {
    const s = String(c).trim();
    if (s[0] === '#') { const h = s.length < 7 ? s.slice(1, 4).replace(/./g, '$&$&') : s.slice(1, 7); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) || 0); }
    return (s.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  }, A = p(a), Bc = p(b);
  return `rgb(${A.map((v, k) => Math.round(v + (Bc[k] - v) * f)).join(', ')})`;
}
/** Fill a cell grid on a canvas in device px; inks[k - 1] for cell value k. */
export function paintCells(g, { nx, ny, cd, cells }, inks) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  for (let k = 1; k <= inks.length; k++) {
    let any = false;
    g.beginPath();
    for (let q = 0; q < cells.length; q++) if (cells[q] === k) { g.rect((q % nx) * cd, ((q / nx) | 0) * cd, cd, cd); any = true; }
    if (any) { g.fillStyle = inks[k - 1]; g.fill(); }
  }
  g.restore();
  return ny;
}
/** Run step(now) on the shared frame clock at most every FRAME_MS while it returns true. -> {kick(), stop(), running} */
export function frameLoop(step, on = onFrame, now = () => performance.now()) {
  let off = null, last = -1e9;
  const stop = () => { off?.(); off = null; };
  const tick = () => { const t = now(); if (t - last < FRAME_MS) return; last = t; if (!step(t)) stop(); };
  return { kick() { if (!off) { last = -1e9; off = on(tick); } }, stop, get running() { return !!off; } };
}
