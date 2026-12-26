// dev/curve.mjs -- the line of a script as a device plays it, for the guide's pictures and films: the PCHIP curve of packages/device/feed.js as an
// SVG path (a canvas strokes it too: new Path2D(d)). A line that is sampled on every frame, like the true motion of a clip, needs none of it.
import { pchipAt, pchipSlopes } from '../packages/device/feed.js';

const points = (s) => s.map((p) => (Array.isArray(p) ? { at: p[0], pos: p[1] } : p));

/** Script s ([[ms, position]] or [{at, pos}]) as a path: from each point to the next a Bezier with its handles a third of the way along the slopes.
 *  X(ms), Y(position): to the picture. t0, t1 (ms): only the stretches seen between them, with the slopes of the whole script. */
export function curvePath(s, X = (t) => t, Y = (p) => p, t0 = -Infinity, t1 = Infinity) {
  const P = points(s), m = pchipSlopes(P), xy = (t, p) => `${X(t).toFixed(1)} ${Y(p).toFixed(1)}`; let d = '';
  for (let k = 1; k < P.length; k++) {
    const a = P[k - 1], b = P[k], h = (b.at - a.at) / 3; if (b.at < t0 || a.at > t1) continue;
    d += `${d ? '' : 'M' + xy(a.at, a.pos)}C${xy(a.at + h, a.pos + m[k - 1] * h)} ${xy(b.at - h, b.pos - m[k] * h)} ${xy(b.at, b.pos)}`;
  }
  return d;
}
/** The position on it at ms t. */
export const curveAt = (s, t) => pchipAt(points(s), t);
