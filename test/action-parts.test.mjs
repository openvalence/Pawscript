// paw-t09g: Autorange and fusion read the action over the span it works on. Two actions in one shot each get their own band and their
// own fusion; a shot with one action plays exactly as it did (test/fixtures/one-action-scripts.json, made before the change).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { T, shots, base } from './timeline-fixtures.mjs';
import { scripts, ONE } from './one-action-scripts.mjs';
import { DOCS } from './timeline-snapshot.mjs';
import { runOf, ASPECT, N, T as MS, stroke, wander } from './fusion-synth.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { actionParts, shotBase, shotSkip, tagSpansOf } from '../src/features/timeline/read.js';
import { rangePlan, rangePass } from '../src/lib/autorange.js';
import { envelope, orphans } from '../src/lib/autorange-env.js';
import { armOf } from '../src/features/timeline/mod-runs.js';
import { runDerives } from '../src/lib/rederive.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { channelPatch } from '../src/lib/runs-channel.js';

const act = (id, t0, x = {}) => base(id, t0, { path: pathOfAct(id), ...x });
const one = (marks, x = {}) => T({ shots: shots([20000]), marks: normMarks(marks), ...x });
const strokes = (a, b) => { const out = []; for (let t = a + 50, k = 0; t < b - 50; t += 250, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; };
const cut = (t) => { const p = actionParts(t); return p.shots.map((s, i) => [s.start_ms, s.end_ms, shotBase(p, i)?.id ?? null]); };

test('a shot with one action plays exactly as before: the fixtures and what may sit beside the action', () => {
  assert.deepEqual(scripts(), JSON.parse(readFileSync(new URL('./fixtures/one-action-scripts.json', import.meta.url), 'utf8')));
  for (const [k, t] of Object.entries({ ...ONE, ...DOCS })) assert.equal(actionParts(t), t, `${k}: nothing is cut`);
});

test('a shot is cut where its next action starts; an idle, a move or a bare stretch goes with the action beside it', () => {
  const two = one([act('HA1', 0), act('AN1', 8000)]);
  assert.deepEqual(cut(two), [[0, 8000, 'baseHA10'], [8000, 20000, 'baseAN18000']]);
  assert.deepEqual(actionParts(two).of, [0, 0]);
  assert.deepEqual(cut(one([act('HA1', 0), base('idle', 5000), base('lookdown', 7000), act('AN1', 9000)])), [[0, 9000, 'baseHA10'], [9000, 20000, 'baseAN19000']]);
  assert.deepEqual(cut(one([act('HA1', 0, { t1: 5000 })])), [[0, 5000, 'baseHA10'], [5000, 20000, null]], 'no mark at its middle: the rest stays unmarked');
  assert.deepEqual(cut(one([act('AN1', 0), act('AN1', 9000)])), [[0, 20000, 'baseAN19000']], 'the same action marked twice is one');
  assert.equal(cut(one([act('AN1', 0), act('AN1', 9000, { range: { lo: 30, hi: 60 } })])).length, 2, 'with a band of its own it is a part');
  assert.equal(cut(one([act('AN1', 0), act('HA1', 19800)])).length, 1, 'a few frames past a cut are no part');
  const inCut = T({ shots: shots([4000, 8000, 4000], [{}, { cutaway: 'scene' }, {}]), marks: normMarks([act('HA1', 0), act('AN1', 6000)]) });
  assert.equal(actionParts(inCut), inCut, 'a cutaway is bridged whole');
});

test('Autorange: two actions in one shot each get their own band, by the act and by hand', () => {
  const t = one([act('HA1', 0), act('AN1', 8000)]), script = strokes(0, 20000), rows = rangePlan(t, script);
  assert.deepEqual(rows.map((r) => [r.i, r.t0, r.t1, r.family]), [[0, 0, 8000, 'foreplay'], [0, 8000, 20000, 'penetration']]);
  const hand = one([act('HA1', 0, { range: { lo: 60, hi: 80 } }), act('AN1', 8000, { range: { lo: 0, hi: 40 } })]), out = rangePass(script, rangePlan(hand, script), { T: hand });
  const inside = (a, b) => out.filter((p) => p.at > a && p.at < b).map((p) => p.pos);
  const [A, B] = [inside(1000, 7000), inside(9000, 19000)];
  assert.ok(Math.min(...A) >= 55 && Math.max(...B) <= 45, `the handjob ${Math.min(...A)}..${Math.max(...A)}, the rest ${Math.min(...B)}..${Math.max(...B)}`);
  assert.deepEqual(envelope(rangePlan(hand, script), script, { T: hand }).pieces.map((p) => p.bounds), [[0, 8000], [8000, 20000]]);
  // an action over the start of a shot no mark holds at its middle; the rest reads as it did
  const found = { describe: { summary: { acts: ['anal_penetration'], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [{ tag: 'anal_penetration', score: 0.9 }] } };
  const bare = T({ shots: shots([20000], [found]), marks: normMarks([act('HA1', 0, { t1: 5000 })]) });
  assert.deepEqual(rangePlan(bare, script).map((r) => [r.t0, r.family]), [[0, 'foreplay'], [5000, 'penetration']]);
});

test('an action run goes on into the shot it ends in; a hand piece over the whole shot survives a second action marked in it', () => {
  const t = T({ shots: shots([10000, 10000]), marks: normMarks([act('AN1', 0), act('HA1', 13000)]) }), script = strokes(0, 20000);
  assert.deepEqual(envelope(rangePlan(t, script), script, { T: t }).pieces.map((p) => p.bounds), [[0, 13000], [13000, 20000]]);
  assert.equal(orphans({ bands: [{ t0: 10000, t1: 19999 }, { t0: 100, t1: 12900 }], keys: [] }, t).dropped, 0);
});

test('Track over the idle part of a shot whose action is Exposed leaves it out', () => {
  const t = one([base('presenting', 0), base('idle', 5000)]);
  assert.equal(shotSkip(t, 0), '', 'the whole shot: tracked for the throb');
  assert.match(shotSkip(t, 0, 8000, 15000), /^idle/);
  assert.ok(tagSpansOf(t, [], 8000, 15000).every((x) => x.state === 'idle'));
  assert.deepEqual(tagSpansOf(t).map((x) => [x.start_ms, x.end_ms]), [[5000, 20000]], 'the whole shot: only its idle part rests');
});

test("a modifier's parts follow who gives under it, not at the shot's middle", () => {
  const t = one([act('AN1', 0), base('oral', 14000, { path: { rw: 'c2', rp: 'mouth', gw: 'c1', gp: 'penis' } })]);
  assert.deepEqual(armOf({ kind: 'orgasm', t0: 15000, t1: 17000 }, t)[0], ['c1', 'balls']);
  assert.deepEqual(armOf({ kind: 'orgasm', t0: 2000, t1: 4000 }, t)[0], ['c2', 'balls']);
});

test('fusion: a tracked part of a shot, and each part of a shot tracked whole, read their own action', () => {
  const t = one([act('HA1', 0), act('AN1', 8000)]), run = (...s) => ({ id: 'r', scenes: s.map(([a, b]) => ({ start_ms: a, end_ms: b })) });
  const alone = (id) => runDerives(run([0, 20000]), one([act(id, 0)]))[0].acts, HJ = alone('HA1'), AN = alone('AN1');
  assert.notDeepEqual(HJ, AN);
  assert.deepEqual(runDerives(run([0, 6000]), t)[0].acts, HJ, 'only the handjob was tracked: it was read as the act at the middle');
  const [d] = runDerives(run([0, 20000]), t);
  assert.deepEqual(d.acts, AN);
  assert.deepEqual(d.parts.map((p) => [p.t0, p.t1, !!p.main, p.acts]), [[0, 8000, false, HJ], [8000, 20000, true, AN]]);
  assert.equal(runDerives(run([0, 20000]), one([act('AN1', 0)]))[0].parts, undefined);
});

test('fusion: two actions in one shot: each part plays what fusing its own span with its own act gives', () => {
  // the hand strokes the penis for 8 s, then rests while the hips stroke on their own rhythm
  const A = 8000, d = [wander(3, 1500), wander(4, 1500), wander(5, 900)], hip = (i) => Math.sin((2 * Math.PI * 1.7 * MS[i]) / 1000);
  const r = { ...runOf({
    c1_hand_r: { at: (i) => [0.5 + 0.01 * d[0][i], 0.5 + (MS[i] < A ? 0.05 * stroke(i) : 0.03 * d[2][i])] }, c2_penis: { at: (i) => [0.5 + 0.01 * d[0][i], 0.55 + (MS[i] < A ? 0 : 0.05 * hip(i))] },
    c2_hips: { at: (i) => [0.5 + 0.01 * d[1][i], 0.65 + (MS[i] < A ? 0.02 * d[2][i] : 0.05 * hip(i))] }, c1_hips: { at: (i) => [0.45, 0.6 + 0.01 * d[1][i]] },
  }, { pair: false }), id: 'r', scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }] };
  const t = one([act('HA1', 0), act('AN1', A)]), whole = runDerives(r, t), got = fusedChannel(r, { aspect: ASPECT, derives: whole });
  const corr = (x, y, a, b) => { let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; for (let i = 0; i < N; i++) if (MS[i] >= a && MS[i] < b && x[i] === x[i] && y(i) === y(i)) { const p = x[i], q = y(i); n++; sx += p; sy += q; xx += p * p; yy += q * q; xy += p * q; } return (n * xy - sx * sy) / Math.sqrt((n * xx - sx * sx) * (n * yy - sy * sy)); };
  const one1 = fusedChannel(r, { aspect: ASPECT, derives: [{ ...whole[0], parts: undefined }] });
  const hj = Math.abs(corr(got.v, stroke, 500, A - 500)), an = Math.abs(corr(got.v, hip, A + 500, 19500));
  assert.ok(hj > 0.9 && an > 0.9, `the handjob part follows the hand ${hj.toFixed(2)}, the rest the hips ${an.toFixed(2)} (before: ${Math.abs(corr(one1.v, stroke, 500, A - 500)).toFixed(2)}, ${Math.abs(corr(one1.v, hip, A + 500, 19500)).toFixed(2)})`);
  const own = fusedChannel({ ...r, scenes: [{ start_ms: 0, end_ms: A, sign: 1 }, { start_ms: A, end_ms: 20000, sign: 1 }] }, { aspect: ASPECT, derives: runDerives({ id: 'r', scenes: [{ start_ms: 0, end_ms: A }, { start_ms: A, end_ms: 20000 }] }, t) });
  for (let i = 0; i < N; i++) if (Math.abs(MS[i] - A) > 350 && own.v[i] === own.v[i]) assert.ok(Math.abs(got.v[i] - own.v[i]) < 1e-5, `at ${MS[i]}: ${got.v[i]} vs ${own.v[i]}`);
  assert.deepEqual(got.info[0].scene.tags, whole[0].acts, 'the panel reads the part at the middle');
  const at = Array.from(channelPatch({ ...r, channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } }, 'fused', {}, [], { aspect: ASPECT, derives: whole }).points0.at);
  assert.ok(at.every((x, k) => !k || x - at[k - 1] < 1500), 'strokes on both sides of the change, no hole at it');
});
