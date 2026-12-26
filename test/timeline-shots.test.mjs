// Shots (paw-2zy; Task 6.3: no scenes any more, an action run is read.js runOf): src/features/timeline/shots.js's selection and
// labels, the project file's shots, and the libs that read a run's shots.
import assert from 'node:assert/strict';
import test from 'node:test';
import { scenesFromSaved as cleanScenes } from '../src/features/timeline/shotlist.js';
import { stitchPoints } from '../src/lib/runs-channel.js';
import { parse as parseProject, serialize as serializeProject } from '../src/lib/io/index.js';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { actionRuns } from '../src/features/timeline/read.js';
import { docT, fromScenes } from './timeline-fixtures.mjs';

const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });
const grp = (name, t) => ({ name, poly: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], pinned: true, t_ms: t });

test('the project file: shots and marks save and load back the same; an empty span is dropped on load', () => {
  // Task 2.4: pawproj v5, shots and marks; an old file's scene data is dropped (Task 2.3): one action marked over two shots is
  // one action run, and saves back the same
  const pd = parseProject(serializeProject(projectDoc({ axes: { stroke: [] }, ...docT([S(0, 900, { tags: ['anal', 'penetration'] }), S(900, 1800, { tags: ['anal', 'penetration'], join: true })]), bookmarks: [], loops: [], ghosts: [], project: null })));
  const doc = appDocFrom(pd);
  assert.deepEqual(actionRuns({ shots: doc.shots, marks: doc.marks, fx: doc.fx, dur: 1800 }), [[0, 1]]);
  const again = appDocFrom(parseProject(serializeProject(projectDoc({ ...doc, axes: { stroke: [] }, bookmarks: [], loops: [], plan: [], ghosts: [], project: null }))));
  assert.deepEqual([again.shots, again.marks], [doc.shots, doc.marks]);
  assert.deepEqual(cleanScenes([S(0, 0), S(0, 900)]), [S(0, 900)]);
});

test('stitching carries the level across a hard cut inside a scene, not across a scene cut', () => {
  const strokes = (t0, t1, lo, hi) => { const o = []; for (let t = t0 + 250, k = 0; t < t1 - 40; t += 500, k++) o.push({ at: t, pos: k % 2 ? lo : hi }); return o; };
  const P = (...p) => { const a = p.flat(); return { at: Float64Array.from(a, (q) => q.at), pos: Float64Array.from(a, (q) => q.pos) }; };
  const run = { scenes: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], channels: {} };
  const pts = P(strokes(0, 5000, 10, 50), strokes(5000, 10000, 55, 95));
  const lvl = (p) => { const r = Array.from(p.at, (at, i) => ({ at, pos: p.pos[i] })).filter((q) => q.at >= 5300); return r.reduce((s, q) => s + q.pos, 0) / r.length; };
  const joined = stitchPoints(pts, run, [], {}, { T: fromScenes([S(0, 5000), S(5000, 10000, { join: true })]) });
  const apart = stitchPoints(pts, run, [], {}, { T: fromScenes([S(0, 5000), S(5000, 10000)]) });
  assert.ok(Math.abs(lvl(joined.points) - 30) < 8, `carried to the level before (${lvl(joined.points)})`);
  assert.ok(Math.abs(lvl(apart.points) - 75) < 8, `a scene cut keeps its own center (${lvl(apart.points)})`);
  assert.ok(joined.stitches[0].carry && !apart.stitches[0].carry);
});

test('groups per take: the Groups tool sees the groups drawn on its shot, writes keep the other shots (Task 5.7)', async () => {
  const { takeGroups, setTakeGroups, otherTakeGroups } = await import('../src/features/tracking/groups.js');
  const { T, base } = await import('./timeline-fixtures.mjs');
  const sh = [S(0, 1000, { groups: [grp('c1_penis', 500)] }), S(1000, 2000), S(2000, 3000, { groups: [grp('c1_penis', 2500)] })], t = T({ shots: sh, marks: [base('AN1', 0)] });
  assert.deepEqual(takeGroups(t, 1), [], 'a shot is its own take');
  assert.deepEqual(takeGroups(t, 2).map((g) => g.t_ms), [2500]);
  assert.deepEqual(otherTakeGroups(t, 2).map((g) => g.t_ms), [500], 'the other shots of its action run');
  const n = setTakeGroups(sh, 2, [grp('c2_hips', 2600)]);
  assert.deepEqual(n.map((x) => (x.groups || []).map((g) => g.t_ms)), [[500], [], [2600]]);
});

test('a signal pick reaches the scene\'s other shots on the run, not a camera-handling channel', async () => {
  const { inheritTargets } = await import('../src/features/timeline/shots.js');
  const l = fromScenes([S(0, 1000), S(1000, 2000, { join: true }), S(2000, 3000, { join: true }), S(3000, 4000)]);   // one action run over shots 0-2
  assert.deepEqual(inheritTargets(l, 0, { t0: 0, t1: 2600 }, 'sem_c1_penis_proj'), [1, 2]);
  assert.deepEqual(inheritTargets(l, 0, { t0: 0, t1: 2400 }, 'g2_proj'), [1], 'the run covers less than half of shot 3');
  assert.deepEqual(inheritTargets(l, 0, { t0: 0, t1: 4000 }, 'proj_cam'), [], 'camera handling stays per shot');
  assert.deepEqual(inheritTargets(l, 3, { t0: 0, t1: 4000 }, 'g1_proj'), [], 'another scene');
});

test('another shot of the action run: its groups are the prior; re-found ones keep their names, unconfirmed', async () => {
  const { priorFor, suggestedGroups, confirmGroup } = await import('../src/features/tracking/groups.js');
  const { suggestGroupsRequest } = await import('../src/lib/protocol.js');
  const g = (name, t, extra = {}) => ({ ...grp(name, t), ...extra });
  const { T, base } = await import('./timeline-fixtures.mjs');
  const l = T({ shots: [S(0, 1000, { groups: [g('c1_penis', 500, { who: 'c1', part: 'penis' }), g('c2_hand_l', 600, { who: 'c2', part: 'hand', side: 'l' }), g('c2_tail', 700, { off: true })] }), S(1000, 2000)], marks: [base('AN1', 0)] });
  assert.deepEqual(priorFor(l, 1).map((p) => [p.name, p.who, p.part, p.side]).sort(), [['c1_penis', 'c1', 'penis', undefined], ['c2_hand_l', 'c2', 'hand', 'l']], 'a group toggled off is no clue');
  assert.deepEqual(priorFor(l, 0), [], 'the shot with the groups needs none');
  assert.deepEqual(priorFor({ ...l, marks: [base('AN1', 0), base('AN1', 1000)] }, 1), [], 'a split base: another run');
  const res = { groups: [{ name: 'c1_penis', who: 'c1', part: 'penis', poly: grp('', 0).poly, unconfirmed: true, prior: 'c1_penis' }, { name: 'c1_penis', poly: grp('', 0).poly }] };
  const out = suggestedGroups(res, 1200, [], () => ({ w: 1, h: 1, rle: [0, 1] }));
  assert.deepEqual(out.map((x) => [x.name, !!x.unconfirmed, x.t_ms]), [['c1_penis', true, 1200], ['c1_penis2', false, 1200]], 'a re-found one keeps its name; a fresh one gets a free name');
  assert.equal(confirmGroup(out[0]).unconfirmed, undefined); assert.equal(confirmGroup(out[1]), out[1]);
  assert.deepEqual(suggestGroupsRequest({ video: 'v', t_ms: 1, prior: priorFor(l, 1) }).prior.length, 2);
  assert.equal('prior' in suggestGroupsRequest({ video: 'v', t_ms: 1 }), false);
});

// ---- paw-k2u: shots are first-class in the selection ----
test('selection reducer: click, Shift range, Ctrl toggle, box, all / invert', async () => {
  const M = await import('../src/features/timeline/shots.js');
  const l = [S(0, 10), S(10, 20), S(20, 30), S(30, 40), S(40, 50)];
  let sel = M.selShot(1);
  assert.deepEqual(sel, { active: 1, shots: [1] });
  sel = M.selExtend(l, sel, 4);
  assert.deepEqual(sel, { active: 1, shots: [1, 2, 3, 4] }, 'Shift: the active one stays');
  sel = M.selToggle(l, sel, 3);
  assert.deepEqual(sel, { active: 1, shots: [1, 2, 4] });
  sel = M.selToggle(l, sel, 1);
  assert.deepEqual(sel, { active: 4, shots: [2, 4] }, 'the active one went out: the last one is active');
  assert.deepEqual(M.selToggle(l, M.NO_SEL, 0), { active: 0, shots: [0] });
  assert.deepEqual(M.selExtend(l, M.NO_SEL, 2), { active: 2, shots: [2] }, 'Shift with nothing selected: that shot');
  assert.deepEqual(M.selBox(l, 15, 35), { active: 1, shots: [1, 2, 3] });
  assert.deepEqual(M.selBox(l, 45, 41, 'add', { active: 0, shots: [0] }).shots, [0, 4]);
  assert.deepEqual(M.selBox(l, 0, 25, 'sub', { active: 1, shots: [1, 2, 3] }), { active: 3, shots: [3] });
  assert.deepEqual(M.selAll(l).shots, [0, 1, 2, 3, 4]); assert.deepEqual(M.selInvert(l, { active: 0, shots: [0, 1] }).shots, [2, 3, 4]);
  assert.deepEqual(M.cleanSel(l.slice(0, 2), { active: 4, shots: [1, 4] }), { active: 1, shots: [1] }, 'an edit shortened the list');
});

test('what the selection is called', async () => {
  const M = await import('../src/features/timeline/shots.js');
  const l = [S(0, 10), S(10, 20), S(20, 30), S(30, 40), S(40, 50)];
  // paw-2lp7.5: shots are numbered 1, 2, 3 through the video (owner: "shots are just 123"), no scene in the words
  assert.equal(M.selText(l, [0, 1, 2]), 'Shots 1 to 3'); assert.equal(M.selText(l, [0, 1, 2, 3, 4]), 'Shots 1 to 5');
  assert.equal(M.selText(l, [1]), 'Shot 2'); assert.equal(M.selText(l, [1, 2]), 'Shots 2 to 3');
  assert.equal(M.selText(l, [0, 2]), '2 shots'); assert.equal(M.selText(l, [2, 3]), 'Shots 3 to 4');
  assert.deepEqual(l.map((_, k) => M.shotLabel(l, k)), ['1', '2', '3', '4', '5']); assert.equal(M.shotLabel(l, 9), '');
});
