// skin.js -- the loose skin over the Stroker's rod, a thin layer solved together with the sleeve's wall (softbody.js; design:
// docs/superpowers/specs/2026-12-23-stroker-anatomy-design.md section 3). Pure, no DOM. Units as there: mm, s, kPa, mN, kg.
//
// WHAT IT IS. Every place s (mm from the tip) of the layer can slide along the rod by w (mm, + toward the tip). w is a sum of
//   MODES smooth shapes with amplitudes a: held at the tuck and at the base, or, where the skin reaches over the glans at rest
//   (skinReachMm > 0), free at its front edge and held at the base. The skin now at s was at S = s + w at rest, so its thickness is
//   H(S) (1 + w'(s)): pushed up it bunches behind the corona and fills the tuck, drawn back it thins. H is the skin's own thickness on
//   the shaft and twice that where it lies folded over the glans. The rod's profile is what a tape reads, skin included, so at rest
//   nothing is added on the shaft (extra = 0); the fold over the glans is added on top.
// ENERGY, minimized by the wall's own implicit step, so none is ever made and a chunk, a seek and playback agree:
//   per mm2 of the rod  SLACK w^2 / 2  +  STOP(loose) (|w| - T(s))+^2 / 2  +  thickness x TENSION (or WRINKLE) w'^2 / 2, and a drag DRAG w_t^2 / 2.
//   T(s) is the travel: skinLooseMm at its largest, nothing at the ends it is held at.
// The sleeve's friction acts between the wall and the SKIN (their relative slip), its pressure squeezes the bunches flat.
//
// FIGURES. Published:
//   - loose tissue under the skin: 4.77 kPa at once, 2.75 kPa relaxed, in tension (rat; Iatridis et al. 2003, Connect. Tissue Res.
//     44:208), a shear modulus of about 1-1.6 kPa; fat under the skin 7.5 kPa in shear (pig; Geerligs et al. 2008, Biorheology 45:677).
//     LAYER lies between them. No figure for this site was found.
//   - skin at small strain: 25-260 kPa by suction (range reported by Kalra et al. 2016, other sites). TENSION is near the low end.
// Estimates (no source found that measures them): the travel's default (skinLooseMm 10) and its fall toward the ends, the thickness
//   (skinMm 1.2; this skin is described as thin and loosely attached, never measured in what was found), SLACK, WRINKLE, DRAG, the
//   layer's thickness in STOP. Change them here when someone measures them.
export const MODES = 6;
const LAYER = 5;                                                       // kPa: the layer under the skin once it is drawn taut
const STOP = (loose) => LAYER / (0.15 + 0.25 * loose);                 // kPa / mm: that layer over a thickness that grows with its slack
const SLACK = 0.04, TENSION = 40, WRINKLE = 8, DRAG = 0.001;           // kPa / mm, kPa, kPa, kPa s / mm
const STRAIN = 0.5, HARD = 400, RHO = 1.1e-6;                          // past this strain it stiffens (kPa); kg / mm3
const EDGE = 8;                                                        // mm: the fold's front edge tapers over this (steeper, and the steps no longer settle)
const TAB = 0.5, QUAD = 2;                                             // mm: the shapes' table, the energy's stations
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), dsm = (x) => (x <= 0 || x >= 1 ? 0 : 6 * x * (1 - x));

/** Is there a layer to solve? Looseness 0 and no reach: none, the rod is as it was. */
export const hasSkin = (body) => body.skinLooseMm > 0 || body.skinReachMm > 0;

export class SkinLayer {
  /** body: validBody's; pen: rodProfile's (profile, tuck, length_mm, glansMm). */
  constructor(body, pen) {
    const L = (this.L = pen.length_mm), h = (this.h = body.skinMm), reach = body.skinReachMm;
    this.r = MODES; this.tuck = pen.tuck; this.over = reach > 0; this.s0 = this.over ? pen.glansMm - reach : pen.tuck; this.loose = body.skinLooseMm; this.stop = STOP(this.loose);
    const s0 = this.s0, len = L - s0, n = (this.n = Math.ceil(L / TAB) + 2), r = MODES;
    this.tab = [0, 1, 2].map(() => new Float64Array(n * r));   // the shapes, their slopes, their curvatures
    for (let i = 0; i < n; i++) { const s = i * TAB; if (s > L || s < s0) { if (this.over && s < s0) for (let k = 0; k < r; k++) this.tab[0][i * r + k] = k % 2 ? -1 : 1; continue; }
      for (let k = 0; k < r; k++) { const c = ((this.over ? k + 0.5 : k + 1) * Math.PI) / len, u = this.over ? L - s : s - s0, g = this.over ? -1 : 1; this.tab[0][i * r + k] = Math.sin(c * u); this.tab[1][i * r + k] = g * c * Math.cos(c * u); this.tab[2][i * r + k] = -c * c * Math.sin(c * u); } }
    const m = Math.floor(len / QUAD); this.st = [];
    for (let i = 0; i < m; i++) { const s = s0 + (i + 0.5) * QUAD, x = (s - s0) / len; this.st.push({ s, area: 2 * Math.PI * pen.profile[Math.round(s)][1] * QUAD, T: this.loose * (this.over ? 1 - x ** 3 : 4 * x * (1 - x)), ph: this.#row(0, s), d1: this.#row(1, s) }); }
    this.M = new Float64Array(r * r); for (const q of this.st) for (let a = 0; a < r; a++) for (let b = 0; b < r; b++) this.M[a * r + b] += q.area * q.ph[a] * q.ph[b];
    this.ph = new Float64Array(r); this.ea = new Float64Array(r); this.e = this.es = this.w = 0;
  }
  #row(d, s) { const u = Math.max(0, Math.min(this.n - 1.001, s / TAB)), i = Math.floor(u), f = u - i, t = this.tab[d], r = this.r; return Float64Array.from({ length: r }, (_, k) => t[i * r + k] * (1 - f) + t[(i + 1) * r + k] * f); }
  /** The skin's thickness at rest at S, and its slope there, into .H .Hp; the part of it the tape measured (on the shaft), into .B .Bp. */
  #rest(S, s) {
    const { h, L, tuck, s0 } = this, base = sm((L - S) / 8), dbase = -dsm((L - S) / 8) / 8, q = sm((S - tuck) / 6), dq = dsm((S - tuck) / 6) / 6;
    if (!this.over) { this.H = h * q * base; this.Hp = h * (dq * base + q * dbase); } else { const f = sm((S - s0) / EDGE), df = dsm((S - s0) / EDGE) / EDGE, t = 2 * f * (1 - q) + q; this.H = h * t * base; this.Hp = h * ((2 * df * (1 - q) - 2 * f * dq + dq) * base + t * dbase); }
    const b = sm((L - s) / 8), p = sm((s - tuck) / 6); this.B = h * p * b; this.Bp = h * ((dsm((s - tuck) / 6) / 6) * b - p * dsm((L - s) / 8) / 8);
  }
  /** At s with amplitudes a: .e (mm the surface stands further out than the rod), .es (its slope along s), .w, and per amplitude .ea (d e / d a) and .ph (d w / d a). */
  at(s, a) {
    const { r, ph, ea, tab } = this, [t0, t1, t2] = tab, u = s / TAB; this.w = this.e = this.es = 0;
    if (u < 0 || u >= this.n - 1.001 || s >= this.L) { ph.fill(0); ea.fill(0); return this; }
    const i = Math.floor(u) * r, f = u - Math.floor(u); let w = 0, w1 = 0, w2 = 0;
    for (let k = 0; k < r; k++) { const p = t0[i + k] + (t0[i + r + k] - t0[i + k]) * f, d = t1[i + k] + (t1[i + r + k] - t1[i + k]) * f; ph[k] = p; ea[k] = d; w += a[k] * p; w1 += a[k] * d; w2 += a[k] * (t2[i + k] + (t2[i + r + k] - t2[i + k]) * f); }
    this.#rest(s + w, s); const g = Math.max(0.1, 1 + w1);
    for (let k = 0; k < r; k++) ea[k] = this.Hp * ph[k] * g + this.H * ea[k];
    this.w = w; this.e = this.H * g - this.B; this.es = this.Hp * g * g + this.H * w2 - this.Bp; return this;
  }
  /** How much of the rod's radius at s is skin at rest (the tape measured it with the rod). */
  under(s) { this.#rest(s, s); return this.B; }
  moved(a, s) { return this.at(s, a).w; }
  extra(a, s) { return this.at(s, a).e; }
  /** The stored energy at a; f (r): less its gradient added, S (r x r): its second derivative added. */
  energy(a, f = null, S = null) {
    const { r, h, stop } = this; let E = 0;
    for (const { area, T, ph, d1 } of this.st) {
      let w = 0, e = 0; for (let k = 0; k < r; k++) { w += a[k] * ph[k]; e += a[k] * d1[k]; }
      const over = Math.max(0, Math.abs(w) - T), sgn = w < 0 ? -1 : 1, kt = h * (e < 0 ? TENSION : WRINKLE), far = Math.max(0, Math.abs(e) - STRAIN), se = e < 0 ? -1 : 1;
      E += area * 0.5 * (SLACK * w * w + stop * over * over + kt * e * e + h * HARD * far * far);
      if (!f) continue;
      const gw = area * (SLACK * w + stop * over * sgn), ge = area * (kt * e + h * HARD * far * se), kw = area * (SLACK + (over > 0 ? stop : 0)), ke = area * (kt + (far > 0 ? h * HARD : 0));
      for (let k = 0; k < r; k++) { f[k] -= gw * ph[k] + ge * d1[k]; const x = kw * ph[k], y = ke * d1[k]; for (let j = 0; j < r; j++) S[k * r + j] += x * ph[j] + y * d1[j]; }
    }
    return E;
  }
  /** The layer's own part of an implicit step from a0 (velocity v0): inertia, energy and drag, into f and S. */
  own(a, a0, v0, dt, f, S) {
    this.energy(a, f, S);
    const { r, M, h } = this, m = (RHO * h) / (dt * dt), c = DRAG / dt;
    for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) { const q = M[i * r + j]; f[i] -= q * (m * (a[j] - a0[j] - dt * v0[j]) + c * (a[j] - a0[j])); S[i * r + j] += q * (m + c); }
  }
  kinetic(v) { const { r, M, h } = this; let E = 0; for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) E += 0.5 * RHO * h * M[i * r + j] * v[i] * v[j]; return E; }
  /** One step with nothing touching it (the tests). */
  free(a, v, dt) {
    const { r } = this, a0 = Float64Array.from(a);
    for (let it = 0; it < 12; it++) { const f = new Float64Array(r), S = new Float64Array(r * r); this.own(a, a0, v, dt, f, S); solveDense(S, f, r); for (let k = 0; k < r; k++) a[k] += f[k]; }
    for (let k = 0; k < r; k++) v[k] = (a[k] - a0[k]) / dt;
  }
}
/** S x = b in place (b becomes x), S symmetric positive definite r x r. */
export function solveDense(S, b, r) {
  for (let i = 0; i < r; i++) { const p = S[i * r + i] || 1e-12; for (let j = i + 1; j < r; j++) { const l = S[j * r + i] / p; if (!l) continue; for (let k = i; k < r; k++) S[j * r + k] -= l * S[i * r + k]; b[j] -= l * b[i]; } }
  for (let i = r - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < r; k++) s -= S[i * r + k] * b[k]; b[i] = s / (S[i * r + i] || 1e-12); }
}
