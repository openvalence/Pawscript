// _curve.mjs: the curve a device plays between the points of a script (PCHIP), as an SVG path. The same formula as js/core.js and the program's packages/device/feed.js
/** P: [[ms, position], ...] -> the slope at every point; round: the last point is the first one again, a period later */
export function slopes(P, round) {
  const n = P.length, m = new Array(n).fill(0), T = P[n - 1][0] - P[0][0], Q = (k) => (k < 0 ? [P[n - 2][0] - T, P[n - 2][1]] : k >= n ? [P[1][0] + T, P[1][1]] : P[k]);
  for (let k = round ? 0 : 1; k < (round ? n : n - 1); k++) {
    const p = Q(k - 1), q = Q(k), r = Q(k + 1), h1 = q[0] - p[0], h2 = r[0] - q[0], d1 = (q[1] - p[1]) / h1, d2 = (r[1] - q[1]) / h2;
    if (h1 > 0 && h2 > 0 && d1 * d2 > 0) m[k] = 3 * (h1 + h2) / ((2 * h2 + h1) / d1 + (h2 + 2 * h1) / d2);
  }
  return m;
}
/** the position on it at ms */
export function along(P, m, t) { let k = P.findIndex(([a]) => a > t); if (k < 1) return P[k < 0 ? P.length - 1 : 0][1]; const [a, p] = P[k - 1], [b, q] = P[k], h = b - a, u = (t - a) / h, v = u * u, w = v * u; return (2 * w - 3 * v + 1) * p + (w - 2 * v + u) * h * m[k - 1] + (3 * v - 2 * w) * q + (w - v) * h * m[k]; }
/** the points i0 .. i1 of it as a path; X, Y: to the picture, f: digits */
export function path(P, m, X, Y, i0 = 0, i1 = P.length - 1, f = 1) {
  const at = (t, v) => `${X(t).toFixed(f)} ${Y(v).toFixed(f)}`; let d = `M${at(...P[i0])}`;
  for (let k = i0 + 1; k <= i1; k++) { const [a, p] = P[k - 1], [b, q] = P[k], h = (b - a) / 3; d += `C${at(a + h, p + m[k - 1] * h)} ${at(b - h, q - m[k] * h)} ${at(b, q)}`; }
  return d;
}
