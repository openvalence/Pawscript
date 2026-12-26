// shotlist.js -- the one timeline's shots: each shot's camera type and cutaway, the cut edits that carry them, and old
// saved scenes read as shots (the shapes: the plan's shared definitions). Pure; lists are immutable. Every edit returns the
// new normalized list, or null when it is refused or changes nothing.
import { trimTo } from './shots.js';
import { splitAt, sceneIndexAt, MIN_SHOT_MS } from './scenes.js';
import { TAG, autoTags } from './acts.js';
import { frameAt, frameTime, frameLen } from '../../lib/lane.js';

// paw-d0cd8 (owner 2026-12-24): one camera type per shot. Track takes the camera out of a Moving shot and leaves it in for a Turntable,
// a POV and Rides the stroke (shotCamera; rederive.js CAM_TAG_DEFAULT). who: the character whose eyes it is.
export const SHOT_TYPES = {
  static: { label: 'Static', icon: 'shot-static', tip: 'The camera holds still' },
  moving: { label: 'Moving', icon: 'cam-move', tip: 'The camera pans, zooms or shakes; Fusion track removes it' },
  turntable: { label: 'Turntable', icon: 'cam-turntable', tip: 'The camera circles the action; Fusion track keeps it in' },
  povTop: { label: 'POV top', icon: 'shot-pov', who: 'c2', tip: 'Seen through the Top\'s eyes' },
  povBottom: { label: 'POV bottom', icon: 'shot-pov', who: 'c1', tip: 'Seen through the Bottom\'s eyes' },
  reciprocal: { label: 'Rides the stroke', icon: 'shot-reciprocal', tip: 'The camera moves with the stroke; Fusion track keeps it in' },
};
/** An older project's camera range kinds -> the type that takes one over (defocus: none). */
const OLD_KIND = { move: 'moving', pan: 'moving', tilt: 'moving', zoom: 'moving', roll: 'moving', dolly: 'moving', truck: 'moving', pedestal: 'moving', '?': 'moving', turntable: 'turntable', arc: 'turntable' };
/** Its whole-shot camera types that are Moving now. */
const OLD_TYPE = new Set(['handheld', 'sway']);
/** Fields the old scenes model derived or kept per scene: never on a shot. */
export const VIEW_ONLY = ['join', 'split', 'scene_describe', 'structure', 'carried', 'positioning', 'range', 'tease', 'offers', 'detail', 'signal', 'apart', 'continues', 'fill', 'povAngle', 'flow',
  'moves', 'cam_moves'];   // camera ranges (paw-d0cd8: typeOfMoves reads an older project's)
const CUTAWAYS = ['scene', 'timing'];
const ENDING_PICKS = ['intro', 'outro', 'after', 'none'];   // read.js ENDINGS: the owner's pick of shot's ending

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const J = (v) => JSON.stringify(v ?? null);
const without = (s, k) => { const { [k]: _, ...r } = s; return r; };   // eslint-disable-line no-unused-vars
const isType = (t) => typeof t === 'string' && Object.hasOwn(SHOT_TYPES, t);
/** An older project's camera ranges on saved shot s -> its type now, or undefined: a range over at least half the shot, one he made or
 *  edited (`auto` is no longer what it is) before Live action's, then the longest. Every other range goes. */
function typeOfMoves(s) {
  const len = s.end_ms - s.start_ms, cover = (m) => (m.whole === true ? len : Math.min(m.t1, s.end_ms) - Math.max(m.t0, s.start_ms));
  const untouched = (m) => { try { const a = JSON.parse(m.auto); return a[0] === m.kind && a.at(-2) === m.t0 && a.at(-1) === m.t1; } catch { return false; } };   // Detect's: [kind, t0, t1] (older: a dir too)
  const [m] = arr(s.moves).filter((x) => Object.hasOwn(OLD_KIND, x?.kind ?? '') && cover(x) >= len / 2 && !untouched(x))
    .sort((a, b) => (a.live === true) - (b.live === true) || cover(b) - cover(a));
  return m && OLD_KIND[m.kind];
}
const idOf = (e) => (typeof e === 'string' ? e : e?.id);
const isAngle = (e) => typeof idOf(e) === 'string' && TAG[idOf(e)]?.cat === 'angle';
const keepTag = (e) => idOf(e) === 'internal' || idOf(e) === '-internal' || isAngle(e);   // a bare id or {id, t0, t1} (acts.js sceneTags reads both); '-internal': his X-ray off over Describe's

// ---- Detect's cuts (QA walk 2026-12-13): signed ----
// A shot Detect started carries `cutAuto`: where Detect put the cut before it. Any cut edit (a drag, a nudge) changes the start, so
// from then on the cut is his; a cut with no signature (an old project's, a split) is his too. A merge keeps the signature of the cut
// it folds in `cutsGone` on the shot it lands in, so a re-Detect never puts it back (shots.js applyDetected).
/** The cut before shot s is Detect's, not touched since. */
export const untouchedCut = (s) => fin(s?.cutAuto) && s.cutAuto === s.start_ms;
/** Garbage dropped, shots sorted and contiguous, facts checked, groups on the shot holding their frame. The same array when
 *  it was already normal. */
export function normShots(list) {
  if (!Array.isArray(list)) return [];
  const live = list.filter((s) => s && typeof s === 'object' && fin(s.start_ms) && fin(s.end_ms) && s.start_ms < s.end_ms).sort((a, b) => a.start_ms - b.start_ms);
  const out = [], src = [], extra = [];
  for (const s of live) {
    const start = out.length ? out[out.length - 1].end_ms : s.start_ms;
    if (start >= s.end_ms) { extra[out.length - 1].push(...arr(s.groups)); continue; }   // ponytail: a shot inside the one before goes, its groups onto that shot (garbage only, no edit makes one)
    const n = { ...s, start_ms: start };
    for (const k of VIEW_ONLY) delete n[k];
    const tags = arr(s.tags).filter(keepTag);
    if (tags.length) n.tags = tags; else delete n.tags;
    const was = typeOfMoves(s);
    if (!isType(n.type)) { const t = was ?? (OLD_TYPE.has(n.type) ? 'moving' : null); if (t) n.type = t; else delete n.type; }
    if (was && n.typeBeforeLive === null && !s.moves.some((m) => m?.live === true)) n.typeBeforeLive = was;   // his range from before Live action: off gives it back
    if (OLD_TYPE.has(n.typeBeforeLive)) n.typeBeforeLive = 'moving';
    if (!CUTAWAYS.includes(n.cutaway)) delete n.cutaway;
    if (!ENDING_PICKS.includes(n.ending)) delete n.ending;
    if (!out.length || !fin(n.cutAuto)) delete n.cutAuto;   // the first shot has no cut before it
    out.push(n);
    src.push(s);
    extra.push([]);
  }
  const groups = out.map(() => []);
  src.forEach((s, i) => {
    for (const g of [...arr(s.groups), ...extra[i]]) {
      if (!g || typeof g !== 'object') continue;
      const h = fin(g.t_ms) ? out.findIndex((x) => x.start_ms <= g.t_ms && g.t_ms < x.end_ms) : -1;
      groups[h < 0 ? i : h].push(g);   // a stale frame stays put
    }
  });
  out.forEach((n, i) => {
    const seen = new Set(), g = groups[i].filter((x) => { const k = J(x); return !seen.has(k) && seen.add(k); });   // the copies an old scene put on every shot of it
    if (g.length) n.groups = g; else delete n.groups;
  });
  const gone = [...new Set(live.flatMap((s) => arr(s.cutsGone)).filter(fin))].sort((a, b) => a - b);   // on the shot holding each, like the groups
  out.forEach((n) => { const g = gone.filter((t) => t >= n.start_ms && t < n.end_ms); if (g.length) n.cutsGone = g; else delete n.cutsGone; });
  const anchors = new Map(live.flatMap((s) => arr(s.anchors)).filter((a) => fin(a?.ms)).map((a) => [a.ms, a]));   // his anchors, by their frame: on the shot holding each
  if (anchors.size) out.forEach((n) => { const a = [...anchors.values()].filter((x) => x.ms >= n.start_ms && x.ms < n.end_ms).sort((x, y) => x.ms - y.ms); if (a.length) n.anchors = a; else delete n.anchors; });
  const res = out.map((n, i) => (J(n) === J(src[i]) ? src[i] : n));
  return res.length === list.length && res.every((s, i) => s === list[i]) ? list : res;
}

// ---- shot edits ----
const done = (list, next) => { const n = normShots(next); return J(n) === J(list) ? null : n; };
const atShot = (list, i, f) => (Array.isArray(list) && list[i] ? done(list, list.map((s, k) => (k === i ? f(s) : s))) : null);

/** Shot i's camera type (a SHOT_TYPES id; 'static' is stored), or none (null: Detect / Describe's camera reads through). */
export function setShotType(list, i, type) {
  if (type == null) return atShot(list, i, (s) => without(s, 'type'));
  return isType(type) ? atShot(list, i, (s) => ({ ...s, type })) : null;
}
/** Shot i's cutaway: 'scene' | 'timing' | null (none). */
export function setCutaway(list, i, mode) {
  if (mode == null) return atShot(list, i, (s) => without(s, 'cutaway'));
  return CUTAWAYS.includes(mode) ? atShot(list, i, (s) => ({ ...s, cutaway: mode })) : null;
}
/** Shot i's ending as the owner picks it (read.js markEnding: 'intro' | 'outro' | 'after' | 'none'), or null: back to the guess. */
export function setShotEnding(list, i, ending) {
  if (ending == null) return atShot(list, i, (s) => without(s, 'ending'));
  return ENDING_PICKS.includes(ending) ? atShot(list, i, (s) => ({ ...s, ending })) : null;
}
/** Shot i's tag on or off: 'internal' (X-ray; off over an X-ray Describe saw is stored as '-internal') or an angle id (one angle at
 *  most: a new one replaces the old). */
export function setShotTag(list, i, tag, on) {
  if (!keepTag(tag) || tag === '-internal') return null;
  const seen = tag === 'internal' && autoTags(list?.[i]).includes('internal');
  return atShot(list, i, (s) => {
    const rest = arr(s.tags).filter((e) => idOf(e) !== tag && !(tag === 'internal' && idOf(e) === '-internal') && !(on && isAngle(tag) && isAngle(e)));
    return { ...s, tags: on ? [...rest, tag] : seen ? [...rest, '-internal'] : rest };
  });
}

// ---- cut edits ----
/** A shot's soft edges (Detect's `transition`) from two: a's start and b's end. */
export const softEdges = (a, b) => ({ in: a?.in ?? null, out: b?.out ?? null, ...(a?.in_ms && { in_ms: a.in_ms }), ...(b?.out_ms && { out_ms: b.out_ms }) });
/** Split the shot under t: both halves keep its facts (type, cutaway, describe ...; the loop result goes), camera segments and
 *  cum clipped; each group goes to the half holding its frame (a stale one stays on the first). A fade at the shot's start or end stays
 *  there: at the new cut there is none. */
export function splitShotAt(list, t, minLen = 1) {
  const r = fin(t) && Array.isArray(list) && splitAt(list, t, minLen);
  if (!r) return null;
  const i = sceneIndexAt(r, t), s = list[i - 1], gs = arr(s.groups), later = (g) => fin(g?.t_ms) && g.t_ms >= t;
  const [a, b] = [trimTo(r[i - 1]), trimTo(r[i])].map((h, k) => {
    const g = gs.filter((x) => later(x) === (k === 1)), o = k === 1 ? without(h, 'cutAuto') : h;   // the new cut is his
    if (s.transition) o.transition = k === 1 ? softEdges(null, s.transition) : softEdges(s.transition, null);
    return g.length ? { ...o, groups: g } : without(o, 'groups');
  });
  return done(list, [...r.slice(0, i - 1), a, b, ...r.slice(i + 1)]);
}
/** Why splitShotAt refuses at t ('' = it does not). frameMs: a cut needs that much on both sides. */
export function whyNoSplit(list, t, frameMs = 1) {
  if (splitShotAt(list, t, frameMs)) return '';
  const i = sceneIndexAt(list || [], t), s = list?.[i];
  if (!s) return 'No shot at the playhead';
  if (t - s.start_ms < frameMs) return i ? `Already a cut: shot ${i + 1} starts on this frame` : 'No cut on the first frame of the video';
  return `No cut here: less than one frame of shot ${i + 1} is left`;
}
/** Remove the cut before shot i: shot i merged into i - 1, which keeps its type, cutaway and other facts (its loop result goes;
 *  a blank or a still merged with anything else is neither: a blank is never tracked, and the picture merged into it would not be);
 *  the groups, anchors, camera segments and cum proposals of both. A Detect cut merged is remembered (cutsGone) unless remember is
 *  false (a re-Detect taking its own away). */
export function removeCutAt(list, i, remember = true) {
  const a = i >= 1 && list?.[i - 1], b = a && list[i];
  if (!b) return null;
  const m = { ...without(a, 'loop'), end_ms: b.end_ms }, gone = [...arr(a.cutsGone), ...arr(b.cutsGone), ...(remember && fin(b.cutAuto) ? [b.cutAuto] : [])];
  if (gone.length) m.cutsGone = gone;
  if (a.kind && a.kind !== b.kind) m.kind = null;
  if (a.transition || b.transition) m.transition = softEdges(a.transition, b.transition);
  for (const k of ['groups', 'camera', 'anchors']) if (Array.isArray(a[k]) || Array.isArray(b[k])) m[k] = [...arr(a[k]), ...arr(b[k])];
  return done(list, [...list.slice(0, i - 1), m, ...list.slice(i + 1)]);
}
/** The cut before shot i moved to t (each side keeps minLen); the groups go to the shot holding their frame. */
export function moveCut(list, i, t, minLen = 1) {
  const a = i >= 1 && list?.[i - 1], b = a && list[i];
  if (!b || !fin(t) || t === b.start_ms || t - a.start_ms < minLen || b.end_ms - t < minLen) return null;
  return done(list, list.map((s, k) => (k === i - 1 ? { ...a, end_ms: t } : k === i ? { ...b, start_ms: t } : s)));
}
/** A cut drag (paw-jfwv): t clamped so both shots keep minLen and neither is made shorter than MIN_SHOT_MS by the move (one
 *  already shorter keeps its length at most: it never jumps), then moveCut. The same list where it is already; null when the
 *  cut cannot move. */
export function dragCut(list, i, t, minLen = 1) {
  const a = i >= 1 && list?.[i - 1], b = a && list[i];
  if (!b || !fin(t)) return null;
  const ma = Math.max(minLen, Math.min(MIN_SHOT_MS, b.start_ms - a.start_ms)), mb = Math.max(minLen, Math.min(MIN_SHOT_MS, b.end_ms - b.start_ms));
  const c = Math.round(Math.max(a.start_ms + ma, Math.min(b.end_ms - mb, t)));
  if (c === b.start_ms) return list;
  return a.start_ms + ma > b.end_ms - mb ? null : moveCut(list, i, c, minLen);
}
/** A cut drag on the shots as they are now (pass app.doc.shots at every move and at release: a Describe or Detect that lands
 *  mid-drag stays): the cut pressed at c0 found again as the nearest cut within a frame of it (minLen: the frame, +1 ms: stored
 *  starts are rounded), so the same cut put on its frame (edgesToFrames) or nudged a frame mid-drag is still the one he holds;
 *  then dragCut. -> {i, list} | null (that cut is gone, or dragCut's null). */
export function dragCutAt(list, c0, t, minLen = 1) {
  let i = -1;
  for (let k = 1; k < (list?.length ?? 0); k++) {
    const d = Math.abs(list[k].start_ms - c0);
    if (d <= minLen + 1 && (i < 0 || d < Math.abs(list[i].start_ms - c0))) i = k;
  }
  const r = i >= 1 ? dragCut(list, i, t, minLen) : null;
  return r ? { i, list: r } : null;
}
/** The cut before shot i one frame earlier (dir -1) or later (1), onto that frame's start (lane.js frameTime). */
export function nudgeCut(list, i, dir, frameMs) {
  if (!(i >= 1) || !list?.[i] || !frameLen(frameMs)) return null;
  return moveCut(list, i, frameTime(frameAt(list[i].start_ms, frameMs) + dir, frameMs));
}
/** Each shot with `split: 'camera'` (an old camera move, not a cut) merged into the shot before it. Same list when there is none. */
function joinCameraSplits(list) {
  if (!Array.isArray(list)) return [];
  let out = list;
  for (const t of list.filter((s, k) => k > 0 && s?.split === 'camera').map((s) => s.start_ms).reverse()) {
    const r = removeCutAt(out, out.findIndex((s) => s?.start_ms === t));
    if (r) out = r;
  }
  return out;
}

// ---- old saved scenes (read once, on load; never written) ----
// Before the one timeline a project saved `scenes`: a list of scenes, each with its `shots` (a scene's act tags, groups and fill on
// it), or (older) a flat list, one entry per shot, where `join: true` put a shot in the scene of the one before and `split:
// 'camera'` on a joined shot made the cut before it a camera move. A Detect scenes result has the flat shape too.
const validSpan = (s) => s && fin(s.start_ms) && fin(s.end_ms) && s.start_ms < s.end_ms;
/** The old one-kind overrides ({kind, sub, view}, before tags) read as tags: an old modifier or off-screen kind its tag, an
 *  internal view 'internal'; the old act (sub) and the kind itself go (Detect's 'blank' / 'still' stay the shot's kind). */
function oldKinds(s) {
  const k = s.kind != null && s.kind !== 'blank' && s.kind !== 'still' ? s.kind : null;
  if (k == null && s.sub == null && s.view == null) return s;
  const { kind, sub: _, view, ...r } = s, tags = [...arr(s.tags)];   // eslint-disable-line no-unused-vars
  if (k == null && kind != null) r.kind = kind;
  if (TAG[k]?.cat === 'modifier' || k === 'offscreen') tags.push(k);
  if (view === 'internal') tags.push('internal');
  return tags.length ? { ...r, tags: [...new Set(tags)] } : r;
}
/**
 * Old saved `scenes` (any version) -> the old flat list: one entry per shot, `join: true` inside a scene; a saved scene's shots each
 * take its tags, groups, fill, range and tease (their own fill wins); an old flat list's camera splits joined to the shot before; the old
 * one-kind overrides as tags; a stored derived `structure` dropped. project-logic.js reads it for an older project's load-time
 * conversions (modifier tags, part names, clipped sections) before shotsFromSaved makes the shots.
 */
export function scenesFromSaved(a) {
  if (!Array.isArray(a)) return [];
  const items = a.filter(validSpan).map((x) => without(Array.isArray(x.tags ?? []) ? x : without(x, 'tags'), 'structure'));   // tags not a list: none (loading never crashes)
  if (!items.some((x) => arr(x.shots).length)) return items.map((x, i) => oldKinds(!i ? without(x, 'join') : x.split === 'camera' ? { ...x, join: true } : x));
  const out = [];
  for (const sc of items) {
    if (!arr(sc.shots).length) { out.push(oldKinds(without(sc, 'join'))); continue; }
    const { shots, tags = [], groups } = sc;
    shots.filter(validSpan).forEach((sh, k) => {
      const s = { ...without(sh, 'structure'), ...(groups && { groups }) }, t = [...arr(tags), ...arr(sh.tags)];
      if (t.length) s.tags = t; else delete s.tags;
      for (const f of ['fill', 'range', 'tease']) if (s[f] === undefined && sc[f] !== undefined) s[f] = sc[f];   // old-acts.js reads range / tease off the first shot
      if (k) s.join = true; else delete s.join;
      out.push(s);
    });
  }
  return out;
}
/** [[lo, hi]] runs of an old flat list's scenes (join). */
function oldRuns(list) {
  const out = [];
  list.forEach((s, i) => { if (i && s?.join === true) out[out.length - 1][1] = i; else out.push([i, i]); });
  return out;
}
/** Old saved `scenes` (any version: scenesFromSaved) -> the shot list: a camera split is no longer a cut; a fill or an off-screen /
 *  cutaway view becomes the cutaway; each scene's groups go onto its shot holding their frame (stale: its first shot); scene facts
 *  and act / camera / other view tags are dropped (normShots). */
export function shotsFromSaved(scenes) {
  let L = scenesFromSaved(scenes);
  L = oldRuns(L).flatMap(([lo, hi]) => {
    const run = L.slice(lo, hi + 1), gs = arr(run[0].groups);   // a scene's groups: the same on each of its shots
    return run.map((s, k) => {
      const g = gs.filter((x) => holds(s, x) || (k === 0 && !run.some((o) => holds(o, x))));
      return g.length ? { ...s, groups: g } : without(s, 'groups');
    });
  });
  L = L.map((s) => {
    const tags = arr(s.tags).map(idOf), c = s.fill === 'timing' ? 'timing' : s.fill != null || tags.includes('offscreen') || tags.includes('cutaway') ? 'scene' : null;
    if (c) return { ...s, cutaway: c };
    // his Blank tag is the kind Detect gives a blank shot; the tag taken off ('-blank') a shot that is none
    return tags.includes('blank') ? { ...s, kind: 'blank' } : tags.includes('-blank') && s.kind === 'blank' ? without(s, 'kind') : s;
  });
  return normShots(joinCameraSplits(L));
}
const holds = (s, g) => fin(g?.t_ms) && s.start_ms <= g.t_ms && g.t_ms < s.end_ms;

// ---- reading a shot ----
const detected = (s, cat) => autoTags(s).find((id) => TAG[id].cat === cat) ?? null;
const CAM_OF = { moving: 'move', turntable: 'orbit', povTop: 'pov', povBottom: 'pov', reciprocal: 'reciprocal' };
/** The shot's camera (a runs-channel.js CAMERA_SIGNAL key) or null: from its type, else the detected one (Detect's segments, Describe's POV). */
export function shotCamera(s) {
  const d = s?.type ? CAM_OF[s.type] : detected(s, 'camera');
  return !d || d === 'static' ? null : d;   // static is no CAMERA_SIGNAL key
}
/** The angle the shot is seen from: 'bottom' for POV bottom, else its angle tag, else the detected one; null for none. */
export function shotAngle(s) {
  if (s?.type === 'povBottom') return 'bottom';
  return idOf(arr(s?.tags).find(isAngle)) ?? detected(s, 'angle');
}
