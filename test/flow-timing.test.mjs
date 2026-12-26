// paw-2lwvl: Track's default turn timing from the flow field (lib/flow-timing.js through runs-channel.js channelPatch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRun, newFrames, channelOf } from '../src/lib/runs.js';
import { BLEND_MS } from '../src/lib/signal-source.js';
import { indexRepeats } from '../src/features/timeline/repeats.js';
import { fistingScene, T as TF } from './fusion-synth.mjs';
import { channelPatch } from '../src/lib/runs-channel.js';
import { flowAim, healthyParts, healthyDrawn, paintedOf, pointsR, flowPlays, PINS, trackPin } from '../src/lib/flow-timing.js';
import { trackGroups, setGroups, priorFor, suggestedGroups, encodeMask, rasterPoly, acceptGroup, isHis, setTakeGroups } from '../src/features/tracking/groups.js';
import { fromScenes, T, shots, base } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { splitSeeds, sidecarNames, paintedChannels } from '../src/lib/runs-add.js';
import { handScript } from '../src/lib/hand.js';
import { decodeRuns, encodeRuns } from '../src/lib/runs-file.js';
import { Detector } from '../src/app/fixlog.js';

// two 10 s scenes on a 500 ms half stroke. Track's turns wander off the beat by up to 120 ms (the parts it tracks lead and lag);
// flow's keep an even 500 ms. Track plays from a top, flow from a bottom: they run against each other.
const SC = [{ start_ms: 0, end_ms: 10000, sign: 1 }, { start_ms: 10000, end_ms: 20000, sign: 1 }];
const track = [], flow = [];
for (const a of [0, 10000]) {
  for (let k = 0; k < 19; k++) track.push({ at: a + 250 + 500 * k + Math.round(120 * Math.sin(k)), pos: k % 2 ? 10 : 90 });
  for (let t = a + 250, k = 0; t < a + 9800; t += 500, k++) flow.push({ at: t, pos: k % 2 ? 80 : 20 });
}
const nCh = (ok) => { const out = []; for (let t = 0; t < 20000; t += 40) out.push([t, ok(t) ? 40 : 0]); return out; };
const make = (extra = {}, ch = {}) => makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext' }, params: { box_seed: 'grid' }, range: { start: 0, end: 20000 }, roi: null,
  result: { samples: [[0, 0.5], [19999, 0.5]], points: track, scenes: SC, channels: ch, ...extra }, frames: newFrames(), runs: [] });
const inScene = (p, k) => [...p.at].map((t, j) => [t, p.pos[j]]).filter(([t]) => t >= SC[k].start_ms && t < SC[k].end_ms);
const compose = (run, derives = [], ctx = {}) => channelPatch(run, run.channel, {}, [], { derives, ...ctx });

test('a plain Track plays flow\'s even turns, not Track\'s drifting ones', () => {
  const p = compose(make({ flow }));
  assert.deepEqual(p.flowScenes, [true, true]);
  const q = inScene(p.points0, 0), gaps = q.slice(1).map((x, j) => x[0] - q[j][0]);
  assert.ok(gaps.every((g) => g === 500), `even turns: ${gaps}`);
  assert.deepEqual(q.slice(0, 3), [[250, 20], [750, 80], [1250, 20]], 'sparse scene: flow keeps its own sign');
  assert.ok(p.lane.t.length > 0, 'the lane draws what plays');
});

test('Track keeps two healthy parts: flow is flipped to agree with Track\'s direction', () => {
  const healthy = { sem_penis_n: nCh(() => true), sem_c1_hips_n: nCh(() => true) };
  assert.equal(healthyParts(make({}, healthy), 0, 10000), 2);
  assert.equal(healthyParts(make({}, { sem_penis_n: nCh((t) => t % 1000 < 300), sem_hips_n: nCh(() => true) }), 0, 10000), 1, 'a part lost on 70 % of the samples is not healthy');
  assert.equal(healthyParts(make({}, { sem_tail_n: nCh(() => true), sem_hips_n: nCh(() => true) }), 0, 10000), 1, 'only penis / balls / hips count');
  const p = compose(make({ flow }, healthy));
  const q = inScene(p.points0, 0);
  assert.deepEqual(q.slice(0, 2), [[250, 80], [750, 20]]);
  assert.ok(pointsR(q, track.map((x) => [x.at, x.pos]), 0, 10000) > 0);
});

test('the shot\'s own pick wins: Fused / Tracker\'s choice give Track\'s own timing back, Flow timing keeps flow', () => {
  const run = make({ flow }), mine = inScene({ at: Float64Array.from(track, (x) => x.at), pos: Float64Array.from(track, (x) => x.pos) }, 0);
  for (const source of ['primary', 'fused']) {
    const p = compose(run, [{ source, smart: true, match: true }, { smart: true, match: true }]);
    assert.deepEqual(p.flowScenes, [false, true], source);
    assert.deepEqual(inScene(p.points0, 0), mine, `${source}: Track's points`);
  }
  assert.deepEqual(compose(run, [{ smart: false }]).flowScenes, [false, true], 'Smart stroke off on purpose: Track');
  assert.deepEqual(compose(run, [{ source: 'flow', smart: false }]).flowScenes, [true, true], 'picked: flow');
  assert.ok(flowPlays(run, null) && !flowPlays(run, { source: 'shaft' }), 'a Shaft pick plays the mask shaft');
});

// paw-bi9gx: groups he painted are the strongest pin he gives (what to follow). Where Smart stroke fuses them and Track keeps
// them, the scene plays Track's timing (the fused stroke), not flow's; a run with one group in all has nothing fused and keeps flow
test('Smart stroke fusing groups he painted that Track keeps: Track\'s timing there, flow elsewhere', () => {
  const xy = (g, ph, n = () => true) => {
    const x = [], y = [];
    for (let t = 0; t < 20000; t += 40) { x.push([t, 0.5]); y.push([t, 0.5 + 0.1 * Math.sin((2 * Math.PI * t) / 1300 + ph)]); }
    return { [`sem_${g}_x`]: x, [`sem_${g}_y`]: y, [`sem_${g}_n`]: nCh(n) };
  };
  const smart = [{ smart: true }, { smart: true }], gaps = (q) => q.slice(1).map((x, j) => x[0] - q[j][0]);
  const mine = (run, painted = ['c1_hand_r', 'c2_penis', 'c1_head']) => Object.assign(run, { painted });   // runTrack: paintedOf(trackGroups)
  const two = mine(make({ flow }, { ...xy('c1_hand_r', 0, (t) => t < 10000), ...xy('c2_penis', 0.3, (t) => t < 10000) }));
  assert.deepEqual(healthyDrawn(two, 0, 10000).sort(), ['c1_hand_r', 'c2_penis']);
  assert.deepEqual(healthyDrawn(two, 10000, 20000), [], 'lost in scene 2');
  const p = compose(two, smart);
  assert.deepEqual(p.flowScenes, [false, true]);
  assert.deepEqual(p.paintKept, [true, false], 'what the Track toast reads');
  assert.ok(p.sceneChannels[0] === 'fused' && !gaps(inScene(p.points0, 0)).every((g) => g === 500), "scene 1: the fused stroke's turns");
  assert.ok(gaps(inScene(p.points0, 1)).every((g) => g === 500), "scene 2: flow's");
  assert.deepEqual(compose(two).flowScenes, [true, true], 'Smart off (nothing fused): flow');
  const pick = compose(two, smart.map((d) => ({ ...d, source: 'flow' })));
  assert.deepEqual([pick.flowScenes, pick.paintKept], [[true, true], null], 'his Flow timing pick wins');
  // a run with one group in all: nothing fused, Smart plays the sidecar's pick, flow's timing stays
  const one = compose(mine(make({ flow }, xy('c2_penis', 0))), smart);
  assert.deepEqual([one.flowScenes, one.paintKept], [[true, true], null]);
  // fused is run-wide: two painted groups in scene 1 and only c1_head in scene 2 still fuse, so both scenes keep Track's timing
  const mixed = compose(mine(make({ flow }, { ...xy('c1_hand_r', 0, (t) => t < 10000), ...xy('c2_penis', 0.3, (t) => t < 10000), ...xy('c1_head', 0.6, (t) => t >= 10000) })), smart);
  assert.deepEqual([mixed.flowScenes, mixed.paintKept], [null, [true, true]]);
  // Suggest names its proposals with a character ('c2_penis', partlabel.py assign_who): left unaccepted and tracked, they are
  // not his, so flow keeps the timing; the same parts painted or accepted are
  const sq = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]], g = (name, who, part, source) => ({ name, who, part, poly: sq, t_ms: 5, ...(source ? { source } : {}) });
  const sent = (gs) => trackGroups(fromScenes(setGroups([{ start_ms: 0, end_ms: 10 }], 0, gs)), 0, 10);
  const proposals = sent([g('c2_penis', 'c2', 'penis', 'tagger'), g('c1_hips', 'c1', 'hips', 'seeder')]);
  assert.deepEqual(paintedOf(proposals), []);
  const parts = { ...xy('c2_penis', 0), ...xy('c1_hips', 0.3) };
  assert.deepEqual([compose(mine(make({ flow }, parts), paintedOf(proposals)), smart)].map((p) => [p.flowScenes, p.paintKept])[0], [[true, true], null], 'proposals keep flow');
  const accepted = sent([g('c2_penis', 'c2', 'penis', 'user'), g('c1_hips', 'c1', 'hips'), g('c2_balls', 'c2', 'balls', 'repeat'), g('c1_tail', 'c1', 'tail', 'tagger')]);
  assert.deepEqual(paintedOf(accepted), ['c2_penis', 'c1_hips', 'c2_balls'], 'his: painted, accepted, copied');
  assert.deepEqual(compose(mine(make({ flow }, parts), paintedOf(accepted)), smart).paintKept, [true, true]);
  // a run tracked before runs said which groups were his: a character name counts (most of his saved groups are his); the
  // tracker's own unnamed pins ('penis') never do
  assert.deepEqual(compose(make({ flow }, parts), smart).paintKept, [true, true]);
  assert.deepEqual(compose(make({ flow }, { ...xy('penis', 0), ...xy('hips', 0.3) }), smart).flowScenes, [true, true]);
});

// paw-bi9gx: run.painted is in the run's channel names, not the app's. One request holds every shot's seeds (all cuts are hard),
// so the sidecar numbers a repeated name (c1_penis on shot 2 is channel c1_penis2), and a proposal ahead of his group in the
// request takes the plain name
test('run.painted names the channels his groups got: a second shot\'s copy and a proposal sent first', () => {
  const sq = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]], g = (name, part, t_ms, source, extra = {}) => ({ name, who: 'c1', part, poly: sq, t_ms, ...(source ? { source } : {}), ...extra });
  const sent = (shots) => {
    const all = trackGroups(fromScenes(shots.reduce((L, gs, i) => setGroups(L, i, gs), SC.map(({ start_ms, end_ms }) => ({ start_ms, end_ms })))), 0, 20000);
    const { main } = splitSeeds(all, [10000]);
    return { main, painted: paintedChannels(main) };
  };
  const two = sent([[g('c1_penis', 'penis', 5000, 'user'), g('c1_hips', 'hips', 5000, 'user')], [g('c1_penis', 'penis', 15000, 'user'), g('c1_hips', 'hips', 15000, 'user')]]);
  assert.deepEqual(sidecarNames(two.main), ['c1_penis', 'c1_hips', 'c1_penis2', 'c1_hips2']);
  assert.deepEqual(two.painted, ['c1_penis', 'c1_hips', 'c1_penis2', 'c1_hips2']);
  const xy = (c, ph) => {
    const x = [], y = [];
    for (let t = 0; t < 20000; t += 40) { x.push([t, 0.5]); y.push([t, 0.5 + 0.1 * Math.sin((2 * Math.PI * t) / 1300 + ph)]); }
    const lo = c.endsWith('2') ? 10000 : 0, n = (t) => t >= lo && t < lo + 10000;
    return { [`sem_${c}_x`]: x, [`sem_${c}_y`]: y, [`sem_${c}_n`]: nCh(n) };
  };
  const run = Object.assign(make({ flow }, { ...xy('c1_penis', 0), ...xy('c1_hips', 0.3), ...xy('c1_penis2', 0), ...xy('c1_hips2', 0.3) }), { painted: two.painted });
  assert.deepEqual(healthyDrawn(run, 10000, 20000).sort(), ['c1_hips2', 'c1_penis2'], "shot 2: his parts' copies");
  // Suggest's second penis proposal is 'c1_penis2' (proposalName); sent ahead of his own c1_penis it is the sidecar's c1_penis
  const first = sent([[g('c1_penis2', 'penis', 5000, 'tagger'), g('c1_penis', 'penis', 5000, 'user')], []]);
  assert.deepEqual(sidecarNames(first.main), ['c1_penis', 'c1_penis2']);
  assert.deepEqual(first.painted, ['c1_penis2'], 'his group, not the proposal');
  // paint one shot, Suggest the next, T over both: Suggest names the next shot's proposals as his parts are named on this one
  // (proposalName on an empty shot), so whose a channel is goes by the group sent, never by its name
  const mineThenSuggested = sent([[g('c1_penis', 'penis', 5000, 'user'), g('c1_hips', 'hips', 5000, 'user')], [g('c1_penis', 'penis', 15000, 'tagger'), g('c1_hips', 'hips', 15000, 'seeder')]]);
  assert.deepEqual(sidecarNames(mineThenSuggested.main), ['c1_penis', 'c1_hips', 'c1_penis2', 'c1_hips2']);
  assert.deepEqual(mineThenSuggested.painted, ['c1_penis', 'c1_hips'], "shot 2's proposals are not his");
  const suggestedThenMine = sent([[g('c1_penis', 'penis', 5000, 'tagger'), g('c1_hips', 'hips', 5000, 'seeder')], [g('c1_penis', 'penis', 15000, 'user'), g('c1_hips', 'hips', 15000, 'user')]]);
  assert.deepEqual(suggestedThenMine.painted, ['c1_penis2', 'c1_hips2'], "shot 1's proposals are not his");
  // a copy Track re-found after the cut from his group (suggestedGroups marks it `his`) is his part going on; one under the name
  // of his group but without that mark (a proposal's copy) is not
  const refound = sent([[g('c1_penis', 'penis', 5000, 'user')], [g('c1_penis', 'penis', 15000, 'tagger', { unconfirmed: true, his: true }), g('c1_hips', 'hips', 15000, 'tagger', { unconfirmed: true })]]);
  assert.deepEqual(refound.painted, ['c1_penis', 'c1_penis2'], 'his c1_penis re-found counts; a re-found proposal does not');
  assert.deepEqual(sent([[g('c1_penis', 'penis', 5000, 'user')], [g('c1_penis', 'penis', 15000, 'tagger', { unconfirmed: true })]]).painted, ['c1_penis'], 'not by its name');
});

// paw-bi9gx: whose a group is comes from where it came from (groups.js isHis), carried through re-find (priorFor ->
// suggestedGroups) into run.painted, never from its name
test('whose a group is: a re-found copy inherits its source group\'s, a proposal sharing his name is not his', () => {
  const sq = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]], g = (name, part, t_ms, source, extra = {}) => ({ name, who: 'c1', part, poly: sq, t_ms, ...(source ? { source } : {}), ...extra });
  const AN = (t0) => base('AN1', t0, { path: pathOfAct('AN1') });
  // shots 1-2 one action, shot 3 another (a split base); his c1_penis and an unaccepted c1_hips proposal on shot 1, a c1_penis
  // proposal (his group's name) and an accepted c1_hips on shot 3 (so c1_hips is his there), shot 2 empty: Track re-finds shot
  // 1's groups there
  const sh = shots([10000, 10000, 10000], [{ groups: [g('c1_penis', 'penis', 5000, 'user'), g('c1_hips', 'hips', 5000, 'tagger')] }, {},
    { groups: [g('c1_penis', 'penis', 25000, 'tagger'), acceptGroup(g('c1_hips', 'hips', 25000, 'seeder', { score: 0.9 }))] }]);
  const T0 = T({ shots: sh, marks: [AN(0), AN(20000)] }), prior = priorFor(T0, 1);
  assert.deepEqual(prior.map((p) => [p.name, !!p.his]), [['c1_penis', true], ['c1_hips', false]]);
  const res = { groups: prior.map((p) => ({ name: p.name, who: 'c1', part: p.part, poly: sq, source: 'tagger', score: 0.9, unconfirmed: true, prior: p.name })) };
  const found = suggestedGroups(res, 15000, [], (poly) => encodeMask(rasterPoly(poly, { w: 64, h: 36 })), prior);
  assert.deepEqual(found.map((x) => [x.name, isHis(x)]), [['c1_penis', true], ['c1_hips', false]], "his group's copy is his, a proposal's copy stays a proposal");
  assert.ok(isHis(acceptGroup(found[1])), 'accepting the proposal\'s copy makes it his');
  const T1 = T({ ...T0, shots: setTakeGroups(sh, 1, found) }), all = trackGroups(T1, 0, 30000), { main } = splitSeeds(all, [10000, 20000]);
  assert.deepEqual(sidecarNames(main), ['c1_penis', 'c1_hips', 'c1_penis2', 'c1_hips2', 'c1_penis3', 'c1_hips3']);
  assert.deepEqual(paintedChannels(main), ['c1_penis', 'c1_penis2', 'c1_hips3'], 'his painted group, its re-found copy, the accepted proposal; not the proposal\'s copy under his c1_hips name');
  // a shot re-found from shot 2's copies: the copy of his copy is still his, the proposal's copy's copy still is not
  const T2 = T({ ...T1, shots: shots([10000, 10000, 10000, 10000], [{}, { groups: found }, { groups: T1.shots[2].groups }]), marks: [AN(0), AN(30000)] });
  assert.deepEqual(priorFor(T2, 0).map((p) => [p.name, !!p.his]), [['c1_penis', true], ['c1_hips', false]]);
});

test('a range override inside a flow shot plays inside its window, flow keeps playing around it', () => {
  // Track's signal and a part to override with, both a 1 Hz stroke off flow's beat
  const sig = (ph) => { const o = []; for (let t = 0; t < 20000; t += 40) o.push([t, 0.5 + 0.4 * Math.sin((2 * Math.PI * (t - 250)) / 1000 + ph)]); return o; };
  const ch = { centroid_y: sig(2.1).map(([t, v]) => [t, v - 0.5]) }, spans = [{ t0: 3000, t1: 5000, source: 'centroid_y' }];
  const pts = (p) => [...p.points0.at].map((t, j) => [t, p.points0.pos[j]]), win = ([t]) => t >= 3000 - BLEND_MS && t < 5000 + BLEND_MS;
  const both = compose(make({ flow, samples: sig(1.3) }, ch), [], { spans });
  assert.deepEqual(both.flowScenes, [true, true], 'the shot still says flow');
  assert.deepEqual(pts(both).filter((x) => !win(x)), pts(compose(make({ flow, samples: sig(1.3) }, ch))).filter((x) => !win(x)), 'flow around it');
  const over = pts(both).filter(win);
  assert.ok(over.length >= 3);
  assert.deepEqual(over, pts(compose(make({ samples: sig(1.3) }, ch), [], { spans })).filter(win), 'the override inside');
  // one over the whole run scene leaves no flow point there: the scene does not say flow, and plays as without flow
  const whole = [{ t0: 0, t1: 10000, source: 'centroid_y' }], all = compose(make({ flow, samples: sig(1.3) }, ch), [], { spans: whole });
  assert.deepEqual(all.flowScenes, [false, true]);
  assert.deepEqual(inScene(all.points0, 0), inScene(compose(make({ samples: sig(1.3) }, ch), [], { spans: whole }).points0, 0));
});

test('the owner\'s flips flip what flow plays', () => {
  const p = compose({ ...make({ flow }), flips: [0] });
  assert.deepEqual(inScene(p.points0, 0).slice(0, 2), [[250, 80], [750, 20]]);
  assert.deepEqual(inScene(p.points0, 1).slice(0, 2), [[10250, 20], [10750, 80]]);
  const s = compose(make({ flow }), [], { flips: [[2000, 4000]] });
  assert.deepEqual(inScene(s.points0, 0).filter(([t]) => t > 1700 && t < 4300), [[1750, 80], [2250, 80], [2750, 20], [3250, 80], [3750, 20], [4250, 20]]);
});

test('a flip stretch on a healthy scene flips flow over the stretch only', () => {
  // flow's sign comes from Track's points as they were before the stretch; the stretch then flips its own span of flow, once
  const run = make({ flow }, { sem_penis_n: nCh(() => true), sem_c1_hips_n: nCh(() => true) }), at = (p) => inScene(p.points0, 0).filter(([t]) => [750, 5250, 9250].includes(t));
  assert.deepEqual(at(compose(run)), [[750, 20], [5250, 80], [9250, 80]]);
  assert.deepEqual(at(compose(run, [], { flips: [[1000, 9000]] })), [[750, 20], [5250, 20], [9250, 80]]);
  assert.deepEqual(at(compose(run, [], { flips: [[2000, 4000]] })), [[750, 20], [5250, 80], [9250, 80]]);
});

// loop-average-fused's exact loop (68 frames, 7 passes from frame 20); flow's turns jitter by up to J ms from pass to pass;
// blips[k]: extra flow points [[ms into pass k, pos]]
function exactLoop() {
  const fm = 1000 / 30, FR = 68, P0 = 20, NP = 7, R = TF[P0 + FR] - TF[P0], sc = fistingScene(['anal', 'fisting']);
  const ph = (f) => (f < P0 ? f : P0 + ((f - P0) % FR));
  // (no health records, sem_*_n: painted parts Smart fuses where Track keeps them play Track's timing, paw-bi9gx)
  const channels = Object.fromEntries(Object.entries(sc.run.channels).filter(([k]) => !k.endsWith('_n')).map(([k, c]) => [k, channelOf(TF.map((ms, f) => [ms, c.v[ph(f)] ?? null]))]));
  const occ = Array.from({ length: FR }, () => []);
  for (let k = 0; k < NP; k++) for (let p = 0; p < FR; p++) occ[p].push({ f0: P0 + k * FR + p, f1: P0 + k * FR + p, t_ms: TF[P0 + k * FR + p] });
  const ix = indexRepeats({ frames: TF.length, buckets: occ }), Y = [100, 450, 800, 1150, 1500, 1850];
  const make = (J, noise, blips = []) => {
    const fl = [], own = Y.map(() => []);
    for (let x = 100; x < TF[P0]; x += 350) fl.push([x, fl.length % 2 ? 80 : 20]);
    for (let k = 0; k < NP; k++) Y.forEach((y, j) => { const p = (j % 2 ? 80 : 20) + noise * Math.round(6 * Math.cos(3 * k + j)); own[j].push(p); fl.push([Math.round(TF[P0] + k * R + y + J * Math.sin(7 * k + j)), p]); });
    blips.forEach((b, k) => b?.forEach(([y, p]) => fl.push([Math.round(TF[P0] + k * R + y), p])));
    for (let x = TF[P0 + NP * FR] + 100; x < TF.at(-1); x += 350) fl.push([x, fl.length % 2 ? 80 : 20]);
    return { run: { ...sc.run, id: 'lp', channels, channel: 'fused', flow: fl.sort((u, v) => u[0] - v[0]) }, own };
  };
  const passes = (run, avg) => {
    const loop = { id: 'l', ...(avg === undefined ? {} : { avg }), t0: TF[P0], t1: TF[P0 + FR], auto: { key: 'k', t0: TF[P0], t1: TF[P0 + FR], end: TF[P0 + NP * FR], n: NP } };
    const p = channelPatch(run, 'fused', {}, [], { aspect: sc.aspect, derives: [{ smart: true, acts: ['anal', 'fisting'] }], loopAvg: { loops: [loop], ix, fm } });
    assert.deepEqual(p.flowScenes, [true]);
    const all = [...p.points0.at].map((x, j) => [x, p.points0.pos[j]]).filter(([x]) => x >= TF[P0] && x < TF[P0 + NP * FR]);
    assert.ok(all.every(([x]) => TF.includes(x)), `${avg}: every turn in the loop on a frame`);
    return Array.from({ length: NP }, (_, k) => all.filter(([x]) => x >= TF[P0 + k * FR] && x < TF[P0 + (k + 1) * FR]).map(([x, y]) => [x - TF[P0 + k * FR], y]));
  };
  return { make, passes, NP };
}
const med = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

test('an exact loop plays flow the same in every pass: Average the passes acts on flow, turns on frames, depth kept', () => {
  const { make, passes } = exactLoop();
  for (const [J, noise] of [[0, 0], [45, 1], [90, 1]]) {
    const { run, own } = make(J, noise);
    for (const avg of [true, undefined]) {   // his toggle on, and the automatic averaging of an exact loop of 3+ passes
      const P = passes(run, avg);
      assert.equal(P[0].length, 6, `${J}: ${JSON.stringify(P[0])}`);
      for (const q of P) assert.ok(q.length === 6 && q.every(([x, y], j) => Math.abs(x - P[0][j][0]) <= 1 && y === P[0][j][1]), `${J} ${avg}: ${JSON.stringify(q)} vs ${JSON.stringify(P[0])}`);
      // the depth is flow's own: each turn plays the median of its own positions over the passes (no jitter: unchanged); the
      // scene may play flow flipped to agree with Track's healthy parts
      const up = (y) => (P[0][0][1] > 50 ? 100 - y : y);
      P[0].forEach(([, y], j) => assert.ok(Math.abs(up(y) - med(own[j])) <= 1, `${J} ${avg}: turn ${j} plays ${up(y)}, its positions ${own[j]}`));
      if (!J) assert.deepEqual(P[0].map(([, y]) => up(y)), [20, 80, 20, 80, 20, 80]);
    }
    const off = passes(run, false);
    if (J) assert.ok(off.some((q) => JSON.stringify(q.map(([x]) => Math.round(x / 10))) !== JSON.stringify(off[0].map(([x]) => Math.round(x / 10)))), 'his toggle off: each pass its own');
    if (J) assert.notDeepEqual(off, passes(run, true));
  }
});

test('an exact loop: a blip flow sees in one pass stays in that pass, even in the pass the others are matched to', () => {
  // the review's repro: turns jittered 20 ms, a pair of extra points (30 then 26, 40 ms apart) at a phase of their own in passes
  // 0, 2, 4 and 6. Pass 0 is then the one with the usual number of turns, and its pair is matched in no other pass
  const { make, passes } = exactLoop(), blips = [];
  for (const [k, y] of [[0, 266], [2, 966], [4, 1666], [6, 1550]]) blips[k] = [[y, 30], [y + 40, 26]];
  const { run } = make(20, 0, blips);
  for (const avg of [true, undefined]) {
    const P = passes(run, avg), up = (y) => (P[1][0][1] > 50 ? 100 - y : y);
    for (const q of P.slice(1)) assert.ok(q.length === 6 && q.every(([x, y], j) => Math.abs(x - P[1][j][0]) <= 1 && y === P[1][j][1]), `${avg}: ${JSON.stringify(q)} vs ${JSON.stringify(P[1])}`);
    assert.deepEqual(P[1].map(([, y]) => up(y)), [20, 80, 20, 80, 20, 80]);
    // pass 0 plays the same 6 and its own blip, where flow saw it (on frames)
    const blip = P[0].filter(([x]) => x > 200 && x < 400);
    assert.deepEqual(blip.map(([, y]) => up(y)), [30, 26], JSON.stringify(P[0]));
    assert.ok(Math.abs(blip[0][0] - 266) <= 17 && Math.abs(blip[1][0] - 306) <= 17, JSON.stringify(blip));
    assert.deepEqual(P[0].filter((x) => !blip.includes(x)).map(([, y]) => y), P[1].map(([, y]) => y));
  }
});

test('old projects: a run saved with flow keeps it; a run tracked before plays as it did', () => {
  const [back] = decodeRuns(encodeRuns([make({ flow })]));
  assert.deepEqual(back.flow, flow.map((x) => [x.at, x.pos]));
  assert.deepEqual(compose(back).points0, compose(make({ flow })).points0);
  const old = make(), p = compose(old);
  assert.equal(p.flowScenes, null);
  assert.deepEqual([...p.points0.at], track.map((x) => x.at));
  assert.deepEqual(compose(old, [{ smart: true, match: true }]).points0, p.points0);
});

test('fix log: a pick onto or off flow\'s timing is its own fact, with what was picked', () => {
  const d = new Detector(), t = Date.UTC(2026, 11, 14);
  d.see({ t, s: 's', k: 'tracking:sourcePick', to: 'fused', range: false });
  const [f] = d.see({ t: t + 100, s: 's', k: 'edit:commit', label: "Signal: source, Track's timing" });
  assert.equal(f.kind, 'fix:signal.timing');
  assert.deepEqual(f.manual, { to: 'track', picked: 'fused' });
  assert.equal(d.see({ t: t + 9000, s: 's', k: 'edit:commit', label: 'Signal: source, flow timing' })[0].manual.to, 'flow');
});

// paw-2lwvl: his settings that act on Track's signal or strokes step keep Track's timing in that scene (they keep acting); the
// ones that act on any points (Detail, modifiers) act on flow's
const DETAIL = [{ t0: 0, t1: 10000, shape: 'render', sens: 50 }];
const SET = { cam: { mode: 'off' }, axis: { mode: 'vertical' }, against: 'sem_c1_head', held: false, strokes: { minMs: 200 }, shaft: { out: 3000 }, fuse: { pad: { x: 0.5, y: 0 } } };
test('each Track-only setting on a shot keeps Track\'s timing there; a camera tag\'s default does not', () => {
  const run = make({ flow });
  assert.deepEqual(Object.keys(SET).sort(), Object.keys(PINS).sort(), 'every pin tested');
  for (const [k, v] of Object.entries(SET)) {
    assert.equal(trackPin({ smart: true, [k]: v }), k);
    assert.deepEqual(compose(run, [{ smart: true, match: true, detail: DETAIL, [k]: v }]).flowScenes, [false, true], k);
  }
  assert.equal(trackPin({ smart: true, cam: { mode: 'off', tag: true } }), null, 'the tag default is not his choice');
  assert.equal(trackPin({ smart: true, match: true, detail: DETAIL, acts: ['penetration'] }), null, 'act tags, the Detail: not pins');
  assert.deepEqual(compose(run, [{ source: 'flow', strokes: { minMs: 200 } }]).flowScenes, [true, true], 'his Flow timing pick wins over a setting');
});

test('the Detail: the default leaves flow as measured; one he sets dresses flow\'s points', () => {
  // Track's signal: its own points' way up (against flow here), a dwell at each turn (what a hold reads)
  const samples = [];
  for (let t = 0; t < 20000; t += 40) { const u = ((t - 250) % 1000 + 1000) % 1000 / 500, x = u < 1 ? u : 2 - u; samples.push([t, 0.8 - 0.6 * Math.min(1, Math.max(0, (x - 0.15) / 0.7))]); }
  const run = make({ flow, samples }), plain = compose(run).points0;
  assert.deepEqual(compose(run, [{ smart: true, detail: DETAIL }, { smart: true, detail: DETAIL }]).points0, plain, 'default Detail: flow as the lab measured it');
  const own = compose(run, [{ smart: true, detail: [{ ...DETAIL[0], shape: 'hold', sens: 90 }] }]);
  assert.deepEqual(own.flowScenes, [true, true]);
  assert.ok(own.whys, 'dressed: its points say why');
  assert.notDeepEqual(own.points0, plain);
});

test('modifiers act on flow\'s points: a Nudge moves the flow turn nearest it', () => {
  const p = compose(make({ flow })), pts = Array.from(p.points0.at, (at, j) => ({ at, pos: p.points0.pos[j] }));
  const out = handScript(pts, [{ id: 'n1', kind: 'nudge', t0: 500, t1: 1000, params: { at: 760, dms: 30, dpos: 5 } }]);
  assert.deepEqual(out.find((q) => q.at === 780), { at: 780, pos: 85 });
});

test('a Flow pass that gets a part in one shot keeps its points, the default Detail included, in every shot', () => {
  // the pass' own signal rests a while at each turn, so the default Detail puts points between the turns
  const samples = []; for (let t = 0; t < 20000; t += 40) samples.push([t, 0.5 - 0.4 * Math.tanh(3 * Math.sin((Math.PI * (t - 250)) / 500 + Math.PI / 2))]);
  const pass = (extra, ch) => makeRun({ n: 1, tracker: { id: 'flow_field', name: 'Flow field' }, params: {}, range: { start: 0, end: 20000 }, roi: null,
    result: { samples, points: flow, scenes: SC, channels: ch, ...extra }, frames: newFrames(), runs: [] });
  const D = [{ smart: true, detail: DETAIL }, { smart: true, detail: DETAIL }], before = compose(pass({}, {}), D).points0;
  assert.ok(before.at.length > flow.length, `the Detail is in: ${before.at.length} of ${flow.length}`);
  const after = compose(pass({ flow }, { sem_c2_penis_n: nCh((t) => t < 10000) }), D);
  assert.deepEqual(after.flowScenes, [true, true]);
  assert.deepEqual([[...after.points0.at], [...after.points0.pos]], [[...before.at], [...before.pos]]);
});

test('flowAim: which way up is decided once; flow measured again on a new cut follows Track, never its own sign again', () => {
  const T = Array.from({ length: 20 }, (_, k) => [250 + k * 500, k % 2 ? 80 : 20]), over = T.map(([t, p]) => [t, 100 - p]);
  assert.deepEqual(flowAim(over, T, 0, 10000, {}, { turns: true }), { F: over, aim: { flowTurn: false, turn: true } }, 'nothing to follow: flow plays as it comes, Track is turned to it');
  assert.deepEqual(flowAim(over, T, 0, 10000, {}, { follow: true }), { F: T, aim: { flowTurn: true } }, 'Track plays or keeps its parts: flow is turned to it');
  assert.deepEqual(flowAim(over, T, 0, 10000, { flowTurn: null }).F, T, 'measured again');
  assert.deepEqual(flowAim(T, over, 0, 10000, { flowTurn: false }), { F: T, aim: null }, 'decided: never read again');
  assert.deepEqual(flowAim(T, T, 0, 10000, { flowTurn: false }, { flip: true }).F, over, 'his flip turns it');
});
