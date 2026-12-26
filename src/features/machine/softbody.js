// softbody.js -- the Stroker's sleeve as a soft body (docs/superpowers/specs/2026-12-23-stroker-softbody-design.md): an
// axisymmetric section of a soft TPE tube (radius r, axis z) solved in time over a rigid turned rod. Pure, no DOM; the
// geometry comes from stroker.js, the picture from stroker3d.js. Units: mm, s, kPa, mN, kg (consistent: kPa mm2 = mN).
//
// METHOD: implicit (backward Euler) finite elements with a direct solve, chosen for stability: each step minimizes
//   inertia + elastic + viscous + contact + friction energy, so it cannot blow up at any step, stiffness or speed, and the
//   contact pressure is a solved force (XPBD's depends on its iteration count and mesh). It is cheap because the
//   neo-Hookean energy G/2 (|F|^2 - 3) is quadratic in the node positions: its stiffness matrix is constant (Ks); only the
//   volume term, the contact and the friction change per iteration. Four-node elements, full integration for Ks, one
//   volume per element (Q1P0: no locking), the exact volume of the revolved quad.
//
// MATERIAL. Energy per rest volume: G/2 (|F|^2 - 3) - G (J - 1) + K/2 (J - 1)^2, K = 100 G (Poisson's ratio 0.495).
//   G from the softness control s = 0..1, G = 32 kPa (3 / 32)^s:
//   - firm end, 32 kPa: Shore 00-30. Neo-Hookean fits of tensile tests: Ecoflex 00-10 22.6 kPa, 00-30 32.5 kPa, 00-50 48.2 kPa
//     (Marechal et al. 2020, "Towards a common framework and database of materials for soft robotics", table III);
//   - squishy end, 3 kPa: oil-extended styrenic TPE gel, what soft sleeves are poured from: SBS in paraffin oil G' = 2.99, 4.38,
//     8.00, 15.1 kPa at 8, 10, 12, 15 % polymer (Kajiya et al. 2014, Soft Matter, doi 10.1039/C4SM01609B, table 1).
//     The middle of the slider, 9.8 kPa, is a 12-13 % gel, about Shore 00-0.
//   Viscous part: a Maxwell branch, G1 = 0.5 G relaxing over tau (the recovery control, 20..300 ms, default 60): a loss factor of
//   0.15-0.2 at 1-10 Hz. Oil gels have a broad loss with no single time (Kajiya's fig. 1); G1 is an assumption in that range.
//   Density 0.9 g/cm3 (Kajiya). Branch force G1 Ks (x - y), y following x at 1 / tau: linear, always dissipates.
//
// CONTACT with the rod: a penalty on the signed distance to its profile (Rod), sampled at two points per edge of the inner
//   wall, so a feature between two nodes still presses; the wall gives way ~0.05 mm. FRICTION: Coulomb on the solved pressure,
//   mu falling from static to sliding over VS (a Stribeck curve's boundary-to-mixed fall: stick-slip), smoothed below
//   CREEP mm/s (a lubricated film creeps, it does not weld), then rising a little with speed (the film's own drag).
//   mu from the lubrication control: dry 0.8 / 0.55 (static / sliding), slick 0.12 / 0.05. Skin and soft elastomers slide at 0.5-1+
//   dry and fall by several times to over ten times lubricated (Adams, Briscoe & Johnson 2007, Tribol. Lett. 26:239; Selway & Stokes
//   2017, Soft Matter, C6SM02417C); the end figures are chosen inside those ranges, not measured on a sleeve. On top, a soft
//   surface sticks a little whatever the pressure (Adams et al.: friction = shear strength x real contact area, so the
//   coefficient falls with load): STICK kPa, 2 dry to 0.35 slick (chosen, not measured), coming in over the first kPa. Firm
//   silicone at 10-20 kPa hardly notices it; a gel at 1-2 kPa is dragged and stretched by it. The part of
//   the friction that GROWS with speed over a rim or a ridge is not put in: it comes out of the viscous branch
//   (hysteresis: Selway & Stokes; more viscous elastomers slide with more friction: Kim et al. 2020, D0SM00516A).
//
// OUTSIDE: a case holds the sleeve at its two ends, its wall stops the bulge; without one the hand holds the middle, its grip
//   a pressure on the outer wall. A holder slips past TIE.slip mm (nothing is torn) and stops the
//   sleeve at TIE.far (it never leaves the hand). AIR in a closed end past the last contact: an isothermal pocket
//   that leaks (slower in than out), pushing or sucking on the wall and on the rod's end.
import { channelAt, sleeveOuter } from './stroker.js';
import { solveDense } from './skin.js';

export const DT = 5;                  // ms: the step grid; a moving step is split so the drive moves <= MOVE mm in each
export const MOVE = 1.25, SUBMAX = 6;
export const RHO = 9e-7;              // kg / mm3
export const G_FIRM = 32, G_SOFT = 3, BULK = 100, BRANCH = 0.5;
export const CREEP = 4, VS = 40;      // mm/s
export const TIE = Object.freeze({ end: 6, slip: 12, far: 60 });
const TOL = 0.04;                     // mm: a step's iterations stop at a correction this small
// what a run may spend on steps that do not settle: iterations (on a mesh of nd; a bigger one uses more), and what comes back per ms.
// A count, never the clock: the same script gives the same numbers on any PC.
export const SPARE = Object.freeze({ most: 3000, ms: 2.5, nd: 850 });
export const ASTRAY = Object.freeze({ fold: 30, off: 80 });  // mm: the wall this far back over itself, or this far from where it is held
const P0 = 101;                       // kPa, the atmosphere
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The shear modulus (kPa) at a softness 0 (firm) .. 1 (very squishy). */
export const modulusOf = (soft) => G_FIRM * (G_SOFT / G_FIRM) ** clamp(+soft || 0, 0, 1);
/** [static, sliding] friction at a lubrication 0 (dry) .. 1 (slick), geometric between the ends. */
export const frictionOf = (lube) => { const l = clamp(+lube || 0, 0, 1); return [0.8 * (0.12 / 0.8) ** l, 0.55 * (0.05 / 0.55) ** l]; };
/** The sticking shear stress (kPa) at a lubrication 0 .. 1. */
export const stickOf = (lube) => 2 * (0.35 / 2) ** clamp(+lube || 0, 0, 1);
/** The coefficient at slip v and pressure p (kPa). */
const muAt = (ms, mk, v, stick, p) => mk + (ms - mk) * Math.exp(-v / VS) + 0.00005 * v + stick / (p + 1);

// ---- the rod: signed distance to its lathe profile, C1 (a quadratic B-spline over a grid) ----
const GH = 0.5;
/** A rigid rod from radii per mm from its tip (rp[0] = the end .. down past the base), the tip at z = L. phi(r, z) < 0 inside. */
export class Rod {
  constructor(rp, L) {
    const n = rp.length, z0 = L - (n - 1) - 30, z1 = L + 14, rm = Math.max(...rp) + 6;
    this.rp = rp; this.L = L; this.z0 = z0; this.nz = Math.ceil((z1 - z0) / GH) + 1; this.nr = Math.ceil((rm + 2) / GH) + 1; this.rm = rm;
    const f = (this.f = new Float32Array(this.nz * this.nr));
    // the profile as a polyline (r, z): the axis at the tip, down the rod, on below it as a cylinder
    const pr = [0], pz = [L];
    for (let s = 0; s < n; s++) { pr.push(rp[s]); pz.push(L - s); }
    pr.push(rp[n - 1]); pz.push(z0 - 60);
    const m = pr.length;
    for (let i = 0; i < this.nz; i++) {
      const z = z0 + i * GH, s = L - z, inR = s < 0 ? -1 : s >= n - 1 ? rp[n - 1] : rp[Math.floor(s)] + (rp[Math.floor(s) + 1] - rp[Math.floor(s)]) * (s - Math.floor(s));
      const k0 = clamp(Math.floor(s) - 24, 0, m - 2), k1 = clamp(Math.floor(s) + 26, 1, m - 1);
      for (let j = 0; j < this.nr; j++) {
        const r = (j - 1) * GH, ar = Math.abs(r);   // (one row past the axis: the mirror image)
        let d2 = 1e9;
        for (let k = k0; k < k1; k++) {
          const ax = pr[k], az = pz[k], ex = pr[k + 1] - ax, ez = pz[k + 1] - az, l2 = ex * ex + ez * ez;
          const t = l2 > 0 ? clamp(((ar - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0, dx = ar - ax - t * ex, dz = z - az - t * ez, q = dx * dx + dz * dz;
          if (q < d2) d2 = q;
        }
        f[i * this.nr + j] = (ar < inR ? -1 : 1) * Math.sqrt(d2);
      }
    }
    this.out = new Float64Array(3);   // [phi, d phi / dr, d phi / dz] of the last at()
  }
  /** phi and its gradient at (r, z) into .out; far outside: clear of the rod. */
  at(r, z) {
    const o = this.out;
    if (r > this.rm || z > this.L + 12) { o[0] = 1e3; o[1] = 1; o[2] = 0; return o; }
    if (z < this.z0 + 1) { o[0] = r - this.rp[this.rp.length - 1]; o[1] = 1; o[2] = 0; return o; }
    const u = (z - this.z0) / GH, v = r / GH + 1, i = clamp(Math.floor(u + 0.5), 1, this.nz - 2), j = clamp(Math.floor(v + 0.5), 1, this.nr - 2), a = u - i, b = v - j, f = this.f, nr = this.nr;
    const a0 = 0.5 * (0.5 - a) ** 2, a1 = 0.75 - a * a, a2 = 0.5 * (0.5 + a) ** 2, b0 = 0.5 * (0.5 - b) ** 2, b1 = 0.75 - b * b, b2 = 0.5 * (0.5 + b) ** 2;
    const k = i * nr + j, p = k - nr, q = k + nr;
    const r0 = b0 * f[p - 1] + b1 * f[p] + b2 * f[p + 1], r1 = b0 * f[k - 1] + b1 * f[k] + b2 * f[k + 1], r2 = b0 * f[q - 1] + b1 * f[q] + b2 * f[q + 1];
    const d0 = b - 0.5, d1 = -2 * b, d2 = b + 0.5;
    o[0] = a0 * r0 + a1 * r1 + a2 * r2;
    o[2] = ((a - 0.5) * r0 - 2 * a * r1 + (a + 0.5) * r2) / GH;
    o[1] = (a0 * (d0 * f[p - 1] + d1 * f[p] + d2 * f[p + 1]) + a1 * (d0 * f[k - 1] + d1 * f[k] + d2 * f[k + 1]) + a2 * (d0 * f[q - 1] + d1 * f[q] + d2 * f[q + 1])) / GH;
    return o;
  }
  /** The rod's radius at z (0 past the tip). */
  radius(z) { const s = this.L - z, n = this.rp.length; if (s < 0) return 0; if (s >= n - 1) return this.rp[n - 1]; const i = Math.floor(s); return this.rp[i] + (this.rp[i + 1] - this.rp[i]) * (s - i); }
  /** The rod's volume above z. */
  above(z) {
    if (!this.cum) { const c = (this.cum = new Float64Array(this.rp.length)); for (let s = 1; s < c.length; s++) { const a = this.rp[s - 1], b = this.rp[s]; c[s] = c[s - 1] + (Math.PI / 3) * (a * a + a * b + b * b); } }
    const s = this.L - z, n = this.cum.length; if (s <= 0) return 0; if (s >= n - 1) return this.cum[n - 1] + Math.PI * this.rp[n - 1] ** 2 * (s - n + 1); const i = Math.floor(s); return this.cum[i] + (this.cum[i + 1] - this.cum[i]) * (s - i);
  }
}

// ---- the section mesh ----
export const LAYERS = 3;
/** Columns along the channel: ~1.1-1.5 mm on a short sleeve (its ridges need it), coarser on a long plain one (res 2 = twice as fine). */
export const columnsOf = (L, res = 1, every = 0) => Math.max(8, Math.round((L / clamp(Math.min(L / 70, every ? every / 7 : 99), 1.1, 2.8)) * res));
/** The layers crowd toward the channel, where a ridge presses in and drags: the same answer as twice as many even ones. */
const CROWD = 2.2;

/** The sleeve's rest section as columns (entrance -> far end, round a closed end to the axis) of LAYERS + 1 nodes (inner -> outer). */
export function sectionMesh(sleeve, { res = 1, layers = LAYERS * (res >= 2 ? 2 : 1) } = {}) {
  const L = sleeve.lengthMm, ro = sleeveOuter(sleeve), T = Array.from({ length: layers + 1 }, (_, j) => (j / layers) ** CROWD), nc0 = columnsOf(L, res, sleeve.ridgeMm > 0 && sleeve.ridgeEvery), open = sleeve.open;
  const rEnd = channelAt(sleeve, L), dome = open ? 0 : Math.min(rEnd, L * 0.3), cap = open ? 0 : 11, L1 = L - dome, inn = [], out = [];
  // the mouths are rounded, as molded ones are (a sharp inner edge folds under itself)
  const fr = Math.min(LIP, L / 5), lip = (d) => (d < fr ? fr - Math.sqrt(fr * fr - (fr - d) ** 2) : 0);
  for (let i = 0; i <= nc0; i++) { const x = (L1 * i) / nc0, r = channelAt(sleeve, x) + lip(x) + (open ? lip(L - x) : 0); inn.push([r, x]); out.push([Math.max(ro, r + 3), x]); }
  if (!open) {   // round the far end to the axis: a quarter ellipse inside and out
    const r1 = inn[nc0][0], R1 = out[nc0][0], nd = Math.max(5, Math.round((r1 * 1.6 * res) / 2.6));
    for (let i = 1; i <= nd; i++) { const a = (i / nd) * (Math.PI / 2), c = i === nd ? 0 : Math.cos(a), s = Math.sin(a); inn.push([r1 * c, L1 + dome * s]); out.push([R1 * c, L1 + (dome + cap) * s]); }
  }
  const nc = inn.length, m = layers + 1, n = nc * m, X = new Float64Array(2 * n);
  for (let i = 0; i < nc; i++) for (let j = 0; j < m; j++) { const t = T[j], k = 2 * (i * m + j); X[k] = inn[i][0] + (out[i][0] - inn[i][0]) * t; X[k + 1] = inn[i][1] + (out[i][1] - inn[i][1]) * t; }
  return { nc, m, n, X, open, L, channel: nc0 + 1, ro };
}

/** The mouths' rounding (mm). */
export const LIP = 5;

const PR = [], PC = []; for (let r = 0; r < 8; r++) for (let c = 0; c <= r; c++) { PR.push(r); PC.push(c); }
const EDGE = [[0, 1], [1, 2], [2, 3], [3, 0]];
/** The volume of the ring swept by the quad (a, b, c, d) round the axis; g (8): its gradient; H (64): its second derivative. */
function ringVolume(P, g, H) {
  let V = 0;
  const c = Math.PI / 3;
  g.fill(0); if (H) H.fill(0);
  for (let e = 0; e < 4; e++) {
    const i = EDGE[e][0] * 2, j = EDGE[e][1] * 2, a = P[i], b = P[j], dz = P[j + 1] - P[i + 1], q = a * a + a * b + b * b, qa = 2 * a + b, qb = a + 2 * b;
    V += c * q * dz;
    g[i] += c * qa * dz; g[j] += c * qb * dz; g[j + 1] += c * q; g[i + 1] -= c * q;
    if (H) {
      const d = c * dz;
      H[i * 8 + i] += 2 * d; H[j * 8 + j] += 2 * d; H[i * 8 + j] += d; H[j * 8 + i] += d;
      const A = c * qa, B = c * qb;
      H[i * 8 + j + 1] += A; H[(j + 1) * 8 + i] += A; H[i * 8 + i + 1] -= A; H[(i + 1) * 8 + i] -= A;
      H[j * 8 + j + 1] += B; H[(j + 1) * 8 + j] += B; H[j * 8 + i + 1] -= B; H[(i + 1) * 8 + j] -= B;
    }
  }
  return V;
}

/**
 * The solver for one sleeve on one rod. env: {soft, tau (ms), lube 0..1, grip (kPa on the outer wall), hold: {kind: 'case', inner (x) ->
 * the case's inside radius | 'hand', at, half}, vent 0..1 (a closed end's leak: 300 ms .. 4 ms), plate (mm: a soft base under the entrance)}. opts.skin:
 * the loose skin on the rod (skin.js SkinLayer; null: none), its amplitudes solved with the wall in one system. State objects (state()) are plain
 * typed arrays, copied with copy(); step(st, e1, ms) moves the holder's entrance on to e1 over ms.
 */
export class SoftSleeve {
  constructor(sleeve, rod, env = {}, opts = {}) {
    const M = (this.mesh = sectionMesh(sleeve, opts)), { nc, m, n, X } = M;
    this.rod = rod; this.n = n; this.nd = 2 * n; this.skin = opts.skin || null;
    if (this.skin) { const r = this.skin.r; this.sC = new Float64Array(r * 2 * n); this.sS = new Float64Array(r * r); this.sf = new Float64Array(r); this.a0 = new Float64Array(r); this.sx = [0, 1, 2, 3, 4].map(() => new Float64Array(r)); }
    const bw = (this.bw = 2 * (m + 1) + 1), W = (this.W = bw + 1), nd = this.nd;
    this.Ks = new Float64Array(nd * W); this.mass = new Float64Array(n);
    this.A = new Float64Array(nd * W); this.D = new Float64Array(nd); this.b = new Float64Array(nd); this.w = new Float64Array(nd); this.f = new Float64Array(nd); this.aux = new Float64Array(nd); this.x0 = new Float64Array(nd);
    // elements: nodes round the quad, counter-clockwise in (r, z) so the volume is positive
    const ne = (this.ne = (nc - 1) * (m - 1)); this.el = new Int32Array(ne * 4); this.V0 = new Float64Array(ne); this.pr = new Float64Array(ne); this.gq = new Float64Array(ne * 8);
    let k = 0;
    const P = new Float64Array(8), g = new Float64Array(8);
    for (let i = 0; i < nc - 1; i++) for (let j = 0; j < m - 1; j++, k += 4) {
      const a = i * m + j; this.el[k] = a; this.el[k + 1] = a + 1; this.el[k + 2] = a + m + 1; this.el[k + 3] = a + m;
      for (let q = 0; q < 4; q++) { P[2 * q] = X[2 * this.el[k + q]]; P[2 * q + 1] = X[2 * this.el[k + q] + 1]; }
      const v = ringVolume(P, g, null); this.V0[k / 4] = v;
      this.#stiff(P, k);
      for (let q = 0; q < 4; q++) this.mass[this.el[k + q]] += (RHO * v) / 4;
    }
    this.em = new Int32Array(ne * 36);   // where each pair of an element's eight numbers sits in the banded matrix
    for (let q = 0, z = 0; q < ne; q++) for (let t = 0; t < 36; t++, z++) { const I = 2 * this.el[q * 4 + (PR[t] >> 1)] + (PR[t] & 1), J = 2 * this.el[q * 4 + (PC[t] >> 1)] + (PC[t] & 1); this.em[z] = Math.max(I, J) * W + W - 1 - Math.abs(I - J); }
    // the inner wall's contact points: two per edge
    const nq = (this.nq = 2 * (nc - 1)); this.qp = new Float64Array(nq); this.qA = new Float64Array(nq); this.qt = new Float64Array(nq); this.qv = new Float64Array(nq); this.qz = new Float64Array(nq); this.qr = new Float64Array(nq); for (const k of ['qd', 'qk', 'q0', 'nr', 'nz', 'qs']) this[k] = new Float64Array(nq);
    this.axis = M.open ? -1 : nc - 1;   // the column on the axis (a closed end)
    this.outLen = new Float64Array(nc);   // the outer wall's rest length per column (the holder's area)
    for (let i = 0; i < nc; i++) { const o = (i * m + m - 1) * 2, a = Math.max(0, i - 1) * m + m - 1, b = Math.min(nc - 1, i + 1) * m + m - 1; this.outLen[i] = Math.hypot(X[2 * b] - X[2 * a], X[2 * b + 1] - X[2 * a + 1]) / 2; }
    this.gV = new Float64Array(nd); this.yV = new Float64Array(nd);
    this.spare = SPARE.most;
    this.configure(env);
  }
  configure(env) {
    const e = (this.env = { soft: 0.5, tau: 60, lube: 0.7, grip: 0, vent: 0.3, hold: { kind: 'hand' }, ...env });
    this.G = e.G ?? modulusOf(e.soft); this.G1 = BRANCH * this.G; this.K = BULK * this.G; this.kn = Math.max(20 * this.G, 100);
    [this.ms, this.mk] = e.mu || frictionOf(e.lube); this.stick = e.mu ? 0 : stickOf(e.lube);
    // the holder: per column an axial (and by the hand a grip) weight
    const { nc, m, X, L } = this.mesh, tie = (this.tie = new Float64Array(nc)), gr = (this.gripAt = new Float64Array(nc)), caseR = (this.caseR = new Float64Array(nc).fill(1e6)), h = e.hold;
    const sm = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
    for (let i = 0; i < nc; i++) {
      const o = 2 * (i * m + m - 1), x = X[o + 1];
      if (h.kind === 'case') { tie[i] = 0.03 * TIE.end + TIE.end * Math.max(1 - sm((x - 4) / 8), sm((x - L + 10) / 8)); caseR[i] = h.inner ? h.inner(clamp(x, 0, L)) : 1e6; }
      else if (h.kind === 'hand') { const half = h.half ?? Math.min(42, 0.4 * L), at = h.at ?? L / 2, u = 1 - sm((Math.abs(x - at) - half + 8) / 12); tie[i] = 0.35 * TIE.end * u * (0.4 + 0.6 * Math.min(1, e.grip / 5)); gr[i] = e.grip * u; }
    }
  }
  /** Element stiffness of the quadratic energy (unit modulus) into Ks: 2 x 2 points. */
  #stiff(P, k) {
    const q0 = 1 / Math.sqrt(3), el = this.el, W = this.W, Ks = this.Ks;
    for (const [s, t] of [[-q0, -q0], [q0, -q0], [q0, q0], [-q0, q0]]) {
      const N = [(1 - s) * (1 - t) / 4, (1 + s) * (1 - t) / 4, (1 + s) * (1 + t) / 4, (1 - s) * (1 + t) / 4], ds = [-(1 - t) / 4, (1 - t) / 4, (1 + t) / 4, -(1 + t) / 4], dt = [-(1 - s) / 4, -(1 + s) / 4, (1 + s) / 4, (1 - s) / 4];
      let a = 0, b = 0, c = 0, d = 0, R = 0;
      for (let i = 0; i < 4; i++) { a += ds[i] * P[2 * i]; b += ds[i] * P[2 * i + 1]; c += dt[i] * P[2 * i]; d += dt[i] * P[2 * i + 1]; R += N[i] * P[2 * i]; }
      const det = a * d - b * c, dv = 2 * Math.PI * R * Math.abs(det);
      const gr = [], gz = [];
      for (let i = 0; i < 4; i++) { gr.push((d * ds[i] - b * dt[i]) / det); gz.push((-c * ds[i] + a * dt[i]) / det); }
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const I = 2 * el[k + i], J = 2 * el[k + j], z = (gr[i] * gr[j] + gz[i] * gz[j]) * dv, r = z + (N[i] * N[j] / (R * R)) * dv;
        if (J <= I) { Ks[I * W + J - I + W - 1] += r; Ks[(I + 1) * W + J - I + W - 1] += z; }
      }
    }
  }
  /** A state at rest around the rod with the holder's entrance at e: the tube stretched over it at constant volume, then settled. */
  state(e) {
    const { nc, m, X, L } = this.mesh, st = { x: new Float64Array(this.nd), v: new Float64Array(this.nd), y: new Float64Array(this.nd), qv: new Float64Array(this.nq), air: 0, e };
    if (this.skin) { st.a = new Float64Array(this.skin.r); st.av = new Float64Array(this.skin.r); }
    const e0 = this.mesh.open ? e : Math.max(e, this.rod.L - L + 4);   // (a closed end the tip would be inside of: started clear of it, moved on)
    for (let i = 0; i < nc; i++) {
      const R0 = X[2 * i * m], z = X[2 * i * m + 1] + e0, a = Math.max(R0, this.rod.radius(z) + (R0 > 0 ? 0.02 : 0)), add = i === this.axis ? 0 : a * a - R0 * R0;
      for (let j = 0; j < m; j++) { const k = 2 * (i * m + j); st.x[k] = Math.sqrt(X[k] * X[k] + add); st.x[k + 1] = X[k + 1] + e0; }
    }
    st.y.set(st.x); st.e = e0;
    const k = Math.ceil(Math.abs(e - e0) / 3);
    for (let i = 0; i < k + 4; i++) { const a = st.e, b = i < k ? e0 + ((e - e0) * (i + 1)) / k : e; this.#solve(st, a, b, 0.05); st.v.fill(0); st.av?.fill(0); st.air = 0; }
    st.y.set(st.x); st.qv.fill(0);
    return st;
  }
  copy(st) { return { x: st.x.slice(), v: st.v.slice(), y: st.y.slice(), qv: st.qv.slice(), air: st.air, e: st.e, ...(st.a ? { a: st.a.slice(), av: st.av.slice() } : {}) }; }

  /** One step of ms with the holder's entrance moving to e1. */
  step(st, e1, ms, halves = this.halves) {
    const was = halves ? this.copy(st) : null, e0 = st.e;
    this.#solve(st, e0, e1, ms / 1000);
    this.spare -= (Math.max(0, this.iters - (halves < this.halves ? 0 : 8)) * this.nd) / SPARE.nd;
    if (!was || this.left < TOL || this.spare <= 0) return st;   // (over a steep back edge a step may not settle: taken again as two halves, while there is some to spare)
    for (const k of st.a ? ['x', 'v', 'y', 'qv', 'a', 'av'] : ['x', 'v', 'y', 'qv']) st[k].set(was[k]);
    st.air = was.air; st.e = e0;
    this.step(st, (e0 + e1) / 2, ms / 2, halves - 1); return this.step(st, e1, ms / 2, halves - 1);
  }

  /** Where the holder at e keeps the sleeve's entrance: a closed end the tip fills stays there while the holder goes on. */
  #seat(e) { return this.mesh.open ? e : Math.max(e, this.rod.L - this.mesh.L); }
  /** Has the wall folded back over itself, or been left behind by its holder? It does not touch itself in this model: it has no way back. */
  astray(st) {
    const { m, X, channel } = this.mesh, x = st.x, seat = this.#seat(st.e);
    for (const j of [0, m - 1]) { let top = -1e9; for (let i = 0; i < channel; i++) { const k = 2 * (i * m + j) + 1, z = x[k]; if (z > top) top = z; if (top - z > ASTRAY.fold || Math.abs(z - X[k] - seat) > ASTRAY.off) return true; } }
    return false;
  }

  #solve(st, eFrom, e1, dt) {
    const { nc, m, X, open } = this.mesh, { n, nd, W, Ks, A, w, f, mass, el, ne, V0, rod, K, G, G1, kn, x0 } = this, x = st.x;
    const a = dt / (this.env.tau / 1000), Gv = G1 / (1 + a), Ge = G + Gv, idt2 = 1 / (dt * dt), WD = W - 1;
    const P = this.P ||= new Float64Array(8), g = this.g ||= new Float64Array(8), H = this.H ||= new Float64Array(64), qv = st.qv;
    x0.set(x);
    const sk = this.skin, a0 = this.a0; if (sk) a0.set(st.a);
    // inertia pulls toward where each node's own velocity takes it; the iterations start from the last state
    const pred = this.pred ||= new Float64Array(nd);
    for (let i = 0; i < nd; i++) pred[i] = x0[i] + dt * st.v[i];
    this.sa = st.a;
    const seal = open ? -1 : this.#seal(x), sealed = seal >= 0, B = sealed ? P0 / (this.#cavity(x0, seal, null) + 1500) : 0, vc0 = sealed ? this.#cavity(x0, seal, null) : 0;
    const slow = 300 * (4 / 300) ** clamp(this.env.vent, 0, 1), leak = st.air > 0 ? Math.min(40, slow) : slow, dec = 1 / (1 + (dt * 1000) / leak);
    let air = 0;
    this.iters = 0;
    const em = this.em, OFF = [2, 2 * (m - 1), 2 * m, 2 * (m + 1)];
    const kick = Math.abs(e1 - eFrom), maxIt = this.spare > 0 ? this.maxIt || 8 : 8;
    for (let it = 0; it < maxIt; it++) {
      this.iters++;
      // elastic (quadratic) and viscous, inertia
      for (let i = 0; i < nd; i++) w[i] = Ge * x[i] - Gv * st.y[i];
      f.fill(0);
      A.fill(0);   // f = -Ks w, A = Ge Ks: Ks couples r with r and z with z of neighboring nodes only, so four diagonals below its own
      for (let i = 0; i < nd; i++) {
        const o = i * W + WD, wi = w[i];
        let s = Ks[o] * wi;
        A[o] = Ge * Ks[o];
        for (let c = 0; c < 4; c++) { const h = OFF[c]; if (h > i) break; const kv = Ks[o - h]; A[o - h] = Ge * kv; s += kv * w[i - h]; f[i - h] -= kv * wi; }
        f[i] -= s;
      }
      for (let i = 0; i < n; i++) { const mi = mass[i] * idt2, k = 2 * i; A[k * W + WD] += mi; A[(k + 1) * W + WD] += mi; f[k] -= mi * (x[k] - pred[k]); f[k + 1] -= mi * (x[k + 1] - pred[k + 1]); }
      // volume
      for (let q = 0; q < ne; q++) {
        const o = q * 4, i0 = el[o] * 2, i1 = el[o + 1] * 2, i2 = el[o + 2] * 2, i3 = el[o + 3] * 2;
        P[0] = x[i0]; P[1] = x[i0 + 1]; P[2] = x[i1]; P[3] = x[i1 + 1]; P[4] = x[i2]; P[5] = x[i2 + 1]; P[6] = x[i3]; P[7] = x[i3 + 1];
        // (the second derivative takes the linearized pressure of the last iteration, as a mixed formulation does: K (J - 1) at a
        // point half way there is far off, and Newton's method stalls on it)
        const V = ringVolume(P, g, H), J = V / V0[q], pe = K * (J - 1) - G, kv = K / V0[q], ph = it ? this.pr[q] : pe;
        const gq = this.gq, go = q * 8; for (let r = 0; r < 8; r++) gq[go + r] = g[r];
        this.pr[q] = pe;
        f[i0] -= pe * g[0]; f[i0 + 1] -= pe * g[1]; f[i1] -= pe * g[2]; f[i1 + 1] -= pe * g[3]; f[i2] -= pe * g[4]; f[i2 + 1] -= pe * g[5]; f[i3] -= pe * g[6]; f[i3 + 1] -= pe * g[7];
        for (let t = 0, z = q * 36; t < 36; t++, z++) { const r = PR[t], c = PC[t]; A[em[z]] += kv * g[r] * g[c] + ph * H[r * 8 + c]; }
      }
      this.#contact(x, x0, dt, qv, kn, rod, m, nc, W, WD, A, f, it, st.a);
      this.#holder(x, e1, m, nc, W, WD, A, f, X);
      // the trapped air: a rank-one stiffness
      let Bd = 0;
      if (sealed) { const V = this.#cavity(x, seal, this.gV); Bd = B * dec; air = clamp(dec * st.air - Bd * (V - vc0), -60, 60); if (Math.abs(air) >= 60) Bd = 0; for (let i = 2 * seal * m; i < nd; i++) f[i] += air * this.gV[i]; }
      if (this.axis >= 0) for (let j = 0; j < m; j++) { const I = 2 * (this.axis * m + j); f[I] = 0; A[I * W + WD] += 1e9; }
      const b = this.b; b.set(f);
      if (!this.#factor()) this.#rebuildPSD(x, Ge, idt2, dt, qv, e1, X, it, st.a);
      this.#back(b);
      if (Bd > 0) {
        const y = this.yV; y.set(this.gV); this.#back(y);
        let gy = 0, gb = 0; for (let i = 0; i < nd; i++) { gy += this.gV[i] * y[i]; gb += this.gV[i] * b[i]; }
        const s = (Bd * gb) / (1 + Bd * gy); for (let i = 0; i < nd; i++) b[i] -= s * y[i];
        this.airK = Bd / (1 + Bd * gy);
      }
      if (sk) this.#slide(st, dt, b, Bd > 0);
      let mx = 0; for (let i = 0; i < nd; i++) { const d = b[i] < 0 ? -b[i] : b[i]; if (d > mx) mx = d; }
      if (sk) for (const d of this.sf) mx = Math.max(mx, 0.25 * Math.abs(d));   // (an amplitude spreads over the whole skin: 0.16 mm is settled)
      const lim = 2.5 + kick, s = (mx > lim ? lim / mx : 1) * (it < 3 ? 1 : 0.6);   // (damped where the contact flips to and fro)
      for (let i = 0; i < nd; i++) x[i] += s * b[i];
      if (sk) for (let k = 0; k < sk.r; k++) st.a[k] += s * this.sf[k];
      for (let q = 0; q < ne; q++) { let d = 0; for (let r = 0; r < 8; r++) d += this.gq[q * 8 + r] * b[el[q * 4 + (r >> 1)] * 2 + (r & 1)]; this.pr[q] += (s * d * K) / V0[q]; }
      for (let i = 0, q = 0; i < nc - 1; i++) for (let h = 0; h < 2; h++, q++) if (this.qp[q] > 0) {
        const a = 2 * i * m, b = a + 2 * m, wb = h ? 0.7886751346 : 0.2113248654, wa = 1 - wb;
        const vt = ((wa * (x[a] - x0[a]) + wb * (x[b] - x0[b])) * -this.nz[q] + (wa * (x[a + 1] - x0[a + 1]) + wb * (x[b + 1] - x0[b + 1])) * this.nr[q]) / dt - (sk ? this.#carried(q, st.a, dt) : 0);
        this.qd[q] = clamp(this.q0[q] + this.qk[q] * vt, -1, 1);
      } else this.qd[q] = 0;
      for (let i = 0; i < nd; i += 2) if (x[i] < 0) x[i] = 0;   // (no node crosses the axis)
      this.left = mx;
      if (mx < TOL) break;
    }
    const k = 1 / dt, ya = a / (1 + a);
    for (let i = 0; i < nd; i++) { st.v[i] = (x[i] - x0[i]) * k; st.y[i] += (x[i] - st.y[i]) * ya; }
    if (sk) for (let i = 0; i < sk.r; i++) st.av[i] = (st.a[i] - a0[i]) * k;
    st.air = sealed ? air : 0; st.e = e1; this.seal = seal;
    this.#read(st, x, x0, dt);
  }
  /** The skin's part of the step: its amplitudes' correction (sf), the wall's (b, already solved without it) corrected for it. */
  #slide(st, dt, b, air) {
    const { skin: sk, sC, sS, sf, nd, gV, yV, airK } = this, r = sk.r;
    sk.own(st.a, this.a0, st.av, dt, sf, sS);
    const Y = this.sY ||= Array.from({ length: r }, () => new Float64Array(nd));
    for (let k = 0; k < r; k++) {
      const c = sC.subarray(k * nd, (k + 1) * nd), y = Y[k]; y.set(c); this.#back(y);
      if (air) { let g = 0; for (let i = 0; i < nd; i++) g += gV[i] * y[i]; g *= airK; for (let i = 0; i < nd; i++) y[i] -= g * yV[i]; }
      let s = 0; for (let i = 0; i < nd; i++) s += c[i] * b[i]; sf[k] -= s;
    }
    for (let j = 0; j < r; j++) for (let k = 0; k < r; k++) { const o = j * nd, y = Y[k]; let s = 0; for (let i = 0; i < nd; i++) s += sC[o + i] * y[i]; sS[j * r + k] -= s; }
    solveDense(sS, sf, r);
    for (let k = 0; k < r; k++) { const y = Y[k], s = sf[k]; for (let i = 0; i < nd; i++) b[i] -= s * y[i]; }
  }
  /** How fast the skin under contact point q went along in this step (mm/s). */
  #carried(q, a, dt) { const { skin: sk, a0, qph } = this, r = sk.r; let v = 0; for (let k = 0; k < r; k++) v += qph[q * r + k] * (a[k] - a0[k]); return v / dt; }

  /** Contact and friction with the rod (its skin, amplitudes sa) at the inner wall's points. */
  #contact(x, x0, dt, qv, kn, rod, m, nc, W, WD, A, f, it, sa) {
    const D = 0.06, eps2 = CREEP * CREEP, o = rod.out, sk = this.skin, sr = sk ? sk.r : 0, nd = this.nd;
    if (sk) { this.sC.fill(0); this.sS.fill(0); this.sf.fill(0); this.qph ||= new Float64Array(this.nq * sr); }
    for (let i = 0, q = 0; i < nc - 1; i++) {
      const a = 2 * i * m, b = a + 2 * m, ra = x[a], za = x[a + 1], rb = x[b], zb = x[b + 1], len = Math.hypot(x0[b] - x0[a], x0[b + 1] - x0[a + 1]);
      for (let h = 0; h < 2; h++, q++) {
        const s = h ? 0.7886751346 : 0.2113248654, r = ra + (rb - ra) * s, z = za + (zb - za) * s;
        rod.at(r, z);
        if (sk) sk.at(rod.L - z, sa);
        const d = D - o[0] + (sk ? sk.e : 0);
        this.qp[q] = 0;
        if (d <= 0) continue;
        const r0 = Math.max(0.3, x0[a] + (x0[b] - x0[a]) * s), area = Math.PI * r0 * len;   // (half the edge's ring)
        let p, kk;
        if (d < 2 * D) { p = (kn * d * d) / (4 * D); kk = (kn * d) / (2 * D); } else { p = kn * (d - D); kk = kn; }
        const oz = sk ? o[2] + sk.es : o[2], gl = Math.hypot(o[1], oz) || 1, nr = o[1] / gl, nz = oz / gl;
        if (sk) for (let k = 0; k < sr; k++) this.qph[q * sr + k] = sk.ph[k];
        this.qp[q] = p;
        const fn = p * area, vt = ((r - x0[a] - (x0[b] - x0[a]) * s) * -nz + (z - x0[a + 1] - (x0[b + 1] - x0[a + 1]) * s) * nr) / dt - (sk ? this.#carried(q, sa, dt) : 0);
        // friction T = mu fn v / w, w = sqrt(v^2 + CREEP^2), against the slip: solved primal-dual (Chan, Golub & Mulet 1999), its slope
        // from the last iteration's direction qd: no slope while it slides on, a stiff one where it turns (never negative). The
        // first iteration is about the last step's slip.
        const ve = it ? vt : qv[q], w = Math.sqrt(ve * ve + eps2), s1 = ve / w, ck = Math.max(0.002, 1 - (it ? this.qd[q] : s1) * s1) / w, mn = muAt(this.ms, this.mk, Math.abs(qv[q]), this.stick, p) * fn;
        this.qk[q] = ck; this.q0[q] = s1 - ck * ve; this.nr[q] = nr; this.nz[q] = nz;
        const T = mn * (s1 + ck * (vt - ve)), Fr = fn * nr + T * nz, Fz = fn * nz - T * nr, kA = kk * area, cd = (mn * ck) / dt;
        const krr = kA * nr * nr + cd * nz * nz, krz = (kA - cd) * nr * nz, kzz = kA * nz * nz + cd * nr * nr, wa = 1 - s, wb = s;
        f[a] += wa * Fr; f[a + 1] += wa * Fz; f[b] += wb * Fr; f[b + 1] += wb * Fz;
        if (sk) {
          for (let k = 0; k < sr; k++) {   // the gap closes by ea, the slip loses ph
            const n = kA * sk.ea[k], t = cd * sk.ph[k], c = k * nd, cr = -n * nr + t * nz, cz = -n * nz - t * nr;
            this.sf[k] += T * sk.ph[k] - fn * sk.ea[k];
            this.sC[c + a] += wa * cr; this.sC[c + a + 1] += wa * cz; this.sC[c + b] += wb * cr; this.sC[c + b + 1] += wb * cz;
            for (let j = 0; j < sr; j++) this.sS[k * sr + j] += n * sk.ea[j] + t * sk.ph[j];
          }
        }
        const ra0 = a * W + WD - a, rb0 = b * W + WD - b, ra1 = (a + 1) * W + WD - a - 1, rb1 = (b + 1) * W + WD - b - 1;
        A[ra0 + a] += wa * wa * krr; A[ra1 + a] += wa * wa * krz; A[ra1 + a + 1] += wa * wa * kzz;
        A[rb0 + b] += wb * wb * krr; A[rb1 + b] += wb * wb * krz; A[rb1 + b + 1] += wb * wb * kzz;
        A[rb0 + a] += wa * wb * krr; A[rb0 + a + 1] += wa * wb * krz; A[rb1 + a] += wa * wb * krz; A[rb1 + a + 1] += wa * wb * kzz;
      }
    }
  }
  /** The case or the hand on the outer wall; the base plate under the entrance's face. */
  #holder(x, e1, m, nc, W, WD, A, f, X) {
    const s = TIE.slip, seat = this.#seat(e1);
    for (let i = 0; i < nc; i++) {
      const I = 2 * (i * m + m - 1), r = x[I], ar = 2 * Math.PI * X[I] * this.outLen[i];
      if (this.tie[i] > 0 && ar > 0) { const d = x[I + 1] - (X[I + 1] + e1), q = Math.sqrt(1 + (d * d) / (s * s)), k = (this.tie[i] * ar) / q; f[I + 1] -= k * d; A[(I + 1) * W + WD] += k; const g = x[I + 1] - X[I + 1] - seat, far = Math.abs(g) - TIE.far; if (far > 0) { f[I + 1] -= 40 * this.G * far * Math.sign(g); A[(I + 1) * W + WD] += 40 * this.G; } }
      if (this.gripAt[i] > 0) { const c = 2 * Math.PI * this.gripAt[i] * this.outLen[i]; f[I] -= c * r; A[I * W + WD] += c; }
      const d = r - this.caseR[i]; if (d > 0) { const k = this.kn * 0.5 * ar; f[I] -= k * d; A[I * W + WD] += k; }
    }
    const zp = this.env.plate ?? -1e6;
    for (let j = 0; j < m; j++) { const I = 2 * j + 1, d = zp - x[I]; if (d > 0) { const k = 40 * this.G; f[I] += k * d; A[I * W + WD] += k; } }
  }
  /** Second try with the volume term's positive part only (the matrix is then positive definite for sure). */
  #rebuildPSD(x, Ge, idt2, dt, qv, e1, X, it, sa) {
    const { nd, W, Ks, A, mass, el, ne, V0, K, n } = this, { m, nc } = this.mesh, WD = W - 1, P = this.P, g = this.g, dump = this.dump ||= new Float64Array(nd);
    for (let i = 0; i < nd * W; i++) A[i] = Ge * Ks[i];
    for (let i = 0; i < n; i++) { const mi = mass[i] * idt2; A[2 * i * W + WD] += mi; A[(2 * i + 1) * W + WD] += mi; }
    for (let q = 0; q < ne; q++) {
      for (let r = 0; r < 4; r++) { P[2 * r] = x[el[q * 4 + r] * 2]; P[2 * r + 1] = x[el[q * 4 + r] * 2 + 1]; }
      ringVolume(P, g, null);
      for (let t = 0; t < 36; t++) A[this.em[q * 36 + t]] += (K / V0[q]) * g[PR[t]] * g[PC[t]];
    }
    this.#contact(x, this.x0, dt, qv, this.kn, this.rod, m, nc, W, WD, A, dump, it, sa);
    this.#holder(x, e1, m, nc, W, WD, A, dump, X);
    if (this.axis >= 0) for (let j = 0; j < m; j++) A[2 * (this.axis * m + j) * W + WD] += 1e9;
    this.#factor(); this.psd = (this.psd || 0) + 1;
  }
  /** A = L D L' in place (banded); false when a pivot is not positive. */
  #factor() {
    // row i's entries left of its diagonal hold L D while the row is worked on, L after it
    const A = this.A, D = this.D, nd = this.nd, W = this.W, bw = this.bw, WD = W - 1;
    for (let i = 0; i < nd; i++) {
      const j0 = i < bw ? 0 : i - bw, oi = i * W + WD - i;
      for (let j = j0; j < i; j++) {
        const oj = j * W + WD - j, k0 = j - bw > j0 ? j - bw : j0;
        let s = A[oi + j], k = k0;
        for (; k + 3 < j; k += 4) s -= A[oi + k] * A[oj + k] + A[oi + k + 1] * A[oj + k + 1] + A[oi + k + 2] * A[oj + k + 2] + A[oi + k + 3] * A[oj + k + 3];
        for (; k < j; k++) s -= A[oi + k] * A[oj + k];
        A[oi + j] = s;
      }
      let dii = A[oi + i];
      for (let j = j0; j < i; j++) { const u = A[oi + j], l = u * D[j]; dii -= u * l; A[oi + j] = l; }
      if (!(dii > 1e-9)) return false;
      D[i] = 1 / dii;
    }
    return true;
  }
  #back(b) {
    const { A, D, nd, W, bw } = this, WD = W - 1;
    for (let i = 0; i < nd; i++) { const o = i * W + WD - i; let s = b[i]; for (let k = i < bw ? 0 : i - bw; k < i; k++) s -= A[o + k] * b[k]; b[i] = s; }
    for (let i = 0; i < nd; i++) b[i] *= D[i];
    for (let i = nd - 1; i >= 0; i--) { const o = i * W + WD - i, s = b[i]; for (let k = i < bw ? 0 : i - bw; k < i; k++) b[k] -= A[o + k] * s; }
  }
  /** The column where a closed end's air is sealed off: past the last contact point (-1: none). */
  #seal(x) {
    const { nc, m } = this.mesh;
    for (let i = nc - 2; i >= 0; i--) {
      const a = 2 * i * m, b = a + 2 * m, r = (x[a] + x[b]) / 2, z = (x[a + 1] + x[b + 1]) / 2;
      if (z < this.rod.L - 1 && this.rod.at(r, z)[0] - (this.skin ? this.skin.extra(this.sa, this.rod.L - z) : 0) < 0.04) return i + 1;
    }
    return -1;
  }
  /** The air's volume past column s; g: its gradient. */
  #cavity(x, s, g) {
    const { nc, m } = this.mesh, c = Math.PI / 3;
    let V = 0;
    if (g) g.fill(0);
    for (let i = s; i < nc - 1; i++) {
      const a = 2 * i * m, b = a + 2 * m, ra = x[a], rb = x[b], dz = x[b + 1] - x[a + 1], q = ra * ra + ra * rb + rb * rb;
      V += c * q * dz;
      if (g) { g[a] += c * (2 * ra + rb) * dz; g[b] += c * (ra + 2 * rb) * dz; g[b + 1] += c * q; g[a + 1] -= c * q; }
    }
    const z = x[2 * s * m + 1], R = this.rod.radius(z);
    if (g) g[2 * s * m + 1] += Math.PI * R * R;
    return Math.max(0, V - this.rod.above(z));
  }
  /** What the contact points carry at the end of a step: pressure, shear, slip speed, place. */
  #read(st, x, x0, dt) {
    const { nc, m } = this.mesh, rod = this.rod, D = 0.06, kn = this.kn;
    for (let i = 0, q = 0; i < nc - 1; i++) {
      const a = 2 * i * m, b = a + 2 * m, len = Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1]);
      for (let h = 0; h < 2; h++, q++) {
        const s = h ? 0.7886751346 : 0.2113248654, r = x[a] + (x[b] - x[a]) * s, z = x[a + 1] + (x[b + 1] - x[a + 1]) * s, o = rod.at(r, z), sk = this.skin && this.skin.at(rod.L - z, st.a), d = D - o[0] + (sk ? sk.e : 0);
        const oz = sk ? o[2] + sk.es : o[2], gl = Math.hypot(o[1], oz) || 1, nr = o[1] / gl, nz = oz / gl;
        if (sk) for (let k = 0; k < sk.r; k++) this.qph[q * sk.r + k] = sk.ph[k];
        const vt = ((r - x0[a] - (x0[b] - x0[a]) * s) * -nz + (z - x0[a + 1] - (x0[b + 1] - x0[a + 1]) * s) * nr) / dt - (sk ? this.#carried(q, st.a, dt) : 0);
        const p = d <= 0 ? 0 : d < 2 * D ? (kn * d * d) / (4 * D) : kn * (d - D);
        this.qp[q] = p; this.qz[q] = z; this.qr[q] = r; this.qA[q] = Math.PI * Math.max(r, 0.3) * len;
        this.qt[q] = p > 0 ? (-muAt(this.ms, this.mk, Math.abs(st.qv[q]), this.stick, p) * p * vt) / Math.sqrt(vt * vt + CREEP * CREEP) : 0;   // on the wall; the rod feels the opposite
        st.qv[q] = this.qs[q] = p > 0 ? vt : 0;
      }
    }
  }
  /** The axial force (N) the wall puts on the rod (+ toward its tip): pressure on slopes and friction, plus the air on its end. */
  axialForce() {
    let F = 0; const o = this.rod.out;
    for (let q = 0; q < this.nq; q++) if (this.qp[q] > 0) { this.rod.at(this.qr[q], this.qz[q]); const l = Math.hypot(o[1], o[2]) || 1; F -= this.qA[q] * (this.qp[q] * (o[2] / l) + this.qt[q] * (o[1] / l)); }
    return F / 1000;
  }
  /** The stored energy (mJ/1000: kPa mm3): elastic + branch + kinetic + contact + holder. For the tests. */
  energy(st) {
    const { nd, n, W, bw, Ks, mass, el, ne, V0, G, G1, K } = this, x = st.x, WD = W - 1, P = new Float64Array(8), g = new Float64Array(8);
    const quad = (u) => { let s = 0; for (let i = 0; i < nd; i++) { const o = i * W; s += 0.5 * Ks[o + WD] * u[i] * u[i]; for (let c = i < bw ? bw - i : 0; c < bw; c++) s += Ks[o + c] * u[i] * u[i - bw + c]; } return s; };
    const d = x.map((v, i) => v - st.y[i]);
    let E = G * quad(x) + G1 * quad(d);
    for (let i = 0; i < n; i++) E += 0.5 * mass[i] * (st.v[2 * i] ** 2 + st.v[2 * i + 1] ** 2);
    for (let q = 0; q < ne; q++) { for (let r = 0; r < 4; r++) { P[2 * r] = x[el[q * 4 + r] * 2]; P[2 * r + 1] = x[el[q * 4 + r] * 2 + 1]; } const V = ringVolume(P, g, null), J = V / V0[q]; E += V0[q] * (0.5 * K * (J - 1) ** 2 - G * J - 0.5 * G); }
    const { nc, m, X } = this.mesh, s2 = TIE.slip ** 2;
    for (let i = 0; i < nc; i++) { const I = 2 * (i * m + m - 1), ar = 2 * Math.PI * X[I] * this.outLen[i], t = x[I + 1] - X[I + 1] - st.e; E += this.tie[i] * ar * s2 * (Math.sqrt(1 + (t * t) / s2) - 1) + Math.PI * this.gripAt[i] * this.outLen[i] * x[I] ** 2; }
    for (let q = 0; q < this.nq; q++) if (this.qp[q] > 0) E += (0.5 * this.qp[q] ** 2 * this.qA[q]) / this.kn;
    if (this.skin) E += this.skin.energy(st.a) + this.skin.kinetic(st.av);
    return E;
  }
  /** The section's rest and present volume (mm3). */
  volume(st) { const P = new Float64Array(8), g = new Float64Array(8); let v = 0, v0 = 0; for (let q = 0; q < this.ne; q++) { for (let r = 0; r < 4; r++) { P[2 * r] = st.x[this.el[q * 4 + r] * 2]; P[2 * r + 1] = st.x[this.el[q * 4 + r] * 2 + 1]; } v += ringVolume(P, g, null); v0 += this.V0[q]; } return [v0, v]; }
}
