// track-adds.svelte.js -- the tracking store's part for groups painted later on an already tracked shot (lib/runs-add.js: tracked alone and
// put into the run there, one undo step), and Track tagged scenes: the plan (lib/track-plan.js) and its runs one by one.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { gridOf, frameAt, playheadFrameStart } from '../../lib/lane.js';
import { trackRequest, trackCuts, throughCuts } from '../../lib/protocol.js';
import { sceneAt, linkFor } from '../../lib/runs.js';
import { stitchPoints, defaultSignal } from '../../lib/runs-channel.js';
import { timelineOf } from '../timeline/state.svelte.js';
import { shownDone } from '../../lib/progress.js';
import { shotView, shotSkip } from '../timeline/read.js';
import { planTracks, planSummary } from '../../lib/track-plan.js';
import { lowMotion } from './motion.js';
import { deriveOf, deriveClean, withDerive } from '../../lib/rederive.js';
import { fusionGroups } from '../../lib/fusion.js';
import { paintedOf, trueLevels } from '../../lib/flow-timing.js';
import { partLabel, trackGroups, ignoreRegions } from './groups.js';
import { SAM, rivalsOf } from './roi-part.js';
import { rangeAt } from '../../lib/run-ranges.js';
import { cleanMicroOpts } from '../../app/settings.svelte.js';
import { clickRange } from '../timeline/selection.js';
import { newForRun, mergeAdded, restitch as restitchPoints, seedKey, seedFps, seedFixes, hasDepth, runSeedList, addDiff, applyDiff, addParams } from '../../lib/runs-add.js';
import { deriveAxes } from './axes-derive.js';
import { FLOW_ID } from './flow-pass.js';
import { recompose, putLink, linkIdx } from './signal-store.js';
import { keepDirection } from './direction-store.js';
import { watchTrack, rangeTags } from './track-store.svelte.js';

// ---- paw-o74b: groups painted later on an already tracked shot ("the second seed", lib/runs-add.js) ----
/** Runs parts can be added to (paw-oqwb3: any run of his with stored frames and scenes: a Track, a Track ROI run, a Flow pass;
 *  this session's or the .pawruns'), never restored, tagged, a modifier's, the reference or a derived one. */
export function addable(tr) {
  return tr.runs.filter((r) => !r.restored && !r.tag && !r.mod && !r.ref && !r.derived && r.frames?.t?.length && r.scenes?.length);
}
/** The run a group seeded at t goes into: the one PLAYING there (runRanges), covering t; none plays there: null (a new run).
 *  Never by range alone: a Flow pass spans the video, a split or partly replaced run keeps its range, the selection follows every add. */
export function runAt(tr, t, list) {
  const pl = rangeAt(tr.runRanges, t), r = pl && list.find((x) => x.id === pl.run);
  return r && t >= r.range.start && t < r.range.end ? r : null;
}
/** Run r and the other halves of its split (doc.runCuts): one track cut in pieces, so a part tracked for one is every half's; what each
 *  plays of it (source, direction, fusion) stays its own. */
export function halvesOf(tr, r) {
  const of = tr.cutOf(r.id)?.of;
  return of == null ? [r] : [r, ...addable(tr).filter((x) => x.id !== r.id && tr.cutOf(x.id)?.of === of)];
}
/**
 * span.spans (picked shots, selection.js trackSpan): over those only, never what lies between.
 * What Track over span adds instead of a new run: {items: [{run, groups, redo}], n} when the runs covering every group's frame
 * (never a Flow pass) cover span; else null (Track makes a new run, as before). Points trackers only. Per run: the groups new for it (lib/runs-add.js
 * newForRun) and, tracked again (redo: names), a part repainted since (all of its paintings in that run scene) or one whose
 * depth is on (his flag, or paw-xlse7 the key-part default) with no depth pass in the run and no seed sent with it (paw-elw91). n = 0: nothing new or changed.
 * params: what a Track would send (track(): the panel's, the internal plan's and its `over`, withAxis), compared with the receiving
 * runs' params: other ones -> null (a re-track, as before). redo entries: `name@k` (k: the run scene).
 */
export function addPlan(tr, span = tr.span, tracker = tr.tracker, params = null) {
  if (!tracker?.params?.some((x) => x.key === 'sem_groups')) return null;
  // a Flow pass takes no parts from T: T over it makes a new points run (the owner 2026-12-17); Track ROI still adds to it
  const spans = span.spans || [span], groups = spans.flatMap((x) => trackGroups(tr._committed(), x.t0, x.t1)), list = addable(tr).filter((r) => r.tracker !== FLOW_ID);
  if (!groups.length || !list.length) return null;
  // the halves of a split run are one receiver: the half it plays in, or the one that lacks the part (a part tracked again: one call for them all, on the first)
  const home = new Map(), by = new Map(), at = groups.map((g) => {
    const r = runAt(tr, g.t_ms, list), of = r && (tr.cutOf(r.id)?.of ?? r.id);
    if (!r) return null;
    if (!home.has(of)) home.set(of, r);
    return halvesOf(tr, r).find((x) => newForRun([g], x).fresh.length) ?? home.get(of);
  });
  if (at.some((r) => !r)) return null;
  const item = (r) => { if (!by.has(r.id)) by.set(r.id, { run: r, groups: [], redo: [] }); return by.get(r.id); };
  groups.forEach((g, i) => {
    const r = at[i], st = newForRun([g], r);
    // paw-elw91 + paw-xlse7: depth on (his flag or the key-part default: trackGroups sends `depth` / `shaft`) and never measured in this run
    const on = (g.depth || g.shaft) && !hasDepth(r, g.name, g.t_ms) && !runSeedList(r).some((s) => s.d && s.name === g.name && Math.abs(s.t_ms - g.t_ms) <= 1);
    if (st.changed.length || (!st.fresh.length && on)) {
      const it = item(r), k = sceneAt(r.scenes, g.t_ms);
      if (!it.redo.includes(`${g.name}@${k}`)) it.redo.push(`${g.name}@${k}`);
      for (const o of groups) if (o.name === g.name && at[groups.indexOf(o)] === r && sceneAt(r.scenes, o.t_ms) === k && !it.groups.includes(o)) it.groups.push(o);
    } else if (st.fresh.length && !item(r).groups.includes(g)) item(r).groups.push(g);
  });
  const tol = 3 * (tr.app.player.frameMs || 1000 / 30), byStart = [...list].sort((a, b) => a.range.start - b.range.start);
  for (const x of spans) {
    let cur = x.t0;
    for (const r of byStart) if (r.range.end > x.t0 && r.range.start < x.t1 && r.range.start <= cur + tol) cur = Math.max(cur, r.range.end);
    if (cur < x.t1 - tol) return null;
  }
  // a run of this tracker tracked with other params / axis, or over cuts the document no longer has: Track re-tracks, as before
  const now = params || tr.withAxis(tracker, $state.snapshot(tr.paramsBy[tracker.id] || {})), val = (o, p) => JSON.stringify(o?.[p.key] ?? p.default ?? null);
  const cutsIn = (ts, a, b) => ts.filter((t) => t > a + tol && t < b - tol).sort((x, y) => x - y);
  const sameCuts = (x, y) => x.length === y.length && x.every((t, i) => Math.abs(t - y[i]) <= tol);
  const stale = (r) => {
    if (tracker.params.some((p) => val(now, p) !== val(r.params, p))) return true;
    return spans.some((x) => {
      const a = Math.max(x.t0, r.range.start), b = Math.min(x.t1, r.range.end), doc = b > a ? trackCuts(tr.scenesMode, tr.scenes, a, b) : null;
      return !!doc && !sameCuts(cutsIn(doc.map((c) => c.t_ms), a, b), cutsIn((r.takes || (r.scenes || []).map((s) => s.start_ms)).slice(1), a, b));
    });
  };
  if ([...new Set(at)].some((r) => r.tracker === tracker.id && stale(r))) return null;   // only the runs that would receive
  const items = [...by.values()].filter((x) => x.groups.length);
  return { items, n: items.reduce((s, x) => s + x.groups.length, 0) };
}
/** Track only the new or changed groups (addPlan) and merge them into their runs; a failed or canceled add leaves its run as it was.
 *  tracker: the one they are tracked with (T: the grid's; Track ROI: SAM); roi / params: its request's (default: the run's).
 *  paw-oqwb3: what it changed is ONE undo step (doc.runAdds). -> true, or nothing when it was stopped. */
export async function trackAdded(tr, plan, tracker = null, { roi = null, params = null, span = null } = {}) {
  const app = tr.app;
  tr.error = ''; tr.notice = '';
  app.usage?.note('tracking:trackAdded', { runs: plan.items.length, groups: plan.n, tracker: tracker?.id });
  const names = [], fails = [], again = [], before = new Map();
  let last = null, stopped = false;
  for (const it of plan.items) {
    const r0 = tr.run(it.run.id) || it.run;
    const r = await addGroups(tr, r0, it.groups, { tracker, roi, params, redo: it.redo || [], pre: before, span });
    if (r.moved) return;
    names.push(...(r.added || [])); again.push(...(r.again || []));
    if (r.added?.length) last = r.run;
    if (r.failed) fails.push(r.failed);
    if (r.canceled) { stopped = true; break; }
  }
  addStep(tr, before, names);
  noteSeeds(tr);   // what it tracked counts as there (an erase next drops it)
  if (last) tr.selectedId = last.id;
  const re = new Set(again.map((a) => a.name)), grid = gridOf(app.player);
  const what = [...new Set(names)].map((n) => (re.has(n) ? `${partLabel(n)} (re-anchored at frame ${again.filter((a) => a.name === n).map((a) => frameAt(a.t_ms, grid)).join(', ')}: one part, stitched)` : partLabel(n))).join(', ');
  tr.notice = names.length ? `Added ${what} to ${last ? halvesOf(tr, last).map((r) => tr.titleOf(r)).sort().join(' and ') : 'the run'}: tracked from ${names.length === 1 ? 'its' : 'their'} own frame both ways, the rest of the run unchanged${stopped ? ' · stopped' : ''}.` : stopped ? 'Track canceled: the run is as it was.' : '';
  if (fails.length) tr.error = 'Adding the groups failed: ' + fails.join('; ') + (names.length ? ' (the rest was added)' : ' (the run is as it was)');
  if (names.length) app.toast(tr.notice, 'ok');
  return !stopped || undefined;
}
function addStep(tr, before, names) {
  const runs = [];
  for (const [id, b] of before) {   // b: the run at its first merge (after the sidecar call: what he did meanwhile is not the add's), the links before its link step
    const a = tr.run(id), diff = a && a !== b.run ? addDiff(b.run, a) : null, ls = b.links || tr.links;
    const added = tr.links.filter((l) => !ls.includes(l)), removed = ls.filter((l) => !tr.links.includes(l));
    if (diff || added.length || removed.length) runs.push({ id, diff, added, removed });
  }
  if (!runs.length) return;
  const key = `add${++tr._addSeq}`, doc = tr.app.doc;
  tr._adds.set(key, { path: tr.videoPath, runs });
  tr._addsOn.add(key);
  const what = [...new Set(names)].map((n) => partLabel(n)).join(', ') || 'parts';
  tr.app.transact(`Add ${what} to ${runs.length === 1 ? tr.titleOf(tr.run(runs[0].id)) : 'the runs'}`, () => { doc.runAdds = [...(doc.runAdds || []), key]; }, { apart: true });
}
/** The runs as doc.runAdds says (an undo takes an add back, a redo puts it in again). Runs on every change of it (the effect above). */
export function syncAdds(tr) {
  const want = new Set(tr.app.doc.runAdds || []), keys = [...tr._adds.keys()];
  const flip = (key, side) => {
    const e = tr._adds.get(key), on = side === 'after';
    if (e.path !== tr.videoPath || !e.runs.some((x) => tr.run(x.id))) return;   // not applied: stays as it was (_addsOn too)
    if (on) tr._addsOn.add(key); else tr._addsOn.delete(key);
    for (const x of e.runs) {
      const r = tr.run(x.id);
      if (!r) continue;
      if (x.diff) tr.patchRun(x.id, applyDiff(r, x.diff, on ? 1 : 0));
      // only the links the add made or replaced; a shot linked elsewhere since keeps its link
      const drop = on ? x.removed : x.added, put = on ? x.added : x.removed;
      if (drop.length || put.length) {
        const kept = tr.links.filter((l) => !drop.includes(l));
        tr.links = [...kept, ...put.filter((l) => !kept.includes(l) && linkFor(kept, { start_ms: l.t0, end_ms: l.t1 }) < 0)].sort((a, b) => a.t0 - b.t0);
      }
      recompose(tr, x.id);
      deriveAxes(tr.app, tr, [x.id]);
    }
    tr.app.history?.markDirty?.();
  };
  let moved = false;
  for (const key of [...keys].reverse()) if (tr._addsOn.has(key) && !want.has(key)) { flip(key, 'before'); moved = true; }
  for (const key of keys) if (!tr._addsOn.has(key) && want.has(key)) { flip(key, 'after'); moved = true; }
  if (moved) tr.restitchSeeds();   // a history jump over an add and a later erase: the seeds as the document has them now
}
/** paw-o74b.1: the seeds the document has in run's range (seedKey): what its multi-seed parts are stitched from. */
function activeSeeds(tr) { return new Set(trackGroups(tr._committed(), -Infinity, Infinity).flatMap((g) => seedFps(g).map((fp) => seedKey(g.name, g.t_ms, fp)))); }   // paw-oqwb3: the whole document's (a split half's seeds lie outside its range); seedFps: either outline (altPoly)
/** The composed runs re-stitched from their points0 where the action runs changed them (only where the points change: opening
 *  a project must not dirty it). Never a run rebuilt from its ghost: its points0 lack the document's derives, its points are the
 *  ghost's saved script (runFromGhost; rederive never recomposes one for a derive either). -> how many changed. */
export function restitch(tr) {
  let n = 0;
  for (const r of tr.runs) if (r.lane && r.points0 && !r.restored) {
    const s = stitchPoints(r.points0, r, tr.links, tr.channelFit, { T: tr.app.doc.timeline, clean: cleanMicroOpts(tr.app.settings) });
    if (s.points.at.length !== r.points.at.length || s.points.at.some((t, k) => t !== r.points.at[k] || s.points.pos[k] !== r.points.pos[k])) { n++; tr.applyRunPatch(r, { points0: r.points0 }); }
  }
  return n;
}
export function noteSeeds(tr, act = activeSeeds(tr)) {
  if (tr._seedsPath !== tr.videoPath) { tr._seedsWas = null; tr._seedsPath = tr.videoPath; }
  tr._seedsWas = tr._seedsWas ? new Set([...tr._seedsWas, ...act]) : new Set(act);
}
export function restitchSeeds(tr) {
  const fm = tr.app.player.frameMs || 1000 / 30, rs = tr.runs.filter((r) => !r.restored && r.groupSeeds?.length);
  if (!rs.length) return;
  const was = tr._seedsPath === tr.videoPath ? tr._seedsWas : null, act = activeSeeds(tr);
  noteSeeds(tr, act);
  for (const r of rs) {   // paw-oqwb3: a part's only painting erased: its channels go too
    const p = restitchPoints(r, act, { aspect: tr.aspect, frameMs: fm, was });
    if (!p) continue;
    tr.patchRun(r.id, p);
    recompose(tr, r.id);
    deriveAxes(tr.app, tr, [r.id]);
    tr.app.usage?.note('tracking:restitch', { run: r.id });
  }
}
/** The stretches (spans [[a, b]]) new parts were tracked in, that had nothing to fuse and can now (two parts): their shots get Smart stroke on,
 *  as a new run's do on arrival (track-store.svelte.js arrive), where he set neither that nor a source: else they go on playing flow's timing. Folded into
 *  every state the history holds; with the parts undone it does nothing. */
function fuseAdded(tr, run0, run, spans) {
  if (tr.app.settings.get('tracking.smartStroke') === false || trueLevels(run)) return;
  const two = (r, [a, b]) => fusionGroups(r).filter((g) => { const c = r.channels[g.key + '_x']; return c.v.some((y, j) => y === y && c.t[j] >= a && c.t[j] < b); }).length >= 2;
  spans = spans.filter((x) => !two(run0, x) && two(run, x));
  if (!spans.length) return;
  const seen = new Map(), once = (x, f) => { if (!seen.has(x)) seen.set(x, f(x)); return seen.get(x); };   // the states share their lists and shots: they still do
  const shot = (s) => {
    const m = (s.start_ms + s.end_ms) / 2, d = deriveClean(deriveOf(s, run.id));
    return typeof d?.smart === 'boolean' || d?.source || !spans.some(([a, b]) => m >= a && m < b) ? s : withDerive(s, run.id, deriveClean({ ...d, smart: true, match: true }));
  };
  const on = (v) => (Array.isArray(v) ? once(v, () => { const l = v.map((s) => once(s, shot)); return l.some((s, i) => s !== v[i]) ? l : v; }) : v);
  tr.app.doc.shots = on(tr.scenes);
  tr.app.history?.rebase?.('shots', on);
}
const THIN = 0.2;   // a part seen in less of its shot than this is said
/** Track groups (one sidecar call per run scene and seed frame: v4.45 groups_only over that run scene) and merge each into
 *  run (lib/runs-add.js mergeAdded; a part the run has: another seed, stitched). -> {run, added: [names], again: [names
 *  re-anchored], failed, canceled} | {moved}. */
export async function addGroups(tr, run0, groups, { owner = '', tracker = null, roi = null, params = null, redo = [], pre = null, span = null } = {}) {
  const app = tr.app, path = tr.videoPath, t = tracker || tr.trackers.find((x) => x.id === run0.tracker), fm = app.player.frameMs || 1000 / 30;
  // paw-oqwb3: a part tracked again is replaced by its first call in each take (a document shot: a call tracks its take); its other
  // seeds there join it after. span: Track ROI's picked range (the calls and what they replace stay inside it)
  const done = new Set(), takeAt = (t) => sceneAt(tr.scenes, t);
  const home = playheadFrameStart(app.player);   // the calls show the frames they track; the playhead comes back after (as a full Track's does)
  if (!t) return { run: run0, added: [], failed: `${run0.tracker} is not installed` };
  const by = new Map();
  for (const g of [...groups].sort((a, b) => a.t_ms - b.t_ms)) {   // in time order: a part's seeds join it one by one
    const k = sceneAt(run0.scenes || [], g.t_ms), key = `${k}:${Math.round(g.t_ms)}`;
    if (!by.has(key)) by.set(key, { k, t_ms: Math.round(g.t_ms), groups: [] });
    by.get(key).groups.push(g);
  }
  let run = run0, failed = '', canceled = false;
  const added = [], again = [], thin = [], lost = new Set(), spans = [], into = new Map([[run0.id, run0]]);   // into: the runs it went into, as they were
  for (const b of by.values()) {
    const sc = run.scenes, a = Math.round(Math.max(run.range.start, sc[b.k]?.start_ms ?? run.range.start, span?.start ?? -Infinity)), e = Math.round(Math.min(run.range.end, b.k + 1 < sc.length ? sc[b.k + 1].start_ms : run.range.end, span?.end ?? Infinity));
    if (!(b.t_ms >= a && b.t_ms < e)) { failed = `${b.groups.map((g) => g.name).join(', ')}: their frame is outside the run`; continue; }
    const inRange = trackGroups(tr._committed(), a, e), rd = b.groups.filter((g) => redo.includes(`${g.name}@${b.k}`) && !done.has(`${g.name}@${takeAt(b.t_ms)}`)).map((g) => g.name);
    rd.forEach((nm) => done.add(`${nm}@${takeAt(b.t_ms)}`));
    // paw-oqwb3 (paw-elw91): a part with its depth / shaft pass takes the parts painted with it along (the pass' receiving region), not merged
    // a points tracker only (sem_groups): SAM tracks every group it is sent as an object of its own (3.6x the time on the real
    // check for _in MAE 0.057 vs 0.060), its pass reads no receiver; TAPNext's depth pass needs them (without, it stops where the part goes in)
    const ctx = t.params?.some((p) => p.key === 'sem_groups') && b.groups.some((g) => g.depth || g.shaft) ? inRange.filter((o) => Math.abs(o.t_ms - b.t_ms) <= 1 && !b.groups.some((g) => g.name === o.name)).map(({ shaft: _s, depth: _d, key: _k, knot: _n, fixes: _f, ...o }) => o) : [];   // eslint-disable-line no-unused-vars -- context only: no pass of its own
    const sent = [...seedFixes(b.groups, inRange), ...ctx];   // paw-o23z: the part's other seed paintings
    const watch = watchTrack(tr, { groups: sent }), { frames } = watch.live;
    app.usage?.note('tracking:addStart', { run: run.id, tracker: t.id, t_ms: b.t_ms, groups: b.groups.map((g) => g.name).join(','), t0: a, t1: e, ...(rd.length ? { redo: rd.join(',') } : {}), ...(ctx.length ? { ctx: ctx.length } : {}) });
    const r = await tr.job('track', trackRequest({ video: path, tracker: t.id, start_ms: a, end_ms: e, roi: roi ? { ...roi, t_ms: b.t_ms } : { kind: 'box', x: 0, y: 0, w: 1, h: 1, t_ms: b.t_ms }, params: params ?? addParams(t, run, tr.withAxis(t, $state.snapshot(tr.paramsBy[t.id] || {}))), tags: rangeTags(tr, { start: a, end: e }), xray: tr.xraySpans({ start: a, end: e }),
      cuts: throughCuts(trackCuts('document', tr.scenes, a, e)), groups: t.id === SAM || sent.some((g) => g.shaft || g.depth) ? [...sent, ...rivalsOf(t.id === SAM ? inRange : [], b.groups, b.t_ms, ignoreRegions(tr._committed(), a, e))] : sent, groups_only: true }), {
      owner, range: { t0: a, t1: e },
      onEvent: (e) => { if (tr.path === path) watch.event(e); },
      onFrames: (batch) => { if (tr.path === path) watch.frames(batch); },
    });
    tr.live = null;
    if (tr.path !== path) return { moved: true };
    if (r.canceled) { canceled = true; break; }   // what merged so far is finished below (recompose, dirty)
    if (r.error) { failed = String(r.error).split(/\r?\n/)[0]; break; }
    if (!tr.run(run.id)) { canceled = true; break; }   // removed meanwhile: nothing to add to (Ctrl+Z brings it back as it was)
    const cur = tr.run(run.id), tk = tr.scenes[takeAt(b.t_ms)], take = tk ? [Math.max(tk.start_ms, span?.start ?? -Infinity), Math.min(tk.end_ms, span?.end ?? Infinity)] : span ? [span.start, span.end] : null;
    const m = mergeAdded(cur, { result: r.result, frames, groups: b.groups, t_ms: b.t_ms, frameMs: fm, aspect: tr.aspect, active: activeSeeds(tr), take, redo: rd, ctx });
    for (const nm of m.empty || []) { lost.add(`${partLabel(nm)} was not found in this shot, so ${rd.includes(nm) ? 'its last track stays' : 'it was not added'}`); done.delete(`${nm}@${takeAt(b.t_ms)}`); }
    if (m.error && m.empty) continue;
    if (m.error) { failed = m.error; break; }
    if (pre && !pre.has(run.id)) pre.set(run.id, { run: cur, links: null });   // paw-oqwb3: the undo step's "before" (addDiff)
    const size = (r, patch) => ({ ...patch, lowMotion: lowMotion({ ...r, ...patch }, app.doc.media || {}) });   // a part that moves, painted into a run that read as still
    tr.patchRun(run.id, size(cur, Array.isArray(cur.painted) ? { ...m.patch, painted: paintedOf(b.groups, cur.painted, m.chans) } : m.patch));   // the channels it wrote, per group (a run-wide channel can hold a proposal's same name)
    run = tr.run(run.id);
    for (const h of halvesOf(tr, run).slice(1)) {   // the split's other halves: the same track
      if (!rd.length && !newForRun(b.groups, h).fresh.length) continue;   // (it has them)
      const o = mergeAdded(h, { result: r.result, frames, groups: b.groups, t_ms: b.t_ms, frameMs: fm, aspect: tr.aspect, active: activeSeeds(tr), take, redo: rd, ctx });
      if (o.error) { failed = o.error; continue; }
      if (pre && !pre.has(h.id)) pre.set(h.id, { run: h, links: null });
      if (!into.has(h.id)) into.set(h.id, h);
      tr.patchRun(h.id, size(h, Array.isArray(h.painted) ? { ...o.patch, painted: paintedOf(b.groups, h.painted, o.chans) } : o.patch));
    }
    spans.push([a, e]);
    added.push(...m.names); thin.push(...m.names.filter((nm) => m.share[nm] < THIN).map((nm) => `${partLabel(nm)} was seen in ${Math.max(1, Math.round(100 * m.share[nm]))} % of the shot`)); again.push(...(m.seeds || []).map((nm) => ({ name: nm, t_ms: b.t_ms })));
    app.usage?.note('tracking:addEnd', { run: run.id, added: m.names.join(','), span: m.span, ...(m.seeds?.length ? { seeds: m.seeds.join(',') } : {}) });
  }
  if (tr.path === path && !app.player.playing) app.player.seek(home);
  if (lost.size) app.toast(`${[...lost].join('. ')}. Paint it on a frame where it shows well, then press {track.gridFrame}`, 'warn', { timeout: 12000 });
  if (thin.length) app.toast(`${thin.join('. ')}. Paint it on a frame where it shows well too, then press {track.gridFrame}`, 'warn', { timeout: 12000 });   // else the run says it has the part, and the pad has next to nothing to mix (owner 2026-12-26)
  for (const id of into.keys()) if (pre?.has(id)) pre.get(id).links = tr.links;   // the links before the step below (the step's undo restores only what it changed)
  const main = run.id;
  if (added.length) for (const [id, run0] of into) {
    run = tr.run(id);
    if (!run) continue;
    // paw-oqwb3: a Flow pass with parts plays as a grid Track does: its own points are its flow timing (lib/flow-timing.js), the
    // parts sign it where Track keeps them, Smart stroke fuses them
    if (run.tracker === FLOW_ID && !run.flow?.length) { const p = run.points0Primary || run.points0; tr.patchRun(run.id, { flow: Array.from(p.at, (t, j) => [t, p.pos[j]]) }); run = tr.run(run.id); }
    fuseAdded(tr, run0, run, spans);
    // a shot still on the run's old default signal takes the new default (fused once two painted parts have data there); paw-oqwb3:
    // a shot of it with no link yet too (a Flow pass' shot: its parts make it a fused one), never one another run is linked to
    const T = tr._committed();
    tr.scenes.forEach((s, i) => {
      if (s.end_ms <= run.range.start || s.start_ms >= run.range.end || shotSkip(T, i, run.range.start, run.range.end)) return;
      const l = tr.links[linkIdx(tr, i, run.id)];
      if (l ? l.run !== run.id : !!deriveOf(s, run.id)?.source) return;   // his source pick stays his
      const was = defaultSignal(s, run0, s.start_ms, s.end_ms) || 'primary', now = defaultSignal(s, run, s.start_ms, s.end_ms) || 'primary';
      if ((l ? l.channel : run.channel || 'primary') === was && now !== was) putLink(tr, i, run.id, now);
    });
    const was = tr.run(run.id);   // as it played without the part (its F during the call included)
    recompose(tr, run.id);
    keepDirection(tr, run.id, [{ run: was, stretches: tr.flipsOf(was) }]);   // the part can turn over what plays (a second healthy part signs flow's timing)
    deriveAxes(app, tr, [run.id]);   // paw-2pcf
    app.history?.markDirty?.();
  }
  run = tr.run(main) || run;
  return { run, added, again, failed, canceled };
}
// ---- Track tagged scenes (lib/track-plan.js) ----
/** The plan over the whole video (or `range`), from the timeline (lib/track-plan.js planTracks: its action runs) and the panel's tracker,
 *  params and ROI (pending, else a part painted on an internal view). */
export function plan(tr, { force = false, range = { t0: 0, t1: tr.app.durationMs }, panelOnly = false, only = null, trackerId = '' } = {}) {
  const id = trackerId || tr.userTrackerId, T = timelineOf(tr.app);
  const runs = tr.ghosts.filter((g) => g.source?.kind === 'tracker' && g.source.range).map((g) => ({ id: g.id, t0: g.source.range.t0, t1: g.source.range.t1, tag: g.source.tag }));
  // paw-x8we: no box is drawn any more: the bounds of a part painted on an internal view stand in for it there (only there: elsewhere
  // a plan with no box still takes the whole-frame grid, as before)
  const iv = T.shots.filter((s, i) => shotView(T, i) === 'internal' && s.end_ms > range.t0 && s.start_ms < range.t1);
  const part = tr.roi ? null : iv.map((s) => tr.partRoiIn(s.start_ms, s.end_ms)).find(Boolean) || null;
  return planTracks(T, { runs, links: tr.links, roi: tr.roi || part, trackerId: id, params: tr.paramsBy[id] || {}, trackers: tr.trackers,
    range, force, panelOnly, only,
    grid: { points: Math.round(+tr.app.settings.get('tracking.gridPoints', 512)) || 512 } });   // no box: the whole-frame grid, never "needs a box"
}
/** Track exactly these shots (a selection that is not one unbroken run, paw-k2u): the plan over them, re-tracked
 *  (force), each scene's shots inheriting its groups as Track tagged scenes does. -> runPlan's result | null. */
export async function trackShots(tr, shots) {
  const items = tr.plan({ force: true, only: shots }).filter((x) => x.action === 'track');
  tr.app.usage?.note('tracking:trackShots', { shots: shots.length, items: items.length });
  if (!items.length) { tr.app.toast('Nothing to track in the selection (cutaway, blank, filled or generated shots only)', 'quiet'); return null; }
  return runPlan(tr, items, { title: `Track ${shots.length} selected shots`, pick: true });
}
export function openPlan(tr) {
  tr.ensureListed(); tr.planOpen = true;
  try {
    const items = tr.plan(), by = {};
    for (const x of items) by[x.action] = (by[x.action] || 0) + 1;
    tr.app.usage?.note('tracking:planOpen', { ...by, skipped: items.filter((x) => x.action !== 'track').map((x) => `${x.action}: ${x.reason || x.label || ''}`.slice(0, 80)).slice(0, 12).join(' | ') });
  } catch { /* the log never blocks the plan */ }
}
/** A needs-roi row's "Go there": Track mode, range = its first scene still to do, playhead on its middle frame, the
 *  tracker panel shown (an internal view picks SAM by itself there: paint the inserted part, its bounds are the box). */
export function goToItem(tr, it) {
  const app = tr.app, i = it.sceneIdx.find((k) => tr.scenes[k]?.start_ms <= it.seekMs && tr.scenes[k].end_ms > it.seekMs) ?? it.sceneIdx[0];
  tr.planOpen = false;
  app.setMode?.('track');
  if (tr.scenes[i]) clickRange(app, tr.scenes[i].start_ms, tr.scenes[i].end_ms);   // paw-suvv9: Track's, not the point keys'
  app.player.pause(); app.player.seek(it.seekMs);
  app.showPanel?.('tracking');
  app.toast(`${it.label}: ${it.reason}, then ${app.commands?.keysFor?.('track.plan')?.[0] || 'Track every action'} again`, 'info');
}
/** Run the plan's `track` items one by one (one request per segment, queued on the job chain; the resident sidecar
 *  keeps the model loaded), one status-bar task. Each run is linked to its scenes (with the camera default signal),
 *  so the bridges, the done check and the scene selection see it. Cancel once: stop after the running segment;
 *  twice: kill it. A failed segment stops the batch (its toast says why); finished runs are kept.
 *  replace: an earlier run of the same kind goes where one lands, as with T; all of them are one undo step.
 *  -> {made: runs, total: segments, stopped, failed} | null (nothing to run, or a batch already runs). */
export async function runPlan(tr, items, { title = 'Track every action', pick = false, replace = false } = {}) {
  const work = items.filter((x) => x.action === 'track').flatMap((it) => it.segments.map((seg) => ({ it, seg })));
  if (!work.length || tr.planBusy || !tr.videoPath) return null;
  const app = tr.app, path = tr.videoPath, made = [], n = work.length;
  let stopped = false, failed = '';
  tr.planBusy = { stop: false, k: 0, n, title };
  const step = `retrack from ${tr.nextRunNumber()}`;
  const tk = app.task(title, { cancel: () => tr.cancel() });
  try {
    for (let k = 0; k < n; k++) {
      if (tr.planBusy.stop || tr.path !== path) { stopped = true; break; }
      const { it, seg } = work[k], t = tr.trackers.find((x) => x.id === it.tracker);
      if (!t) { failed = `${it.tracker || 'no tracker'} is not installed`; break; }
      tr.planBusy = { ...tr.planBusy, k };
      const head = `${title} · ${n > 1 ? `track ${k + 1}/${n} · ` : ''}${it.label}`;
      tk.label(head); tk.update(0, 0);
      const params = tr.withAxis(t, { ...$state.snapshot(tr.paramsBy[t.id] || {}), ...it.params });
      const r = await tr.runTrack(t, { start: seg[0], end: seg[1] }, params, t.roi === 'none' ? null : it.roi, tr.spansFor(seg[0], seg[1]), {
        scenes: tr.scenesMode, name: it.name, task: false, quiet: true, pick, replace, step,
        onEvent: (e) => { if (e.type === 'progress') tk.update(shownDone(e.done, e.total, tr.progress.late), e.total); if (e.type === 'progress' || e.type === 'result') tk.label(`${head} · ${tr.progressLabel}`); },
      });
      if (r.moved || r.canceled) { stopped = true; break; }
      if (r.error) { failed = r.error; break; }
      linkPlanned(tr, r.run);
      made.push(r.run);
    }
  } finally { tk.end(); tr.planBusy = null; }
  if (tr.roi && made.length && work.some((w) => w.it.roi === tr.roi)) tr.roi = null;   // the box belongs to its run now
  return { made, total: n, stopped, failed };
}
/** The dialog's Run: the plan, then a toast with what is left; the dialog comes back while scenes still need a box. */
export async function runPlanned(tr, items) {
  tr.planOpen = false;
  tr.app.usage?.note('tracking:plan', items.filter((x) => x.action === 'track').length);
  const res = await runPlan(tr, items);
  if (!res) return;
  const left = tr.plan();
  const head = res.stopped ? `stopped after ${res.made.length} of ${res.total}` : res.failed ? `failed after ${res.made.length} of ${res.total}` : `${res.made.length} run${res.made.length === 1 ? '' : 's'}`;
  tr.app.toast(`Track every action: ${head} · ${planSummary(left)}`, res.failed ? 'warn' : 'ok');
  if (!res.stopped && !res.failed && left.some((x) => x.action === 'needs-roi')) tr.planOpen = true;
}
/** A planned run takes the scenes it covers (more than half of each): each scene's link points at it, on the camera
 *  default signal (defaultSignal: fused with two painted parts or more, else the shot's camera's, shotlist.js shotCamera) else primary; a scene's previous run goes back to its own default there. */
function linkPlanned(tr, run) {
  const a = run.range.start, b = run.range.end, prevs = new Set();
  tr.scenes.forEach((s, i) => {
    if (Math.min(b, s.end_ms) - Math.max(a, s.start_ms) <= (s.end_ms - s.start_ms) / 2 || tr.links[linkFor(tr.links, s)]?.run === run.id) return;
    const prev = putLink(tr, i, run.id, defaultSignal(s, run, s.start_ms, s.end_ms) || 'primary');
    if (prev && prev !== run.id) prevs.add(prev);
  });
  for (const p of prevs) recompose(tr, p);
  recompose(tr, run.id);
}
