// dither-fx.js -- the dither identity (paw-rcjp): the splash field (app/Splash.svelte) and the busy indicator's two masses
// (Spinner.svelte). Then the fills (ditherRect): what the controls are made of. Pure except onFrame / watchLook (browser only); test/dither-fx.test.mjs.
// One rule everywhere (level): a cell is on when its coverage V > T, T = a * wave + b * Bayer. V holds still (or only grows);
// only T moves, so a frozen frame is a still dither and the motion is only cells flipping. Cells are on or off, never blended.

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** The cell geometry in device px: pitch (css px x DPI, at least 2) and the dot, its share of the pitch (at least 1 px),
 *  centered in the cell. -> {cd, s, off}. */
export function ditherGeom(cell = 4, dotPct = 100, dpr = 1) {
  const cd = Math.max(2, Math.round(cell * dpr)), s = Math.min(cd, Math.max(1, Math.round(cd * (dotPct / 100))));
  return { cd, s, off: Math.floor((cd - s) / 2) };
}

export const TAU = Math.PI * 2, cl = (v) => Math.max(0, Math.min(1, v));
export const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (e) => e * e * e * (e * (6 * e - 15) + 10);   // smootherstep: zero speed at both ends of a trade
export const BF = BAYER4.map((v) => (v + 0.5) / 16);
export const B2F = BF.map((b) => (b * 7) % 1);   // a decorrelated rank order: never correlated with BF, so two splits never line up
export const bayer = (i, j) => BF[(j & 3) * 4 + (i & 3)];

/** The rule: 2 lit (V > T), 1 dim (within `dim` under T), 0 off. Only T moves; V is the coverage. */
export const level = (V, T, dim = 0) => (V > T ? 2 : V > T - dim ? 1 : 0);

const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = (t) => t * t * (3 - 2 * t);
export function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y) => 0.6 * vnoise(x, y) + 0.3 * vnoise(x * 2 + 17, y * 2 + 9) + 0.1 * vnoise(x * 4 + 3, y * 4 + 41);

// ---- busy: two masses sharing one body (mockups v6 Migration + v7). 4 css px cells, 10.24 s loop of five trades.
export const LOOP = 10240, STILL_T = 1800;   // STILL_T: the reduced-motion frame, during a hold
const STEP = 2048, TRADE = 1500;
// lobe weights per keyframe; every row sums to 1.6, so mass migrates and never appears; the cycle wraps
const KEYS = [
  [0.7, 0.5, 0.1, 0.0, 0.3],
  [0.3, 0.7, 0.4, 0.0, 0.2],
  [0.0, 0.4, 0.7, 0.4, 0.1],
  [0.1, 0.0, 0.4, 0.7, 0.4],
  [0.5, 0.0, 0.0, 0.4, 0.7],
];
const BIAS = [0.45, -0.35, 0.3, -0.5, 0.15];   // A's territory per trade: positive, A pushes; negative, A yields
/** Which treatment a size gets: the owner swaps them here. mesh does not separate below 48 px. */
export const BUSY = { small: 'hues', large: 'mesh', largeAt: 48 };
/** Under this size (css px) Spinner draws the plain arc: too few 4 px cells for the masses to read. */
export const ARC_BELOW = 20;
export const busyTreatment = (size) => (size >= BUSY.largeAt ? BUSY.large : BUSY.small);

/** The two masses on the cell grid of a size x size css px canvas. treatment 'hues' | 'mesh' (mass B only on the upper
 *  Bayer ranks, so it reads half as dense). still: the reduced-motion frame, whatever t. -> {n, cd, cells: 0 off, 1 A, 2 B}. */
export function pairCells(size, dpr, t, treatment = 'hues', still = false) {
  const { cd } = ditherGeom(4, 100, dpr), n = Math.ceil(size * dpr / cd), cells = new Uint8Array(n * n);
  const R = size / 2, small = size <= 24, tt = still ? STILL_T : t, ph = TAU * tt / LOOP, cp = Math.cos(ph), sp = Math.sin(ph);
  const u = ((tt % LOOP) + LOOP) % LOOP, k0 = Math.floor(u / STEP), e = ease(cl((u - k0 * STEP) / TRADE)), k1 = (k0 + 1) % 5;
  const w = KEYS[k0].map((a, k) => a + (KEYS[k1][k] - a) * e), phi = TAU * (k0 + e) / 5, bias = BIAS[k0] + (BIAS[k1] - BIAS[k0]) * e;
  const ring = small ? 0.34 : 0.3, s2 = (small ? 0.4 : 0.38) ** 2, gain = small ? 1.4 : 2.2, mesh = treatment === 'mesh';
  const c = [0, 1, 2, 3, 4].map((k) => {
    const a = TAU * k / 5 + 0.3 * Math.sin(ph + k);
    return [ring * Math.cos(a) + 0.07 * Math.cos(2 * ph + 2 * k), ring * Math.sin(a) + 0.07 * Math.sin(ph * (1 + (k & 1)) + k)];
  });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = ((i * cd + cd / 2) / dpr - R) / R, dy = ((j * cd + cd / 2) / dpr - R) / R, r = Math.hypot(dx, dy);
    if (r >= (small ? 1.42 : 1)) continue;
    const wx = dx + 0.12 * (fbm(dx * 2 + 0.8 * cp + 3, dy * 2 + 0.8 * sp) - 0.5), wy = dy + 0.12 * (fbm(dx * 2 + 0.8 * sp + 9, dy * 2 - 0.8 * cp + 1) - 0.5);
    let F = 0;
    for (let k = 0; k < 5; k++) { const ex = wx - c[k][0], ey = wy - c[k][1]; F += w[k] * Math.exp(-(ex * ex + ey * ey) / s2); }
    const tissue = fbm(dx * 4 + 1.5 * cp + 11, dy * 4 + 1.5 * sp + 7) - 0.5;
    const Fp = gain * F * (1 + 0.5 * tissue) - (small ? 0 : 2 * ss(0.78, 1, r));   // the last term thins cells to zero before the edge
    const q = (j & 3) * 4 + (i & 3), B = BF[q];
    if (level(Fp, 0.18 + 0.62 * B) !== 2) continue;
    // whose cell: a spiral split pushed by the bias, roughened by slow noise; at 20 px and under, plain halves
    const sv = Math.cos(Math.atan2(wy, wx) - phi + (small ? 0 : 2.4 * r)) + bias + 0.6 * (fbm(dx * 2.5 - cp + 21, dy * 2.5 + sp + 4) - 0.5);
    cells[j * n + i] = ss(-0.45, 0.45, sv) > B2F[q] ? 1 : mesh && B >= 0.5 ? 0 : 2;
  }
  return { n, cd, cells };
}

// ---- splash (mockup v3): the field grows with the load and breathes; bands of flips flow out of the logo. 2 css px cells.
export const SPLASH_LOOP = 10240, SPLASH_DIM = 0.16;
const K = 16;   // the smooth fields are sampled every K cells and interpolated; the threshold stays per cell
const COS = Float32Array.from({ length: 1024 }, (_, k) => 0.5 + 0.5 * Math.cos(TAU * k / 1024));

/** The splash field for a W x H css px canvas: cells 0 off, 1..4 dim, 5..8 lit (hue steps far to near). prog 0..1 the load,
 *  logoHalf the logo's half size in css px, still: the threshold frozen (reduced motion; only prog grows the field).
 *  prev: the last result, its buffers reused at the same size. -> {nx, ny, cd, cells} */
export function splashCells(W, H, dpr, t, prog, logoHalf, still = false, prev = null) {
  const { cd } = ditherGeom(2, 100, dpr), nx = Math.ceil(W * dpr / cd), ny = Math.ceil(H * dpr / cd);
  const NX = Math.ceil(nx / K) + 1, NY = Math.ceil(ny / K) + 1;
  const same = prev && prev.nx === nx && prev.ny === ny;
  const cells = same ? prev.cells : new Uint8Array(nx * ny), nA = same ? prev.nA : new Float32Array(NX * NY), nQ = same ? prev.nQ : new Float32Array(NX * NY);
  const rA = same ? prev.rA : new Float32Array(NX), rQ = same ? prev.rQ : new Float32Array(NX);
  const p = cl(prog), tt = still ? 0 : t, ph = TAU * tt / SPLASH_LOOP, cp = Math.cos(ph), sp = Math.sin(ph);
  const cx = W / 2, cy = H / 2, U = Math.hypot(W, H) / 2, m0 = logoHalf * 1.3, m1 = m0 + 0.09 * U, r0 = m0 / U;
  const R = r0 + 0.08 + (1.35 - r0) * p ** 1.2, soft = 0.12 + 0.3 * p, shift = 4 * tt / SPLASH_LOOP;
  const Vmax = (0.26 + 0.3 * p) * (still ? 1 : 0.93 + 0.07 * Math.cos(TAU * tt / 5120));
  const mid = (k) => (k * cd + cd / 2) / dpr;
  // nodes: A the mottle, Q the band phase (outward radius + the warp); both smooth at the scale of K cells
  for (let J = 0; J < NY; J++) for (let I = 0; I < NX; I++) {
    const x = mid(I * K), y = mid(J * K), xn = x / U, yn = y / U, r = Math.hypot(x - cx, y - cy) / U;
    nA[J * NX + I] = 0.7 + 0.3 * fbm(xn * 1.6 + 0.5 * cp, yn * 1.6 + 0.5 * sp);
    nQ[J * NX + I] = 3.2 * r + 1.1 * fbm(xn * 2.4 + 0.9 * cp, yn * 2.4 + 0.9 * sp);
  }
  const step = cd / dpr, x0 = step / 2 - cx, m0q = m0 * m0, im = 1 / (m1 - m0), e0 = R - soft, ie = 1 / soft, iU = 1 / U, sh = 1 - (shift % 1), iR = 1 / R, p125 = 1.25 * p;
  for (let j = 0; j < ny; j++) {
    const J = (j / K) | 0, fy = (j - J * K) / K, o0 = J * NX, o1 = o0 + NX;
    for (let I = 0; I < NX; I++) { rA[I] = nA[o0 + I] + (nA[o1 + I] - nA[o0 + I]) * fy; rQ[I] = nQ[o0 + I] + (nQ[o1 + I] - nQ[o0 + I]) * fy; }
    const dy = j * step + x0 + cx - cy, dyq = dy * dy, row = j * nx, bq = (j & 3) * 4;
    cells.fill(0, row, row + nx);
    for (let I = 0, i = 0; i < nx; I++) {
      const a0 = rA[I], da = (rA[I + 1] - a0) / K, q0 = rQ[I] + sh, dq = (rQ[I + 1] - rQ[I]) / K;
      for (let c = 0; c < K && i < nx; c++, i++) {
        const dx = i * step + x0, d2 = dx * dx + dyq;
        if (d2 <= m0q) continue;
        const rp = Math.sqrt(d2), r = rp * iU;
        if (r >= R) continue;
        let k = 1;
        if (rp < m1) { const u = (rp - m0) * im; k = u * u * (3 - 2 * u); }
        if (r > e0) { const u = (r - e0) * ie; k *= 1 - u * u * (3 - 2 * u); }
        const B = BF[bq + (i & 3)], lv = level(Vmax * k * (a0 + da * c), 0.3 * COS[((q0 + dq * c) * 1024 | 0) & 1023] + 0.7 * B, SPLASH_DIM);
        if (!lv) continue;
        // hue: a smooth value, ordered-dithered between its four steps so no contour shows
        const f = 1 - r * iR, h = (Math.min(1, 0.1 + p125 * f * Math.sqrt(f)) * 2.999 + B2F[bq + (i & 3)]) | 0;
        cells[row + i] = (lv === 2 ? 5 : 1) + (h > 3 ? 3 : h);
      }
    }
  }
  return { nx, ny, cd, cells, nA, nQ, rA, rQ };
}

// ---- fills (paw-sefm1; docs/superpowers/specs/2026-12-23-dither-in-the-ui-design.md): what a control is made of. A value sets
// how many cells are lit; no clock. Dither.svelte is the same thing as an element.
export const CELL = 2;   // css px: the one cell size of every fill (3 device px at 150 %)
/** Settings > Interface > Dither fills (core-commands.js applyLook sets html[data-dither]). Off: draw the flat fill. */
export const ditherOn = () => globalThis.document?.documentElement.dataset.dither !== 'off';
/** Fill x, y, w, h (the canvas's own units, whatever its transform) with cells of one ink on the device-pixel grid.
 *  cov: how many cells are lit, 0..1, or (px, py) -> 0..1 at a cell's center, css px from the rectangle's corner.
 *  ox, oy: where the grid starts, in the canvas's units: a block that pans with its content passes its own corner, or its
 *  cells flicker as it moves. -> false when Dither fills is off, nothing drawn: `if (!ditherRect(...)) flat()`. */
export function ditherRect(g, x, y, w, h, cov, ink, ox = 0, oy = 0) {
  if (!ditherOn()) return false;
  const dpr = globalThis.devicePixelRatio || 1, { cd } = ditherGeom(CELL, 100, dpr), m = g.getTransform(), R = Math.round;
  const x0 = R(m.a * x + m.e), y0 = R(m.d * y + m.f), x1 = R(m.a * (x + w) + m.e), y1 = R(m.d * (y + h) + m.f);
  const gx = R(m.a * ox + m.e), gy = R(m.d * oy + m.f), at = typeof cov === 'function' ? cov : () => cov;
  const ca = Math.max(x0, 0), cb = Math.min(x1, g.canvas.width);   // cells off the canvas are never computed
  if (!(cb > ca) || !(y1 > y0)) return true;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = ink; g.beginPath();
  for (let j = Math.floor((y0 - gy) / cd); gy + j * cd < y1; j++) {
    const top = Math.max(y0, gy + j * cd), bot = Math.min(y1, gy + (j + 1) * cd), py = (gy + (j + 0.5) * cd - y0) / dpr;
    let run = null;   // lit neighbors are one rectangle
    for (let i = Math.floor((ca - gx) / cd); ; i++) {
      const l = gx + i * cd, on = l < cb && at((l + cd / 2 - x0) / dpr, py) > bayer(i, j);
      if (on) run ??= Math.max(ca, l);
      else if (run !== null) { g.rect(run, top, Math.min(cb, l) - run, bot - top); run = null; }
      if (l >= cb) break;
    }
  }
  g.fill(); g.restore();
  return true;
}

// ---- browser only: one shared frame clock (every indicator in step), and the theme / motion watch
const subs = new Set();
let raf = 0, t0 = 0, last = -1e9;
const FRAME_MS = 30;   // cells flip discretely: ~30 fps is all the motion needs
function frame(now) {
  raf = subs.size ? requestAnimationFrame(frame) : 0;
  if (now - last < FRAME_MS) return;
  last = now;
  for (const f of subs) f(now - t0);
}
/** Call f(t ms) about every 30 ms while subscribed. -> off() */
export function onFrame(f) {
  subs.add(f);
  if (!t0) t0 = performance.now();
  if (!raf) raf = requestAnimationFrame(frame);
  return () => { subs.delete(f); };
}
/** Reduced motion as the kit has it: the OS setting or data-motion="reduce" zero --t-slow. */
export const reducedAt = (el) => getComputedStyle(el).getPropertyValue('--t-slow').trim() === '0ms';
/** Call fn when the theme, the motion or the Dither fills setting changes. -> off() */
export function watchLook(fn) {
  const mo = new MutationObserver(() => fn()), mq = matchMedia('(prefers-reduced-motion: reduce)');
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-motion', 'data-dither'] });
  mq.addEventListener('change', fn);
  return () => { mo.disconnect(); mq.removeEventListener('change', fn); };
}
/** An element's CSS color (a token var, currentColor, any color) as the canvas fill string 'rgb(r, g, b)'. */
export function colorAt(el, css) {
  const was = el.style.color;
  el.style.color = css;
  const c = getComputedStyle(el).color;
  el.style.color = was;
  return c;
}
