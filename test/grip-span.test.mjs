// paw-zgqt: a handjob's depth reads from its own span. The run scene starts before the hand arrives: there the whole penis
// shows (its visible length near the top), which set "fully out" for the whole scene, so the handjob only reached 0..0.6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelPatch } from '../src/lib/runs-channel.js';
import { channelOf } from '../src/lib/runs.js';
import { runDerives } from '../src/lib/rederive.js';
import { T, N, stroke, wander, runOf, ASPECT } from './fusion-synth.mjs';
import { T as TL, base } from './timeline-fixtures.mjs';

const ARRIVES = 240, T0 = T[ARRIVES], END = T[N - 1] + 1;   // the hand arrives 8 s in
const truth = Array.from({ length: N }, (_, i) => 0.5 + 0.5 * stroke(i));   // SAM's depth in the handjob, 1 = out
/** Before the hand: the whole penis, bobbing near its full length. Then the hand covers part of it: the visible length strokes
 *  over 0.4..0.75. No grip channel (two SAM pieces): the visible length leads, its deep end flagged hidden. */
function run() {
  const d1 = wander(21, 1200), d2 = wander(22, 700), bob = wander(23, 900);
  const r = runOf({ c1_hand_l: { at: (i) => [0.5 + 0.03 * d1[i], 0.5 + 0.012 * stroke(Math.max(0, i - 9)) + 0.03 * d2[i]] }, c2_hips: { at: () => [0.52, 0.7] }, c2_penis: { at: () => [0.52, 0.5] } }, { jitter: 0.006, pair: false });
  const pre = (i) => i < ARRIVES, hid = (i) => !pre(i) && truth[i] < 0.12, len = (i) => (pre(i) ? 0.92 + 0.03 * bob[i] : 0.4 + 0.35 * truth[i]);
  const C = r.channels;
  C.sem_c2_penis_len = channelOf(T.map((ms, i) => [ms, len(i)]));
  C.sem_c2_penis_in = channelOf(T.map((ms, i) => [ms, hid(i) ? null : 1 - truth[i]]));
  C.sem_c2_penis_in_conf = channelOf(T.map((ms, i) => [ms, hid(i) ? 0 : 0.95]));
  C.sem_c2_penis_why = channelOf(T.map((ms, i) => [ms, hid(i) ? 3 : 0]));
  r.scenes = [{ start_ms: 0, end_ms: END, sign: -1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'relative', l_full_w: 8 } } }];
  return { ...r, id: 'run6', channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } };
}
const p2p = (a) => { const s = a.filter((x) => x === x).sort((p, q) => p - q); return s[Math.floor(0.95 * (s.length - 1))] - s[Math.floor(0.05 * (s.length - 1))]; };
const near = (ms) => truth[Math.min(N - 1, Math.max(0, Math.round((ms * 30) / 1000)))];
const HJ = { smart: true, fuse: { depth: 'shaft' }, acts: ['handjob'] };

test('the handjob after a whole-penis stretch reaches its full depth: the scale is read over its own span', () => {
  const p = channelPatch(run(), 'fused', {}, [], { aspect: ASPECT, derives: [{ ...HJ, actSpans: [{ id: 'handjob', t0: T0, t1: END }] }] });
  assert.equal(p.channels.fused.info[0].grip?.from, 'length', 'the grip lead led');
  const at = Array.from(p.points0.at), pos = Array.from(p.points0.pos), I = at.map((t, q) => (t >= T0 + 500 ? q : -1)).filter((q) => q >= 0);
  assert.ok(I.length >= 16, 'points in the handjob');
  const P = I.map((q) => pos[q]), S = I.map((q) => near(at[q]));
  // its own recurring extremes are 0 and 100 (lib/shaft.js depthScale): at least SAM's depth, never squashed by the stretch before
  assert.ok(p2p(P) >= 0.95 * 100 * p2p(S), `the handjob's depth ${p2p(P).toFixed(0)} vs SAM's ${(100 * p2p(S)).toFixed(0)}`);
  const m = (a) => a.reduce((x, y) => x + y, 0) / a.length, r = (() => { const mp = m(P), ms = m(S); let a = 0, b = 0, c = 0; P.forEach((x, q) => { a += (x - mp) * (S[q] - ms); b += (x - mp) ** 2; c += (S[q] - ms) ** 2; }); return a / Math.sqrt(b * c); })();
  assert.ok(r > 0.9, `the points follow SAM: r ${r.toFixed(3)}`);
});

test("the run scene's derive says where each act holds when it holds over part of it", () => {
  const shots = [{ start_ms: 0, end_ms: END }];
  const hand = { rw: 'c1', gw: 'c2', rp: 'penis', gp: 'hand' }, exposed = { extra: ['exposed'] };
  const r = { id: 'run6', scenes: [{ start_ms: 0, end_ms: END }] };
  // the hand's base starts mid-shot (the base holding the shot's middle is the handjob)
  const [d] = runDerives(r, TL({ shots, marks: [base('act', 0, { path: exposed }), base('act', T0, { path: hand })] }));
  assert.deepEqual(d.acts, ['handjob']);
  assert.deepEqual(d.actSpans, [{ id: 'handjob', t0: T0, t1: END }]);
  // a handjob over the whole scene: no spans (the whole run scene)
  const [w] = runDerives(r, TL({ shots, marks: [base('act', 0, { path: hand })] }));
  assert.equal(w.actSpans, undefined);
});
