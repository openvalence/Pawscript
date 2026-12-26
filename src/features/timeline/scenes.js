// scenes.js -- pure shot-list ops: the shot at a time, a cut at a time, frame edges, fade words, script coverage. A list is
// contiguous: [{start_ms, end_ms, sign?, loop?, describe?, tags?, camera?, kind?, transition?}] (camera = pawtrack camera.py
// segments; kind 'blank' | 'still' and transition {in, out, in_ms?, out_ms?} = pawtrack scenes.py, PROTOCOL v4.5), first start 0,
// each start = previous end, last end = duration. Ops return a new list, or null when refused.
import { lowerBound } from '../../lib/core/script.js';
import { playheadFrameStart, frameStartOf, frameLen } from '../../lib/lane.js';
import { resignAuto } from './auto-acts.js';

/** paw-kxz4: an edge onto the start of the real frame it meant (edgesOnFrames below): one on a frame start stays, else the start of
 *  the frame holding t + half a frame. -> t => t */
export function frameSnap(grid) {
  const half = frameLen(grid) / 2;
  return (t) => (!Number.isFinite(t) || frameStartOf(t, grid) === t ? t : frameStartOf(t + half, grid));
}
/** paw-kxz4: stored structure put on the start of the real frame it meant (grid: the player's clock, lane.js): an edge already on a
 *  frame start stays; one placed on the old n x frameMs grid meant the picture that grid's frame showed, the one at its middle
 *  (the player asked there), so it goes to the start of the real frame holding t + frameMs / 2. Edges:
 *  cuts (each interior shot start = the previous end; the first start and the last end stay), the marks' (Describe's untouched
 *  sections re-signed, so they stay Describe's),
 *  the modifiers' edges and the loops' edges (an untouched automatic loop's auto.t0 / t1 / end with them, so it stays automatic; a
 *  tiled loop stays: its tiles were made with its period). Points, runs and groups are not touched.
 *  -> {shots, marks, fx, loops, moved (edges), maxMs} with only the lists that changed, or null (all on frames). */
export function edgesOnFrames(doc, grid) {
  let moved = 0, maxMs = 0;
  const snap = frameSnap(grid);
  const on = (t) => { const s = snap(t); if (s !== t) { moved++; maxMs = Math.max(maxMs, Math.abs(s - t)); } return s; };
  const out = {}, sc = doc.shots || [];
  const starts = sc.map((s, i) => (i ? snap(s.start_ms) : s.start_ms));
  if (starts.every((t, i) => !i || t > starts[i - 1]) && starts.some((t, i) => t !== sc[i].start_ms)) {   // two cuts in one frame: left as they are
    for (let i = 1; i < sc.length; i++) on(sc[i].start_ms);   // counted
    out.shots = sc.map((s, i) => ({ ...s, start_ms: starts[i], end_ms: i < sc.length - 1 ? starts[i + 1] : s.end_ms, ...(i && s.cutAuto === s.start_ms && { cutAuto: starts[i] }) }));   // a Detect cut snapped is still Detect's
  }
  const spans = (key, keep = (e, t0, t1) => ({ ...e, t0, t1: Math.max(t1, t0 + 1) })) => {
    const l = doc[key] || [], n = l.map((e) => { const t0 = on(e.t0), t1 = e.t1 === undefined ? e.t1 : on(e.t1); return t0 === e.t0 && t1 === e.t1 ? e : t1 === undefined ? { ...e, t0 } : keep(e, t0, t1); });
    if (n.some((e, i) => e !== l[i])) out[key] = n;
  };
  spans('fx', (f, t0, t1) => ({ ...f, t0, t1: f.t1 === f.t0 ? t0 : Math.max(t1, t0 + 1) }));   // a spurt marker stays one instant
  spans('marks');   // a moment and an open base have no t1
  if (out.marks) out.marks = resignAuto(doc.marks, out.marks);
  const loops = (doc.loops || []).map((l) => {
    if (l.tiledTo > l.t1) return l;
    const auto = !!l.auto && l.t0 === l.auto.t0 && l.t1 === l.auto.t1, t0 = on(l.t0), t1 = on(l.t1);
    if (t0 === l.t0 && t1 === l.t1) return l;
    return { ...l, t0, t1: Math.max(t1, t0 + 1), ...(auto ? { auto: { ...l.auto, t0, t1: Math.max(t1, t0 + 1), end: snap(l.auto.end) } } : {}) };
  });
  if (loops.some((l, i) => l !== doc.loops[i])) out.loops = loops;
  return Object.keys(out).length ? { ...out, moved, maxMs } : null;
}

/** Index of the scene containing t (the last scene owns the end), -1 if none. */
export function sceneIndexAt(list, t) {
  for (let i = 0; i < list.length; i++) if (t >= list[i].start_ms && t < list[i].end_ms) return i;
  return list.length && t >= list[list.length - 1].end_ms ? list.length - 1 : -1;
}

/** paw-p52k: index of the shot / scene on screen at the player's playhead: by the playhead's frame start (lane.js playheadFrameStart), so
 *  a cut belongs to the shot that starts there whatever float the video reported. Every "at the playhead" lookup goes through it. */
export const sceneAtPlayhead = (list, player) => sceneIndexAt(list, playheadFrameStart(player));

/** Split scene containing t: both halves keep describe/sign/camera, the loop result is dropped (it was for the whole);
 *  `continues` (lib/scenes-continue.js) and `split` stay with the first half (the one right after the cutaway / camera
 *  move): the new cut is the user's. */
export function splitAt(list, t, minLen = 1) {
  const i = sceneIndexAt(list, t), s = list[i];
  if (!s || t - s.start_ms < minLen || s.end_ms - t < minLen) return null;
  const { loop, continues, split, ...rest } = s;   // eslint-disable-line no-unused-vars
  return [...list.slice(0, i), { ...rest, ...(continues != null && { continues }), ...(split && { split }), end_ms: t }, { ...rest, start_ms: t }, ...list.slice(i + 1)];
}

/** paw-jfwv: a dragged cut stops this far (ms) from its neighboring cut: a drag past it left a 1-frame shot (shotlist.js dragCut). */
export const MIN_SHOT_MS = 250;   // ponytail: one fixed floor; a per-fps or setting value if 250 ms ever blocks a real flash cut

/** The scene's soft edges as words: 'fade in 0.6 s', 'dissolve out 0.5 s' ([] for hard cuts). A blank holds only its
 *  black (paw-ef73.13): the ramps are its neighbors' (the scene before fades out, the next fades in), so its own fades
 *  read as theirs: 'faded out of the shot before' (in) / 'fades into the next shot' (out). */
export function transitionText(s) {
  const t = s?.transition, out = [], sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
  if (!t) return out;
  const blank = s.kind === 'blank';
  if (t.in === 'fade' || t.in === 'dissolve') out.push(`${t.in === 'fade' ? (blank ? 'faded out of the shot before' : 'fade in') : 'dissolve in'}${t.in_ms ? ' ' + sec(t.in_ms) : ''}`);
  if (t.out === 'fade' || t.out === 'dissolve') out.push(`${t.out === 'fade' ? (blank ? 'fades into the next shot' : 'fade out') : 'dissolve out'}${t.out_ms ? ' ' + sec(t.out_ms) : ''}`);
  return out;
}

/** The share (0..1) of [t0, t1) a script covers: the time between consecutive points at most `gap` ms apart. */
export function coverage(script = [], t0, t1, gap = 2000) {
  if (!(t1 > t0)) return 0;
  let cov = 0;
  for (let k = Math.max(1, lowerBound(script, t0)); k < script.length; k++) {
    const a = script[k - 1].at, b = script[k].at;
    if (b - a <= gap) cov += Math.max(0, Math.min(b, t1) - Math.max(a, t0));
    if (b >= t1) break;
  }
  return Math.min(1, cov / (t1 - t0));
}
/** A scene's run status for the Scenes panel: 'accepted' (the axis script covers half of it or more), else 'ghost' (a
 *  tracker run covers it: `ghost` = that run's ghost, the caller resolves it), else 'none'; cover = that coverage. */
export function sceneStatus(scene, script, ghost = null) {
  const a = coverage(script, scene.start_ms, scene.end_ms);
  if (a >= 0.5) return { state: 'accepted', cover: a };
  if (ghost) return { state: 'ghost', cover: coverage(ghost.script, scene.start_ms, scene.end_ms) };
  return { state: 'none', cover: a };
}
