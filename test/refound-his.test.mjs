// paw-bi9gx through the store: whose a re-found group is goes by the group it was found from (groups.js isHis). Track's re-find
// after a cut (refindGroups) and the Groups tool's Suggest hand the prior to suggestedGroups, so a copy of his painted group is
// his and a copy of a proposal is not; a fresh Track's run.painted names the copy's channel. A project saved before copies
// carried `his` gets it once on load (project-logic.js appDocFrom, groups.js refoundHis); one saved after never runs it again.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from '../experiments/anchors/measure.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { parse } from '../src/lib/io/index.js';

let server, M, T, GS, L;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, GS, L] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/app/project-logic.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const poly = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]];
const g = (name, part, t_ms, source, x = {}) => ({ name, who: 'c1', part, poly, pinned: true, t_ms, source, ...x });
const media = { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 20000, fps: 30, isVfr: false, width: 640, height: 360 };
const marks = [{ id: 'baseAN10', kind: 'base', tag: 'AN1', t0: 0, path: pathOfAct('AN1') }];
// one action, two shots: his c1_penis and an unaccepted c1_hips proposal on shot 1, shot 2 empty
const SHOTS = () => [{ start_ms: 0, end_ms: 10000, groups: [g('c1_penis', 'penis', 5000, 'user'), g('c1_hips', 'hips', 5000, 'tagger', { score: 0.9 })] }, { start_ms: 10000, end_ms: 20000 }];
// what the sidecar answers for a re-find (suggest_groups with prior): every prior entry found again, under its name
const refound = (req, t) => ({ result: { t_ms: t, groups: (req.prior || []).map((p) => ({ name: p.name, who: p.who, part: p.part, poly: p.poly, score: 0.8, source: 'tagger', pinned: true, unconfirmed: true, prior: p.name })) } });
const run0 = CASES.flipStart(), chans = run0.channels, ts = Array.from(Object.values(chans)[0].t);
const tracked = { result: { samples: ts.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 10000, sign: 1 }, { start_ms: 10000, end_ms: 20000, sign: 1 }],
  channels: Object.fromEntries(Object.entries(chans).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])])), notes: [] } };

function store(shots = SHOTS(), m = marks, med = media) {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: med, shots, marks: m, ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.toast = () => {};
  app.loadBlocks({});
  tr.openVideo(media.path);
  app.tracking = tr;
  return { app, tr };
}
const his = (app, i) => (app.doc.shots[i].groups || []).map((x) => [x.name, !!x.his]);
const track = (tr, end = 20000) => tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [{ key: 'sem_groups' }] }, { start: 0, end }, { axis: 'auto', box_seed: 'grid' }, null, []);

test("Track's re-find after a cut: his group's copy is his, the proposal's copy is not; run.painted names his copy's channel", async () => {
  const { app, tr } = store(), reqs = [];
  tr.job = async (label, req) => { reqs.push(label); return label === 'groups' ? refound(req, 10000) : label === 'track' ? tracked : { canceled: true }; };
  const run = (await track(tr)).run;
  assert.deepEqual(reqs, ['groups', 'track']);
  assert.deepEqual(his(app, 1), [['c1_penis', true], ['c1_hips', false]]);
  assert.deepEqual(tr.run(run.id).painted, ['c1_penis', 'c1_penis2'], "his c1_penis and its copy on shot 2; neither of the proposal's");
});

test('Suggest on a shot with nothing of its own: the copy of his group is his, the proposal\'s copy is not', async () => {
  const { app, tr } = store();
  app.mode = 'track';
  app.player.timeMs = 10000;
  const G = GS.groupsFor(app);
  G.toggle(true);
  assert.equal(G.scene, 1);
  tr.job = async (label, req) => refound(req, req.t_ms);
  await G.suggest();
  assert.deepEqual(G.groups.map((x) => [x.name, !!x.his]), [['c1_penis', true], ['c1_hips', false]]);
});

// a project saved before this change: shot 2 holds copies re-found then (no `his`), shot 3 copies of shot 2's
const OLD_SHOTS = () => [SHOTS()[0], { start_ms: 10000, end_ms: 15000, groups: [g('c1_penis', 'penis', 10000, 'tagger', { unconfirmed: true, prior: 'c1_penis' }), g('c1_hips', 'hips', 10000, 'tagger', { unconfirmed: true, prior: 'c1_hips' })] },
  { start_ms: 15000, end_ms: 20000, groups: [g('c1_penis', 'penis', 15000, 'tagger', { unconfirmed: true, prior: 'c1_penis' })] }];
const text = (extra = {}) => JSON.stringify({ format: 'pawproj', version: 5, media, axes: { stroke: [] }, shots: OLD_SHOTS(), marks: { v: 1, list: marks }, knots: 'cycles', ...extra });
const hisOf = (d) => d.shots.map((s) => (s.groups || []).map((x) => [x.name, !!x.his]));

test('a project saved before copies said whose they are: his copies are his after load (once), a proposal\'s copy stays one; re-Track keeps them on run.painted', async () => {
  const d = L.appDocFrom(parse(text()), { path: 'C:/v/t.pawproj' });
  assert.deepEqual(hisOf(d), [[['c1_penis', false], ['c1_hips', false]], [['c1_penis', true], ['c1_hips', false]], [['c1_penis', true]]], 'shot 3: a copy of his copy');
  assert.equal(d.shots[0].groups[0].his, undefined, 'his painted group needs no mark');
  // a re-Track: the copies are on run.painted, the proposal's copy is not
  const { app, tr } = store(d.shots, d.marks);
  tr.job = async (label) => (label === 'track' ? tracked : { canceled: true });
  const run = (await track(tr)).run;
  assert.deepEqual(tr.run(run.id).painted, ['c1_penis', 'c1_penis2', 'c1_penis3']);
  // its next save says so: loaded again, nothing is read from the priors
  const pd = L.projectDoc(app.doc, { blocks: app.saveBlocks(), blockKeys: [...app.blocks.keys()] });
  assert.equal(pd.extra.refound, 'his');
  assert.deepEqual(hisOf(L.appDocFrom(parse(text({ refound: 'his' })), { path: 'C:/v/t.pawproj' })), [[['c1_penis', false], ['c1_hips', false]], [['c1_penis', false], ['c1_hips', false]], [['c1_penis', false]]],
    'a file saved after the change: never again (a copy he made a proposal of stays one)');
});

// the review's layouts: his c1_penis and a c1_hips proposal painted on shot 1 at `at`, every later shot of the action holding the
// copies re-found then (each copy's prior names the group of that name on the nearest other shot, often another copy). The copies
// of one group point at each other; each still comes from shot 1's, so his chain is his and the proposal's chain stays proposals.
for (const at of [500, 1000, 5000]) for (const cuts of [[0, 10000, 15000, 20000], [0, 10000, 12000, 14000, 16000, 30000]]) {
  test(`an old project, ${cuts.length - 1} shots (cuts ${cuts.join(', ')} ms), painted at ${at} ms: every copy of his group is his, every copy of the proposal is not; re-Track keeps them all`, async () => {
    const shots = cuts.slice(0, -1).map((a, i) => ({ start_ms: a, end_ms: cuts[i + 1], groups: i ? [g('c1_penis', 'penis', a, 'tagger', { unconfirmed: true, prior: 'c1_penis' }), g('c1_hips', 'hips', a, 'tagger', { unconfirmed: true, prior: 'c1_hips' })]
      : [g('c1_penis', 'penis', at, 'user'), g('c1_hips', 'hips', at, 'tagger', { score: 0.9 })] }));
    const med = { ...media, durationMs: cuts.at(-1) };
    const d = L.appDocFrom(parse(JSON.stringify({ format: 'pawproj', version: 5, media: med, axes: { stroke: [] }, shots, marks: { v: 1, list: marks }, knots: 'cycles' })), { path: 'C:/v/t.pawproj' });
    assert.deepEqual(hisOf(d), shots.map((_, i) => [['c1_penis', i > 0], ['c1_hips', false]]));
    const { tr } = store(d.shots, d.marks, med);
    tr.job = async (label) => (label === 'track' ? tracked : { canceled: true });
    const run = (await track(tr, cuts.at(-1))).run;
    assert.deepEqual(tr.run(run.id).painted, shots.map((_, i) => (i ? `c1_penis${i + 1}` : 'c1_penis')), 'every shot plays Track\'s timing for his part');
  });
}

// a copy whose prior still has its pre-v3 part name (the v3 rename on load renames name and part, never prior): his c1_hips became
// c1_torso, its copy is c1_torso with prior c1_hips. Both forms: the names master saved, and the old names converted on this load.
for (const [label, mine, copy] of [['saved after v3 (name c1_torso, prior c1_hips)', 'c1_torso', 'c1_torso'], ['old names (c1_hips, prior c1_hips)', 'c1_hips', 'c1_hips']]) {
  test(`an old project whose copy's prior is a pre-v3 name, ${label}: the copy is his and re-Tracks onto run.painted`, async () => {
    const part = mine.split('_')[1];
    const shots = [{ start_ms: 0, end_ms: 10000, groups: [g(mine, part, 5000, 'user')] },
      { start_ms: 10000, end_ms: 20000, groups: [g(copy, copy.split('_')[1], 10000, 'tagger', { unconfirmed: true, prior: 'c1_hips' })] }];
    const d = L.appDocFrom(parse(JSON.stringify({ format: 'pawproj', version: 5, media, axes: { stroke: [] }, shots, marks: { v: 1, list: marks }, knots: 'cycles' })), { path: 'C:/v/t.pawproj' });
    const names = d.shots.map((s) => s.groups.map((x) => x.name));
    assert.deepEqual(hisOf(d), [[[names[0][0], false]], [[names[1][0], true]]], `after load: ${JSON.stringify(names)}`);
    const { tr } = store(d.shots, d.marks);
    tr.job = async (lb) => (lb === 'track' ? tracked : { canceled: true });
    const run = (await track(tr)).run;
    assert.deepEqual(tr.run(run.id).painted, [names[0][0], `${names[1][0]}2`]);
  });
}
