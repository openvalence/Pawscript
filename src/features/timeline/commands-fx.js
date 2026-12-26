// commands-fx.js -- the effects (doc.fx, lib/fx.js): their edits, the fits, the balls contraction peaks (cum detect reads them).
// Every effect a person places is owned by its mark on the Actions row (owned-fx.js): commands-marks.js moves, copies, mutes and deletes
// those; adding one: commands-add.js. What has no mark (hand edits: Patch, Nudge) is on the Hand edits row (FxLane.svelte):
// Delete / G / S / Escape here fire only while that row has keyboard focus and one is selected. Every edit is ONE app.transact.
import { tl, newId, durOf, setDraft, clearDraft, listOf } from './state.svelte.js';
import { remove } from './intervals.js';
import { markIds } from './selection.js';
import { grabRow, follower } from './interact.js';
import { gridOf, frameStartOf, frameAt, frameTime, clockOf, playheadFrameStart } from '../../lib/lane.js';
import { setFxParams, editFx, toggleMute, duplicateFx, movedFx, linkFx, unlinkFx, linkMembers, withInner } from './fx-edit.js';
import { FX_KINDS, fitProfile, fitKnotIn, fitKnotOut, fitInsertion, throbPeriod, isPointFx, isPushFx, limitedShare, applyFx, pushFollow, fxParams, knotMode, bandHi, ENV_PRESETS, PULSED } from '../../lib/fx.js';
import { fxCtxOf, finalScript, finalOf, docOf } from '../../lib/finish.js';
import { strokeShape } from '../../lib/match-strokes.js';
import { fmtTime } from '../../lib/time-format.js';
import { pathKeys, pathPiece } from '../../lib/fx-keys.js';
import { run as runXform } from '../../lib/xform.js';
import { trackerRuns, chooseRun } from './tracker-runs.js';
import { scalePeaks } from '../../lib/runs-channel.js';
import { trackingOf, machineKnots } from './deps.js';
import { resolveTracked, runSource, runSourceText, REACTS, assignedOf, ownMove, OWN_TIMING } from './mods-tracked.js';
import { srcRuns } from './mod-runs.js';
import { loadPicks, handEdits, ownedBy } from './owned-fx.js';
import { autoKey, runNo } from './sam-source.js';
import { scriptOf, liveOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live
import { lowerBound, posAt } from '../../lib/core/script.js';
import { addEditorSelection } from '../../ui/kit/editor-item.svelte.js';
import { guard, whyOf } from '../../app/commands.js';
import { toggleCmd } from '../../lib/selmodal.js';

/**
 * "Fit from motion" for a Reshape over [t0, t1]: the tracker run under the span (the visible run covering most of it,
 * tracker-runs chooseRun), its own track (the per-scene channel composition `lane` when a channel is picked, else
 * the sidecar's samples) against its keyframes. -> Reshape params | null (no run with samples there).
 */
export function fitShape(app, t0, t1) {
  const { g, track } = runUnder(app, t0, t1);
  return g && track?.t?.length ? fitProfile(track, g.script, t0, t1) : null;
}
/** The stroke's tracker run under [t0, t1] (tracker-runs chooseRun) and its own track (channel lane, else samples), whichever lane is
 *  active: the modifiers act on the stroke. -> {g, track}. */
function runUnder(app, t0, t1) {
  const g = chooseRun({ t0, t1 }, trackerRuns(app.doc.ghosts, 'stroke'), trackerRuns(app.doc.ghosts, 'stroke', true));
  const run = g && trackingOf(app)?.run?.(g.id);
  return { g, run, track: run?.lane?.t?.length ? run.lane : run?.samples };
}
/** "Fit" for a throb over [t0, t1]: the beat period off the run's balls / penis scale-channel peaks there (the pulses are
 *  the throb), else off the small dips of its track (lib/fx throbPeriod; runs-channel scalePeaks). -> {period} | null. */
export function fitThrob(app, t0, t1) {
  const { run, track } = runUnder(app, t0, t1), peaks = (ch, sign = -1) => (ch?.t?.length ? scalePeaks(ch, t0, t1, { sign, minGapMs: 200 }) : []);
  const own = Object.keys(run?.channels || {}).filter((c) => /^sem_c[12]_(balls|penis)\d*_scale$/.test(c));   // paw-x99: a character's balls / penis too
  for (const k of ['sem_balls_scale', 'sem_penis_scale', ...own.sort((a, b) => b.includes('_balls') - a.includes('_balls'))]) { const p = throbPeriod(peaks(run?.channels?.[k])); if (p) return { period: p }; }
  const p = throbPeriod(peaks(track)) ?? throbPeriod(peaks(track, 1));   // the track's sign is the tracker's
  return p ? { period: p } : null;
}
/** "Fit" for a single knot over [t0, t1]: push / pop timing off the run's track (lib/fx fitKnotIn). -> params | null. */
export function fitKnot(app, t0, t1) {
  const { track } = runUnder(app, t0, t1);
  return track?.t?.length ? fitKnotIn(track, t0, t1) : null;
}
/** "Fit" for an unknot over [t0, t1]: pull / pop timing off the run's track (lib/fx fitKnotOut). -> params | null. */
export function fitUnknot(app, t0, t1) {
  const { track } = runUnder(app, t0, t1);
  return track?.t?.length ? fitKnotOut(track, t0, t1) : null;
}
/** "Fit" for a push / pull over [t0, t1]: its timing off the run's track (lib/fx fitInsertion). -> params | null. */
export function fitInsert(app, t0, t1) {
  const { track } = runUnder(app, t0, t1);
  return track?.t?.length ? fitInsertion(track, t0, t1) : null;
}
/** paw-14ueq: does modifier m's measured depth ({t, v, w}: mod-runs.js measureOf) reach what plays under it? A shot's run lies there: it
 *  does (tracking/signal-store.js spansOf splices it into every shot run, and Bake, a point edit or Flatten copy that run's points). No range
 *  of one: when the points there already move as the depth does (made permanent from a run that is gone since, or placed that
 *  way), so its curve would only play the same move again. A shot baked before the modifier was tracked is no different (paw-dv5b3). base: the stroke as it plays. */
function depthPlays(app, tr, base, m, depth) {
  const shotRun = (id) => { const r = tr?.run?.(id); return !!r && !r.mod; };
  // paw-a3hd4: only when runs lie under all of it. Under part of it the depth would play there and nothing past it: one move stays one
  // move, so its whole curve plays (over the depth in those points)
  const under = (tr?.segmentsOn?.('stroke') ?? []).flat().filter((x) => x.run && x.t0 < m.t1 && x.t1 > m.t0 && shotRun(x.run)).sort((a, b) => a.t0 - b.t0);
  let to = m.t0;
  for (const x of under) if (x.t0 <= to + PART_MS) to = Math.max(to, x.t1);
  if (under.some((x) => x.by !== 'baked')) return to >= m.t1 - PART_MS;   // lib/plays.js: every piece of a range names its run, playing or not
  if (lowerBound(base, m.t1) - lowerBound(base, m.t0) < 2) return false;
  let n = 0, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
  for (let j = 0; j < depth.t.length; j++) if (depth.w[j] >= 0.5) { const x = depth.v[j], y = posAt(base, depth.t[j]); n++; sx += x; sy += y; sxy += x * y; sxx += x * x; syy += y * y; }
  return Math.abs(n * sxy - sx * sy) >= DEPTH_R * Math.sqrt(Math.max(1e-9, (n * sxx - sx * sx) * (n * syy - sy * sy)));
}
const DEPTH_R = 0.8, PART_MS = 100;   // a gap up to PART_MS (a cut's frames, a range's end on its last sample) is no gap
/** The modifiers fx as they act (resolveTracked), uncached: what a source not picked yet would play (mod-menu.js). */
export function actsAs(app, fx) {
  const tr = trackingOf(app), base = scriptOf(app, 'stroke'), grid = gridOf(app.player);
  return resolveTracked(fx, (t0, t1) => runUnder(app, t0, t1).run, (m) => srcRuns(tr?.runs, m), (t) => frameStartOf(t, grid), (m, depth) => depthPlays(app, tr, base, m, depth));
}
const tmemos = new WeakMap();   // paw-shgb: per app (a tab each): two tabs never evict each other's, a closed tab's runs go with it
/** The modifiers as they act (mods-tracked.js resolveTracked: a modifier whose reacting part has a tracked run over it
 *  takes its timing from it), for doc.fx as it is: {of: doc.fx, list, by: Map(id -> what drives it)}. Cached on the
 *  modifiers, the runs, the ghosts and the stroke's points (its run ranges; lib/finish.js finalScript reads it through finishEnv). */
export function trackedOf(app) {
  // paw-r9nh: a modifier drag's draft too (`of` stays doc.fx: lib/finish.js plays `list` while it is drawn), so the final
  // follows the drag; tracked spurts on the start of their frame
  const tr = trackingOf(app), of = app.doc.fx || [], fx = listOf(app, 'fx'), runs = tr?.runs, ghosts = app.doc.ghosts, base = scriptOf(app, 'stroke'), ranges = tr?.runRanges;
  loadPicks(app);
  const tmemo = tmemos.get(app);
  if (tmemo && tmemo.fx === fx && tmemo.of === of && tmemo.runs === runs && tmemo.ghosts === ghosts && tmemo.base === base && tmemo.ranges === ranges) return tmemo.res;
  const res = { of, ...actsAs(app, fx) };
  tmemos.set(app, { fx, of, runs, ghosts, base, ranges, res });
  return res;
}

/** What can drive modifier m (mods-tracked.js sourcesOf / assignedOf): {own: its own runs and the one its src names, shot:
 *  the run under its span}. */
export const sourcesFor = (app, m) => ({ own: srcRuns(trackingOf(app)?.runs, m), shot: runUnder(app, m.t0, m.t1).run ?? null });

/** A Push in / Pull out that follows the motion under it (trackedOf: a run under it, no timing of his own): its keys over
 *  the stroke as it is (lib/fx pushFollow, p its params with the drag draft), for the curve editor. Approximate: the base
 *  without Autorange or the effects before it. -> keys | null (the plain push plays). */
export function followKeys(app, fx, p) {
  if (!isPushFx(fx)) return null;
  const path = pathKeys(p.path);
  if (path) { const d = pathPiece(scriptOf(app, 'stroke'), path, fx.t0, fx.t1, fx.t0, fx.t1); return d && d.piece.map((q) => [(q.at - fx.t0) / (fx.t1 - fx.t0), q.pos]); }   // paw-bmlb6: his dots
  if (!trackedOf(app).list.find((e) => e.id === fx.id)?.follow) return null;
  const s = scriptOf(app, 'stroke'), lvl = (t) => Math.round(posAt(s, t));
  return s.length > 1 ? pushFollow(s, fx.t0, fx.t1, p.from ?? lvl(fx.t0), p.to ?? lvl(fx.t1)) : null;
}
const fxOf = (app) => app.doc.fx || [];
/** The Hand edits row's: paw-r0vv9: one a mark owns is shaped from its mark and goes with it. */
const rowOf = (app) => handEdits(fxOf(app));
/** What a command on one effect acts on: args.id, else the selected hand edit, else the selected mark's own. */
const selected = (app, args) => fxOf(app).find((e) => e.id === (args?.id ?? tl.fx)) ?? (args?.id ? null : ownedBy(fxOf(app), tl.mark));
const minLen = (app) => Math.round(app.player.frameMs) || 100;
/** paw-rsc: a baked effect's motion is in the points (Bake keeps none of the points from before), so it may only play again where a
 *  live run plays over its whole span (tracking Unbake gave the shot back to its run): anywhere else it would act twice. */
const inPoints = (app, e) => {
  let t = e.t0;
  for (const s of liveOf(app, 'stroke')?.spans ?? []) if (s.t0 <= t && s.t1 > t) t = s.t1;
  return t < Math.max(e.t1, e.t0 + 1);
};
/** What an edit of a baked effect e says: it changes nothing that plays. */
export const bakedNote = (app, e) => (inPoints(app, e) ? 'This modifier is baked into the points, so changing it does not change what plays. To shape it again, undo the Bake.'
  : 'This modifier is baked, so changing it does not change what plays. Unbake it first.');
/** paw-ck1m: a modifier added where an existing run already tracks its part is sourced from that run in the same step
 *  (mods-tracked.js runSource), with one toast. -> next (the same array when none is). */
export function withRunSources(app, next, was) {
  const tr = trackingOf(app);
  if (!tr?.runs?.length) return next;
  let said = '';
  const out = next.map((e) => {
    if (was.has(e.id) || e.src !== undefined || !REACTS[e.kind] || e.seeds) return e;
    const p = runSource(e, tr.runs, tr.runRanges || []);
    if (!p) return e;
    said ||= runSourceText(FX_KINDS[e.kind]?.label ?? e.kind, p);
    return autoPulses(app, e, { ...e, src: { run: p.run, ch: p.ch } });
  });
  if (!said) return next;
  app.toast(said, 'info');   // not quiet: the add's own quiet toast follows and would replace it
  return out;
}
/** call 2: a Throbbing / Winking on Auto (beat mask, maskFrom unset or the old src's run) whose src changed to `next`'s:
 *  Auto reads the run next.src names when it has the part's mask (sam-source.js autoKey), so no SAM job of its own runs. */
export function autoPulses(app, was, next) {
  const p = fxParams(was);
  if (!PULSED.has(was.kind) || p.beat !== 'mask' || (p.maskFrom != null && p.maskFrom !== autoKey(app, was))) return next;
  const key = autoKey(app, next) ?? undefined;
  if (key === p.maskFrom) return next;
  const params = { ...next.params, maskFrom: key };
  if (key == null) delete params.maskFrom;
  return { ...next, params };
}
export const NO_STROKES = 'No strokes play here, so this modifier has nothing to change';
/** paw-v214m: an Orgasm and its spurts make their own moves, but only between two points of the script: past its end they wait for a later shot. */
export const NO_REACH = 'The script does not reach this yet, so the spurts are silent until it does';
/** paw-68kqx: a new effect (or an owned one, its mark placed) over a span where the stroke has fewer than 2 points, and that
 *  leaves the script as it is (a Tie or a push makes its own move over a hold): one quiet toast. A spurt is a point: the
 *  second around it. A muted one changes nothing anyway. */
export function noStrokesNote(app, added) {
  const s = scriptOf(app, 'stroke'), pad = (e) => (isPointFx(e) ? 1000 : 0);
  const none = added.filter((e) => e && !e.muted && lowerBound(s, e.t1 + pad(e) + 1) - lowerBound(s, e.t0 - pad(e)) < 2 && applyFx(s, [e]) === s);
  if (none.length) app.toast(none.every((e) => e.kind === 'orgasm' || e.kind === 'spurt') ? NO_REACH : NO_STROKES, 'quiet');
}
export const LIMITED = 'Faster than a body moves: most of this is taken back';
/** paw-68kqx: the effect editor's line when the ceiling (lib/finish.js CEILING, lib/fx limitSpans: its top speed, its shortest gap) takes more
 *  than two-thirds of effect e's change back. Approximate: e alone over scriptOf, without the effects under it or the
 *  Autorange pass. -> LIMITED | ''. */
export function limitNote(app, e) {
  if (!e || e.muted || isPointFx(e)) return '';
  return limitedShare(scriptOf(app, 'stroke'), e, fxCtxOf(app.finishEnv?.() ?? {})) > 2 / 3 ? LIMITED : '';
}
/** The effect editor's limitNote, read `ms` after the effect last changed: a drag on the stroke lane's handles writes it every frame
 *  (the editor's own drags are skipped by the editor) and a 10 min Smooth costs ~90 ms a read. Another effect clears the line at
 *  once. -> {read(get: () => the effect now), stop()}; show(line) */
export function limitReader(app, show, ms = 250) {
  let t = null, id;
  const stop = () => { clearTimeout(t); t = null; };
  return { stop, read(get) {
    stop();
    if (get()?.id !== id) { id = get()?.id; show(''); }
    t = setTimeout(() => { t = null; show(limitNote(app, get())); }, ms);
  } };
}
export const commitFx = (app, label, next, opts) => {
  const was = new Map(fxOf(app).map((e) => [e.id, e]));
  next = withRunSources(app, next, was);
  app.transact(label, () => { app.doc.fx = next; }, opts);
  const edited = next.filter((e) => was.has(e.id) && was.get(e.id) !== e);
  if (edited.length && edited.every((e) => e.baked)) app.toast(bakedNote(app, edited[0]));
};

/** A new modifier's effect e as it is laid: a Reshape starts from the motion's own profile there (then it is adjustable), a Match strokes from
 *  the stroke at the playhead (none there: the one in the middle of its span, lib/match-strokes.js). */
export function fitNew(app, e) {
  if (e.kind === 'match') { const s = !e.params?.up && strokeShape(finalOf(app, 'stroke') || [], playheadFrameStart(app.player)); return s ? { ...e, params: { ...e.params, down: s.down, up: s.up, at: s.at } } : e; }
  if (e.kind !== 'shape') return e;
  const params = fitShape(app, e.t0, e.t1);
  if (!params) app.toast('Reshape: no tracked samples to fit, drag the handles or track the shot', 'quiet');
  return params ? { ...e, params } : e;
}

/** The multi-selection (Shift+click / a box on the Hand edits row), else the selected one. */
export const selIds = (app) => (tl.fxSel?.length ? tl.fxSel : tl.fx ? [tl.fx] : []).filter((id) => rowOf(app).some((e) => e.id === id));
/** The effects of what is selected: the selected marks' own (the Actions row), else the Hand edits row's. */
export const effectIds = (app) => { const own = markIds(app).map((id) => ownedBy(fxOf(app), id)?.id).filter(Boolean); return own.length ? own : selIds(app); };
const kindsOf = (app, ids) => ids.map((id) => fxOf(app).find((e) => e.id === id)?.kind);
const canLink = (app) => { const k = kindsOf(app, effectIds(app)); return k.some((x, i) => k.indexOf(x) !== i); };
/** What Unlink acts on: args.id's whole group, else the linked ones of the selection. */
const linkedSel = (app, args) => (args?.id ? linkMembers(fxOf(app), args.id).filter((e) => e.link).map((e) => e.id) : effectIds(app).filter((id) => fxOf(app).find((e) => e.id === id)?.link));

/** Shift a group of modifiers (and their inner events: an orgasm's spurts) by one dt, clamped so none leaves 0..dur
 *  (others never move: layers). -> {list, dt}. */
export function shiftFx(list, ids, dt, dur = Infinity) {
  ids = withInner(list, ids);
  const g = list.filter((e) => ids.includes(e.id));
  if (!g.length) return { list, dt: 0 };
  const d = Math.max(-Math.min(...g.map((e) => e.t0)), Math.min(dur - Math.max(...g.map((e) => e.t1)), Math.round(dt)));
  return { list: d ? list.map((e) => (ids.includes(e.id) ? movedFx(e, e.t0 + d, e.t1 + d) : e)) : list, dt: d };
}
/** Scale the ranged modifiers `ids` about each one's own center by f (at least minMs long, cut at 0 and dur; spurts stay). -> list (the
 *  same one when nothing changes). */
export function scaleFx(list, ids, f, minMs = 1, dur = Infinity) {
  const next = list.map((e) => {
    if (!ids.includes(e.id) || isPointFx(e)) return e;
    const c = (e.t0 + e.t1) / 2, h = Math.max(minMs / 2, ((e.t1 - e.t0) * Math.abs(f)) / 2);
    const t0 = Math.max(0, Math.round(c - h)), t1 = Math.min(dur, Math.round(c + h));
    return t0 === e.t0 && t1 === e.t1 ? e : { ...e, t0, t1 };
  });
  return next.some((e, i) => e !== list[i]) ? next.sort((a, b) => a.t0 - b.t0) : list;
}
const fxFocused = guard(() => tl.focus === 'fx', 'Click the Hand edits row first');
/** paw-m3b6: why a command on the focused row's selection is off. */
const selWhy = (app) => whyOf(app, fxFocused) || 'Select a hand edit first';
const pickFx = (ids) => { tl.fxSel = ids; tl.fx = ids[0] ?? null; };
/** S on the selection: each ranged modifier scales about its center (mouse or a typed factor), one undo step. Planned on the
 *  effects as they are at each step and at confirm (an edit that lands mid-scale stays). */
function scaleSel(app) {
  const ids = selIds(app), w = document.querySelector('[data-tl-lane="fx"]')?.clientWidth || 1000;
  runXform({ kind: 'scale', axes: 'y', origin: tl.hover?.lane === 'fx' ? [tl.hover.x, tl.hover.y] : null,
    mouse: (o, p) => ({ f: Math.max(0.05, 1 + (p[0] - o[0]) / (w / 4)) }),
    preview: (a) => { setDraft('fx', scaleFx(fxOf(app), ids, a.f, minLen(app), durOf(app))); return a; },
    cancel: () => clearDraft('fx'),
    confirm: (a) => { clearDraft('fx'); const b = fxOf(app), out = scaleFx(b, ids, a.f, minLen(app), durOf(app)); if (out !== b) commitFx(app, ids.length > 1 ? 'Scale hand edits' : 'Scale hand edit', out); } });
}
/** G (dup: Shift+D, copies right after their originals first) on the selection: they follow the mouse in time. */
function grabSel(app, dup = false) {
  let ids = selIds(app);
  if (dup) {
    let l = fxOf(app);
    const copies = [];
    for (const id of ids) { const r = duplicateFx(l, id, { dur: durOf(app), minLen: minLen(app), newId: () => newId('fx') }); if (r) { l = r.list; copies.push(r.id); } }
    if (!copies.length) return app.toast('No room after them to duplicate', 'warn');
    commitFx(app, copies.length > 1 ? 'Duplicate hand edits' : 'Duplicate hand edit', l);
    ids = copies; pickFx(copies);
  }
  // the video shows the first one's start as it moves, as a drag on the row does (interact.js follower: one seek at rest, Esc: back)
  const head = follower(app), show = (r) => { head.to(r.list.find((x) => x.id === ids[0])?.t0); return r; };
  let moved = false;   // G alone (before the mouse moves) leaves the playhead where it is
  grabRow(app, 'fx', 'fx', (base, dt) => { const r = shiftFx(base, ids, dt, durOf(app)); return (moved ||= !!dt) ? show(r) : r; }, (next) => { head.end(); commitFx(app, ids.length > 1 ? 'Move hand edits' : 'Move hand edit', next); }, () => head.cancel());
}
/** Delete the modifiers `ids` and their inner events (an orgasm's spurts go with it). */
export const deleteFx = (app, ids) => {
  const own = new Set(fxOf(app).filter((e) => e.on).map((e) => e.id)), go = withInner(fxOf(app), ids.filter((id) => !own.has(id))).filter((id) => !own.has(id));   // never one a mark owns
  if (!go.length) return app.toast('Delete its mark on the Actions row to remove this modifier', 'quiet');
  commitFx(app, `Delete ${ids.length > 1 ? 'hand edits' : FX_KINDS[fxOf(app).find((e) => e.id === ids[0]).kind]?.label ?? 'hand edit'}`, remove(fxOf(app), go)); if (ids.includes(tl.fx)) tl.fx = null; tl.fxSel = [];
};
/** Mute the effects `ids`, or unmute them when every one is muted: one undo step. */
export function muteFx(app, ids) {
  const fx = fxOf(app), go = fx.filter((e) => [ids].flat().includes(e.id)), off = go.every((e) => e.muted);
  if (!go.length) return false;
  commitFx(app, `${off ? 'Unmute' : 'Mute'} ${go.length > 1 ? `${go.length} modifiers` : go[0].label ?? labelOf(go[0])}`, go.filter((e) => !!e.muted === off).reduce((l, e) => toggleMute(l, e.id), fx));
  return true;
}
/** The selected modifiers a frame earlier (s -1) / later (1), onto the frame's start (no drift off the grid); rapid presses one undo step. */
function nudgeFxSel(app, s) {
  const ids = selIds(app), g = gridOf(app.player), t0 = Math.min(...fxOf(app).filter((e) => ids.includes(e.id)).map((e) => e.t0));
  const dt = clockOf(g) ? frameTime(frameAt(t0, g) + s, g) - t0 : s * 33;
  const r = shiftFx(fxOf(app), ids, dt, durOf(app));
  if (r.dt) commitFx(app, 'Nudge hand edit', r.list, { coalesce: true });
}
// paw-5z78: the modifiers selected on the focused Hand edits row are an editor selection (ui/kit/editor-item.svelte.js): plain
// left / right nudge them a frame, Escape drops the selection
addEditorSelection({ active: (app) => fxFocused() && selIds(app).length > 0, nudge: (app, dx) => { if (dx) nudgeFxSel(app, dx); }, drop: () => pickFx([]) });

// ---- UI audit 2 batch B: the commands every modifier menu row and FxEditor button runs (mod-menu.js), one undo step each ----
const byId = (app, id) => fxOf(app).find((e) => e.id === id) ?? null;
const labelOf = (e) => FX_KINDS[e.kind]?.label ?? e.kind;
/** What times modifier id: src = {run, ch} (a run's part), 'none' (its own curve) or null (Auto: the one run that fits). An Auto
 *  pulse source follows its new src (autoPulses). own false: a Push in / Pull out's own times or dots go in the same step, or they would
 *  play instead. */
function setSource(app, { id, src, own } = {}) {
  const e = byId(app, id);
  if (!e || !(src == null || src === 'none' || src?.run)) return false;
  const was = e.src ?? null, clear = own === false && isPushFx(e) && ownMove(e);
  if (!clear && JSON.stringify(was) === JSON.stringify(src ?? null)) return true;
  const { src: _, ...rest } = clear ? { ...e, params: Object.fromEntries(Object.entries(e.params).filter(([k]) => k !== 'path' && !OWN_TIMING.includes(k))) } : e, next = autoPulses(app, e, src == null ? rest : { ...rest, src });   // eslint-disable-line no-unused-vars
  const label = src == null ? 'automatic timing' : src === 'none' ? 'its own timing' : `timing from run #${runNo(app, src.run)}`;
  commitFx(app, `${labelOf(e)}: ${label}`, fxOf(app).map((x) => (x === e ? next : x)));
  app.usage?.note?.('timeline:fx.source', { kind: e.kind, src: src?.run ? 'run' : src ?? 'auto' });
  return true;
}
/** A Push in / Pull out's own timing: its push and pop where the current fit puts them (so the curve does not jump), else
 *  the plain push's fit off the motion -> {push, popAt} | null. */
export function ownTiming(app, e) {
  const { own, shot } = sourcesFor(app, e), fit = assignedOf(e, own, shot)?.params ?? fitInsert(app, e.t0, e.t1);
  return fit && OWN_TIMING.every((k) => fit[k] != null) ? Object.fromEntries(OWN_TIMING.map((k) => [k, fit[k]])) : null;
}
/** own: the Push in / Pull out keeps its own push and pop times; false: it follows the tracked motion under it again. */
function setTiming(app, { id, own } = {}) {
  const e = byId(app, id);
  if (!isPushFx(e)) return false;
  const k = own ? ownTiming(app, e) : { push: undefined, popAt: undefined };   // either way instead of its dots (params.path)
  if (!k) { app.toast('No tracked push or pull under this modifier: drag the handles', 'quiet'); return false; }
  commitFx(app, `${labelOf(e)}: ${own ? 'own timing' : 'follows the tracked motion'}`, setFxParams(fxOf(app), id, { ...k, path: undefined }));
  return true;
}
/** "Fit from motion", per kind (as FxEditor's Fit was): a Throbbing's beat period, a push / pull's or a Tie's / Untie's
 *  timing, a Reshape's profile. One undo step; a toast says why when nothing under it fits. */
export function fitFx(app, { id } = {}) {
  const e = byId(app, id);
  if (!e) return false;
  const mode = e.kind === 'knotting' ? knotMode(e.params) : null, put = (label, k) => { commitFx(app, label, setFxParams(fxOf(app), id, k)); return true; };
  if (e.kind === 'throbbing') {
    const k = fitThrob(app, e.t0, e.t1);
    return k ? put(`Throbbing: fit the beat (${k.period} ms)`, k) : (app.toast('No pulses under this modifier to time the beat: drag the period', 'quiet'), false);
  }
  if (isPushFx(e)) {
    const k = fitInsert(app, e.t0, e.t1);
    return k ? put(`${labelOf(e)}: fit from motion`, { ...k, path: undefined }) : (app.toast('No tracked push or pull under this modifier: drag the handles', 'quiet'), false);
  }
  if (mode === 'unknot' || mode === 'single') {
    const k = mode === 'unknot' ? fitUnknot(app, e.t0, e.t1) : fitKnot(app, e.t0, e.t1), what = mode === 'unknot' ? 'pull' : 'push';
    return k ? put(`Knotting: fit the ${what} from motion`, k) : (app.toast(`The tracked motion under this modifier does not show the ${what}: drag the handles`, 'quiet'), false);
  }
  if (e.kind === 'match') {   // from the line under it: its own work is no stroke to copy
    const s = strokeShape(finalScript({ ...docOf(app), fx: fxOf(app).filter((x) => x.id !== e.id) }, 'stroke', app.finishEnv?.() ?? {}), playheadFrameStart(app.player));
    return s ? put(`Match strokes: the stroke at ${fmtTime(s.at)}`, { down: s.down, up: s.up, at: s.at }) : (app.toast('No whole stroke at the playhead to copy: go to one with a top on both sides', 'quiet'), false);
  }
  if (e.kind !== 'shape') return false;
  const f = fitShape(app, e.t0, e.t1);
  return f ? put('Reshape: fit from motion', f) : (app.toast('No tracked samples under this modifier: track the shot first', 'quiet'), false);
}
/** The Machine fit running per app (FxEditor shows it busy): its promise. */
export const machineFits = new WeakMap();
/** A Tie's push timed so the Machine panel's simulated knot goes in at the pop (one undo step). alive(): the caller still
 *  wants it (the fit runs in slices between frames; an edit to this effect meanwhile wins, the fit is dropped). */
export async function fitMachineFx(app, id, alive = () => true) {
  const e = byId(app, id);
  if (!e || !machineKnots) return null;
  const p = fxParams(e), doc = docOf(app), env = app.finishEnv?.() ?? {}, scriptFor = (q) => finalScript({ ...doc, fx: setFxParams(doc.fx, id, q) }, 'stroke', env);
  const job = machineKnots.fit(app, scriptFor, e.t0, e.t1, p, alive);
  if (!job) return app.toast('Open the Machine panel first, the fit uses its toy', 'quiet');
  const r = await job;
  if (!r) return null;
  if (byId(app, id) !== e) return app.toast('This modifier changed during the fit, so the fit was not applied', 'quiet');
  if (r.fail) return app.toast(`The Machine's knot would not go in even with the longest push: ${machineKnots.text({ ok: false, need: r.need }) || 'not with this toy'}`, 'quiet');
  commitFx(app, 'Knotting: fit the timing to the Machine', setFxParams(fxOf(app), id, r.params));
  const off = Math.round(r.off), when = Math.abs(off) <= 60 ? 'at the pop' : `${Math.abs(off)} ms ${off > 0 ? 'after' : 'before'} the pop (as close as this toy gets)`;
  app.toast(`Fitted to the Machine: the knot goes in ${when}, push ${Math.round(r.params.push * 100)} % of the span, press ${Math.round(r.params.pressTakes * 100)} %, knot depth ${r.params.press}, tie at ${r.params.knotOut}`, 'quiet');
  return r;
}
/** Its curve, in the Inspector, with its mark (a hand edit: itself) selected. */
function openCurve(app, { id } = {}) {
  const e = byId(app, id);
  if (!e) return false;
  selectFx(e);
  app.showPanel?.('timeline.inspector');
  return true;
}
/** Select effect e: its mark, or (a hand edit) itself. */
export function selectFx(e) { if (e.on) tl.mark = e.on; else { tl.fx = e.id; tl.fxSel = []; } }
const putParams = (app, id, label, p) => { const e = byId(app, id); if (!e) return false; commitFx(app, `${labelOf(e)}: ${label}`, setFxParams(fxOf(app), id, p)); return true; };

const G = { menu: 'Edit', group: 'Effects' };
const fxAll = { id: 'timeline.fx.selectAll', title: 'Select all hand edits', keys: ['Ctrl+A'], ...G, hidden: true, when: (app) => fxFocused() && rowOf(app).length > 0, run: (app) => pickFx(rowOf(app).map((e) => e.id)) };
const fxNone = { id: 'timeline.fx.selectNone', title: 'Select no hand edit', keys: ['Alt+A'], ...G, hidden: true, when: fxFocused, run: () => pickFx([]) };
export default [
  // Blender keys while the Hand edits row has the keyboard (the axis editor's own A / Alt+A / Ctrl+I / G / S yield then);
  // paw-qbvj: A toggles all / none, Ctrl+A all, Alt+A none
  fxAll, fxNone,
  toggleCmd({ id: 'timeline.fx.selectToggle', title: 'Select all / no hand edits (toggle)', ...G, hidden: true, when: fxFocused,
    any: (app) => selIds(app).length > 0, all: fxAll, none: fxNone, empty: (app) => (rowOf(app).length ? '' : 'No hand edits to select') }),
  { id: 'timeline.fx.invertSelection', title: 'Invert the hand edit selection', keys: ['Ctrl+I'], ...G, hidden: true, when: fxFocused,
    run: (app) => { const s = selIds(app); pickFx(rowOf(app).map((e) => e.id).filter((id) => !s.includes(id))); } },
  { id: 'timeline.fx.grab', title: 'Grab the selected hand edits (mouse, or type ms)', keys: ['G'], ...G, when: guard((app) => fxFocused() && selIds(app).length > 0, selWhy), run: (app) => grabSel(app) },
  // paw-r9nh: Ctrl+arrows nudge the selection a frame (as points do), rapid presses one undo step; through the key map, so
  // the focus guard's arrows reach it. paw-5z78: the selected modifiers are an editor selection too (below): plain arrows nudge
  // them as well while setting keys.arrowsNudgeSelection is on
  ...[['Left', -1], ['Right', 1]].map(([d, s]) => ({ id: `timeline.fx.nudge${d}`, title: `Nudge the selected hand edits 1 frame ${s < 0 ? 'earlier' : 'later'}`, keys: [`Ctrl+Arrow${d}`], ...G,
    when: guard((app) => fxFocused() && selIds(app).length > 0, selWhy), run: (app) => nudgeFxSel(app, s) })),
  { id: 'timeline.fx.scale', title: 'Scale the selected hand edits about their centers', keys: ['S'], ...G, when: guard((app) => fxFocused() && selIds(app).length > 0, selWhy), run: (app) => scaleSel(app) },
  { id: 'timeline.fx.duplicateGrab', title: 'Duplicate the selected hand edits and move the copies', keys: ['Shift+D'], ...G, when: guard((app) => fxFocused() && selIds(app).length > 0, selWhy), run: (app) => grabSel(app, true) },
  // context-menu twins (a menu click takes lane focus away, so these act on args.id or the selection)
  { id: 'timeline.fx.remove', title: 'Delete the hand edit', ...G, hidden: true, when: (app) => !!selected(app),
    run: (app, args) => { const e = selected(app, args); deleteFx(app, [e.id]); } },
  { id: 'timeline.fx.mute', title: 'Mute / unmute the selected modifier', ...G, when: guard((app) => !!selected(app), 'Select a modifier first'),
    run: (app, args) => muteFx(app, selected(app, args).id) },
  { id: 'timeline.fx.unbake', title: 'Unbake the selected modifier: it plays live again', ...G, when: guard((app) => !!selected(app)?.baked && !inPoints(app, selected(app)),
    (app) => (selected(app)?.baked ? 'Its motion is in the points. Unbake the shot first (Track › Unbake), so its run plays there again.' : 'Select a baked modifier first')),
    run: (app, args) => { const e = selected(app, args); commitFx(app, `Unbake ${labelOf(e)}`, fxOf(app).map((x) => (x.id === e.id ? (({ baked: _, ...r }) => r)(x) : x))); } },
  { id: 'timeline.fx.link', title: 'Link the selected modifiers (one set of values)', ...G, when: guard((app) => canLink(app), 'Select two modifiers of the same kind first'),
    run: (app) => commitFx(app, 'Link modifiers', linkFx(fxOf(app), effectIds(app), { primary: selected(app)?.id, newLink: () => newId('link') })) },
  { id: 'timeline.fx.unlink', title: 'Unlink modifiers (each keeps its values)', ...G, when: guard((app) => fxOf(app).some((e) => e.link), 'Link two modifiers first'),
    run: (app, args) => { const ids = linkedSel(app, args); if (ids.length) commitFx(app, 'Unlink modifiers', unlinkFx(fxOf(app), ids)); } },
  // UI audit 2: the modifier menus' and FxEditor's rows (mod-menu.js); hidden, so the rows show keys and get logged
  { id: 'timeline.fx.source', title: 'Modifier: what times it, a run or its own curve', ...G, hidden: true, run: (app, a) => setSource(app, a) },
  { id: 'timeline.fx.timing', title: 'Push in or Pull out: own timing or follow the motion', ...G, hidden: true, run: (app, a) => setTiming(app, a) },
  { id: 'timeline.fx.fit', title: 'Fit the modifier to the tracked motion', ...G, hidden: true, run: (app, a) => fitFx(app, a) },
  { id: 'timeline.fx.fitMachine', title: 'Fit the Tie so the Machine\'s knot goes in at the pop', ...G, hidden: true,
    run: (app, a) => { const job = fitMachineFx(app, a?.id); machineFits.set(app, job); return job; } },
  { id: 'timeline.fx.curve', title: 'Edit the modifier\'s curve', ...G, hidden: true, run: (app, a) => openCurve(app, a) },
  { id: 'timeline.fx.envPreset', title: 'Modifier: strength over the span', ...G, hidden: true,
    run: (app, a) => { const e = byId(app, a?.id); if (!e || !ENV_PRESETS[a.preset]) return false; commitFx(app, `${labelOf(e)}: strength ${a.preset}`, editFx(fxOf(app), e.id, ({ env: _, ...x }) => ({ ...x, params: { ...x.params, ...ENV_PRESETS[a.preset] } }))); return true; } },   // eslint-disable-line no-unused-vars -- his drawn curve gives way
  { id: 'timeline.fx.shudderAt', title: 'Shudder: at which end', ...G, hidden: true, run: (app, a) => !!a?.at && putParams(app, a.id, a.at, { at: a.at }) },
  { id: 'timeline.fx.dir', title: 'Modifier: its direction', ...G, hidden: true, run: (app, a) => !!a?.dir && putParams(app, a.id, a.dir, { dir: a.dir }) },
  { id: 'timeline.fx.orgasmMode', title: 'Orgasm: band or deep hold', ...G, hidden: true,
    run: (app, a) => { const e = byId(app, a?.id), lo = e && fxParams(e).lo; return e?.kind === 'orgasm' && putParams(app, e.id, a.mode === 'hold' ? 'deep hold' : 'band', { hi: a.mode === 'hold' ? lo : bandHi(lo) }); } },
];
