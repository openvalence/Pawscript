// paw-br9e8 / paw-l8c5f: the long-project caches and the per-scene channel pass give the same output as working it all out fresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangePlan, turnStats } from '../src/lib/autorange.js';
import { baseTurns } from '../src/lib/fx.js';
import { joinsOf, cutsOf, joinFx, joinParams, capSeams } from '../src/lib/join.js';
import { median } from '../src/lib/gen/util.js';
import { modSpans } from '../src/lib/autorange-env.js';
import { sceneTags, ownTags } from '../src/features/timeline/acts.js';
import { pointsFromChannel } from '../src/lib/runs-channel.js';
import { longT } from '../dev/perf/plan-bench.mjs';
import { runOf, T as FT, stroke, wander } from './fusion-synth.mjs';

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const cold = (T, script, o) => rangePlan(structuredClone(T), structuredClone(script), o);
const linked = (i) => i % 5 === 0;

test('a plan from warm caches is the plan worked out cold (400 shots)', () => {
  const { T, script } = longT();
  const a = rangePlan(T, script, { linked }), b = rangePlan(T, script, { linked });
  assert.equal(new Set(a.map((r) => r.i)).size, 400);   // a shot where the action changes has a row per action (paw-t09g)
  same(a, b, 'warm = first');
  same(a, cold(T, script, { linked }), 'warm = cold');
});

test('after edits, the warm caches give what a cold plan gives', () => {
  const { T, script } = longT();
  rangePlan(T, script, { linked });   // warm every cache on the old lists
  const s = T.shots, k = 40, mid = Math.round((s[k].start_ms + s[k].end_ms) / 2);
  const edits = [
    // a cut: new shots, same marks / fx / points
    { ...T, shots: [...s.slice(0, k), { ...s[k], end_ms: mid }, { start_ms: mid, end_ms: s[k].end_ms }, ...s.slice(k + 1)] },
    // an effect moved (a new fx list): the event modifiers over the shots change
    { ...T, fx: T.fx.map((e, i) => (i === 1 ? { ...e, t0: e.t0 + 30000, t1: e.t1 + 30000 } : e)) },
    // a base ended early (new marks, same shots array): the repositioning gaps change
    { ...T, marks: T.marks.map((m) => (m.id === 'b3' ? { ...m, t1: m.t0 + 20000 } : m)) },
  ];
  for (const [n, E] of edits.entries()) same(rangePlan(E, script, { linked }), cold(E, script, { linked }), `edit ${n}`);
  // points edited (a new script list), the shots as they were
  const moved = script.map((p, i) => (i % 3 ? p : { ...p, pos: 100 - p.pos }));
  same(rangePlan(T, moved, { linked }), cold(T, moved, { linked }), 'points edited');
});

test('turnStats medians are util.js median', () => {
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 40; n++) {
    const pts = []; for (let at = 0, i = 0; at < 20000; i++, at += 80 + Math.round(400 * rnd())) pts.push({ at, pos: Math.round(i % 2 ? 60 + 40 * rnd() : 40 * rnd()) });
    const t0 = Math.round(5000 * rnd()), t1 = t0 + 2000 + Math.round(12000 * rnd()), st = turnStats(pts, t0, t1), B = baseTurns(pts, t0, t1);
    if (!B.length) continue;
    const d = B.slice(1).map((x, i) => Math.abs(x.pos - B[i].pos)), h = B.slice(1).map((x, i) => x.at - B[i].at);
    assert.equal(st.median, median(B.map((x) => x.pos)));
    assert.equal(st.amp, d.length ? median(d) : 0);
    assert.equal(st.halfMs, h.length ? median(h) : 0);
  }
});

test('modSpans: a new fx list is read anew', () => {
  const fx = [{ id: 'o', kind: 'orgasm', t0: 1000, t1: 3000, params: {} }], s = { start_ms: 0, end_ms: 5000 };
  same(modSpans(fx, s), { orgasm: [{ t0: 1000, t1: 3000 }] });
  same(modSpans(fx, s), modSpans(structuredClone(fx), s));
  same(modSpans([{ ...fx[0], t1: 2000 }], s), { orgasm: [{ t0: 1000, t1: 2000 }] });
});

test('ownTags = sceneTags of the shot without its describe, kept per shot', () => {
  const s = { start_ms: 0, end_ms: 4000, tags: ['internal', { id: 'doggystyle', t0: 3000, t1: 9000 }], describe: { tags: [{ tag: 'fellatio', score: 0.9 }], summary: { acts: ['fellatio'] } } };
  const a = ownTags(s);
  same(a, sceneTags({ start_ms: 0, end_ms: 4000, tags: s.tags }));
  assert.equal(ownTags(s), a, 'kept');
  s.tags = ['cowgirl_position'];
  same(ownTags(s), sceneTags({ start_ms: 0, end_ms: 4000, tags: s.tags }), 'new tags read anew');
  s.end_ms = 2000; s.tags = [{ id: 'doggystyle', t0: 3000, t1: 9000 }];
  same(ownTags(s), sceneTags({ start_ms: 0, end_ms: 2000, tags: s.tags }), 'moved end read anew');
});

test('pointsFromChannel only: i = the whole-channel pass inside scene i (channelPatch per scene)', () => {
  const w = wander(5), run = runOf({ a: { at: (i) => [0.5 + 0.1 * w[i], 0.5 + 0.2 * stroke(i)] } });
  const cuts = [0, 4000, 9000, 13000, 17000];
  run.scenes = cuts.map((t, k) => ({ start_ms: t, end_ms: cuts[k + 1] ?? FT[FT.length - 1] + 1, sign: k % 2 ? -1 : 1 }));
  const lo = (i) => (i ? cuts[i] : -Infinity), hi = (i) => (i + 1 < cuts.length ? cuts[i + 1] : Infinity);
  const inS = (p, i) => [...p.at].flatMap((x, j) => (x >= lo(i) && x < hi(i) ? [[x, p.pos[j], p.why[j], p.by[j], p.cap[j]]] : []));
  const lows = (p, i) => p.low.filter((l) => l.t1 > lo(i) && l.t0 < hi(i));
  for (const ch of ['who_pair_proj', 'sem_a_y']) for (const opts of [{}, { flipped: [2] }, { strokes: { undrift: false, shape: 'turns', range: 'scene' } }]) {
    const whole = pointsFromChannel(run, ch, opts);
    assert.ok(whole.at.length > 20, ch);
    cuts.forEach((_, i) => {
      const one = pointsFromChannel(run, ch, { ...opts, only: i });
      same(inS(one, i), inS(whole, i), `${ch} ${JSON.stringify(opts)} scene ${i}`);
      same(lows(one, i), lows(whole, i), `${ch} low scene ${i}`);
      same(one.depthUsed.filter((d) => Math.max(0, d.k) === i), whole.depthUsed.filter((d) => Math.max(0, d.k) === i), `${ch} depthUsed scene ${i}`);
    });
  }
});

test('paw-yy2nk: a cut\'s two shots, found in one pass, are the first ones within 1 ms of it', () => {
  const { T } = longT(), rough = T.shots.map((s, i) => ({ ...s, start_ms: s.start_ms + (i % 3) / 3, end_ms: s.end_ms + ((i + 1) % 3) / 3 - (i % 7 === 0 ? 0.9 : 0) }));
  const odd = [{ start_ms: 0, end_ms: 500 }, { start_ms: 500, end_ms: 501 }, { start_ms: 501, end_ms: 501.5 }, { start_ms: 501.5, end_ms: Infinity }];
  for (const shots of [T.shots, rough, odd]) {
    const js = joinsOf(shots, {});
    assert.equal(js.length, cutsOf(shots).length);
    for (const j of js) {
      assert.equal(j.a0, shots.find((s) => Math.abs(s.end_ms - j.at) <= 1)?.start_ms ?? -Infinity);
      assert.equal(j.b1, shots.find((s) => Math.abs(s.start_ms - j.at) <= 1)?.end_ms ?? Infinity);
    }
  }
});

test('a Join works on its own reach: what it plays is the same, and the rest of a long script is not gone through', () => {
  let reads = 0;
  const c = 1800000, far = (p) => ({ at: p.at, get pos() { reads++; return p.pos; } });
  const pts = Array.from({ length: 36000 }, (_, i) => ({ at: i * 100 + 50, pos: i % 2 ? (i * 100 < c ? 90 : 60) : (i * 100 < c ? 10 : 35) }));
  const near = (p) => Math.abs(p.at - c) < 20000, long = pts.map((p) => (near(p) ? p : far(p)));
  for (const type of ['crossfade', 'bridge', 'hold', 'hard']) for (const tidy of [true, false]) {
    const p = { ...joinParams({}), type, tidy }, want = joinFx(pts.filter(near), c, p);
    reads = 0;
    const got = joinFx(long, c, p);
    assert.equal(reads, 0, `${type}: points far from the cut were read`);
    same(got.filter(near), want, type);
    assert.equal(got.filter((x) => !near(x)).length, long.filter((x) => !near(x)).length);
    if (type === 'crossfade' && tidy) assert.notEqual(got, long);
  }
});

test('the ceiling at many cuts: one after another gives what all at once gives, and the script given stays as it was', () => {
  const pts = Array.from({ length: 4000 }, (_, i) => ({ at: i * 90, pos: (i * 37) % 101 })), was = JSON.stringify(pts), cuts = Array.from({ length: 59 }, (_, i) => (i + 1) * 6000);
  const all = capSeams(pts, cuts, { maxSpeed: 400 }).out, one = cuts.reduce((s, c) => capSeams(s, [c], { maxSpeed: 400 }).out, pts);
  assert.notEqual(all, pts);
  same(all, one);
  assert.equal(JSON.stringify(pts), was);
});
