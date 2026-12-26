// row-drags.js -- what a drag does to a cut and a loop: each one a plan for interact.js draftDrag, snapped to
// rowSnap's list. The same cut drag serves the Shots row, the cut lines over the strokes and the first / last frames row.
import { draftDrag, rowSnap, modsOf } from './interact.js';
import { tl, setShots } from './state.svelte.js';
import { snapTime, move, resize } from './intervals.js';
import { dragCutAt } from './shotlist.js';
import { frameStartOf, navGridOf } from '../../lib/lane.js';

/** Pointer event ev at t -> the time a structure edge lands on (a frame start); the guide shows where it snapped. */
function landing(app, el, t, ev, skip) {
  const sc = rowSnap(app, el.clientWidth, ev, skip), s = snapTime(t, sc.targets, sc.tol, sc.frameMs);
  tl.snap = s.target && { t: s.target.t, label: s.target.label };
  return frameStartOf(s.t, sc.frameMs);
}
/** The cut pressed at c0 (found again by its time, dragCutAt): moved, and selected after (, . nudge it); a click selects it and
 *  goes there. at(): where the cut is now. The marks stay where they are (paw-168y). */
export function cutDrag(app, el, e, c0) {
  let p = null;
  const d = draftDrag({ app, key: 'shots', el, e, label: 'Move cut', write: (l) => setShots(app, l), at: () => p.list[p.i].start_ms, plan: (t, ev) => {
    p = dragCutAt(app.doc.shots, c0, landing(app, el, t, ev, (x) => x.label === 'cut' && Math.abs(x.t - c0) <= 1), Math.max(1, Math.round(app.player.frameMs || 1)));
    return p && p.list !== app.doc.shots ? p.list : null;
  } });
  const at = () => p?.list[p.i].start_ms ?? c0;
  return { ...d, at, end(ev) {
    const moved = d.end(ev);
    tl.cut = at();
    if (!moved) app.player.seek(c0);
    return moved;
  } };
}
/** A loop's body or edge. Ctrl pushes the neighbors along, Alt lets go of a touching one. A click only goes to its start: Ctrl+L
 *  tiles to the range he set. */
export function loopDrag(app, el, e, { id, t0 }, part) {
  const minLen = Math.max(1, Math.round(app.player.frameMs || 1)), dur = Math.max(1, Math.round(app.durationMs));
  return draftDrag({ app, key: 'loops', el, e, label: part === 'body' ? 'Move loop' : 'Resize loop', item: { t0 }, plan: (t, ev, dt) => {
    const list = app.doc.loops ?? [], m = modsOf(ev), sc = rowSnap(app, el.clientWidth, ev, (x) => x.o?.id === id);
    const r = part === 'body' ? move(list, [id], dt, { dur, push: m.push, ...sc }) : resize(list, id, part, t, { dur, minLen, mode: m.edge, ...sc });
    tl.snap = r.snap && { t: r.snap.t, label: r.snap.label };
    return (part === 'body' ? r.dt : r.t !== list.find((x) => x.id === id)?.[part]) ? r.list : null;
  }, at: (l) => l.find((x) => x.id === id)?.[part === 't1' ? 't1' : 't0'] });
}
