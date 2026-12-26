// anchors.js -- the owner's anchors (paw-wg2d): on a tracked shot, a frame marked as the bottom of a stroke (pos 0), its top (pos 100) or
// the middle (pos 50), as many of each as he likes. Pure (test/anchors.test.mjs).
// turn: true (owner, 2026-12-26: "less of 0 100, they just mark the bottom of a stroke, so they don't mess with range"; what the keys set since
// 0.3.1): the frame and which way up, nothing about depth. Without it (every anchor saved before, or "Set the depth too" on) the stroke
// reads fully in / fully out there and the shot's scale and band follow.
// Stored on the shot: app.doc.shots[i].anchors = [{ms, pos, turn?}] (undoable, in the .pawproj, independent of any run: a re-track
// keeps them). Read by
//  - rederive.js runDerives: a run scene's derive carries `anchors`, every anchor inside it (the shots of one tracked scene
//    share them, as they share its settings)
//  - fusion.js fuseScene: anchors are LOCAL evidence (anchorLocal below; paw-ze8n, the owner's "a signal to fusion that it
//    needs to look elsewhere for the motion"). Each section of the shot is solved on its own: where fusion's automatic mix
//    already puts the anchored extremes on the anchored frames nothing changes; where it does not, the section takes the
//    rows that do (any sign: polarity, time shift and level are per section), and only as far as the anchors' evidence
//    reaches: a section with no anchors is the automatic result exactly
//  - fusion.js fusedChannel (marksTeach below, paw-8i5g): the anchors (and the shaft's hilted / fully out marks, withShaftMarks) are
//    samples of true depth: they set the whole scene's scale and direction; the readings still teach where they are live
//  - autorange.js rangePlan: an anchor at 0 / 100 is a known depth for the whole shot (the band reaches 0 / 100 at that end)
//  - anchorsOf(T): the datapoints, for scripts that score fusion defaults against them
import { signalTurns, savgol, STROKES } from './strokes.js';

export const ANCHOR_POS = [0, 50, 100];
export const ANCHOR_WORD = { 0: 'fully in', 50: 'middle', 100: 'fully out' };
const TURN_WORD = { 0: 'bottom', 100: 'top' };
/** An anchor in a word: what it marks. */
export const anchorWord = (a) => (a.turn && TURN_WORD[a.pos]) || ANCHOR_WORD[a.pos];
/** The local solve's knobs (anchorLocal):
 *  SEARCH  frames around an in / out anchor its turn may sit (the section's shift takes the rest up)
 *  SNAP    frames a turn is still moved locally after the section's shift
 *  STILL   a shift or snap of this many frames or less is no change (an anchor that agrees changes nothing)
 *  OK      a candidate meets an anchor at this fit (0..1: an extreme of the right kind on the frame)
 *  TIE     the automatic mix stays when it is this close to the best candidate
 *  NEAR    candidates this close to the best share the section's motion
 *  ELSE    weight of agreeing with the automatic mix away from the anchors (look elsewhere, keep what works elsewhere)
 *  TIMING  price per frame of a candidate's turns wandering around the anchors (beyond one steady lag)
 *  Q       a row's data-only quality -> its standing (a noisy row never wins on luck)
 *  SPLIT   the automatic mix's weights from one window to the next sharing less than this = a section edge
 *  AGREE   windowed correlation with the automatic mix: below [0] = disagrees, above [1] = agrees (the reach) */
export const ANCHOR_FIT = { SEARCH: 4, SNAP: 3, STILL: 2, OK: 0.7, TIE: 0.05, NEAR: 0.08, ELSE: 0.15, TIMING: 0.1, Q: [0.05, 0.4], SPLIT: 0.5, AGREE: [0.4, 0.6] };

const fin = Number.isFinite;
/** Shot s's anchors, clean: {ms (int), pos 0 | 50 | 100, cut?} inside the shot, one per ms, sorted. cut [t0 | null, t1 | null]: put on this
 *  half of a split run (its doc.runCuts entry then), so the other half never reads it (rederive.js anchorsOfHalf). */
export function shotAnchors(s) {
  if (!Array.isArray(s?.anchors)) return [];
  const by = new Map();
  for (const a of s.anchors) {
    const ms = Math.round(+a?.ms), pos = +a?.pos;
    if (fin(ms) && ANCHOR_POS.includes(pos) && ms >= s.start_ms && ms < s.end_ms) by.set(ms, { ms, pos, ...(a.turn === true && pos !== 50 ? { turn: true } : {}), ...(Array.isArray(a.cut) ? { cut: a.cut } : {}) });
  }
  return [...by.values()].sort((x, y) => x.ms - y.ms);
}
/** Every anchor of the timeline (T, or the Doc: its shots): [{shot (its index), ms, pos}], by time. The datapoints. */
export const anchorsOf = (T) => (T?.shots || []).flatMap((s, i) => shotAnchors(s).map((a) => ({ shot: i, ...a })));
/** The anchors of the shots inside [t0, t1): [{ms, pos}]. */
export const anchorsIn = (shots, t0, t1) => (shots || []).flatMap(shotAnchors).filter((a) => a.ms >= t0 && a.ms < t1);

const shotAt = (shots, ms) => shots.findIndex((s) => s.start_ms <= ms && s.end_ms > ms);
const withList = (shots, i, list) => shots.map((s, k) => { if (k !== i) return s; const { anchors: _, ...rest } = s; return list.length ? { ...rest, anchors: list } : rest; });   // eslint-disable-line no-unused-vars
/** An anchor of pos at ms (a frame start): the same kind on that frame (within tol) = removed (the key again takes it off),
 *  another kind on that frame = replaced, any other frame = one more (any number of each kind). A new bottom or top marks its turn alone
 *  (turn); depth: it says fully in / fully out as well. cut: shotAnchors'.
 *  -> {list, did: 'add' | 'replace' | 'remove', shot} | null (no shot at ms). */
export function putAnchor(shots, ms, pos, tol = 1, cut = null, depth = false) {
  const i = shotAt(shots, ms);
  if (i < 0 || !ANCHOR_POS.includes(pos)) return null;
  const own = shotAnchors(shots[i]), here = own.find((a) => Math.abs(a.ms - ms) <= tol), rest = own.filter((a) => a !== here);
  const turn = !depth && pos !== 50, did = here ? (here.pos === pos && !!here.turn === turn ? 'remove' : 'replace') : 'add';
  const list = did === 'remove' ? rest : [...rest, { ms: Math.round(ms), pos, ...(turn ? { turn } : {}), ...(cut ? { cut } : {}) }].sort((a, b) => a.ms - b.ms);
  return { list: withList(shots, i, list), did, shot: i };
}
/** Anchor a ({ms, pos}) moved to toMs (kept inside its shot; an anchor already there is replaced), or removed (toMs null).
 *  -> the new shot list (the same array when a is not there). */
export function moveAnchor(shots, a, toMs) {
  const i = shotAt(shots, a.ms), own = i >= 0 ? shotAnchors(shots[i]) : [], k = own.findIndex((x) => x.ms === a.ms);
  if (k < 0) return shots;
  const s = shots[i], rest = own.filter((_, j) => j !== k);
  if (toMs == null) return withList(shots, i, rest);
  const ms = Math.round(Math.min(s.end_ms - 1, Math.max(s.start_ms, toMs)));
  return withList(shots, i, [...rest.filter((x) => x.ms !== ms), { ...own[k], ms }].sort((x, y) => x.ms - y.ms));
}

/** Anchor a's depth on (the stroke reads 0 / 100 there, the shot's scale follows) or off (its turn alone). -> the new shot list. */
export function anchorDepth(shots, a, on) {
  const i = shotAt(shots, a.ms);
  return i < 0 ? shots : withList(shots, i, shotAnchors(shots[i]).map((x) => { if (x.ms !== a.ms) return x; const { turn: _, ...rest } = x; return on ? rest : { ...rest, turn: true }; }));   // eslint-disable-line no-unused-vars
}

// ---- the local solve ----
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ramp = (x, [a, b]) => sstep((x - a) / (b - a));
const pctl = (v, p, a = 0, b = v.length) => { const s = []; for (let q = a; q < b; q++) if (fin(v[q])) s.push(v[q]); s.sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : NaN; };
/** Pearson r of x and y over samples [a, b) where both are finite (NaN: under 8 such samples or no spread). */
function corr(x, y, a = 0, b = x.length) {
  let n = 0, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
  for (let q = Math.max(0, a); q < Math.min(b, x.length); q++) { const u = x[q], v = y[q]; if (!fin(u) || !fin(v)) continue; n++; sx += u; sy += v; sxy += u * v; sxx += u * u; syy += v * v; }
  if (n < 8) return NaN;
  const vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n;
  return vx > 1e-12 && vy > 1e-12 ? (sxy - (sx * sy) / n) / Math.sqrt(vx * vy) : NaN;
}
/** v resampled at fractional sample positions s(q) (linear, clamped at the ends). */
const warp = (v, s) => Float64Array.from(s, (x) => { const n = v.length, a = Math.max(0, Math.min(n - 1, Math.floor(x))), b = Math.min(n - 1, a + 1), f = Math.max(0, Math.min(1, x - a)); return f ? v[a] * (1 - f) + v[b] * f : v[a]; });
/** The turn of kind k (+1 top, -1 bottom of v) nearest sample q within r samples -> its offset (samples) | null. */
const turnNear = (turns, q, k, r) => { let best = null; for (const [i, kk] of turns) if (kk === k && Math.abs(i - q) <= r && (best == null || Math.abs(i - q) < Math.abs(best))) best = i - q; return best; };
const median = (a) => { const s = a.filter(fin).sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
/** How well x has an extreme of kind k (+1 top / -1 bottom / 0 middle level) on sample q: 0..1, against x's own range over +-H
 *  samples; a top / bottom may sit within S samples of q (its timing is the section's shift's business). */
function fitAt(x, q, k, H, S) {
  const a = Math.max(0, q - H), b = Math.min(x.length, q + H + 1);
  let lo = Infinity, hi = -Infinity;
  for (let i = a; i < b; i++) if (fin(x[i])) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
  if (!(hi - lo > 1e-9)) return 0;
  if (!k) return fin(x[q]) ? 1 - 2 * Math.abs((x[q] - lo) / (hi - lo) - 0.5) : 0;
  let z = k > 0 ? -Infinity : Infinity;
  for (let i = Math.max(0, q - S); i <= Math.min(x.length - 1, q + S); i++) if (fin(x[i])) z = k > 0 ? Math.max(z, x[i]) : Math.min(z, x[i]);
  return fin(z) ? (k > 0 ? (z - lo) / (hi - lo) : (hi - z) / (hi - lo)) : 0;
}
/** Savitzky-Golay over each gap-free stretch (fusion's own smoothing of the mix, half-width h samples). */
function smoothed(x, h) {
  const out = Float64Array.from(x);
  if (h < 2) return out;
  for (let i = 0; i < x.length;) { if (!fin(x[i])) { i++; continue; } let j = i; while (j < x.length && fin(x[j])) j++; if (j - i > 2 * h + 2) out.set(savgol(x.subarray ? x.subarray(i, j) : Float64Array.from(x.slice(i, j)), h), i); i = j; }
  return out;
}
/** The automatic mix's own sections: [[a, b)] sample ranges, cut where its window weights (fusion's per-window row shares,
 *  info.windows) drift so far from where the section started that they share less than SPLIT (the dominant rows changed), or
 *  where a window has no weight at all (its confidence collapsed). */
function forwardSections(t, windows, split, on = {}) {
  const m = t.length, idx = (ms) => { let lo = 0, hi = m - 1; while (lo < hi) { const c = (lo + hi) >> 1; if (t[c] < ms) lo = c + 1; else hi = c; } return lo; };
  const share = (a, b) => { let s = 0; for (const k in a) if (k in b) s += Math.min(a[k], b[k]); return s; };
  const top = (w) => Object.entries(w || {}).sort((x, y) => y[1] - x[1])[0]?.[0];
  const cuts = [];
  let ref = null;
  (windows || []).forEach((w, k) => {
    const empty = !Object.keys(w.w || {}).length;
    if (k && (empty || !ref || share(ref, w.w) < split)) {
      const p = windows[k - 1], c = idx(((p.t + p.t1) / 2 + (w.t + w.t1) / 2) / 2), r = idx(w.t1) - idx(w.t);
      // the windows place a change within a window's length: the cut goes to where the leading rows really come or go (their
      // presence), the nearest such frame within a window of it
      const d0 = on[top(ref)], d1 = on[top(w.w)];
      let best = c, bd = Infinity;
      for (let q = Math.max(1, c - r); q < Math.min(m, c + r); q++) if ((d1 && d1[q] && !d1[q - 1]) || (d0 && !d0[q] && d0[q - 1])) { if (Math.abs(q - c) < bd) { bd = Math.abs(q - c); best = q; } }
      cuts.push(best); ref = empty ? null : w.w;
    } else if (!ref) ref = empty ? null : w.w;
  });
  const b = [0, ...[...new Set(cuts)].filter((c) => c > 0 && c < m).sort((x, y) => x - y), m];
  return b.slice(1).map((e, i) => [b[i], e]).filter(([a, e]) => e > a);
}

/**
 * The fused signal of one run scene with the owner's anchors as LOCAL evidence. s = {t (ms), v (the automatic fused signal),
 * raw, tim, conf, rows: [{id, label, f (the row as fusion mixes it), q (its data-only quality)}], windows (info.windows),
 * periodMs}; anchors [{ms, y (the value it should read, 0..1, larger = the signal's top), sign?, pos?}].
 * 1. the automatic mix's sections (forwardSections); each section's anchors in groups that one candidate can meet together
 *    (a run of anchors no single candidate meets is split between them).
 * 2. per group the candidates: the automatic mix itself and every row with either sign. Score = standing x mean fit at the
 *    group's anchors (fitAt) + ELSE x its agreement with the automatic mix away from the anchors. The automatic mix stays
 *    when within TIE of the best (then only its timing may move); else the best candidates (within NEAR) are mixed, smoothed,
 *    set to the automatic mix's level and size there, shifted by the anchors' median turn offset, snapped locally.
 * 3. reach: the group's range, and when the chosen motion disagrees with the automatic mix at the anchors, only as far as it
 *    keeps disagreeing (where the automatic mix "corrects" itself the anchors stop); a half-window ramp inside each end
 *    (no step), nothing outside: there the automatic result is returned untouched, sample for sample. A group whose
 *    anchors agree with the automatic mix (within STILL frames) changes nothing.
 * -> null (no anchor on the signal) | {v, raw, tim, conf (new arrays), range [lo, hi] (the automatic signal's: the channel
 *    keeps its scale), info: {list: [{ms, pos, want, before, reads, moved, section}], sections: [{t0, t1, n, met, use, flipped,
 *    shift, compromise, unchanged}], rms: {before, after}}}.
 */
export function anchorLocal(s, anchors, o = ANCHOR_FIT) {
  const { t, v } = s, m = t.length;
  if (!m || !anchors?.length) return null;
  const dt = m > 1 ? (t[m - 1] - t[0]) / (m - 1) : 1000 / 30;
  const idx = (ms) => { let lo = 0, hi = m - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (t[c] <= ms) lo = c; else hi = c; } return Math.abs(t[hi] - ms) < Math.abs(t[lo] - ms) ? hi : lo; };
  const kind = (a) => (a.y > 0.5 ? 1 : a.y < 0.5 ? -1 : 0);
  const A = anchors.map((a) => ({ ...a, q: idx(a.ms) })).filter((a) => Math.abs(t[a.q] - a.ms) <= dt && fin(v[a.q]) && fin(a.y)).sort((x, y) => x.q - y.q);
  if (!A.length) return null;
  const per = s.periodMs > 0 ? s.periodMs : 1000, H = Math.max(4, Math.round(per / 2 / dt)), S = Math.round(o.SEARCH), W = Math.max(8, Math.round(2000 / dt)), R = W >> 1;
  let vlo = Infinity, vhi = -Infinity;
  for (const x of v) if (fin(x)) { if (x < vlo) vlo = x; if (x > vhi) vhi = x; }
  const cands = [{ id: '', label: 'the automatic mix', x: v, fwd: true, stand: 1 }, ...(s.rows || []).flatMap((r) => [1, -1].map((sg) => ({ id: r.id, label: r.label || r.id, sign: sg, x: Float64Array.from(r.f, (y) => sg * y), stand: 0.5 + 0.5 * ramp(r.q ?? 0, o.Q) })))];
  const fits = cands.map((c) => A.map((a) => fitAt(c.x, a.q, kind(a), H, S)));
  // 1. sections, and in each the anchors grouped so one candidate meets them all
  const groups = [];
  for (const [a, b] of forwardSections(t, s.windows, o.SPLIT, Object.fromEntries((s.rows || []).filter((r) => r.on).map((r) => [r.id, r.on])))) {
    const inS = A.map((x, k) => k).filter((k) => A[k].q >= a && A[k].q < b), mine = [];
    let g = [];
    const can = (ks) => cands.some((_, c) => ks.every((k) => fits[c][k] >= o.OK));
    // (anchors within a window of each other that no one candidate meets are a conflict, solved as one compromise, not split)
    for (const k of inS) { if (g.length && A[k].q - A[g.at(-1)].q >= W && can(g) && !can([...g, k])) { mine.push({ ks: g }); g = []; } g.push(k); }
    if (g.length) mine.push({ ks: g });
    // the groups of this section share it, cut half way between them
    mine.forEach((G, j) => { G.a = j ? Math.round((A[mine[j - 1].ks.at(-1)].q + A[G.ks[0]].q) / 2) : a; G.b = j + 1 < mine.length ? Math.round((A[G.ks.at(-1)].q + A[mine[j + 1].ks[0]].q) / 2) : b; groups.push(G); });
  }
  const V = Float64Array.from(v), Rw = Float64Array.from(s.raw || v), T = Float64Array.from(s.tim || v), moved = new Float64Array(m), sect = new Int16Array(m).fill(-1), sections = [];
  // 2. the candidates for each group
  const choice = groups.map((G) => {
    const ks = G.ks, c0 = Math.max(G.a, A[ks[0]].q - H), c1 = Math.min(G.b, A[ks.at(-1)].q + H + 1);
    const away = (c) => (c.fwd ? 1 : (() => { const r1 = corr(c.x, v, 0, c0), r2 = corr(c.x, v, c1, m), n1 = c0, n2 = m - c1; const r = (fin(r1) ? r1 * n1 : 0) + (fin(r2) ? r2 * n2 : 0), n = (fin(r1) ? n1 : 0) + (fin(r2) ? n2 : 0); return n ? r / n : 0; })());
    // timing: a candidate whose turns sit at one steady offset from the anchors (a lag the section's shift removes) beats one
    // whose turns wander around them (TIMING per frame of spread, from two timed anchors on)
    const tk = ks.filter((k) => kind(A[k]));
    const spread = (c) => { if (tk.length < 2) return 0; const tu = signalTurns(t, c.x).turns, e = tk.map((k) => turnNear(tu, A[k].q, kind(A[k]), S) ?? S * 2), md = median(e); return Math.min(o.SEARCH, e.reduce((z, x) => z + Math.abs(x - md), 0) / e.length); };
    const score = cands.map((c, ci) => c.stand * ks.reduce((z, k) => z + fits[ci][k], 0) / ks.length + o.ELSE * away(c) - o.TIMING * spread(c));
    let best = 0;
    score.forEach((z, ci) => { if (z > score[best]) best = ci; });
    const useFwd = score[0] >= score[best] - o.TIE;
    const key = useFwd ? '' : cands.map((c, ci) => (!c.fwd && score[ci] >= score[best] - o.NEAR ? `${c.id}:${c.sign}` : '')).filter(Boolean).sort().join(' ');
    return { c0, c1, score, best, useFwd, key };
  });
  // the reach generalizes (the owner marks one section, the rest of the scene that is wrong the same way follows): only when every
  // group moved to the same motion (rows and signs); then a group's disagreement reach runs past its own section, up to the next group
  const general = choice.length > 0 && choice.every((c) => !c.useFwd && c.key === choice[0].key);
  const ext = groups.map((G, gi) => [gi ? Math.round((A[groups[gi - 1].ks.at(-1)].q + A[G.ks[0]].q) / 2) : 0, gi + 1 < groups.length ? Math.round((A[G.ks.at(-1)].q + A[groups[gi + 1].ks[0]].q) / 2) : m]);
  groups.forEach((G, gi) => {
    const ks = G.ks, { c0, c1, score, best, useFwd } = choice[gi], ch = useFwd ? 0 : best, met = ks.filter((k) => fits[ch][k] >= o.OK).length;
    let x, xr;
    if (useFwd) { x = v; xr = s.raw || v; }
    else {
      // the best candidates (one sign per row), mixed by how far above the bar they are; smoothed; at the automatic mix's level / size here
      const pick = cands.map((c, ci) => ({ c, z: score[ci] })).filter(({ c, z }, ci) => !c.fwd && z >= score[best] - o.NEAR && !cands.some((d, di) => di !== ci && d.id === c.id && score[di] > z));
      const mix = new Float64Array(m).fill(NaN);
      for (let q = 0; q < m; q++) { let a = 0, w = 0; for (const { c, z } of pick) { const y = c.x[q]; if (fin(y)) { const ww = z - (score[best] - o.NEAR) + 1e-3; a += ww * y; w += ww; } } if (w > 0) mix[q] = a / w; }
      const lv = (y) => [pctl(y, 0.5, G.a, G.b), pctl(y, 0.9, G.a, G.b) - pctl(y, 0.1, G.a, G.b)], [mv, av] = lv(v), [mx, ax] = lv(mix), k = av > 1e-9 && ax > 1e-9 ? av / ax : 1;
      const fit = (y, q) => (fin(y) ? mv + (y - mx) * k : v[q]);
      xr = Float64Array.from(mix, fit);
      x = Float64Array.from(smoothed(mix, Math.round((0.15 * per) / dt)), fit);
    }
    // timing: the median turn offset at the group's in / out anchors shifts it, what is left is snapped locally
    const timed = ks.filter((k) => kind(A[k]));
    const off = (y, r) => { const tu = signalTurns(t, y).turns; return timed.map((k) => turnNear(tu, A[k].q, kind(A[k]), r)); };
    let D = median(off(x, S));
    if (Math.abs(D) <= o.STILL) D = 0;
    const sh = (y) => (D ? warp(y, Float64Array.from({ length: m }, (_, q) => q + D)) : y);
    let xs = sh(x), xrs = sh(xr), xts = useFwd ? sh(s.tim || v) : xs;
    const e1 = off(xs, o.SNAP), tu1 = signalTurns(t, xs).turns, snap = new Float64Array(m);
    timed.forEach((k, j) => {
      const e = e1[j], q0 = A[k].q;
      if (e == null || Math.abs(e) <= o.STILL) return;
      let half = Infinity;
      for (const [i, kk] of tu1) if (kk !== kind(A[k])) half = Math.min(half, Math.abs(i - (q0 + e)));
      const h = Math.max(3, Math.abs(e) + 2, fin(half) ? half / 2 : 6);
      for (let q = Math.max(0, Math.floor(q0 - h)); q <= Math.min(m - 1, Math.ceil(q0 + h)); q++) snap[q] += e * Math.max(0, 1 - Math.abs(q - q0) / h);
    });
    const snapped = snap.some((y) => y);
    if (snapped) { const sm = Float64Array.from({ length: m }, (_, q) => q + snap[q]); xs = warp(xs, sm); xrs = warp(xrs, sm); xts = warp(xts, sm); }
    const unchanged = useFwd && !D && !snapped;
    // 3. reach: where the chosen motion disagrees with the automatic mix at the anchors, only as far as that lasts
    let ra = G.a, rb = G.b;
    const rw = (q) => corr(xs, v, q - R, q + R);
    if (!useFwd) {
      const at = ks.map((k) => rw(A[k].q)).filter(fin);
      if (at.length && median(at) < o.AGREE[0]) {
        const [ga, gb] = general ? ext[gi] : [G.a, G.b];
        ra = ga; rb = gb;
        for (let q = c0; q > ga; q -= Math.max(1, R >> 1)) { if (rw(q) >= o.AGREE[1]) { ra = q; break; } }
        for (let q = c1; q < gb; q += Math.max(1, R >> 1)) { if (rw(q) >= o.AGREE[1]) { rb = q; break; } }
      }
    }
    const lo = ra > 0 ? ra : -Infinity, hi = rb < m ? rb : Infinity;   // a scene edge needs no ramp
    if (!unchanged) for (let q = ra; q < rb; q++) {
      const al = Math.min(lo === -Infinity ? 1 : sstep((q - lo + 0.5) / R), hi === Infinity ? 1 : sstep((hi - q - 0.5) / R));
      if (!(al > 0) || !fin(v[q])) continue;
      V[q] = Math.min(vhi, Math.max(vlo, v[q] + al * (xs[q] - v[q])));
      if (fin(Rw[q]) && fin(xrs[q])) Rw[q] = Rw[q] + al * (xrs[q] - Rw[q]);
      if (fin(T[q]) && fin(xts[q])) T[q] = T[q] + al * (xts[q] - T[q]);
      moved[q] = al * (D + snap[q]); sect[q] = gi;
    }
    const fl = !useFwd && (corr(xs, v, ra, rb) || 0) < -0.3;
    sections.push({ t0: Math.round(t[ra]), t1: Math.round(t[Math.min(m - 1, rb - 1)]), n: ks.length, met, use: useFwd ? null : [...new Set(cands.filter((c, ci) => !c.fwd && score[ci] >= score[best] - o.NEAR).map((c) => c.label))].slice(0, 3), flipped: fl, shift: D, compromise: met < ks.length, unchanged });
    for (const k of ks) A[k].section = gi;
  });
  const at01 = (y, q) => (vhi > vlo ? (Math.min(vhi, Math.max(vlo, y[q])) - vlo) / (vhi - vlo) : 0.5);
  const pos = (a, z) => Math.round(100 * (a.sign < 0 ? 1 - z : z));
  const list = A.map((a) => ({ ms: a.ms, pos: a.pos ?? pos(a, a.y), want: pos(a, a.y), before: pos(a, at01(v, a.q)), reads: pos(a, at01(V, a.q)), moved: +moved[a.q].toFixed(1), section: a.section ?? -1, ...(a.turn ? { turn: true } : {}) }));
  const rms = (key) => missOf(list, key);
  const why = general ? `every marked section moved to ${sections.find((x) => x.use)?.use.join(' + ') || 'the same motion'}: the unmarked rest follows where the automatic mix is wrong the same way`
    : choice.every((c) => c.useFwd) ? 'the automatic mix meets the marks: nothing to generalize' : 'the marked sections do not all move to the same motion: the unmarked rest stays automatic';
  return { v: V, raw: Rw, tim: T, conf: s.conf ? Float64Array.from(s.conf) : null, range: [vlo, vhi], info: { list, sections, rms: { before: rms('before'), after: rms('reads') }, general: { on: general, why } } };
}

/** How far the anchors that say a depth are missed by x[key], on average (null: none says one). */
const missOf = (list, key) => { const L = list.filter((x) => !x.turn); return L.length ? Math.round(Math.sqrt(L.reduce((z, x) => z + (x[key] - x.want) ** 2, 0) / L.length)) : null; };

/** paw-8i5g: the shaft's calibration marks are marks too: hilted (shaft.hilt, ms) = fully in, fully out (shaft.out) = fully out,
 *  except on a licking-only shot (nothing goes in: the shaft's depth is not the script's). The owner's own mark on that ms wins. */
export const lickOnly = (acts) => !!acts?.includes('licking') && !acts.includes('penetration');
export function withShaftMarks(anchors, shaft, acts) {
  const by = new Map((anchors || []).map((a) => [a.ms, { ms: a.ms, pos: a.pos, ...(a.turn ? { turn: true } : {}) }]));
  if (!lickOnly(acts)) for (const [k, pos] of [['hilt', 0], ['out', 100]]) { const ms = Math.round(+shaft?.[k]); if (shaft?.[k] != null && fin(ms) && !by.has(ms)) by.set(ms, { ms, pos }); }
  return [...by.values()].sort((x, y) => x.ms - y.ms);
}

/** marksTeach's knobs:
 *  AGREE  every mark read within this of its value (0..1) under the automatic scale = the scale stands (a mark that agrees changes nothing)
 *  SPAN   fully out must sit above fully in by this share of the automatic span, else the marks contradict each other: the scale stands
 *  GAIN   a mark's local correction scales its stroke by at most this factor either way
 *  KNEE   past a marked end the signal is squeezed logarithmically (KNEE x ln(1 + overshoot / KNEE): a stroke twice past reads under
 *         5 beyond 0 / 100): it never owns the range, and its turns keep their frames (a flat clip would smear them) */
export const MARKS = { AGREE: 0.05, SPAN: 0.05, GAIN: 4, KNEE: 0.01 };
/**
 * paw-8i5g: the marks teach the whole scene's depth scale and direction. They are sparse samples of true depth in the scene's final
 * units (y: 0..1 as the channel plays, sign-resolved), so they fit the final map of the fused signal v (its automatic scale [lo, hi]
 * maps to 0..1): the model of a reading's teach (a + b x the motion) with one gain for the scene (a mark is one sample, not a stretch).
 *   direction  every in / out mark sits on the other kind of turn = the whole scene is the other way up
 *   ends       each end of the channel (lo = 0, hi = 1) = the median level of its marks' turns (fully in / out as the scene plays);
 *              one kind alone pins that end only (a middle mark places the other end through it, else it stays automatic); middle
 *              marks alone move the level only
 *   knee       past a marked end (a one-off excursion) is squeezed just past 0 / 1 (KNEE): it never owns the range
 *   at a mark  a mark the scene's map misses (several of a kind at different levels) scales its own stroke through it, fading out
 *              over a stroke period either side: where a reading taught that stroke, its scale there passes through the mark
 * marks [{ms, y, pos?, sign?, turn?}] (pos / sign name the ends in the why). A turn mark (turn) has a say in the direction alone: with no
 * other mark the automatic scale stands, turned over when they all sit on the other kind of turn.
 * -> null (no mark on v) | {map (series on the same samples -> 0..1, past a marked end squeezed; null: the automatic scale stands),
 *    flipped, info: {why, flipped, ends: {lo, hi: 'marks' | 'middle' | 'automatic'}}} (the points step keeps a marked end, lib/strokes.js pin).
 */
export function marksTeach(t, v, marks, [lo, hi], { periodMs = 0, o = ANCHOR_FIT, k = MARKS } = {}) {
  const m = t.length;
  if (!m || !marks?.length || !(hi - lo > 1e-12)) return null;
  const dt = m > 1 ? (t[m - 1] - t[0]) / (m - 1) : 1000 / 30;
  const idx = (ms) => { let a = 0, b = m - 1; while (b - a > 1) { const c = (a + b) >> 1; if (t[c] <= ms) a = c; else b = c; } return Math.abs(t[b] - ms) < Math.abs(t[a] - ms) ? b : a; };
  const kind = (y) => (y > 0.5 ? 1 : y < 0.5 ? -1 : 0);
  const M = marks.map((a) => ({ ...a, q: idx(a.ms) })).filter((a) => Math.abs(t[a.q] - a.ms) <= dt && fin(v[a.q]) && fin(a.y));
  if (!M.length) return null;
  const per = periodMs > 0 ? periodMs : 1000, H = Math.max(4, Math.round(per / 2 / dt)), S = Math.round(o.SEARCH);
  const timed = M.filter((a) => kind(a.y));
  const flipped = timed.length > 0 && timed.every((a) => fitAt(v, a.q, -kind(a.y), H, S) > fitAt(v, a.q, kind(a.y), H, S));
  const sg = flipped ? -1 : 1, a0 = flipped ? -hi : lo, a1 = flipped ? -lo : hi;
  const D = M.filter((a) => !a.turn);   // the marks that say a depth
  if (!D.length) {
    if (!flipped) return null;
    const why = 'Depth scale: automatic; the whole shot is turned over to match the anchors';
    return { map: (y) => Float64Array.from(y, (x) => (fin(x) ? (-x - a0) / (a1 - a0) : NaN)), flipped, info: { why, flipped, ends: { lo: 'automatic', hi: 'automatic' } } };
  }
  // each mark's level: the turn of its kind within SEARCH frames (its value on the frame for a middle mark)
  for (const a of D) {
    const kk = kind(a.y);
    a.p = a.q;
    if (kk) for (let i = Math.max(0, a.q - S); i <= Math.min(m - 1, a.q + S); i++) if (fin(v[i]) && kk * sg * (v[i] - v[a.p]) > 0) a.p = i;
    a.x = sg * v[a.p];
  }
  const lv = (y) => { const L = D.filter((a) => a.y === y).map((a) => a.x); return L.length ? median(L) : null; };
  const e0 = lv(0), e1 = lv(1), e5 = lv(0.5);
  let L = e0, U = e1;
  if (L == null && U == null) { L = e5 - (a1 - a0) / 2; U = e5 + (a1 - a0) / 2; }
  else if (U == null) U = e5 != null ? L + 2 * (e5 - L) : a1;
  else if (L == null) L = e5 != null ? U - 2 * (U - e5) : a0;
  const ends = { lo: e0 != null ? 'marks' : e5 != null && e1 != null ? 'middle' : 'automatic', hi: e1 != null ? 'marks' : e5 != null && e0 != null ? 'middle' : 'automatic' };
  const stand = (why) => ({ map: null, flipped: false, info: { why, flipped: false, ends: { lo: 'automatic', hi: 'automatic' } } });
  if (!(U - L > k.SPAN * (a1 - a0))) return stand('Depth scale: unchanged, the anchors contradict each other (fully in is not below fully out)');
  if (!flipped && D.every((a) => Math.abs((a.x - lo) / (hi - lo) - a.y) <= k.AGREE)) return stand('Depth scale: unchanged, the anchors fit it');
  // a mark the map misses: its stroke scaled through it (about the other end for in / out, shifted for a middle mark)
  const R = Math.max(H, Math.round(per / dt)), g = (x) => Math.min(k.GAIN, Math.max(1 / k.GAIN, x)), fix = [];
  for (const a of D) {
    const ue = (a.x - L) / (U - L);
    if (Math.abs(ue - a.y) <= k.AGREE) continue;
    const f = a.y === 0 ? (u) => 1 - (1 - u) * g(1 / (1 - ue)) : a.y === 1 ? (u) => (ue > 0 ? u * g(1 / ue) : u) : (u) => u + 0.5 - ue;
    fix.push({ f, p: a.p });
  }
  const map = (y) => Float64Array.from(y, (x, q) => {
    if (!fin(x)) return NaN;
    let u = (sg * x - L) / (U - L);
    for (const { f, p } of fix) { const w = sstep(1 - Math.abs(q - p) / R); if (w > 0) u += w * (f(u) - u); }
    return u < 0 ? -k.KNEE * Math.log1p(-u / k.KNEE) : u > 1 ? 1 + k.KNEE * Math.log1p((u - 1) / k.KNEE) : u;
  });
  const n0 = D.filter((a) => a.y === 0).length, n1 = D.filter((a) => a.y === 1).length, pl = (n) => `${n} anchor${n === 1 ? '' : 's'}`;
  const end = (e, n) => (e === 'marks' ? `from ${pl(n)}` : e === 'middle' ? 'from the middle anchors' : 'automatic');
  const up = (D[0].sign ?? 1) > 0, [w0, w1] = up ? ['fully in', 'fully out'] : ['fully out', 'fully in'];
  const why = `Depth scale: ${w0} ${end(ends.lo, n0)}, ${w1} ${end(ends.hi, n1)}${flipped ? '; the whole shot is turned over to match' : ''}${fix.length ? `; ${pl(fix.length)} off that scale, so ${fix.length === 1 ? 'its stroke is' : 'their strokes are'} scaled to reach ${fix.length === 1 ? 'it' : 'them'}` : ''}`;
  return { map, flipped, info: { why, flipped, ends } };
}
/** The anchors record (anchorLocal's info) with what each anchor reads on u (the scene's final 0..1 on times t), and the marks'
 *  record (marksTeach's info) as `marks`. anchors: fusedChannel's [{ms, sign}]. */
export function marksRead(a, anchors, t, u, marks) {
  if (!u || !a?.list) return { ...(a || {}), marks };
  const sg = new Map(anchors.map((x) => [x.ms, x.sign])), m = t.length;
  const at = (ms) => { let lo = 0, hi = m - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (t[c] <= ms) lo = c; else hi = c; } return Math.abs(t[hi] - ms) < Math.abs(t[lo] - ms) ? hi : lo; };
  const list = a.list.map((x) => { const z = Math.min(1, Math.max(0, u[at(x.ms)])); return { ...x, reads: Math.round(100 * (sg.get(x.ms) < 0 ? 1 - z : z)) }; });
  return { ...a, list, rms: { ...a.rms, after: missOf(list, 'reads') }, marks };
}

const frames = (n) => `${Math.abs(n)} frame${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'earlier' : 'later'}`;
/** One anchor's residual in plain words (the fusion panel): 'fully in: the stroke is at 4 here, 31 without anchors; its turn moved 2 frames earlier'. */
export const anchorLine = (x) => (x.turn ? `${anchorWord(x)}: ${Math.abs(x.moved) >= 0.5 ? `its turn moved ${frames(Math.round(x.moved))}` : 'its turn stays where it was'}` : `${ANCHOR_WORD[x.pos] ?? x.pos}: the stroke is at ${x.reads} here${x.reads === x.before ? '' : `, ${x.before} without anchors`}${Math.abs(x.moved) >= 0.5 ? `; its turn moved ${frames(Math.round(x.moved))}` : ''}`);
/** One section's line for the fusion panel, in plain words: where, how many anchors, what it did and why. */
export function sectionText(sc, fmt = (ms) => `${(ms / 1000).toFixed(1)} s`) {
  const where = `${fmt(sc.t0)}–${fmt(sc.t1)} (${sc.n} anchor${sc.n === 1 ? '' : 's'})`;
  if (sc.unchanged) return `${where}: unchanged, the automatic mix already fits`;
  const what = sc.use ? `follows ${sc.use.join(' + ')}${sc.flipped ? ', turned over,' : ''} because the automatic mix missed these frames` : 'keeps the automatic mix';
  const shift = sc.shift ? `; shifted ${frames(sc.shift)}` : '';
  const conflict = sc.compromise ? `; the anchors disagree with each other, ${sc.met} of ${sc.n} met` : '';
  return `${where}: ${what}${shift}${conflict}`;
}
/** paw-tymw: what the anchor at ms did, for its toast, from the shot's anchors record (anchorLocal's info; tol ms): '' when it
 *  changed the fused stroke, else why not, in a few words. */
export function anchorEffect(a, ms, tol = 17) {
  const x = a?.list?.find((y) => Math.abs(y.ms - ms) <= tol);
  if (!x) return ' · the fused stroke has no data on this frame: it changes nothing';
  const scaled = a.marks && (a.marks.flipped || a.marks.ends?.lo !== 'automatic' || a.marks.ends?.hi !== 'automatic');
  return a.sections?.[x.section]?.unchanged && !scaled ? ' · the automatic mix already fits these frames best: nothing changed' : '';
}
/** The anchors' summary for the fusion panel ('' = none). */
export function anchorsText(a) {
  if (!a?.list?.length) return '';
  const ch = a.sections.filter((x) => !x.unchanged).length;
  const miss = a.rms.after == null ? '' : `The stroke misses your anchors by ${a.rms.after} on average${a.rms.after === a.rms.before ? '' : `, ${a.rms.before} without them`}`;
  return [`${ch ? `${ch} of ${a.sections.length} section${a.sections.length === 1 ? '' : 's'}` : 'No section'} changed`, miss, a.marks?.why].filter(Boolean).join('. ');
}

// ---- paw-d9t29: anchors on points that no fusion made (Flow timing, a Flow pass, one part or pair, a SAM depth) ----
/** Knobs, ms and pos: SWING the smallest half stroke that has turns; WRONG an opposite turn this much nearer than the right one = upside
 *  down there; MISS an anchor further than this share of the half stroke from its turn is a stroke the points miss; LAG a steady offset
 *  in this window moves the whole scene. */
export const ANCHOR_POINTS = { SWING: 10, WRONG: 0.5, MISS: 0.75, LAG: [60, 140] };
/**
 * Points P [[ms, pos, ...rest]] of one scene, by time, with the owner's anchors [{ms, pos 0 | 50 | 100}] on them:
 * 1. direction: where the opposite turn sits on the anchors the points turn over, half way to the next anchor that agrees; every in / out
 *    anchor disagrees = the whole scene
 * 2. timing: each in / out anchor takes its nearest turn onto its frame (its neighbors stay; a steady lag moves them all); no turn near, or
 *    a second anchor on the same turn (a hold): a point of its own
 * 3. depth: an anchored turn reads what he said; the scene's own deepest / shallowest turn reaches 0 / 100 at an anchored end (stretched
 *    only outward, so no other stroke goes flat); a middle anchor is a point at 50 on the way. An anchor that marks its turn alone (turn)
 *    leaves every depth as it is; a point of its own is as deep as the turn it is nearest to
 * -> P itself when there is nothing to do, else new points.
 */
export function anchorPoints(P, anchors, o = ANCHOR_POINTS) {
  const A = (anchors || []).filter((a) => fin(a?.ms) && fin(a?.pos)).sort((x, y) => x.ms - y.ms);
  if (!A.length || P.length < 2) return P;
  let Q = P.map((q) => [...q]);
  const kind = (a) => Math.sign(a.pos - 50), timed = A.filter(kind);
  // the turns [{i, j, t, te, kind}] (an end of the points is one too; i..j the points it holds still over): a half stroke under SWING is none
  const turnsOf = (pts) => {
    const T = [0];
    for (let i = 1; i < pts.length; i++) {
      const d = pts[i][1] - pts[T.at(-1)][1], up = T.length > 1 ? Math.sign(pts[T.at(-1)][1] - pts[T.at(-2)][1]) : 0;
      if (up && Math.sign(d) === up) T[T.length - 1] = i; else if (Math.abs(d) >= o.SWING) T.push(i);
    }
    return T.length < 2 ? [] : T.map((i, k) => { let j = i; while (j + 1 < pts.length && Math.abs(pts[j + 1][1] - pts[i][1]) < 2) j++; return { i, j, t: pts[i][0], te: pts[j][0], kind: Math.sign(pts[i][1] - pts[T[k ? k - 1 : 1]][1]) }; });
  };
  const gap = (x, ms) => (ms < x.t ? ms - x.t : ms > x.te ? ms - x.te : 0), far = (x, a) => (x ? Math.abs(gap(x, a.ms)) : Infinity);
  const near = (T, a, k) => T.reduce((b, x) => (x.kind === k && far(x, a) < far(b, a) ? x : b), null);
  // 1. direction
  let T = turnsOf(Q);
  const wrong = timed.map((a) => far(near(T, a, -kind(a)), a) < o.WRONG * far(near(T, a, kind(a)), a));
  if (wrong.some(Boolean)) {
    const over = (t) => { let k = 0; timed.forEach((a, i) => { if (Math.abs(a.ms - t) < Math.abs(timed[k].ms - t)) k = i; }); return wrong[k]; };
    Q = Q.map((q) => (over(q[0]) ? [q[0], 100 - q[1], ...q.slice(2)] : q));
    T = turnsOf(Q);
  }
  // 2. timing: who takes which turn
  const took = new Map(), extra = [];
  for (const a of timed) {
    const x = near(T, a, kind(a)), j = T.indexOf(x), half = Math.min(...[T[j - 1], T[j + 1]].filter(Boolean).map((y) => Math.min(Math.abs(y.t - x.te), Math.abs(x.t - y.te))));
    const had = took.get(x);
    if (!x || far(x, a) > o.MISS * half || (had && far(x, had) <= far(x, a))) extra.push(a);
    else { if (had) extra.push(had); took.set(x, a); }
  }
  const offs = [...took].map(([x, a]) => gap(x, a.ms)), md = offs.length ? median(offs) : 0, D = Math.abs(md) >= o.LAG[0] && Math.abs(md) <= o.LAG[1] ? md : 0;
  const last = Q.length - 1, knots = [];
  T.forEach((x) => { const a = took.get(x), d = a ? gap(x, a.ms) : x.i === 0 || x.j === last ? 0 : D; for (const t of new Set([x.t, x.te])) knots.push([t, t + d, !!a]); });
  for (const i of [0, last]) if (!knots.some((k) => k[0] === Q[i][0])) knots.push([Q[i][0], Q[i][0], false]);
  knots.sort((x, y) => x[0] - y[0]);
  const K = [];   // in order after the move: a turn an anchored one passed gives way
  for (const k of knots) { while (K.length && K.at(-1)[1] >= k[1] && k[2] && !K.at(-1)[2]) K.pop(); if (!K.length || k[1] > K.at(-1)[1]) K.push(k); }
  const at = (t) => { let j = 1; while (j < K.length - 1 && t > K[j][0]) j++; const [a, b] = [K[j - 1], K[j]]; return !b ? t + (a ? a[1] - a[0] : 0) : a[1] + ((t - a[0]) * (b[1] - a[1])) / (b[0] - a[0]); };
  // 3. depth
  const lo = Math.min(...Q.map((q) => q[1])), hi = Math.max(...Q.map((q) => q[1])), deep = timed.filter((a) => !a.turn), L = deep.some((a) => a.pos < 50) ? 0 : lo, U = deep.some((a) => a.pos > 50) ? 100 : hi;
  const lift = (p) => (hi - lo > 1e-6 ? L + ((p - lo) * (U - L)) / (hi - lo) : p), end = T.map((x) => { const a = took.get(x); return a && !a.turn ? a.pos : lift(Q[x.i][1]); });
  const says = (a) => { const x = a.turn && near(T, a, kind(a)); return x ? end[T.indexOf(x)] : a.pos; };
  const level = (q, i) => {
    const k = T.findIndex((x) => x.j >= i);
    if (k < 0) return lift(q[1]);
    if (T[k].i <= i) return end[k];
    const u = Q[T[k - 1].i][1], v = Q[T[k].i][1];
    return end[k - 1] + ((q[1] - u) * (end[k] - end[k - 1])) / (v - u);
  };
  const R = Q.map((q, i) => [Math.round(at(q[0])), Math.min(100, Math.max(0, level(q, i))), ...q.slice(2)]);
  const put = (ms, pos) => { const q = R.find((x) => x[0] === ms); if (q) q[1] = pos; else { R.push([ms, pos]); R.sort((x, y) => x[0] - y[0]); } };
  if (extra.length) for (const a of timed) put(a.ms, says(a));   // (all of them: a new point changes the line under its neighbors)
  for (const a of A) {
    if (kind(a)) continue;
    const j = R.findIndex((q) => q[0] >= a.ms), p = R[j - 1], n = R[j];
    if (n?.[0] === a.ms || (p && n && (p[1] - 50) * (n[1] - 50) < 0)) put(a.ms, 50);
  }
  // beside a point of its own, one nearer than the shortest move gives way unless it is a turn: a Detail's, or a turn that is now on the way
  const own = A.filter((a) => ![...took.values()].includes(a) && R.some((q) => q[0] === a.ms)), beside = (q) => !A.some((a) => a.ms === q[0]) && own.some((a) => Math.abs(a.ms - q[0]) < STROKES.minIntervalMs);
  const step = (q, p, n) => !!p && !!n && (/^(mid|hold|shoulder|detail|opt)$/.test(q[2]) || (q[1] - p[1]) * (n[1] - q[1]) > 0);
  return R.filter((q, i) => (!i || q[0] > R[i - 1][0]) && !(beside(q) && step(q, R[i - 1], R[i + 1])));
}
