// mod-span.js -- what a new modifier covers (paw-bmlb6.3), one rule for every kind and every way to add one that gives no span of its
// own (Shift+Q, a tile in the Modifiers panel, the commands): the selected range the spot is on, else the action there when it is short, else
// the default length from the spot (left open: the next range picked inside it ends it). Shift+A has the owner's own rule: addSpot.
import { tl, durOf, byClick } from './state.svelte.js';
import { targetSpan } from './selection.js';
import { baseAt } from './marks.js';
import { DEFAULT_MS } from './mods.js';
import { MOD_TAGS } from './families.js';
import { fmtDuration } from '../../lib/time-format.js';
import { landAt } from './transitions.svelte.js';
import { lastPointer } from '../../lib/selmodal.js';
import { xToMs } from '../../lib/lane.js';
import { sceneIndexAt } from './scenes.js';

/** How long a range added with no end is (the setting timeline.addLength), ms. */
export const addLength = (app) => (app.settings?.get?.('timeline.addLength', DEFAULT_MS / 1000) ?? DEFAULT_MS / 1000) * 1000;

/** -> {t0, t1, by: 'range' | 'action' | 'length'}. A range one click made (a shot, an action, a modifier: interact.js clickItem, which puts the
 *  playhead on its start, or on the first clean frame of a shot that fades in) counts while the spot is still there: scrubbed on from it, the
 *  spot is what he means. An action is short up to
 *  twice the default length. anywhere: a range he set counts wherever the playhead is (a tile, Shift+Q: they pick no spot; Shift+A does). */
export function modSpan(app, t, anywhere = false) {
  const dur = durOf(app), len = addLength(app), { r, clicked, at } = rangeAt(app, t);
  if (r && ((anywhere && !clicked) || at)) return { t0: Math.max(0, r.t0), t1: Math.min(r.t1, dur), by: 'range' };
  const b = baseAt(app.doc.marks, t, dur);
  if (b && b.t1 - b.t0 <= 2 * len) return { t0: b.t0, t1: Math.min(b.t1, dur), by: 'action' };
  return { t0: t, t1: Math.min(t + len, dur), by: 'length' };
}
/** The selected range: {r, clicked: one click made it, at: t is on it (a clicked one: still where the click left the playhead)}. */
function rangeAt(app, t) {
  const r = targetSpan(app, { mods: false }), fr = Math.max(1, app.player?.frameMs || 0), clicked = byClick.has(app.doc.range) && tl.shots.length < 2 && tl.markSel.length < 2;
  return { r, clicked, at: !!r && t >= r.t0 - fr && t <= (clicked ? landAt(app, r.t0, r.t1) : r.t1) + fr };
}
/** The time under the pointer when it is over the Shots row, else null. Read where the pointer is now: a zoom under a resting pointer counts. */
function overShots(app) {
  const p = lastPointer(), el = p && document.elementFromPoint(p[0], p[1])?.closest?.('[data-tl-lane="scenes"]');
  return el ? xToMs(app.view, el.clientWidth, p[0] - el.getBoundingClientRect().left) : null;
}
/** Where Shift+A adds (paw-5udyy; owner: "the whole shot if I do it over the shot, the range if selected by dragging or i/o, the playhead, if
 *  I do it while scrubbing"), t: the playhead's frame, ms: the time pointed at on the Shots row (null: the pointer is elsewhere). -> {t, shot: the shot under the pointer | null, span: {t0, t1, by: 'range' | 'shot'} |
 *  null (from the playhead)}. Pointing at a shot outside the range he set means that shot. */
export function addSpot(app, t, ms = overShots(app)) {
  const dur = durOf(app), shot = ms == null ? null : app.doc.shots[sceneIndexAt(app.doc.shots, ms)] ?? null, { r, clicked, at } = rangeAt(app, t);
  const span = (by, a, b) => ({ t, shot, span: { t0: Math.max(0, Math.round(a)), t1: Math.round(Math.min(b, dur)), by } });
  if (shot) return r && !clicked && ms >= r.t0 && ms < r.t1 ? span('range', r.t0, r.t1) : span('shot', shot.start_ms, shot.end_ms);
  return at ? span(clicked && tl.shots.length ? 'shot' : 'range', r.t0, r.t1) : { t, shot, span: null };
}
/** A modSpan in words, for the add menu's tip: 'over the range, 12 s'. */
export function spanWords(app, t) {
  const s = modSpan(app, t), n = fmtDuration(s.t1 - s.t0);
  return s.by === 'range' ? `over the range, ${n}` : s.by === 'action' ? `over the action here, ${n}` : `for ${n} from here`;
}

// ---- the last used modifiers, however they were added (the add menu, the panel, a drop): the add menu opens with their kinds, Shift+Q
// adds the last one again with the settings it was added with ----
const LAST = 'timeline.modRecent';
let last = null;
export const recentMods = (app) => app.settings?.get?.(LAST, []) ?? [];
/** A modifier of `tag` was added, playing effect e (none: Finish). */
export function noteMod(app, tag, e = null) {
  last = { tag, ...(e && { fx: Object.fromEntries(['params', 'only', 'drive', 'env', 'look', 'label', 'muted'].filter((k) => e[k] != null).map((k) => [k, e[k]])) }) };
  const was = recentMods(app);
  if (was[0] !== tag) app.settings?.set?.(LAST, [tag, ...was.filter((x) => x !== tag)].slice(0, 8));
}
/** What Shift+Q adds: {tag, fx?}, or null (none added yet). */
export const lastMod = (app) => last ?? recentMods(app).filter((tag) => MOD_TAGS.includes(tag)).map((tag) => ({ tag }))[0] ?? null;
