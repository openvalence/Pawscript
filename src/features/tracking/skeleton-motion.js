// skeleton-motion.js -- the seed skeleton (skeleton.js) carried through a tracked shot by its parts' tracked points: the
// motion half of the skeleton lab (trackers/experiments/motionlab/skeleton: bones.mjs robustSim / fillRefs / fitSeg,
// chain.mjs refineJoints / reseat, solve.mjs states and carry). Pure.
// Not ported (constraints of this layer): spill (point membership between parts), flexible centerlines and the stiff-or-
// flexible test (every part is stiff), mirror sizing, the whole-shot least-squares solve (bones keep their own fits; a
// joint is drawn from its parent's and the child's head is that joint, so the rig stays continuous).
// Units inside: mask pixels of the seed regions (isotropic); output x, y: 0..1 of the frame; lengths: frame heights. No
// smoothing over frames.
import { fitSkeleton, seedBodies, reseat, layout, dress, lensOf, measureShot, poolTemplates, restsFor, toLocal, fromLocal, segNear, dist, hull, inHull, MIN_PTS, SPAN_FULL, SEED_SIGMA } from './skeleton.js';
import { splitName, maskOf } from './groups.js';

export const HUBER_K = 1.5;        // bones.mjs: Huber threshold in robust sigmas (points beyond 3x drop out)
export const IRLS_PASSES = 3;      // bones.mjs: reweighting passes after the plain fit
export const RESID_REF = 0.05;     // bones.mjs: fit residual, share of the bone length, at which conf halves
export const SEEN_FRAC = 0.5;      // solve.mjs: a fitted bone with fewer of its points seen is occluded (drawn dashed)
export const CONF_BOTH = 0.6;      // solve.mjs: a carried bone held by joints at both ends, times the weaker end's conf
export const CONF_ONE = 0.45;      // a leaf carried from its parent alone (only under another character's group), times its conf and the decay
export const CARRY_MS = 600;       // decay time of that carry since the leaf's own last fit
export const CONF_FLOOR = 0.1;     // solve.mjs: below this a carried bone is unseen (not drawn)
export const MIN_COMMON = 3;       // chain.mjs: common fitted frames below which a joint keeps its seed
export const PIVOT_PRIOR = 1e-4;   // chain.mjs: pull of the seed on the pivot solve
export const BEND_CONF = 0.5;      // chain.mjs: only frames where both bones have this conf measure the pivot
export const PIVOT_SMOOTH = 3;     // chain.mjs: half window, frames, of the end smoothing inside the pivot solve only
export const PIVOT_CORR = 10;      // chain.mjs: frames per independent pivot sample

const fin = Number.isFinite;
const hyp = Math.hypot;

function quantile(a, q) {
  const s = Float64Array.from(a).filter(fin).sort();
  if (!s.length) return NaN;
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const median = (a) => quantile(a, 0.5);

// bones.mjs simFit: weighted closed-form similarity P -> Q, T(p) = [sc -ss; ss sc] p + t; null when degenerate
export function simFit(P, Q, w) {
  let W = 0, px = 0, py = 0, qx = 0, qy = 0;
  for (let i = 0; i < P.length; i++) {
    const wi = w ? w[i] : 1; W += wi;
    px += wi * P[i][0]; py += wi * P[i][1]; qx += wi * Q[i][0]; qy += wi * Q[i][1];
  }
  if (!(W > 0)) return null;
  px /= W; py /= W; qx /= W; qy /= W;
  let n1 = 0, n2 = 0, den = 0;
  for (let i = 0; i < P.length; i++) {
    const wi = w ? w[i] : 1, dx = P[i][0] - px, dy = P[i][1] - py, ex = Q[i][0] - qx, ey = Q[i][1] - qy;
    n1 += wi * (dx * ex + dy * ey); n2 += wi * (dx * ey - dy * ex); den += wi * (dx * dx + dy * dy);
  }
  if (!(den > 1e-18)) return null;
  const sc = n1 / den, ss = n2 / den;
  return { sc, ss, tx: qx - (sc * px - ss * py), ty: qy - (ss * px + sc * py) };
}
export const apply = (T, p) => [T.sc * p[0] - T.ss * p[1] + T.tx, T.ss * p[0] + T.sc * p[1] + T.ty];
const unapply = (T, p) => { const den = T.sc * T.sc + T.ss * T.ss, dx = p[0] - T.tx, dy = p[1] - T.ty; return [(T.sc * dx + T.ss * dy) / den, (-T.ss * dx + T.sc * dy) / den]; };
const compose = (A, B) => ({ sc: A.sc * B.sc - A.ss * B.ss, ss: A.ss * B.sc + A.sc * B.ss, tx: A.sc * B.tx - A.ss * B.ty + A.tx, ty: A.ss * B.tx + A.sc * B.ty + A.ty });

// bones.mjs robustSim: simFit with Huber IRLS; rms: weighted residual of the final fit
export function robustSim(P, Q) {
  let T = simFit(P, Q), w = null, r = null;
  for (let it = 0; T && it <= IRLS_PASSES; it++) {
    r = P.map((p, i) => { const t = apply(T, p); return hyp(t[0] - Q[i][0], t[1] - Q[i][1]); });
    if (it === IRLS_PASSES) break;
    const c = HUBER_K * (1.4826 * median(r) + 1e-12);
    w = r.map((x) => (x <= c ? 1 : x <= 3 * c ? c / x : 0));
    T = simFit(P, Q, w) || T;
  }
  if (!T) return null;
  let sw = 0, s2 = 0;
  r.forEach((x, i) => { const wi = w ? w[i] : 1; sw += wi; s2 += wi * x * x; });
  return { ...T, rms: Math.sqrt(s2 / sw) };
}

// solve.mjs interp: linear between keys, held past the ends
function interp(keys, vals, F) {
  const out = new Float64Array(F).fill(NaN);
  if (!keys.length) return out;
  let q = 0;
  for (let f = 0; f < F; f++) {
    while (q + 1 < keys.length && keys[q + 1] <= f) q++;
    if (f <= keys[0]) out[f] = vals[0];
    else if (q + 1 >= keys.length) out[f] = vals[q];
    else { const t = (f - keys[q]) / (keys[q + 1] - keys[q]); out[f] = vals[q] + t * (vals[q + 1] - vals[q]); }
  }
  return out;
}

// ---- one part's tracked points ----
// a part's points: slots j whose pinned id names that part; pos[2 (f K + m)] its m-th point in frame f (NaN: not seen)
function partPoints(fr, from, F, keyOf) {
  const parts = new Map();
  for (let f = 0; f < F; f++) {
    const pts = fr.ov[from + f]?.pts;
    if (!pts) continue;
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j], key = p && keyOf(p[5]);
      if (!key) continue;
      let q = parts.get(key);
      if (!q) parts.set(key, (q = { slots: new Map() }));
      if (!q.slots.has(j)) q.slots.set(j, q.slots.size);
    }
  }
  for (const [key, q] of parts) {
    const K = q.slots.size, pos = new Float64Array(2 * F * K).fill(NaN);
    for (let f = 0; f < F; f++) {
      const pts = fr.ov[from + f]?.pts;
      if (!pts) continue;
      for (const [j, m] of q.slots) {
        const p = pts[j];
        if (p && p[2] && fin(p[0]) && fin(p[1]) && keyOf(p[5]) === key) { pos[2 * (f * K + m)] = p[0]; pos[2 * (f * K + m) + 1] = p[1]; }
      }
    }
    Object.assign(q, { K, pos });
  }
  return parts;
}

// bones.mjs fillRefs: a point not seen on the seed frame gets the median of its inverse-mapped seen positions
function fillRefs(ref, q, F) {
  const miss = []; for (let m = 0; m < q.K; m++) if (!ref[m]) miss.push(m);
  if (!miss.length) return;
  const got = new Map(miss.map((m) => [m, [[], []]]));
  for (let f = 0; f < F; f++) {
    const P = [], Q = [];
    for (let m = 0; m < q.K; m++) { const x = q.pos[2 * (f * q.K + m)]; if (ref[m] && fin(x)) { P.push(ref[m]); Q.push([x, q.pos[2 * (f * q.K + m) + 1]]); } }
    if (P.length < MIN_PTS) continue;
    const T = robustSim(P, Q); if (!T) continue;
    for (const m of miss) {
      const x = q.pos[2 * (f * q.K + m)]; if (!fin(x)) continue;
      const l = unapply(T, [x, q.pos[2 * (f * q.K + m) + 1]]), g = got.get(m);
      g[0].push(l[0]); g[1].push(l[1]);
    }
  }
  for (const [m, g] of got) if (g[0].length) ref[m] = [median(g[0]), median(g[1])];
}

// bones.mjs fitSeg (no membership weights): the bone's similarity from the seed frame in every frame, its conf and the
// share of its points seen; ma / mb the rest ends carried (the pivot solve reads them)
function fitSeg(seg, q, F) {
  const { A, B } = seg.s, dx = B[0] - A[0], dy = B[1] - A[1], D2 = dx * dx + dy * dy || 1e-18, L0 = Math.sqrt(D2);
  const own = seg.mem.length || 1;
  Object.assign(seg, { T: new Array(F).fill(null), conf: new Float64Array(F), seenFrac: new Float64Array(F), ma: new Float64Array(2 * F).fill(NaN), mb: new Float64Array(2 * F).fill(NaN) });
  for (let f = 0; f < F; f++) {
    const P = [], Q = []; let lo = Infinity, hi = -Infinity;
    for (const m of seg.mem) {
      const r = seg.ref[m], x = q.pos[2 * (f * q.K + m)];
      if (!r || !fin(x)) continue;
      P.push(r); Q.push([x, q.pos[2 * (f * q.K + m) + 1]]);
      const t = ((r[0] - A[0]) * dx + (r[1] - A[1]) * dy) / D2; lo = Math.min(lo, t); hi = Math.max(hi, t);
    }
    seg.seenFrac[f] = P.length / own;
    if (P.length < MIN_PTS) continue;
    const T = robustSim(P, Q); if (!T) continue;
    const rel = T.rms / (hyp(T.sc, T.ss) * (L0 || 1e-9));
    seg.T[f] = T;
    seg.conf[f] = Math.sqrt(seg.seenFrac[f]) * Math.min(1, (hi - lo) / SPAN_FULL) / (1 + (rel / RESID_REF) ** 2);
    const a = apply(T, A), b = apply(T, B);
    seg.ma[2 * f] = a[0]; seg.ma[2 * f + 1] = a[1]; seg.mb[2 * f] = b[0]; seg.mb[2 * f + 1] = b[1];
  }
}

// ---- chain.mjs refineJoints: the joint = the seed blended toward the motion pivot by their variances ----
function solve4(A, y) {
  const n = y.length, M = A.map((r, i) => [...r, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-300) return null;
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const at = (arr, f) => [arr[2 * f], arr[2 * f + 1]];
function smoothEnds(S) {
  const F = S.conf.length, ma = new Float64Array(2 * F).fill(NaN), mb = new Float64Array(2 * F).fill(NaN), ok = (f) => S.conf[f] >= BEND_CONF && fin(S.ma[2 * f]);
  for (let f = 0; f < F; f++) {
    if (!ok(f)) continue;
    const s = [0, 0, 0, 0]; let n = 0;
    for (let g = Math.max(0, f - PIVOT_SMOOTH); g <= Math.min(F - 1, f + PIVOT_SMOOTH); g++) if (ok(g)) { s[0] += S.ma[2 * g]; s[1] += S.ma[2 * g + 1]; s[2] += S.mb[2 * g]; s[3] += S.mb[2 * g + 1]; n++; }
    ma[2 * f] = s[0] / n; ma[2 * f + 1] = s[1] / n; mb[2 * f] = s[2] / n; mb[2 * f + 1] = s[3] / n;
  }
  return { ma, mb, conf: S.conf };
}
function pivotRows(P0, C0) {
  const P = smoothEnds(P0), C = smoothEnds(C0), F = P.conf.length, rows = [];
  for (let f = 0; f < F; f++) {
    const pa = at(P.ma, f), pb = at(P.mb, f), ca = at(C.ma, f), cb = at(C.mb, f);
    if (!fin(pa[0]) || !fin(ca[0])) continue;
    const dp = [pb[0] - pa[0], pb[1] - pa[1]], dc = [cb[0] - ca[0], cb[1] - ca[1]];
    rows.push({ w: P.conf[f] * C.conf[f], cols: [[dp[0], dp[1]], [-dp[1], dp[0]], [-dc[0], -dc[1]], [dc[1], -dc[0]]], g: [pa[0] - ca[0], pa[1] - ca[1]], lp: dp[0] ** 2 + dp[1] ** 2, lc: dc[0] ** 2 + dc[1] ** 2 });
  }
  return rows;
}
function pivotSolve(rows, z0) {
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], y = [0, 0, 0, 0];
  let W = 0, Lp2 = 0, Lc2 = 0;
  for (const { w, cols, g, lp, lc } of rows) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) A[i][j] += w * (cols[i][0] * cols[j][0] + cols[i][1] * cols[j][1]);
      y[i] -= w * (cols[i][0] * g[0] + cols[i][1] * g[1]);
    }
    W += w; Lp2 += w * lp; Lc2 += w * lc;
  }
  if (!(W > 0)) return null;
  const A0 = A.map((row, i) => row.map((v, j) => v + (i === j ? 1e-9 * (i < 2 ? Lp2 : Lc2) : 0)));
  const reg = [Lp2, Lp2, Lc2, Lc2].map((L) => PIVOT_PRIOR * Math.max(L, 1e-12 * W));
  for (let i = 0; i < 4; i++) { A[i][i] += reg[i]; y[i] += reg[i] * z0[i]; }
  const z = solve4(A, y);
  return z && { z, A: A0, W, Lp: Math.sqrt(Lp2 / W), Lc: Math.sqrt(Lc2 / W) };
}
function pivotJoint(P0, C0, z0) {
  const rows = pivotRows(P0, C0);
  if (rows.length < 2 * MIN_COMMON) return null;
  const all = pivotSolve(rows, z0); if (!all) return null;
  let r2 = 0;
  for (const { w, cols, g } of rows) for (let c = 0; c < 2; c++) { let e = g[c]; for (let i = 0; i < 4; i++) e += cols[i][c] * all.z[i]; r2 += w * e * e; }
  const e0 = solve4(all.A, [1, 0, 0, 0]), e1 = solve4(all.A, [0, 1, 0, 0]), s2 = r2 / Math.max(1, rows.length / PIVOT_CORR - 4);
  const post = e0 && e1 ? s2 * (e0[0] + e1[1]) * all.Lp ** 2 : Infinity;
  const h = rows.length >> 1, z1 = pivotSolve(rows.slice(0, h), z0), z2 = pivotSolve(rows.slice(h), z0);
  const split = z1 && z2 ? ((z1.z[0] - z2.z[0]) ** 2 + (z1.z[1] - z2.z[1]) ** 2) * all.Lp ** 2 / 4 : Infinity;
  return { z: all.z, L: all.Lc, var: Math.max(post, split) };
}
function refineJoints(body, segOf) {
  for (const j of body.joints) {
    if (j.kind === 'bridge') continue;
    const P = segOf.get(j.parent), C = segOf.get(j.child), Pa = j.parent.s, Ca = j.child.s;
    const zs = [...toLocal(j.X, Pa.A, Pa.B), ...toLocal(j.X, Ca.A, Ca.B)], piv = pivotJoint(P, C, zs);
    const sv = (SEED_SIGMA * (piv?.L || 0)) ** 2, w = piv ? sv / (sv + piv.var) : 0;
    const z = zs.map((v, i) => (piv ? w * piv.z[i] + (1 - w) * v : v));
    Object.assign(j, { pivotWeight: w, X: fromLocal(z[0], z[1], Pa.A, Pa.B), Xc: fromLocal(z[2], z[3], Ca.A, Ca.B) });
  }
}

// ---- the carry: a bone without its own fit on a frame, from its chain neighbors ----
// both joints known: the similarity putting its two rest joints on them; when they coincide, a neighbor's transform with the
// relative rotation and scale of the frames where both were fitted (held past the ends), turning about the shared joint
const angOf = (T) => Math.atan2(T.ss, T.sc);
function relOf(cache, b, n, sb, sn, F) {
  const k = `${b.id}|${n.id}`;
  let r = cache.get(k);
  if (r) return r;
  const keys = [], th = [], sc = [];
  for (let f = 0; f < F; f++) {
    const Tb = sb.T[f], Tn = sn.T[f];
    if (!Tb || !Tn) continue;
    let a = angOf(Tb) - angOf(Tn);
    if (th.length) a -= 2 * Math.PI * Math.round((a - th[th.length - 1]) / (2 * Math.PI));
    keys.push(f); th.push(a); sc.push(hyp(Tb.sc, Tb.ss) / hyp(Tn.sc, Tn.ss));
  }
  r = keys.length ? { th: interp(keys, th, F), sc: interp(keys, sc, F) } : null;
  cache.set(k, r);
  return r;
}
// T_n then the rotation th, scale s about the joint (Xb in the bone's rest frame, Xn in the neighbor's)
function aboutJoint(Tn, th, s, Xb, Xn) {
  const R = { sc: s * Math.cos(th), ss: s * Math.sin(th), tx: 0, ty: 0 }, r = apply(R, Xb);
  R.tx = Xn[0] - r[0]; R.ty = Xn[1] - r[1];
  return compose(Tn, R);
}

function topo(bones) {
  const kids = new Map(bones.map((b) => [b.id, []])), out = [];
  for (const b of bones) if (b.parent && kids.has(b.parent.id)) kids.get(b.parent.id).push(b);
  const walk = (b) => { out.push(b); kids.get(b.id).forEach(walk); };
  bones.filter((b) => !b.parent || !kids.has(b.parent.id)).forEach(walk);
  return out;
}

/**
 * The seed skeleton through a tracked shot. regions: the seed frame's painted parts ({who, part, side, mask}, skeleton.js);
 * fr: the run's frames ({t, ov: [{pts: [[x, y, seen, group, part, pinned id, ...]]}]}); frames from .. to - 1 are the
 * shot, seed (an index in it) the painted frame; nameOf(pinned id) -> the group name its points belong to.
 * template: {who: {len}} (skeleton.js poolTemplates per character, pooled over the project's shots) | null: this shot pooled
 * with the prior. -> {seed: fitSkeleton(regions), from, to, seedIdx, frames: [fits | null] per frame of the shot, lens ({who:
 * {key: [len]}}: this shot's confident lengths, what a pool over shots reads), rests ({who: {key: frame heights}}, constant over
 * the shot), aspect, ms}; fits as fitSkeleton's. A run whose points carry no pinned ids: every frame null.
 */
export function fitShot({ regions, fr, from, to, seed, nameOf, template = null }) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const F = Math.max(0, to - from), seedOut = fitSkeleton(regions, template), frames = new Array(F).fill(null), lens = {}, rests = {};
  let aspect = 1;
  const done = () => ({ seed: seedOut, from, to, seedIdx: seed, frames, lens, rests, aspect, ms: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0 });
  if (!F || !(seed >= from && seed < to)) return done();
  const keys = new Map();
  const keyOf = (id) => {
    if (!Number.isInteger(id) || id < 1) return null;
    let k = keys.get(id);
    if (k === undefined) { const n = nameOf(id), s = n ? splitName(n) : null; k = s?.who ? `${s.who}_${s.part}${s.side ? '_' + s.side : ''}` : null; keys.set(id, k); }
    return k;
  };
  const parts = partPoints(fr, from, F, keyOf);
  if (!parts.size) return done();
  const bodies = seedBodies(regions), W = bodies[0]?.W || 1, H = bodies[0]?.H || 1, sf = seed - from;
  for (const q of parts.values()) for (let k = 0; k < q.pos.length; k += 2) { q.pos[k] *= W; q.pos[k + 1] *= H; }

  const all = [];
  for (const { who, body } of bodies) {
    const segOf = new Map(), bySrc = new Map();
    for (const b of body.bones) { if (!bySrc.has(b.m.src)) bySrc.set(b.m.src, []); bySrc.get(b.m.src).push(b); }
    for (const [src, bs] of bySrc) {
      const q = parts.get(src), ref = q ? Array.from({ length: q.K }, (_, m) => { const x = q.pos[2 * (sf * q.K + m)]; return fin(x) ? [x, q.pos[2 * (sf * q.K + m) + 1]] : null; }) : [];
      if (q) fillRefs(ref, q, F);
      const mem = bs.map(() => []);
      // a torso's two bones split its points by the nearer half (bones.mjs splits at the median along the axis)
      if (q) for (let m = 0; m < q.K; m++) {
        let best = 0;
        if (ref[m] && bs.length > 1) best = bs.reduce((bi, b, i) => (segNear(ref[m], b.s.A, b.s.B)[0] < segNear(ref[m], bs[bi].s.A, bs[bi].s.B)[0] ? i : bi), 0);
        mem[best].push(m);
      }
      bs.forEach((b, i) => {
        const seg = { s: b.s, mem: mem[i], ref };
        if (q) fitSeg(seg, q, F);
        else Object.assign(seg, { T: new Array(F).fill(null), conf: new Float64Array(F), seenFrac: new Float64Array(F), ma: new Float64Array(2 * F).fill(NaN), mb: new Float64Array(2 * F).fill(NaN) });
        segOf.set(b, seg);
      });
    }
    refineJoints(body, segOf);
    reseat(body);
    all.push({ who, body, segOf });
  }

  for (const { who, body, segOf } of all) {
    const order = topo(body.bones), pj = new Map(), cj = new Map(), cache = new Map(), lastFit = new Map();
    // another character's tracked group over q (mask px) at frame f: the hull of its seen points there
    const hulls = new Map();
    const under = (f, q) => {
      for (const [key, g] of parts) {
        if (key.startsWith(who + '_')) continue;
        const k = `${key}|${f}`;
        if (!hulls.has(k)) { const ps = []; for (let m = 0; m < g.K; m++) { const x = g.pos[2 * (f * g.K + m)]; if (fin(x)) ps.push([x, g.pos[2 * (f * g.K + m) + 1]]); } hulls.set(k, ps.length >= 3 ? hull(ps) : []); }
        if (inHull(hulls.get(k), q)) return true;
      }
      return false;
    };
    for (const j of body.joints) { if (j.kind === 'bridge') continue; pj.set(j.child, j); if (!cj.has(j.parent)) cj.set(j.parent, []); cj.get(j.parent).push(j); }
    for (let f = 0; f < F; f++) {
      if (f === sf) continue;
      const st = new Map();   // bone -> {T, conf, inferred}
      for (const b of order) {
        const s = segOf.get(b);
        if (s.T[f]) { st.set(b, { T: s.T[f], conf: s.conf[f], inferred: s.seenFrac[f] < SEEN_FRAC }); continue; }
        const jp = pj.get(b), p = jp && st.get(jp.parent);
        const pe = p ? p.conf * (jp.kind === 'loose' ? 0.5 : 1) : 0;
        let kid = null, ce = 0;
        for (const k of cj.get(b) || []) { const c = segOf.get(k.child); if (!c.T[f]) continue; const e = c.conf[f] * (k.kind === 'loose' ? 0.5 : 1); if (e > ce) { ce = e; kid = k; } }
        if (!pe || !ce) {
          // the parent's joint and the child's part both known now, else the chain ends here; except a leaf whose points went while its
          // place (carried from the parent) is under another character's group: kept, hidden, for CARRY_MS since its own last fit
          if (!pe || (cj.get(b) || []).length) continue;
          let lf = lastFit.get(b);
          if (!lf) { lf = new Float64Array(F); for (let g = 0, l = -Infinity; g < F; g++) { if (s.T[g]) l = fr.t[from + g]; lf[g] = l; } lastFit.set(b, lf); }
          const conf = CONF_ONE * pe * Math.exp(-(fr.t[from + f] - lf[f]) / CARRY_MS), r = conf >= CONF_FLOOR && relOf(cache, b, jp.parent, s, segOf.get(jp.parent), F);
          if (!r) continue;
          const T = aboutJoint(p.T, r.th[f], r.sc[f], jp.Xc, jp.X), A = apply(T, b.s.A), B = apply(T, b.s.B);
          if (under(f, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2])) st.set(b, { T, conf, inferred: true });
          continue;
        }
        const conf = CONF_BOTH * Math.min(pe, ce);
        if (conf < CONF_FLOOR) continue;
        let T = null;
        if (pe && ce && dist(jp.Xc, kid.X) > 1e-6) T = simFit([jp.Xc, kid.X], [apply(p.T, jp.X), apply(segOf.get(kid.child).T[f], kid.Xc)]);
        if (!T && pe >= ce) { const r = relOf(cache, b, jp.parent, s, segOf.get(jp.parent), F); if (r) T = aboutJoint(p.T, r.th[f], r.sc[f], jp.Xc, jp.X); }
        if (!T && ce) { const c = segOf.get(kid.child), r = relOf(cache, b, kid.child, s, c, F); if (r) T = aboutJoint(c.T[f], r.th[f], r.sc[f], kid.X, kid.Xc); }
        if (T) st.set(b, { T, conf, inferred: true });
      }
      if (!st.size) continue;
      const fit = { who, ...layout(body, W, H, (b) => st.get(b) || null) };
      if (fit.joints.length) (frames[f] ||= []).push(fit);
    }
  }
  // rest lengths: this shot's evidence on the caller's pooled template, else on this shot pooled with the prior
  aspect = W / H;
  for (const { who } of all) {
    const L = {}, s0 = seedOut.find((g) => g.who === who);
    if (s0) lensOf(s0, aspect, L);
    for (const fits of frames) { const g = fits?.find((x) => x.who === who); if (g) lensOf(g, aspect, L); }
    lens[who] = L;
    rests[who] = restsFor(L, template?.[who]?.len || poolTemplates([measureShot(L)]).len);
  }
  for (let i = 0; i < seedOut.length; i++) if (rests[seedOut[i].who]) seedOut[i] = dress(seedOut[i], rests[seedOut[i].who], aspect);
  for (const fits of frames) if (fits) for (let i = 0; i < fits.length; i++) fits[i] = dress(fits[i], rests[fits[i].who], aspect);
  return done();
}

/** The fits drawn on run frame i of a shot (fitShot's result): the seed fit on the painted frame. */
export const shotFrame = (shot, i) => (!shot ? null : i === shot.seedIdx ? shot.seed : i >= shot.from && i < shot.to ? shot.frames[i - shot.from] : null);

// ---- memo and the layer's lookup ----
const seedMemo = new WeakMap();   // the take's first group -> {paint, slack, w, h, t, groups, regions, fit}
function seedOf(paint, slack, size) {
  let c = seedMemo.get(paint[0]);
  if (c && c.slack === slack && c.w === size.w && c.h === size.h && same(c.paint, paint)) return c;
  // the painted frame most of the take's groups sit on (ties: the earliest)
  let t = NaN, n = 0;
  for (const g of paint) {
    const k = paint.filter((h) => Math.abs(h.t_ms - g.t_ms) <= slack).length;
    if (k > n || (k === n && g.t_ms < t)) { n = k; t = g.t_ms; }
  }
  const groups = paint.filter((g) => Math.abs(g.t_ms - t) <= slack), regions = groups.map((g) => ({ ...splitName(g.name), name: g.name, mask: maskOf(g, size) }));
  c = { paint, slack, w: size.w, h: size.h, t, groups, regions, fit: null };
  seedMemo.set(paint[0], c);
  return c;
}
const shotMemo = new WeakMap();   // run frames -> Map(from -> {deps, v})
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }

/**
 * What the skeleton layer shows at t. paint: the take's painted groups ([{name, poly | mask, t_ms}]); slack: ms within
 * which a frame is the painted one; size: the mask size; pick: the run frame at t ({run, fr, i, tMin, tMax}) | null;
 * take: [t0, t1) of the take; names: the run's pinned group names by id - 1.
 * -> {fits} | {later} (later(): runs the shot's fit; call it off the draw path) | null. The shot's fit is memoized on the
 * run's frames, the shot's range, the painted groups, the size and the names; once fitted it also draws the painted frame.
 * Rest lengths pool over every shot of the run fitted so far (poolTemplates per character); each shot solves its own scale.
 */
export function skeletonLayer({ paint, t, slack, size, pick = null, take = null, names = null }) {
  if (!paint?.length) return null;
  const s = seedOf(paint, slack, size), onSeed = Math.abs(t - s.t) <= slack;
  const still = () => (onSeed ? { fits: (s.fit ||= fitSkeleton(s.regions)) } : null);
  const fr = pick?.fr;
  if (!fr?.t?.length || !pick.run) return still();
  const lo = Math.max(pick.tMin, take ? take[0] : -Infinity), hi = Math.min(pick.tMax, take ? take[1] : Infinity);
  if (!(s.t >= lo && s.t < hi)) return still();
  const from = lowerBound(fr.t, lo), to = lowerBound(fr.t, hi);
  let seed = -1;
  for (let i = Math.max(from, lowerBound(fr.t, s.t) - 1); i < Math.min(to, lowerBound(fr.t, s.t) + 1); i++) if (seed < 0 || Math.abs(fr.t[i] - s.t) < Math.abs(fr.t[seed] - s.t)) seed = i;
  if (seed < 0 || Math.abs(fr.t[seed] - s.t) > 2 * slack) return still();
  const deps = [s.regions, to, seed, names];
  let m = shotMemo.get(fr);
  if (!m) shotMemo.set(fr, (m = new Map()));
  const c = m.get(from);
  if (c && same(c.deps, deps)) return c.v ? { fits: pooledFrame(m, c, pick.i) } : still();
  if (onSeed) return still();
  return {
    later: () => {
      const d = m.get(from);
      if (d && same(d.deps, deps)) return;
      let v = null;   // a fit that throws is remembered as nothing drawn, never retried per frame
      try { v = fitShot({ regions: s.regions, fr, from, to, seed, nameOf: (id) => names?.[id - 1] || '' }); } catch (e) { console.warn('skeleton fit', e); }
      m.set(from, { deps, v });
      m.gen = (m.gen || 0) + 1;
    },
  };
}
// frame i of memo entry c, dressed with the rests pooled over the run's fitted shots (m); one dressed object per frame per pool
function pooledFrame(m, c, i) {
  if (c.gen !== m.gen) {
    c.gen = m.gen; c.memo = new Map(); c.rests = null;
    const shots = [...m.values()].map((e) => e.v).filter((v) => v?.lens);
    if (shots.length > 1) c.rests = Object.fromEntries(Object.entries(c.v.lens || {}).map(([who, L]) => [who, restsFor(L, poolTemplates(shots.filter((v) => v.lens[who]).map((v) => measureShot(v.lens[who]))).len)]));
  }
  if (!c.rests) return shotFrame(c.v, i);
  if (!c.memo.has(i)) c.memo.set(i, shotFrame(c.v, i)?.map((f) => (c.rests[f.who] ? dress(f, c.rests[f.who], c.v.aspect) : f)) ?? null);
  return c.memo.get(i);
}
