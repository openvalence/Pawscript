// Scene and shot commands (scenes contain shots: shots.js). Alt+S / Alt+K are taken by the inspector, so these use
// Alt+Shift chords, which work in every tab. paw-ef73.18: the Scenes tab has no point editing, so there plain keys act on
// the shot / cut at the playhead or the selection (timeline.key.*: K cut, [ ] cuts, , . nudge a cut a frame; Alt+C cutaway
// and Delete as before); in Track / Refine / Review those letters keep their meanings (K shuttle stop, [ ] speed, , . points).
// paw-2lp7.5: scenes are gone from the timeline: the scene commands that remain here edit shots and cuts (shotlist.js), and leave
// the marks as they are. The region and scene-tag commands went with the action-region UI (Task 2.1): the new timeline marks
// actions in Phase 4. Task 2.2: the scene merges, joins, takes (camera move / cut) and merge offers went too. Task 2.4: the shot
// kinds other than the cutaway, and continue / mute, went (they no longer save: a cutaway continues when an action is marked
// under it); the cutaway has its two choices, scene motion ('scene': bridged from the shots around) or tracked ('timing':
// turn times from the shot itself).
import { tl, timelineOf, setShots, durOf, targetShot, targetShots, setSel, selOf, selectedShots, selRun } from './state.svelte.js';
import { sceneIndexAt } from './scenes.js';
import { shotKind, endingGuessed, shotCarried, actionRuns } from './read.js';
import { selShot, selAll, selInvert, selHull, selText, cleanSel, NO_SEL, nearestCut, selExtend, selToggle, shotLabel, contiguous, stretches } from './shots.js';
import { splitShotAt, whyNoSplit, removeCutAt, nudgeCut, setCutaway } from './shotlist.js';
import { trackingOf, peekGroups } from './deps.js';
import { seedFrames, seedStep } from '../tracking/seed-marks.js';
import { landAt } from './transitions.svelte.js';
import { clickRange } from './selection.js';
import { playheadFrameStart, gridOf } from '../../lib/lane.js';
import { guard, whyOf } from '../../app/commands.js';
import { toggleCmd } from '../../lib/selmodal.js';

const shotsOf = (app) => timelineOf(app).shots;
const has = guard((app) => shotsOf(app).length > 0, 'Open a video first');
/** paw-m3b6: why the Scenes tab / Shots row keys are off (has is false first: no scenes). */
const KEYS_WHY = 'Only in the Shots tab or the Shots row';
// structure at the playhead lands on the start of the frame on screen, wherever the playhead rests (paw-ef73.14)
const now = (app) => playheadFrameStart(app.player);
/**
 * Select (paw-k2u): the active shot's run is the selected run, seek = the playhead to the hull's start. paw-168y.6: the selection
 * itself is what commands act on (selection.js targetSpan); it does not select the points under it. paw-qkji, owner: Track takes
 * the range, so every shot selection (a click, Shift / Ctrl / Alt+click, a box, Ctrl+A, Ctrl+I, the right-click menu, the shot
 * left selected by a split or a merge) makes its hull the I-O range too (selection.js trackSpan); selecting no shot where some
 * were drops the range (Esc does not: selection.js clearSelection). how = the usage note's kind ('click', 'shift', 'box', ...).
 */
export function applySel(app, sel, how = 'click', { seek = true, range = true } = {}) {
  const T = timelineOf(app), l = T.shots, s = cleanSel(l, sel), had = tl.shots.length > 0;
  setSel(s);
  const h = selHull(l, s.shots);
  if (!h) { if (range && had) app.doc.range = null; app.usage?.note?.('scenes:select', { how, shots: 0, scenes: 0 }); return s; }   // the last shot Ctrl+clicked off, Alt+A: the range was theirs
  const t0 = h[0], t1 = Math.min(h[1], durOf(app));
  if (s.active >= 0) trackingOf(app)?.selectSceneRun?.(s.active);
  if (range) clickRange(app, t0, t1);   // paw-suvv9: Track takes it, the point keys do not
  if (seek) app.player.seek(landAt(app, t0, t1));   // paw-ef73.13: a shot that fades in lands on its first clean frame
  app.usage?.note?.('scenes:select', { how, shots: s.shots.length, scenes: actionRuns(T).filter(([lo, hi]) => s.shots.some((k) => k >= lo && k <= hi)).length });
  return s;
}
/** A click on shot i of `list`, on the Shots row and on the filmstrip alike: the keys are the points' (Shift adds or removes one shot,
 *  Ctrl extends from the active shot), Alt picks the whole action run, a plain click picks the shot. The shot's hull is the range too
 *  (paw-qkji), and the playhead lands on its start unless the click only changed a selection. */
export function shotClick(app, e, list, i) {
  tl.cut = null;
  if (e?.altKey) return applySel(app, selRun(timelineOf(app), i), 'run', { range: true });
  if (e?.ctrlKey || e?.metaKey) return applySel(app, selExtend(list, selOf(), i), 'ctrl', { seek: false, range: true });
  if (e?.shiftKey) return applySel(app, selToggle(list, selOf(), i), 'shift', { seek: false, range: true });
  return applySel(app, selShot(i), 'click', { range: true });
}
/** What a merge of b into a drops, in words: b's own type, cutaway, ending, X-ray / angle and description (a keeps its own). */
export function droppedFacts(a, b) {
  const w = [];
  if (b.type && b.type !== a.type) w.push('type');
  if (b.cutaway && !a.cutaway) w.push('cutaway');
  if (b.ending && b.ending !== a.ending) w.push('ending');
  if ((b.tags || []).length && (b.tags || []).some((t) => !(a.tags || []).includes(t))) w.push('X-ray and angle');
  if (b.describe && !a.describe) w.push('description');
  return w;
}
const andList = (w) => (w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0]);
/** The quiet toast of a merge of shots lo..hi of `list` (before the merge): which shots, and what the later ones left behind. */
function mergedToast(app, list, lo, hi) {
  const gone = [];
  let n = 0;
  for (let k = lo + 1; k <= hi; k++) { const w = droppedFacts(list[lo], list[k]); n += w.length; if (w.length) gone.push(`shot ${shotLabel(list, k)}'s ${andList(w)}`); }
  const cover = list[lo].cutaway && list.slice(lo + 1, hi + 1).some((x) => !x.cutaway);
  if (!n && !cover) return;
  app.toast(`Merged shots ${shotLabel(list, lo)} ${hi - lo > 1 ? 'to' : 'and'} ${shotLabel(list, hi)}`
    + (n ? `; ${gone.join(' and ')} ${n > 1 ? 'were' : 'was'} dropped` : '') + (cover ? '; the cutaway now covers both' : ''), 'quiet');
}
const frameOf = (app) => Math.max(1, Math.round(app.player.frameMs || 1));
/** One undoable shot edit (r: the new app.doc.shots) with its usage note; false (and a quiet toast) when refused. */
function edit(app, label, r, why, usage, facts) {
  if (!r) { app.toast(why, 'quiet'); return false; }
  app.transact(label, () => setShots(app, r));
  app.usage?.note?.(usage, facts);
  return true;
}
/** The shots with every cut after shot lo up to shot hi removed (shotlist.js removeCutAt, from the last), or null. */
function mergeRange(list, lo, hi) {
  let r = hi > lo ? list : null;
  for (let k = hi; r && k > lo; k--) r = removeCutAt(r, k);
  return r;
}
/** Each of `shots` set to cutaway mode f(shot) ('scene' | 'timing' | null), or null when nothing changes. */
function cutaways(list, shots, f) {
  let r = list;
  for (const k of shots) if (r[k]) r = setCutaway(r, k, f(r[k])) ?? r;
  return r === list ? null : r;
}
/** Shot structure edits (the commands below and the Shots row's right-click): cut at t, merge with the next / previous
 *  shot, merge a selection, the cutaway. */
export const structure = {
  splitShot: (app, t = now(app)) => { const r = splitShotAt(app.doc.shots, t, frameOf(app)); if (edit(app, 'Cut', r, whyNoSplit(app.doc.shots, t, frameOf(app)), 'scenes:splitShot', { at: t })) applySel(app, selShot(sceneIndexAt(r, t)), 'split', { seek: false }); },
  /** paw-2lp7.5: any two neighboring shots (no scene in the way any more): the cut between them goes (removeCut). */
  mergeShot: (app, i, dir = 1) => {
    const c = dir > 0 ? i + 1 : i;
    if (!(c >= 1 && c < app.doc.shots.length)) return app.toast(dir > 0 ? 'No next shot' : 'No previous shot', 'quiet');
    structure.removeCut(app, c);
  },
  /** The selected shots (their hull) as one shot: every cut inside it goes (removeCutAt, from the last). One undo step. */
  mergeShots: (app, shots = targetShots(app)) => {
    const before = app.doc.shots, r = shots.length > 1 ? mergeRange(before, shots[0], shots[shots.length - 1]) : null;
    if (edit(app, 'Merge shots', r, 'Select two shots or more to merge them', 'scenes:mergeSelected', { shots: shots.length })) { applySel(app, selShot(shots[0]), 'merge', { seek: false }); mergedToast(app, before, shots[0], shots[shots.length - 1]); }
  },
  /** Delete / X in the Shots row: the cuts go, not the time (shots tile the video): two or more selected shots side by side
   *  merge into one; a shot by itself merges into the shot before it (paw-69n87: each stretch of the selection on its own, one undo step). With nothing selected it does nothing (the playhead is no selection). */
  removeCuts: (app, shots = selectedShots(shotsOf(app))) => {
    if (!shots.length) return app.toast('Select a shot first', 'quiet');
    const runs = stretches(shots).map(([lo, hi]) => [lo === hi ? lo - 1 : lo, hi]).filter(([lo]) => lo >= 0);
    if (shots.length > 1 && !contiguous(shots)) {
      const before = app.doc.shots, r = runs.reduceRight((l, [lo, hi]) => l && mergeRange(l, lo, hi), before);
      if (edit(app, 'Merge shots', r, 'No cut there', 'scenes:mergeSelected', { shots: shots.length })) { applySel(app, selShot(runs[0][0]), 'merge', { seek: false }); for (const [lo, hi] of runs) mergedToast(app, before, lo, hi); }
      return;
    }
    if (shots.length > 1) return structure.mergeShots(app, shots);
    const i = shots[0];
    if (!(i > 0)) return app.toast('The first shot has no cut before it', 'quiet');
    structure.removeCut(app, i);
  },
  /** The shots a cutaway (on: carried from the shots around unless one is timed already), not one (false), or toggled
   *  (undefined: on unless all are). One undo step. */
  cutaway: (app, shots = targetShots(app), on) => {
    const l = app.doc.shots, up = on ?? !shots.every((k) => !l[k] || l[k].cutaway), r = cutaways(l, shots, (s) => (up ? s.cutaway ?? 'scene' : null));
    if (!edit(app, up ? 'Shot: cutaway' : 'Shot: the act on screen (tracked)', r, up ? 'A cutaway already' : 'Already the act on screen', 'scenes:kind', { on: up, kind: 'cutaway', shots: shots.length })) return;
    const T = timelineOf(app), k = shots.find((x) => T.shots[x]);
    app.toast(`${selText(T.shots, shots)} · ${kindWords(T, k)}`, 'quiet');
  },
  /** paw-2lp7.4: the cutaway's other choice on the marked shots: tracked, turn times from the shot's own motion (on, off, toggled). */
  timing: (app, shots = targetShots(app), on) => {
    const l = app.doc.shots, ks = shots.filter((k) => l[k]?.cutaway), up = on ?? !ks.every((k) => l[k].cutaway === 'timing');
    const r = ks.length ? cutaways(l, ks, () => (up ? 'timing' : 'scene')) : null;
    edit(app, up ? 'Cutaway: tracked' : 'Cutaway: bridged', r, ks.length ? 'Already so' : 'Only a cutaway has a bridge', 'scenes:cutawayMode', { mode: up ? 'track' : 'scene', shots: shots.length });
  },
  /** paw-ef73.18: the cut before shot i goes (Delete on a selected cut, Merge with next / previous shot): one shot. One undo step. */
  removeCut: (app, i) => {
    const before = app.doc.shots;
    if (!edit(app, 'Merge shots', removeCutAt(before, i), 'No cut there', 'scenes:removeCut', {})) return;
    tl.cut = null;
    applySel(app, selShot(i - 1), 'merge', { seek: false });
    mergedToast(app, before, i - 1, i);
  },
  /** , / .: the cut he can see is meant (meantCut) one frame earlier / later, the playhead on its new frame. */
  nudgeCut: (app, dir) => {
    const l = app.doc.shots, sel = selectedCut(app), i = meantCut(app), r = nudgeCut(l, i, dir, gridOf(app.player));
    if (i < 1) return app.toast(l.length > 1 ? 'Select a cut to move it, or step to one: {timeline.key.prevCut} / {timeline.key.nextCut}' : 'No cut to move', 'quiet');
    if (!edit(app, 'Nudge cut', r, 'The cut cannot move further: a shot would be under a frame', 'scenes:nudgeCut', { dir })) return;
    if (sel >= 1) tl.cut = r[i].start_ms;
    app.player.seek(r[i].start_ms);
  },
};
/** What shot i plays, one line (read.js shotKind; carried = an action is marked under the cutaway): 'Cutaway: bridged from the shots around it'. */
export function kindWords(T, i) {
  const k = shotKind(T, i);
  if (!k) return 'The act on screen, tracked';
  if (k === 'cutaway') {
    if (!shotCarried(T, i)) return 'Cutaway: quiet, no moving action under it';
    return T.shots[i].cutaway === 'timing' ? 'Cutaway: turn times from this shot, depth from around it' : 'Cutaway: bridged from the shots around it';
  }
  if (k === 'blank') return 'Blank: held, not tracked';
  if (endingGuessed(T, i)) return k === 'after' ? 'Guessed after. Fusion track takes it like any other shot' : `Guessed ${k}. It holds still until you track it alone`;
  return k === 'after' ? 'After: generated afterglow strokes, not tracked' : `${k[0].toUpperCase()}${k.slice(1)}: generated, not tracked`;
}

// the Shots row and the filmstrip (its twin in the Shots tab) both have the keyboard for these
const onShots = () => tl.focus === 'scenes' || tl.focus === 'filmstrip';
const scenesFocused = guard((app) => onShots() && has(app), (app) => (!onShots() ? 'Click the Shots row first' : whyOf(app, has)));
/** The playhead to the next (dir 1) / previous (-1) cut, or scene boundary (scenes); a shot that fades in: its first clean
 *  frame (paw-ef73.13). */
export function jumpCut(app, dir, scenes = false) {
  const T = timelineOf(app), first = new Set(actionRuns(T).map(([lo]) => lo));   // scenes: the shots that start an action run
  const t = now(app), eps = 1, what = scenes ? 'scene' : 'cut', cuts = T.shots.filter((s, k) => k > 0 && (!scenes || first.has(k))).map((s) => landAt(app, s.start_ms, s.end_ms));
  const c = dir > 0 ? cuts.find((x) => x > t + eps) : [...cuts].reverse().find((x) => x < t - eps);
  if (c == null) { app.toast(dir > 0 ? `No later ${what}` : `No earlier ${what}`, 'quiet'); return; }
  app.player.seek(c);
}
// paw-46du: the seed frames (painted parts, the runs' seeds: tracking/seed-marks.js seedFrames), for the marks on the Shots
// strip and the previous / next seed frame keys; recomputed only when the shots (the stored list or a drag's draft, not
// a derived copy) or the runs change. Each group is on the shot holding its frame.
const seedMemo = new WeakMap();   // the runs -> their seeds: weak, or it holds a closed document's runs
export function seedsOf(app) {
  const s = timelineOf(app).shots, r = trackingOf(app)?.runs ?? [], fm = app.player?.frameMs || 1000 / 30;
  let m = seedMemo.get(r);
  if (m?.s !== s || m.fm !== fm) seedMemo.set(r, m = { s, fm, v: seedFrames(s, r, fm / 2) });
  return m.v;
}
/** The playhead to the next (dir 1) / previous (-1) seed frame, round the video (not the shot), on that exact frame. */
export function jumpSeed(app, dir) {
  const t = seedStep(seedsOf(app), now(app), dir, Math.max(1, (app.player.frameMs || 1000 / 30) / 2));
  if (t == null) return;
  app.player.seek(t, { exact: true });
}
const hasSeeds = guard((app) => !!app.doc.media && seedsOf(app).length > 0, (app) => (!app.doc.media ? 'Open a video first' : 'No painted frames: paint the parts with Groups ({tracking.groups}) in the Track tab, or track a shot'));
// the keys (Shift+[ / Shift+]: the action edges' keys in the Scenes tab) reach these outside it with the Groups tool closed; the palette and the menus run them in every tab
const seedKeys = (app) => app.mode !== 'scenes' && !peekGroups?.(app)?.on;
/** paw-ef73.18: the plain keys' scope: the Scenes tab, with scenes (test/app-keys-scopes.test.mjs). */
export const scenesTab = guard((app) => app.mode === 'scenes' && has(app), (app) => (app?.mode !== 'scenes' ? 'Only in the Shots tab' : whyOf(app, has)));
// the Shots tab draws no points: the keys that select are the shots' in the whole tab, and never pick points nobody sees there
// (a script with no video too: no shots, so they select nothing)
const selectKeys = guard((app) => app.mode === 'scenes' || scenesFocused(app), KEYS_WHY);
/** The selected cut (tl.cut) as the index of the shot after it, else -1. */
export const selectedCut = (app) => cutIndex(app, tl.cut);
const cutIndex = (app, t) => (t == null ? -1 : shotsOf(app).findIndex((s, k) => k > 0 && Math.abs(s.start_ms - t) < 1));
/** The cut a key means: the selected one, else the lit grip under the pointer, else the one the playhead is on (its frame, the
 *  frame before it, or where [ / ] land on a shot that fades in); -1 = none of them, never a cut further away. */
function meantCut(app) {
  const l = shotsOf(app), t = now(app), k = nearestCut(l, t), fm = app.player.frameMs || 1000 / 30;
  const at = k >= 1 && Math.abs(l[k].start_ms - t) <= fm + 1 ? k : l.findIndex((s, j) => j > 0 && Math.abs(landAt(app, s.start_ms, s.end_ms) - t) <= 1);
  return [selectedCut(app), cutIndex(app, tl.hotCut), at].find((i) => i >= 1) ?? -1;
}

// ---- the bridge's timing option (lib/scenes-continue.js fillScript; the tracking store's `fills`, shown in the bridge ghost) ----
/** Plain words for a timing option that has nothing to show ({need} from the tracking store's `fills`): '' when it has. */
export function fillHint(f) {
  if (!f?.need) return '';
  return f.need === 'timing' ? 'Tracked: no tracked motion in it yet' : 'Tracked: too few strokes around it for depth';
}
const shotsAll = { id: 'timeline.scene.selectAll', title: 'Select all shots', keys: ['Ctrl+A'], group: 'scenes', hidden: true, when: selectKeys, run: (app) => applySel(app, selAll(shotsOf(app)), 'all', { seek: false }) };
const shotsNone = { id: 'timeline.scene.selectNone', title: 'Select no shot', keys: ['Alt+A'], group: 'scenes', hidden: true, when: selectKeys,
  run: (app) => { applySel(app, NO_SEL, 'none', { seek: false }); if (app.doc.selection?.ats?.size) app.select([]); } };   // points picked in another tab too: Delete would take them
export default [
  // Blender keys in the Shots tab, or while the Shots row has the keyboard; paw-qbvj: A toggles all / none, Ctrl+A all, Alt+A none
  shotsAll, shotsNone,
  toggleCmd({ id: 'timeline.scene.selectToggle', title: 'Select all / no shots (toggle)', group: 'scenes', hidden: true, when: selectKeys, empty: (app) => (has(app) ? '' : 'No shots to select'), any: () => tl.shots.length > 0, all: shotsAll, none: shotsNone }),
  { id: 'timeline.scene.invertSelection', title: 'Invert the shot selection', keys: ['Ctrl+I'], group: 'scenes', hidden: true, when: selectKeys, run: (app) => applySel(app, selInvert(shotsOf(app), selOf()), 'invert', { seek: false }) },
  { id: 'timeline.shot.mergeSelected', title: 'Merge the selected shots into one', group: 'scenes', when: guard((app) => has(app) && selectedShots(shotsOf(app)).length > 1, (app) => whyOf(app, has) || 'Select two shots or more first'), run: (app) => structure.mergeShots(app) },
  { id: 'timeline.shot.split', title: 'Cut the shot at the playhead', menu: 'Edit', group: 'scenes', when: has, run: (app) => structure.splitShot(app) },
  { id: 'timeline.shot.merge', title: 'Merge shot with next', group: 'scenes', when: guard((app) => has(app) && targetShot(app) >= 0 && targetShot(app) < shotsOf(app).length - 1, (app) => whyOf(app, has) || 'No shot after this one'), run: (app) => structure.mergeShot(app, targetShot(app), 1) },
  { id: 'timeline.shot.mergePrev', title: 'Merge shot with previous', group: 'scenes', when: guard((app) => has(app) && targetShot(app) > 0, (app) => whyOf(app, has) || 'No shot before this one'), run: (app) => structure.mergeShot(app, targetShot(app), -1) },
  // the cutaway (Alt+C; C is circle select since paw-qbvj) in the Scenes tab or while the Scenes row has the keyboard, and its timing
  // choice; the right-click on the shot
  { id: 'timeline.shot.cutaway', title: 'Cutaway on / off', keys: ['Alt+C'], group: 'scenes', when: guard((app) => scenesFocused(app) || scenesTab(app), (app) => whyOf(app, has) || KEYS_WHY),
    run: (app, args) => structure.cutaway(app, args?.shots ?? targetShots(app), args?.on) },
  { id: 'timeline.shot.bridge.timing', title: 'Cutaway: tracked on / off', group: 'scenes', when: has,
    run: (app, args) => structure.timing(app, args?.shots ?? targetShots(app), args?.on) },
  // paw-ef73.18: the Scenes tab's single keys (scenesTab); one undo step each, structure on frame starts
  { id: 'timeline.key.cut', title: 'Shots tab: cut here (split the shot at the playhead)', keys: ['K'], group: 'scenes', when: scenesTab, run: (app) => structure.splitShot(app) },
  { id: 'timeline.key.prevCut', title: 'Shots tab: previous cut', keys: ['['], group: 'scenes', when: scenesTab, run: (app) => jumpCut(app, -1) },
  { id: 'timeline.key.nextCut', title: 'Shots tab: next cut', keys: [']'], group: 'scenes', when: scenesTab, run: (app) => jumpCut(app, 1) },
  { id: 'timeline.key.prevSeed', title: 'Go to previous painted frame', tip: 'Or the start frame of a run, round the video', aliases: ['seed', 'seed frame', 'groups frame'],
    keys: ['Shift+['], group: 'scenes', keyWhen: seedKeys, when: hasSeeds, run: (app) => jumpSeed(app, -1) },
  { id: 'timeline.key.nextSeed', title: 'Go to next painted frame', tip: 'Or the start frame of a run, round the video', aliases: ['seed', 'seed frame', 'groups frame'],
    keys: ['Shift+]'], group: 'scenes', keyWhen: seedKeys, when: hasSeeds, run: (app) => jumpSeed(app, 1) },
  { id: 'timeline.key.nudgeEarlier', title: 'Shots tab: move the cut one frame earlier', keys: [','], group: 'scenes', when: scenesTab, run: (app) => structure.nudgeCut(app, -1) },
  { id: 'timeline.key.nudgeLater', title: 'Shots tab: move the cut one frame later', keys: ['.'], group: 'scenes', when: scenesTab, run: (app) => structure.nudgeCut(app, 1) },
];
