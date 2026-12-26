// lod.js -- paw-tog0 (owner: "you have to zoom in far to get to handles and names and markers to appear"): the timeline rows'
// level of detail, in one place (test/lod.test.mjs). A mark is never hidden by the zoom as a whole (one 6-frame shot anywhere
// used to turn every grip and number of the Shots strip off): each mark is kept while it has room, marks that would collide
// are thinned by priority (selected / hovered / near the pointer always, cuts before camera moves), a label takes its parts
// while they fit its room and keeps a few letters behind an ellipsis before it goes.

/** Greedy thinning: items [{x0, x1, pri = 0, force, skip}] (px), each kept when it stays `gap` px clear of every kept one; forced
 *  items first and always, then by priority, then left to right; skip: never kept. -> boolean[] (kept), in items' order. */
export function thin(items, gap = 0) {
  const order = items.map((_, i) => i).sort((a, b) => (items[b].force ? 1 : 0) - (items[a].force ? 1 : 0) || (items[b].pri ?? 0) - (items[a].pri ?? 0) || items[a].x0 - items[b].x0);
  const keep = new Array(items.length).fill(false), kept = [];   // kept: [x0, x1] sorted by x0
  for (const i of order) {
    const { x0, x1, force, skip } = items[i];
    if (skip) continue;
    let lo = 0, hi = kept.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (kept[m][0] < x0) lo = m + 1; else hi = m; }
    if (!force && ((lo > 0 && kept[lo - 1][1] + gap > x0) || (lo < kept.length && x1 + gap > kept[lo][0]))) continue;
    kept.splice(lo, 0, [x0, x1]); keep[i] = true;
  }
  return keep;
}

/** Two drawn grips (6 px pills, scenes-hit.js pillOf) stay this far apart; closer, the lower priority one is a plain line
 *  until the pointer comes near it (rowNear grows it: it is drawn whenever it is the one a press would take). */
export const GRIP_GAP = 8;
/** The cuts whose grip is drawn: cuts [{i, x, force}] (sorted by x) -> Set(i). force: selected, hovered, near the pointer (always
 *  drawn). A cut crowded on both sides (a run of shots under `gap` px: a long video zoomed out) is a plain line, so the run reads as
 *  lines and numbers, not a comb of pills; two that crowd only each other (a very short shot) keep one grip. */
const denseAt = (cuts, k, gap) => k > 0 && k < cuts.length - 1 && cuts[k].x - cuts[k - 1].x < gap && cuts[k + 1].x - cuts[k].x < gap;
/** paw-7gwt: the cuts a press may take by their grip: cuts [{i, x, force}] (sorted by x) minus the crowded ones shownGrips draws as
 *  plain lines (a forced one, the selected cut, stays). Zoomed out on a long video every x is within reach of some cut: a press
 *  there selects shots, it does not grab a line that shows no grip. */
export const grippable = (cuts, gap = GRIP_GAP) => cuts.filter((c, k) => c.force || !denseAt(cuts, k, gap));
export function shownGrips(cuts, gap = GRIP_GAP) {
  const dense = (k) => denseAt(cuts, k, gap);
  const keep = thin(cuts.map((c, k) => ({ x0: c.x, x1: c.x, pri: 1, force: !!c.force, skip: !c.force && dense(k) })), gap);
  return new Set(cuts.filter((c, k) => keep[k]).map((c) => c.i));
}

/** The labels along a strip: items [{x (start px), room (px it may run to), parts: [advance px] (the number first, then its
 *  glyphs), pri, force}]. Each takes its parts while they fit its room (no number: no label); labels that would overlap are
 *  thinned (thin, `gap` px). -> parts shown per item (0 = none). */
export function layoutLabels(items, gap = 3) {
  const n = items.map((it) => { let x = it.x, k = 0; for (const p of it.parts) { if (x + p > it.room) break; x += p; k++; } return k; });
  const idx = items.map((_, j) => j).filter((j) => n[j] > 0);
  const keep = thin(idx.map((j) => ({ x0: items[j].x, x1: items[j].x + items[j].parts.slice(0, n[j]).reduce((a, b) => a + b, 0), pri: (items[j].force ? 2 : 0) + (items[j].pri ?? 0) })), gap);   // forced ones first, never one on another: text on text reads as neither
  const out = new Array(items.length).fill(0);
  idx.forEach((j, k) => { if (keep[k]) out[j] = n[j]; });
  return out;
}

/** Where the last label at or left of shot i ends (ends: px by shot, holes where none is drawn): a shot with no label of its own may have
 *  an earlier shot's running over it, any number of narrow shots back. */
export function endBefore(ends, i) {
  for (let k = i; k >= 0; k--) if (ends[k] != null) return ends[k];
  return -Infinity;
}

// text widths, cached per font (canvas measureText is the cost of a dense row): cleared when it grows past a few thousand
const widths = new Map();
/** ctx.measureText(s).width for ctx's current font, cached. */
export function textW(ctx, s) {
  const k = ctx.font + '\u0000' + s;
  let v = widths.get(k);
  if (v === undefined) { if (widths.size > 4000) widths.clear(); widths.set(k, (v = ctx.measureText(s).width)); }
  return v;
}
/** text fitted into room px: whole, else cut with an ellipsis keeping at least `min` characters, else ''. */
export function fitText(ctx, text, room, min = 3) {
  if (!text || !(room > 0)) return '';
  if (textW(ctx, text) <= room) return text;
  let lo = 0, hi = text.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (textW(ctx, text.slice(0, m).trimEnd() + '…') <= room) lo = m; else hi = m - 1; }
  return lo >= Math.min(min, text.length) ? text.slice(0, lo).trimEnd() + '…' : '';
}
