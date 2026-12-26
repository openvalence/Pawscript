// activity.js -- tracking activity on the video (setting tracking.activity, View menu; ActivityOverlay.svelte, paw-pktnm). While a
// Track or the group re-find before it runs on this video (a job with a status-bar task: T, Ctrl+T, Track all), what the
// tracker sees is dithered over the picture in the kit's dither identity (ui/kit/dither-fx.js: a cell is lit when its coverage
// V > T, T = Bayer 4 x 4). Owner 2026-12-19 (show what the tracker sees, "all fx need to be driven by data", paw-fhxci):
// nothing moves on its own; every density, size and color comes from the data:
//  - before any frame lands (model loading, levels, the re-find): the seed groups it was sent, in their part colors, over
//    their own seed frame (runTrack parks the picture there; a click-seeded box: its box); nothing given: only the progress fill;
//  - the frame on show, per tracker (while a pass works whose rows go out at its end: the frames its progress events show,
//    live.seen), and never over another frame than its own:
//    points (TAPNext / CoTracker, overlay pts): a dot per point, solid where the model sees it, a sparse ring where it places
//      it occluded; its size from its speed; its color its pinned group's, else its motion group's; a trail of the frames
//      before (the motion it measured);
//    SAM 2 masks (overlay masks / mask_of / conf): filled as dense as SAM's object score, a solid rim;
//    the flow field (overlay field, sidecar vNEXT paw-fhxci): the camera-free motion per cell, dense as it is fast, colored
//      by its direction along the stroke axis (toward in / out; no axis: down / up);
//    the shaft pass (its progress events' outline): its outline;
//  - the job's progress (done / total) as a fill along the picture's bottom edge;
//  - a fade in / out at the job's own start / end.
// Coverage is painted at 1/4 of the stage's resolution (4 css px cells), thresholded here, drawn back unsmoothed, and only
// again when its data, the frame on show, the view or the fade changes. Reduced motion: no fades, no trails. Pure except
// drawActivity (a canvas); test/tracking-activity.test.mjs.
import { BF, cl, level, ditherGeom } from '../../ui/kit/dither-fx.js';
import { overlayIndex, overlayAt } from '../../lib/runs.js';
import { pathRect, pathPoly } from '../video/overlays.svelte.js';
import { GROUP_COLORS, STATIC_COLOR, LIVE_COLOR, AXIS_COLOR, SEM_NAMES, semPaint, groupPaint, paint } from './colors.js';

/** The jobs that light it up: a Track, and the group re-find T runs before one. */
export const JOBS = ['track', 'groups'];
export const A = {
  CELL: 4,                     // css px per dither cell
  FADE_IN: 200, FADE_OUT: 300, // ms
  DIM: 0.14, LIT: 235, DIM_A: 70,   // the dim band under T; a lit / dim cell's alpha (0..255)
  FLOOR: 0.05,                 // coverage under this is off: its color is lost to 8-bit premultiplied alpha (stray hues)
  FAST: 0.4,                   // frame heights per second that count as full speed (a point's, a flow cell's; as video/roi.js trails)
  JUMP: 0.1,                   // a point moving more than this per frame is a re-seed, not motion
  DOT: 1, DOT_FAST: 3,         // a point's radius in cells: still, at FAST
  SEEN: 0.95, HIDDEN: 0.45,    // a point's density where the model sees it (a dot) / places it occluded (a ring)
  TRAIL: 4,                    // frames back a point's trail reaches
  MASK: 0.6,                   // a mask's fill density at SAM's full confidence
  SEED: 0.3,                   // a seed group's fill density before frames land
  FLOW_MIN: 0.08,              // a flow cell slower than this (frame heights / s) is off: Farneback's noise on a still picture
  FIELD_BACK: 3,               // frames back the frame on show may take its flow field from (the sidecar sends every 3rd)
  FIELD_KEEP: 64,              // the newest frames that keep their flow field in memory (keepFields)
  BAR: 8,                      // the progress fill's height, css px
};

/** Whether the layer draws: the setting on, a tracker job with a status-bar task running on the video on show. */
// busy is read first: it is the $state that flips (taskJob and path are plain fields set with it), so a derived over this
// always depends on it
export const activeJob = (on, tr, path) => !!on && JOBS.includes(tr?.busy) && !!tr.taskJob && !!path && tr.path === path;

/** 0..1 strength at now: start / end = when the job began / ended (performance.now(), end null while it runs). Never
 *  started: 0. still (reduced motion): 1 while running, 0 after, no fades. */
export function strength(now, running, start, end, still = false) {
  if (!start) return 0;
  if (still) return running ? 1 : 0;
  if (running) return cl((now - start) / A.FADE_IN);
  if (end == null) return 0;
  return cl((end - start) / A.FADE_IN) * (1 - cl((now - end) / A.FADE_OUT));
}
/** Whether strength is still changing at now (the frame clock runs only then; the data repaints by itself). */
export const fading = (now, running, start, end, still = false) => !still && !!start && (running ? now - start < A.FADE_IN : end != null && now - end < A.FADE_OUT);

/** A point's look from its speed (frame heights / s) and visibility: {r: radius in cells, a: coverage 0..1, hollow}. */
export function dot(speed, visible = true) {
  return { r: A.DOT + (A.DOT_FAST - A.DOT) * cl(speed / A.FAST), a: visible ? A.SEEN : A.HIDDEN, hollow: !visible };
}
/** A mask's fill density from SAM's object score (0..1; unknown: none, the rim only). */
export const maskFill = (conf) => (Number.isFinite(conf) ? A.MASK * cl(conf) : 0);

const groupInk = (g) => (g >= 1 && g <= 4 ? GROUP_COLORS[g - 1] : g === 0 ? STATIC_COLOR : LIVE_COLOR);
const NAME = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** The pinned group names by pts id - 1 of the groups a points Track was sent (sidecar cli.parse_groups: penis / balls / hips
 *  1..3, every other pinned group 4, 5 ... in request order). */
export function pinNames(groups = []) {
  const n = [...SEM_NAMES];
  let next = 4;
  for (const g of groups) if (g?.pinned !== false) { const k = SEM_NAMES.indexOf(NAME(g.name)); if (k < 0) n[(next++) - 1] = g.name; }
  return n;
}
/** The SAM objects' names by mask_of index (sidecar sam2_mask.painted: the pinned groups with an outline, in request order). */
export const samNames = (groups = []) => groups.filter((g) => g?.pinned !== false && g.poly?.length >= 3).map((g) => g.name);

/** The flow field of frame i (overlay field {w, h, v: dx, dy per cell in thousandths of the frame height per frame}) as cells:
 *  {w, h, V: coverage per cell (its speed from FLOW_MIN to FAST), dir: +1 toward in (axis {x0, y0, x1, y1}: out -> in) | down, -1 out | up}. */
export function fieldCells(f, fm, axis = null, aspect = 16 / 9) {
  if (!(f?.w > 0 && f?.h > 0) || f.v?.length !== 2 * f.w * f.h) return null;
  let ux = 0, uy = 1;
  if (axis) {
    const dx = (axis.x1 - axis.x0) * aspect, dy = axis.y1 - axis.y0, d = Math.hypot(dx, dy);
    if (d > 1e-6) { ux = dx / d; uy = dy / d; }
  }
  const n = f.w * f.h, V = new Float32Array(n), dir = new Int8Array(n);
  for (let c = 0; c < n; c++) {
    const x = f.v[2 * c], y = f.v[2 * c + 1];
    V[c] = cl((Math.hypot(x, y) / fm - A.FLOW_MIN) / (A.FAST - A.FLOW_MIN));   // thousandths of a frame height per frame = frame heights per second x fm
    dir[c] = x * ux + y * uy >= 0 ? 1 : -1;
  }
  return { w: f.w, h: f.h, V, dir };
}

/** A running Track's data is drawn only over the frame it was made on (or the one after it: a held frame, a rounded time). */
export const onFrame = (at, t, fm = 1000 / 30) => at == null || Math.abs(t - at) <= 1.5 * fm;
/** What a running Track says of the frame at t: {fr, i} in its frames, else in what it showed while working (live.seen: the
 *  progress events' frames, a few a second); i -1 = nothing of this frame. */
export function liveAt(live, t, fm = 1000 / 30) {
  const i = overlayIndex(live?.frames, t, 1.5 * fm);
  return i >= 0 ? { fr: live.frames, i } : { fr: live?.seen, i: overlayIndex(live?.seen, t, 1.5 * fm) };
}
/** The shaft pass's outline of the frame at t, else null. */
export const outlineAt = (live, t, fm = 1000 / 30) => overlayAt(live?.seen, t, 1.5 * fm)?.outline ?? null;
/** The painted groups a Track was sent on the seed frame nearest t: {at, gs} | null. */
export function seedsNear(live, t) {
  const gs = (live?.groups || []).filter((g) => g?.poly?.length >= 3 && Number.isFinite(g.t_ms));
  if (!gs.length) return null;
  const at = gs.reduce((b, g) => (Math.abs(g.t_ms - t) < Math.abs(b - t) ? g.t_ms : b), gs[0].t_ms);
  return { at, gs: gs.filter((g) => g.t_ms === at) };
}

/**
 * What gets drawn at t (ms): live = tr.live ({frames {t, ov}, seen (the same, liveAt), roi, groups (what the job was sent)}) |
 * null, fm = the frame length, o = {axis (tr.axis), aspect, still}. -> {points: [{x, y, ink, r, a, hollow, trail}],
 * masks: [{poly, ink, a}], field: fieldCells | null, outline: poly | null, seeds: [{poly, ink}], box: roi box | null}.
 * Everything belongs to the frame at t (the picture's); a point's speed from the frame two back; a point that jumped (a
 * re-seed) draws no motion. The seeds until the tracker has said something of their frame.
 */
export function liveData(live, t, fm = 1000 / 30, { axis = null, aspect = 16 / 9, still = false } = {}) {
  const { fr, i } = liveAt(live, t, fm), out = { points: [], masks: [], field: null, outline: outlineAt(live, t, fm), seeds: [], box: null };
  if (i >= 0) {
    const ov = fr.ov[i] || {}, k = i >= 2 ? i - 2 : i - 1, prev = k >= 0 ? fr.ov[k]?.pts : null, dt = k >= 0 ? (fr.t[i] - fr.t[k]) / 1000 : 0;
    const pins = ov.pts?.some((p) => p?.[5] >= 1) ? pinNames(live.groups) : null;
    const dist = (p, q) => Math.hypot((p[0] - q[0]) * aspect, p[1] - q[1]);
    for (let j = 0; j < (ov.pts?.length || 0); j++) {
      const p = ov.pts[j];
      if (!p || !Number.isFinite(p[0])) continue;
      const q = prev?.[j], d = q ? dist(p, q) : 0, sp = dt > 0 && d < A.JUMP * (i - k) ? d / dt : 0;
      const pin = p[5] >= 1 ? pins[p[5] - 1] : null, ink = pin ? (live.groups?.length ? groupPaint(pin) : semPaint(pin)) : groupInk(p.length > 3 ? p[3] : null);
      const trail = [];
      for (let m = 1, last = p; !still && m <= A.TRAIL && i - m >= 0; m++) {
        const r = fr.ov[i - m]?.pts?.[j];
        if (!r || dist(r, last) >= A.JUMP) break;
        trail.push([r[0], r[1]]); last = r;
      }
      out.points.push({ x: p[0], y: p[1], ink, ...dot(sp, !!p[2]), trail });
    }
    if (ov.masks?.length) {
      const names = samNames(live.groups);
      ov.masks.forEach((poly, q) => {
        if (!(poly?.length >= 3)) return;
        const o = ov.mask_of?.[q] ?? 0;
        out.masks.push({ poly, ink: names[o] ? groupPaint(names[o]) : LIVE_COLOR, a: maskFill(ov.conf?.[o]) });
      });
    }
    for (let m = 0; m <= A.FIELD_BACK && i - m >= 0 && !out.field; m++) out.field = fieldCells(fr.ov[i - m]?.field, fm, axis, aspect);
  } else if (live) {
    // what it was told to look at, on its own frame: the groups painted there, else a box it was given
    const s = seedsNear(live, t);
    if (s) { if (onFrame(s.at, t, fm)) out.seeds = s.gs.map((g) => ({ poly: g.poly, ink: groupPaint(g.name) })); }
    else if (live.roi?.kind === 'box' && !(live.roi.w >= 0.98 && live.roi.h >= 0.98) && onFrame(live.roi.t_ms, t, fm)) out.box = live.roi;
  }
  return out;
}

/** The threshold in place on RGBA coverage (getImageData of the coverage canvas, nx x ny cells): each cell's alpha x k becomes
 *  lit (A.LIT), dim (A.DIM_A) or off against the Bayer rank of its cell; its color stays. Nothing in it moves with time. */
export function ditherCells(d, nx, ny, k = 1) {
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = 4 * (j * nx + i), V = (d[o + 3] / 255) * k;
    if (!(V > A.FLOOR)) { d[o + 3] = 0; continue; }
    const L = level(V, BF[(j & 3) * 4 + (i & 3)], A.DIM);
    d[o + 3] = L === 2 ? A.LIT : L === 1 ? A.DIM_A : 0;
  }
  return d;
}

/** The newest flow fields kept, the rest dropped (they are for this layer only: ~1 KB a frame): q = the overlays holding one,
 *  oldest first; batch = the sidecar's frame events that just landed; keep 0 drops them all (the job ended). */
export function keepFields(q, batch, keep = A.FIELD_KEEP) {
  for (const e of batch) if (e?.overlay?.field) q.push(e.overlay);
  while (q.length > keep) delete q.shift().field;
}

// ---- the canvas side

function fill(g, css, a) { g.fillStyle = paint(css); g.globalAlpha = a; g.fill(); }
function rim(g, css, w) { g.strokeStyle = paint(css); g.globalAlpha = 1; g.lineWidth = w; g.stroke(); }
const byInk = (xs) => { const m = new Map(); for (const x of xs) { if (!m.has(x.ink)) m.set(x.ink, []); m.get(x.ink).push(x); } return m; };

/**
 * Draws the layer: ctx / E = the overlay's (stage css px, VideoPane's env); S = {live, progress, frac (0..1), tick, axis, fm};
 * o = {k (strength), still, canvas (a scratch canvas), memo ({}: the last coverage's key: reused while nothing it shows changes)}.
 */
export function drawActivity(ctx, E, S, { k, still = false, canvas, memo = {} }) {
  if (!(k > 0) || !canvas) return false;
  const { cd } = ditherGeom(A.CELL, 100, E.dpr), nx = Math.ceil((E.w * E.dpr) / cd), ny = Math.ceil((E.h * E.dpr) / cd);
  if (!nx || !ny) return false;
  const s = E.dpr / cd, cell = cd / E.dpr;   // css px -> cells; one cell in css px
  // everything the coverage shows: the same key, the same cells (nothing in it moves with time)
  const key = [nx, ny, E.dpr, k, still, S.tick, S.live, S.progress, S.frac, S.axis, S.fm, E.timeMs, ...E.map(0, 0), ...E.map(1, 1), ...E.map(1, 0)];
  if (!(memo.key?.length === key.length && memo.key.every((v, q) => v === key[q]))) {
    memo.key = key;
    if (canvas.width !== nx || canvas.height !== ny) { canvas.width = nx; canvas.height = ny; }
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, nx, ny);
    g.setTransform(s, 0, 0, s, 0, 0);
    g.lineJoin = 'round';
    const D = liveData(S.live, E.timeMs, S.fm, { axis: S.axis, aspect: E.vw > 0 && E.vh > 0 ? E.vw / E.vh : 16 / 9, still });

    // before frames: what it was sent (the seed groups, or a box)
    for (const m of D.seeds) { g.beginPath(); pathPoly(g, E, m.poly); fill(g, m.ink, A.SEED); rim(g, m.ink, 1.2 * cell); }
    if (D.box) { g.beginPath(); pathRect(g, E, D.box.x, D.box.y, D.box.w, D.box.h); fill(g, LIVE_COLOR, A.SEED); rim(g, LIVE_COLOR, 1.2 * cell); }
    // the flow field: a cell per field cell, dense as it is fast, colored by its direction
    if (D.field) {
      const { w, h, V, dir } = D.field, ink = { 1: paint(AXIS_COLOR), '-1': paint(GROUP_COLORS[0]) };
      for (let c = 0; c < w * h; c++) {
        if (!(V[c] > A.FLOOR)) continue;
        g.beginPath(); pathRect(g, E, (c % w) / w, Math.floor(c / w) / h, 1 / w, 1 / h);
        g.fillStyle = ink[dir[c]]; g.globalAlpha = V[c]; g.fill();
      }
    }
    // the masks: filled as dense as SAM is sure, a solid rim
    for (const m of D.masks) { g.beginPath(); pathPoly(g, E, m.poly); if (m.a > 0) fill(g, m.ink, m.a); rim(g, m.ink, 1.2 * cell); }
    if (D.outline) { g.beginPath(); pathPoly(g, E, D.outline); rim(g, LIVE_COLOR, 1.5 * cell); }
    // the points, one path per color: trails (1 cell, thinning with age), then dots (solid) and rings (occluded)
    for (const [ink, ps] of byInk(D.points)) {
      g.fillStyle = paint(ink);
      for (let m = 1; m <= A.TRAIL; m++) {
        g.beginPath();
        let any = false;
        for (const p of ps) { const q = p.trail[m - 1]; if (q) { const [X, Y] = E.map(q[0], q[1]); g.rect(X - cell / 2, Y - cell / 2, cell, cell); any = true; } }
        if (any) { g.globalAlpha = A.SEEN * (1 - m / (A.TRAIL + 1)); g.fill(); }
      }
      g.beginPath();
      for (const p of ps) if (!p.hollow) { const [X, Y] = E.map(p.x, p.y); g.moveTo(X + p.r * cell, Y); g.arc(X, Y, p.r * cell, 0, 2 * Math.PI); }
      g.globalAlpha = A.SEEN; g.fill();
      g.beginPath();
      for (const p of ps) if (p.hollow) { const [X, Y] = E.map(p.x, p.y), R = (p.r + 0.5) * cell; g.moveTo(X + R, Y); g.arc(X, Y, R, 0, 2 * Math.PI); }
      g.strokeStyle = paint(ink); g.lineWidth = cell; g.globalAlpha = A.HIDDEN; g.stroke();
    }
    // progress: a faint track along the picture's bottom edge, the done part over it
    const [b0, b1] = [E.map(0, 0), E.map(0, 1)], hN = Math.min(0.05, A.BAR / (Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) || 1)), f = cl(S.frac || 0);
    g.beginPath(); pathRect(g, E, 0, 1 - hN, 1, hN); fill(g, LIVE_COLOR, 0.14);
    if (f > 0) { g.beginPath(); pathRect(g, E, 0, 1 - hN, f, hN); fill(g, GROUP_COLORS[0], 0.75); }

    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const img = g.getImageData(0, 0, nx, ny);
    ditherCells(img.data, nx, ny, k);
    g.putImageData(img, 0, 0);
  }
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
  ctx.drawImage(canvas, 0, 0, nx * cell, ny * cell);
  ctx.restore();
  return true;
}
