// paw-xlse7 (owner: "dildo sitting needs to track the dildo"): the act's key part gets the SAM depth pass by default (groups.js
// isDepth / isShaft / isKey, act-chips.js keyOf) and, where SAM is sure of it, its depth is the scene's default depth (shaft.js
// shaftOf reads the record `key`). The sidecar's cap order: trackers/tests/test_shaft.py test_depth_cap_*.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackGroups, isDepth, toggleDepth, isShaft, shaftShot, keyParts, isKey, depthByDefault } from '../src/features/tracking/groups.js';
import { shaftOf, shaftDepth, keySource } from '../src/lib/shaft.js';
import { arrivalShots } from '../src/lib/rederive.js';
import { pointsFromChannel } from '../src/lib/runs-channel.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { actSpans, chipsOf, chipLabel, chipTip } from '../src/features/tracking/act-chips.js';
import { channelOf } from '../src/lib/runs.js';
import { T as timeline } from './timeline-fixtures.mjs';

const SQ = [[0, 0], [1, 0], [1, 1]];
const grp = (who, part, side) => ({ name: [who, part, side].filter(Boolean).join('_'), who, part, ...(side ? { side } : {}), poly: SQ, t_ms: 10 });
const PAINTED = [grp('c1', 'anus'), grp('c1', 'slit'), grp('c2', 'hand', 'r'), grp('c2', 'forearm', 'r'), grp('y1', 'penis'), grp('c1', 'penis'), grp('c2', 'tail'), grp('c2', 'head'), grp('c2', 'foot', 'l')];
/** One 4 s shot with these groups under a base act `act` (a ROWS id), or tagged only (no mark: `tags` on the shot). */
const shot = (act, groups = PAINTED, o = {}) => timeline({ shots: [{ start_ms: 0, end_ms: 4000, groups, ...(o.tags ? { tags: o.tags } : {}) }],
  marks: act ? [{ id: 'a', kind: 'base', t0: 0, tag: act, path: pathOfAct(act) }] : [] });
const sent = (T) => Object.fromEntries(trackGroups(T, 0, 4000).filter((g) => g.depth || g.shaft).map((g) => [g.name, [g.shaft ? 'shaft' : 'depth', ...(g.key ? ['key'] : [])].join('+')]));

test('on by default: the toy ridden, the forearm fisting, the hand fingering, a tail in someone; nothing else', () => {
  assert.deepEqual(sent(shot('AN4')), { y1_penis: 'shaft+key' }, 'dildo sitting: the toy, not the rider\'s own penis');
  assert.deepEqual(sent(shot('VA3')), { y1_penis: 'shaft+key' });
  assert.deepEqual(sent(shot('AN14')), { c2_forearm_r: 'depth+key' }, 'fisting: the forearm (fusion leads with it)');
  assert.deepEqual(sent(shot('AN13')), { c2_hand_r: 'depth+key' }, 'fingering: the hand');
  assert.deepEqual(sent(shot('VA11')), { c2_hand_r: 'depth+key' });
  assert.deepEqual(sent(shot('AN18')), { c2_tail: 'depth+key' });
  assert.deepEqual(sent(shot('AN15')), { c2_foot_l: 'depth+key' }, 'a foot in');
  // fisting with only the hand painted: the hand (what the chip asks for)
  assert.deepEqual(sent(shot('AN14', PAINTED.filter((g) => g.part !== 'forearm'))), { c2_hand_r: 'depth+key' });
  // a penis giving keeps today's shaft rule (no key: the shaft is the default depth as before); licking, a handjob: no key part
  assert.deepEqual(sent(shot('AN1')), { c1_penis: 'shaft', y1_penis: 'shaft' }, 'as before: every penis painted in a penetration shot');
  assert.deepEqual(sent(shot('AN17')), {});
  assert.deepEqual(sent(shot('HA1')), {});
  assert.deepEqual(sent(shot('AN16')), {}, 'tongue fucking: the tongue is the head\'s section, SAM on the head says no depth');
  assert.deepEqual(sent(shot(null)), {}, 'no act');
  // an old project's tags (no mark): their path, any character's part
  assert.deepEqual([...keyParts({ tags: ['anal', 'fisting'], groups: PAINTED }).names], ['c2_forearm_r']);
  // tags guess the giver as the paths do (the Top gives): never the receiver's part
  assert.deepEqual([...keyParts({ tags: ['anal', 'fisting'], groups: [grp('c1', 'forearm', 'l')] }).names], [], 'the receiver\'s forearm');
  assert.deepEqual([...keyParts({ tags: ['anal', 'fingering'], groups: [grp('c2', 'hand', 'r'), grp('c1', 'hand', 'l')] }).names], ['c2_hand_r']);
  // a path that names no giver: no key part at all
  assert.deepEqual([...keyParts({ paths: [{ rp: 'anus', gp: 'fist' }], groups: PAINTED }).names], []);
  // the key part not painted: nothing is measured for it (the act chip asks for it)
  assert.deepEqual(sent(shot('AN4', PAINTED.filter((g) => g.who !== 'y1'))), {});
  // another character's hand is not the giver's
  assert.deepEqual(sent(shot('AN13', [grp('c1', 'anus'), grp('c1', 'hand', 'r')])), {});
});

test('the shot as isDepth reads it is built once per shot and marks (the Groups list asks per row)', () => {
  const T = shot('AN14'), s = shaftShot(T, 0);
  assert.equal(shaftShot(T, 0), s);
  assert.notEqual(shaftShot({ ...T, marks: [...T.marks] }, 0), s, 'marks edited: built again');
  assert.notEqual(shaftShot({ ...T, shots: [{ ...T.shots[0] }] }, 0), s, 'the shot edited (its groups): built again');
});

test('his flag holds: off stays off, on stays on; the toggle stores only a difference from the default', () => {
  const T = shot('AN14'), s = shaftShot(T, 0), arm = PAINTED.find((g) => g.name === 'c2_forearm_r'), hand = PAINTED.find((g) => g.name === 'c2_hand_r');
  assert.ok(isDepth(arm, s) && depthByDefault(arm, s) && !isDepth(hand, s));
  const off = toggleDepth(arm, s);
  assert.equal(off.depth, false);
  assert.ok(!isDepth(off, s));
  assert.deepEqual(toggleDepth(off, s), arm, 'back on: no key, the default again');
  const T2 = timeline({ ...T, shots: [{ ...T.shots[0], groups: PAINTED.map((g) => (g === arm ? off : g)) }] });
  assert.deepEqual(sent(T2), {}, 'his off goes out as nothing');
  const on = toggleDepth(hand, s);
  assert.equal(on.depth, true);
  const T3 = timeline({ ...T, shots: [{ ...T.shots[0], groups: PAINTED.map((g) => (g === hand ? on : g)) }] });
  assert.deepEqual(sent(T3), { c2_hand_r: 'depth', c2_forearm_r: 'depth+key' }, 'his own on: measured, not the key');
  // the toy: his shaft flag off wins too
  const toyOff = { ...PAINTED.find((g) => g.name === 'y1_penis'), shaft: false };
  assert.ok(!isShaft(toyOff, shaftShot(shot('AN4'), 0)));
  // no shot given (an old caller): only his flag, as before
  assert.ok(!isDepth(arm) && isDepth({ ...arm, depth: true }));
});

test('riding a toy is the toy; penetration by a penis is the shaft (a DP of penis and toy: no key, the shafts as before)', () => {
  const both = timeline({ shots: [{ start_ms: 0, end_ms: 4000, groups: PAINTED }], marks: [{ id: 'a', kind: 'base', t0: 0, tag: 'AN4', path: pathOfAct('AN4') }, { id: 's', kind: 'second', t0: 0, t1: 4000, tag: 'VA1', path: pathOfAct('VA1'), mode: 'blend' }] });
  const s = shaftShot(both, 0);
  assert.ok(keyParts(s).penis && keyParts(s).names.has('y1_penis'));
  assert.ok(isShaft(PAINTED.find((g) => g.name === 'y1_penis'), s), 'still measured');
  assert.ok(!isKey(PAINTED.find((g) => g.name === 'y1_penis'), s), 'but not the default over the penis');
});

// ---- the read side: a run with a penis shaft and a key depth part (the forearm), as part-depth.test.mjs builds them ----
const A = 16 / 9, N = 120, TT = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / 30));
const ANG = (-40 * Math.PI) / 180, U = [Math.cos(ANG), Math.sin(ANG)], LF = 0.3, E = [0.62 * A, 0.38];
const vis = (t) => 0.6 + 0.3 * Math.cos((2 * Math.PI * t) / 1000);
const ch = (f) => channelOf(TT.map((t, i) => { const v = f(t, i); return [t, v === v && v != null ? v : null]; }));
const shaftCh = (P, v, conf = () => 1, why = null) => ({
  [P + 'len']: ch((t) => v(t)), [P + 'in']: ch((t) => 1 - v(t)), [P + 'in_conf']: ch(conf), ...(why ? { [P + 'why']: ch(why) } : {}),
  [P + 'bx']: ch((t) => (E[0] - v(t) * LF * U[0]) / A), [P + 'by']: ch((t) => E[1] - v(t) * LF * U[1]),
  [P + 'ex']: ch(() => E[0] / A), [P + 'ey']: ch(() => E[1]), [P + 'w']: ch(() => 0.05) });
const armV = (t) => 0.5 + 0.2 * Math.cos((2 * Math.PI * t) / 1000);
function run({ penis = true, key = true, conf = () => 1, why = null, penisConf = () => 1 } = {}) {
  const rec = { ...(penis ? { c1_penis: { source: 'sam', full: 'seen', l_full_w: 5 } } : {}), c2_forearm_r: { source: 'sam', full: 'relative', l_full_w: 4, role: 'part', ...(key ? { key: true } : {}) } };
  return { id: 'r', range: { start: 0, end: 4000 }, flips: [], scenes: [{ start_ms: 0, end_ms: 4000, sign: 1, shaft: rec }],
    points0: { at: Float64Array.from([0, 4000]), pos: Float64Array.from([50, 50]) },
    channels: { ...(penis ? shaftCh('sem_c1_penis_', vis, penisConf) : {}), ...shaftCh('sem_c2_forearm_r_', armV, conf, why), proj: ch((t) => vis(t)) } };
}

test('a confident key part is the scene\'s default depth (over a penis also measured); unsure, the current signal plays', () => {
  assert.equal(shaftOf(run(), 0).name, 'c2_forearm_r', 'the act decides: the key part over the penis');
  assert.equal(shaftOf(run({ penis: false }), 0).name, 'c2_forearm_r');
  assert.equal(shaftDepth(run({ penis: false }), 0, TT, null, { aspect: A }).name, 'c2_forearm_r');
  assert.equal(pointsFromChannel(run({ penis: false }), 'proj', { aspect: A }).depthUsed[0].used, 'shaft', 'its depth plays');
  // not the key (he turned it on himself): read only by name, as before
  assert.equal(shaftOf(run({ key: false }), 0).name, 'c1_penis');
  assert.equal(shaftOf(run({ key: false, penis: false }), 0), null);
  // unsure: confident on half the scene only, or SAM's reason says lost / hidden on most of it
  const half = (t) => (t < 2000 ? 1 : 0);
  assert.equal(shaftOf(run({ conf: half }), 0).name, 'c1_penis', 'the penis plays as before');
  assert.equal(shaftOf(run({ conf: half, penis: false }), 0), null, 'nothing: the current signal plays');
  assert.deepEqual(pointsFromChannel(run({ conf: half, penis: false }), 'proj', { aspect: A }).depthUsed, []);
  assert.equal(shaftOf(run({ why: (t) => (t < 3000 ? 5 : 0), penis: false }), 0), null, 'lost on 75 %: no default');
  assert.equal(shaftOf(run({ why: (t) => (t < 1000 ? 3 : 0), penis: false }), 0).name, 'c2_forearm_r', 'hidden on 25 %: still sure');
});

// paw-eg0bm: his toy shot (one part painted, SAM sure of it on 99 %) played flow's turns over it: nothing to fuse, so painting it did not count
test('a sure key part alone plays its own depth when its run arrives; not where the run fuses, he picked a source, or SAM is unsure', () => {
  const alone = run({ penis: false }), toy = { ...alone, scenes: [{ ...alone.scenes[0], shaft: { y1_penis: { source: 'sam', full: 'seen', l_full_w: 5, key: true } }  }], channels: { ...shaftCh('sem_y1_penis_', vis), proj: ch((t) => vis(t)) } };
  assert.equal(keySource(alone, 1000), 'part:c2_forearm_r');
  assert.equal(keySource(toy, 1000), 'shaft');
  assert.deepEqual([keySource(toy, 9000), keySource(run({ key: false, penis: false }), 1000), keySource(run({ conf: (t) => (t < 2000 ? 1 : 0), penis: false }), 1000)], [null, null, null], 'outside the run; no key part; unsure');
  const shots = (d) => [{ start_ms: 0, end_ms: 4000, ...(d ? { derives: { r: { inherit: true, ...d } } } : {}) }], arrive = (s, o = {}) => arrivalShots(s, toy, { key: (ms) => keySource(toy, ms), ...o })[0].derives?.r;
  assert.equal(arrive(shots()).source, 'shaft');
  assert.equal(arrive(shots(), { fuse: true }).source, undefined, 'fused: Smart stroke has its depth');
  assert.equal(arrive(shots({ source: 'flow' })).source, 'flow', 'his pick stays');
  assert.equal(arrivalShots(shots(), alone, {})[0].derives, undefined, 'not asked for: as before');
});

test('his picks win: a depth range he chose, a source by name', () => {
  const R = run({ penis: false });
  const p = pointsFromChannel(R, 'proj', { aspect: A, strokes: { range: 'scene' } });
  assert.ok(p.depthUsed.every((d) => d.used !== 'shaft'), 'his range');
  assert.equal(shaftOf(R, 0, { part: 'c1_tail' }), null, 'by name: only that part');
});

test('the act chip asks for the toy (a Toy\'s shaft, never a character\'s penis), and first', () => {
  const marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'AN4', path: pathOfAct('AN4') }];
  const [c] = chipsOf(actSpans(marks, 19800), [], () => null);
  assert.deepEqual([c.part, c.who, c.toy, chipLabel(c)], ['penis', 'y1', true, 'Track the toy']);
  assert.equal(chipTip(c), 'Paint Toy 1, then T tracks only this action');
  const ser = (names) => ({ id: 'r', keyPart: 1, channels: Object.fromEntries(names.map((n) => [`sem_${n}_n`, ch(() => 0.1)])) });
  const pieces = [{ kind: 'run', id: 'r', t0: 0, t1: 19800 }];
  assert.equal(chipsOf(actSpans(marks, 19800), pieces, () => ser(['c1_anus', 'c2_penis']))[0].toy, true, 'the Top\'s penis is not the toy');
  assert.deepEqual(chipsOf(actSpans(marks, 19800), pieces, () => ser(['c1_anus', 'y1_penis'])), []);
  // an old project: the dildo painted as the Top's penis and tracked as a shaft still counts (no chip back over it); unmeasured, it does not
  const shaftRun = (names) => ({ ...ser(names), channels: { ...ser(names).channels, ...Object.fromEntries(names.filter((n) => n.endsWith('penis')).map((n) => [`sem_${n}_in`, ch(() => 0.5)])) } });
  assert.deepEqual(chipsOf(actSpans(marks, 19800), pieces, () => shaftRun(['c1_anus', 'c2_penis'])), []);
  assert.deepEqual(chipsOf(actSpans(marks, 19800), pieces, () => shaftRun(['c1_anus', 'c1_penis'])).map((x) => [x.part, x.toy]), [['penis', true]], 'the rider\'s own penis is no toy');
  // bug hunt (sam-knot): a run tracked before the key part (no run.keyPart) never measured an old toy act's penis (no 'penetration'
  // tag): the dildo painted as the Top's penis still counts there, so no chip comes back over his old projects
  const { keyPart: _, ...old } = ser(['c1_anus', 'c2_penis']);
  assert.deepEqual(chipsOf(actSpans(marks, 19800), pieces, () => old), [], 'an old run: the giver\'s penis is the toy');
  assert.equal(chipsOf(actSpans(marks, 19800), pieces, () => ({ ...old, channels: ser(['c1_anus', 'c1_penis']).channels }))[0].toy, true, 'not the rider\'s own');
  for (const [act, part] of [['AN14', 'hand'], ['AN13', 'hand'], ['AN18', 'tail']]) assert.equal(chipsOf(actSpans([{ ...marks[0], tag: act, path: pathOfAct(act) }], 19800), [], () => null)[0].part, part, act);
});

// bug hunt (sam-knot): a fingering / foot key part went out split off its fingers / toes section (taxonomy v3), so SAM measured
// the palm, never what goes in. It goes whole now, the section still its own group; an older run's split seed still matches.
test('the key hand goes to SAM whole, fingers and all; the fingers stay a group of their own; an older split seed still matches', async () => {
  const { withSection, encodeMask, splitSection } = await import('../src/features/tracking/groups.js');
  const { groupFp, newForRun, seedsOf } = await import('../src/lib/runs-add.js');
  const W = 80, H = 45, rect = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return a; };
  const sq = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
  const g = (name, who, part, r, side) => ({ name, who, part, ...(side ? { side } : {}), poly: sq(...r), pinned: true, t_ms: 10, source: 'user', mask: encodeMask({ w: W, h: H, a: rect(...r) }) });
  for (const [act, part, sec, side] of [['AN13', 'hand', 'fingers', 'r'], ['AN15', 'foot', 'toes', 'l']]) {
    const own = withSection(g(`c2_${part}_${side}`, 'c2', part, [20, 10, 60, 20], side), rect(45, 10, 60, 20), { w: W, h: H });
    const out = trackGroups(shot(act, [g('c1_anus', 'c1', 'anus', [60, 10, 70, 20]), own]), 0, 4000);
    const k = out.find((x) => x.name === own.name), s = out.find((x) => x.name === `c2_${sec}_${side}`);
    assert.ok(k.depth && k.key, `${act}: the ${part} is the key part`);
    assert.deepEqual(k.poly, own.poly, `${act}: its whole outline, the ${sec} in it`);
    assert.ok(s && !s.depth, `${act}: the ${sec} still tracked as their own group`);
    const old = { groupSeeds: seedsOf([{ ...k, poly: splitSection(own).poly, altPoly: undefined }]) };   // a run tracked when it went split
    assert.notEqual(old.groupSeeds[0].fp, groupFp(k));
    assert.deepEqual(newForRun([k], old).changed, [], `${act}: the older run's seed is not a changed one (Track adds, never re-tracks)`);
  }
  // not the key part (a handjob): split as before
  const hj = withSection(g('c2_hand_r', 'c2', 'hand', [20, 10, 60, 20], 'r'), rect(45, 10, 60, 20), { w: W, h: H });
  assert.deepEqual(trackGroups(shot('HA1', [hj]), 0, 4000).find((x) => x.name === 'c2_hand_r').poly, splitSection(hj).poly, 'a hand not measured: its split outline, as before');
});
