// core.js: what the parts share. Colors come from css/base.css, so a drawing follows the theme.
export const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
export const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, u) => a + (b - a) * u;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const saver = () => !!navigator.connection?.saveData;
/** PCHIP through [[ms, position], ...], the curve a device plays between the points, worked out as the program does it (packages/device/feed.js):
 *  the slope at every point. round: the last point is the first one again, a period later */
export function slopes(P, round) {
  const n = P.length, m = new Float64Array(n), T = P[n - 1][0] - P[0][0], Q = (k) => (k < 0 ? [P[n - 2][0] - T, P[n - 2][1]] : k >= n ? [P[1][0] + T, P[1][1]] : P[k]);
  for (let k = round ? 0 : 1; k < (round ? n : n - 1); k++) {
    const p = Q(k - 1), q = Q(k), r = Q(k + 1), h1 = q[0] - p[0], h2 = r[0] - q[0], d1 = (q[1] - p[1]) / h1, d2 = (r[1] - q[1]) / h2;
    if (h1 > 0 && h2 > 0 && d1 * d2 > 0) m[k] = 3 * (h1 + h2) / ((2 * h2 + h1) / d1 + (h2 + 2 * h1) / d2);
  }
  return m;
}
/** draws it from point k - 1, where the pen stands, to point k */
export const bend = (g, P, m, k, X, Y) => { const [a, p] = P[k - 1], [b, q] = P[k], h = (b - a) / 3; g.bezierCurveTo(X(a + h), Y(p + m[k - 1] * h), X(b - h), Y(q - m[k] * h), X(b), Y(q)); };
/** the position on it at ms */
export const along = (P, m, t) => { let a = 0, b = P.length - 1; while (b - a > 1) { const i = (a + b) >> 1; P[i][0] <= t ? a = i : b = i; } const h = P[b][0] - P[a][0] || 1, u = cl((t - P[a][0]) / h), v = u * u, w = v * u; return (2 * w - 3 * v + 1) * P[a][1] + (w - 2 * v + u) * h * m[a] + (3 * v - 2 * w) * P[b][1] + (w - v) * h * m[b]; };
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + .5) / 16);   // the app's dither (dither-fx.js)

const dark = matchMedia('(prefers-color-scheme: dark)'); let ink = {};
/** a color of the theme by its name: ink('--highlight') */
export const color = (n) => (ink[n] ||= getComputedStyle(document.documentElement).getPropertyValue(n).trim());
export const speed = (v) => color(`--spd-${Math.min(8, (v / 45) | 0)}`);   // units a second
export const onTheme = (fn) => dark.addEventListener('change', () => { ink = {}; fn(); });

/** a file of data, by the address with its hash (the import map of the page) */
export const load = async (u) => { const r = await fetch(import.meta.resolve(u)); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };

/** the published script of the sample, [[ms, position], ...]; one request for the page */
let script; export const getScript = () => (script ||= load('/media/script.json'));

/** after the page has loaded and the browser is idle: for data the first picture does not need */
export const later = () => new Promise((go) => { const f = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 200)); if (document.readyState === 'complete') f(); else addEventListener('load', f, { once: true }); });

// on a phone the long lists begin closed: details[data-fold], open in the page so that they can be read without the script
if (matchMedia('(max-width: 860px)').matches) for (const d of $$('details[data-fold]')) d.open = false;
// a link to something in a closed list opens the list
const reveal = () => { const id = location.hash.slice(1); for (let e = id && document.getElementById(id); e; e = e.parentElement) if (e.localName === 'details') e.open = true; };
reveal(); addEventListener('hashchange', reveal); addEventListener('click', (e) => { if (e.target.closest?.('a[href^="#"]')) setTimeout(reveal); });

/** a slider that lets a finger scroll the page: it moves with a finger that goes sideways, or at a tap. fn: called with every new value */
export function slider(el, fn) {
  let from = null, was;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { from = e; was = el.value; } });
  el.addEventListener('pointermove', (e) => { if (from && Math.abs(e.clientX - from.clientX) > 8) { from = null; fn(); } });
  el.addEventListener('pointerup', () => { if (from) { from = null; fn(); } });
  el.addEventListener('pointercancel', () => { if (from) { from = null; el.value = was; } });
  el.addEventListener('input', () => { if (!from) fn(); });
}
