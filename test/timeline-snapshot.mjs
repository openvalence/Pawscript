// paw-ynh8 (timeline Task 1.6): what every reader sees, as a digest, for a set of documents: old scene lists made the one timeline
// (T, timeline-fixtures.mjs fromScenes). test/fixtures/timeline-head.json holds it; test/timeline.test.mjs asserts it. Task 6.3: the
// documents moved here from test/regions-snapshot.mjs (deleted with the scenes model) and the digest reads T only (read.js), no view;
// its entries and values are the ones the scene readers recorded. Re-make (only on purpose):
//   node test/timeline-snapshot.mjs > test/fixtures/timeline-head.json
// Per document: per shot the where / what / view / camera / angle / ending tags, act kind, needs a where, ending, skip reason, inside
// an action run, range, tease; the derived endings, the action runs, Autorange's plan, fusion's acts per tracked piece (rederive
// runDerives over halves of every shot), the track plan, the span labels Track sends.
import { fromScenes } from './timeline-fixtures.mjs';
import { TAG, actKind, autoTags } from '../src/features/timeline/acts.js';
import { actionRuns, runOf, shotBase, shotActIds, shotEnding, shotSkip, shotView, endingAuto, tagSpansOf } from '../src/features/timeline/read.js';
import { shotCamera } from '../src/features/timeline/shotlist.js';
import { rangePlan } from '../src/lib/autorange.js';
import { runDerives } from '../src/lib/rederive.js';
import { planTracks } from '../src/lib/track-plan.js';

const D = (acts, extra = {}) => ({ summary: { acts, positions: [], views: [], count: 'two', species: ['canine'] }, tags: acts.map((tag) => ({ tag, score: 0.9 })), ...extra });
const NOBODY = { summary: { acts: [], positions: [], views: [], count: 'unknown', species: [] }, tags: [] };
const QUIET = { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] };
/** Contiguous shots from lengths (ms) and per-shot facts. */
function shots(lens, facts = []) {
  let t = 0;
  return lens.map((n, i) => { const s = { start_ms: t, end_ms: t + n, ...(facts[i] || {}) }; t += n; return s; });
}
/** A stroke script over [t0, t1): a turn every 250 ms. */
const strokes = (spans) => spans.flatMap(([a, b]) => { const out = []; for (let t = a + 50, k = 0; t < b - 50; t += 250, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; });

/** The documents as old scene lists ({scenes, fx?, script}). */
const SCENE_DOCS = {
  plain: { scenes: shots([4000, 5000, 3000, 6000], [
    { tags: ['anal', 'penetration'] },
    { describe: D(['fellatio']) },
    { describe: QUIET },
    { tags: ['handjob'] },
  ]), script: strokes([[0, 9000], [12000, 18000]]) },
  joined: { scenes: shots([3000, 3000, 2000, 4000, 4000, 3000], [
    { tags: ['vaginal', 'penetration'], describe: D(['vaginal_penetration']) },
    { join: true, split: 'camera' },
    { join: true },
    { join: false, describe: D(['anal_penetration']) },
    { join: true, describe: D(['fellatio']) },
    { join: false, tags: ['vaginal', 'penetration'] },
  ]), script: strokes([[0, 19000]]) },
  twoActs: { scenes: shots([5000, 4000, 4000, 6000, 3000], [
    { tags: ['anal', 'penetration', 'handjob'] },
    { tags: ['handjob', 'exposed'] },
    { tags: ['slit', 'penetration', 'grinding'] },
    { tags: ['anal', 'penetration', { id: 'handjob', t0: 14500, t1: 16000 }] },
    { join: true },
  ]), script: strokes([[0, 22000]]) },
  cutaways: { scenes: shots([4000, 1500, 4000, 2000, 3000, 1000, 4000], [
    { tags: ['anal', 'penetration'] },
    { join: true, fill: 'both' },
    { join: true },
    { join: true, fill: 'timing' },
    { join: true },
    { fill: 'before' },
    { tags: ['oral', 'penetration'] },
  ]), script: strokes([[0, 5500], [5500, 9500], [11500, 14500], [15500, 19500]]) },
  offscreen: { scenes: shots([4000, 2000, 4000, 2000, 4000], [
    { tags: ['vaginal', 'penetration'] },
    { join: true, tags: ['offscreen'] },
    { join: true },
    { tags: ['offscreen'] },
    { tags: ['vaginal', 'penetration'] },
  ]), script: strokes([[0, 4000], [6000, 10000], [12000, 16000]]) },
  blank: { scenes: shots([1000, 4000, 800, 5000, 1200], [
    { kind: 'blank' },
    { tags: ['oral', 'penetration'] },
    { kind: 'blank' },
    { tags: ['anal', 'penetration'], describe: D(['anal_penetration']) },
    { kind: 'blank' },
  ]), script: strokes([[1000, 5000], [5800, 10800]]) },
  structure: { scenes: shots([3000, 2000, 5000, 4000, 3000, 2000, 3000, 2500], [
    { kind: 'still', describe: NOBODY },
    { describe: QUIET, tags: ['intro'] },
    { tags: ['anal', 'penetration'], describe: D(['anal_penetration']) },
    { tags: ['idle'] },
    { tags: ['vaginal', 'penetration', '-idle'] },
    { describe: QUIET, tags: ['exposed', 'after'] },
    { describe: QUIET, tags: ['-after'] },
    { kind: 'still', describe: NOBODY },
  ]), script: strokes([[5000, 10000], [14000, 17000]]) },
  modifiers: { scenes: shots([6000, 5000, 4000, 3000], [
    { tags: ['anal', 'penetration'] },
    { join: true },
    { tags: ['vaginal', 'penetration'] },
    { describe: QUIET },
  ]), fx: [
    { id: 'm1', kind: 'orgasm', t0: 8000, t1: 10500, params: {} },
    { id: 'm2', kind: 'knotting', t0: 2000, t1: 5000, params: { mode: 'single' } },
    { id: 'm3', kind: 'idle', t0: 15000, t1: 18000, params: {} },
    { id: 'm4', kind: 'insertion', t0: 11000, t1: 12000, params: { to: 0 } },
  ], script: strokes([[0, 15000]]) },
  range: { scenes: shots([4000, 4000, 4000, 3000], [
    { tags: ['anal', 'penetration'], range: { lo: 20, hi: 70 } },
    { join: true },
    { tags: ['oral', 'penetration'], tease: true },
    { tags: ['vaginal', 'penetration'], range: { off: true } },
  ]), script: strokes([[0, 15000]]) },
  describe: { scenes: shots([3000, 3000, 4000, 4000], [
    { describe: D(['anal_penetration']), tags: ['-anal'] },
    { join: true, describe: D(['vaginal_penetration']) },
    { tags: ['fingering'] },
    { describe: D(['rimming', 'tongue_in_ass']), tags: ['-licking'] },
  ]), script: strokes([[0, 14000]]) },
  internal: { scenes: shots([4000, 2000, 4000], [
    { tags: ['anal', 'penetration'] },
    { join: true, tags: ['internal'] },
    { join: true },
  ]), script: strokes([[0, 10000]]) },
  // paw-ynh8 (timeline Task 1.6): the groups of a scene painted on two of its frames, and the camera the sidecar detected (one POV describe)
  groups: { scenes: shots([4000, 3000, 5000], [
    { tags: ['anal', 'penetration'], groups: [{ name: 'Top', t_ms: 1000 }, { name: 'Bottom', t_ms: 9000 }] },
    { join: true, groups: [{ name: 'Top', t_ms: 1000 }, { name: 'Bottom', t_ms: 9000 }] },
    { join: true, groups: [{ name: 'Top', t_ms: 1000 }, { name: 'Bottom', t_ms: 9000 }] },
  ]), script: strokes([[0, 12000]]) },
  camera: { scenes: shots([4000, 3000, 4000, 3000], [
    { tags: ['anal', 'penetration'], camera: [{ t0: 0, t1: 4000, kind: 'handheld' }] },
    { join: true, camera: [{ t0: 4000, t1: 7000, kind: 'pan' }] },
    { tags: ['oral', 'penetration'], camera: [{ t0: 7000, t1: 11000, kind: 'static' }], describe: D(['fellatio'], { tags: [{ tag: 'fellatio', score: 0.9 }, { tag: 'first_person_view', score: 0.9 }] }) },
    { tags: ['handjob'], camera: [{ t0: 11000, t1: 14000, kind: 'zoom' }] },
  ]), script: strokes([[0, 14000]]) },
};
/** The documents as T (the script kept beside it). */
export const DOCS = Object.fromEntries(Object.entries(SCENE_DOCS).map(([k, d]) => [k, { ...fromScenes(d.scenes, d.fx), script: d.script }]));

const ORDER = Object.fromEntries(Object.keys(TAG).map((id, i) => [id, i]));
const idOf = (e) => (typeof e === 'string' ? e : e?.id);
const detected = (s, cat) => autoTags(s).find((id) => TAG[id].cat === cat) ?? null;
/** Shot i's tags as the scene readers saw them: its view (a cutaway or blank shot is that; else an intro / outro ending), its where /
 *  what, its camera (shotCamera, else the detected one), its angle, its idle / after ending. TAG order; 'cutaway', 'blank', 'intro',
 *  'outro', 'idle' and 'after' are no tags any more and sort as the view / ending they were. */
function tagsOf(t, i) {
  const s = t.shots[i], v = shotView(t, i), e = shotEnding(t, i), out = [];
  const view = v === 'offscreen' ? 'cutaway' : v ?? (e === 'intro' || e === 'outro' ? e : null);
  if (view) out.push(view);
  out.push(...shotActIds(t, i));
  const cam = shotCamera(s) ?? detected(s, 'camera'), ang = idOf((s.tags || []).find((x) => TAG[idOf(x)]?.cat === 'angle')) ?? detected(s, 'angle');
  if (cam) out.push(cam);
  if (ang) out.push(ang);
  if (v !== 'offscreen' && (e === 'idle' || e === 'after')) out.push(e);
  const rank = (id) => ORDER[id] ?? (id === 'idle' || id === 'after' ? Infinity : -1);
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b));
}
const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k] ?? null]));
/** The digest of one timeline (T and its script). */
export function digest(t) {
  const L = t.shots || [], script = t.script || [];
  if (!L.length) return null;
  const shotsOut = L.map((_, i) => {
    const tags = tagsOf(t, i), ww = shotActIds(t, i), b = shotBase(t, i)?.mark, st = shotView(t, i) === 'offscreen' ? null : shotEnding(t, i);
    return { tags, kind: actKind({ tags: ww }), needsWhere: !ww.some((id) => TAG[id].cat === 'where') && ww.some((id) => TAG[id].needsWhere), st, skip: shotSkip(t, i),
      join: runOf(t, i)[0] !== i, range: b?.range ?? null, tease: b?.tease ?? null };
  });
  const plan = rangePlan(t, script).map((p) => pick(p, ['i', 't0', 't1', 'lo', 'hi', 'lo1', 'hi1', 'rule', 'source', 'reason', 'family']));
  const pieces = L.flatMap((s) => { const m = Math.round((s.start_ms + s.end_ms) / 2); return [{ start_ms: s.start_ms, end_ms: m }, { start_ms: m, end_ms: s.end_ms }]; });
  const fusion = runDerives({ id: 'r1', range: { start: L[0].start_ms, end: L[L.length - 1].end_ms }, scenes: pieces }, t).map((d) => d?.acts ?? null);
  const track = planTracks(t, { trackerId: 'cotracker_points', trackers: [{ id: 'cotracker_points', roi: 'none' }] })
    .map((x) => pick(x, ['sceneIdx', 'action', 'segments', 'reason', 'signal', 'label']));
  return { shots: shotsOut, structureAuto: endingAuto(t), runs: actionRuns(t), plan, fusion, track, tagSpans: tagSpansOf(t) };
}
export const digestAll = (docs = DOCS) => Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, digest(d)]));

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) process.stdout.write(JSON.stringify(digestAll()));
