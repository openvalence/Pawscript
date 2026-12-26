// cut-lines.js -- the full-height cut lines' layout (CutLines.svelte, paw-168y.3): one per cut in view; where lines would touch (a
// long video zoomed out) they thin, and the selected cut always shows.
import { msToX } from '../../lib/lane.js';
import { joinsOf, withTidy, unfilled } from '../../lib/join.js';

/** {cuts} (shots.js boundaryTimes), the view, the rows' width px, the selected cut's time (tl.cut) -> [{x, sel}] sorted by x; at
 *  most one line per `gap` px. */
export function cutLines({ cuts = [] }, view, w, sel = null, gap = 3) {
  const all = [];
  for (const t of cuts) {
    const x = msToX(view, w, t);
    if (x >= -1 && x <= w + 1) all.push({ x, sel: sel != null && Math.abs(t - sel) < 1 });
  }
  // the selected one first: each takes its place unless one already sits within gap px
  const rank = (l) => (l.sel ? 0 : 1);
  const out = [];
  for (const l of [...all].sort((a, b) => rank(a) - rank(b) || a.x - b.x)) if (!out.some((o) => Math.abs(o.x - l.x) < gap)) out.push(l);
  return out.sort((a, b) => a.x - b.x);
}
/** Does the timeline draw the full-height overlay (CutLines) in this tab? Not in Scenes: there the Actions and
 *  shots row draws its own lines in its shot band (paw-168y.2). */
export const overlayCuts = (mode) => mode !== 'scenes';

// ---- the stroke window's cut layer (CutLinesLane, z 50): what a press there takes (paw-7h8im) ----
/** The Join marker at the foot of each cut on the stroke lane: a diamond MARK px across the middle, its bottom tip 2 px above the plot's
 *  bottom (y from h - 2 - 2 MARK to h - 2). A marker (a click selects the Join, nothing drags): painted as an outline at the bottom
 *  of the handle layers and pressed after every handle above it and after a point. */
export const JOIN_MARK = 7;
/** The Join cut whose marker is at (x, y) in the stroke window, or null; never where a point is grabbable (pointAt). */
export function joinAt(joins, X, h, x, y, pointAt = () => false) {
  if (y < h - 2 * JOIN_MARK - 6 || pointAt(x, y)) return null;
  let best = null, bd = JOIN_MARK + 3;
  for (const c of joins) { const d = Math.abs(X(c) - x); if (d < bd) { bd = d; best = c; } }
  return best;
}
/** The boundary index (1..) of the cut or camera move under x within hit px (a full-height line), or -1; never where a point is
 *  grabbable (pointAt): a point on a cut is the point's, the line is the rest of its height. */
export function cutAt(starts, X, x, y, pointAt = () => false, hit = 4) {
  if (pointAt(x, y)) return -1;
  let best = -1, bd = hit + 1;
  for (let i = 1; i < starts.length; i++) { const d = Math.abs(X(starts[i]) - x); if (d < bd) { bd = d; best = i; } }
  return best;
}

/** paw-l2we5: the Join marker's menu at cut c: Fill this cut again, when this cut's own override turned its fill off (Remove this
 *  stroke on a stroke only its fill drew); it puts back exactly what the override had. -> items or null. */
export function joinMenu(app, c) {
  const j = joinsOf(app.doc.shots || [], app.doc.finish?.joins).find((q) => q.at === c);
  return j && unfilled(app.doc.finish, j) ? [{ label: 'Fill this cut again', tip: 'The Join draws its strokes across this cut again',
    run: () => { app.transact('Fill this cut again', () => { app.doc.finish = withTidy(app.doc.finish, j, true); }); app.usage?.note('strokes:fillCutAgain', { cut: j.at }); } }] : null;
}
