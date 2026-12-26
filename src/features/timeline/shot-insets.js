// shot-insets.js -- Task 3.5: what the Shots row draws inside a shot, pure (test/shot-insets.test.mjs). A cutaway (shot.cutaway: the
// whole shot) is a flush inset, INSET px in from the row's top and bottom; the shot's camera chip names its type ('POV · Top': the
// POV character's name from the roster). An inset that can hold the shot's number is its label's lead: it carries the number, which
// it would cover, and the rest of the label goes after it (labelAt, labelParts).
import { X } from './draw.js';
import { SHOT_TYPES, shotCamera } from './shotlist.js';

export const INSET = 10, LABEL_X = 4, MARGIN = 4, LEAD_MIN = 12;
const CUT_WORD = { scene: 'Bridged', timing: 'Tracked' };

/** The insets of a w x h row: a cutaway's. -> [{i, id, x0, x1, y0, y1, label, t0, t1 (ms)}] */
export function shotInsets(shots, { view, w, h }) {
  const x = (t) => X(view, w, t);
  return (shots || []).flatMap((s, i) => (CUT_WORD[s.cutaway] ? [{ i, id: `cutaway:${i}`, x0: x(s.start_ms), x1: x(s.end_ms), y0: INSET, y1: h - INSET, label: CUT_WORD[s.cutaway], t0: s.start_ms, t1: s.end_ms }] : []));
}

/** The camera type a shot reads as (a SHOT_TYPES id), his or not: the Shots row's chip and the shot's own radios (scenes-menu.js
 *  shotMenu) both name this one. No type of his: the camera it plays reads through (shotlist.js shotCamera; one Track removes, a
 *  detected pan or zoom, is Moving; Describe's POV is the top's view), and none found is Static. */
const READS = { pov: 'povTop', reciprocal: 'reciprocal', orbit: 'turntable' };
export function typeShown(shot) {
  if (Object.hasOwn(SHOT_TYPES, shot?.type ?? '')) return shot.type;
  const cam = shotCamera(shot);
  return cam ? READS[cam] ?? 'moving' : 'static';
}
/** The shot's camera chip: {icon, label, set (his)}; names = {c1, c2} (the roster's names: POV top is c2's view, POV bottom c1's). */
export function typeChip(shot, names = {}) {
  const id = typeShown(shot), t = SHOT_TYPES[id];
  return { icon: t.icon, label: t.who ? `POV · ${names[t.who] ?? ''}` : t.label, set: shot?.type === id };
}

/** Where shot i's label goes among its insets ins (drawing order), from x, where it would start; numW: its number's width.
 *  An inset covers x when it starts before x + MARGIN and ends after it (the room check below uses the same margin). The
 *  label is pushed past each covering inset; the topmost one that can hold the number (numW + MARGIN from numX) is the
 *  lead and holds the number at numX. -> {lead: inset | null, numX, x: where the rest goes, room: the next inset's
 *  start - 3 (Infinity: none)} */
export function labelAt(ins, i, x, numW = LEAD_MIN) {
  const own = ins.filter((q) => q.i === i), over = (at) => own.findLast((q) => q.x0 < at + MARGIN && at < q.x1);
  let lead = null, numX = x;
  for (let q = over(x); q; q = over(x)) {
    const nx = Math.max(x, q.x0 + LABEL_X);
    if (!lead && q.x1 - nx >= Math.max(LEAD_MIN, numW + MARGIN)) { lead = q; numX = nx; }
    x = q.x1 + 3;
  }
  return { lead, numX: lead ? numX : x, x, room: own.reduce((m, q) => (q.x0 >= x + MARGIN ? Math.min(m, q.x0 - 3) : m), Infinity) };
}
/** A cutaway too short for its word (wordW px, room px left of it, the glyph size px) draws the flow glyph there instead
 *  (wave: the script carries on, flat: quiet), so a short card says what it is. */
export const flowInstead = (wordW, room, size) => wordW > room && room >= size;
/** What a shot's label draws, in order: its number and type chip unless its lead inset holds them (a cutaway: no chip, its
 *  inset is its chip), the kind word (intro / outro / blank; not on a cutaway, whose inset says it), the chain (the same loop
 *  elsewhere), '?' (groups found again, not accepted). */
export function labelParts({ lead = false, cut = false, kind = false, chain = false, unconfirmed = false }) {
  return [...(lead ? [] : ['number', ...(cut ? [] : ['chip'])]), ...(kind && !cut ? ['kind'] : []), ...(chain ? ['chain'] : []), ...(unconfirmed ? ['?'] : [])];
}

/** The inset under (x, y), the one drawn on top first, or null. */
export function insetAt(insets, x, y) {
  for (let k = insets.length - 1; k >= 0; k--) { const q = insets[k]; if (x >= q.x0 && x < q.x1 && y >= q.y0 && y < q.y1) return q; }
  return null;
}
