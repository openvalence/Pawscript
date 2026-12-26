// stim.js -- the Stroker's stimulation number, read off the solved contact (softbody.js), and the runs that make it: a script
// solved in chunks (any order, any thread, always the same numbers), the totals over a range, the number against speed. Pure.
//
// THE NUMBER (one definition, everything shown is made of it). The rod is divided in 1 mm stations; each step the contact's
// pressure p (kPa), shear q (kPa) and slip speed v (mm/s) are spread over the stations they touch (KERNEL mm: a fingertip-scale
// receptive field, not a point). Three readings per station:
//   steady    |traction| = sqrt(p^2 + q^2)            how hard it is held, shear while it sticks included; a closed end's suction too
//   rubbing   p |v|                                   pressure times slip speed (the friction power without its coefficient)
//   catching  |d/dt (p, q)| behind a band filter      how fast the push changes as the wall and each ridge pass or let go: ridge
//             spacing divided by speed sets its rate. Two poles at BAND = 50 Hz: rises with the rate up to there, falls above.
// Zone Z at time t:  S_Z = w_Z * sum over its stations of (a steady / REF.steady + b rubbing / REF.rub + c catching / REF.catch) dA / AREF,
// w_Z the zone's sensitivity (the user's), a, b, c the feel weights (settings; default 0.15, 0.35, 0.5). Shown x 100: 100 is about
// the long closed sleeve on the default rod at one full stroke a second.
// WHY THESE WEIGHTS: slowly adapting fibers follow held pressure, rapidly adapting ones answer change and go silent on a hold
// (Johnson 2001, Curr. Opin. Neurobiol. 11:455; Johansson & Vallbo's four classes): RA1 are most sensitive near 30-40 Hz, Pacinian
// at 200-300 Hz, SA1 below ~5 Hz. The corpuscles particular to this skin (Krause) are rapidly adapting, tuned to light
// dynamic touch and 40-80 Hz vibration (Qi et al. 2024, Nature 630:926; in mice). So change counts most, sliding next, a hold a
// little; 50 Hz sits between the two bands (rates past ~100 Hz are also beyond what a 5 ms step resolves).
// IT IS A MODEL, for comparing scripts, speeds and sleeves on one body. It is not a measurement of sensation.
import { SoftSleeve, Rod, DT, MOVE, SUBMAX, SPARE } from './softbody.js';
import { SkinLayer, hasSkin } from './skin.js';
import { ZONES, REGIONS, zoneOf, rodProfile, driveAt, padPress, seated, lowerIdx, caseInner, entranceOf, EMIN, GRIP_KPA } from './stroker.js';

export const BAND = 50, KERNEL = 3;
export const REF = Object.freeze({ steady: 10, rub: 1500, catch: 300 }), AREF = 5000;
export const FEEL = Object.freeze(['steady', 'rub', 'catch']);
export const FEEL_DEFAULT = Object.freeze({ steady: 0.15, rub: 0.35, catch: 0.5 });
const NZ = ZONES.length, NF = 3;
/** Per frame or bucket: NZ x NF readings (over REF and AREF, unweighted), then per zone mean pressure, peak pressure (kPa), slip (mm/s). */
export const ROW = NZ * NF + NZ * 3;

const STEEP = 3.6;   // mm from the corona down into the tuck
/** Everything a solve depends on -> {soft, rod, zone, dA, geo}. s: {body, sleeve, rig, soft, tau, lube, grip 0..1, vent, res}. */
export function setupOf(s, opts = {}) {
  const pen = rodProfile(s.body), rp = pen.profile.map((p) => p[1]), L = pen.length_mm, rod = new Rod(rp, L), n = rp.length, sl = s.sleeve;
  const zone = Uint8Array.from(rp, (_, i) => ZONES.indexOf(zoneOf(i, s.body))), dA = Float64Array.from(rp, (r, i) => 2 * Math.PI * Math.max(r, 0.6) * Math.hypot(1, Math.min(3, Math.abs((rp[Math.min(n - 1, i + 1)] - rp[Math.max(0, i - 1)]) / 2))));
  const env = { soft: sl.soft, tau: s.tau ?? 60, lube: s.lube ?? 0.7, vent: s.vent ?? 0.3, grip: sl.caseMm ? 0 : (s.grip || 0) * GRIP_KPA, hold: sl.caseMm ? { kind: 'case', inner: (x) => caseInner(sl, x) } : { kind: 'hand' } };
  const geo = { body: s.body, sleeve: sl, L }, area = new Float64Array(NZ);
  for (let i = 0; i <= L; i++) area[zone[i]] += dA[i];
  const soft = new SoftSleeve(sl, rod, env, { res: s.res || 1, ...opts, skin: hasSkin(pen.body) ? new SkinLayer(pen.body, pen) : null });
  if (pen.step > STEEP) { soft.maxIt = 16; soft.halves = 3; }   // (the wall snapping over a high back edge: until it settles; test/stroker-anatomy.test.mjs)
  return { geo, rod, zone, dA, area, n, L, rig: s.rig, soft };
}

/** The readings' running state: the traction per station and its band filter. */
class Skin {
  constructor(su) { this.su = su; const n = su.n; for (const k of ['p', 'q', 'r', 'p1', 'p2', 'q1', 'q2', 'ct']) this[k] = new Float64Array(n); this.live = false; }
  /** After a solver step of ms: spread its contact over the stations, filter, and add dt-weighted readings to row (ROW). */
  read(st, ms, row, weight) {
    const { soft: S, n, L, zone, dA, area } = this.su, { p, q, r, p1, p2, q1, q2 } = this, dt = ms / 1000;
    p.fill(0); q.fill(0); r.fill(0);
    for (let i = 0; i < S.nq; i++) {
      const pi = S.qp[i]; if (!(pi > 0)) continue;
      const s = L - S.qz[i], F = pi * S.qA[i], k0 = Math.max(0, Math.ceil(s - KERNEL)), k1 = Math.min(n - 1, Math.floor(s + KERNEL));
      let W = 0; for (let k = k0; k <= k1; k++) { const u = (k - s) / KERNEL; W += (1 - u * u) ** 2; }
      if (!(W > 0)) continue;
      const g = F / W, qt = S.qt[i] / pi, v = Math.abs(S.qs[i]);
      for (let k = k0; k <= k1; k++) { const u = (k - s) / KERNEL, a = (g * (1 - u * u) ** 2) / dA[k]; p[k] += a; q[k] += a * qt; r[k] += a * v; }
    }
    if (st.air && S.seal >= 0) { const ze = L - st.x[2 * S.seal * S.mesh.m + 1], a = Math.abs(st.air); for (let k = 0; k < Math.min(n, ze); k++) p[k] += a; }
    if (!this.live) { p1.set(p); p2.set(p); q1.set(q); q2.set(q); this.live = true; }
    const c = dt * 2 * Math.PI * BAND, k = c / (1 + c), o = NZ * NF;
    const mean = this.mean ||= new Float64Array(NZ), peak = this.peak ||= new Float64Array(NZ), slip = this.slip ||= new Float64Array(NZ);
    mean.fill(0); peak.fill(0); slip.fill(0);
    for (let i = 0; i < n; i++) {
      p1[i] += k * (p[i] - p1[i]); const dp = k * (p1[i] - p2[i]); p2[i] += dp;
      q1[i] += k * (q[i] - q1[i]); const dq = k * (q1[i] - q2[i]); q2[i] += dq;
      const z = zone[i], a = (dA[i] / AREF) * weight, j = z * NF;
      row[j] += (Math.sqrt(p[i] * p[i] + q[i] * q[i]) / REF.steady) * a; row[j + 1] += (r[i] / REF.rub) * a; row[j + 2] += (Math.sqrt(dp * dp + dq * dq) / dt / REF.catch) * a;
      if (i <= L) { mean[z] += p[i] * dA[i]; if (p[i] > peak[z]) peak[z] = p[i]; slip[z] += r[i] * dA[i]; }
    }
    for (let z = 0; z < NZ; z++) { row[o + z] += (mean[z] / area[z]) * weight; row[o + NZ + z] = Math.max(row[o + NZ + z], peak[z]); row[o + 2 * NZ + z] += (mean[z] > 0 ? slip[z] / mean[z] : 0) * weight; }
  }
}

// ---- a stretch of the script ----
export const FRAME = 20, BUCKET = 50, LEAD = 200;   // ms: a section kept for the view, a bucket of the totals, the fade into the next chunk
export const CHUNK = 4000, WARM = 700, WARM_MAX = 4000, TRAVEL = 25, STILL = 1000, LOST = 10, AGAIN = 100, ROUGH = 0.5;
/** When to start so that the state at t has forgotten it: WARM ms before, or further back until the drive has moved TRAVEL mm (what
 *  the wall still holds after a stop is from the last stroke), at most WARM_MAX. A function of the script and the window only. */
export function warmStart(sc, t, rig) {
  let a = t - WARM, h = { j: lowerIdx(sc, t) }, go = 0, e = driveAt(sc, t, rig, EMIN, h);
  for (let u = t; u > t - WARM_MAX; u -= 20) { const x = driveAt(sc, u, rig, EMIN, h); go += Math.abs(x - e); e = x; if (go >= TRAVEL) { a = Math.min(a, u); break; } }
  if (go > 0 && go < TRAVEL) a = Math.min(a, t - WARM_MAX);
  return Math.floor(a / DT) * DT;
}

/** A run over [from, to) ms of the script: start(), then next() per DT. The numbers depend on the setup, the script and `from` only. */
export class Run {
  constructor(su, sc, from) {
    this.su = su; this.sc = sc; this.h = { j: lowerIdx(sc, from) }; this.t = from; this.skin = new Skin(su); this.still = this.lost = this.reseats = 0; this.spare = SPARE.most; this.again = from;
    this.d = driveAt(sc, from, su.rig, EMIN, this.h);
    this.#plate(this.d);
    this.st = su.soft.state(seated(su.geo, this.d));
  }
  #plate(d) { this.su.soft.env.plate = -padPress(this.su.geo, d).c; }
  /** One DT; row: the readings added to (time-weighted by share), or null while warming up. */
  next(row = this.none ||= new Float64Array(ROW), share = 1) {
    const { su, sc, st } = this, t1 = this.t + DT, d1 = driveAt(sc, t1, su.rig, EMIN, this.h), move = Math.abs(d1 - this.d);
    this.still = move < 1e-6 ? this.still + DT : 0;
    // (a drive that has stood for STILL ms: the wall rests; nothing left to solve)
    su.soft.spare = this.spare;   // (its own: a seek may be solved in between, on the same sleeve)
    const n = this.still > STILL ? 0 : Math.min(SUBMAX, Math.max(1, Math.ceil(move / MOVE)));
    // (a step left ROUGH mm from settled with nothing to spare jumps: the jump is not read as a catch)
    for (let i = 1; i <= n; i++) { const d = this.d + ((d1 - this.d) * i) / n; this.#plate(d); su.soft.step(st, seated(su.geo, d), DT / n); if (su.soft.spare <= 0 && su.soft.left > ROUGH) this.skin.live = false; this.skin.read(st, DT / n, row, share / n); }
    if (!n) { st.v.fill(0); st.av?.fill(0); this.skin.read(st, DT, row, share); }
    this.d = d1; this.t = t1; this.spare = Math.min(SPARE.most, su.soft.spare + SPARE.ms * DT);
    // paw-r41yo: a wall astray for LOST ms (a narrow sleeve that crumples before a thick rod) is put back on where it is held, as a
    // hand would, at most every AGAIN ms; the readings start anew there, so putting it back is not felt
    this.lost = su.soft.astray(st) ? this.lost + DT : 0;
    if (this.lost >= LOST && t1 >= this.again) { this.st = su.soft.state(seated(su.geo, d1)); this.skin.live = false; this.lost = 0; this.again = t1 + AGAIN; this.reseats++; }
    return this.st;
  }
}

/** A section as it is kept: nodes as Int16 (1/100 mm; z less the drive), per column the wall's pressure (0.25 kPa) -> written at o. */
const packAt = (S, st, d, X, P, f) => {
  const nd = S.nd, nc = S.mesh.nc, o = f * nd;
  for (let i = 0; i < nd; i += 2) { X[o + i] = st.x[i] * 100; X[o + i + 1] = Math.max(-32000, Math.min(32000, (st.x[i + 1] - d) * 100)); }
  for (let i = 0; i < nc; i++) { const a = i ? S.qp[2 * i - 1] : S.qp[0], b = i < nc - 1 ? S.qp[2 * i] : a; P[f * nc + i] = Math.min(255, (a + b) * 2); }
};

/**
 * Chunk k of the script ([k CHUNK, (k + 1) CHUNK) ms), solved from its own warm start: so chunks can be made in any order and
 * on any thread, and playback, a seek and the totals show one and the same solution. What a warm start cannot know: a ridge
 * hooked over the end sits one way or the other until it next lets go (the wall remembers which); so the sections begin
 * LEAD ms early and the view fades from one chunk to the next (sectionAt).
 * -> {k, row: Float32Array (buckets x ROW), frames?: {t0, n, X, P, drive, air, rows}}
 */
export function* solveChunk(su, sc, k, { frames = true, slice = 40 } = {}) {
  const a = k * CHUNK, nb = CHUNK / BUCKET, lead = LEAD / FRAME, nf = CHUNK / FRAME + lead + 1, S = su.soft, row = new Float32Array(nb * ROW), run = new Run(su, sc, warmStart(sc, a - LEAD, su.rig)), acc = new Float64Array(ROW), fr = new Float64Array(ROW);
  let n = 0;
  while (run.t < a - LEAD) { run.next(); if (++n % slice === 0) yield; }
  const F = frames ? { t0: a - LEAD, n: nf, X: new Int16Array(nf * S.nd), P: new Uint8Array(nf * S.mesh.nc), drive: new Float32Array(nf), air: new Float32Array(nf), rows: new Float32Array(nf * ROW), ...(S.skin ? { A: new Float32Array(nf * S.skin.r) } : {}) } : null;
  const keep = (i) => { packAt(S, run.st, run.d, F.X, F.P, i); F.drive[i] = run.d; F.air[i] = run.st.air; if (F.A) F.A.set(run.st.a, i * S.skin.r); };
  if (F) keep(0);
  const per = BUCKET / DT, pf = FRAME / DT, f0 = LEAD / DT;
  for (let i = -f0; i < CHUNK / DT; i++) {
    fr.fill(0);
    run.next(fr);
    if (F && (i + f0 + 1) % pf === 0) { const f = (i + f0 + 1) / pf; keep(f); F.rows.set(fr, f * ROW); if (f === 1) F.rows.set(fr, 0); }
    if (++n % slice === 0) yield;
    if (i < 0) continue;
    for (let j = 0; j < ROW; j++) { const pk = j >= NZ * NF + NZ && j < NZ * NF + 2 * NZ; acc[j] = pk ? Math.max(acc[j], fr[j]) : acc[j] + fr[j] / per; }
    if ((i + 1) % per === 0) { row.set(acc, ((i + 1) / per - 1) * ROW); acc.fill(0); }
  }
  return { k, row, frames: F };
}
const drain = (it) => { let r = it.next(); while (!r.done) r = it.next(); return r.value; };
export const chunkOf = (su, sc, k, o) => drain(solveChunk(su, sc, k, o));

/** The state at one moment alone (a seek outside the solved chunks): from its own warm start. -> frames of one section. */
export function* solveMoment(su, sc, t, { slice = 40 } = {}) {
  const tg = Math.floor(t / DT) * DT, run = new Run(su, sc, warmStart(sc, tg, su.rig)), S = su.soft, rows = new Float64Array(ROW);
  let n = 0;
  while (run.t < tg) { rows.fill(0); run.next(rows); if (++n % slice === 0) yield; }
  return one(S, run.st, run.d, tg, rows);
}
const one = (S, st, d, t0, rows) => { const F = { t0, n: 1, X: new Int16Array(S.nd), P: new Uint8Array(S.mesh.nc), drive: Float32Array.of(d), air: Float32Array.of(st.air), rows: Float32Array.from(rows), ...(S.skin ? { A: Float32Array.from(st.a) } : {}) }; packAt(S, st, d, F.X, F.P, 0); return F; };
export const momentOf = (su, sc, t) => drain(solveMoment(su, sc, t));
/** The sleeve at rest where the drive is at t (a few ms: what a dragged handle or a far seek shows until the solved state lands). */
export function restOf(su, sc, t) {
  const run = new Run(su, sc, t), rows = new Float64Array(ROW), S = su.soft;
  S.step(run.st, run.st.e, 200); run.skin.read(run.st, 200, rows, 1);
  return one(S, run.st, run.d, t, rows);
}

/** Section at t from a chunk's (or a moment's) frames, linear between two, into out {X: Float32Array (mm), P (kPa), drive, air, rows}. */
export function sectionAt(F, t, out = {}) {
  const u = Math.min(F.n - 1, Math.max(0, (t - F.t0) / FRAME)), i = Math.min(Math.max(0, F.n - 2), Math.floor(u)), f = u - i, g = 1 - f, nd = F.X.length / F.n, nc = F.P.length / F.n, b = F.n > 1 ? 1 : 0;
  if (out.X?.length !== nd) { out.X = new Float32Array(nd); out.P = new Float32Array(nc); out.rows = new Float32Array(ROW); }
  for (let k = 0, p = i * nd, q = p + b * nd; k < nd; k++) out.X[k] = (F.X[p + k] * g + F.X[q + k] * f) / 100;
  for (let k = 0, p = i * nc, q = p + b * nc; k < nc; k++) out.P[k] = (F.P[p + k] * g + F.P[q + k] * f) / 4;
  for (let k = 0, p = i * ROW, q = p + b * ROW; k < ROW; k++) out.rows[k] = F.rows[p + k] * g + F.rows[q + k] * f;
  if (F.A) { const r = F.A.length / F.n, p = i * r, q = p + b * r; if (out.A?.length !== r) out.A = new Float32Array(r); for (let k = 0; k < r; k++) out.A[k] = F.A[p + k] * g + F.A[q + k] * f; } else out.A = null;   // the skin's place
  out.drive = F.drive[i] * g + F.drive[i + b] * f; out.air = F.air[i] * g + F.air[i + b] * f;
  return out;
}
/** a faded toward b by f (both sectionAt results), into a. */
export function fadeTo(a, b, f) { for (const k of a.A && b.A ? ['X', 'P', 'rows', 'A'] : ['X', 'P', 'rows']) for (let i = 0; i < a[k].length; i++) a[k][i] += (b[k][i] - a[k][i]) * f; a.air += (b.air - a.air) * f; return a; }

/** The script's span in chunks: {k0, n} (chunk numbers are absolute: k covers k CHUNK .. (k + 1) CHUNK ms). */
export function spanOf(sc) { if (!sc?.length) return { k0: 0, n: 0 }; const k0 = Math.floor(sc[0].at / CHUNK); return { k0, n: Math.floor((sc[sc.length - 1].at + 500) / CHUNK) + 1 - k0 }; }
/** The points chunk k depends on (its warm start's reach and one past each side). */
export function pointsOf(sc, k) { const a = Math.max(0, lowerIdx(sc, k * CHUNK - LEAD - WARM_MAX - STILL) - 1); let b = lowerIdx(sc, (k + 1) * CHUNK); return sc.slice(a, Math.min(sc.length, b + 3)); }
/** An empty result for a script: rows per bucket, which chunks are in. */
export const emptyResult = (sc) => { const { k0, n } = spanOf(sc); return { k0, t0: k0 * CHUNK, n, bucket: BUCKET, rows: new Float32Array(n * (CHUNK / BUCKET) * ROW), done: new Uint8Array(n), left: n }; };
export function putChunk(res, k, row) { const i = k - res.k0; if (i < 0 || i >= res.n) return res; res.rows.set(row, i * (CHUNK / BUCKET) * ROW); if (!res.done[i]) { res.done[i] = 1; res.left--; } return res; }
/** The whole script at once (tests). */
export function solveAll(su, sc) { const res = emptyResult(sc); for (let i = 0; i < res.n; i++) putChunk(res, res.k0 + i, chunkOf(su, pointsOf(sc, res.k0 + i), res.k0 + i, { frames: false }).row); return res; }

const wOf = (weights, feel) => { const f = FEEL.map((k) => Math.max(0, +(feel?.[k] ?? FEEL_DEFAULT[k]) || 0)); return ZONES.map((z) => f.map((x) => x * Math.min(2, Math.max(0, +(weights?.[z] ?? 1) || 0)))); };
/** S per zone and feel of a row at offset o: [[steady, rub, catch] per zone], weighted. */
export function numberOf(rows, o, weights, feel) { const w = wOf(weights, feel); return w.map((f, z) => f.map((x, i) => x * rows[o + z * NF + i])); }

/** Per zone numbers as the two regions': [glans, shaft]. */
export const regionsOf = (z) => REGIONS.map((r) => r.zones.reduce((a, i) => a + z[i], 0));
/** The more stimulated region of per-zone numbers: {i (into REGIONS), share (its share of both), even (under 2 % apart)}, or null (nothing). */
export function mostOf(z) { const [g, s] = regionsOf(z), all = g + s; return all > 0 ? { i: g >= s ? 0 : 1, share: Math.max(g, s) / all, even: Math.abs(g - s) < 0.02 * all } : null; }

/** Per bucket, how much more the glans gets than the shaft (negative: the shaft more; NaN: not solved yet) -> {t0, bucket, v}. */
export function leadOf(res, weights, feel) {
  const w = wOf(weights, feel), per = CHUNK / BUCKET, v = new Float32Array(res.n * per), sign = [1, -1, -1, 1];
  for (let i = 0, o = 0; i < v.length; i++, o += ROW) {
    if (!res.done[Math.floor(i / per)]) { v[i] = NaN; continue; }
    for (let z = 0; z < NZ; z++) for (let f = 0; f < NF; f++) v[i] += sign[z] * w[z][f] * res.rows[o + z * NF + f];
  }
  return { t0: res.t0, bucket: BUCKET, v };
}

/** Turns of the drive over a script: [t0, t1] per stroke (moves under 1 mm belong to the stroke they are in). */
export function strokesOf(sc, rig) {
  const out = []; if (!sc?.length) return out;
  const mm = (p) => driveAt([{ at: 0, pos: p }], 0, rig), e = sc.map((p) => mm(p.pos));
  let a = 0, dir = 0, ext = 0;
  for (let i = 1; i < sc.length; i++) {
    const d = e[i] - e[ext];
    if (!dir) { if (Math.abs(d) >= 1) { dir = Math.sign(d); ext = i; } } else if (d * dir >= 0) ext = i; else if (Math.abs(d) >= 1) { out.push([sc[a].at, sc[ext].at]); a = ext; dir = -dir; ext = i; }
  }
  if (dir) out.push([sc[a].at, sc[sc.length - 1].at]);
  return out;
}

/** Totals over [a, b] ms: {sum: per zone (S integrated, s), share, mean (S), feel: share per reading, rim: mean S of the rim, strokes,
 *  headStrokes (share of strokes that reach the end or the rim), press / peak / slip per zone (kPa, kPa, mm/s), solved: 0..1 of the range}. */
export function totals(res, a = -Infinity, b = Infinity, { weights, feel, strokes = [] } = {}) {
  const sum = new Array(NZ).fill(0), fs = [0, 0, 0], press = sum.slice(), peak = sum.slice(), slip = sum.slice(), hold = sum.slice(), w = wOf(weights, feel), per = CHUNK / BUCKET, nb = res ? res.n * per : 0;
  const i0 = res ? Math.max(0, Math.floor((a - res.t0) / BUCKET)) : 0, i1 = Math.min(nb - 1, Math.floor((b - res?.t0) / BUCKET));
  let n = 0;
  for (let i = i0; i <= i1; i++) {
    if (!res.done[Math.floor(i / per)]) continue;
    n++;
    const o = i * ROW, q = o + NZ * NF;
    for (let z = 0; z < NZ; z++) {
      for (let f = 0; f < NF; f++) { const v = (w[z][f] * res.rows[o + z * NF + f] * BUCKET) / 1000; sum[z] += v; fs[f] += v; }
      press[z] += res.rows[q + z]; peak[z] = Math.max(peak[z], res.rows[q + NZ + z]); slip[z] += res.rows[q + 2 * NZ + z]; if (res.rows[q + z] > 0.05) hold[z]++;
    }
  }
  const all = sum.reduce((x, y) => x + y, 0), secs = Math.max(1e-9, (n * BUCKET) / 1000), len = Math.max(1, i1 - i0 + 1);
  const st = strokes.filter(([x, y]) => y > a && x < b && res && x >= res.t0);
  const reach = st.filter(([x, y]) => { for (let i = Math.max(0, Math.floor((x - res.t0) / BUCKET)); i <= Math.min(nb - 1, Math.floor((y - res.t0) / BUCKET)); i++) if (res.rows[i * ROW + NZ * NF] > 0.3 || res.rows[i * ROW + NZ * NF + 3] > 0.3) return true; return false; }).length;
  return { sum, all, mean: all / secs, zoneMean: sum.map((x) => x / secs), share: sum.map((x) => (all > 0 ? x / all : 0)), feel: fs.map((x) => (all > 0 ? x / all : 0)), touch: hold.map((x) => x / Math.max(1, n)),
    press: press.map((x) => x / Math.max(1, n)), peak, slip: slip.map((x, z) => x / Math.max(1, hold[z])), strokes: st.length, headStrokes: st.length ? reach / st.length : 0, solved: nb && i1 >= i0 ? n / len : 0 };
}

// ---- the rim's number against stroke speed ----
export const SPEEDS = Object.freeze([40, 80, 120, 180, 260, 360, 480, 650]);
/** The rim's readings (per second, unweighted: [steady, rub, catch]) for steady strokes over the setup's window at speed v (mm/s). */
export function rimAt(su, v) {
  const { rig } = su, D = Math.max(10, Math.abs(rig.upMm - rig.downMm)), half = (D / v) * 1000, sc = [0, 1, 2, 3, 4].map((i) => ({ at: i * half, pos: i % 2 ? 0 : 100 }));
  const run = new Run(su, sc, 0), row = new Float64Array(ROW); let n = 0;
  while (run.t < half) run.next();
  while (run.t < 3 * half - DT / 2) { run.next(row); n++; }
  return [0, 1, 2].map((f) => row[3 * NF + f] / n);
}
/** The script's typical stroke speed in [a, b] ms: the drive's travel over the time it moves (mm/s; 0: none). */
export function speedOf(sc, rig, a, b) {
  let go = 0, ms = 0;
  for (let i = Math.max(1, lowerIdx(sc, a)); i < sc.length && sc[i - 1].at < b; i++) {
    const t0 = Math.max(a, sc[i - 1].at), t1 = Math.min(b, sc[i].at); if (!(t1 > t0)) continue;
    const d = (Math.abs(sc[i].pos - sc[i - 1].pos) / 100) * Math.abs(rig.upMm - rig.downMm) * ((t1 - t0) / Math.max(1, sc[i].at - sc[i - 1].at));
    if (d > 0.01) { go += d; ms += t1 - t0; }
  }
  return ms ? go / (ms / 1000) : 0;
}

// ---- what the script never reaches (paw-xsvb) ----
/** The zones the script never or barely (under 1 stroke in 20) reaches though the sleeve's own window would, with the smallest move
 *  of one marker that lets half the strokes reach them: [{zone, share, key: 'down' | 'up', toMm, byMm}], heaviest weight first. */
export function missedZones(body, sleeve, rig, sc, own, weights = {}) {
  const pen = rodProfile(body), L = pen.length_mm, Ls = sleeve.lengthMm, tight = Math.min(...sleeve.profile.map((p) => p[1])), out = [];
  const sp = strokesOf(sc, rig).map(([a, b]) => { const i = sc.filter((p) => p.at >= a && p.at <= b).map((p) => p.pos); return [Math.min(...i), Math.max(...i)]; });
  if (!sp.length) return out;
  for (const zone of ZONES) {
    const at = []; for (let s = 0; s <= L; s++) if (zoneOf(s, body) === zone) at.push(s);
    if (!at.length || (weights[zone] ?? 1) <= 0) continue;
    const mid = L - at[at.length >> 1], lo = sleeve.open ? mid - Ls + 6 : -Infinity, hi = mid - 6;   // the entrances at which the channel is round the zone's middle
    if (pen.profile[at[at.length >> 1]][1] <= tight) continue;                                       // (a channel this wide touches nothing)
    const meets = (r, [p0, p1]) => { const a = entranceOf(r, p0), b = entranceOf(r, p1); return Math.max(a, b) >= lo && Math.min(a, b) <= hi; };
    const share = sp.filter((x) => meets(rig, x)).length / sp.length;
    if (share >= 0.05 || !meets(own, [0, 100])) continue;
    const med = (i) => { const v = sp.map((x) => x[i]).sort((a, b) => a - b); return v[v.length >> 1]; }, p0 = med(0), p1 = med(1);
    let best = null;
    for (const [p, key] of [[p1, 'up'], [p1, 'down'], [p0, 'down'], [p0, 'up']]) {
      const f = p / 100, k = key === 'up' ? f : 1 - f; if (k < 0.2) continue;
      const e = entranceOf(rig, p), target = Math.min(hi, Math.max(lo, e)), now = key === 'up' ? rig.upMm : rig.downMm, to = now + (target - e) / k, toMm = target > e ? Math.ceil(to) : Math.floor(to);
      if (toMm < EMIN || toMm > L + 60 || toMm === now || Math.sign((key === 'up' ? toMm - rig.downMm : rig.upMm - toMm) || 0) !== Math.sign(rig.upMm - rig.downMm)) continue;
      const nr = { ...rig, [key === 'up' ? 'upMm' : 'downMm']: toMm };
      if (sp.filter((x) => meets(nr, x)).length / sp.length >= 0.5 && (!best || Math.abs(toMm - now) < Math.abs(best.byMm))) best = { zone, share, key, toMm, byMm: toMm - now };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => (weights[b.zone] ?? 1) - (weights[a.zone] ?? 1));
}
