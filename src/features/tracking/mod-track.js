// mod-track.js -- a modifier's own runs, the actions (paw-ef73.26; the pure parts: timeline/mod-runs.js). One modifier:
//   trackMod(app, id, tracker, {replace})   its Track (paw-ck1m, owner: "random seed frame rather than using existing
//                                 data"): what is already there first, painting last. With no seed of its own:
//                                   1. an existing run over it that carries its part (mods-tracked.js runSource) is
//                                      assigned (its src), no new run; already assigned to that run: on to 2
//                                   2. else the scene's own painted groups of its parts (mod-runs.js sceneSeed: the frame
//                                      the owner painted, inside it or nearest) become its seed and it is tracked from
//                                      there in the same action
//                                   3. else paintSeed
//                                 With its seed: an EXTRA run over its range (reaching its seed frame), both ways from the
//                                 seed, through the sidecar's normal job path; assigned (its src), selected (its masks on
//                                 the video); replace = a run of it the new one replaces (re-track; shelved: an undo brings it back)
//   paintSeed(app, id, tracker)   the playhead to the frame to paint on (its seed frame, else mod-runs.js paintFrameFor:
//                                 the playhead when inside it, else its middle in a shot that shows the act; the toast
//                                 says which), the Groups tool open in its modifier mode with the reacting part armed
//                                 (all the painting aids: brush, circle, SAM grow, magnet); T then tracks it
//   correctHere(app, runId)       a correction of a SAM run on the frame on screen: a new seed entry of its modifier,
//                                 started from the run's tracked masks there, painted with the same tools; T re-tracks
import { trackingFor } from './tracking.svelte.js';
import { groupsFor } from './groups.svelte.js';
import { ARM, armOf, SAM, modTrackPlan, measureOf, paintFrameFor, sceneSeed, seedsOf, seedAt, trackerWord, maskAt, ownRuns, hasSeed } from '../timeline/mod-runs.js';
import { sourcesOf, runSource, runSourceText } from '../timeline/mods-tracked.js';
import { modLabel } from '../timeline/mods.js';
import { autoPulses, trackedOf } from '../timeline/commands-fx.js';
import { sceneAtPlayhead } from '../timeline/scenes.js';
import { timelineOf } from '../timeline/state.svelte.js';
import { partLabel, rasterPoly, encodeMask, maskSize } from './groups.js';
import { playheadFrameStart } from '../../lib/lane.js';

const modOf = (app, id) => (app.doc.fx || []).find((e) => e.id === id) ?? null;
const sec = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
const putMod = (app, label, id, patch) => app.transact(label, () => { app.doc.fx = (app.doc.fx || []).map((e) => (e.id === id ? patch(e) : e)); });

/** The tracker the modifier's T uses: the one it was opened for, else its last run's, else SAM. */
export function trackerFor(app, m) {
  const g = groupsFor(app);
  return (g.on && g.mod?.id === m.id && g.mod.tracker) || ownRuns(trackingFor(app).runs, m).at(-1)?.tracker || SAM;
}

/** Open the Groups tool on the modifier's seed (k: which entry; a new entry: the frame on screen). */
function openTool(app, m, k, tracker, seek) {
  const g = groupsFor(app);
  if (app.mode !== 'track') app.setMode?.('track');   // the Groups tool paints in the Track tab
  if (seek != null) app.player.seek(seek, { exact: true });
  if (g.on) g.toggle(false);
  g.mod = { id: m.id, k, tracker };
  g.toggle(true);
  if (!g.on) return false;
  const [who, part] = (armOf(m, timelineOf(app)) || [])[0] || [];
  if (part && !g.groups.length) { g.setWho(who); g.pickPart(part); }
  return true;
}

export function paintSeed(app, id, tracker = null) {
  const m = modOf(app, id);
  if (!m) return false;
  if (!app.doc.media) { app.toast('Open the video first: the part is painted on its frame', 'quiet'); return false; }
  const seed = seedsOf(m)[0], T = timelineOf(app);
  const at = seed ? { t: seed.t_ms, why: 'its painted frame' } : paintFrameFor(m, T, sceneAtPlayhead(T.shots, app.player), playheadFrameStart(app.player), (x) => (app.player.snap ? app.player.snap(x) : x));
  if (!at) { app.toast(`No shot inside this ${modLabel(m.kind).toLowerCase()} shows the act: nothing to paint on`, 'quiet'); return false; }
  const tk = tracker || trackerFor(app, m);
  if (!openTool(app, m, 0, tk, at.t)) return false;
  const parts = (armOf(m, T) || []).map(([w, p]) => partLabel(`${w}_${p}`)).join(' and ') || (m.kind === 'winking' ? 'hole' : 'part');
  app.toast(`${modLabel(m.kind)}: paint the ${parts} at ${sec(at.t)} (${at.why}), ${ARM[m.kind] ? `then {track.gridFrame} tracks it (${trackerWord(tk)})` : "then SAM's mask starts from it"}`, 'info');
  app.usage?.note?.('mods:paintSeed', { kind: m.kind, tracker: tk, why: at.why });
  return true;
}

export async function trackMod(app, id, tracker = null, { replace = null } = {}) {
  const tr = trackingFor(app);
  let m = modOf(app, id), fromScene = null;
  if (!m) return null;
  const tk = tracker || trackerFor(app, m);
  if (!hasSeed(m)) {
    // paw-ck1m 1: an existing run that carries its part (already its source: on to its own run)
    const pick = ARM[m.kind] && runSource(m, tr.runs, tr.runRanges || []);
    if (pick && !(m.src?.run === pick.run && m.src?.ch === pick.ch)) {
      putMod(app, `Modifier: ${modLabel(m.kind)} uses run #${pick.n ?? '?'}`, id, (e) => autoPulses(app, e, { ...e, src: { run: pick.run, ch: pick.ch } }));
      app.toast(runSourceText(modLabel(m.kind), pick), 'quiet', { timeout: 4000 });
      app.usage?.note?.('mods:useRun', { kind: m.kind, fits: pick.fits });
      return null;
    }
    // 2: the scene's own painted parts on their seed frame: its seed, tracked from there now; 3: paint
    const ss = sceneSeed(m, timelineOf(app), Math.max(20, (app.player.frameMs || 33) * 0.75));
    if (!ss) return paintSeed(app, id, tk) && null;
    putMod(app, `Modifier: ${modLabel(m.kind)} seed from the action's painted parts`, id, (e) => ({ ...e, seeds: [ss] }));
    m = modOf(app, id); fromScene = ss.t_ms;
  }
  if (!tr.listed) await tr.list();
  const t = tr.trackers.find((x) => x.id === tk);
  if (!t) { app.toast(`${tk} is not installed`, 'warn'); return null; }
  const plan = modTrackPlan(m, tk);
  if (plan.why) { app.toast(plan.why, 'quiet'); return null; }
  const g = groupsFor(app);
  if (g.on && g.mod?.id === id) g.toggle(false);
  app.usage?.note?.('mods:track', { kind: m.kind, tracker: tk, seeds: plan.seeds.length, replace: !!replace });
  // paw-14ueq: the document's cuts only ('hand': protocol.js trackCuts), none when it has none: the sidecar's own cut detector would
  // prompt SAM again from the seed inside the range, on a cut the project does not have
  const scenes = tr.scenesMode === 'one' || !(app.doc.shots?.length > 1) ? 'one' : 'hand';
  const res = await tr.runTrack(t, plan.range, t.id === SAM ? { model: 'small' } : {}, plan.roi, [], { tag: 'mod', check: false, scenes, groups: plan.groups, name: `${modLabel(m.kind)} · ${trackerWord(t)}`,
    mod: { mod: id, seeds: plan.seeds, modGroups: plan.groups.map((q) => q.name) } });
  if (res.canceled) { app.toast('Modifier track canceled', 'quiet'); return null; }
  if (res.error || !res.run) { app.toast(`Modifier track failed: ${String(res.error || 'no run').split('\n')[0]}`, 'error'); return null; }
  const run = res.run;
  const now = modOf(app, id);
  if (now) {
    const src = sourcesOf(now, [run], null)[0];
    putMod(app, `Modifier: ${modLabel(now.kind)} tracked by its own run`, id, (e) => autoPulses(app, e, { ...e, src: { run: run.id, ...(src ? { ch: src.ch } : {}) } }));   // call 2: Auto pulses read it
  }
  // the re-tracked run is shelved, not discarded: an undo of that src step brings it back (paw-xwnl)
  if (replace && replace !== run.id && tr.run(replace)) tr.retire(replace, run.id);
  tr.select(run.id);
  const none = run.channels && sourcesOf(m, [run], null).length ? '' : ' (nothing in it times the modifier, so its own curve plays)';
  // paw-dv5b3: a shot baked before it: the depth waits for an Unbake, the curve plays meanwhile
  const at = modOf(app, id), r = at && { t0: at.t0, t1: at.t1 };
  if (measureOf(at, run) && !trackedOf(app).by.get(id)?.measured && tr.scenes.some((_, k) => tr.bakeState(k).pieces.some((p) => p.state === 'baked' && p.t0 < r.t1 && p.t1 > r.t0))) {
    app.toast(`${modLabel(m.kind)} tracked. The shot is baked, so its curve plays; unbake the shot to play the tracked depth`, 'info', { action: { label: 'Unbake', run: () => tr.unbake({ range: r }) } });
  } else if (fromScene != null) app.toast(`${modLabel(m.kind)} tracked from your painted frame at ${sec(fromScene)}${none}`, 'quiet', { timeout: 4000 });
  else app.toast(`${modLabel(m.kind)}: its own ${trackerWord(t)} run over ${((plan.range.end - plan.range.start) / 1000).toFixed(1)} s${none}`, 'ok');
  return run;
}

/** A correction of SAM run runId on the frame on screen: its modifier's seed entry there (made from the run's masks on
 *  that frame when there is none yet: one undo step), the Groups tool on it; T re-tracks the run with every seed. */
export function correctHere(app, runId) {
  const tr = trackingFor(app), run = tr.run(runId), m = run && modOf(app, run.mod);
  if (!m) { app.toast('Select a modifier\'s own run first', 'quiet'); return false; }
  const t = playheadFrameStart(app.player);
  if (t < m.t0 || t >= m.t1) { app.toast('The playhead is outside the modifier: correct a frame inside it', 'quiet'); return false; }
  let k = seedAt(m, t, Math.max(20, (app.player.frameMs || 33) * 0.75));
  if (k < 0) {
    const size = maskSize(tr.aspect), seed = seedsOf(m)[0], fm = app.player.frameMs || 1000 / 30;
    const groups = (seed?.groups || []).map((g) => { const poly = maskAt(run, t, g.name, fm); return poly ? { ...g, poly, mask: encodeMask(rasterPoly(poly, size)), t_ms: t, source: 'user' } : null; }).filter(Boolean);
    if (!groups.length) { app.toast('The run has no mask on this frame to start from: paint the part', 'info'); }
    k = seedsOf(m).length;
    if (groups.length) putMod(app, `Modifier: correct the mask at ${(t / 1000).toFixed(2)} s`, m.id, (e) => ({ ...e, seeds: [...seedsOf(e), { t_ms: t, groups }] }));
  }
  if (!openTool(app, modOf(app, m.id), k, run.tracker, null)) return false;
  groupsFor(app).mod = { ...groupsFor(app).mod, rerun: runId };
  app.toast('Correct the mask (brush, Shift erases, {tracking.groupsGrow} grows with SAM, Alt + wheel loosens), then {track.gridFrame} re-tracks the run from every seed', 'info');
  app.usage?.note?.('mods:correct', { kind: m.kind, seed: k });
  return true;
}

/** The T key while a modifier's seed is being painted (the Groups tool in its modifier mode): track it (a correction:
 *  re-track that run). -> true when it acted. */
export function modTrackKey(app) {
  const g = groupsFor(app);
  if (!g.on || !g.mod) return false;
  const { id, tracker, rerun } = g.mod;
  trackMod(app, id, tracker, { replace: rerun || null });
  return true;
}
