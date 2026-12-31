// runs-add.js -- groups added to a finished points run (paw-o74b, "the second seed"), and a part seeded on several frames
// (paw-o74b.1). Pure (test/runs-add.test.mjs, test/runs-seeds.test.mjs).
// A shot starts with some parts in view; later the camera moves and more come in. The owner paints those on a later frame
// of the same take (each group keeps its own seed frame, g.t_ms) and Track tracks ONLY them (sidecar v4.45 groups_only:
// their own points, both ways from their frame, each way stopping where their points are lost), then merges them into the
// run that already covers the shot. Nothing already tracked is recomputed or changed: the run's channels, frames and
// points stay the same objects; the new groups' channels are aligned to the run's frame times (NaN where a group was not
// tracked: absent, never zero), their centers re-expressed against the run's camera (image position = center + the call's
// camera; minus the run's camera), their _proj recomputed per run scene from those (rederive.js strokeProj, the run's axis),
// their points appended to the run scene's frames with fresh pinned ids, their records added to run.scenes[k].groups.
// "New for this run": run.groupSeeds [{name, t_ms, fp, span?}] (what each track seeded: name, frame, outline fingerprint);
// a run tracked before it: its sem_<name>_x channels (frame / outline unknown: a same name counts as tracked). A seed the
// run has on the same frame with another outline is "changed": not added (Track tracks everything again instead).
//
// paw-o74b.1, one part on several frames (an orbit / turntable shot, a part that turns, drift): the same name painted on
// another frame of the take is ANOTHER SEED of that part. Tracked alone (groups_only, the same call as a late group), it is
// merged as a seed: the part keeps ONE set of channels sem_<name>_*, stitched across its seeds in that run scene
// (seed-stitch.js, paw-2ydu: each seed ground truth at its own frame, the two around a frame blended by nearness, never a
// step), its points under their own pinned id, drawn only where that seed weighs most (`own`).
// Every seed's own track is KEPT in its groupSeeds entry (`track`: {t0, ch: {sfx: [v | null]}} over the frames it holds,
// 7 significant digits like the file), so deleting a seed in the Groups tool re-stitches from what the run has, no tracking
// (restitch: the stitch is a function of the run's seed tracks and the seeds the document still has; an undo brings it
// back), and with one seed left the part is that seed's own track again. groupSeeds entry: {name, t_ms, fp, span?, id?
// (pinned id of its points), track?, own? ([[a, b], ...] ms: the stretches it owns; null = not drawn / not used: deleted in
// the document)}.
import { lowerBound } from './lane.js';
import { channelOf, sceneAt } from './runs.js';
import { dirSpans, sceneSpanOf, withDir } from './rescene.js';
import { compactOv } from './runs-file.js';
import { strokeProj, axisDir, trackedAxis } from './rederive.js';
import { sceneGroups } from './runs-channel.js';
import { stitch } from './seed-stitch.js';
import { paintedOf } from './flow-timing.js';

const MAX_SEM = 32;   // blobs.js MAX_SEM: pinned ids 1..32
const fin = Number.isFinite;

/** A group's outline fingerprint (its polygon and v4.21 seed points, rounded): a repainted mask is another group. */
export function groupFp(g) {
  const r = (a) => (a || []).map(([x, y]) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`).join(';');
  let h = 2166136261 >>> 0;
  const er = (g?.erased?.length ? '|' + g.erased.map(r).join('/') : '') + (g?.knot?.length ? '|k' + g.knot.map(r).join('/') : '');   // paw-yx6q: an erase inside the outline is a change too; paw-njnf: so is the knot section (absent: the old fingerprint)
  for (const c of r(g?.poly) + '|' + r(g?.points) + er) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36);
}
/** Every fingerprint a run's seed of request group g may hold: its own, and (groups.js trackGroups `altPoly`) the one with its
 *  other outline, whole or split off its section (taxonomy v3 split a knotted penis; a part goes whole while SAM measures its
 *  depth): an older Track, a depth toggle or a key-part change must not take its seed for a deleted or repainted one. */
export const seedFps = (g) => (g?.altPoly ? [groupFp(g), groupFp({ ...g, poly: g.altPoly, knot: null })] : [groupFp(g)]);
/** The request groups as seeds a run keeps: [{name, t_ms, fp, d?}]. d: it was sent with SAM depth on (`depth` / `shaft`, his flag
 *  or paw-xlse7's key-part default), so a later Track knows its depth pass ran even when it found no receiver (addPlan). */
export const seedsOf = (groups) => (groups || []).map((g) => ({ name: g.name, t_ms: Math.round(g.t_ms), fp: groupFp(g), ...(g.depth || g.shaft ? { d: 1 } : {}) }));
/** A seed's key (the document's group and the run's entry match on it): name and frame, and the outline fingerprint when
 *  given (the store passes it: a seed repainted since it was tracked is not the seed the run holds). */
export const seedKey = (name, t, fp = '') => `${name}@${Math.round(t)}${fp ? '#' + fp : ''}`;
const isOn = (active, e) => active.has(seedKey(e.name, e.t_ms, e.fp)) || active.has(seedKey(e.name, e.t_ms));

/** What run seeded: [{name, t_ms | null, fp | null, ...entry}] (groupSeeds; a run tracked before it: its sem_<name>_x
 *  channels, frame / outline unknown). */
export function runSeedList(run) {
  const out = Array.isArray(run?.groupSeeds) ? run.groupSeeds.filter((s) => s?.name).map((s) => ({ ...s, t_ms: fin(s.t_ms) ? s.t_ms : null, fp: s.fp || null })) : [];
  const named = new Set(out.map((s) => s.name));
  for (const k of Object.keys(run?.channels || {})) {
    const m = /^sem_([a-z0-9_]+)_x$/.exec(k);
    if (m && !named.has(m[1])) { named.add(m[1]); out.push({ name: m[1], t_ms: null, fp: null }); }
  }
  return out;
}

/** Request groups (groups.js trackGroups shape) against a run: {fresh (not in it: a new part, or another seed of a part it
 *  has: paw-o74b.1), changed (a seed it has on the same frame with another outline), kept}. tol: ms within which two seed
 *  frames are the same frame. */
export function newForRun(groups, run, tol = 1) {
  const have = runSeedList(run), fresh = [], changed = [], kept = [];
  for (const g of groups || []) {
    const same = have.filter((s) => s.name === g.name);
    if (!same.length) { fresh.push(g); continue; }
    if (same.some((s) => s.t_ms == null)) { kept.push(g); continue; }   // a run from before groupSeeds: a same name counts as tracked
    const at = same.find((s) => Math.abs(s.t_ms - g.t_ms) <= tol);
    if (!at) fresh.push(g);
    else if (at.fp && !seedFps(g).includes(at.fp)) changed.push(g);
    else kept.push(g);
  }
  return { fresh, changed, kept };
}

/** A fresh track's groups by seed frame: per segment between hard cuts (ms), the groups on the earliest frame seed the run
 *  (`main`), the others are tracked from their own frames after it, in time order, and merged (`later`): a late part, or
 *  another seed of a part (paw-o74b.1). */
export function splitSeeds(groups, hardCuts = [], tol = 1) {
  const seg = (t) => hardCuts.filter((c) => c <= t).length, first = new Map();
  for (const g of groups || []) { const k = seg(g.t_ms); if (!first.has(k) || g.t_ms < first.get(k)) first.set(k, g.t_ms); }
  const main = [], later = [];
  for (const g of groups || []) (Math.abs(g.t_ms - first.get(seg(g.t_ms))) <= tol ? main : later).push(g);
  later.sort((a, b) => a.t_ms - b.t_ms);
  return { main, later };
}

/** paw-o23z: the request's groups, each with its part's paintings on the other frames of its take (hard cuts apart) as `fixes`
 *  [{t_ms, poly}] (sidecar v4.39): every seed frame's painting is ground truth at its frame, so the shaft pass's SAM takes each
 *  one as a mask prompt there (vNEXT). all: every painting in range (trackGroups). -> groups (a copy where one is added). */
export function seedFixes(groups, all, hardCuts = [], tol = 1) {
  const seg = (t) => hardCuts.filter((c) => c <= t).length;
  return (groups || []).map((g) => {
    const fixes = (all || []).filter((o) => o.name === g.name && o.poly?.length >= 3 && Math.abs(o.t_ms - g.t_ms) > tol && seg(o.t_ms) === seg(g.t_ms))
      .map((o) => ({ t_ms: Math.round(o.t_ms), poly: o.poly }));
    return fixes.length ? { ...g, fixes } : g;
  });
}

/** The names the sidecar gives request groups (cli.parse_groups): who_part_side from who / part / side (a repeat in the
 *  same request gets 2, 3, ...), else the cleaned name. -> [sidecar name] in request order. */
export function sidecarNames(groups) {
  const clean = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''), seen = new Set();
  return (groups || []).map((g) => {
    const base = g.who || g.part ? [g.who, clean(g.part) || clean(g.name) || 'other', g.side].filter(Boolean).join('_') : clean(g.name) || 'other';
    let n = base, k = 2;
    while (seen.has(n)) n = base + k++;
    seen.add(n);
    return n;
  });
}

/** paw-bi9gx: a fresh run's run.painted in its channels' names (flow-timing.js healthyDrawn reads channels): the sidecar's name
 *  (sidecarNames over `sent`, the request's groups in its order) of each sent group that is his (paintedOf: groups.js isHis). So
 *  his part's channel on the next shot ('c1_penis2') counts, and a Suggest proposal does not, whatever name it has. Parts merged
 *  in later (mergeAdded) add the channels they wrote (its `chans`). */
export const paintedChannels = (sent) => paintedOf(sent, [], sidecarNames(sent));

// paw-h09vt: a penis' knot section (PROTOCOL v4.54) comes back as sem_<who>_knot<its repeat digits>_*, no group of its own: the
// penis' request group owns those channels. In its values and its seeds' tracks they ride as 'knot.<sfx>' (stitched with the
// penis' seeds), written under the knot's name.
const KN = 'knot.', isProj = (s) => s === 'proj' || s === KN + 'proj';
const knotChan = (name) => String(name).replace(/(^|_)penis(\d*)$/, '$1knot$2');
const keyOf = (name, s) => (s.startsWith(KN) ? `sem_${knotChan(name)}_${s.slice(KN.length)}` : `sem_${name}_${s}`);

/** The index in sorted times T of the frame at t (within half a frame), else -1. */
function frameIx(T, t, half) {
  const i = lowerBound(T, t - half);
  return i < T.length && Math.abs(T[i] - t) <= half ? i : -1;
}
/** [i0, i1) of run scene k on the frame times T, inside take [a, b) ms when given (a run scene may span takes). */
function sliceOf(scenes, k, T, take = null) {
  let i0 = 0, i1 = T.length;
  if (k >= 0 && scenes?.length) { i0 = k === 0 ? 0 : lowerBound(T, scenes[k].start_ms); i1 = k + 1 < scenes.length ? lowerBound(T, scenes[k + 1].start_ms) : T.length; }
  if (Array.isArray(take) && fin(take[0]) && fin(take[1])) { i0 = Math.max(i0, lowerBound(T, take[0])); i1 = Math.min(i1, lowerBound(T, take[1])); }
  return [i0, i1];
}
const inTake = (take, t) => !Array.isArray(take) || (t >= take[0] && t < take[1]);
const sig = (x) => (fin(x) ? +x.toPrecision(7) : null);
/** A seed's track from per-frame values {sfx: ArrayLike on T} over [i0, i1): the frames with any value. null: none. */
function packTrack(T, vals, i0, i1) {
  let a = Infinity, b = -1;
  for (const v of Object.values(vals)) for (let i = i0; i < i1; i++) if (fin(v[i])) { a = Math.min(a, i); b = Math.max(b, i); }
  if (b < 0) return null;
  return { t0: T[a], ch: Object.fromEntries(Object.entries(vals).map(([s, v]) => [s, Array.from({ length: b - a + 1 }, (_, j) => sig(v[a + j]))])) };
}
/** A stored track back on T: {sfx: Float64Array (NaN outside)}. */
function unpackTrack(T, tr, half) {
  const out = {}, j0 = tr ? frameIx(T, tr.t0, half) : -1;
  for (const [s, a] of Object.entries(tr?.ch || {})) {
    const v = new Float64Array(T.length).fill(NaN);
    if (j0 >= 0) a.forEach((x, j) => { if (j0 + j < T.length && x != null) v[j0 + j] = x; });
    out[s] = v;
  }
  return out;
}
/** _proj of centers X / Y (on T) per run scene, as rederive.js does from a stored center (the run's axis, PCA when auto). */
function projOf(run, T, X, Y, aspect) {
  const n = T.length, pj = new Float64Array(n).fill(NaN), per = new Map(), scenes = run.scenes || [];
  const u = axisDir(trackedAxis(run), aspect), gapMs = fin(run.params?.gap_ms) ? run.params.gap_ms : 1000;
  for (let j = 0; j < n; j++) { const k = sceneAt(scenes, T[j]); if (!per.has(k)) per.set(k, []); per.get(k).push(j); }
  for (const idx of per.values()) {
    const p = strokeProj(idx.map((j) => T[j]), idx.map((j) => X[j] * aspect), idx.map((j) => Y[j]), u, gapMs);
    idx.forEach((j, q) => { pj[j] = p[q]; });
  }
  return pj;
}

/**
 * Part `name` in run scene k from its seeds' tracks (entries with `track`; on = the ones in use). -> {vals: {sfx:
 * Float64Array on T, NaN outside the slice}, own: per entry [a, b] | null} | null (none in use).
 * One seed: its own track as it was. Several: stitched (seed-stitch.js) over the suffixes all of them have, _proj
 * recomputed from the stitched center; a suffix only some have (a shaft measure from the first track) from the earliest.
 */
function partFrom(run, T, k, entries, on, aspect, half) {
  const [i0, i1] = sliceOf(run.scenes, k, T, entries[0]?.take), act = entries.filter((e, j) => on[j]);
  if (!act.length) return null;
  const tracks = entries.map((e) => unpackTrack(T, e.track, half)), all = new Set(entries.flatMap((e) => Object.keys(e.track?.ch || {})));
  const vals = {}, nanv = () => new Float64Array(T.length).fill(NaN), whole = [T[i0], T[i1 - 1]];
  if (act.length === 1) {
    const tr = tracks[entries.indexOf(act[0])];
    for (const s of all) vals[s] = tr[s] || nanv();
    return { vals, own: entries.map((e) => (e === act[0] ? [whole] : null)) };
  }
  const idx = entries.map((e, j) => j).filter((j) => on[j]).sort((p, q) => entries[p].t_ms - entries[q].t_ms);
  const Ts = Array.prototype.slice.call(T, i0, i1), sl = (v) => Array.prototype.slice.call(v, i0, i1);
  const common = [...all].filter((s) => !isProj(s) && idx.every((j) => tracks[j][s]));
  const st = stitch(Ts, idx.map((j) => ({ t: entries[j].t_ms, v: Object.fromEntries(common.map((s) => [s, sl(tracks[j][s])])) })), { sfx: common });
  for (const s of all) {
    const v = nanv();
    if (st.v[s]) st.v[s].forEach((x, q) => { v[i0 + q] = x; });
    else if (!isProj(s)) { const j = idx.find((q) => tracks[q][s]); if (j != null) for (let i = i0; i < i1; i++) v[i] = tracks[j][s][i]; }
    vals[s] = v;
  }
  for (const q of ['', KN]) if (all.has(q + 'proj') && vals[q + 'x'] && vals[q + 'y']) { const p = projOf(run, T, vals[q + 'x'], vals[q + 'y'], aspect); vals[q + 'proj'] = nanv(); for (let i = i0; i < i1; i++) vals[q + 'proj'][i] = p[i]; }
  const own = entries.map(() => null);
  idx.forEach((j, q) => { own[j] = st.own[q]; });
  return { vals, own };
}
/** paw-gmaa: part `name`'s channel name in run scene k. A fresh run whose request held the part in several takes (one per
 *  hard-cut segment: splitSeeds) has the later ones as name2, name3 ... (cli.parse_groups dedups the request); the scene's
 *  record says which. */
function chanName(run, k, name) {
  const g = sceneGroups(run, k);
  if (g[`sem_${name}`]) return name;
  const key = Object.keys(g).find((x) => g[x]?.source === 'user' && x.startsWith(`sem_${name}`) && /^\d+$/.test(x.slice(4 + name.length)));
  return key ? key.slice(4) : name;
}
/** Channels `C` with part `name`'s suffixes replaced inside run scene k's slice by vals (outside it: as they were). */
function putPart(C, run, T, k, name, vals, take = null) {
  const [i0, i1] = sliceOf(run.scenes, k, T, take), out = {};
  for (const [s, v] of Object.entries(vals)) {
    const key = keyOf(name, s), old = C[key], w = new Float64Array(T.length).fill(NaN);
    for (let i = 0; i < T.length; i++) w[i] = i >= i0 && i < i1 ? v[i] : old && old.t.length === T.length ? old.v[i] : NaN;
    out[key] = channelOf(Array.from(T, (t, i) => [t, w[i] === w[i] ? w[i] : null]), key);
  }
  return out;
}
// paw-oqwb3: a run with no channels of its own (a Flow pass) aligns its parts on its samples
const gridOf = (run) => { const C = run?.channels || {}, c = C.cam_x || C.centroid_x || Object.values(C)[0] || run?.samples; return c?.t?.length ? c : null; };
const gridOfRun = (run) => gridOf(run)?.t || null;
/** Part cn's channel keys in C (sem_<cn>_*; never a longer part's: sem_c1_hand_l_* is not c1_hand's). */
function partKeys(C, cn) {
  const longer = Object.keys(C).map((k) => /^sem_([a-z0-9_]+)_x$/.exec(k)?.[1]).filter((m) => m && m !== cn && m.startsWith(cn + '_'));
  return Object.keys(C).filter((k) => k.startsWith(`sem_${cn}_`) && !longer.some((m) => k.startsWith(`sem_${m}_`)));
}
/** Does part cn ride a knot of its own (a penis' knot section: no knot group recorded in run scene k)? -> the knot's name | null. */
const ownKnotOf = (run, k, cn) => { const kc = knotChan(cn); return kc !== cn && !sceneGroups(run, k)[`sem_${kc}`] ? kc : null; };
/** The values the channels hold for part cn (and its own knot, under KN) packed as a seed track over [i0, i1). */
function heldTrack(run, T, k, cn, i0, i1) {
  const C = run.channels || {}, n = T.length, kc = ownKnotOf(run, k, cn), vals = {};
  for (const key of partKeys(C, cn)) if (C[key].t.length === n) vals[key.slice(5 + cn.length)] = C[key].v;
  if (kc) for (const key of partKeys(C, kc)) if (C[key].t.length === n) vals[KN + key.slice(5 + kc.length)] = C[key].v;
  return packTrack(T, vals, i0, i1);
}
/** Channels C with part cn's keys (and knot kc's, when given) emptied over [i0, i1); a channel left with no value goes. */
function blankPart(C, T, cn, kc, i0, i1) {
  const out = { ...C };
  for (const key of [...partKeys(C, cn), ...(kc ? partKeys(C, kc) : [])]) {
    const old = C[key];
    if (old.t.length !== T.length) continue;
    let any = false;
    const pairs = Array.from(T, (t, i) => { const v = i >= i0 && i < i1 ? null : old.v[i]; if (v != null && v === v) any = true; return [t, v === v ? v : null]; });
    if (any) out[key] = channelOf(pairs, key); else delete out[key];
  }
  return out;
}

/**
 * Merge a groups_only result into run. add = {result (the sidecar's), frames ({t, v, ov}: its frame events), groups (the
 * request's: app names), t_ms (their frame), frameMs, aspect, active (optional Set of seedKey: the seeds the document
 * has; default all), take (optional [a, b) ms: the take of t_ms; a part's seeds are stitched inside it, never across a cut)}. A group whose part the run already has in that run scene (seeded on other frames) is another seed of
 * it: stitched (paw-o74b.1). -> {patch (channels, frames, scenes, groupSeeds, notes), names (added), chans (the channel each
 * group went into: its own, or the part's it is another seed of), span [t0, t1] (what
 * was tracked), seeds (names added as another seed)} | {error}. The run's own channel objects and frames rows are reused.
 * paw-oqwb3: redo (names): parts tracked again (repainted, depth turned on, Track ROI on a part the run has): what the run held of
 * each in run scene k (channels, record, seeds, points) is replaced by the new track; ctx: groups the call also sent (the
 * receiving parts a depth pass needs), never merged. A call with no camera (SAM) gives picture positions.
 * empty (names, also beside an error): parts the call found nowhere. They are left out, so what the run had of them stays.
 */
export function mergeAdded(run, add) {
  const { result, frames, groups, t_ms, frameMs = 1000 / 30, aspect = 16 / 9, active = null, take = null, redo = [], ctx = [] } = add;
  const C = run?.channels || {}, ref = gridOf(run);
  if (!ref) return { error: 'the run has no stored channels' };
  if (!run.frames?.t?.length) return { error: 'the run has no stored frames' };
  const T = ref.t, n = T.length, half = frameMs / 2, R = result?.channels || {};
  const S0 = sidecarNames([...(groups || []), ...ctx]), S = S0.slice(0, (groups || []).length), names = (groups || []).map((g) => g.name), scenes = run.scenes || [];
  const k = sceneAt(scenes, t_ms), have = runSeedList(run), inK = (s) => s.t_ms != null && sceneAt(scenes, s.t_ms) === k && inTake(take, s.t_ms);
  const rd = new Map(names.filter((nm) => redo.includes(nm)).map((nm) => [nm, chanName(run, k, nm)]));   // name -> the channel it held
  const asSeed = new Map();   // name -> the part's seeds in run scene k (it is another seed of them)
  for (const nm of names) {
    if (rd.has(nm)) continue;
    const mine = have.filter((s) => s.name === nm && inK(s));
    if (mine.some((s) => Math.abs(s.t_ms - t_ms) <= half)) return { error: `the run already has ${nm} on that frame` };
    const cn = chanName(run, k, nm), c = C[`sem_${cn}_x`];
    if (!c) continue;
    if (!mine.length) {   // the run has it in other shots only: it goes into the same channels here, as one tracked again does
      const [u, w] = sliceOf(scenes, k, c.t, take);
      if (c.v.slice(u, w).some((x) => x === x && x != null)) return { error: 'the run already has ' + nm };
      rd.set(nm, cn);
      continue;
    }
    if (mine.filter((s) => !s.track).length > 1) return { error: `the run's ${nm} has seeds it cannot tell apart (an older run): Track everything again` };
    asSeed.set(nm, mine);
  }
  // the call's channels as per-frame values on the run's grid
  const onGrid = (pairs) => {
    const v = new Float64Array(n).fill(NaN);
    for (const [t, x] of pairs || []) { const j = frameIx(T, t, half); if (j >= 0 && typeof x === 'number' && fin(x)) v[j] = x; }
    return v;
  };
  const camA = R.cam_x && R.cam_y ? [onGrid(R.cam_x), onGrid(R.cam_y)] : null, camR = C.cam_x && C.cam_y ? [C.cam_x.v, C.cam_y.v] : null;
  const order = [...S.map((s, i) => [s, names[i], '']), ...S.flatMap((s, i) => (groups[i].knot?.length && knotChan(s) !== s ? [[knotChan(s), names[i], KN]] : [])), ...S0.slice(S.length).map((s) => [s, null, ''])]
    .sort((a, b) => b[0].length - a[0].length);   // the longest sidecar name first (a group of that name before a knot section: stable)
  const owner = (key) => order.find(([s]) => key.startsWith(`sem_${s}_`));
  const raw = Object.fromEntries(names.map((nm) => [nm, {}])), scOut = run.scenes || [];
  let t0 = Infinity, t1 = -Infinity;
  for (const [key, pairs] of Object.entries(R)) {
    const o = owner(key);
    if (!o?.[1]) continue;   // (a context group's)
    const base = key.slice(5 + o[0].length), sfx = o[2] + base;
    if (base === 'proj' || (!asSeed.has(o[1]) && !rd.has(o[1]) && C[keyOf(o[1], sfx)])) continue;   // never overwrite; _proj is recomputed below from the merged center
    let v = onGrid(pairs);
    if ((base === 'x' || base === 'y') && (camA || camR)) {   // the call's background frame (none: the picture's) -> the run's
      const a = camA?.[base === 'x' ? 0 : 1], r = camR?.[base === 'x' ? 0 : 1];
      v = v.map((x, j) => x + (a ? a[j] : 0) - (r ? r[j] : 0));
    }
    if (sfx === 'x') for (let j = 0; j < n; j++) if (v[j] === v[j]) { t0 = Math.min(t0, T[j]); t1 = Math.max(t1, T[j]); }
    raw[o[1]][sfx] = v;
  }
  if (!names.some((nm) => raw[nm].x)) return { error: 'the sidecar returned no center for ' + names.join(', ') };
  const empty = names.filter((nm) => !raw[nm].x?.some(fin));
  if (empty.length === names.length) return { error: `${names.join(', ')} was not found`, empty };
  if (empty.length) return { ...mergeAdded(run, { ...add, groups: groups.filter((g) => !empty.includes(g.name)), ctx: [...groups.filter((g) => empty.includes(g.name)), ...ctx] }), empty };
  for (const nm of names) for (const q of ['', KN]) if (raw[nm][q + 'x'] && raw[nm][q + 'y']) raw[nm][q + 'proj'] = projOf(run, T, raw[nm][q + 'x'], raw[nm][q + 'y'], aspect);
  // pinned ids: the call's (4, 5, ... in its request order) -> free ids of the run
  const sc = scenes[k], recs = result?.scenes?.[0]?.groups || {};
  const used = new Set();
  scenes.forEach((_, i) => { for (const [key, r] of Object.entries(sceneGroups(run, i))) if (key.startsWith('sem_') && Number.isInteger(r?.id)) used.add(r.id); });
  for (const s of have) if (Number.isInteger(s.id)) used.add(s.id);
  for (const ov of run.frames.ov) for (const q of ov?.pts || []) if (Number.isInteger(q[5])) used.add(q[5]);
  const idMap = new Map(), recOut = {}, idOf = new Map();
  let next = 4;   // 1..3 are the tagger's penis / balls / hips (cli.SEM_IDS); user groups start at 4, as the sidecar numbers them
  for (let i = 0; i < S.length; i++) {
    const r = recs[`sem_${S[i]}`];
    if (!Number.isInteger(r?.id)) continue;
    while (used.has(next)) next++;
    if (next > MAX_SEM) return { error: `no free pinned group id (the run has ${MAX_SEM})` };
    idMap.set(r.id, next); used.add(next); idOf.set(names[i], next);
    if (!asSeed.has(names[i])) recOut[`sem_${rd.get(names[i]) || names[i]}`] = { ...r, id: next, label: names[i], added: { t_ms: Math.round(t_ms) } };
  }
  // channels: a new part as tracked; another seed of a part: the part stitched across its seeds in run scene k
  let channels = { ...C };
  const [i0, i1] = sliceOf(scenes, k, T, take), span = fin(t0) ? [t0, t1] : null, fps = seedsOf(groups);
  let prior = Array.isArray(run.groupSeeds) ? run.groupSeeds.slice() : have.map(({ name, t_ms: tm, fp }) => ({ name, t_ms: tm, fp }));
  // paw-oqwb3: a part tracked again: what the run held of it in run scene k (in the take: what this call re-tracks) goes (its knot's
  // channels only when the new track has a knot); its seeds in another take of the scene stay (their own call re-tracks them)
  const gone = new Set(), [k0, k1] = sliceOf(scenes, k, T, take), mineHere = (s, nm) => s?.name === nm && (s.t_ms == null || (sceneAt(scenes, s.t_ms) === k && inTake(take, s.t_ms)));
  for (const [nm, cn] of rd) {
    const kc = ownKnotOf(run, k, cn), id = sceneGroups(run, k)[`sem_${cn}`]?.id;
    const noKnot = !groups[names.indexOf(nm)]?.knot?.length;   // repainted without its knot section: the old knot goes too
    channels = blankPart(channels, T, cn, kc && (noKnot || Object.keys(raw[nm]).some((s) => s.startsWith(KN))) ? kc : null, k0, k1);
    if (Number.isInteger(id) && !prior.some((s) => s?.name === nm && s.t_ms != null && sceneAt(scenes, s.t_ms) === k && !inTake(take, s.t_ms))) gone.add(id);
    for (const s of prior) if (mineHere(s, nm) && Number.isInteger(s.id)) gone.add(s.id);
    prior = prior.filter((s) => !mineHere(s, nm));
  }
  const added = [];
  names.forEach((nm, i) => {
    const entry = { ...fps[i], span, ...(idOf.has(nm) ? { id: idOf.get(nm) } : {}), ...(asSeed.has(nm) && take ? { take: [Math.round(take[0]), Math.round(take[1])] } : {}) };
    if (rd.has(nm)) {
      if (!ownKnotOf(run, k, rd.get(nm))) for (const s of Object.keys(raw[nm])) if (s.startsWith(KN)) delete raw[nm][s];
      Object.assign(channels, putPart(channels, run, T, k, rd.get(nm), raw[nm], take));
      added.push(entry);
      return;
    }
    if (!asSeed.has(nm)) {
      for (const [s, v] of Object.entries(raw[nm])) channels[keyOf(nm, s)] = channelOf(Array.from(T, (t, j) => [t, v[j] === v[j] ? v[j] : null]), keyOf(nm, s));
      added.push(entry);
      return;
    }
    // the part's earlier seeds in this run scene; the one whose data the channels hold (no track yet) keeps them as its track
    const cn = chanName(run, k, nm);
    if (!ownKnotOf(run, k, cn)) for (const s of Object.keys(raw[nm])) if (s.startsWith(KN)) delete raw[nm][s];   // an old run's knot GROUP stays its own
    const ents = prior.filter((s) => s?.name === nm && inK(s)).map((s) => {
      if (s.track) return s;
      const id = sceneGroups(run, k)[`sem_${cn}`]?.id;
      return { ...s, track: heldTrack(run, T, k, cn, i0, i1), ...(Number.isInteger(id) && !Number.isInteger(s.id) ? { id } : {}), ...(entry.take ? { take: entry.take } : {}) };
    });
    const mine = { ...entry, track: packTrack(T, raw[nm], i0, i1) }, all = [...ents, mine];
    const on = all.map((e) => !active || isOn(active, e) || e === mine);
    const part = partFrom(run, T, k, all, on, aspect, half);
    Object.assign(channels, putPart(C, run, T, k, cn, part.vals, entry.take));
    const withOwn = all.map((e, j) => ({ ...e, own: part.own[j] })), earlier = withOwn.slice(0, -1);
    prior = prior.map((s) => earlier.find((e) => e.name === s?.name && e.t_ms === s?.t_ms) || s);
    added.push(withOwn[withOwn.length - 1]);
  });
  // the call's points onto the run scene's frames (same index every frame: placeholders, invisible, where it has no row)
  const A = frames?.t?.length ? frames : null, F = run.frames, ov = F.ov.slice();
  const lo = Math.max(sc ? sc.start_ms : -Infinity, take?.[0] ?? -Infinity), hi = Math.min(k + 1 < scenes.length ? scenes[k + 1].start_ms : Infinity, take?.[1] ?? Infinity);
  const mine = (i) => (A?.ov[i]?.pts || []).filter((q) => idMap.has(q[5])).map((q) => [q[0], q[1], q[2] ? 1 : 0, -1, 0, idMap.get(q[5])]);
  const rowsA = A ? A.t.map((_, i) => mine(i)) : [], withPts = rowsA.map((r, i) => (r.length ? i : -1)).filter((i) => i >= 0);
  const D = 0.006, r4 = (x) => Math.round(x * 1e4) / 1e4;
  if (gone.size) for (let i = 0; i < F.t.length; i++) {   // paw-oqwb3: a part tracked again: its old points go
    const o = ov[i], t = F.t[i], P = o?.pts;
    if (t < lo || t >= hi || !Array.isArray(P) || !P.some((q) => gone.has(q[5]))) continue;
    const out = P.filter((q) => !gone.has(q[5])), was = P.filter((q) => gone.has(q[5])), key = (x, y) => `${x},${y}`;
    const vis = new Set(was.filter((q) => q[2]).map((q) => key(q[0], q[1]))), hid = new Set(was.filter((q) => !q[2]).map((q) => key(r4(q[0] - D), r4(q[1] - D))));
    const next2 = { ...o, pts: out };
    if (Array.isArray(o.points)) next2.points = o.points.filter((q) => !vis.has(key(q[0], q[1])));
    if (Array.isArray(o.boxes)) next2.boxes = o.boxes.filter((q) => !hid.has(key(q[0], q[1])));
    ov[i] = compactOv(next2);
  }
  if (withPts.length) {
    const width = rowsA[withPts[0]].length;
    for (let i = 0; i < F.t.length; i++) {
      const t = F.t[i];
      if (t < lo || t >= hi || !ov[i]) continue;
      const j = frameIx(A.t, t, half);
      let add = j >= 0 && rowsA[j].length === width ? rowsA[j] : null;
      if (!add) {   // not tracked on this frame: the nearest tracked frame's points, invisible (a constant point index per frame)
        const near = withPts.reduce((b, x) => (Math.abs(A.t[x] - t) < Math.abs(A.t[b] - t) ? x : b), withPts[0]);
        add = rowsA[near].map((q) => [q[0], q[1], 0, -1, 0, q[5]]);
      }
      const o = ov[i], pts = Array.isArray(o.pts) ? [...o.pts, ...add] : add;
      const next2 = { ...o, pts };
      if (Array.isArray(o.points)) next2.points = [...o.points, ...add.filter((q) => q[2]).map((q) => [q[0], q[1]])];
      if (Array.isArray(o.boxes)) next2.boxes = [...o.boxes, ...add.filter((q) => !q[2]).map((q) => [r4(q[0] - D), r4(q[1] - D), 2 * D, 2 * D])];
      ov[i] = compactOv(next2);   // paw-j5fa: packed again (the spread above decoded it: every frame of the shot, nested, was the run's size twice)
    }
  }
  // paw-08206: a mask tracker's outlines (SAM: ov.masks, mask_of = the object's index among the request's pinned groups) onto the
  // run scene's frames, named by the part's channel (ov.mask_part): the overlay draws them as a SAM run's own. On a frame the call
  // outlined a part, that part's old outlines go; a part tracked again loses its old ones in the take
  const objs = [...(groups || []), ...ctx].filter((g) => g.pinned !== false), chan = (nm) => rd.get(nm) || (asSeed.has(nm) ? chanName(run, k, nm) : nm);
  const objPart = objs.map((g) => (groups.includes(g) ? chan(g.name) : null)), redone = new Set(rd.values());
  if (A?.ov.some((o) => o?.masks?.length) || redone.size) for (let i = 0; i < F.t.length; i++) {
    const t = F.t[i], o = ov[i];
    if (t < lo || t >= hi || !o) continue;
    const j = A ? frameIx(A.t, t, half) : -1, a = j >= 0 ? A.ov[j] : null;
    const add = (a?.masks || []).map((p, q) => [p, objPart[a.mask_of?.[q] ?? 0]]).filter(([, nm]) => nm);
    const drop = new Set([...redone, ...add.map(([, nm]) => nm)]), was = o.masks || [];
    if (!add.length && !(o.mask_part || []).some((nm) => drop.has(nm))) continue;
    const keep = was.map((p, q) => [p, o.mask_part?.[q] ?? null]).filter(([, nm]) => !drop.has(nm)), all = [...keep, ...add];
    const { masks: _m, mask_part: _p, ...rest } = o;   // eslint-disable-line no-unused-vars
    ov[i] = compactOv(all.length ? { ...rest, masks: all.map(([p]) => p), mask_part: all.map(([, nm]) => nm) } : rest);
  }
  // paw-oqwb3: a part tracked again: its record replaced (none from the call: none), and its depth pass' record (scenes[].shaft) taken
  const shRec = result?.scenes?.[0]?.shaft || {}, shOut = Object.fromEntries(S.map((s, i) => [rd.get(names[i]) || (asSeed.has(names[i]) ? chanName(run, k, names[i]) : names[i]), shRec[s]]).filter(([, r]) => r));   // (a dropped part keeps its record: no _in channel, so shaft.js never reads it)
  // a re-tracked part's record: the call's; none (SAM sends none): its own kept (who / part / side / source), without the id of points gone
  const recs0 = () => { const g = { ...sceneGroups(run, k) }; for (const cn of rd.values()) { const o = g[`sem_${cn}`]; if (o && gone.has(o.id)) { const { id: _, ...r } = o; g[`sem_${cn}`] = r; } } return { ...g, ...recOut }; };   // eslint-disable-line no-unused-vars
  const shaft0 = () => { const h = { ...(sc?.shaft || {}) }; for (const cn of rd.values()) delete h[cn]; return { ...h, ...shOut }; };
  const scenesOut = sc && (Object.keys(recOut).length || rd.size || Object.keys(shOut).length) ? scOut.map((s, i) => (i === k ? { ...s, groups: recs0(), ...(Object.keys(shaft0()).length ? { shaft: shaft0() } : {}) } : s)) : scOut;
  const seeds = [...prior, ...added], again = names.filter((nm) => asSeed.has(nm));
  const share = Object.fromEntries(names.map((nm) => { let m = 0; for (let j = i0; j < i1; j++) if (raw[nm].x?.[j] === raw[nm].x?.[j]) m++; return [nm, i1 > i0 && raw[nm].x ? m / (i1 - i0) : 0]; }));   // how much of the shot the call saw each part in
  const note = { code: 'groups_added', message: `added ${names.map((nm) => (asSeed.has(nm) ? nm + ' (another seed)' : nm)).join(', ')} from ${Math.round(t_ms)} ms${span ? `, tracked ${Math.round(span[0])}–${Math.round(span[1])} ms` : ''}`, data: { names, t_ms: Math.round(t_ms), span, ...(again.length ? { seeds: again } : {}) } };
  return { patch: { channels, frames: { ...F, ov }, scenes: scenesOut, groupSeeds: seeds, notes: [...(run.notes || []), note] }, names, chans: names.map((nm) => rd.get(nm) || (asSeed.has(nm) ? chanName(run, k, nm) : nm)), span, seeds: again, share };
}

/**
 * paw-o74b.1: the run's multi-seed parts re-stitched for the seeds the document has now (active: Set of seedKey, with or
 * without the outline fingerprint; with it, a seed repainted since it was tracked does not count: T tracks it again). A seed
 * deleted (or hidden) in the Groups tool stops counting (its track stays in the run: an undo brings it back); a part left
 * with one seed is that seed's own track. paw-oqwb3: a part none of whose paintings is left goes (its channels emptied in its
 * run scene, its points hidden; its tracks kept, so an undo brings it back); a part whose only paintings were repainted plays
 * its old track until T tracks it again. Only a painting the document had before (was: the previous `active`, null: none known,
 * as on opening) counts as gone: a seed that never matched (an old project's renamed, off or unassigned painting) never empties
 * its part. -> {channels, groupSeeds} | null (nothing changes). frameMs: one frame.
 */
export function restitch(run, active, { aspect = 16 / 9, frameMs = 1000 / 30, was = null } = {}) {
  const T = gridOfRun(run), list = run?.groupSeeds;
  if (!T?.length || !Array.isArray(list) || !list.length) return null;
  const scenes = run.scenes || [], parts = new Map(), loose = new Set([...active].map((x) => x.split('#')[0]));
  list.forEach((s, j) => { if (s?.name && fin(s.t_ms)) { const key = `${s.name}|${sceneAt(scenes, s.t_ms)}|${s.take || ''}`; if (!parts.has(key)) parts.set(key, []); parts.get(key).push(j); } });
  let channels = null, seeds = null;
  for (const js of parts.values()) {
    let ents = js.map((j) => list[j]), on = ents.map((e) => isOn(active, e));
    if (!on.some(Boolean)) on = ents.map((e) => loose.has(seedKey(e.name, e.t_ms)));
    if (on.every((x, q) => x === (ents[q].own !== null))) continue;   // as it is
    const k = sceneAt(scenes, ents[0].t_ms), cn = chanName(run, k, ents[0].name), C = channels || run.channels;
    if (!on.some(Boolean)) {   // none of its paintings is left: the part goes
      if (!was || !ents.some((e) => isOn(was, e) || [...was].some((x) => x.split('#')[0] === seedKey(e.name, e.t_ms)))) continue;   // not one this session saw go
      if (ents.filter((e) => !e.track).length > 1) continue;   // an older run's seeds it cannot tell apart: stays
      const [i0, i1] = sliceOf(scenes, k, T, ents[0].take), id = sceneGroups(run, k)[`sem_${cn}`]?.id;
      ents = ents.map((e) => (e.track ? e : { ...e, track: heldTrack(run, T, k, cn, i0, i1), ...(Number.isInteger(id) && !Number.isInteger(e.id) ? { id } : {}) }));
      channels = blankPart(C, T, cn, ownKnotOf(run, k, cn), i0, i1);
      seeds ||= list.slice();
      js.forEach((j, q) => { seeds[j] = { ...ents[q], own: null }; });
      continue;
    }
    const part = partFrom(run, T, k, ents, on, aspect, frameMs / 2);
    if (!part) continue;
    channels = { ...C, ...putPart(C, run, T, k, cn, part.vals, ents[0].take) };
    seeds ||= list.slice();
    js.forEach((j, q) => { seeds[j] = { ...ents[q], own: part.own[q] }; });
  }
  return channels ? { channels, groupSeeds: seeds } : null;
}

/** paw-oqwb3: what an add changed in a run, key by key, so its undo / redo touches only that (a source pick, an erase or a
 *  sway fix made since stays): {channels: {k: [before, after]}, recs: [[i (run scene), field, sub | null, before, after]], fields: {f: [b, a]}}
 *  (undefined = absent). b, a: the run before its first merge and after the add. */
const PLAIN = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function addDiff(b, a) {
  const d = { channels: {}, recs: [], fields: {}, at: (b.scenes || []).map((_, k) => sceneSpanOf(b, k)) }, keys = (x, y) => new Set([...Object.keys(x || {}), ...Object.keys(y || {})]);
  for (const k of keys(b.channels, a.channels)) if (b.channels?.[k] !== a.channels?.[k]) d.channels[k] = [b.channels?.[k], a.channels?.[k]];
  for (let i = 0; i < Math.max(b.scenes?.length || 0, a.scenes?.length || 0); i++) {
    const sb = b.scenes?.[i] || {}, sa = a.scenes?.[i] || {};
    for (const f of keys(sb, sa)) {
      if (sb[f] === sa[f]) continue;
      if (PLAIN(sb[f] ?? {}) && PLAIN(sa[f] ?? {})) { for (const s of keys(sb[f], sa[f])) if (sb[f]?.[s] !== sa[f]?.[s]) d.recs.push([i, f, s, sb[f]?.[s], sa[f]?.[s]]); }
      else d.recs.push([i, f, null, sb[f], sa[f]]);
    }
  }
  for (const f of ['frames', 'groupSeeds', 'notes', 'painted', 'flow', 'lowMotion']) if (b[f] !== a[f]) d.fields[f] = [b[f], a[f]];
  for (const [f, k] of [['flips', 'flipAt'], ['dirs', 'dirAt']]) if (JSON.stringify(dirSpans(b, f)) !== JSON.stringify(dirSpans(a, f))) d.fields[k] = [dirSpans(b, f), dirSpans(a, f)];
  return Object.keys(d.channels).length || d.recs.length || Object.keys(d.fields).length ? d : null;
}
/** The patch that puts run's side of diff d back (side 0: before the add, 1: after it), on whatever the run is now. */
export function applyDiff(run, d, side) {
  const put = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };
  const channels = { ...run.channels }, scenes = (run.scenes || []).map((s) => ({ ...s })), out = { channels, scenes };
  for (const [k, v] of Object.entries(d.channels)) put(channels, k, v[side]);
  // the run's scenes now that lie in scene i of then (a cut may have moved since)
  const now = scenes.map((_, k) => { const [a, b] = sceneSpanOf(run, k), m = (a + b) / 2; return Math.max(0, d.at.findIndex(([u, v]) => m >= u && m < v)); });
  for (const [i, f, s, ...v] of d.recs) for (const [k, sc] of scenes.entries()) {
    if (now[k] !== i) continue;
    if (s == null) put(sc, f, v[side]);
    else { const o = { ...(sc[f] || {}) }; put(o, s, v[side]); if (Object.keys(o).length) sc[f] = o; else delete sc[f]; }
  }
  for (const [f, v] of Object.entries(d.fields)) out[f] = v[side];
  if (d.fields.notes && (now.length !== d.at.length || now.some((i, k) => i !== k))) out.notes = (out.notes || []).flatMap((n) => (n.scene_index == null ? [n] : now.flatMap((i, k) => (i === n.scene_index ? [{ ...n, scene_index: k }] : []))));
  return { ...out, ...(d.fields.flipAt || d.fields.dirAt ? withDir(run, { flipAt: d.fields.flipAt?.[side], dirAt: d.fields.dirAt?.[side] }) : {}) };
}

/** paw-oqwb3 (paw-elw91): has run part `name`'s depth pass in the run scene at t (its sem_<name>_in, or the pass' record: one that
 *  found no receiver still ran)? */
export function hasDepth(run, name, t) {
  const k = sceneAt(run?.scenes || [], t), cn = chanName(run, k, name);
  return !!run?.channels?.[`sem_${cn}_in`] || !!run?.scenes?.[k]?.shaft?.[cn];
}

/** paw-o74b.1: pinned id -> [{name, t_ms, own, k (its run scene)}] for the seeds with an id of their own (cached per run). */
const idCache = new WeakMap();
export function seedIds(run) {
  if (!run) return new Map();
  let m = idCache.get(run);
  if (!m) {
    m = new Map();
    for (const s of run.groupSeeds || []) if (Number.isInteger(s?.id) && fin(s.t_ms)) { if (!m.has(s.id)) m.set(s.id, []); m.get(s.id).push({ name: s.name, t_ms: s.t_ms, own: s.own, k: sceneAt(run.scenes || [], s.t_ms) }); }
    idCache.set(run, m);
  }
  return m;
}
/** Does pinned id `id`'s seed own frame t (paw-o74b.1: a multi-seed part's points are drawn where their seed owns the
 *  frames)? Ids without a seed entry, or none in t's run scene, or no ownership yet: yes. */
export function ownsAt(run, id, t) {
  const l = seedIds(run).get(id);
  if (!l) return true;
  const k = sceneAt(run.scenes || [], t), here = l.filter((s) => s.k === k);
  return !here.length || here.some((s) => s.own === undefined || inOwn(s.own, t));
}
const inOwn = (own, t) => Array.isArray(own) && own.some((r) => Array.isArray(r) && t >= r[0] - 1 && t <= r[1] + 1);
/** The seed of part `name` owning frame t in run (an entry of groupSeeds), else null. */
export function ownerAt(run, name, t) {
  const k = sceneAt(run?.scenes || [], t), l = (run?.groupSeeds || []).filter((s) => s?.name === name && fin(s.t_ms) && sceneAt(run.scenes || [], s.t_ms) === k);
  return l.find((s) => inOwn(s.own, t)) || null;
}

/** A group's painted outline where run tracked it at time `to`: the polygon moved by the group's image-space displacement
 *  (its center sem_<name>_x / _y + the camera cam_x / _y) from its seed frame `from` to `to`. -> poly | null (the run does
 *  not have the group, or has no center near `from` or `to`). */
export function trackedPoly(run, name, poly, from, to, frameMs = 1000 / 30) {
  const C = run?.channels || {}, X = C[`sem_${name}_x`], Y = C[`sem_${name}_y`];
  if (!X || !Y || !(poly?.length >= 3)) return null;
  const at = (c, t) => { const j = frameIx(c.t, t, frameMs * 0.75); return j >= 0 ? c.v[j] : NaN; };
  const img = (t) => [at(X, t) + (C.cam_x ? at(C.cam_x, t) : 0), at(Y, t) + (C.cam_y ? at(C.cam_y, t) : 0)];
  const a = img(from), b = img(to);
  if (![...a, ...b].every((v) => v === v)) return null;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return poly.map(([x, y]) => [x + dx, y + dy]);
}

/** The params an add sends to tracker t: the run's own when t tracked the run, else t's own settings (own); only keys t has, each
 *  with a value its choices allow. Owner 2026-12-17: T after a SAM Track ROI sent the SAM run's primary 'len_over_width' to the
 *  points tracker, whose primary has no such choice, and the add failed. */
export function addParams(t, run, own = {}) {
  const src = t?.id === run?.tracker ? run?.params || {} : own || {};
  return Object.fromEntries(Object.entries(src).filter(([k, v]) => { const p = t?.params?.find((x) => x.key === k); return !!p && (!p.choices || p.choices.includes(v)); }));
}
