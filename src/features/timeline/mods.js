// mods.js -- the effects on the timeline (paw-ef73.20; lib/fx.js: {id, kind, t0, t1, params?, ...} in doc.fx). Pure. Free over
// cuts and shots (snap targets, not walls), as short as a frame, any number; cutting, merging or moving a boundary never touches
// them. Task 6.1: the event kinds (orgasm, knotting, throbbing) and the spurts are made only by the action line
// (owned-fx.js); so does every script edit. Readers read the effects themselves (read.js tagSpansOf, endingAuto).
// Inner events: the spurts inside an orgasm move and go with it (fx-edit innerOf).
import { FX_KINDS, EVENT_KINDS, isPointFx, THROB_BEAT, WINK_BEAT, PULSED } from '../../lib/fx.js';
import { throbRequest, winkRequest } from '../../lib/protocol.js';

/** Per pulsed kind (lib/fx PULSED): its job, the parts that seed it, the words its texts use, its usage keys. */
export const MASKS = {
  throbbing: { request: throbRequest, result: 'throb', parts: ['penis'], label: 'Throbbing', mask: 'the penis mask', part: 'the penis', pick: 'The penis', events: 'twitches', title: 'Finding the throbs', usage: 'throb', tip: 'One pulse on each swing of its size SAM sees' },
  winking: { request: winkRequest, result: 'wink', parts: ['anus', 'slit'], label: 'Winking', mask: 'the hole mask', part: 'the hole', pick: 'The hole', events: 'clenches', title: 'Finding the winks', usage: 'wink', tip: 'One pulse on each clench SAM sees on the hole' },
};

/** The event kinds, in picker order. */
export const MODS = EVENT_KINDS;
/** Default length of a range started at a time with no end given (the add menu's): ms. */
export const DEFAULT_MS = 4000;
/** The kind's word ('Orgasm', 'Pull-out'). */
export const modLabel = (kind) => FX_KINDS[kind]?.label ?? kind;
const ranged = (e) => !!e && !!FX_KINDS[e.kind] && !isPointFx(e) && e.t1 > e.t0;
/** The ranged modifiers (of `kind`; event kinds only with `events`), in list order. */
export const modsOf = (fx, kind = null, events = false) => (Array.isArray(fx) ? fx : []).filter((e) => ranged(e) && (!kind || e.kind === kind) && (!events || FX_KINDS[e.kind].event));
/** [[t0, t1], ...] of `kind` (sorted, touching / overlapping ones merged): the consumers' view. */
export function spansOf(fx, kind) {
  const out = [];
  for (const [a, b] of modsOf(fx, kind).map((e) => [e.t0, e.t1]).sort((x, y) => x[0] - y[0])) {
    const l = out[out.length - 1];
    if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]);
  }
  return out;
}
/** The ranged modifier of `kind` (any: null) under t, the latest-starting one when they overlap, or null. */
export const modAt = (fx, t, kind = null) => modsOf(fx, kind).filter((e) => t >= e.t0 && t < e.t1).sort((a, b) => b.t0 - a.t0)[0] ?? null;

/** A new modifier (paw-x11iy: a knotting with no mode is knot cycles; a Tie / Untie passes its own). */
export function makeMod(id, kind, t0, t1, params = null) {
  let p = params ?? {};
  if (PULSED.has(kind) && p.beat == null) p = { ...p, beat: kind === 'winking' ? WINK_BEAT : THROB_BEAT };   // paw-059jm: a new Throbbing plays the mask, a new Winking the even beat (paw-dq7nt); an old one (no beat) its even beat
  return { id, kind, t0: Math.round(t0), t1: Math.round(t1), params: p };
}
