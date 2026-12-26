// scenes-hit.js -- paw-ef73.18: one meaning per gesture on the Scenes / Shots strips and the filmstrip, readable before the press. Pure
// (test/scenes-row.test.mjs):
//   a press on a block's body selects (a click) or selects a range (a drag, drawn as a band), never anything else;
//   a cut moves only from its grip (a pill on the line in a strip of its own, under the fades' band and the offer
//     badges, so a grip never overlaps a fade handle or an offer; paw-ef73.28: a cut with no fade handle near grips over
//     the whole Shots strip, the filmstrip's over its whole line, and a grip grows as the pointer comes within NEAR_PX);
//   a fade changes only from its handles (transitions.js hitAt); a cutaway is made by Alt+C / the menu / the small button on
//     the hovered or selected shot, never by a drag.
import { hitAt, fadeBand, cutGrip, gripsOf, CUT_REACH, GRIP_W, GRAB_PX } from './transitions.js';
import { insetAt } from './shot-insets.js';
import { msToX } from '../../lib/lane.js';

export { CUT_REACH };
/** The grip strips: the Shots strip's (transitions.js cutGrip: under the fades' band), the filmstrip's (its middle). -> {y0, y1} px. */
export const shotsGrip = cutGrip;
// paw-ef73.28: the filmstrip has the height and nothing else on its lines: the whole line is the grip.
export const filmGrip = (h) => ({ y0: 0, y1: h });
/** paw-ef73.28: a cut no fade handle is near grips over the whole Shots strip, not only the strip under the fades' band. */
export const tallGrip = (y1, H) => ({ y0: y1, y1: H });
/** The pointer this near a grip's line (in its strip) grows the grip, before it is on it. */
export const NEAR_PX = 12;
const HANDLE_REACH = GRIP_W / 2 + GRAB_PX;   // transitions.js hitAt: a fade handle answers this far either side
/** The cuts with no fade handle near (none within its reach + CUT_REACH + 2 px of the line). */
export function clearCuts(cuts, fades, view, w, dur) {
  const gx = (fades || []).flatMap((f) => gripsOf(f, view, w, dur).map((g) => g.gx));
  return cuts.filter((c) => gx.every((x) => Math.abs(x - c.x) > HANDLE_REACH + CUT_REACH + 2));
}
/** The cut whose grip is under (px, py): cuts [{i, x (px)}], g {y0, y1}; reach: px either side (NEAR_PX: approach). -> i | -1 */
export function gripAt(cuts, px, py, g, reach = CUT_REACH) {
  if (!(py >= g.y0 && py < g.y1)) return -1;
  let best = -1, bd = reach + 0.01;
  for (const c of cuts) { const d = Math.abs(c.x - px); if (d < bd) { bd = d; best = c.i; } }
  return best;
}
/** A grip's pill (drawn): centered in g on the line at x; bigger when the pointer is on it or near (rowNear / NEAR_PX). */
export const pillOf = (x, g, grow) => { const h = Math.max(4, Math.min(grow ? 28 : 16, g.y1 - g.y0 - 2)), w = grow ? 9 : 6; return { x: x - w / 2, y: (g.y0 + g.y1 - h) / 2, w, h }; };
/** Each Shots-strip cut's grip: the whole strip (tallGrip) when no fade handle is near, else under the band. -> Map i -> {y0, y1} */
export function shotGrips(r) {
  const y1 = r.sh + 1, tall = new Set(clearCuts(r.cuts || [], r.fades, r.view, r.w, r.dur).map((c) => c.i));
  return new Map((r.cuts || []).map((c) => [c.i, tall.has(c.i) ? tallGrip(y1, r.H) : cutGrip(y1, r.H)]));
}
/** The grip the pointer is near (within NEAR_PX of its line, in its strip), to grow it: {i, strip} | null. r as rowHit. */
export function rowNear(r) {
  const { px, py } = r;
  const G = shotGrips(r);
  let best = null, bd = NEAR_PX + 0.01;
  for (const c of r.cuts || []) { const g = G.get(c.i), d = Math.abs(c.x - px); if (py >= g.y0 && py < g.y1 && d < bd) { bd = d; best = { i: c.i, strip: 'shots' }; } }
  return best;
}

/** The small buttons on shot rect r ({x0, x1, y0, y1, cut}: ScenesLane's layersOf), clear of the cut grips at both ends (paw-b4iv.4): a
 *  plain shot 'cutaway' in the Shots strip's grip strip g; a card along its top, when it continues (an action is marked under
 *  it), 'timing' (the bridge's option; on = set). [] when the shot has none or no room: the button comes under the pointer, so
 *  two thirds of the shot stay free of it (a click meant to select a short shot made it a cutaway).
 *  -> [{id, label, x0, x1, y0, y1, on}] */
export function shotButtons(r, g, { timing = false } = {}) {
  const right = r.x1 - CUT_REACH - 3, y0 = r.cut ? r.y0 + 2 : g.y0 + 1, y1 = Math.min(r.cut ? r.y1 - 2 : g.y1 - 2, y0 + (r.cut ? 11 : 12));
  if (y1 - y0 < 7) return [];
  const want = !r.cut ? [['cutaway', 'cutaway', 44]] : r.cut === 'continue' ? [['timing', 'Tracked', 44]] : [];   // the inset's word for the timing choice
  if (!want.length) return [];
  const need = want.reduce((n, [, , bw]) => n + bw + 2, 0);
  if (right - (r.x0 + CUT_REACH + 3) < 3 * need) return [];
  let x = right;
  return want.map(([id, label, bw]) => { const b = { id, label, x0: x - bw, x1: x, y0, y1, on: id === 'timing' && timing }; x -= bw + 2; return b; });
}
const inBox = (b, px, py) => px >= b.x0 && px < b.x1 && py >= b.y0 && py < b.y1;

/**
 * What a press / the pointer at (px, py) is on in the Scenes row, in this order:
 *   {kind: 'handle', x, h, t}                  a fade's handle (Shots strip, the fades' band);
 *   {kind: 'cut', i, strip: 'shots'}           a cut's grip;
 *   {kind: 'button', b, shot}                  a button on the hovered / selected shot;
 *   {kind: 'inset', q, strip: 'shots'}         Task 3.5: a cutaway's inset (shot-insets.js) in the Shots strip;
 *   {kind: 'body', strip: 'shots'}             anything else: a shot.
 * r: {px, py, sh (the row's top offset: -1, the shots are the whole row [0, H)), H, w, view, dur, fades (transitions),
 *   cuts: [{i, x}] every cut's line px, buttons: [{...shotButtons, shot}], insets: shot-insets.js shotInsets}.
 */
export function rowHit(r) {
  const { px, py, sh, H } = r, y1 = sh + 1;
  const b = fadeBand(y1, H), inBand = py >= b.y0 - 2 && py < b.y0 + b.h + 2;
  const hit = hitAt(r.fades || [], r.view, r.w, px, r.cuts || [], inBand, r.dur, { py, ...cutGrip(y1, H) });
  if (hit?.kind === 'handle') return hit;
  const ci = hit?.kind === 'cut' ? hit.i : gripAt(clearCuts(r.cuts || [], r.fades, r.view, r.w, r.dur), px, py, tallGrip(y1, H));   // paw-ef73.28
  if (ci > 0) return { kind: 'cut', i: ci, strip: 'shots' };
  const btn = (r.buttons || []).find((q) => inBox(q, px, py));
  if (btn) return { kind: 'button', b: btn, shot: btn.shot };
  const q = insetAt(r.insets || [], px, py);
  return q ? { kind: 'inset', q, strip: 'shots' } : { kind: 'body', strip: 'shots' };
}

// ---- paw-xe4w: the lost-parts "?" on the Shots strip (lost-parts.js): drawn and hit from the same marks ----
export const LOST_R = 6, LOST_Y = 8;
/** The lost stretches at least partly in view on a w px strip: [{q, a, b, c}] (a..b its line, c its "?", kept on the strip). */
export function lostMarks(lost, view, w) {
  const out = [];
  for (const q of lost || []) {
    const a = msToX(view, w, q.t0), b = msToX(view, w, q.t1);
    if (b >= 0 && a <= w) out.push({ q, a, b, c: Math.max(Math.min((a + b) / 2, w - LOST_R - 1), LOST_R + 1) });
  }
  return out;
}
/** The stretch whose "?" (lostMarks) is under (x, y), or null. */
export const lostAt = (marks, x, y) => (y > LOST_Y + LOST_R + 2 ? null : marks.find((m) => Math.abs(m.c - x) <= LOST_R + 2)?.q || null);
