// shots.js -- the shots (app.doc.shots, shotlist.js keeps their shape): reading the cuts, selecting shots, the cut times every row
// draws, and Detect scenes over the shots there. Pure. A selection = {active: shot index | -1, shots: sorted shot indices}: click =
// that shot, Shift+click = the run of shots from the active one, Ctrl+click = that shot in / out, a drag = the shots it touches
// (Shift adds, Ctrl takes away).
import { sceneIndexAt, MIN_SHOT_MS } from './scenes.js';
import { runOf } from './read.js';
import { fmtClock } from './ticks.js';
import { untouchedCut, removeCutAt, softEdges } from './shotlist.js';   // (shotlist.js imports trimTo from here: both are only called, never read at load)

/** paw-o60v.6: the list's cut structure (each shot's start_ms / end_ms) as one object that keeps its identity
 *  while those stay the same, whatever else changed on the shots (painted groups, tags, who, a shot's settings). A memo of
 *  something computed from the cuts alone keys on it instead of the list, so a paint stroke, a who key or a tag does not
 *  recompute it. -> {key} (compare by identity). */
const CUTS = new WeakMap(), cutsByKey = new Map();
export function cutsOf(list = []) {
  let c = CUTS.get(list);
  if (c) return c;
  let key = '';
  for (const s of list) key += `${s.start_ms},${s.end_ms};`;
  c = cutsByKey.get(key);
  if (!c) { if (cutsByKey.size > 32) cutsByKey.clear(); cutsByKey.set(key, (c = { key })); }   // ponytail: a few structures live at once (the doc, a drag's draft, an undo); cleared past 32
  CUTS.set(list, c);
  return c;
}
/** paw-o60v.6: a token for the list as read by everything but the painted groups: the same object while two lists differ
 *  only in their shots' `groups` (a paint stroke, a who key, Suggest), a new one on any other change (by identity, field by
 *  field). The script (lib/finish.js) never reads the groups: its memo keys on this, so painting does not recompute it. */
const BARE = new WeakMap();
let lastBare = null;
const ownKeys = (s) => Object.keys(s || {}).filter((k) => k !== 'groups');
const sameButGroups = (a, b) => a === b || (!!a && !!b && ownKeys(a).length === ownKeys(b).length && ownKeys(a).every((k) => a[k] === b[k]));
export function groupsAside(list = []) {
  let c = BARE.get(list);
  if (c) return c;
  const p = lastBare, pl = p?.list.deref();   // paw-shgb: held weakly (a closed tab's shots, and what is keyed on them, can go)
  c = pl && pl.length === list.length && list.every((s, i) => sameButGroups(s, pl[i])) ? p.tok : {};
  lastBare = { list: new WeakRef(list), tok: c };
  BARE.set(list, c);
  return c;
}
/** Shot i as people read it: its number through the video, '1', '2', '3' ... (paw-2lp7.5, owner: "shots are just 123"; it was
 *  '3.2', scene 3's second shot, while scenes held shots). '' out of range. */
export const shotLabel = (list = [], i) => (list[i] ? String(i + 1) : '');
/** Camera-handling channels: each shot keeps its own (its camera tag picks proj / proj_cam / who_pair_proj; runs-channel cameraDefault). */
export const CAMERA_CHANNELS = /^(primary|proj|proj_cam|cam_[xy]|pair|who_pair_proj)$/;
/** The other shots of shot i's action run (read.js runOf on timeline T) that a signal pick of `channel` on a run over [t0, t1)
 *  reaches: the run covers more than half of each; none for a camera-handling channel (each shot keeps its camera handling).
 *  The caller drops shots linked to another run and skipped ones. */
export function inheritTargets(T, i, { t0, t1 }, channel) {
  const list = T?.shots || [], r = list[i] ? runOf(T, i) : null;
  if (!r || CAMERA_CHANNELS.test(String(channel))) return [];
  const out = [];
  for (let k = r[0]; k <= r[1]; k++) {
    const s = list[k];
    if (k !== i && Math.min(t1, s.end_ms) - Math.max(t0, s.start_ms) > (s.end_ms - s.start_ms) / 2) out.push(k);
  }
  return out;
}

// ---- edits ----
const clipCam = (cam, t0, t1) => cam.filter((g) => g.t1 > t0 && g.t0 < t1).map((g) => ({ ...g, t0: Math.max(g.t0, t0), t1: Math.min(g.t1, t1) }));
/** Shot s with its camera segments clipped to its span (a split half). */
export function trimTo(s) {
  return Array.isArray(s.camera) ? { ...s, camera: clipCam(s.camera, s.start_ms, s.end_ms) } : { ...s };
}

// ---- selection (paw-k2u) ----
export const NO_SEL = Object.freeze({ active: -1, shots: [] });
const span = (a, b) => Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => Math.min(a, b) + k);
const uniq = (xs) => [...new Set(xs)].sort((a, b) => a - b);
/** The selection with indices outside the list dropped (an edit made it shorter); the active one falls back to the last. */
export function cleanSel(list = [], sel = NO_SEL) {
  const shots = uniq((sel?.shots || []).filter((i) => i >= 0 && i < list.length));
  return { active: shots.includes(sel?.active) ? sel.active : shots.length ? shots[shots.length - 1] : -1, shots };
}
/** Click on shot i: just it. */
export const selShot = (i) => (i >= 0 ? { active: i, shots: [i] } : NO_SEL);
/** Shift+click on shot i: every shot from the active one to i (the active one stays), else just i. */
export function selExtend(list, sel, i) {
  const a = cleanSel(list, sel).active;
  return a < 0 ? selShot(i) : { active: a, shots: span(a, i) };
}
/** Ctrl+click on shot i: in or out; it becomes the active one when it comes in. */
export function selToggle(list, sel, i) {
  const s = cleanSel(list, sel);
  if (!s.shots.includes(i)) return { active: i, shots: uniq([...s.shots, i]) };
  const shots = s.shots.filter((k) => k !== i);
  return { active: s.active === i ? (shots[shots.length - 1] ?? -1) : s.active, shots };
}
/** A drag over [t0, t1): the shots it touches; mode 'add' (Shift) / 'sub' (Ctrl) combine them with sel0. */
export function selBox(list, t0, t1, mode = 'replace', sel0 = NO_SEL) {
  const a = Math.min(t0, t1), b = Math.max(t0, t1), hit = [];
  list.forEach((s, k) => { if (s.end_ms > a && s.start_ms < b) hit.push(k); });
  const base = cleanSel(list, sel0).shots;
  const shots = mode === 'add' ? uniq([...base, ...hit]) : mode === 'sub' ? base.filter((k) => !hit.includes(k)) : hit;
  const active = mode !== 'replace' && shots.includes(sel0?.active) ? sel0.active : shots.length ? shots[0] : -1;
  return { active, shots };
}
/** A / Alt+A / Ctrl+I. */
export const selAll = (list) => (list.length ? { active: 0, shots: span(0, list.length - 1) } : NO_SEL);
export function selInvert(list, sel) {
  const s = cleanSel(list, sel), shots = list.map((_, k) => k).filter((k) => !s.shots.includes(k));
  return { active: shots[0] ?? -1, shots };
}
/** Contiguous (one unbroken run of shots)? */
export const contiguous = (shots = []) => shots.length > 0 && shots[shots.length - 1] - shots[0] === shots.length - 1;
/** The unbroken runs of a selection: [[first, last], ...]. */
export function stretches(shots = []) {
  const out = [];
  for (const k of shots) { const l = out[out.length - 1]; if (l && l[1] === k - 1) l[1] = k; else out.push([k, k]); }
  return out;
}
/** What the selection is, in the quick bar's words (paw-2lp7.5: shots numbered through the video): 'Shot 3', 'Shots 3 to 5',
 *  '4 shots' (not one unbroken run). '' with none. */
export function selText(list, shots = []) {
  if (!shots.length || !list[shots[0]]) return '';
  if (shots.length === 1) return `Shot ${shotLabel(list, shots[0])}`;
  return contiguous(shots) ? `Shots ${shotLabel(list, shots[0])} to ${shotLabel(list, shots[shots.length - 1])}` : `${shots.length} shots`;
}
/** paw-iwb7: a span in words for the Track toasts and its busy task: 'shot 3', 'shots 2 to 4', else its times. */
export function spanText(list, t0, t1) {
  const on = (list || []).flatMap((s, k) => (s.end_ms > t0 + 1 && s.start_ms < t1 - 1 ? [k] : []));
  const lo = on[0], hi = on[on.length - 1];
  const whole = on.length > 0 && Math.abs(list[lo].start_ms - t0) < 1 && (Math.abs(list[hi].end_ms - t1) < 1 || (hi === list.length - 1 && list[hi].end_ms >= t1));
  return !whole ? `${fmtClock(t0)}–${fmtClock(t1)}` : lo === hi ? `shot ${shotLabel(list, lo)}` : `shots ${shotLabel(list, lo)} to ${shotLabel(list, hi)}`;
}
/** The time hull [t0, t1] of the selection (the range follows it), or null. */
export const selHull = (list, shots = []) => (shots.length && list[shots[0]] && list[shots[shots.length - 1]] ? [list[shots[0]].start_ms, list[shots[shots.length - 1]].end_ms] : null);

/** The cut nearest time t: its shot index (>= 1), or -1 with no cut. */
export function nearestCut(list, t) {
  let best = -1;
  for (let k = 1; k < list.length; k++) if (best < 0 || Math.abs(list[k].start_ms - t) < Math.abs(list[best].start_ms - t)) best = k;
  return best;
}
/** The cut times (each shot's start after the first), the lines and heads every row draws at the cuts: {cuts: [t]}. */
export const boundaryTimes = (list = []) => ({ cuts: list.slice(1).map((s) => s.start_ms) });

// ---- one shot to start, Detect over it, merge back to one (owner 2026-11-22) ----
/** The shot a video starts as: the whole video, the shape Detect scenes gives a video with no cut (camera unmeasured). */
export const wholeShot = (ms) => ({ start_ms: 0, end_ms: Math.max(1, Math.round(ms)), kind: null, transition: { in: null, out: null } });
const DETECTED = ['kind', 'transition', 'camera'];   // the shot fields Detect scenes owns
const OWNER = ['cutaway', 'type', 'typeBeforeLive', 'ending', 'tags', 'nothing'], J = JSON.stringify;   // his facts on a shot (while live his type waits in typeBeforeLive): a re-Detect never merges them away
/**
 * A Detect scenes result `det` (shotlist.js shotsFromSaved) applied over the shots there. Each detected cut is put on a frame
 * (snap: t -> t, the frame snap on a frame-table video, so it lands in this same step) and signed (shotlist.js cutAuto). Detect's
 * untouched cuts are replaced: one it no longer sees goes (its shot merged into the one before, a describe carried when that
 * has none), except before a shot with a fact of his the merge would lose (OWNER): that cut stays and is his from then on, so
 * his fact stays on exactly its span; one it sees again within `tol` ms moves onto the new time. His cuts (added, moved, an old
 * project's unsigned ones) all stay; a detected cut within `tol` of a cut he merged (cutsGone) or of where Detect first put a cut
 * he moved (cutAuto), or within MIN_SHOT_MS of his cut, is not laid (no sliver beside his). Each piece keeps its shot's facts
 * (groups, tags, describe, type, cutaway, settings; cum clipped; loop only when the shot is not split) and takes the detected fields of the detected shot under its middle
 * (its fades only at that shot's own start and end: none at a cut of his inside it).
 */
export function applyDetected(old, det, { snap = null, tol = 20 } = {}) {
  if (!det?.length) return old;
  const S = snap || ((t) => t), near = (xs, t) => xs.some((h) => Math.abs(h - t) < tol);
  let list = old?.length ? old : [{ start_ms: det[0].start_ms, end_ms: det[det.length - 1].end_ms }];
  const a0 = list[0].start_ms, a1 = list[list.length - 1].end_ms, gone = list.flatMap((s) => s.cutsGone || []);
  const fresh = [...new Set(det.slice(1).map((s) => S(s.start_ms)))].filter((t) => t > a0 && t < a1);
  for (let k = list.length - 1; k >= 1; k--) {   // not seen again: goes, unless the shot after it has a fact of his the merge would lose
    if (!untouchedCut(list[k]) || near(fresh, list[k].start_ms)) continue;
    const a = list[k - 1], b = list[k];
    if (OWNER.some((f) => b[f] !== undefined && J(b[f]) !== J(a[f]))) { const { cutAuto: _, ...his } = b; list = list.with(k, his); continue; }   // eslint-disable-line no-unused-vars
    list = removeCutAt(list, k, false) ?? list;
    if (b.describe && !a.describe) list = list.with(k - 1, { ...list[k - 1], describe: b.describe });
  }
  const autoT = new Set(), cuts = list.slice(1).map((s) => {
    if (!untouchedCut(s)) return s.start_ms;
    const d = fresh.reduce((b, t) => (Math.abs(t - s.start_ms) < Math.abs(b - s.start_ms) ? t : b));   // seen again: onto the new time
    autoT.add(d);
    return d;
  });
  // his cuts: none laid closer than a drag allows (MIN_SHOT_MS), nor where Detect first put one he moved (cutAuto)
  const his = list.slice(1).filter((s) => !untouchedCut(s)), moved = his.flatMap((s) => (Number.isFinite(s.cutAuto) ? [s.cutAuto] : []));
  const byHis = (t) => his.some((s) => Math.abs(s.start_ms - t) < Math.max(tol, MIN_SHOT_MS));
  for (const t of fresh) if (!near(cuts, t) && !near(gone, t) && !near(moved, t) && !byHis(t)) autoT.add(t);
  const bounds = [...new Set([a0, ...cuts, ...autoT, a1])].sort((x, y) => x - y);
  const out = [], under = (k) => det[sceneIndexAt(det, (bounds[k] + bounds[k + 1]) / 2)];
  for (let k = 0; k + 1 < bounds.length; k++) {
    const t0 = bounds[k], t1 = bounds[k + 1], o = list[sceneIndexAt(list, (t0 + t1) / 2)], d = under(k);
    const { loop, ...rest } = o, s = { ...rest, start_ms: t0, end_ms: t1 };
    for (const f of DETECTED) { if (d && d[f] !== undefined) s[f] = d[f]; else delete s[f]; }
    const more = [k > 0 && under(k - 1) === d, k + 2 < bounds.length && under(k + 1) === d];   // his cut inside d, before / after this piece
    if (s.transition && more.some(Boolean)) s.transition = softEdges(more[0] ? null : s.transition, more[1] ? null : s.transition);
    if (o.start_ms === t0 && o.end_ms === t1 && loop !== undefined) s.loop = loop;
    if (k && autoT.has(t0)) s.cutAuto = t0; else if (!k || o.start_ms !== t0) delete s.cutAuto;   // his cut keeps its own
    out.push(trimTo(s));
  }
  return out;
}
