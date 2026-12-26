// paw-b52d: a static handjob where SAM's shaft reading is right and fusion was "completely wrong, inverted and doesn't follow the
// full strokes" (the owner). The hand splits the shaft; the sidecar flags the deep end (the hand at the entry) as hidden. A ghost
// hand (its points drift and barely stroke) must not drag the output: SAM leads as it reads (lib/depth-seat.js gripLead).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelPatch } from '../src/lib/runs-channel.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { channelOf } from '../src/lib/runs.js';
import { T, N, stroke, wander, runOf, ASPECT } from './fusion-synth.mjs';

const truth = Array.from({ length: N }, (_, i) => 0.5 + 0.5 * stroke(i));   // SAM's depth, 1 = out
/** A handjob run: a ghost hand (drift + a weak late stroke + jitter), still hips, SAM's shaft as tracked; scene sign -1. grip: the
 *  sidecar's vNEXT grip channel too (else only the visible length, its deep end flagged hidden). */
function hjRun({ grip = false } = {}) {
  const d1 = wander(21, 1200), d2 = wander(22, 700);
  const run = runOf({ c1_hand_l: { at: (i) => [0.5 + 0.03 * d1[i], 0.5 + 0.012 * stroke(Math.max(0, i - 9)) + 0.03 * d2[i]] }, c2_hips: { at: () => [0.52, 0.7] }, c2_penis: { at: () => [0.52, 0.5] } }, { jitter: 0.006, pair: false });
  const hid = (i) => truth[i] < 0.12, len = (i) => 0.4 + 0.5 * truth[i];
  const C = run.channels;
  C.sem_c2_penis_len = channelOf(T.map((ms, i) => [ms, len(i)]));
  C.sem_c2_penis_in = channelOf(T.map((ms, i) => [ms, hid(i) ? null : 1 - truth[i]]));
  C.sem_c2_penis_in_conf = channelOf(T.map((ms, i) => [ms, hid(i) ? 0 : 0.95]));
  C.sem_c2_penis_why = channelOf(T.map((ms, i) => [ms, hid(i) ? 3 : 0]));
  if (grip) { C.sem_c2_penis_grip = channelOf(T.map((ms, i) => [ms, 1 - truth[i]])); C.sem_c2_penis_grip_conf = channelOf(T.map((ms) => [ms, 0.9])); }
  run.scenes = [{ start_ms: 0, end_ms: run.range.end, sign: -1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'relative', l_full_w: 8 } } }];
  return { ...run, id: 'run6', channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } };
}
const corr = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c); };
const p2p = (a) => { const s = a.filter((x) => x === x).sort((p, q) => p - q); return s[Math.floor(0.95 * (s.length - 1))] - s[Math.floor(0.05 * (s.length - 1))]; };
const near = (ms) => truth[Math.min(N - 1, Math.max(0, Math.round((ms * 30) / 1000)))];
const HJ = { smart: true, fuse: { depth: 'shaft' }, acts: ['handjob'] };

for (const grip of [false, true]) test(`handjob + ghost hand${grip ? ' + the grip channel' : ' (visible length, deep end hidden)'}: the trace and the points follow SAM, the right way up, full depth`, () => {
  const p = channelPatch(hjRun({ grip }), 'fused', {}, [], { aspect: ASPECT, derives: [HJ] });
  assert.equal(p.channels.fused.info[0].grip?.from, grip ? 'grip' : 'length', 'the grip lead led');
  const lt = Array.from(p.lane.t), lv = Array.from(p.lane.v), I = lv.map((v, i) => (v === v ? i : -1)).filter((i) => i >= 0);
  const L = I.map((i) => lv[i]), S = I.map((i) => near(lt[i]));
  assert.ok(corr(L, S) > 0.9, `the trace against SAM r ${corr(L, S).toFixed(3)} (inverted: negative)`);
  assert.ok(Math.abs(p2p(L) / p2p(S) - 1) < 0.15, `the trace's depth ${p2p(L).toFixed(2)} vs SAM's ${p2p(S).toFixed(2)}`);
  const at = Array.from(p.points0.at), pos = Array.from(p.points0.pos);
  assert.ok(at.length >= 16, 'points');
  const Sp = at.map(near);
  assert.ok(corr(pos, Sp) > 0.9, `the points against SAM r ${corr(pos, Sp).toFixed(3)}`);
  assert.ok(Math.abs(p2p(pos) / (100 * p2p(Sp)) - 1) < 0.15, `the points' depth ${p2p(pos).toFixed(0)} vs SAM's ${(100 * p2p(Sp)).toFixed(0)}`);
});

test('the grip lead is a hand-on-shaft choice: not on penetration, not without act tags', () => {
  for (const acts of [['penetration'], ['handjob', 'penetration'], undefined]) {
    const f = fusedChannel(hjRun({ grip: true }), { aspect: ASPECT, derives: [{ ...HJ, acts }] });
    assert.equal(f.info[0].grip, undefined, JSON.stringify(acts));
  }
  assert.equal(fusedChannel(hjRun(), { aspect: ASPECT, derives: [{ ...HJ, acts: ['masturbation'] }] }).info[0].grip?.from, 'length');
});
