// lane-stack.js -- paw-7h8im: one order on the stroke window for what is painted
// on top and what a press takes, so they never disagree. The layers (app/plugins.js strokeOverlays, by z: run boxes 10, cut lines
// and the Join markers 50, Autorange's band 55, the selected modifier's handles 60) paint bottom-up and are asked top-down; the
// lane's own selection box handles and depth handles, grip and bar (its over canvas, painted over every layer) are asked before them.
//   - A marker that only selects (the Join at a cut's foot) sits at the bottom: an outline in the lowest layer, pressed last.
//   - A point is the lane's own (painted under the layers); a layer it sits under yields its press (geom.pointAt) and paints over it
//     as an outline only, so what the press takes is what shows. A level-curve knot on the Track tab (the claim layer) is the same:
//     geom.pointAt is true on it too (paw-tx09c).
//   - Inside a layer the press takes the handle nearest the pointer (a tie: the one painted later) and that handle (hot) is painted
//     last (Autorange's band instead takes what is under the pointer by kind, a key before an end bar before an edge: range-edit.js
//     rangeHitAt); two handles that would sit on the same spot from either side of a time (a piece's end and the next one's start, a fade
//     start on a corner) are set a few px apart, so each keeps a spot of its own.
//   - A full-height 1 px line (a cut, the playhead) covers nothing: a glyph on it takes the press, the line keeps the rest of its height.

/** The handle of list a press at (x, y) takes: the nearest whose center is within its reach (q.r ?? r), a tie to the later one
 *  (painted on top). xy(q) -> [x, y]. */
export function nearest(list, x, y, xy = (q) => [q.x, q.y], r = 11) {
  let best = null, d = Infinity;
  for (const q of list) { const [qx, qy] = xy(q), k = Math.hypot(qx - x, qy - y); if (k <= (q.r ?? r) && k <= d) { d = k; best = q; } }
  return best;
}
/** The paint order of list: the hot handle (the one a press at the pointer takes) last, so it is on top. */
export const paintOrder = (list, hot, id = (q) => q.id) => (hot == null ? list : [...list.filter((q) => id(q) !== hot), ...list.filter((q) => id(q) === hot)]);
/** Px a glyph moves in from its own edge of a span when another sits at the same time from the other side (the next span's start, a
 *  fade beside a corner), at most half the span's width. */
export const inward = (x0, x1, side, px = 4) => (side === 0 ? 1 : -1) * Math.min(px, Math.max(0, Math.abs(x1 - x0) / 2));

/** Half sizes of the glyphs (px). */
const HALF = { dot: [6, 6], hpill: [9, 4], vpill: [4, 9], diamond: [7, 7], tri: [7, 7] };
/** The handle a press takes: the nearest within r px, but beside its glyph a script point there (pointAt(x, y)) takes the press. */
export function pressed(list, x, y, xy, r, pointAt = () => false) {
  const q = nearest(list, x, y, xy, r);
  if (!q) return null;
  const [qx, qy] = xy(q), [rx, ry] = q.small ? [5, 5] : HALF[q.glyph];
  return (Math.abs(x - qx) <= rx + 1 && Math.abs(y - qy) <= ry + 1) || !pointAt(x, y) ? q : null;
}
/** Where each handle is painted and pressed so that none covers another and each can be reached: list [{id, glyph, x, y, small?}] at their true
 *  spots; area {left, right, h (the lane, px), x0, x1 (the span)}. A dot, a diamond and a triangle say a time and a level: they stay. A pill says one
 *  of the two, so it gives way along the other: one that goes up / down is held in the part of the span that is in view and steps left or
 *  right, one that goes left / right steps up or down; where that way is full (a short lane), a little across as well. -> Map id -> [x, y]. */
export function spread(list, { left = 0, right, h, x0 = left, x1 = right }, gap = 3) {
  const out = new Map(), boxes = [], a = Math.max(x0, left), b = Math.min(x1, right), lim = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const pill = (q) => q.glyph === 'hpill' || q.glyph === 'vpill';
  for (const q of [...list.filter((x) => !pill(x)), ...list.filter(pill)]) {
    const [rx, ry] = q.small ? [5, 5] : HALF[q.glyph], flat = q.glyph === 'hpill';
    let x = flat && b > a ? lim(q.x, a + rx + 2, b - rx - 2) : q.x, y = lim(q.y, ry + 1, h - ry - 1);
    const free = (X, Y) => X >= left + rx && X <= right - rx && Y >= ry && Y <= h - ry && !boxes.some((r) => Math.abs(r.x - X) < r.rx + rx + gap && Math.abs(r.y - Y) < r.ry + ry + gap);
    if (pill(q) && q.x > left - 20 && q.x < right + 20) {
      const steps = (max) => Array.from({ length: max / 4 + 1 }, (_, k) => [k * 4, -k * 4]).flat();
      const at = steps(flat ? 12 : 48).flatMap((o) => steps(flat ? 240 : h - (h % 4)).map((k) => (flat ? [x + k, y + o] : [x + o, y + k]))).find(([X, Y]) => free(X, Y));
      if (at) [x, y] = at;
    }
    out.set(q.id, [x, y]);
    boxes.push({ x, y, rx, ry });
  }
  return out;
}
/** Where a label (tw px wide, 16 tall) goes beside the glyph at (x, y): right, left, over, under it, the first that is inside the lane and covers none of
 *  `taken` ({x0, x1, y0, y1}); none does: null, or with `must` the first inside. -> {x0, x1, y0, y1}. */
export function labelSpot(x, y, tw, { left = 0, right, h }, taken, must = false) {
  const W = tw + 6, box = (bx, by) => ({ x0: bx, x1: bx + W, y0: by, y1: by + 16 }), cx = Math.min(Math.max(x - W / 2, left), Math.max(left, right - W));
  const all = [box(x + 12, y - 8), box(x - 12 - W, y - 8), box(cx, y - 28), box(cx, y + 12), box(x + 12, y + 8), box(x + 12, y - 24)].filter((r) => r.x0 >= left && r.x1 <= right && r.y0 >= 0 && r.y1 <= h);
  return all.find((r) => !taken.some((q) => r.x0 < q.x1 && q.x0 < r.x1 && r.y0 < q.y1 && q.y0 < r.y1)) ?? (must ? all[0] ?? box(Math.min(Math.max(left, x + 12), Math.max(left, right - W)), Math.min(Math.max(0, y - 8), h - 16)) : null);
}
