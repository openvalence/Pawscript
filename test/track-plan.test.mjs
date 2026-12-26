// "Track every action": the plan read from the timeline (lib/track-plan.js): the action line's runs and the shots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTracks, planSummary, scenesLabel } from '../src/lib/track-plan.js';
import { trackCuts } from '../src/lib/protocol.js';
import { fromScenes, T, shots, base as mark } from './timeline-fixtures.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

// 1 s shots in the old scene shape (join = the same action run), as a timeline
const sc = (...xs) => { let t = 0; return xs.map((x) => { const s = { start_ms: t, end_ms: t + 1000, ...x }; t += 1000; return s; }); };
const tl = (...xs) => fromScenes(sc(...xs));
const A = { tags: ['anal', 'penetration'] }, J = { join: true };
const trackers = [{ id: 'tapnext_points', name: 'TAPNext', roi: 'box_or_points' }, { id: 'sam2_mask', name: 'SAM', roi: 'box' }, { id: 'lk_box', name: 'LK', roi: 'box' }];
const box = { kind: 'box', x: 0.2, y: 0.2, w: 0.3, h: 0.3, t_ms: 500 };
const base = { trackers, trackerId: 'tapnext_points', params: { box_points: 1024 }, roi: box };
const brief = (p) => p.map((x) => [x.label, x.action, x.tracker, x.segments]);

test('track plan reads the action line and shots: a cutaway under the action is out of every segment, bridged', () => {
  const p = planTracks(tl(A, { tags: ['cutaway'], ...J }, J), base);
  assert.deepEqual(brief(p), [['S1 + S3', 'track', 'tapnext_points', [[0, 1000], [2000, 3000]]], ['S2', 'skip', '', []]]);
  assert.equal(p[0].roi, box);
  assert.deepEqual(p[0].params, { box_points: 1024 });   // the panel's params (TAPNext 512 / 1024 lives there)
  assert.match(p[0].reason, /continues across S2 \(cutaway\)/);
  assert.equal(p[1].reason, 'cutaway: bridged from the shots around it');
  // no action over them: three items, the cutaway muted
  const m = planTracks(tl({}, { tags: ['cutaway'] }, {}), base);
  assert.deepEqual(m.map((x) => [x.label, x.action]), [['S1', 'track'], ['S2', 'skip'], ['S3', 'track']]);
  assert.equal(m[1].reason, 'cutaway: muted, nothing carried');
  // a timing cutaway is tracked for its turn times, inside the action's segment
  const t = tl(A, { tags: ['cutaway'], ...J }, J);
  t.shots = t.shots.map((s, i) => (i === 1 ? { ...s, cutaway: 'timing' } : s));
  assert.deepEqual(brief(planTracks(t, base)), [['S1–S3', 'track', 'tapnext_points', [[0, 3000]]]]);
});

test('internal view in the middle of an action: SAM area item of its own, the action around it is one item', () => {
  const desc = { tags: [{ tag: 'penis', score: 0.9, box: [0.4, 0.4, 0.2, 0.2] }] };
  const p = planTracks(tl(A, { tags: ['internal'], describe: desc, ...J }, J), base);
  assert.deepEqual(brief(p), [['S1 + S3', 'track', 'tapnext_points', [[0, 1000], [2000, 3000]]], ['S2', 'track', 'sam2_mask', [[1000, 2000]]]]);
  assert.deepEqual(p[1].roi, { kind: 'box', x: 0.4, y: 0.4, w: 0.2, h: 0.2 });
  assert.deepEqual(p[1].params, { primary: 'area', pipe_invert: true });
  assert.equal(p[1].name, 'SAM · area');
  assert.match(p[1].reason, /the bounds Describe found/);
  assert.match(p[0].reason, /S2 \(internal\)/);
  // no describe box: it needs one; the action still tracks
  const iv = tl(A, { tags: ['internal'], ...J }, J), q = planTracks(iv, base);
  assert.equal(q[1].action, 'needs-roi');
  assert.equal(q[1].reason, 'X-ray view: paint the inserted part with Groups');
  assert.equal(q[1].seekMs, 1500);
  // a box drawn on the internal view: SAM takes it, the action shots now need their own
  const drawn = { ...box, t_ms: 1200 }, r = planTracks(iv, { ...base, roi: drawn });
  assert.deepEqual(r.map((x) => [x.label, x.action]), [['S1 + S3', 'needs-roi'], ['S2', 'track']]);
  assert.equal(r[1].roi, drawn);
  assert.match(r[0].reason, /painted on an X-ray view/);
  // SAM not installed: the internal view is tracked like any shot of the run
  const noSam = planTracks(iv, { ...base, trackers: trackers.filter((t) => t.id !== 'sam2_mask') });
  assert.deepEqual(brief(noSam), [['S1–S3', 'track', 'tapnext_points', [[0, 3000]]]]);
});

test('needs-roi: the panel tracker needs one and none is drawn; a roi-less tracker never does', () => {
  const p = planTracks(tl({}, {}), { ...base, roi: null });
  assert.deepEqual(p.map((x) => x.action), ['needs-roi', 'needs-roi']);
  assert.match(p[0].reason, /TAPNext: paint the part with Groups/);
  const none = planTracks(tl({}), { ...base, trackers: [{ id: 'flow', name: 'Flow', roi: 'none' }], trackerId: 'flow', roi: null });
  assert.equal(none[0].action, 'track');
  assert.equal(none[0].roi, null);
  assert.equal(planTracks(tl({}), { ...base, trackerId: 'lk_box', roi: { kind: 'points', points: [[0.5, 0.5]] } })[0].action, 'needs-roi');
});

test('done: a shot linked to a live run, or wholly covered by a tracker run (not a camera reference); force re-tracks', () => {
  const s = tl(A, { tags: ['cutaway'], ...J }, J, {});
  const links = [{ t0: 0, t1: 1000, run: 'run3', channel: 'primary' }, { t0: 3000, t1: 4000, run: 'gone', channel: 'primary' }];
  const p = planTracks(s, { ...base, links, runs: [{ id: 'run3', t0: 0, t1: 1000 }] });
  assert.deepEqual(brief(p), [['S1 + S3', 'track', 'tapnext_points', [[2000, 3000]]], ['S2', 'skip', '', []], ['S4', 'track', 'tapnext_points', [[3000, 4000]]]]);   // a link to a gone run does not count
  assert.match(p[0].reason, /S1 already done/);
  const all = planTracks(s, { ...base, links, runs: [{ id: 'run3', t0: 0, t1: 1000 }, { id: 'run5', t0: 1000, t1: 4000 }, { id: 'cam', t0: 0, t1: 4000, tag: 'camera' }] });
  assert.deepEqual(all.map((x) => [x.label, x.action]), [['S1 + S3', 'done'], ['S2', 'skip'], ['S4', 'done']]);
  assert.equal(all[0].reason, 'linked to run3 (+1)');
  assert.equal(all[2].reason, 'covered by run5');
  assert.deepEqual(planTracks(s, { ...base, links, runs: [{ id: 'run3', t0: 0, t1: 4000 }], force: true }).map((x) => x.action), ['track', 'skip', 'track']);
});

test('the shots\' camera: the item\'s default signal (runs-channel.js cameraDefault picks it after the run)', () => {
  const t = T({ shots: shots([1000, 1000, 1000, 1000], [{ type: 'moving' }, { cutaway: 'scene' },
    { type: 'turntable' }, { type: 'static' }]), marks: normMarks([mark('AN1', 0, { t1: 3000 })]) });
  const p = planTracks(t, base);
  assert.deepEqual(p.map((x) => [x.label, x.signal]), [['S1 + S3', 'proj_cam, who_pair_proj / fused'], ['S2', ''], ['S4', '']]);
  assert.deepEqual(p[0].cameras, ['move', 'orbit']);
  const r = T({ shots: shots([1000], [{ type: 'reciprocal' }]) });
  assert.deepEqual([planTracks(r, base)[0].cameras, planTracks(r, base)[0].signal], [['reciprocal'], 'proj'], 'Rides the stroke');
});

test('nothing marked: every shot is tracked on its own; no shots: one item over the range; blank holds', () => {
  assert.deepEqual(planTracks(tl({}, {}, {}), base).map((x) => [x.label, x.action]), [['S1', 'track'], ['S2', 'track'], ['S3', 'track']]);
  assert.deepEqual(brief(planTracks(T(), { ...base, range: { t0: 0, t1: 9000 } })), [['Whole range', 'track', 'tapnext_points', [[0, 9000]]]]);
  assert.deepEqual(planTracks(T(), base), []);
  assert.equal(planTracks(tl({}, { kind: 'blank' }, {}), base)[1].reason, 'blank: hold');
});

test('range + panelOnly (manual T): only the shots the range touches, clipped; every piece takes the panel tracker', () => {
  const p = planTracks(tl({}, { tags: ['cutaway'] }, { tags: ['internal'] }, J, {}), { ...base, range: { t0: 500, t1: 3500 }, panelOnly: true, force: true });
  // panelOnly: the internal view is an ordinary shot here, so S4 (its run) joins it
  assert.deepEqual(brief(p), [['S1', 'track', 'tapnext_points', [[500, 1000]]], ['S2', 'skip', '', []], ['S3–S4', 'track', 'tapnext_points', [[2000, 3500]]]]);
  assert.deepEqual([p[1].t0, p[1].t1], [1000, 2000]);
});

test('only: a selection of shots, the rest of their run walked over', () => {
  const p = planTracks(tl(A, J, J, { tags: ['oral', 'penetration'] }), { trackerId: 't', trackers: [{ id: 't', roi: 'none' }], only: [0, 2, 3] }).filter((x) => x.action === 'track');
  assert.deepEqual(p.map((x) => x.sceneIdx), [[0, 2], [3]]);
  assert.deepEqual(p[0].segments, [[0, 1000], [2000, 3000]]);
});

test('planSummary and scenesLabel', () => {
  const p = [...Array(12)].map(() => ({ action: 'track' })).concat([...Array(3)].map(() => ({ action: 'skip' })), [{ action: 'needs-roi' }, { action: 'needs-roi' }], [...Array(4)].map(() => ({ action: 'done' })));
  assert.equal(planSummary(p), '12 to track · 3 skipped · 2 need paint · 4 done');
  assert.equal(planSummary([{ action: 'needs-roi' }]), '1 needs paint');
  assert.equal(planSummary([]), '');
  assert.equal(scenesLabel([0, 1, 2, 5, 7, 8]), 'S1–S3 + S6 + S8–S9');
});

test('grid: with grid points given, a missing box becomes the whole-frame grid instead of needs-roi (action and internal shots; points-only trackers still ask)', () => {
  const trackers = [{ id: 'tapnext_points', roi: 'box_or_points' }, { id: 'cotracker_points', roi: 'box_or_points' }, { id: 'sam2_mask', roi: 'box' }, { id: 'lk_two_point', roi: 'points' }];
  const t = T({ shots: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 9000, tags: ['internal'] }] });
  const p = planTracks(t, { trackers, trackerId: 'tapnext_points', params: { model: '512' }, grid: { points: 1024 } });
  assert.deepEqual(p.map((x) => [x.action, x.tracker, x.roi.w, x.params.box_points, x.params.model, !!x.grid]), [['track', 'tapnext_points', 1, 1024, '512', true], ['track', 'tapnext_points', 1, 1024, '512', true]]);
  assert.match(p[1].reason, /X-ray view, nothing painted: whole-frame grid/);
  const q = planTracks(t, { trackers, trackerId: 'cotracker_points', grid: { points: 9999 } });   // capped at 4096, offline for CoTracker
  assert.equal(q[0].params.box_points, 4096); assert.equal(q[0].params.mode, 'offline');
  assert.equal(planTracks(t, { trackers, trackerId: 'lk_two_point', grid: { points: 512 } })[0].action, 'needs-roi');
  assert.equal(planTracks(t, { trackers, trackerId: 'tapnext_points' })[0].action, 'needs-roi');   // no grid option: the old rule
});

test('exposed: tracked (not skipped, even as an intro) with a points tracker on the whole-frame grid, for the seeded penis / balls groups', () => {
  const s = tl({ tags: ['exposed'], kind: 'still' }, { tags: ['exposed'] }, { kind: 'still' });
  const p = planTracks(s, { ...base, trackerId: 'lk_box', grid: { points: 768 } });
  assert.deepEqual(p.map((x) => [x.label, x.action, x.tracker, !!x.grid]), [['S1', 'track', 'tapnext_points', true], ['S2', 'track', 'tapnext_points', true], ['S3', 'skip', '', false]], 'the still after them: a guessed outro, left holding still');
  assert.equal(p[2].reason, 'outro: a guess, holds still');
  assert.deepEqual(p[0].roi, { kind: 'box', x: 0, y: 0, w: 1, h: 1 });   // the whole frame even with a box drawn elsewhere
  assert.equal(p[0].params.box_points, 768);
  assert.match(p[0].reason, /^exposed: track for the throb \(penis\/balls scale\)/);
  // the panel's points tracker keeps its params
  const q = planTracks(s, base);
  assert.deepEqual(q.map((x) => x.action), ['track', 'track', 'skip']);
  assert.equal(q[0].params.box_points, 512);   // no grid option: the grid's default point count
  assert.equal(q[0].params.box_seed, 'grid');
});

test('a guessed intro / outro is left out of a Track over several shots; alone, or with parts he painted, it is tracked; a guessed after always is', () => {
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } }, still = { kind: 'still' };
  const of = (...facts) => T({ shots: shots(facts.map(() => 3000), facts), marks: normMarks([mark('AN1', 3000, { path: pathOfAct('AN1'), t1: 6000 })]) });
  const acts = (t, o = {}) => planTracks(t, { ...base, force: true, panelOnly: true, ...o }).map((x) => [x.label, x.action]);
  const t = of(quiet, {}, quiet, still);
  assert.deepEqual(acts(t), [['S1', 'skip'], ['S2', 'track'], ['S3', 'track'], ['S4', 'skip']]);
  assert.deepEqual(planTracks(t, base).filter((x) => x.action === 'skip').map((x) => x.reason), ['intro: a guess, holds still', 'outro: a guess, holds still']);
  assert.deepEqual(acts(t, { range: { t0: 0, t1: 6000 } }), [['S1', 'skip'], ['S2', 'track']], 'a range over two shots');
  for (const i of [0, 2, 3]) {
    assert.deepEqual(acts(t, { range: { t0: i * 3000, t1: (i + 1) * 3000 } }), [[`S${i + 1}`, 'track']], 'T on it alone');
    assert.deepEqual(acts(t, { only: [i] }), [[`S${i + 1}`, 'track']], 'selected alone');
  }
  assert.deepEqual(acts(of({ ...quiet, groups: [{ name: 'c2_penis', source: 'user' }] }, {}))[0], ['S1', 'track'], 'he painted parts in it');
});
