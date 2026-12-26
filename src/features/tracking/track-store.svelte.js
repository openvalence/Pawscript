// track-store.svelte.js -- the tracking store's part that tracks: Track, Track part, the Flow pass, one tracker run from its request
// to the run in the store (runTrack), what it arrives with, the camera check.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { trackRequest, trackCuts, defaultParams, roiOk, trackerFor, pickTracker, CAMERA_FREE } from '../../lib/protocol.js';
import { cutsIn } from '../../lib/rescene.js';
import { newFrames, appendFrames, makeRun, sceneAt, spansForRequest, linkFor, runSummary, replacedBy, sameKind } from '../../lib/runs.js';
import { channelPatch, decisionsOf, defaultSignal } from '../../lib/runs-channel.js';
import { trueLevels } from '../../lib/flow-timing.js';
import { shotSkip, heldSpansIn } from '../timeline/read.js';
import { leftOutGroups, leftOutAdvice } from '../../lib/track-plan.js';
import { deriveClean, deriveOf, withDerive, arrivalShots } from '../../lib/rederive.js';
import { keySource } from '../../lib/shaft.js';
import { canFuse } from '../../lib/fusion.js';
import { canSource } from '../../lib/signal-source.js';
import { partLabel, trackGroups, ignoreRegions, TAXONOMY } from './groups.js';
import { SAM, paintedParts, partBox, partRange, rivalsOf } from './roi-part.js';
import { clipEmpty } from '../../lib/script-of.js';
import { rangesIn, heldAll, retake, SLIVER_MS } from '../../lib/run-ranges.js';
import { axisParams } from './axis.js';
import { cameraMotion, lowMotion } from './motion.js';
import { splitSeeds, seedsOf, seedFixes, paintedChannels, runSeedList } from '../../lib/runs-add.js';
import { deriveAxes } from './axes-derive.js';
import { FLOW_ID, flowTakes } from './flow-pass.js';
import { spanText } from '../timeline/shots.js';
import { liveOf, flowStrokesFor } from './live-action.js';
import { keepFields, seedsNear, pinNames } from './activity.js';
import { firstLine, TITLES, fellBack } from './jobs-store.js';
import { trackAdded, runPlan, runAt, addable, noteSeeds, addGroups } from './track-adds.svelte.js';
import { emptyOn, rangesToEdit, axesOf } from './plays-store.js';
import { takenColors } from './runs-store.js';
import { playedOver, splitAgain, keepDirection, repeatDirection } from './direction-store.js';
import { ctx, putLink, recompose } from './signal-store.js';
import { playheadFrameStart } from '../../lib/lane.js';

/** A run of the whole frame (the camera reference itself): no camera check for it. */
export const wholeFrame = (r) => r.tag === 'camera' || (!r.roi && r.tracker !== 'reference') || (r.roi?.kind === 'box' && r.roi.x <= 0.01 && r.roi.y <= 0.01 && r.roi.w >= 0.98 && r.roi.h >= 0.98);
/** The playhead follows a running track at most this often (ms). */
export const FOLLOW_MS = 250;
/** The <video> itself lands only once nothing more was followed for this long: each landing decodes from the keyframe before it, and
 *  one per followed frame took 45 % of the GPU's video decoder and 4 - 9 % of the tracker's time (measured 2026-12-22). */
const FOLLOW_REST = { rest: 4 * FOLLOW_MS };
/** paw-rxr3: a track's passes shown on the video while they work (the shaft pass, and a pass whose rows go out at its end: the
 *  points trackers' scene, a backward half). event(e) for every sidecar event: a progress event with t_ms shows that frame
 *  through the player's scrub path (decoded frames over the <video>, at most `every` ms apart; `slow` when the scrubber is
 *  unavailable and each call would seek), the job's first one remembering the playhead; another stage, or end(), puts the
 *  playhead back there. Nothing while the video plays. */
// owner 2026-12-19: following the pass at 15 a second kept the GPU's video decoder at ~90% (each frame decoded from its keyframe);
// 4 a second still shows the pass moving, the activity layer shows the rest
export function stageFollow(player, { now = () => performance.now(), every = FOLLOW_MS, slow = 2 * FOLLOW_MS } = {}) {
  let home = null, stage = null, last = -Infinity;   // home stays the first pass's: a scrub back may still be on its way when the next begins
  const end = () => { if (stage == null) return; stage = null; player.scrub(home); };
  return {
    event(e) {
      if (e?.type !== 'progress') return;
      if (!Number.isFinite(e.t_ms)) { if (e.stage && e.stage !== stage) end(); return; }
      if (player.playing) return;
      home ??= playheadFrameStart(player);
      stage = e.stage;
      const n = now();
      if (n - last < (player.scrubStats?.error ? slow : every)) return;
      last = n;
      player.scrub(e.t_ms, FOLLOW_REST);
    },
    end,
  };
}

/** The job a Track follows ends first (one stopped with Esc, a score, a camera check, the seeder). -> true, or false: a Track
 *  already waits for it, so this press is that Track's second one (it would run the whole thing twice). */
async function jobOver(tr) {
  if (waits(tr)) return false;
  if (tr.busy === 'camera' && !tr.owner) tr.cancelOwner('');
  if (tr._seederBusy) tr.cancelOwner('seeder');   // its features so far are cached: the next save resumes
  if (tr.stopping || tr.busy === 'score' || tr.busy === 'camera' || tr.busy === 'seed') { tr._waits = true; try { await tr.chain; } finally { tr._waits = false; } }
  return true;
}
const waits = (tr) => { if (tr._waits) tr.app.toast('Busy: wait for the current tracker job', 'quiet'); return tr._waits; };
/** over: params that win over the panel's for this run only (gridFrame). */
/** span: what to track
 *  (paw-168y.6: Track's commands pass the selection / range / scene they name; doc.range is not written), else this.span.
 *  Picked shots that are not one unbroken run (selection.js trackSpan: shots, spans): those only, one run each stretch (paw-69n87). */
export async function track(tr, over = {}, { as = null, span = null } = {}) {
  const pick = as || tr.tracker, parOf = () => (as ? tr.paramsBy[as.id] || {} : tr.params);   // `as`: a fixed role's tracker (Track: TAPNext++); the panel's pick stays as it is
  // Esc then T (or T while a background score runs): wait for that job to end instead of dropping the new run
  // (or T during a camera check: drop the check, the new run gets its own)
  if (!await jobOver(tr)) return;
  // paw-j9b8: never refuse silently: Track ROI's every-part row calls this without checking canTrack
  if (!(as ? tr._canTrackWith(as) : tr.canTrack)) { const w = tr._blockOf(pick); if (w) tr.app.toast(w.replace(/\.$/, ''), 'quiet'); return; }
  const sp = span || tr.span, plan0 = tr.internalPlan?.tracker === pick.id ? tr.internalPlan : null;
  const sent = tr.withAxis(pick, { ...$state.snapshot(parOf()), ...plan0?.params, ...over });   // what a Track sends (the run keeps it as run.params)
  // paw-oqwb3: T (and the panel's Track) adds what is new or changed to the run already playing there; nothing is replaced on its own
  const add = !Object.keys(over).length || over.box_seed === 'grid' ? tr.addPlan(sp, pick, sent) : null;
  if (add && !add.n) { tr.error = ''; tr.notice = 'Nothing new to track: every painted part is in the run. To track one again, change its outline, or delete the run and press Fusion track.'; tr.app.toast(tr.notice, 'quiet'); return; }
  if (add) return trackAdded(tr, add, pick);
  tr.app.usage?.note('tracking:track', pick.id);
  const t = pick, s = sp, range = { start: s.t0, end: s.t1 }, roi = t.roi === 'none' ? null : tr.trackRoi, plan = tr.internalPlan?.tracker === t.id ? tr.internalPlan : null;
  tr.error = ''; tr.notice = ''; tr.leftOut = null;
  tr.roi = null;   // the box belongs to this run now (run.roi)
  // a range over an off-screen scene: that scene is left out (no run spans it, the bridge fills it); the action pieces
  // around it run one by one with the panel's tracker (lib/track-plan.js, panelOnly). Scenes mode 'one': as drawn.
  if (tr.scenesMode !== 'one' || s.shots) {
    const items = tr.plan({ range: { t0: s.t0, t1: s.t1 }, only: s.shots, force: true, panelOnly: true, trackerId: as?.id });
    const skipped = items.filter((x) => x.action === 'skip');
    if (skipped.length || s.shots) {
      const work = items.filter((x) => x.action === 'track').map((x) => ({ ...x, tracker: t.id, roi, params: { ...plan?.params, ...over } }));
      const groups = leftOutGroups(skipped), n = groups.reduce((k, g) => k + g.shots.length, 0), nw = `${n} shot${n === 1 ? '' : 's'} not tracked`;
      const what = groups.map((g) => `${g.kind} ${g.shots.map((q) => q.n).join(', ')}`).join(' · ');
      if (n) tr.leftOut = groups;
      if (!work.length) { tr.notice = [`Nothing to track: ${nw}.`, leftOutAdvice(groups)].filter(Boolean).join(' '); tr.app.toast(`Nothing to track: ${what}`, 'quiet'); return; }
      if (n) tr.app.toast(`Not tracked: ${what}`, 'quiet');
      const res = await runPlan(tr, work, { title: TITLES.track, pick: !!s.shots, replace: true });
      if (!res) return;
      if (res.made.length) tr.selectedId = res.made[res.made.length - 1].id;
      tr.notice = `Tracked ${res.made.length} of ${res.total}${n ? ` · ${nw}` : ''}${res.stopped ? ' · stopped' : ''}`;
      return;
    }
  }
  const r = await tr.runTrack(t, range, sent, roi, tr.spansFor(range.start, range.end), { scenes: tr.scenesMode, name: plan?.label, replace: true });
  if (r.moved) return;
  if (r.canceled) { tr.notice = 'Track canceled.'; return; }
  if (r.error) { tr.error = 'Tracking failed: ' + r.error; return; }
  tr.selectedId = r.run.id;
  tr.notice = `Run ${r.run.n}: ${runSummary(tr.run(r.run.id) || r.run)} (${r.run.samples.t.length} samples).`;   // paw-kv4y: as composed, not as it arrived
}
/** Is run / ghost id a Flow field run? */
export function isFlowRun(tr, id) { return (tr.run(id)?.tracker ?? tr.ghost(id)?.source?.tracker) === FLOW_ID; }
/** Flow field over the whole video, once: the tracker picked in the panel stays as it is. The run takes only the stretches no
 *  other run plays and no baked point holds (flowTakes); an earlier flow pass it covers is replaced. -> the run | undefined. */
export async function flowPass(tr) {
  const t = tr.flowTracker, d = Math.round(tr.app.durationMs || 0);
  if (!t || !tr.videoPath || tr.locked || !(d > 0)) return;
  if (tr._seederBusy) tr.cancelOwner('seeder');
  tr.error = ''; tr.notice = '';
  tr.app.usage?.note('tracking:flowPass');
  const takes = () => flowTakes(d, { ranges: tr.runRanges, isFlow: (id) => isFlowRun(tr, id), shots: tr.scenes, base: tr.app.doc.axes.stroke || [], empty: emptyOn(tr, 'stroke') });
  const r = await tr.runTrack(t, { start: 0, end: d }, tr.withAxis(t, { ...$state.snapshot(tr.paramsBy[t.id] || {}) }), null, tr.spansFor(0, d), { scenes: tr.scenesMode, name: 'Flow track', replace: true, take: takes });
  if (r.moved) return;
  if (r.canceled) { tr.notice = 'Flow track canceled.'; return; }
  if (r.error) { tr.error = 'Flow track failed: ' + r.error; return; }
  tr.selectedId = r.run.id;
  return r.run;
}
/** The point tracker a grid run uses: always TAPNext++ (paw-bunr: Track has one fixed tracker; the panel's pick is for the
 *  custom tracks). paw-l64q: none the GPU state turns off (it would run on the CPU at under a frame a second): then null, and T says why
 *  and names the CPU route (commands.js gridBlock). */
export function gridTracker(tr) {
  const ok = (t) => (t && !tr.gpuOff(t) ? t : null);
  return ok(tr.trackers.find((x) => x.id === 'tapnext_points'));
}
/** `tracker`: a custom point track runs the panel's pick (any grid tracker) instead of TAPNext++. */
export async function gridFrame(tr, { tracker = null, span = null } = {}) {
  if (waits(tr) || (!tracker && !tr.canGrid)) return;
  tr.app.usage?.note('tracking:gridFrame');
  const t = tracker || tr.gridTracker;
  const box = tr.roi = { kind: 'box', x: 0, y: 0, w: 1, h: 1 };
  const n = Math.round(+tr.app.settings.get('tracking.gridPoints', 512)) || 512;
  try { return await tr.track({ box_seed: 'grid', box_points: Math.min(4096, Math.max(4, n)), ...(t.id === 'cotracker_points' ? { mode: 'offline' } : {}) }, { as: t, span }); } finally { if (tr.roi === box) tr.roi = null; }   // nothing new, or parts added to a run: no whole-frame box left for the next Track part or plan
}
/** paw-x8we Track ROI: one painted part (name) in the range: the selected range, else the take its seed is on. The tracker: roi-part.js roiTracker
 *  (SAM by default: its painted mask seeds it, the run's signal is the part's size against the seed frame); the box any tracker
 *  needs is the painting's bounds. Lands as the grid's run does: takes the range it covers, replaces a run of the same family
 *  left with none, selected. -> the run | undefined. */
export async function trackPart(tr, name, span = null, step = '') {
  if (span?.spans) {   // paw-69n87: picked shots: the part in each stretch it is painted in, never over the shots between
    const one = `retrack from ${tr.nextRunNumber()}`;
    let run;
    for (const x of span.spans.filter((x) => tr.paintedParts(x).some((p) => p.name === name))) {
      run = await trackPart(tr, name, { ...x, kind: span.kind }, one);
      if (!run || run.partial) return run;
    }
    return run;
  }
  if (!await jobOver(tr)) return;
  if (!tr.canPart) return;
  const s = span || tr.span, p = paintedParts(tr._committed(), s.t0, s.t1).find((x) => x.name === name), picked = span ? span.kind !== 'playhead' && span.kind !== 'video' : !!tr.app.doc.range;   // paw-168y.6: a span passed = picked (not the playhead's run / the whole video: trackSpan's kind)
  if (!p) { tr.app.toast(`${partLabel(name)} is not painted in the range`, 'quiet'); return; }
  const t = tr.partTracker;
  if (!t) { tr.app.toast(`No tracker installed takes a part${tr.gpuNote ? ` (${tr.gpuNote})` : ''}`, 'warn'); return; }
  const range = partRange(tr.scenes, p.group.t_ms, s, picked), roi = { ...partBox(p.group.poly), t_ms: p.group.t_ms };
  if (!(range.end > range.start)) return;
  const sc = tr.scenes.find((x) => p.group.t_ms >= x.start_ms && p.group.t_ms < x.end_ms);
  if (sc) tr.lastPart.set(sc.start_ms, name);
  const plan = tr.internalPlan?.tracker === t.id ? tr.internalPlan : null, seeds = t.id === 'sam2_mask' || t.params?.some((x) => x.key === 'sem_groups');
  tr.error = ''; tr.notice = ''; tr.roi = null;
  tr.app.usage?.note('tracking:trackPart', { tracker: t.id, part: name });
  // paw-oqwb3: a run of his plays at the part's frame: the part is tracked alone and added to it (one it has: tracked again),
  // every other part of that run left as it is
  // his picked range reaching past that run scene (an add's call stays in one): a run of its own, as before
  const host0 = seeds ? runAt(tr, p.group.t_ms, addable(tr)) : null, hk = host0 ? sceneAt(host0.scenes, p.group.t_ms) : -1, fm = tr.app.player.frameMs || 1000 / 30;
  const hs = host0 && [Math.max(host0.range.start, host0.scenes[hk]?.start_ms ?? -Infinity), Math.min(host0.range.end, host0.scenes[hk + 1]?.start_ms ?? Infinity)];
  // (paw-0z9: a run of this tracker he stopped early, short of the part's range: tracked again whole, never only its kept stretch)
  const host = host0 && ((!picked && !(host0.partial && host0.tracker === t.id)) || (range.start >= hs[0] - fm && range.end <= hs[1] + fm)) ? host0 : null;
  if (host) {
    // a part it has: tracked again from each of its paintings in that run scene (in his picked range: only there), as T re-tracks a repaint
    const k = hk, redo = runSeedList(host).some((x) => x.name === name) ? [`${name}@${k}`] : [];
    const all = redo.length ? trackGroups(tr._committed(), range.start, range.end).filter((g) => g.name === name && sceneAt(host.scenes, g.t_ms) === k) : [];
    const groups = all.length ? all : [p.group];
    const done = await trackAdded(tr, { items: [{ run: host, groups, redo }], n: groups.length }, t, { roi, params: tr.withAxis(t, { ...$state.snapshot(tr.paramsBy[t.id] || {}), ...plan?.params }), span: picked ? range : null });
    return (done && tr.run(host.id)) || undefined;
  }
  const r = await tr.runTrack(t, range, tr.withAxis(t, { ...$state.snapshot(tr.paramsBy[t.id] || {}), ...plan?.params }), roi, tr.spansFor(range.start, range.end),
    { scenes: picked ? 'one' : tr.scenesMode, name: `${partLabel(name)} · ${t.id === 'sam2_mask' ? 'SAM' : t.name.split(/\s*[(:]/)[0]}`, groups: seeds ? [p.group] : [], replace: true, take: true, step });
  if (r.moved) return;
  if (r.canceled) { tr.notice = 'Track canceled.'; return; }
  if (r.error) { tr.error = 'Tracking failed: ' + r.error; return; }
  if (seeds) { tr.patchRun(r.run.id, { groupSeeds: seedsOf([p.group]) }); noteSeeds(tr); }   // paw-oqwb3: what it seeded (a later add knows the part)
  tr.selectedId = r.run.id;
  tr.notice = `Run ${r.run.n}: ${partLabel(name)}, ${runSummary(tr.run(r.run.id) || r.run)}.`;
  return tr.run(r.run.id) || r.run;
}
/**
 * Programmatic track (api.js trackRange): tracker id, range {t0,t1}, roi, params (sparse: the sidecar fills the
 * defaults), spans [{start_ms,end_ms,state}]. Leaves the panel's tracker / range / ROI / params / span labels and
 * selection alone; the run is kept and shown as a ghost like any other. -> {run} | {error} | {canceled}.
 * Cancel: the job's status-bar task, or cancel(). tag (a string) goes into the ghost's source, so the caller can
 * tell its own runs from the user's later. owner: see job(). scenes: document | detect | one (default: the panel's setting).
 */
export async function trackRange(tr, { tracker, range, roi = null, params = {}, spans = [], tag = '', owner = '', scenes = tr.scenesMode }) {
  let t = tr.trackers.find((x) => x.id === tracker);
  if (!t && tracker === 'cotracker_points' && tr.listed) {   // paw-vdr4: CoTracker3 not installed: TAPNext++ (its own params only)
    const f = trackerFor(tr.trackers.filter((x) => !tr.gpuOff(x)), tracker);
    t = tr.trackers.find((x) => x.id === f.id);
    if (t) { fellBack(tr, f.note); params = Object.fromEntries(Object.entries(params).filter(([k]) => t.params?.some((p) => p.key === k))); }
  }
  if (!tr.videoPath) return { error: 'Open a video first.' };
  if (!t) return { error: 'Unknown tracker ' + tracker + '.' };
  if (!(range?.t1 > range?.t0)) return { error: 'Empty range.' };
  if (!roiOk(t.roi, roi)) return { error: `Tracker ${t.id} needs a ${t.roi} ROI.` };
  const a = Math.round(range.t0), b = Math.round(range.t1);
  const p = { ...axisParams(t.params, tr.axisMode, tr.axis, params, tr.aspect), ...params };   // the caller's params win
  const r = await tr.runTrack(t, { start: a, end: b }, p, t.roi === 'none' ? null : roi, spansForRequest(spans, a, b), { tag, owner, scenes });
  return r.moved ? { error: 'The video changed.' } : r;
}
/** describe tags (strong ones, from the scenes' describe results) of the scenes the range touches: enables sidecar knot events. */
export function rangeTags(tr, range) {
  return [...new Set(tr.scenes.filter((s) => s.start_ms < range.end && s.end_ms > range.start).flatMap((s) => (s.describe?.tags || []).map((x) => x.tag)))];
}
/** A running Track on the video, paused: the picture waits on the seed frame, then follows the frame the tracker works on
 *  (FOLLOW_MS apart, decoded frames over the <video>), so what is drawn of it is drawn over its own frame. -> {live (tr.live), event(e),
 *  frames(batch) (the job's callbacks), end(), at: where it last put the playhead, null = nowhere}. visible false: it only
 *  collects. */
export function watchTrack(tr, { roi = null, groups = [] }, visible = true) {
  const player = tr.app.player, live = { frames: newFrames(), seen: newFrames(), roi, groups }, follow = stageFollow(player);
  const seed = roi?.t_ms ?? seedsNear(live, playheadFrameStart(player))?.at ?? null, w = { live, at: null };
  live.frames.names = live.seen.names = pinNames(groups);   // the parts' names while it works (blobs.js semNames)
  let seekAt = -Infinity;
  const go = (ms, show) => { if (visible && !player.playing) show((w.at = ms)); };
  if (seed != null && Math.abs(seed - playheadFrameStart(player)) > (player.frameMs || 1000 / 30) / 2) go(seed, (ms) => player.seek(ms));
  tr.live = live;
  w.event = (e) => {
    if (visible) follow.event(e);
    if (e.type !== 'progress' || !Number.isFinite(e.t_ms) || !(e.overlay || e.outline)) return;
    appendFrames(live.seen, [{ t_ms: e.t_ms, overlay: e.overlay || { outline: e.outline } }]);
    tr.tick++;
  };
  w.frames = (batch) => {
    appendFrames(live.frames, batch);
    tr.tick++;
    if (!player.el?.seeking && performance.now() - seekAt >= FOLLOW_MS) { seekAt = performance.now(); go(batch[batch.length - 1].t_ms, (ms) => player.scrub(ms, FOLLOW_REST)); }
  };
  w.end = () => follow.end();
  return w;
}
export async function runTrack(tr, t, range, params, roi, spans, { tag = '', owner = '', label = 'track', visible = true, check = true, scenes = 'detect', name = '', task = true, onEvent = null, quiet = false, groups: own = null, mod = null, replace = false, take = true, pick = true, step = '' } = {}) {
  const app = tr.app, path = tr.videoPath, began = Date.now();
  const defs = { ...defaultParams(tr.sceneParams || []), ...defaultParams(t.params || []) }, diff = Object.fromEntries(Object.entries(params || {}).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(defs[k])));
  app.usage?.note('tracking:runStart', { tracker: t.id, label, t0: Math.round(range.start), t1: Math.round(range.end), scenes, roi: roi?.kind || null, tag: tag || undefined, owner: owner || undefined, name: name || undefined, params: JSON.stringify(diff).slice(0, 400) });
  // the owner's groups (Groups tool, groups.js) of the scenes in range: the points trackers pin them instead of the tagger's;
  // a take after a hard cut inside a scene with groups drawn elsewhere first gets them re-found (v4.13, unconfirmed)
  const pins = t.params?.some((x) => x.key === 'sem_groups');
  const painted = () => own ?? (pins || t.id === 'sam2_mask' ? trackGroups(tr._committed(), range.start, range.end) : []);   // own: a modifier's painted seed (paw-ef73.26)
  tr.live = { frames: newFrames(), roi, groups: painted() };   // paw-fhxci: groups = what the job is sent (the activity layer shows them, and names its points / masks)
  if (visible) app.player.pause();   // a hidden run (the camera check) never takes the playhead
  const refound = pins && !tag ? await tr.refindGroups(range.start, range.end, { owner }) : 0;
  if (tr.videoPath !== path) return { moved: true };
  if (refound === null) { tr.live = null; return { canceled: true }; }   // Esc during the re-find: no Track
  const all = painted();
  const cuts0 = cutsIn(tr.scenes, range.start, range.end);   // what the run's scenes follow from here on (follow-cuts.js)
  const cuts = trackCuts(liveOf(app) && scenes !== 'one' ? 'hand' : scenes, tr.scenes, range.start, range.end);   // live action: the document's cuts only
  // paw-o74b: groups painted on several frames of one take: the run seeds on each take's earliest of them, the others are
  // tracked from their own frames afterwards (groups only, both ways) and merged into it (addGroups)
  const hard = (cuts ?? trackCuts('document', tr.scenes, range.start, range.end) ?? []).filter((c) => c.kind === 'hard').map((c) => c.t_ms);
  const { main: groups, later } = !own && pins ? splitSeeds(all, hard) : { main: all, later: [] };
  const sent = pins && !own ? seedFixes(groups, all, hard) : groups, fields = [];   // fields: the frames holding a flow field (activity.js keepFields)
  const parked = playheadFrameStart(app.player), watch = watchTrack(tr, { roi, groups: sent }, visible), { frames } = watch.live;   // the playhead comes back after
  const tags = rangeTags(tr, range), committed = tr._committed();
  const rivals = !all.length || (t.id !== SAM && !all.some((g) => g.shaft || g.depth)) ? [] : rivalsOf(t.id === SAM ? trackGroups(committed, range.start, range.end) : [], all, roi?.t_ms ?? all[0].t_ms, ignoreRegions(committed, range.start, range.end));   // paw-q8we2: a part's run and a modifier's own alike; T's shaft pass has the parts, the ignore regions go to it
  const r = await tr.job(label, trackRequest({ video: path, tracker: t.id, start_ms: range.start, end_ms: range.end, roi, params, spans, tags, xray: tr.xraySpans(range), cuts, groups: [...sent, ...rivals], live: t.id === FLOW_ID && !!liveOf(app), flowStrokes: params?.box_seed === 'grid' ? flowStrokesFor(tr, range, hard, all) : null }), {
    owner, range: { t0: range.start, t1: range.end }, task, keep: label === 'track' && !tag && !mod, title: label === 'track' && !tag && !mod ? `${TITLES.track} ${spanText(tr.scenes, range.start, range.end)}` : undefined, onEvent: (e) => { if (tr.path === path) watch.event(e); onEvent?.(e); },
    onFrames: (batch) => { if (tr.path === path) { watch.frames(batch); keepFields(fields, batch); } },
  });
  keepFields(fields, [], 0);   // the run keeps no flow field (the layer's only)
  if (tr.path !== path) return { moved: true };
  watch.end();   // a cancel / error / the result in the middle of the pass: back where the owner was
  // paw-d8eo: and the frame follow's walk undone (unless the video plays, or the owner took the playhead out of the span)
  const fmF = app.player.frameMs || 1000 / 30, atF = playheadFrameStart(app.player);
  if (watch.at != null && !app.player.playing && atF >= range.start - fmF && atF <= range.end + fmF) app.player.seek(parked);
  tr.live = null;
  if (r.canceled || r.error) app.usage?.note('tracking:runEnd', { tracker: t.id, ms: Date.now() - began, ...(r.canceled ? { canceled: true } : { error: String(r.error).slice(0, 200) }) });
  if (r.canceled) return { canceled: true };
  if (r.error) return { error: r.error };
  // paw-0z9: stopped by him: the run is the stretch that was tracked, and plays only where nothing else does (a stopped re-track never
  // takes the place of the run it was to replace)
  const partial = !!r.result.partial, got = r.result.scenes || [];
  if (partial && got.length) {
    range = { start: got[0].start_ms, end: got[got.length - 1].end_ms }; replace = false;
    if (take) take = (x) => flowTakes(x.range.end, { ranges: tr.runRanges, shots: tr.scenes, base: app.doc.axes.stroke || [], empty: emptyOn(tr, 'stroke') }).map(([a, b]) => [Math.max(a, x.range.start), b]).filter(([a, b]) => b > a);
  }
  let run = makeRun({ n: tr.nextRunNumber(), tracker: t, params, range, roi, result: r.result, frames, runs: takenColors(tr) });
  tr.runSeq = Math.max(tr.runSeq, run.n);   // paw-1fd3: its number is taken for good
  run.cuts0 = partial ? cuts0.filter((c) => c > range.start && c < range.end) : cuts0;
  if (partial) run.partial = true;
  if (tag) run.tag = tag;
  if (name) run.name = name;
  if (mod) Object.assign(run, mod);   // paw-ef73.26: a modifier's own run {mod, seeds, modGroups}
  if (groups.length) run.taxonomy = TAXONOMY;   // its groups' part names (fusion reads a v3 torso in the hips' place)
  if (groups.length) run.keyPart = 1;   // paw-xlse7: tracked with the act's key part (a toy act's toy is a Toy's shaft): act-chips.js reads an older run's giver penis as the toy
  if (pins || all.length) run.painted = paintedChannels(groups);   // paw-bi9gx: which of its channels are his groups (flow-timing.js healthyDrawn)
  if (pins && !own && groups.length) { run.groupSeeds = seedsOf(groups); noteSeeds(tr); }   // paw-o74b: what it seeded (name, frame, outline): Track later adds only what is new
  run.lowMotion = lowMotion(run, app.doc.media || {});
  run = tr.withSway(run);   // paw-wc45: its shafts' sway, saved with it
  tr.runs = [...tr.runs, run];
  tr.app.doc.ghosts = [...tr.ghosts.filter((g) => g.id !== run.id), tr.ghostOf(run, visible)];
  if (!tag && !mod) arrive(tr, run);   // paw-lji3 / paw-83sq: Smart stroke on, a re-track's shot settings carried over
  const was = !tag && !mod ? playedOver(tr, run) : [];   // paw-mwzp.3: what plays there now, before this run takes it: its direction is kept below
  // paw-l3ec: the panel's Track over the span of an earlier run of the same tracker family replaces it (its settings were
  // carried over just above), through the normal discard (the next write checkpoints before it)
  // paw-1ysd: a track takes the range it covered (trimming / splitting what played there). An
  // earlier run of the same tracker family over that span is discarded only when it has no range left (06d8bc1's replace);
  // any other run stays, playing wherever its range is left (none: listed as not in use)
  // (no undo step, as the run itself: a track is never one; a re-track over its own kind is one, below)
  // paw-s9kq: take = a function -> the [[a, b]] it takes instead of its whole range (the flow pass: only what nothing better plays)
  // paw-p07s: a re-track over older runs of its kind (sameKind; other kinds coexist): newest wins over the overlap and a sliver
  // left of them beside it goes (run-ranges.js retake), ONE undo step; an older run left playing nowhere is shelved (syncShelf:
  // an undo of that step brings it back). The flow pass too: its take is only what no other kind plays.
  // paw-m477k: a run with no script points takes no range (it would silence what played there) and replaces only runs with
  // none either (a re-track of one that played nothing). Its points as cameraDefaults will compose them below (default signal,
  // Smart stroke), not the sidecar's: those can be none where the compose makes a script. Its links there: the shots no living
  // run holds once it took its range (an older run of its kind this take leaves with none is shelved: its shots are free)
  const mine = !tag && !mod, group = step || `retrack ${run.id}`;   // step: one undo step for the runs of one Track (runPlan)
  // the runs it replaces: those playing over (or a sliver beside) its range, and those lying inside it (replacedBy: a Track as a
  // new run's); one that plays elsewhere only and reaches past it stays as it is
  const near = new Set(rangesIn(tr.runRanges, run.range.start - SLIVER_MS, run.range.end + SLIVER_MS).map((x) => x.run)), inside = new Set(replacedBy(run, tr.runs, app.player.frameMs || 1000 / 30));
  // on the integer ms the ranges are written with (a range's end can be a fraction: clipped raw, a sliver of the baked-empty
  // span was left inside the new range and kept the whole piece silent)
  const pieces = (!take ? [] : typeof take === 'function' ? take(run) : [[run.range.start, run.range.end]]).map(([a, b]) => [Math.round(a), Math.round(b)]);
  // its axes ghosts first: the baked-empty spans come out on every axis it now plays (axesOf), as Use run here does
  if (mine) deriveAxes(app, tr, [run.id]);   // paw-2pcf: its secondary axes, ghosts on their lanes
  // Dec 19 (shot 11, Spreading: #15 and #16 tracked it and played nothing): his Track of a held shot (Presenting, Spreading...: every
  // ms of the piece held) plays there ('held': over the hold only, never a gap between two actions as his Use here does; lib/plays.js
  // segmentsOf). A Track over more than the held shots, a flow pass, or a Track every action that comes by (pick false), still holds there
  const T0 = tr._committed(), pickOf = (a, b) => take === true && pick && heldAll(heldSpansIn(T0, a, b), a, b);
  const retaken = (ids) => pieces.reduce((l, [a, b]) => retake(l, { run: run.id, t0: a, t1: b, layer: 0, ...(pickOf(a, b) ? { pick: 'held' } : {}) }, ids, app.doc.shots || []), rangesToEdit(tr));
  const cands = mine && replace && take ? sameKind(run, tr.runs).filter((r) => near.has(r.id) || inside.has(r.id)) : [];
  let empty = false;
  if (mine && take && !run.points.at.length) {
    const all = cands.length ? retaken(new Set(cands.map((r) => r.id))) : [], d = defaults(tr, run, new Set(cands.filter((r) => !all.some((x) => x.run === r.id)).map((r) => r.id)));
    empty = !channelPatch(run, d.fused ? 'fused' : run.channel, tr.channelFit, d.links, ctx(tr, run)).points0?.at?.length;
  }
  // paw-7v13r: an older run beside it that keeps every piece as it was (a tracked neighbor shot) is not replaced: no undo step
  const all0 = rangesToEdit(tr), after = cands.length ? retaken(new Set(cands.map((r) => r.id))) : [], heldBy = (l, id) => l.filter((x) => x.run === id).map((x) => `${x.t0}-${x.t1}`).join();
  const over = cands.filter((r) => (!empty || !tr.ghost(r.id)?.script?.length) && (inside.has(r.id) || heldBy(all0, r.id) !== heldBy(after, r.id)));
  if (over.length) {
    const ids = new Set(over.map((r) => r.id)), next = retaken(ids);
    // an earlier run left playing outside the overlap is not replaced: the label says where (no run names: the
    // Undo tip stays short)
    const kept = over.some((r) => next.some((x) => x.run === r.id));
    const be = app.doc.bakedEmpty, em = clipEmpty(be, axesOf(tr, run.id), pieces.map(([a, b]) => ({ t0: a, t1: b })));   // paw-68kqx
    app.transact(kept ? 'Re-track replaces the earlier run where they overlap' : 'Re-track replaces the earlier run', () => { app.doc.runRanges = next; if (em !== be) app.doc.bakedEmpty = em; }, { apart: true, group });
    for (const id of ids) tr._replaced.set(id, run.id);
    tr.syncShelf();
  } else if (mine && !empty && take) for (const [a, b] of pieces) tr.takeRange(run.id, a, b, { unEmpty: true, pick: pickOf(a, b) && 'held' });
  const gone = over.filter((r) => tr._shelf.has(r.id));
  if (gone.length) tr.patchGhost(run.id, { name: tr.titleOf(run) });
  const decs = decisionsOf(run.notes);
  app.usage?.note('tracking:runEnd', { tracker: t.id, run: run.id, title: tr.titleOf(run), ms: Date.now() - began, points: run.points.at.length,
    picked: decs.map((d) => d?.chosen ?? null).join(','), candidates: decs.map((d) => Object.keys(d?.candidates || {}).length).join(','), lowMotion: !!run.lowMotion?.low });
  cameraDefaults(tr, run);
  // its direction last, on the points as they play: flow's timing and fusion can turn the tracker's own points over
  const dirNote = [run.id, ...(later.length ? [] : splitAgain(tr, run.id, was, group))].map((id) => { const kept = keepDirection(tr, id, was); return check && !tag && !run.levels ? repeatDirection(tr, tr.run(id), kept) : ''; })[0];   // (the repeats: the owner's own runs only)   ponytail: with groups still to add (later) a split is not made again, its directions come back as stretches
  run = tr.run(run.id);
  app.history?.markDirty?.();   // a new run is unsaved work: Save writes it to the .pawruns
  tr.runsDirty = true;
  if (later.length && !partial) {   // paw-o74b: the groups seeded on later frames of their take, each from its own frame
    const a = await addGroups(tr, run, later, { owner });
    if (a.moved) return { moved: true };
    run = tr.run(run.id) || run;
    if (a.failed || a.canceled) app.toast(`${tr.titleOf(run)}: ${a.canceled ? 'canceled' : 'failed'} adding the groups painted on later frames (${later.map((g) => partLabel(g.name)).join(', ')})${a.failed ? ': ' + a.failed : ''}; {track.gridFrame} adds them`, 'warn');
  }
  tr.scoreGhost(run.id);
  if (check) {
    run = tr.run(run.id) || run;   // paw-kv4y: its points as composed on arrival (Smart stroke's fused stroke), not the sidecar's primary
    const lm = run.lowMotion?.low ? ` · almost no motion (${run.lowMotion.px.toFixed(1)} px): do not trust it` : '';
    const swap = gone.length ? ` · replaces ${gone.map((r) => tr.titleOf(r)).join(', ')} ({edit.undo} brings it back)` : '';
    const none = !run.points.at.length && !tag && !mod ? ' · plays nowhere' : '';
    const aside = partial && !tag && !mod && !none && !tr.runRanges.some((x) => x.run === run.id) ? ' · the earlier run still plays, Use here in the Tracking panel plays this one' : '';
    const mine = run.paintKept?.some(Boolean) ? " · your painted parts keep Fusion's timing" : '';   // paw-bi9gx: where the compose put them on it (runs-channel.js paintKept)
    if (!quiet || lm || dirNote) app.toast(`${tr.titleOf(run)}: ${runSummary(run)}${none}${aside}${swap}${mine}${dirNote}${lm}`, lm ? 'warn' : 'ok');
    if (!wholeFrame(run)) tr.checkCamera(run.id, { owner });
  }
  return { run };
}
/** paw-lji3 / paw-83sq: the owner's new run on the shots it covers (rederive.js arrivalShots): Smart stroke on where it can
 *  fuse, and a re-track takes each shot's settings on the run it re-tracks (the one Adjust showed there: deriveRun, the
 *  selected run else the linked one; else the newest other run over it). Not an undo step, like the run and its links
 *  (tracking never was one), so not a fix either; a later Smart stroke off is both. paw-c61g: folded into every state the
 *  history holds (as takeRange does for ranges), so undo / redo of an earlier scene edit keeps them. */
function arrive(tr, run) {
  const T = tr._committed(), own = (r) => r && r.id !== run.id && !r.tag && !r.mod && !r.ref && !r.derived;
  const prev = (i) => {
    const s = tr.scenes[i], m = (s.start_ms + s.end_ms) / 2, d = tr.deriveRun(i);
    return (own(d) ? d : tr.runs.findLast((r) => own(r) && m >= r.range.start && m < r.range.end))?.id ?? null;
  };
  const smart = tr.app.settings.get('tracking.smartStroke') !== false;   // setting: a new run arrives with Smart stroke on where it can fuse
  const list = arrivalShots(tr.scenes, run, { prev, fuse: smart && canFuse(run), own: trueLevels(run), key: (ms) => (canFuse(run) ? null : keySource(run, ms)), source: (x) => canSource(run, x, canFuse), skip: (i) => !!shotSkip(T, i, run.range.start, run.range.end) });
  if (list === tr.scenes) return;
  const key = (s) => `${s.start_ms}|${s.end_ms}`, add = new Map();
  list.forEach((s, i) => { if (s !== tr.scenes[i] && s.derives?.[run.id]) add.set(key(s), deriveClean(deriveOf(s, run.id))); });   // the effective derive: withDerive writes it against each state's own shot
  tr.app.doc.shots = list;
  const put = (v) => (Array.isArray(v) && v.some((s) => add.has(key(s)) && !s.derives?.[run.id]) ? v.map((s) => (add.has(key(s)) && !s.derives?.[run.id] ? withDerive(s, run.id, add.get(key(s))) : s)) : v);
  tr.app.history?.rebase?.('shots', put);
}
/** The new run's signal per scene (runs-channel.js defaultSignal: fused where two painted parts or more have data, paw-iasp;
 *  else the shot's camera's (shotlist.js shotCamera): moving -> proj_cam, turntable -> pair or g1, rides the stroke
 *  -> proj), as a scene link, only where the scene has no link yet. */
function cameraDefaults(tr, run) {
  if (run.tag) return;   // a hidden camera reference never takes a scene
  const d = defaults(tr, run);
  for (const l of d.links) putLink(tr, l.i, run.id, l.channel);
  recompose(tr, run.id, d.fused ? 'fused' : undefined);
}
/** What cameraDefaults gives run: {links: one per scene it covers that is free, with defaultSignal's channel (none: no link),
 *  fused: composed fused}. A link to a run that is gone (no ghost, or in `freed`: shelved by the re-track) is free; an
 *  off-screen / blank / structure scene never takes a run: a link there would hide the bridge or hold over it. */
function defaults(tr, run, freed = new Set()) {
  const T = tr._committed(), links = [];
  let taken = false;
  tr.scenes.forEach((s, i) => {
    if (s.end_ms <= run.range.start || s.start_ms >= run.range.end || shotSkip(T, i, run.range.start, run.range.end)) return;
    const k = linkFor(tr.links, s), by = k >= 0 && tr.links[k].run;
    if (by && tr.ghost(by) && !freed.has(by)) { taken = true; return; }
    const ch = defaultSignal(s, run, s.start_ms, s.end_ms);
    if (ch) links.push({ i, t0: s.start_ms, t1: s.end_ms, run: run.id, channel: ch });
  });
  // paw-orm2: a run over shots another run already plays (a second run beside the first) takes no link, so it was never
  // composed: the sidecar's pick, no fusion panel, where the first run had been fused. It is composed now, by default
  // fused where its painted parts can be (defaultSignal); the shots keep playing the run they are linked to until a pick
  // on this one links them (setSource / setChannel), as before.
  return { links, fused: taken && run.channel === 'primary' && defaultSignal(null, run, run.range.start, run.range.end) === 'fused' };
}
// ---- camera motion: does a run follow the whole frame? (motion.js cameraMotion) ----
/** The reference is a whole-frame run covering the run's range, else a new
 *  whole-frame run (lib/protocol.js pickTracker: lk_box), kept as a hidden ghost tagged 'camera' and reused.
 *  -> run.cameraMotion = {flag, score, together, n, refId} | {skipped: reason} | {error}; {pending: true} meanwhile. */
export async function checkCamera(tr, id, { owner = '' } = {}) {
  const run = tr.run(id), put = (cameraMotion) => { tr.patchRun(id, { cameraMotion }); return cameraMotion; };
  if (!run) return null;
  if (!run.samples.v.some(Number.isFinite)) return put({ skipped: 'no primary signal' });
  if (wholeFrame(run)) return put({ skipped: 'whole-frame run' });
  const a = run.range.start, b = run.range.end;
  let ref = tr.runs.find((r) => r.id !== id && wholeFrame(r) && !CAMERA_FREE.includes(r.tracker) && r.range.start <= a && r.range.end >= b && r.samples.t.length);
  if (!ref) {
    const pick = pickTracker(tr.trackers), t = pick && tr.trackers.find((x) => x.id === pick.tracker);
    if (!t) return put({ skipped: 'no whole-frame tracker' });
    put({ pending: true });
    const auto = t.params?.find((p) => p.key === 'axis')?.choices?.includes('auto');   // a pan can go any way
    const r = await tr.runTrack(t, { start: a, end: b }, auto ? { axis: 'auto' } : {}, pick.roi, [], { tag: 'camera', owner, label: 'camera', visible: false, check: false });
    if (r.moved || !tr.run(id)) return null;
    if (r.canceled) return put(null);
    if (r.error) return put({ error: firstLine(r.error) });
    ref = r.run;
  }
  const cm = cameraMotion(tr.run(id), ref);
  if (cm?.flag) tr.app.toast(`${tr.titleOf(run)} tracks the camera (${cm.score.toFixed(2)}): it follows the whole picture, not the moving part`, 'warn');
  return put(cm ? { flag: cm.flag, score: cm.score, together: cm.together, n: cm.n, refId: ref.id } : { skipped: 'too few frames' });
}
/** Run numbers continue past runSeq, every 'runN' ghost and run here or in the runs file, and every run a history entry
 *  keeps (its record in the copy-on-write runs file: a restore brings it back under its id). */
export function nextRunNumber(tr) {
  let n = tr.runSeq;
  const see = (id) => { const m = /^run(\d+)$/.exec(id || ''); if (m) n = Math.max(n, +m[1]); };
  for (const g of tr.ghosts) see(g.id);
  for (const r of [...tr.runs, ...tr.fileRuns]) { see(r.id); if (Number.isFinite(r.n)) n = Math.max(n, r.n); }
  for (const id of Object.keys(tr.runRefs())) see(id);
  for (const c of tr.app.project?.checkpoints || []) for (const id of Object.keys(c.runRefs || {})) see(id);
  return n + 1;
}
