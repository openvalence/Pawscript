// signal-store.js -- the tracking store's part behind the signal row: which channel or fusion a shot plays, measured against what, its
// camera handling and axis after tracking (derives), the fusion weights, and the recompose of every run such a change reaches (rederive).
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { sceneAt, linkFor } from '../../lib/runs.js';
import { patchOnce, channelPatch, spansLess, decisionsOf, relParse, relSources, partsIn } from '../../lib/runs-channel.js';
import { shotSkip, repositionsIn, runOf } from '../timeline/read.js';
import { inheritTargets, shotLabel } from '../timeline/shots.js';
import { runDerives, deriveClean, deriveOf, ownKeys, withDerive, deriveBlock, deriveChannels, camTagDefault, effectiveCam } from '../../lib/rederive.js';
import { picturesOf } from '../timeline/repeats.svelte.js';
import { canFuse, fusionGroups } from '../../lib/fusion.js';
import { pairOf, resolveSource, canSource, AGAINST_KEY, onCuts } from '../../lib/signal-source.js';
import { FLOW, PINS, trackPin, flowPlays } from '../../lib/flow-timing.js';
import { partLabel } from './groups.js';
import { partOf, partWord, isShaftSource } from '../../lib/shaft.js';
import { measureSpans } from '../timeline/mod-runs.js';
import { secondarySpans } from './secondary-spans.js';
import { rangesIn } from '../../lib/run-ranges.js';
import { directionOf } from '../../lib/polarity.js';
import { loopStates } from '../../lib/loop-average.js';
import { runStep, syncEdits } from './runs-store.js';
import { fillCtx } from './fills-store.js';
import { followCuts } from './follow-cuts.js';
import { playheadFrameStart } from '../../lib/lane.js';

const REST_MS = 120;   // paw-o60v.2: a fusion drag resting this long composes everything (Detail, HOW, linked fills) as the release will
const AHEAD_MS = 2000;   // ... a change made ahead for longer than this is composed at once, whatever it waits for
const TURN_MS = 15;   // paw-0apju: ... its fusion this long at a time, a frame between

/**
 * The channel a run's points come from, per scene (runs-channel.js channelPatch composes them; sidecar's back on
 * 'primary'). scene i >= 0: only scene i changes -- its link (project block 'links') now says run `id`, `channel`
 * (a scene has one link: the run it pointed at before goes back to its default there). No scene (undefined / -1):
 * the run's default `channel`, used by every scene of it without a link.
 * The ghost keeps what rebuilding needs, so both survive a reload.
 */
export function setChannel(tr, id, channel, scene, { note = true } = {}) {
  const r = tr.run(id);
  if (!r) return;
  // a user override of the sidecar's primary pick: what it was, what it is now (not the link a source pick makes: linkRun)
  if (note) tr.app.usage?.note('tracking:setChannel', { run: id, tracker: r.tracker, scene: scene ?? -1, from: scene >= 0 ? tr.channelFor(r, scene) : r.channel, to: channel, sidecar: decisionsOf(r.notes)[scene >= 0 ? scene : 0]?.chosen ?? null });
  runStep(tr, 'Signal: channel', () => {   // one undo step (inside a source pick or a menu's own step: that one)
    if (!(scene >= 0 && tr.scenes[scene])) { recompose(tr, id, channel); return; }
    const prevs = new Set([putLink(tr, scene, id, channel)]);
    // scenes contain shots: the pick is the scene's, so its other shots on this run take it too (a camera-handling
    // channel stays per shot: proj / proj_cam / cam / primary follow each shot's camera)
    for (const j of tr.inheritShots(scene, r, channel)) prevs.add(putLink(tr, j, id, channel));
    for (const p of prevs) if (p && p !== id) recompose(tr, p);
    recompose(tr, id);
  });
}
/** The other shots of shot i's scene a pick of `channel` on run r reaches (shots.js inheritTargets). */
export function inheritShots(tr, i, r, channel) {
  const T = tr._committed();
  // paw-orm2: + the shots of the run scene shot i is in (any channel: that run scene is composed from one link)
  const own = (tr.composedWith(i, r.id)?.shots || []).filter((j) => j !== i);
  return [...new Set([...inheritTargets(T, i, { t0: r.range.start, t1: r.range.end }, channel), ...own])]
    .filter((j) => !shotSkip(T, j, r.range.start, r.range.end) && (tr.links[linkIdx(tr, j, r.id)]?.run ?? r.id) === r.id);
}
/** The source shot i takes from run r: its derive's source (Track's), flow's timing where the run's compose plays it
 *  (paw-2lwvl: picked or by default), Smart = fused, else its link / the run's default channel. flow false: Track's source there. */
export function shotSource(tr, r, i, flow = true) {
  const d = tr.shotDerive(i, r?.id), s = tr.scenes[i];
  if (d?.source && d.source !== FLOW && canSource(r, d.source, canFuse)) return d.source;
  if (flow && s && r?.flowScenes?.[Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2))])
    // paw-fzqpd: in a Flow pass flow is the tracker: a shot with no part in it reads as it did before a part was added elsewhere (50 ms: the frame a part's track shares with the shot at a cut)
    return r.tracker === 'flow_field' && d?.source !== FLOW && !partsIn(r, s.start_ms + 50, s.end_ms - 50).length ? tr.channelFor(r, i) : 'flow';
  return trackSource(tr, r, i, d);
}
/** Track's source on shot i of run r with derive d and no source of its own: Fused where Smart stroke is on, else its link /
 *  the run's default channel. */
export function trackSource(tr, r, i, d) { return d?.smart && r && canFuse(r) ? 'fused' : tr.channelFor(r, i); }
/** paw-7zm: the pair {a, b} that shot i (default: the row's) plays on run r, else null. A pair keeps its own reference
 *  (signal-source.js resolveSource), so "measured against" a part does nothing there. */
export function againstFixed(tr, r, i = tr.sceneOf(r)) {
  return pairOf(i >= 0 ? tr.shotSource(r, i) : '');
}
/** patch (keys of a derive) on the shots Reach says (deriveScope: shot i, or its whole action), each keeping its own other settings: one undo step.
 *  paw-orm2: and on every shot composed with them (composedWith), which take the settings their run scene is composed with. */
function putScene(tr, i, patch, label, run) {
  const J = JSON.stringify, flow = flowBefore(tr, i, run), was = !('source' in patch) && offFlowNow(tr, i, run);
  const reach = new Set(withComposed(tr, deriveShots(tr, i, tr.deriveScope), run));
  const list = tr.scenes.map((x, k) => {
    if (!reach.has(k)) return x;
    const base = tr.scenes[tr.composedWith(k, run, false)?.k ?? k];
    const next = offFlow(tr, flow, deriveClean({ ...(deriveClean(deriveOf(base, run)) || {}), ...patch, match: true }), patch);   // paw-s80k (setDerive)
    return J(next) === J(deriveClean(deriveOf(x, run))) ? x : withDerive(x, run, next);
  });
  if (list.every((x, k) => x === tr.scenes[k])) return false;
  tr.app.transact(label, () => { tr.app.doc.shots = list; });
  flowToast(tr, flow, i, run);
  flowAgain(tr, was, i, run);
  return true;
}
// ---- paw-2lwvl: a setting flow's timing cannot act on (flow-timing.js PINS), set on a shot that plays flow by default, puts
// the shot on Track's timing in the same undo step, and a toast says why. Dec 17 (his Size chips flipped shot 11 between flow
// and Track's timing on every click): that move is written as the shot's source (Track's source there, what it plays), so
// later clicks, taking the setting off included, leave the timing alone; Flow in the source menu or Reset brings flow back. A
// Flow timing pick of his stays through any setting: the toast says the setting waits for Fused ----
/** Before an edit of shot i on run id: {i, run, d (its derive), pin (pinOf)} when it plays flow's timing now, else null. */
export function flowBefore(tr, i, id) { const r = tr.run(id); return r && tr.shotSource(r, i) === FLOW ? { i, run: id, d: tr.shotDerive(i, id), pin: pinOf(tr, i, id) } : null; }
/** Shot i's derive as the compose reads it: its run scene's (rederive.js runDerives), which carries the anchors over the run
 *  scene (they live on the shots, not in the shot's derive). */
function runDerive(tr, i, id) {
  const r = tr.run(id), s = tr.scenes[i];
  return r && s ? runDerives(r, derivesT(tr))[Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2))] : null;
}
/** The pin (flow-timing.js trackPin) on shot i as the compose reads it. */
function pinOf(tr, i, id) { return trackPin(runDerive(tr, i, id)); }
/** Before an edit of shot i on run id: does it play Track's timing on a run with flow (the edit may take its last pin off)? */
export function offFlowNow(tr, i, id) { const r = id && tr.run(id); return !!r?.flow?.length && tr.shotSource(r, i) !== FLOW; }
/** After it: back on flow's timing (composed now, to read what plays)? Then a quiet toast says so, as setting a pin does
 *  (say false: the caller says it). -> back? */
export function flowAgain(tr, was, i, id, say = true) {
  if (!was || !flowPlays(tr.run(id), runDerive(tr, i, id))) return false;
  rederive(tr);
  if (tr.shotSource(tr.run(id), i) !== FLOW) return false;
  if (say) tr.app.toast(`Shot ${shotLabel(tr.scenes, i)} plays flow timing again`, 'quiet');
  return true;
}
/** The derive next as written after an edit (patch: its keys) of a shot that played flow by default (flow: flowBefore, no
 *  source of its own): a pin set by anything but a source pick writes Track's source there, so the shot stays on Track's timing. */
function offFlow(tr, flow, next, patch = {}) { return flow && !flow.d?.source && !('source' in patch) && !next?.source && trackPin(next) ? deriveClean({ ...next, source: trackSource(tr, tr.run(flow.run), flow.i, next) }) : next; }
/** After the edit: the toast, when shot i plays Flow timing he picked over a pin (every time: the pin does nothing there), or a
 *  pin just took it off flow. */
function flowToast(tr, flow, i, id) {
  const d = tr.shotDerive(i, id), k = pinOf(tr, i, id);
  if (!k) return;
  if (d?.source === FLOW) { if (k !== 'smart') tr.app.toast(`Flow timing plays here and ignores the shot's ${PINS[k]} until you pick Fused`, 'quiet'); return; }
  if (flow && !flow.d?.source && d?.source) tr.app.toast(`Shot ${shotLabel(tr.scenes, i)} plays Fusion's timing now, because ${k === 'smart' ? 'Smart stroke is off' : `flow timing can't use its ${PINS[k]}`}. It stays on Fusion's timing until you pick Flow timing as its source`, 'quiet');
}
/** The shot a row edit on run id reaches (the run's scene: sceneOf), -1 none. */
function sigShot(tr, id) { const r = id ? tr.run(id) : tr.signalRun; return r ? tr.sceneOf(r) : -1; }
/** Scene i is linked to run id (keeping the channel it uses now), so a source set on it is this run's. */
function linkRun(tr, id, i) { const r = tr.run(id); if (r && tr.scenes[i] && tr.links[linkIdx(tr, i, id)]?.run !== id) { tr.setChannel(id, tr.channelFor(r, i), i, { note: false }); tr._deriveKeys.delete(id); } }   // (composed without the source about to be written: the key a hover of it left would skip that compose)
/** The signal source (a channel id, 'fused', 'rel:a:b') for shot i (Reach on action: every shot of it; i default: the run's shot, sigShot; a menu
 *  names the shot it was built for). One undo step. */
export function setSource(tr, channel, id = tr.signalRun?.id, via = 'code', i = sigShot(tr, id)) {
  tr.app.usage?.note('tracking:sourcePick', { via, to: channel });   // paw-r73w: which surface picked it
  if (i < 0) return false;
  const r = tr.run(id), unflip = unflipFor(tr, channel, id, i);
  // paw-2lwvl: onto or off flow's timing: its own label, so the fix log learns which shots go back to Track's (fixlog.js)
  const timing = (channel === 'flow') !== (tr.shotSource(r, i) === 'flow') ? `Signal: source, ${channel === 'flow' ? 'flow' : "Fusion's"} timing` : '';
  const label = isShaftSource(channel) && unflip ? `Signal: source ${partOf(channel) ? partWord(partOf(channel)) : 'Shaft'} (its earlier flip cleared)` : timing || 'Signal: source';
  return runStep(tr, label, () => { linkRun(tr, id, i); return putScene(tr, i, { source: channel, unflip }, label, id); });   // the shot's link and its source: one undo step
}
// paw-4c48.10: picking Shaft clears the shot's earlier flip (the shaft has a direction of its own), in the same undo step:
// derive.unflip when its run scene is flipped now (the owner's F); any other pick drops it. paw-4c48.19: a depth part too
function unflipFor(tr, channel, id, i) {
  const r = tr.run(id), s = tr.scenes[i], k = r && s ? Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2)) : -1;
  return isShaftSource(channel) && k >= 0 && directionOf(r, tr.flipsOf(r)).whole.has(k) ? true : undefined;
}
/** paw-t992h, the owner: "apply it when hovering as its more of a see and pick". A picker row the pointer / keys are on (the
 *  source chip's, measured against's, its camera removal's): what setSource / setAgainst / setSignalCam would write, shown as a
 *  drag's preview (derivePreview, marked pick) over the shots that pick reaches, so only run id recomposes. Nothing is written
 *  (document, undo, fix log, project). patch {source} | {against} | {cam} (setSignalCam's: the signal run's shot), + shot: the one the menu
 *  was built for (default: sigShot); null = gone. */
export function previewPick(tr, patch, id = tr.signalRun?.id) {
  if (tr.derivePreview?.pick) tr.derivePreview = null;   // (each row from what is written: the last row's preview is no base)
  if (!patch) return;
  const { shot, ...p } = patch, run = 'cam' in p ? tr.signalRun?.id : id, i = shot ?? sigShot(tr, run);
  if (i >= 0) tr.derivePreview = pickedPreview(tr, p, run, i);
}
/** The derivePreview of row `patch` picked for shot i of run `run`. */
function pickedPreview(tr, patch, run, i) {
  const p = 'source' in patch ? { ...patch, unflip: unflipFor(tr, patch.source, run, i) } : 'against' in patch ? { against: patch.against === 'camera' ? undefined : patch.against } : patch;
  return tr.setDerive(i, p, { commit: false, pick: true, dry: true, scope: tr.deriveScope, run });
}
/** paw-kdh5j: run id's script with channel `source` picked for shot i, composed as its hover preview is (previewPick, recompose)
 *  and handed back: nothing is stored. null: no such shot, or a restored run (its tracks are gone, a pick composes nothing). */
export function pickedScript(tr, source, id, i) {
  const x = pickedCtx(tr, source, id, i);
  return x && tr._line({ ...x.r, ...tr._played(x.r, patchOnce(x.r, x.r.channel, tr.channelFit, tr.links, x.cx)) }).script;
}
function pickedCtx(tr, source, id, i) {
  const r = tr.run(id);
  if (!r || r.restored || !tr.scenes[i]) return null;
  const { live: _, ...cx } = ctx(tr, r, pickedPreview(tr, { source }, id, i));
  return { r, cx };
}
/** pickedScript with its fits made off the window's thread (paw-g5hio: the menu draws a dozen and more): -> it, or a promise of it. */
export function drawnScript(tr, source, id, i) {
  const x = tr.fits.on() && pickedCtx(tr, source, id, i), need = x && patchOnce(x.r, x.r.channel, tr.channelFit, tr.links, x.cx, { dry: true }).need;
  return need ? tr.fits.fit(need).then(() => pickedScript(tr, source, id, i)) : pickedScript(tr, source, id, i);
}
/** What the signal is measured against on shot i (as setSource): 'camera' (the camera removal as set) | 'none' | a group key. One undo step. */
export function setAgainst(tr, against, id = tr.signalRun?.id, i = sigShot(tr, id)) {
  // paw-7zm: a pair is measured against its own second part, so a part set there would change nothing: refused, said
  const r = tr.run(id);
  if (r && tr.againstFixed(r, i) && AGAINST_KEY.test(against || '')) { tr.app.toast('A pair is measured against its second part. Pick a single part or Fused to set this', 'info'); return false; }
  if (i < 0) return false;
  return runStep(tr, 'Signal: measured against', () => { linkRun(tr, id, i); return putScene(tr, i, { against: against === 'camera' ? undefined : against }, 'Signal: measured against', id); });
}
/** Camera removal ({mode?, strength?, smoothMs?, source?}) for the row's shot (Adjust's scope); patch null = back to
 *  the default (the shot's camera's, shotlist.js shotCamera: rederive.js camTagDefault, else auto). A choice is explicit: it beats the Adjust setting and that default
 *  (rederive.js effectiveCam), 'auto' included. One undo step. */
export function setSignalCam(tr, patch) {
  const i = sigShot(tr), r = tr.signalRun;
  if (i >= 0) tr.setDerive(i, { cam: patch }, { scope: tr.deriveScope, label: 'Signal: camera removal', ...(r ? { run: r.id } : {}) });
  return i >= 0;
}
/** Shot i's camera removal as it applies (rederive.js effectiveCam): {cam, from: 'adjust' | 'tag' | 'tracked', tag}. */
export const camState = (tr, i, run) => effectiveCam(camTagDefault(tr.scenes[i]), tr.shotDerive(i, run));
/**
 * API (paw-ufv): the pair a (the moving part) against b (the part it moves against), group keys as in the run's
 * channels ('sem_c1_penis', 'sem_c2_hips': signalState().parts[].key): the row's run's scene. One undo step. -> false
 * when a === b or the run has no center for either.
 */
export function setPair(tr, a, b, via = 'video') {
  const r = tr.signalRun, id = `rel:${a}:${b}`;
  if (!r || !pairOf(id) || !canSource(r, id)) return false;
  return tr.setSource(id, r.id, via);
}
/** API (paw-ufv): one tracker click while pairPick is on: the first sets the moving part, the second picks the pair. */
export function pickPairPart(tr, key) {
  const p = tr.pairPick;
  if (!p || !AGAINST_KEY.test(key || '')) return false;
  if (!p.first) { tr.pairPick = { ...p, first: key }; return true; }
  tr.pairPick = null;
  return p.first !== key && tr.setPair(p.first, key);
}
/**
 * API (paw-ufv): the row's run's signal at t (default: the playhead) -> null | {runId, shot, source, pair: {a, b} | null,
 * against ('camera' | 'none' | a group key), parts: [{key, label, who,
 * part}], fusion: null | {candidates, windows, weightsAt: {id: share}} (lib/fusion.js info of the run scene, when fused)}.
 */
export function signalState(tr, t = playheadFrameStart(tr.app.player)) {
  const r = tr.signalRun;
  if (!r) return null;
  const i = sceneAt(tr.scenes, t), shot = tr.scenes[i] && tr.scenes[i].start_ms <= t && tr.scenes[i].end_ms > t ? i : tr.sceneOf(r);
  const d = shot >= 0 ? tr.shotDerive(shot, r.id) : null;
  const source = shot >= 0 ? tr.shotSource(r, shot) : r.channel;
  const against = d?.against || 'camera';
  const built = resolveSource(r, source === 'primary' && shot >= 0 ? tr.sceneSignal(r, shot) : source, against);
  const parts = fusionGroups(r).filter((g) => r.channels[g.key + '_x'].v.some((x) => x === x && x != null)).map((g) => ({ key: g.key, label: partLabel(g.name), who: g.who, part: g.part }));
  let fusion = null;
  if (source === 'fused') {
    const inf = r.channels.fused?.info?.[Math.max(0, sceneAt(r.scenes || [], t))];
    if (inf) {
      const mid = (x) => Math.abs(t - (x.t + x.t1) / 2), w = inf.windows.filter((x) => t >= x.t && t <= x.t1).sort((x, y) => mid(x) - mid(y))[0];
      fusion = { candidates: inf.candidates, windows: inf.windows, weightsAt: w?.w || {} };
    }
  }
  return { runId: r.id, shot, source, pair: pairOf(built), against, parts, fusion };
}
/** Every run whose run scenes' derives changed since the last look recomposes (the stored channels, no sidecar). */
export function rederive(tr) {
  const la = tr.loopAvg;
  syncEdits(tr);   // a jump over his flips and a cut: his directions first, a scene measured again is turned to them
  for (let r of tr.runs) {
    if (followCuts(tr, r)) { tr._deriveKeys.set(r.id, 'cuts'); r = tr.run(r.id); }   // first its scenes: the settings below are read per scene
    if (r.ref || tr.isLiveFill(r)) continue;   // paw-ef73.33: a derived run that follows recomposes in syncFills
    // paw-ef73.33: a run rebuilt from its ghost (restored: no stored tracks) recomposes only for the loops averaged over
    // it (a switch flipped, a loop moved / added / removed), through the same channelPatch; never for a derive
    if (r.restored) {
      const on = new Set(loopStates(r, la.loops, la.ix, la.fm).filter((s) => s.on).map((s) => s.id));
      const { mask: mk, open } = maskOf(tr, r), rn = renormOf(tr, r).renorm, k = (on.size ? JSON.stringify(la.loops.filter((l) => on.has(l.id)).map((l) => [l.id, l.t0, l.t1, l.tiledTo, l.auto?.end])) + (la.ix ? '|pictures' : '') : '[]') + (mk ? JSON.stringify(mk) : '') + (open ? '|open' + JSON.stringify(open) : '') + (rn ? '|renorm' + rn : '');   // paw-2lp7.1: + its positioning ranges
      // paw-57ve: and when its polarity stretches change (not at load: its ghost's script already has them)
      const fk = JSON.stringify(tr.flipsOf(r)), seen = tr._flipSeen.get(r.id);
      tr._flipSeen.set(r.id, fk);
      if ((tr._deriveKeys.get(r.id) ?? '[]') !== k || (seen != null && seen !== fk)) { tr._deriveKeys.set(r.id, k); recompose(tr, r.id); }
      continue;
    }
    const dv =runDerives(r, derivesT(tr), tr.derivePreview), sp = spansOf(tr, r), fl = tr.flipsOf(r), { mask: mk, open } = maskOf(tr, r), k = JSON.stringify(sp.length ? [dv, sp] : dv) + (fl.length ? JSON.stringify(fl) : '') + (picturesOf(tr.app) ? '|pictures' : '') + JSON.stringify((tr.app.doc.loops || []).filter((l) => l.t0 < r.range.end && Math.max(l.t1, l.tiledTo || 0, l.auto?.end || 0) > r.range.start).map((l) => [l.t0, l.t1, l.tiledTo, l.avg, l.auto?.end])) + (mk ? '|pos' + JSON.stringify(mk) : '') + (open ? '|open' + JSON.stringify(open) : '') + (renormOf(tr, r).renorm ? '|renorm' + renormOf(tr, r).renorm : '') + (liveFor(tr, r) ? '|live' : '');   // paw-o60v.2: the drag's rest composes again, exactly
    const was = tr._deriveKeys.get(r.id) ?? '[]', pick = !!tr.derivePreview?.pick && tr.derivePreview.run === r.id;
    const rest = !pick && !liveFor(tr, r) && tr._fused === r.id;   // paw-0apju: a fusion control let go, or resting
    if (rest && was === k) fuseMade(tr);
    if (was === k) { if (!pick && tr._unpicked.has(r.id)) { tr._unpicked.delete(r.id); tr.runsDirty = true; } continue; }   // (the row he looked at is what he picked)
    if ((pick || rest) && ahead(tr, r, k, rest)) { if (rest) tr._owed = r.id; continue; }
    if (rest) fuseMade(tr);
    // paw-g5hio: a row looked at is no change of the run, nor is leaving it: nothing to write
    const look = pick || tr._unpicked.get(r.id) === k;
    if (!pick) tr._unpicked.delete(r.id); else if (!tr._unpicked.has(r.id)) tr._unpicked.set(r.id, was);
    tr._deriveKeys.set(r.id, k);
    recompose(tr, r.id, undefined, look);
  }
}
/** paw-g5hio: a menu row's preview on run r (state k) is composed ahead of being shown: its fits by the workers, the compose in a turn of
 *  its own, then rederive again finds it made (patchOnce). Until then the run plays what it played; a row left meanwhile shows nothing.
 *  Only a preview waits: anything written, saved or exported composes there and then. -> is it on its way?
 *  paw-0apju: a fusion drag's rest and release the same way (rest), the mix and its HOW in turns of TURN_MS before the points; until it shows the
 *  run keeps the drag's trace, which is this state's. Released it is written: whatever saves, exports or edits first has it made
 *  there and then (shot-edits.js dropPreviews). */
function ahead(tr, r, k, rest = false) {
  if (!tr.fits.on()) return false;
  let me = tr._ahead;
  if (me?.id !== r.id || me.k !== k) me = tr._ahead = { id: r.id, k, step: '', t0: performance.now() };
  if (performance.now() - me.t0 > AHEAD_MS) { tr._ahead = null; return false; }   // never in the way of the change itself: composed there and then
  const go = (step) => { if (tr._ahead === me) { me.step = step; rederive(tr); } };
  if (me.step === 'asked' || me.step === 'made') return true;
  const next = (step) => { me.step = 'made'; setTimeout(() => go(step)); return true; };
  if (rest && !me.step && !patchOnce(r, r.channel, tr.channelFit, tr.links, ctx(tr, r), { look: true }).had) return next('fuse');
  if (me.step === 'fuse') {
    const turn = { until: performance.now() + TURN_MS, more: false };
    channelPatch(r, r.channel, tr.channelFit, tr.links, { ...ctx(tr, r), live: true, fuseOnly: turn });
    return next(turn.more ? 'fuse' : 'points');
  }
  if (me.step !== 'show') {
    const x = patchOnce(r, r.channel, tr.channelFit, tr.links, ctx(tr, r), { dry: me.step !== 'fitted' });
    if (me.step !== 'fitted' && x.need) { me.step = 'asked'; tr.fits.fit(x.need, 1).then(() => go('fitted')); return true; }
    if (me.step === 'fitted' || !x.had) return next('show');
  }
  tr._ahead = null;
  return false;
}
/** The fusion he set is composed, or nothing of it is to be: nothing waits for it. */
export function fuseMade(tr) { tr._fused = tr._ahead = tr._owed = null; }
/** A row he may rest on: its preview's fits asked for before it shows (run-pickers.js peekOpts); what plays without it too, for when he leaves. */
export function preparePick(tr, patch, id = tr.signalRun?.id) {
  if (!patch || !tr.fits.on()) return;
  const { shot, ...p } = patch, run = 'cam' in p ? tr.signalRun?.id : id, i = shot ?? sigShot(tr, run), r = tr.run(run);
  if (!r || r.restored || !(i >= 0)) return;
  for (const pv of [pickedPreview(tr, p, run, i), null]) {
    const { need } = patchOnce(r, r.channel, tr.channelFit, tr.links, ctx(tr, r, pv), { dry: true });
    if (need) tr.fits.fit(need, 1);
  }
}
/** paw-orm2: run `id` is composed per RUN scene (runs-channel.js channelPatch), with the derive of the shot under that run
 *  scene's middle (rederive.js runDerives) and the link overlapping it most (sceneChannels). A run scene often holds several
 *  shots (camera splits, a cut added after tracking: "S16–S22", one take): -> {shots: every shot whose middle lies in the
 *  run scene shot i is in, k: the shot whose derive composes it, scene: that run scene {start_ms, end_ms}}; null = shot i
 *  is outside the run (or no run). Reading shot i's settings reads shots[k]'s; a settings edit on any of them writes all. */
export function composedWith(tr, i, id, all = true) {
  const r = id ? tr.run(id) : null, s = tr.scenes[i];
  if (!r?.range || !s) return null;
  const mid = (x) => (x.start_ms + x.end_ms) / 2, m = mid(s);
  if (m < r.range.start || m >= r.range.end) return null;
  const sc = r.scenes?.length ? r.scenes : [{ start_ms: r.range.start, end_ms: r.range.end }], q = sceneAt(sc, m);
  const c = mid(sc[q]), j = sceneAt(tr.scenes, c), k = tr.scenes[j] && tr.scenes[j].start_ms <= c && tr.scenes[j].end_ms > c ? j : i;
  if (!all) return { k, scene: sc[q] };   // (the hot readers: shotDerive, channelFor)
  const shots = tr.scenes.flatMap((x, n) => { const t = mid(x); return n === k || (t >= r.range.start && t < r.range.end && sceneAt(sc, t) === q) ? [n] : []; });
  return { shots, k, scene: sc[q] };
}
/** Shots `list` plus every shot composed with one of them on run `id` (composedWith), sorted. */
function withComposed(tr, list, id) { return [...new Set(list.flatMap((j) => tr.composedWith(j, id)?.shots || [j]))].sort((a, b) => a - b); }
/** Shot i's derive (the drag preview over it wins), or null = as tracked. paw-orm2: inside a run scene of several shots,
 *  the derive that scene is composed with (composedWith k), the same on every shot of it. */
export function shotDerive(tr, i, run = tr.deriveRun(i)?.id) {
  const s = tr.scenes[tr.composedWith(i, run, false)?.k ?? i], pv = tr.derivePreview;
  if (!s) return null;
  const m = (s.start_ms + s.end_ms) / 2;
  return pv && m >= pv.t0 && m < pv.t1 && (!pv.run || pv.run === run) ? deriveClean(pv.derive) : deriveClean(deriveOf(s, run));
}
/** The run shot i's signal comes from: its scene link's run, else the selected run if it covers the shot, else null. */
export function deriveRun(tr, i) {
  const s = tr.scenes[i];
  if (!s) return null;
  // paw-1ysd: the run whose range plays here: the piece the controls act on (tracking piece: the selected range, else the one
  // at the playhead held in the selected shot), else the one covering most of the shot; else the shot's link. Selecting a run
  // in Runs only selects.
  const R = rangesIn(tr.runRanges, s.start_ms, s.end_ms);
  const p = tr.piece;   // the selected range, else the one at the playhead held in the selected shot (ctlTime)
  let pick = (p && R.find((x) => x.id === p.id)) || null;
  if (!pick && R.length) pick = R.reduce((m, x) => (x.b - x.a > m.b - m.a ? x : m));
  const r = pick && tr.run(pick.run);
  if (r) return r;
  const l = tr.app.doc.runRanges == null ? tr.sceneLink(i) : null;   // paw-m477k: a link decides only in a project before ranges
  return (l && tr.run(l.runId)) || null;
}
/** Why shot i cannot be adjusted ('' = it can). needPts: a camera mode that needs the point tracks. */
export function deriveBlockFor(tr, i, needPts = false) {
  const r = tr.deriveRun(i), s = tr.scenes[i];
  if (!s) return 'Select a shot';
  if (!r) return 'No run covers this shot: run Fusion track first';
  return deriveBlock(r, { needPts, k: sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2) });
}
/** The shots a derive edit on shot i reaches: scope 'shot' = [i], 'scene' = every shot of its scene. */
function deriveShots(tr, i, scope) { const r = scope === 'scene' ? runOf(tr.app.doc.timeline, i) : null; return r ? Array.from({ length: r[1] - r[0] + 1 }, (_, k) => r[0] + k) : [i]; }
/**
 * Change shot i's derive: patch {cam?: partial (merged; null = auto), axis?: {...} | null (as tracked)}; patch null =
 * both back to as tracked. commit false = a drag's live step (preview only, no history); true = one undo step
 * (app.transact) that writes it to the shot(s) and drops the preview. scope 'scene': every shot of the scene. -> derive.
 */
export function setDerive(tr, i, patch, { commit = true, pick = false, dry = false, scope = 'shot', label = 'Adjust after tracking', run = tr.deriveRun(i)?.id } = {}) {
  const s = tr.scenes[i];
  if (!s) return null;
  // (pick: a menu row's preview, previewPick: what the click would write, flow's timing dropped included)
  const cur = tr.shotDerive(i, run) || {}, flow = (commit || pick) && patch ? flowBefore(tr, i, run) : null, was = commit && !(patch && 'source' in patch) && offFlowNow(tr, i, run);
  // patch null (Reset): back to as tracked, the shot's Smart stroke on / off kept (its own button; paw-lji3: a new run has it on)
  const next = patch === null ? deriveClean(typeof cur.smart === 'boolean' ? { smart: cur.smart, match: true } : null) : offFlow(tr, flow, deriveClean({
    cam: 'cam' in patch ? (patch.cam === null ? null : { ...(cur.cam || camTagDefault(s)?.cam || {}), ...patch.cam, ...(camTagDefault(s) ? { explicit: true } : {}) }) : cur.cam,   // paw-hiq5: a choice beats the tag default, 'auto' too
    axis: 'axis' in patch ? patch.axis : cur.axis,
    fuse: 'fuse' in patch ? patch.fuse : cur.fuse,
    smart: 'smart' in patch ? patch.smart : cur.smart,
    held: 'held' in patch ? patch.held : cur.held,   // paw-rnv1
    strokes: 'strokes' in patch ? (patch.strokes === null ? null : { ...(cur.strokes || {}), ...patch.strokes }) : cur.strokes,
    shaft: 'shaft' in patch ? (patch.shaft === null ? null : { ...(cur.shaft || {}), ...patch.shaft }) : cur.shaft,   // paw-azd marks
    source: 'source' in patch ? patch.source : cur.source, against: 'against' in patch ? patch.against : cur.against,   // paw-9qm
    unflip: 'source' in patch ? patch.unflip : cur.unflip,   // paw-3atc: picking Shaft cleared the shot's flip; a later Adjust edit keeps that
    match: true,   // paw-s80k: its signal plays the same way up as the scene's own channel (runs-channel.js channelPatch)
  }), patch);
  const shots = withComposed(tr, deriveShots(tr, i, scope), run);   // paw-orm2: the run scene's other shots too
  if (!commit) {
    const pv = { t0: tr.scenes[shots[0]].start_ms, t1: tr.scenes[shots[shots.length - 1]].end_ms, derive: next, run, ...(pick ? { pick } : {}) };
    if (dry) return pv;   // (pickedPreview: the preview handed back, not shown)
    tr.derivePreview = pv;
    return next;
  }
  tr.derivePreview = null;
  const same = (x) => JSON.stringify(deriveClean(deriveOf(x, run))) === JSON.stringify(next);
  if (shots.some((k) => !same(tr.scenes[k]))) {
    const list = tr.scenes.map((x, k) => (shots.includes(k) ? withDerive(x, run, next) : x));
    tr.app.transact(label, () => { tr.app.doc.shots = list; });
    flowToast(tr, flow, i, run);
    flowAgain(tr, was, i, run);
  }
  tr.app.usage?.note('tracking:derive', { shot: i, scope, cam: next?.cam?.mode ?? 'auto', strength: next?.cam?.strength ?? 100, axis: next?.axis?.mode ?? 'tracked' });
  return next;
}
/** paw-mwzp.3 (D13): run `run` stops setting `key` on shot i (and its run scene's other shots, as setDerive): it follows the
 *  shot's own setting again. One undo step. -> changed? */
export function useShotSetting(tr, i, key, { run = tr.deriveRun(i)?.id, label = 'Use the shot setting' } = {}) {
  if (!tr.scenes[i] || !run) return false;
  const shots = withComposed(tr, deriveShots(tr, i, tr.deriveScope), run), was = offFlowNow(tr, i, run);
  const list = tr.scenes.map((x, k) => (shots.includes(k) && ownKeys(x, run).includes(key) ? withDerive(x, run, deriveClean(deriveOf(x, run)), { drop: [key] }) : x));
  if (list.every((x, k) => x === tr.scenes[k])) return false;
  tr.app.transact(label, () => { tr.app.doc.shots = list; });
  flowAgain(tr, was, i, run);
  return true;
}
/** The channel run r's scene i signal is built from: its link / default, 'primary' resolved to the sidecar's pick there. */
export function sceneSignal(tr, r, i) {
  const c = tr.shotSource(r, i), s = tr.scenes[i];
  if (c !== 'primary' || !s) return c;
  const k = Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2));
  return decisionsOf(r.notes)[k]?.chosen || r.params?.primary || 'primary';
}
/** While a camera control is dragged (camPeek): the current shot's signal with no camera removal, {t, v} 0..1, for the
 *  lane (raw beside camera-removed, paw-bxo). null otherwise. */
export function camCompare(tr) {
  if (!tr.camPeek) return null;
  const i = tr.currentScene, s = tr.scenes[i], r = tr.deriveRun(i);
  if (!s || !r || deriveBlock(r)) return null;
  const name = tr.sceneSignal(r, i), off = { ...(tr.shotDerive(i) || {}), cam: { mode: 'off' } };
  const c = deriveChannels(r, runDerives(r, tr.app.doc.timeline, { t0: s.start_ms, t1: s.end_ms, derive: off }), { aspect: tr.aspect }).channels[name];
  if (!c) return null;
  const t = [], v = [];
  for (let j = 0; j < c.t.length; j++) if (c.t[j] >= s.start_ms && c.t[j] < s.end_ms) { t.push(c.t[j]); v.push(c.v[j]); }
  return t.length ? { t, v } : null;
}
/** paw-e3i: the fusion record of shot i's run scene when its signal is 'fused' (lib/fusion.js info: candidates with
 *  share / sign / lag, per-window weights), else null. */
export function fuseInfo(tr, i, r = tr.deriveRun(i)) {
  const s = tr.scenes[i];
  if (!r || !s) return null;
  if (tr.sceneSignal(r, i) !== 'fused') return null;
  return r.channels.fused?.info?.[Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2))] || null;
}
/** Pin / exclude one fusion candidate in shot i (kind 'pin' | 'exclude'; again = release): one undo step. */
export function toggleFusePart(tr, i, id, kind) {
  const f = tr.fuseControls(i), other = kind === 'pin' ? 'exclude' : 'pin';
  const has = (f[kind] || []).includes(id), next = { [kind]: has ? (f[kind] || []).filter((x) => x !== id) : [...(f[kind] || []), id], [other]: (f[other] || []).filter((x) => x !== id) };
  tr.setFuse(i, { [kind]: next[kind].length ? next[kind] : null, [other]: next[other].length ? next[other] : null }, { label: `Fusion: ${has ? 'release' : kind} a part` });
}
/** Merge patch into those controls (a key set to null goes back to its default): commit false = a drag's live step (the
 *  trace follows, no history), true = one undo step. */
export function setFuse(tr, i, patch, { commit = true, run = tr.deriveRun(i)?.id, label = 'Fusion' } = {}) {
  if (commit) liveEnd(tr); else liveDrag(tr, run);
  tr._fused = run ?? null;
  const next = { ...tr.fuseControls(i, run) };
  for (const [k, v] of Object.entries(patch)) { if (v === null) delete next[k]; else next[k] = k === 'pad' ? { ...v, m: 1 } : v; }   // m: the pad as a mix (fusion.js padMix); one saved without it plays as it did until he moves it
  return !!tr.setDerive(i, { fuse: next }, { commit, scope: tr.deriveScope, label, run }) || commit;
}
export function liveDrag(tr, run) {
  clearTimeout(tr.timers.live);
  if (!tr.fuseLive || tr.fuseLive.run !== (run ?? null)) tr.fuseLive = { run: run ?? null };
  tr.timers.live = setTimeout(() => { tr.fuseLive = null; }, REST_MS);
}
export function liveEnd(tr) { clearTimeout(tr.timers.live); if (tr.fuseLive) tr.fuseLive = null; }
function liveFor(tr, r) { const l = tr.fuseLive; return !!l && (l.run == null || l.run === r?.id); }
/** The channel run r uses in scene i (default: sceneOf(r)): that scene's link if it is r's, else r's default. */
export function channelFor(tr, r, i = r ? tr.sceneOf(r) : -1) {
  if (!r) return 'primary';
  // paw-orm2: the link its run scene is composed from (runs-channel.js sceneChannels: the one overlapping the run scene most)
  const s = tr.scenes[i] && (tr.composedWith(i, r.id, false)?.scene || tr.scenes[i]), mine = s ? tr.links.filter((l) => l.run === r.id) : [], l = s && mine[linkFor(mine, s)];
  return l && (l.channel === 'primary' || r.channels[l.channel]) ? l.channel : r.channel;
}
export function recompose(tr, id, channel, look = false) {
  const r = tr.run(id), cx = r && ctx(tr, r);
  if (!r) return;
  const p = patchOnce(r, channel ?? r.channel, tr.channelFit, tr.links, cx);
  if (cx.live) { const { points0: _a, points0Primary: _b, whys: _c, low: _d, depthUsed: _e, ...trace } = p; tr.applyRunPatch(r, trace, { live: true }); return; }   // paw-o60v.2: the drag paints the trace; its points wait for the rest
  tr.applyRunPatch(r, p, { look });
}
/** runDerives' timeline (lib/rederive.js): the committed one (no timeline drafts: a canceled drag leaves nothing composed),
 *  with a drag's shots (detailPreview: an anchor drag's) and a Detail drag's Detail (detailDraft); cuts: the split halves'. */
export function derivesT(tr) {
  const T = tr.app.doc.timeline;
  return { ...T, cuts: tr.app.doc.runCuts, ...(tr.detailPreview ? { shots: tr.detailPreview } : {}), ...(tr.detailDraft ? { detail: tr.detailDraft } : {}) };
}
/** channelPatch's ctx for run r: the aspect and its run scenes' shot derives (lib/rederive.js runDerives). */
export function ctx(tr, r, pv = tr.derivePreview) { if (r?.derived) return fillCtx(tr, r, pv); return { aspect: tr.aspect, derives: runDerives(r, derivesT(tr), pv), spans: spansOf(tr, r), picAt: picturesOf(tr.app), loopAvg: tr.loopAvg, flips: tr.flipsOf(r), ...maskOf(tr, r), ...renormOf(tr, r), ...(liveFor(tr, r) ? { live: true } : {}) }; }
/** paw-2lp7.1: the positioning ranges over run r ({mask: [[t0, t1]]} | {}): channelPatch leaves them out of every calibration. */
export function maskOf(tr, r) {
  const m = r?.range ? repositionsIn(tr._committed(), r.range.start, r.range.end) : [], picks = m.length ? tr.runRanges.filter((x) => x.run === r.id && x.pick === true).map((x) => [x.t0, x.t1]) : [];
  const shut = picks.length ? spansLess(m, picks) : m, open = picks.length ? spansLess(m, shut) : [];   // open: the parts he plays the run through (Use here)
  return m.length ? { mask: m, ...(open.length ? { open } : {}) } : {};
}
/** The re-normalize markers over run r ({renorm: [ms]} | {}, lib/renorm.js): channelPatch normalizes each side of one on its own. */
export function renormOf(tr, r) { const m = (tr.app.doc.renorm || []).filter((t) => !r?.range || (t > r.range.start && t < r.range.end)); return m.length ? { renorm: m } : {}; }
/** The spans spliced into run r's signal: his secondaries, the modifiers' measures. */
export function spansOf(tr, r) { return r?.range ? onCuts([...(r.mod ? [] : secondarySpans(tr.app.doc.marks)), ...(r.mod ? [] : measureSpans(tr.app.doc.fx, tr.runs))].filter((s) => s.t1 > r.range.start && s.t0 < r.range.end), tr.app.doc.shots) : []; }   // + the modifiers' measures (paw-ef73.26); paw-719pb: the secondaries' modes before all of his
/** -> the run id the scene's link pointed at before (or undefined). */
/** Owner 2026-12-18 ("run changes made on a split version of a run apply to more than one"): the link of shot i run `run`
 *  writes. A split half writes its own (the split copied it), never its sister half's: a shot the cut is in links both,
 *  and each half plays its own channel there, like separate runs. Any other run: the shot's link (one per shot), as always.
 *  -> its index, -1 = none (a new one). */
export function linkIdx(tr, i, run) {
  const s = tr.scenes[i], c = tr.cutOf(run), k = linkFor(tr.links, s);
  if (!c) return k;
  const mine = tr.links.flatMap((l, j) => (l.run === run ? [j] : [])), m = linkFor(mine.map((j) => tr.links[j]), s);
  return m >= 0 ? mine[m] : tr.cutOf(tr.links[k]?.run)?.of === c.of ? -1 : k;
}
export function putLink(tr, i, run, channel) {
  const s = tr.scenes[i], k = linkIdx(tr, i, run), fit = tr.channelFit, prev = tr.links[k]?.run;
  const link = { t0: s.start_ms, t1: s.end_ms, run, channel, ...(channel !== 'primary' && Object.keys(fit).length ? { fit: { ...fit } } : {}) };
  tr.links = linksWith(tr.links, tr.scenes, i, k, link);
  tr.app.history?.markDirty?.();
  return prev;
}
/** links with shot i's (index k, -1 none) = link (null: gone). paw-yoy51: a link from before a cut covers the shots on both sides: the others keep theirs */
function linksWith(links, scenes, i, k, link) {
  const rest = k < 0 ? [] : scenes.flatMap((x, j) => (j !== i && linkFor(links, x) === k ? [{ ...links[k], t0: x.start_ms, t1: x.end_ms }] : []));
  return k >= 0 && link && !rest.length ? links.map((l, j) => (j === k ? link : l)) : [...links.filter((_, j) => j !== k), ...rest, ...(link ? [link] : [])].sort((a, b) => a.t0 - b.t0);
}
/** The links with those of the shots inside a history entry's span (sec {t0, t1, links}) as they were in it. A shot with none then
 *  whose run had another default channel (recs: the runs' records then) gets a link to that one: the rest of the run keeps its
 *  default. -> {links, ids: the runs to compose again} | null: nothing differs */
export function linksWithin(tr, sec, recs) {
  let links = tr.links;
  const ids = new Set(), J = JSON.stringify, val = (l) => l && [l.run, l.channel, l.fit];
  tr.scenes.forEach((s, i) => {
    if (s.start_ms < sec.t0 || s.end_ms > sec.t1) return;
    const was = sec.links[linkFor(sec.links, s)], k = linkFor(links, s), old = links[k];
    const w = was ? null : recs.find((x) => x.range.start < s.end_ms && x.range.end > s.start_ms && tr.run(x.id) && tr.run(x.id).channel !== x.channel);
    const link = was ? { ...was, t0: s.start_ms, t1: s.end_ms } : w ? { t0: s.start_ms, t1: s.end_ms, run: w.id, channel: w.channel } : null;
    if (J(val(link)) === J(val(old))) return;
    links = linksWith(links, tr.scenes, i, k, link);
    for (const l of [old, link]) if (l) ids.add(l.run);
  });
  return links === tr.links ? null : { links, ids };
}
/** The live link of scene i: {runId, channel, ghost} (its ghost exists), else null. */
export function sceneLink(tr, i) {
  const s = tr.scenes[i], k = s ? linkFor(tr.links, s) : -1;
  const l = tr.links[k], ghost = l && tr.ghost(l.run);
  return ghost ? { runId: l.run, channel: l.channel, ghost } : null;
}
/** Scene i uses channel `channel` of run runId (setChannel with a scene: only scene i changes). -> false when the
 *  scene, the run (this session's or restored from its ghost) or the channel does not exist. */
export function linkScene(tr, i, runId, channel) {
  const r = tr.run(runId);
  if (!tr.scenes[i] || !r || (channel !== 'primary' && !r.channels[channel] && !(channel === 'fused' && canFuse(r)) && !(relParse(channel) && relSources(channel).every((n) => r.channels[n])))) return false;
  tr.setChannel(runId, channel, i);
  return true;
}
