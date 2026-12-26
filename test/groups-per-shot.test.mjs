// Task 5.7: groups stay on the shot they are drawn in; the Groups tool's take is that shot, and re-find reads the other shots of
// its action run (read.js runOf: one base span, a split base starts another run). No raw shot writer moves a group off its shot.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { T, shots, base, appWith } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { takeGroups, otherTakeGroups, priorFor, setTakeGroups } from '../src/features/tracking/groups.js';
import { setCutaway, dragCut, removeCutAt } from '../src/features/timeline/shotlist.js';

const poly = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]];
const g = (name, t, x = {}) => ({ name, poly, pinned: true, ...(t != null && { t_ms: t }), ...x });
const AN1 = (t0) => base('AN1', t0, { path: pathOfAct('AN1') });
const names = (l) => l.map((x) => x.name).sort();

test('re-find: groups drawn on shot 1 are the prior for shot 2 under the same base, not across a split', () => {
  const sh = shots([1000, 1000, 1000], [{ groups: [g('c1_penis', 500, { who: 'c1', part: 'penis' }), g('c2_tail', 600, { off: true })] }]);
  const one = T({ shots: sh, marks: [AN1(0)] });
  assert.deepEqual(names(takeGroups(one, 0)), ['c1_penis', 'c2_tail'], 'the take is the shot');
  assert.deepEqual(takeGroups(one, 1), [], 'the next shot of the run has none of its own');
  assert.deepEqual(names(otherTakeGroups(one, 1)), ['c1_penis', 'c2_tail']);
  assert.deepEqual(priorFor(one, 1).map((p) => [p.name, p.who, p.part]), [['c1_penis', 'c1', 'penis']], 'a group toggled off is no clue');
  assert.deepEqual(priorFor(one, 0), [], 'the shot with the groups needs none');
  assert.equal(priorFor(one, 2).length, 1, 'the whole run');
  const split = T({ shots: sh, marks: [AN1(0), AN1(2000)] });
  assert.equal(priorFor(split, 1).length, 1);
  assert.deepEqual(priorFor(split, 2), [], 'a split base starts another run: nothing to re-find from');
  assert.deepEqual(priorFor(T({ shots: sh }), 1), [], 'no base: each shot is its own run');
});

test('otherTakeGroups: the nearest shot first; setTakeGroups writes only that shot', () => {
  const sh = shots([1000, 1000, 1000], [{ groups: [g('a', 100)] }, {}, { groups: [g('b', 2900)] }]);
  const t = T({ shots: sh, marks: [AN1(0)] });
  assert.deepEqual(otherTakeGroups(t, 1).map((x) => x.name), ['a', 'b'], '1000 - 100 < 2900 - 1000');
  const n = setTakeGroups(sh, 1, [g('c', 1500)]);
  assert.deepEqual(n.map((s) => (s.groups || []).map((x) => x.name)), [['a'], ['c'], ['b']]);
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, D, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [D, M] = await Promise.all(['/src/app/doc.svelte.js', '/dev/mock-app.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

test('raw shot writers keep a group on the later shot of a multi-shot run, with or without a frame', () => {
  const d = new D.Doc();
  d.load({ shots: shots([4000, 4000], [{}, { groups: [g('c2_penis'), g('c1_hips', 5000)] }]), marks: [AN1(0)] });
  const kept = (why) => { assert.equal(d.shots[0].groups, undefined, why); assert.deepEqual(names(d.shots[1].groups), ['c1_hips', 'c2_penis'], why); };
  d.shots = setCutaway(d.shots, 0, 'scene'); kept('setCutaway');
  d.shots = d.shots.map((s, k) => (k ? s : { ...s, cum: [{ t: 1000, score: 0.9 }] })); kept('withCum / clearCum (a shot map)');
  d.shots = dragCut(d.shots, 1, 4500); kept('dragCut (CutLinesLane, FilmstripLane)');
  d.shots = d.shots.map((s, k) => (k ? s : { ...s, verdict: 'exact' })); kept('a shot map');
  d.shots = removeCutAt(d.shots, 1);
  assert.deepEqual(names(d.shots[0].groups), ['c1_hips', 'c2_penis'], 'a merge keeps both');
});

test('the Groups tool and re-find read the shot and its run in the app', async () => {
  const app = appWith(M, { shots: shots([4000, 4000], [{ groups: [g('c1_penis', 1000, { who: 'c1', part: 'penis' })] }]), marks: [AN1(0)] });
  assert.deepEqual(names(takeGroups(app.doc.timeline, 0)), ['c1_penis']);
  assert.equal(priorFor(app.doc.timeline, 1).length, 1);
  const { groupsFor } = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
  const G = groupsFor(app);
  G.scene = 1;
  assert.deepEqual(G.all, [], 'shot 2 shows only its own groups');
  G.scene = 0;
  assert.deepEqual(names(G.all), ['c1_penis']);
});
