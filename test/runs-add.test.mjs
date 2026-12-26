// paw-o74b, lib/runs-add.js: groups painted later on an already tracked shot, tracked alone (sidecar v4.45 groups_only)
// and merged into the run; fusion's join where such a part comes into view; the .pawruns round trip and restored runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupFp, seedsOf, newForRun, splitSeeds, sidecarNames, mergeAdded, trackedPoly, seedFixes, restitch, seedKey, hasDepth } from '../src/lib/runs-add.js';
import { channelOf } from '../src/lib/runs.js';
import { encodeRuns, decodeRuns } from '../src/lib/runs-file.js';
import { keepOf, runFromGhost, chipVariants } from '../src/lib/runs-channel.js';
import { fuseScene } from '../src/lib/fusion.js';
import { trackRequest } from '../src/lib/protocol.js';
import { isPart, partNames, shaftNames, shaftOf, shaftDepth } from '../src/lib/shaft.js';

const SQ = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const G = (name, t_ms, poly = SQ(0.1, 0.1, 0.2, 0.2), extra = {}) => ({ name, poly, pinned: true, t_ms, ...extra });

test('new for a run: by name, seed frame (another frame = another seed) and outline; a run tracked before groupSeeds counts its channels', () => {
  const hips = G('c1_hips', 1000), run = { groupSeeds: seedsOf([hips]), channels: {} };
  const r = newForRun([hips, G('c2_penis', 2500), G('c1_hips', 1000, SQ(0.1, 0.1, 0.3, 0.3))], run);
  assert.deepEqual(r.fresh.map((g) => g.name), ['c2_penis']);
  assert.deepEqual(r.kept.map((g) => g.name), ['c1_hips']);
  assert.deepEqual(r.changed.map((g) => g.poly[1][0]), [0.3], 'a repainted outline is changed, not new');
  assert.deepEqual(newForRun([G('c1_hips', 1400)], run).fresh.map((g) => g.t_ms), [1400], 'paw-o74b.1: another seed frame of the part: another seed, added');
  assert.equal(groupFp(hips), groupFp({ ...hips, t_ms: 9 }), 'the outline fingerprint ignores the frame');
  const old = { channels: { sem_c1_hips_x: {}, sem_c1_hips_y: {}, proj: {} } };   // no groupSeeds: frame / outline unknown
  assert.deepEqual(newForRun([G('c1_hips', 5000), G('c1_tail', 5000)], old).fresh.map((g) => g.name), ['c1_tail']);
});

test('a fresh track seeds each take on its earliest groups frame; the later frames are added after', () => {
  const gs = [G('a', 1000), G('b', 2500), G('c', 1000), G('d', 7000), G('e', 6000)];
  const { main, later } = splitSeeds(gs, [5000]);   // a hard cut at 5 s: two takes
  assert.deepEqual(main.map((g) => g.name), ['a', 'c', 'e']);
  assert.deepEqual(later.map((g) => g.name), ['b', 'd']);
  assert.deepEqual(splitSeeds([G('a', 10), G('b', 10)]).later, []);
});

test('the sidecar names (cli.parse_groups) for the request groups', () => {
  assert.deepEqual(sidecarNames([{ name: 'c1_tail2', who: 'c1', part: 'tail' }, { name: 'c2_hand_l', who: 'c2', part: 'hand', side: 'l' }, { name: 'Tail!' }, { name: 'c1_tail', who: 'c1', part: 'tail' }]),
    ['c1_tail', 'c2_hand_l', 'tail', 'c1_tail2']);
});

// ---- a synthetic run: 0..4 s at 30 fps, two run scenes (0-3 s, 3-4 s), one painted part (c1_torso, pinned id 4) ----
const FM = 1000 / 30, T = Array.from({ length: 120 }, (_, i) => Math.round(i * FM));
const camR = (t) => [0.01 * Math.sin(t / 700), 0.005 * Math.cos(t / 500)];
function baseRun() {
  const ch = (f) => channelOf(T.map((t) => [t, f(t)]));
  const channels = {
    cam_x: ch((t) => camR(t)[0]), cam_y: ch((t) => camR(t)[1]), centroid_x: ch(() => 0.5), centroid_y: ch((t) => 0.5 + 0.02 * Math.sin(t / 160)),
    sem_c1_torso_x: ch(() => 0.4), sem_c1_torso_y: ch((t) => 0.4 + 0.01 * Math.sin(t / 160)), sem_c1_torso_proj: ch((t) => 0.5 + 0.5 * Math.sin(t / 160)),
  };
  const ov = T.map((t) => ({ points: [[0.4, 0.4]], boxes: [], pts: [[0.4, 0.4, 1, 1, 0, 4]] }));
  return {
    id: 'run1', n: 1, tracker: 'tapnext_points', params: { axis: 'auto', gap_ms: 1000 }, range: { start: 0, end: 4000 }, channels, channel: 'primary',
    scenes: [{ start_ms: 0, end_ms: 3000, groups: { sem_c1_torso: { label: 'c1_torso', source: 'user', id: 4, points: 1 } } }, { start_ms: 3000, end_ms: 4000 }],
    frames: { t: [...T], v: T.map(() => 0.5), ov }, groupSeeds: seedsOf([G('c1_torso', 300)]), notes: [], samples: { t: Float64Array.from(T), v: new Float32Array(T.length) },
    points: { at: new Float64Array(0), pos: new Float64Array(0) }, points0: null,
  };
}
// the groups_only call's answer for c2_penis seeded at 2000 ms, kept 1500..2700 ms (lost before / after), its own camera estimate
const camA = (t) => [0.03, -0.02 + 0.001 * t / 1000];
const penis = (t) => [0.6 + 0.01 * Math.cos(t / 160), 0.7 + 0.03 * Math.sin(t / 160)];   // image position
function addResult() {
  const kept = T.filter((t) => t >= 1500 && t <= 2700);
  return {
    result: {
      channels: {
        cam_x: kept.map((t) => [t, camA(t)[0]]), cam_y: kept.map((t) => [t, camA(t)[1]]),
        sem_c2_penis_x: kept.map((t) => [t, penis(t)[0] - camA(t)[0]]), sem_c2_penis_y: kept.map((t) => [t, penis(t)[1] - camA(t)[1]]),
        sem_c2_penis_n: kept.map((t) => [t, 1]), sem_c2_penis_proj: kept.map((t) => [t, 0.5]), proj: kept.map((t) => [t, 0.3]),
      },
      scenes: [{ start_ms: 1500, end_ms: 2734, groups: { sem_c2_penis: { label: 'c2_penis', source: 'user', id: 4, points: 2 } } }],
    },
    frames: { t: kept, v: kept.map(() => 0.5), ov: kept.map((t) => ({ pts: [[penis(t)[0], penis(t)[1], 1, 1, 0, 4], [penis(t)[0] + 0.01, penis(t)[1], t < 2600 ? 1 : 0, 1, 0, 4]] })) },
    groups: [{ name: 'c2_penis', poly: SQ(0.55, 0.65, 0.65, 0.75), pinned: true, t_ms: 2000, who: 'c2', part: 'penis' }],
    t_ms: 2000, frameMs: FM, aspect: 16 / 9,
  };
}

test('the merge: aligned to the run frames, absent outside its span, the camera re-expressed, nothing else touched', () => {
  const run = baseRun(), before = Object.fromEntries(Object.entries(run.channels).map(([k, c]) => [k, Float32Array.from(c.v)]));
  const ov0 = run.frames.ov.slice(), m = mergeAdded(run, addResult());
  assert.ok(!m.error, m.error);
  const p = m.patch, C = p.channels;
  assert.deepEqual(m.names, ['c2_penis']);
  assert.deepEqual(m.span, [1500, T.filter((t) => t <= 2700).at(-1)]);
  for (const [k, c] of Object.entries(run.channels)) {
    assert.equal(C[k], c, `${k}: the same channel object`);
    assert.deepEqual(Array.from(c.v), Array.from(before[k]), `${k}: bit for bit`);
  }
  assert.equal(C.proj, undefined, "the call's own run-wide channels are not taken");
  for (const s of ['x', 'y', 'n', 'proj']) {
    const c = C['sem_c2_penis_' + s];
    assert.ok(c, s);
    assert.deepEqual(Array.from(c.t), T, `${s}: the run's frame times`);
    T.forEach((t, j) => assert.equal(Number.isFinite(c.v[j]), t >= 1500 && t <= 2700, `${s} at ${t}: ${c.v[j]}`));
  }
  const j = T.indexOf(T.find((t) => t >= 2000));
  assert.ok(Math.abs(C.sem_c2_penis_x.v[j] + C.cam_x.v[j] - penis(T[j])[0]) < 1e-5, 'image position = merged center + the run camera');
  assert.ok(Math.abs(C.sem_c2_penis_y.v[j] + C.cam_y.v[j] - penis(T[j])[1]) < 1e-5);
  const pj = Array.from(C.sem_c2_penis_proj.v).filter((x) => x === x);
  assert.ok(Math.min(...pj) === 0 && Math.max(...pj) === 1, '_proj recomputed 0..1 over its span, not the call\'s 0.5');
  // points: fresh pinned id (4 is the torso's), appended in the run scene, the same count every frame there
  assert.equal(p.scenes[0].groups.sem_c2_penis.id, 5);
  assert.equal(p.scenes[0].groups.sem_c1_torso.id, 4);
  assert.equal(p.scenes[1], run.scenes[1]);
  T.forEach((t, i) => {
    const o = p.frames.ov[i];
    if (t >= 3000) { assert.equal(o, ov0[i], 'another run scene: untouched'); return; }
    assert.equal(o.pts.length, 3);
    assert.deepEqual(o.pts[0], ov0[i].pts[0], 'the run\'s own point first, as it was');
    assert.ok(o.pts.slice(1).every((q) => q[5] === 5 && q.length === 6));
    if (t < 1500 || t > 2700) assert.ok(o.pts.slice(1).every((q) => q[2] === 0), `${t}: not tracked here: invisible placeholders`);
    assert.equal(o.points.length + o.boxes.length, 3, 'points / boxes follow pts');
  });
  assert.equal(ov0[0].pts.length, 1, 'the old frames are never mutated');
  assert.deepEqual(p.groupSeeds.map((s) => [s.name, s.t_ms, !!s.span]), [['c1_torso', 300, false], ['c2_penis', 2000, true]]);
  assert.equal(p.notes.at(-1).code, 'groups_added');
  assert.match(mergeAdded({ ...run, ...p }, addResult()).error, /already has c2_penis/);
  assert.match(mergeAdded({ ...run, frames: null }, addResult()).error, /no stored frames/);
});

test('the merged run through the .pawruns file and as a restored run', () => {
  const run = baseRun(), m = mergeAdded(run, addResult()), merged = { ...run, ...m.patch, points0: run.points };
  const [back] = decodeRuns(encodeRuns([merged]));
  for (const [k, c] of Object.entries(merged.channels)) assert.deepEqual(back.channels[k].v, c.v, `${k}: saved and opened again, the same values (its points stay put)`);
  for (const k of Object.keys(merged.channels)) {
    const a = merged.channels[k], b = back.channels[k];
    assert.deepEqual(Array.from(b.t), Array.from(a.t), k);
    a.v.forEach((x, j) => assert.ok(x !== x ? b.v[j] !== b.v[j] : Math.abs(b.v[j] - x) < 1e-6 * Math.max(1, Math.abs(x)), `${k}[${j}]`));
  }
  assert.deepEqual(back.groupSeeds, merged.groupSeeds);
  assert.equal(back.scenes[0].groups.sem_c2_penis.id, 5);
  const i = T.indexOf(T.find((t) => t >= 2000));
  assert.deepEqual(back.frames.ov[i].pts.map((q) => q[5] ?? 0), [4, 5, 5], 'pinned ids survive the file');
  const g = { id: 'run1', name: '#1 TAPNext', source: { kind: 'tracker', tracker: 'tapnext_points', range: { t0: 0, t1: 4000 }, keep: keepOf(merged, ['sem_c2_penis_proj']) }, script: [] };
  const r = runFromGhost(g, []);
  assert.ok(r.restored);
  const c = r.channels.sem_c2_penis_proj;
  assert.ok(c && T.every((t, j) => Number.isFinite(c.v[j]) === (t >= 1500 && t <= 2700)), 'the restored run reads the added channel, absent outside its span');
  assert.ok(r.scenes[0].groups.sem_c2_penis);
});

test('fusion: a part that comes into view half way joins without a step (paw-o74b join ramp)', () => {
  const FPS = 30, N = 600, A = 16 / 9, TT = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / FPS));
  const stroke = (ms) => Math.sin((2 * Math.PI * ms * 1.1) / 1000);
  const mk = (app, spans, withPenis = true) => {
    const ch = {}, put = (name, f, from = 0) => { ch[`sem_${name}_x`] = channelOf(TT.map((ms) => [ms, ms < from ? null : f(ms)[0]])); ch[`sem_${name}_y`] = channelOf(TT.map((ms) => [ms, ms < from ? null : f(ms)[1]])); };
    put('c1_hips', (ms) => [0.4, 0.4 - 0.02 * stroke(ms) + 0.003 * Math.sin(ms / 400)]);
    put('c2_hips', (ms) => [0.55, 0.7 + 0.02 * stroke(ms) - 0.004 * Math.sin(ms / 700)]);
    if (withPenis) put('c2_penis', (ms) => [0.5 + 0.01 * Math.sin(ms / 900), 0.6 + 0.04 * stroke(ms - 150)], app);
    return { id: 'r', params: { axis: 'auto' }, scenes: [], channels: ch, notes: [], groupSeeds: spans ? [{ name: 'c2_penis', span: [app, TT[N - 1]] }] : undefined };
  };
  const idx = TT.map((_, i) => i);
  for (const app of [7333, 10000]) {
    // (paw-0sn8: fusion's smoothing off here, it would soften the step this compares against)
    const raw0 = { aspect: A, fuse: { jit: { refine: 0 } } }, base = fuseScene(mk(app, false, false), idx, raw0).v, j = TT.findIndex((t) => t >= app);
    const jumps = (sp) => { const v = fuseScene(mk(app, sp), idx, raw0).v, d = v.map((x, i) => x - base[i]); return d.map((x, i) => (i ? Math.abs(x - d[i - 1]) : 0)); };
    const raw = jumps(false), ramp = jumps(true), calm = Math.max(...ramp.slice(j + 30));
    // paw-8i5g: without the span the carrier's own presence ramp (JOIN_MS from a gap) joins it as smoothly
    assert.ok(Math.max(...raw.slice(j - 2, j + 14)) <= calm, `without the span: no step at the join either (${app} ms)`);
    assert.ok(Math.max(...ramp.slice(j - 2, j + 14)) <= calm, `with it: no change bigger than the calm frames' at the join (${app} ms)`);
  }
  // runs without spans are unchanged bit for bit
  const plain = mk(10000, false), a = fuseScene(plain, idx, { aspect: A }).v, b = fuseScene({ ...plain, groupSeeds: [{ name: 'c1_hips', t_ms: 0 }] }, idx, { aspect: A }).v;
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('a seeded group drawn where a run tracked it on another frame', () => {
  const run = baseRun(), m = mergeAdded(run, addResult()), merged = { ...run, ...m.patch };
  const poly = SQ(0.55, 0.65, 0.65, 0.75), t1 = T.find((t) => t >= 2500), moved = trackedPoly(merged, 'c2_penis', poly, 2000, t1, FM);
  const d = [penis(t1)[0] - penis(T.find((t) => t >= 2000))[0], penis(t1)[1] - penis(T.find((t) => t >= 2000))[1]];
  assert.ok(moved.every((q, k) => Math.abs(q[0] - poly[k][0] - d[0]) < 1e-5 && Math.abs(q[1] - poly[k][1] - d[1]) < 1e-5), 'moved by its image-space displacement');
  assert.equal(trackedPoly(merged, 'c2_penis', poly, 2000, 500, FM), null, 'not tracked there');
  assert.equal(trackedPoly(merged, 'c1_tail', poly, 2000, 2500, FM), null);
});

test('the groups-only request (sidecar v4.45)', () => {
  const g = [{ name: 'c2_penis', poly: SQ(0, 0, 1, 1), t_ms: 2000 }];
  assert.equal(trackRequest({ video: 'v', tracker: 'x', start_ms: 0, end_ms: 10, roi: null, params: {}, groups: g, groups_only: true }).groups_only, true);
  assert.equal('groups_only' in trackRequest({ video: 'v', tracker: 'x', start_ms: 0, end_ms: 10, roi: null, params: {}, groups: [], groups_only: true }), false);
  assert.equal('groups_only' in trackRequest({ video: 'v', tracker: 'x', start_ms: 0, end_ms: 10, roi: null, params: {}, groups: g }), false);
});

test("paw-o23z seedFixes: a part's paintings on the other frames of its take ride along as fixes (the shaft pass's SAM prompts); another take's do not", () => {
  const a = G('c2_penis', 1000, SQ(0.1, 0.1, 0.2, 0.2), { shaft: true }), b = G('c2_penis', 3000, SQ(0.2, 0.1, 0.3, 0.2)), c = G('c2_penis', 9000), hips = G('c1_hips', 1000);
  const [pa, ph] = seedFixes([a, hips], [a, b, c, hips], [5000]);
  assert.deepEqual(pa.fixes, [{ t_ms: 3000, poly: b.poly }]);
  assert.equal(pa.shaft, true);
  assert.equal(ph, hips, 'nothing to add: the same object');
  assert.equal(a.fixes, undefined, 'the input is not changed');
  assert.deepEqual(seedFixes([b], [a, b, c])[0].fixes.map((f) => f.t_ms), [1000, 9000], 'no cuts: every other frame');
  assert.deepEqual(trackRequest({ video: 'v', tracker: 't', start_ms: 0, end_ms: 1, groups: [pa] }).groups[0].fixes, pa.fixes);
});

test('paw-h09vt: a knotted penis added to a run keeps its knot section\'s channels (sem_<who>_knot_*, no group of that name), camera re-expressed', () => {
  const run = baseRun(), add = addResult(), kept = add.result.frames?.t || T.filter((t) => t >= 1500 && t <= 2700), knot = (t) => [penis(t)[0] - 0.03, penis(t)[1]];
  Object.assign(add.result.channels, {
    sem_c2_knot_x: kept.map((t) => [t, knot(t)[0] - camA(t)[0]]), sem_c2_knot_y: kept.map((t) => [t, knot(t)[1] - camA(t)[1]]),
    sem_c2_knot_n: kept.map((t) => [t, 0.25]), sem_c2_knot_proj: kept.map((t) => [t, 0.5]),
  });
  add.groups = [{ ...add.groups[0], knot: [SQ(0.55, 0.65, 0.58, 0.75)] }];
  const m = mergeAdded(run, add), C = m.patch.channels;
  assert.ok(!m.error, m.error);
  for (const s of ['x', 'y', 'n', 'proj']) assert.ok(C['sem_c2_knot_' + s]?.v.some(Number.isFinite), `sem_c2_knot_${s} kept`);
  const j = T.indexOf(T.find((t) => t >= 2000));
  assert.ok(Math.abs(C.sem_c2_knot_x.v[j] + C.cam_x.v[j] - knot(T[j])[0]) < 1e-5, 'image position = merged center + the run camera');
  assert.ok(Math.abs(C.sem_c2_knot_n.v[j] - 0.25) < 1e-6);
  assert.ok(!Object.keys(C).some((k) => /sem_c2_penis_knot\./.test(k)), 'nothing under the penis\' name');
  assert.deepEqual(m.names, ['c2_penis']);
  const plain = mergeAdded(run, { ...add, groups: [{ ...add.groups[0], knot: undefined }] }).patch.channels;
  assert.ok(!plain.sem_c2_knot_x, 'a group without a section owns no knot channels');
});

// ---- paw-oqwb3: a part tracked again replaces only its own channels; context groups ride along unmerged; a run with no channels ----
function knottedAdd(shift = 0) {
  const add = addResult(), kept = T.filter((t) => t >= 1500 && t <= 2700), knot = (t) => [penis(t)[0] - 0.03 + shift, penis(t)[1]];
  Object.assign(add.result.channels, {
    sem_c2_penis_x: kept.map((t) => [t, penis(t)[0] + shift - camA(t)[0]]),
    sem_c2_knot_x: kept.map((t) => [t, knot(t)[0] - camA(t)[0]]), sem_c2_knot_y: kept.map((t) => [t, knot(t)[1] - camA(t)[1]]),
  });
  add.groups = [{ ...add.groups[0], knot: [SQ(0.55, 0.65, 0.58, 0.75)] }];
  return add;
}
test('paw-oqwb3: a knotted penis tracked again (redo): its channels, knot channels, record, seed and points replaced; nothing else touched', () => {
  const run0 = baseRun(), m0 = mergeAdded(run0, knottedAdd()), run = { ...run0, ...m0.patch };
  assert.match(mergeAdded(run, knottedAdd(0.05)).error, /already has c2_penis/, 'without redo: refused');
  const m = mergeAdded(run, { ...knottedAdd(0.05), redo: ['c2_penis'] }), C = m.patch.channels;
  assert.ok(!m.error, m.error);
  for (const k of Object.keys(run0.channels)) assert.equal(C[k], run.channels[k], `${k}: the same object`);
  const j = T.indexOf(T.find((t) => t >= 2000));
  assert.ok(Math.abs(C.sem_c2_penis_x.v[j] + C.cam_x.v[j] - penis(T[j])[0] - 0.05) < 1e-5, 'the new track');
  assert.ok(Math.abs(C.sem_c2_knot_x.v[j] + C.cam_x.v[j] - penis(T[j])[0] + 0.03 - 0.05) < 1e-5, 'its knot rides along: the new knot track');
  assert.ok(!C.sem_c2_penis_n || C.sem_c2_penis_n.v.some(Number.isFinite), 'a suffix the new track has');
  assert.deepEqual(m.patch.groupSeeds.map((s) => s.name), ['c1_torso', 'c2_penis'], 'one seed of it');
  const rec = m.patch.scenes[0].groups.sem_c2_penis;
  assert.notEqual(rec.id, run.scenes[0].groups.sem_c2_penis.id, 'a fresh pinned id');
  const ids = new Set(m.patch.frames.ov.flatMap((o) => (o?.pts || []).map((q) => q[5])));
  assert.ok(!ids.has(run.scenes[0].groups.sem_c2_penis.id) && ids.has(rec.id) && ids.has(4), `the old points gone: ${[...ids]}`);
  m.patch.frames.ov.forEach((o, i) => { if (T[i] < 3000) assert.equal(o.points.length + o.boxes.length, o.pts.length, 'points / boxes follow pts'); });
  // a re-track whose call measured no knot (SAM): the knot's channels stay as they were
  const sam = knottedAdd(0.05);
  delete sam.result.channels.sem_c2_knot_x; delete sam.result.channels.sem_c2_knot_y;
  const m2 = mergeAdded(run, { ...sam, redo: ['c2_penis'] });
  assert.equal(m2.patch.channels.sem_c2_knot_x, run.channels.sem_c2_knot_x, 'the knot kept');
  // repainted without its knot section: the old knot channels go
  const plain = { ...sam, groups: [{ ...sam.groups[0], knot: undefined }] };
  const m3 = mergeAdded(run, { ...plain, redo: ['c2_penis'] });
  assert.ok(!m3.error, m3.error);
  assert.ok(!m3.patch.channels.sem_c2_knot_x?.v.some(Number.isFinite), 'no stale knot');
});
test('paw-oqwb3: a redo inside one take of a run scene replaces only that take; a call with no record (SAM) keeps the part\'s', () => {
  // the run scene 0..3000 holds two takes (0..1000, 1000..3000), c2_penis seeded in each (a fresh Track seeds each take)
  const run0 = baseRun(), m0 = mergeAdded(run0, addResult()), j5 = T.findIndex((t) => t >= 500), jA = T.findIndex((t) => t >= 2000);
  const x = m0.patch.channels.sem_c2_penis_x, v = Float32Array.from(x.v);
  for (let i = 0; i < T.length; i++) if (T[i] < 1000) v[i] = 0.2;
  const run = { ...run0, ...m0.patch, channels: { ...m0.patch.channels, sem_c2_penis_x: channelOf(T.map((t, i) => [t, Number.isFinite(v[i]) ? v[i] : null])) },
    groupSeeds: [...m0.patch.groupSeeds, { ...seedsOf([G('c2_penis', 500)])[0], take: [0, 1000] }] };
  // the 2000 ms painting repainted: tracked again in its take, SAM-like (no record, no points)
  const sam = addResult();
  sam.result.scenes = [{ start_ms: 1500, end_ms: 2734 }];
  sam.frames = { ...sam.frames, ov: sam.frames.ov.map(() => ({ pts: [] })) };
  const m = mergeAdded(run, { ...sam, groups: [{ ...sam.groups[0], poly: SQ(0.5, 0.6, 0.7, 0.8) }], take: [1000, 3000], redo: ['c2_penis'] });
  assert.ok(!m.error, m.error);
  const C = m.patch.channels;
  assert.ok(Math.abs(C.sem_c2_penis_x.v[j5] - 0.2) < 1e-6, 'the other take: as it was');
  assert.ok(Number.isFinite(C.sem_c2_penis_x.v[jA]), 'its take: the new track');
  assert.deepEqual(m.patch.groupSeeds.filter((s) => s.name === 'c2_penis').map((s) => s.t_ms).sort(), [2000, 500], 'the other take\'s seed stays');
  const rec = m.patch.scenes[0].groups.sem_c2_penis;
  assert.equal(rec?.label, 'c2_penis', 'its record kept (SAM sent none)');
});
test('paw-oqwb3: context groups (a depth pass\' receiver) go with the call but are never merged; the pass\' record is taken', () => {
  const run = baseRun(), add = addResult(), kept = T.filter((t) => t >= 1500 && t <= 2700);
  add.result.channels.sem_c2_penis_in = kept.map((t) => [t, 0.4]);
  add.result.channels.sem_c1_torso_x = kept.map((t) => [t, 0.9]);
  add.result.scenes[0].groups.sem_c1_torso = { label: 'c1_torso', source: 'user', id: 5, points: 2 };
  add.result.scenes[0].shaft = { c2_penis: { source: 'sam', role: 'part' }, c1_torso: { source: 'none' } };
  const m = mergeAdded(run, { ...add, ctx: [{ name: 'c1_torso', poly: SQ(0.3, 0.2, 0.5, 0.4), pinned: true, t_ms: 2000, who: 'c1', part: 'torso' }] });
  assert.ok(!m.error, m.error);
  assert.equal(m.patch.channels.sem_c1_torso_x, run.channels.sem_c1_torso_x, 'the context group: not merged');
  assert.ok(m.patch.channels.sem_c2_penis_in?.v.some(Number.isFinite));
  assert.deepEqual(Object.keys(m.patch.scenes[0].shaft), ['c2_penis']);
  assert.equal(m.patch.scenes[0].groups.sem_c1_torso, run.scenes[0].groups.sem_c1_torso);
  assert.ok(hasDepth({ ...run, ...m.patch }, 'c2_penis', 2000) && !hasDepth(run, 'c2_penis', 2000));
});
test('paw-oqwb3: a run with no channels (a Flow pass) takes parts on its samples\' grid, picture positions (no camera)', () => {
  const run = { ...baseRun(), channels: {} }, add = addResult();
  const m = mergeAdded(run, add), C = m.patch.channels;
  assert.ok(!m.error, m.error);
  assert.deepEqual(Array.from(C.sem_c2_penis_x.t), T);
  const j = T.indexOf(T.find((t) => t >= 2000));
  assert.ok(Math.abs(C.sem_c2_penis_x.v[j] - penis(T[j])[0]) < 1e-5, 'the call\'s center + its camera: the picture position');
});
test('paw-oqwb3 restitch: a part whose only painting is gone leaves the run (channels emptied, points hidden); back: as it was', () => {
  const run0 = baseRun(), m = mergeAdded(run0, addResult()), run = { ...run0, ...m.patch };
  const all = new Set(run.groupSeeds.map((s) => seedKey(s.name, s.t_ms, s.fp))), noPen = new Set([...all].filter((k) => !k.startsWith('c2_penis')));
  assert.equal(restitch(run, all), null, 'every painting there: nothing changes');
  const d = restitch(run, noPen, { was: all });
  assert.ok(d && !Object.keys(d.channels).some((k) => k.startsWith('sem_c2_penis_')), 'its channels gone');
  assert.equal(d.channels.sem_c1_torso_x, run.channels.sem_c1_torso_x, 'the other part: the same object');
  const e = d.groupSeeds.find((s) => s.name === 'c2_penis');
  assert.ok(e.own === null && e.track && Number.isInteger(e.id), 'its track kept, its points hidden (own null)');
  const back = restitch({ ...run, ...d }, all);
  const x0 = run.channels.sem_c2_penis_x.v, x1 = back.channels.sem_c2_penis_x.v;
  T.forEach((t, i) => assert.ok(Math.abs(x0[i] - x1[i]) < 1e-5 || (x0[i] !== x0[i] && x1[i] !== x1[i]), `back at ${t}`));
  // repainted (another outline on its frame): it plays its old track until T tracks it again
  const re = new Set([...noPen, seedKey('c2_penis', 2000, 'other')]);
  assert.equal(restitch(run, re), null);
});
test('paw-oqwb3: an add whose call ran the depth pass keeps its scene shaft record: the part is classed a depth part, its record read', () => {
  const run0 = { ...baseRun(), scenes: [{ ...baseRun().scenes[0], shaft: { c1_old: { source: 'sam', role: 'part' } } }, baseRun().scenes[1]] };
  const add = addResult(), kept = T.filter((t) => t >= 1500 && t <= 2700), nm = 'c2_tail';
  const ren = (k) => k.replace('c2_penis', nm);
  add.result.channels = Object.fromEntries(Object.entries(add.result.channels).map(([k, v]) => [ren(k), v]));
  Object.assign(add.result.channels, { [`sem_${nm}_in`]: kept.map((t) => [t, 0.4]), [`sem_${nm}_in_conf`]: kept.map((t) => [t, 0.9]), [`sem_${nm}_len`]: kept.map((t) => [t, 0.6]) });
  add.result.scenes[0].groups = { [`sem_${nm}`]: { label: nm, source: 'user', id: 4, points: 2 } };
  add.result.scenes[0].shaft = { [nm]: { source: 'sam', role: 'part', key: true, full: 'relative', l_full_w: 4 } };
  add.groups = [{ ...add.groups[0], name: nm, part: 'tail', depth: true }];
  const m = mergeAdded(run0, add), run = { ...run0, ...m.patch };
  assert.ok(!m.error, m.error);
  assert.deepEqual(run.scenes[0].shaft[nm], { source: 'sam', role: 'part', key: true, full: 'relative', l_full_w: 4 }, 'its record, as the call made it');
  assert.ok(run.scenes[0].shaft.c1_old, 'the other records kept');
  assert.ok(isPart(run, nm) && partNames(run).includes(nm) && !shaftNames(run).includes(nm), 'a depth part, not a shaft');
  // tracked again: its record replaced by the new call's
  const again = { ...add, result: { ...add.result, scenes: [{ ...add.result.scenes[0], shaft: { [nm]: { source: 'sam', role: 'part', l_full_w: 5 } } }] }, redo: [nm] };
  const m2 = mergeAdded(run, again);
  assert.deepEqual(m2.patch.scenes[0].shaft[nm], { source: 'sam', role: 'part', l_full_w: 5 });
  assert.ok(m2.patch.scenes[0].shaft.c1_old);
});

test('paw-oqwb3 restitch on opening an old project: a seed whose painting never matched (renamed, off, unassigned) keeps its part', () => {
  const T2 = Array.from({ length: 30 }, (_, i) => i * 100), ch = (f) => channelOf(T2.map((t) => [t, f(t)]));
  const run = {
    scenes: [{ start_ms: 0, end_ms: 3000, groups: { sem_c1_penis: { id: 1, who: 'c1', part: 'penis', source: 'user' }, sem_c1_hips: { id: 2, who: 'c1', part: 'hips', source: 'user' } } }],
    channels: { cam_x: ch(() => 0), sem_c1_penis_x: ch((t) => t / 3000), sem_c1_penis_y: ch(() => 0.5), sem_c1_hips_x: ch(() => 0.3) },
    groupSeeds: [{ name: 'c1_penis', t_ms: 500, fp: 'a' }, { name: 'c1_hips', t_ms: 500, fp: 'b' }],
  };
  const now = new Set([seedKey('c1_hips', 500, 'b'), seedKey('c2_penis', 500, 'a')]);   // the penis painting renamed before the update
  assert.equal(restitch(run, now), null, 'opening: nothing changes');
  assert.equal(restitch(run, now, { was: now }), null, 'an edit after: still nothing (it never matched this session)');
  const p = restitch(run, now, { was: new Set([...now, seedKey('c1_penis', 500, 'a')]) });
  assert.ok(p && !p.channels.sem_c1_penis_x?.v.some(Number.isFinite), 'one this session saw go: its part goes');
});

test('addParams: the run\'s params only for its own tracker, else the tracker\'s own; never a value the tracker has no choice for', async () => {
  const { addParams } = await import('../src/lib/runs-add.js');
  const tap = { id: 'tapnext', params: [{ key: 'primary', choices: ['auto', 'proj'] }, { key: 'group_points', min: 1 }] };
  const samRun = { tracker: 'sam2', params: { primary: 'len_over_width', group_points: 8 } };
  assert.deepEqual(addParams(tap, samRun, { primary: 'proj', group_points: 64, other: 1 }), { primary: 'proj', group_points: 64 }, 'another tracker: its own settings, its keys only');
  assert.deepEqual(addParams(tap, samRun, { primary: 'len_over_width' }), {}, 'a value outside its choices is left out (its default applies)');
  const tapRun = { tracker: 'tapnext', params: { primary: 'auto', group_points: 32, gone: 1 } };
  assert.deepEqual(addParams(tap, tapRun, { primary: 'proj' }), { primary: 'auto', group_points: 32 }, 'its own run: the run\'s params');
});

// paw-08206 (owner: "the sam run doesn't show for a sam run on top of tapnext"): a SAM Track ROI added into the points run playing
// there shows as in a SAM run of its own: its outline on the video, its mask measures among the part's channels, its depth where sure
test('paw-08206: a SAM part merged into a points run keeps its outlines, mask measures and shaft depth', () => {
  const run = baseRun(), kept = T.filter((t) => t >= 1500 && t <= 2700), out = (t) => 0.5 + 0.4 * Math.sin(t / 160);
  const box = (t) => [[0.55, 0.5], [0.65, 0.5], [0.65, 0.5 + 0.2 * out(t)], [0.55, 0.5 + 0.2 * out(t)]];
  const sam = { channels: {}, scenes: [{ start_ms: 1500, end_ms: 2734, sign: 1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'seen', l_full_w: 6, conf_share: 0.9 } } }] };
  const meas = { area: (t) => 0.01 * out(t), x: () => 0.6, y: (t) => 0.6 + 0.2 * out(t) / 2, alen: (t) => 0.2 * out(t), awid: () => 0.03, lw: (t) => 6 * out(t), vis: out, scale: (t) => Math.sqrt(out(t)) - 1,
    conf: () => 0.95, bulge: () => 1, angle: () => 0.3, in: (t) => 1 - out(t), in_conf: (t) => (t < 1700 ? 0.2 : 0.9), len: out, ain: (t) => 1 - out(t), ain_conf: () => 0.9 };
  for (const [s, f] of Object.entries(meas)) sam.channels[`sem_c2_penis_${s}`] = kept.map((t) => [t, f(t)]);
  sam.channels.len_over_width = kept.map((t) => [t, 6 * out(t)]);   // the call's own run-wide primary: never merged
  const frames = { t: kept, v: kept.map(out), ov: kept.map((t) => ({ points: [], boxes: [], masks: [box(t)], mask_of: [0] })) };   // SAM sends no points, no records
  const groups = [{ name: 'c2_penis', who: 'c2', part: 'penis', poly: SQ(0.55, 0.5, 0.65, 0.7), pinned: true, t_ms: 2000, shaft: true }];
  const m = mergeAdded(run, { result: sam, frames, groups, t_ms: 2000, frameMs: FM });
  assert.ok(!m.error, m.error);
  const merged = { ...run, ...m.patch }, ov = merged.frames.ov;
  // the outline: SAM's polygons on the run's frames where it tracked the part, named by the part
  T.forEach((t, i) => {
    if (t >= 1500 && t <= 2700) assert.deepEqual([ov[i].masks, ov[i].mask_part], [[box(t)], ['c2_penis']], `${t}: its outline`);
    else assert.equal(ov[i].masks, undefined, `${t}: not tracked there: none`);
  });
  assert.deepEqual(ov[T.indexOf(2000)].pts, run.frames.ov[T.indexOf(2000)].pts, "the run's own points as they were");
  // its channels: the part's mask measures offered beside its position (a points part: not)
  assert.ok(['lw', 'area', 'alen', 'in'].every((s) => chipVariants(merged, 'sem_c2_penis_proj').includes(`sem_c2_penis_${s}`)), chipVariants(merged, 'sem_c2_penis_proj').join());
  assert.deepEqual(chipVariants(merged, 'sem_c1_torso_proj'), ['sem_c1_torso_proj'], 'a points part: its own variants only');
  // its depth: the shaft of the run scene, read where SAM is sure (in_conf), absent where it is not
  assert.equal(shaftOf(merged, 0)?.name, 'c2_penis');
  const sd = shaftDepth(merged, 0, kept, null, { aspect: 16 / 9 });
  assert.ok(sd && sd.share > 0.8, `share ${sd?.share}`);
  kept.forEach((t, j) => assert.equal(Number.isFinite(sd.depth[j]), t >= 1700, `${t}: depth only where SAM is sure`));
  // tracked again: its old outlines in the take go, the new ones come in
  const again = mergeAdded(merged, { result: sam, frames: { ...frames, ov: frames.ov.map((o, j) => (j % 2 ? o : { masks: [], mask_of: [] })) }, groups, t_ms: 2000, frameMs: FM, redo: ['c2_penis'] });
  assert.ok(!again.error, again.error);
  const ov2 = again.patch.frames.ov, j0 = T.indexOf(kept[0]), j1 = T.indexOf(kept[1]);
  assert.equal(ov2[j0].mask_part?.length || 0, 0, 'a frame the new track has no outline on: the old one gone');
  assert.deepEqual(ov2[j1].mask_part, ['c2_penis'], 'one, not two');
  // the file drops the outlines as it does a SAM run's own (and the names with them)
  const [back] = decodeRuns(encodeRuns([{ ...merged, points0: run.points }]));
  assert.ok(back.frames.ov.every((o) => !o?.masks && !o?.mask_part));
});
