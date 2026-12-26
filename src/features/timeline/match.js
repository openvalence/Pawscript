// match.js -- Match strokes in the app (paw-ew28f): the stroke pointed at gives the shape, the strokes selected take it (lib/match-strokes.js).
import { finalOf } from '../../lib/finish.js';
import { strokeShape, bigTurns } from '../../lib/match-strokes.js';
import { addModifierOver } from './commands-add.js';
import { sceneIndexAt } from './scenes.js';
import { targetSpan } from './selection.js';
import { durOf } from './state.svelte.js';
import { fmtTime } from '../../lib/time-format.js';

const line = (app) => finalOf(app, 'stroke') || [];
/** What a Match strokes keeps of the stroke at t, as it plays: {down, up, at}, or null (no whole stroke there). */
export function shapeAt(app, t) { const s = strokeShape(line(app), t); return s && { down: s.down, up: s.up, at: s.at }; }
/** The strokes to match: the selected points' (each stroke they touch, whole), else the selected span or the I-O range, else the shot at t. */
export function matchSpan(app, t) {
  const sel = app.doc.selection, ats = sel?.axis === 'stroke' ? [...sel.ats] : [];
  if (ats.length > 1) {
    const a = Math.min(...ats), b = Math.max(...ats), T = bigTurns(line(app), a, b), s = { t0: T.filter((x) => x.at <= a).at(-1)?.at ?? a, t1: T.find((x) => x.at >= b)?.at ?? b };
    if (T.filter((x) => x.kind === 'bottom' && x.at >= s.t0 && x.at <= s.t1).length > 1) return s;   // one stroke alone is the one to copy
  }
  const r = targetSpan(app, { mods: false }), shot = app.doc.shots?.[sceneIndexAt(app.doc.shots || [], t)];
  return r ? { t0: r.t0, t1: r.t1 } : shot ? { t0: shot.start_ms, t1: shot.end_ms } : { t0: 0, t1: durOf(app) };
}
/** Make the others like the stroke at t: one modifier over them, one undo step. -> its mark's id | null. */
export function matchStrokes(app, t) {
  const shape = shapeAt(app, t);
  if (!shape) { app.toast('No whole stroke here to copy: go to one with a top on both sides', 'warn'); return null; }
  const s = matchSpan(app, t), n = bigTurns(line(app), s.t0, s.t1).filter((x) => x.kind === 'bottom' && x.at >= s.t0 && x.at <= s.t1).length;
  const id = addModifierOver(app, 'match', s, { params: shape });
  if (id) app.toast(`${n} stroke${n === 1 ? '' : 's'} take the shape of the one at ${fmtTime(shape.at)}. The modifier is on the Actions row`, 'quiet');
  return id;
}
