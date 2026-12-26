// strip-drags.js -- what a drag does on the run strip: a piece's end, a flipped stretch's end, a re-normalize marker. Each is a plan
// for interact.js draftDrag, snapped to rowSnap's list, like timeline/row-drags.js for the rows above.
import { draftDrag, rowSnap, modsOf, timeAt } from '../timeline/interact.js';
import { tl } from '../timeline/state.svelte.js';
import { frameLen, navGridOf } from '../../lib/lane.js';
import { snapEnd, nudgedAt } from './run-box.js';

const guide = (s) => { tl.snap = s && { t: s.t, label: s.label }; };
/** Range r's end (0 start, 1 end), kept inside what its run tracked. */
export function pieceEndDrag(app, tr, el, e, r, end) {
  const ext = tr.editExtent(r.run), at = (d) => (end ? d.t1 : d.t0), label = `Resize ${tr.pieceNo(r.id)} ${end ? 'end' : 'start'}`;
  return draftDrag({ app, el, e, item: { t0: at(r) }, at, show: (d) => { tr.rangeDraft = d; }, commit: (d) => tr.moveRangeEnd(r.id, end, at(d), { label }), plan: (t, ev) => {
    const v = snapEnd(tr.runRanges, r, end, t, rowSnap(app, el.clientWidth, ev, (s) => s.label === 'run' && s.o?.id === r.id), ext, modsOf(ev).snap);
    guide(v.target);
    return { id: r.id, t0: end ? r.t0 : v.t, t1: end ? v.t : r.t1 };
  } });
}
/** An end of stretch st ([a, b, a0, b0]: drawn, then whole) of range r, kept inside the range. The preview feeds the live script. */
export function flipEdgeDrag(app, tr, el, e, r, run, st, end) {
  const rest = tr.flipsOf(run).filter(([a, b]) => !(a === st[2] && b === st[3]));
  const pick = ([a, b] = st.slice(2)) => { tr.polSel = { rid: r.id, st: [Math.max(a, r.t0), Math.min(b, r.t1), a, b] }; };
  return draftDrag({ app, el, e, item: { t0: st[2 + end] }, at: (l) => l.at(-1)[end],
    show: (l) => { if (l) tr.setRunFlips(run.id, l, { commit: false }); else if (tr.flipPreview?.run === run.id) tr.flipPreview = null; pick(l?.at(-1)); },
    commit: (l) => { tr.setRunFlips(run.id, l, { label: 'Resize a flipped stretch' }); pick(l.at(-1)); }, plan: (p, ev) => {
      const s = timeAt(app, el, ev), t = Math.max(r.t0, Math.min(r.t1, s.t));
      guide(s.t === t ? s.target : null);
      return [...rest, end ? [st[2], Math.max(t, st[2] + 1)] : [Math.min(t, st[3] - 1), st[3]]];
    } });
}
/** The marker at from put at to and selected there; where another one is already on that frame it stays. */
function putMarker(app, tr, from, to) {
  const frame = Math.max(1, frameLen(navGridOf(app.player)));
  if (tr.renormMarks.some((m) => m !== from && Math.abs(m - to) < frame)) return app.toast?.('A marker is already on that frame', 'quiet');
  tr.moveRenorm(from, to);
  tl.renorm = to;
}
/** The marker at t, drawn through tl.draft.renorm {from, to}. The press selects it. */
export function markerDrag(app, tr, el, e, t) {
  tl.renorm = t;
  return draftDrag({ app, key: 'renorm', el, e, item: { t0: t }, at: (d) => d.to, commit: (d) => putMarker(app, tr, d.from, d.to), plan: (p, ev) => { const s = timeAt(app, el, ev); guide(s.target); return { from: t, to: s.t }; } });
}
/** The arrows on the selected marker: a frame, one undo step each. */
export function nudgeMarker(app, tr, dx) {
  const g = navGridOf(app.player);
  if (dx && g && tr.renormMarks.includes(tl.renorm)) putMarker(app, tr, tl.renorm, nudgedAt(tl.renorm, dx, g));
}
