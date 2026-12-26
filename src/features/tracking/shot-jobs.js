// shot-jobs.js -- the tracking store's part for the jobs on shots: Detect, Describe, the loop search; what a long one brings waits while he has
// undone something (landHeld).
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { scenesRequest, loopRequest, describeRequest, describeAllRequest } from '../../lib/protocol.js';
import { setShots, newId } from '../timeline/state.svelte.js';
import { repeatsPending } from '../timeline/repeats.svelte.js';
import { searchTargets, searchLoop } from '../timeline/loop-search.js';
import { applyAutoActs, autoSections, deletedActs } from '../timeline/auto-acts.js';
import { markAutoLoops } from '../timeline/repeat-offers.svelte.js';
import { frameSnap } from '../timeline/scenes.js';
import { applyDetected } from '../timeline/shots.js';
import { shotsFromSaved, scenesFromSaved } from '../timeline/shotlist.js';
import { liveOf, liveSceneParams } from './live-action.js';
import { DRIFT_MS } from '../../lib/join.js';
import { TITLES, firstLine } from './jobs-store.js';
import { needsTagger, noTagger } from '../models/boot.js';

const DESCRIBE_TIMEOUT_S = 180;    // settings 'tracking.describeTimeoutS': describe with no progress this long fails (a busy GPU can hang it)

// ---- scenes ----
/** -> {scenes, media} | {error} | {canceled} (the panel ignores it; api.js hands it to other features). result: a scenes
 *  result made ahead for this video (the paint queue, features/queue): applied as it is, no sidecar job. */
export async function detectScenes(tr, { owner = '', result = null } = {}) {
  if (!tr.videoPath) return { error: 'Open a video first.' };
  // the panel refuses while anything runs; api callers queue behind other jobs and only wait out Describe all
  if (owner ? tr.batch : tr.locked) return { error: 'Busy: ' + (TITLES[tr.busy] || tr.busy || 'describing') + '.' };
  tr.error = '';
  const path = tr.videoPath;
  const r = result ? { result } : await tr.job('scenes', scenesRequest(path, { ...tr.sceneVals, ...liveSceneParams(liveOf(tr.app), tr.sceneParams) }), { owner });
  if (tr.path !== path) return { error: 'The video changed.' };
  if (r.canceled) return { canceled: true };
  if (r.error) { tr.error = 'Shot detection failed: ' + r.error; return { error: r.error }; }
  if (!r.result) return { error: 'No result.' };
  const list = shotsFromSaved(r.result.scenes);   // the hard cuts: a detected camera move is no cut, a blank keeps its kind
  const d = tr.app.doc, old = d.shots, clock = tr.app.player?.clock;   // the shots there keep their work: Detect's untouched cuts replaced, his kept (shots.js applyDetected); the marks stay
  // one undo step: the cuts on the real frames now (a frame-table video, as edgesToFrames would), the loop finds folded in
  const group = newId('det'), snap = clock?.kind === 'table' ? frameSnap(clock) : null;
  tr.app.transact('Detect shots', () => setShots(tr.app, applyDetected(old, list, { snap }), DRIFT_MS), { group, apart: true });   // paw-v5mu: a cut re-timed, never one taken away onto another; apart: never inside a drag he holds open
  tr.sceneUi = []; tr.shownBoxes = {};
  if (!owner && !liveOf(tr.app)) tr.searchLoops(group);   // paw-ef73.10: the loop search by itself, in the background (not for api callers)
  return { scenes: scenesFromSaved(r.result.scenes), media: r.result.media || null };   // api callers get what was detected
}
/** describe / loop results go into the document's scene; busy / error stay local. They are written outside history, so each
 *  stored state's shot with the same span gets them too (history.rebase): an undo and redo of Detect (the loop search folds into
 *  its step) keeps them. */
export function patchScene(tr, i, { describe, loop, ...ui }) {
  if (ui.error) ui.error = firstLine(ui.error);   // a traceback under it is no help on a shot
  if (Object.keys(ui).length) { const u = [...tr.sceneUi]; u[i] = { ...(u[i] || {}), ...ui }; tr.sceneUi = u; }
  const s = tr.scenes[i];
  if (s && (describe !== undefined || loop !== undefined)) {
    const add = { ...(describe !== undefined && { describe }), ...(loop !== undefined && { loop }) };
    const put = (v) => (Array.isArray(v) && v.some((x) => x.start_ms === s.start_ms && x.end_ms === s.end_ms) ? v.map((x) => (x.start_ms === s.start_ms && x.end_ms === s.end_ms ? { ...x, ...add } : x)) : v);
    tr.app.doc.shots = put(tr.scenes);
    tr.app.history?.rebase?.('shots', put);
  }
}
/** -> {result} | {error} | {canceled}. write false: the result is only returned (api.js), the document is
 *  left alone and the scene's busy / error badges are not touched. */
export async function sceneJob(tr, i, kind, { write = true, owner = '' } = {}) {
  const s = tr.scenes[i];
  if (!s) return { error: 'No shot ' + i + '.' };
  if (kind === 'describe' && !tr.describeParams) return { error: 'describe is not available: it needs an NVIDIA or AMD graphics card.' };
  const no = kind === 'describe' && (write ? needsTagger(tr.app) : noTagger(tr.app));
  if (no) return { error: no };
  const path = tr.videoPath, vals = kind === 'describe' ? tr.describeVals : tr.loopVals, at = redoIds(tr);
  if (write) tr.patchScene(i, { busy: kind, error: '' });
  const req = (kind === 'describe' ? describeRequest : loopRequest)(path, s.start_ms, s.end_ms, { ...vals });
  const r = await tr.job(kind, req, { owner, scene: i, range: { t0: s.start_ms, t1: s.end_ms }, timeoutMs: kind === 'describe' ? 1000 * (+tr.app.settings.get('tracking.describeTimeoutS', DESCRIBE_TIMEOUT_S) || DESCRIBE_TIMEOUT_S) : 0 });
  const out = r.canceled ? { canceled: true } : r.error ? { error: r.error } : { result: r.result };
  if (tr.path !== path) return { error: 'The shots changed.' };
  // the shot by its span (as describeAll's same(i)): any edit of it (a group painted) makes a new object; a cut moves its index
  const j = tr.scenes.findIndex((x) => x.start_ms === s.start_ms && x.end_ms === s.end_ms);
  if (write && j !== i && tr.sceneUi[i]?.busy === kind) tr.patchScene(i, { busy: '' });   // its badge (sceneUi is by index)
  if (j < 0) return { error: 'The shots changed.' };
  if (!write) return out;
  if (r.canceled) tr.patchScene(j, { busy: '' });
  else if (r.error) tr.patchScene(j, { busy: '', error: r.error });
  else { tr.patchScene(j, { busy: '', [kind]: r.result }); if (kind === 'describe') tr.describeActs([{ t0: s.start_ms, t1: s.end_ms }], at); }
  return out;
}
/** Describe's sections on the Actions row (auto-acts.js), one undo step: its untouched sections redone (scope: the shots just
 *  described, null: all), the owner's marks kept, the sections he deleted not laid again; Live action as it is now, the switch itself changes no action. at: the redo branch when the
 *  describe started; he undid since: they wait (_held), the tags are on the shots already. */
export function describeActs(tr, scope = null, at = null) {
  if (undoneSince(tr, at)) { tr._held.push({ at, land: () => tr.describeActs(scope) }); return; }
  const d = tr.app.doc, next = applyAutoActs(d.marks, d.shots, tr.app.durationMs || d.shots.at(-1)?.end_ms || 0, scope, deletedActs(d.cleared), !liveOf(tr.app));
  if (next) tr.app.transact('Describe: actions', () => { d.marks = next; }, { apart: true });
}
/** The redo branch, by entry id. */
function redoIds(tr) { return (tr.app.history?.entries || []).filter((e) => !e.applied).map((e) => e.id); }
/** Is a step there to redo that was not when `at` was read (he undid since)? */
function undoneSince(tr, at) { return !!at && redoIds(tr).some((id) => !at.includes(id)); }
/** Lands what waited, once nothing it would drop was undone since its job started (the history effect runs it). */
export function landHeld(tr) {
  const ready = tr._held.filter((h) => !undoneSince(tr, h.at));
  if (!ready.length) return;
  tr._held = tr._held.filter((h) => !ready.includes(h));
  for (const h of ready) h.land();
}
/** paw-ef73.10: the loop search in shot i; a find goes in the Loops row as an automatic, approximate loop (never over
 *  a loop already there). -> the loop added, or null. */
export async function searchLoopAt(tr, i, { group = null, at = null } = {}) {
  const s = tr.scenes[i], path = tr.videoPath;
  if (!s || !tr.loopParams.length) return null;
  const r = await tr.sceneJob(i, 'loop', { owner: 'loops' });
  if (r.canceled) return { canceled: true };
  if (!r.result || tr.path !== path) return null;
  const l = searchLoop(s, r.result, { minConfidence: +(tr.loopVals.loop_min_confidence ?? 0.5), id: newId('lp'), frameMs: tr.app.player.frameMs });
  if (undoneSince(tr, at)) return { canceled: true, held: l };   // he undid while it ran: laid when the search goes on (searchLoops)
  return layFind(tr, l, group, i);
}
function layFind(tr, l, group, i) {
  const app = tr.app;
  if (!l || app.doc.loops.some((x) => x.t0 < l.auto.end && l.t0 < Math.max(x.t1, x.tiledTo || 0, x.auto?.end || 0))) return null;
  app.transact('Loop found by the loop search', () => { app.doc.loops = [...app.doc.loops, l].sort((a, b) => a.t0 - b.t0); }, { group, apart: true });   // after Detect: in its step
  app.usage?.note?.('scenes:loopSearch', { shot: i, n: l.auto.n, conf: l.auto.confidence });
  return l;
}
/** After Detect scenes: once the repeated frames have marked their loops, the loop search in every shot they left
 *  without one (loop-search.js searchTargets), one shot at a time behind whatever else is queued (describe, a Track);
 *  Cancel / Esc stops the rest. Shots searched before (a result on the shot) or whose loop the owner removed are skipped.
 *  He undid while it ran: the rest waits (_held) for a redo or an edit, and goes on if the cuts are still the ones it searched. */
export async function searchLoops(tr, group = null) {
  const app = tr.app, path = tr.videoPath, at = redoIds(tr);
  if (!path || !tr.loopParams.length || tr.loopSearching) return;
  const cuts = () => tr.scenes.map((s) => s.start_ms + '-' + s.end_ms).join(), was = cuts();
  const hold = (find = null, i = -1) => { tr._held.push({ at, land: () => { if (cuts() !== was) return; layFind(tr, find, group, i); tr.searchLoops(group); } }); };
  tr.loopSearching = true;
  try {
    for (let k = 0; k < 600 && repeatsPending(app); k++) await new Promise((res) => setTimeout(res, 1000));
    if (tr.path !== path) return;
    if (undoneSince(tr, at)) return hold();
    markAutoLoops(app);
    let found = 0;
    for (const i of searchTargets(tr.scenes, app.doc.loops, app.doc.repeats?.off || [])) {
      if (tr.path !== path) return;
      if (undoneSince(tr, at)) return hold();
      const l = await tr.searchLoopAt(i, { group, at });
      if (l?.canceled) return 'held' in l ? hold(l.held, i) : undefined;
      if (l) found++;
    }
    if (found) app.toast(`${found} loop${found > 1 ? 's' : ''} found by the loop search (on their shots, approximate)`, 'quiet', { timeout: 6000 });
  } finally { tr.loopSearching = false; }
}
/** Describe every scene in one sidecar request (one model load, PROTOCOL v4.2 `ranges`): each scene's tags land as
 *  soon as it is done; Esc / Cancel stops the rest. A scene edited meanwhile (its range changed) is left alone. */
export async function describeAll(tr) {
  if (tr.locked || !tr.describeParams || !tr.scenes.length || needsTagger(tr.app)) return;
  const path = tr.videoPath, list = tr.scenes.map((s) => ({ start_ms: s.start_ms, end_ms: s.end_ms })), n = list.length, redo0 = redoIds(tr);
  const same = (i) => tr.path === path && tr.scenes[i]?.start_ms === list[i].start_ms && tr.scenes[i]?.end_ms === list[i].end_ms;
  const at = (i) => { tr.busyScene = i; tr.busyRange = { t0: list[i].start_ms, t1: list[i].end_ms }; };
  tr.stop = false; tr.batch = { done: 0, total: n };
  list.forEach((_, i) => { tr.app.usage?.note('tracking:describe', i); tr.patchScene(i, { busy: 'describe', error: '' }); });
  const r = await tr.job('describe', describeAllRequest(path, list.map((s) => [s.start_ms, s.end_ms]), { ...tr.describeVals }), {
    title: 'Describing shots', scene: 0, range: { t0: list[0].start_ms, t1: list[0].end_ms }, spans: list,
    timeoutMs: 1000 * (+tr.app.settings.get('tracking.describeTimeoutS', DESCRIBE_TIMEOUT_S) || DESCRIBE_TIMEOUT_S),
    onEvent: (e) => {
      if (!Number.isInteger(e.range) || e.range < 0 || e.range >= n) return;
      if (e.type === 'progress' && e.range !== tr.busyScene) { at(e.range); tr.batch = { done: e.range, total: n }; }
      if (e.type !== 'described') return;
      const { type, range: i, error, ...res } = e;
      if (same(i)) tr.patchScene(i, error ? { busy: '', error } : { busy: '', describe: res });
      tr.batch = { done: i + 1, total: n };
    },
  });
  for (let i = 0; i < n; i++) if (tr.sceneUi[i]?.busy === 'describe') tr.patchScene(i, r.error && !r.canceled && same(i) ? { busy: '', error: r.error } : { busy: '' });
  tr.batch = null;
  if (tr.path !== path) return;
  tr.describeActs(null, redo0);   // what was described, canceled or not
  if (!r.canceled && !r.error && !autoSections(tr.app.doc.shots).length) tr.app.toast('Describe recognized no action. Add the actions by hand.', 'quiet');
}
