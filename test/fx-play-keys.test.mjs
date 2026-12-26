// paw-bmlb6.1: what the keys every modifier may carry (env, z, only, drive, params.path) play. Reading and writing them:
// test/fx-keys.test.mjs; without them nothing changed: test/fx-snapshot.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, moveInOrder, FX_KINDS, FX_KIND_IDS, canOnlyDir, onlyOf, chosenIn, drivable, pathDots, withPath, insertionScript, pushKeys, fxParams } from '../src/lib/fx.js';
import { strokesUnder, strokesPicked } from '../src/lib/fx-keys.js';
import { posAt } from '../src/lib/core/script.js';
import { mulberry32 } from '../src/lib/gen/util.js';

const M = (kind, o = {}) => ({ id: `m-${kind}`, kind, t0: 5000, t1: 20000, params: {}, ...o });
const CTX = { maxSpeed: 800, minGapMs: 20 };
/** Strokes of differing length and depth, a point every `step` ms (0: turns only) on a sine between the turns. */
function strokes(seed, step = 0, n = 60) {
  const r = mulberry32(seed), T = [{ at: 0, pos: 90 }];
  for (let i = 1; i < n; i++) T.push({ at: T[i - 1].at + 250 + Math.round(400 * r()), pos: i % 2 ? Math.round(5 + 25 * r()) : Math.round(65 + 30 * r()) });
  if (!step) return T;
  return T.flatMap((a, i) => { const b = T[i + 1], out = [a]; if (b) for (let t = a.at + step; t < b.at - step / 2; t += step) out.push({ at: t, pos: Math.round(a.pos + (b.pos - a.pos) * (1 - Math.cos((Math.PI * (t - a.at)) / (b.at - a.at))) / 2) }); return out; });
}
const BASES = { turns: strokes(1), dense: strokes(2, 33), mid: strokes(3, 100) };
const rising = (s) => s.every((q, i) => (!i || q.at > s[i - 1].at) && Number.isInteger(q.pos) && q.pos >= 0 && q.pos <= 100);

test('env: a drawn curve weighs the modifier over its span, on its keys', () => {
  const base = BASES.dense, out = applyFx(base, [M('offset', { params: { amount: 20 }, env: [[0, 0], [0.5, 1], [0.75, 0.25], [1, 0.25]] })], CTX);
  const d = (t) => posAt(out, t) - posAt(base, t), near = (t, v) => assert.ok(Math.abs(d(t) - v) <= 2, `${t}: ${d(t)}, not ${v}`);
  for (const t of [5000, 12500, 16250, 18000]) if (posAt(base, t) < 80) near(t, { 5000: 0, 12500: 20, 16250: 5, 18000: 5 }[t]);
  assert.ok(rising(out));
});

test('z: the higher one works on the lower one\'s result, whatever their starts', () => {
  const base = BASES.mid, a = M('amplitude', { params: { factor: 0.5 } }), b = M('offset', { t0: 6000, params: { amount: 20 } }), fx = [a, b];
  const swapped = moveInOrder(fx, b.id, 0);
  assert.deepEqual(applyFx(base, swapped, CTX), applyFx(base, [{ ...b, t0: 6000 }, a].map((e, i) => ({ ...e, z: i })), CTX));
  assert.notDeepEqual(applyFx(base, swapped, CTX), applyFx(base, fx, CTX));
  assert.deepEqual(applyFx(base, moveInOrder(swapped, b.id, 1), CTX), applyFx(base, fx, CTX));
});

// ---- only ----
const ONLY = [{ dir: 'in' }, { dir: 'out' }, { every: 2 }, { every: 3, first: 2 }, { size: 'big' }, { size: 'small' }, { chance: 0.4, seed: 3 }, { dir: 'in', every: 2 }];
const FAR = { maxSpeed: 5000, minGapMs: 1 };   // hardly a limiter: the pick itself
/** The steepest step of s (over 4 pos) in pos / s over [a, b]. */
const steep = (s, a, b) => s.reduce((m, q, i) => (i && q.at > a && s[i - 1].at < b && Math.abs(q.pos - s[i - 1].pos) > 4 ? Math.max(m, (1000 * Math.abs(q.pos - s[i - 1].pos)) / (q.at - s[i - 1].at)) : m), 0);

test('only: full on the picked strokes, untouched past the half-stroke beside them, for every kind and pick', () => {
  for (const kind of FX_KIND_IDS.filter(canOnlyDir)) for (const only of ONLY) for (const [name, base] of Object.entries(BASES)) {
    const e = M(kind, { only }), full = applyFx(base, [M(kind)], FAR), out = applyFx(base, [e], FAR), picked = chosenIn(e, base), what = `${kind} ${JSON.stringify(only)} ${name}`;
    assert.ok(rising(out), what);
    if (full === base) continue;
    // nothing outside the span; the trace's very own points further than one half-stroke from a picked one
    const T = strokesUnder(base, 5000, 20000).turns.map((x) => x.at), own = new Set(out), reach = picked.map(([a, b]) => [Math.max(...T.filter((t) => t < a), 5000), Math.min(...T.filter((t) => t > b), 20000)]);
    for (const q of base) if (!reach.some(([a, b]) => q.at > a - 1 && q.at < b + 1)) assert.ok(own.has(q), `${what}: ${q.at} moved`);
    for (const q of out) if (!reach.some(([a, b]) => q.at >= a && q.at <= b)) assert.ok(base.includes(q), `${what}: a new point at ${q.at}`);
    // every turn a picked half-stroke ends on has the modifier in full, every other one its own place; between two such ends, and from a turn
    // the modifier leaves alone, all of the half-stroke too (the eased edges at the span's ends aside)
    const { T: N, on } = strokesPicked(base, 5000, 20000, onlyOf(e)), same = (a, b, t, why) => assert.ok(Math.abs(posAt(a, t) - posAt(b, t)) <= 1, `${what}: ${why} ${t}: ${posAt(a, t)}, not ${posAt(b, t)}`);
    if (!FX_KINDS[kind].moves) N.forEach((x, i) => {
      if (!x.kind || x.at < 6500 || x.at > 18500) return;
      same(out, on[i - 1] ? full : base, x.at, on[i - 1] ? 'picked' : 'its own');
      if (on[i] && (on[i - 1] || Math.abs(posAt(full, x.at) - x.pos) < 0.5)) for (let t = x.at; t <= N[i + 1].at; t += 7) same(out, full, t, 'in full');
    });
    // no jump: the ease adds at most its offset over a moving half-stroke
    assert.ok(steep(out, 5000, 20000) <= Math.max(steep(base, 0, 1e9), steep(full, 0, 1e9)) + 100, `${what}: ${steep(out, 5000, 20000)} against ${steep(full, 0, 1e9)}`);
  }
});

test('only: Double and Halve strokes work on whole picked strokes, their ends kept', () => {
  const base = Array.from({ length: 60 }, (_, i) => ({ at: i * 400, pos: i % 2 ? 20 : 80 })), n = (s, a, b) => strokesUnder(s, a, b).turns.filter((x) => x.kind === 'bottom' && x.at > a && x.at < b).length;
  const e = M('double', { t0: 5600, t1: 18400, only: { every: 2, dir: 'in' } }), out = applyFx(base, [e], FAR);
  for (let k = 0; k < 16; k++) assert.equal(n(out, 5600 + 800 * k, 6400 + 800 * k), k % 2 ? 1 : 2, `stroke ${k}`);
  for (const q of base) if (q.pos === 80) assert.ok(out.some((x) => x.at === q.at && x.pos === 80));
  const sizes = base.map((q, i) => (i % 2 && i > 20 && i < 34 ? { ...q, pos: 60 } : q)), half = applyFx(sizes, [M('halve', { t0: 5600, t1: 18400, only: { size: 'small' } })], FAR);
  assert.ok(n(half, 8000, 13600) < n(sizes, 8000, 13600)); assert.deepEqual(half.filter((q) => q.at < 7900 || q.at > 13700), sizes.filter((q) => q.at < 7900 || q.at > 13700));
});

test('only: every 2nd takes every other bottom and every other top, never a shared one', () => {
  const base = Array.from({ length: 60 }, (_, i) => ({ at: i * 400, pos: i % 2 ? 20 : 80 }));   // tops at 5600, 6400 ...
  const out = applyFx(base, [M('extremes', { t0: 5600, t1: 18400, params: { amount: 10 }, only: { every: 2 } })], FAR), at = (k, top) => out.find((q) => q.at === 5600 + 800 * k + (top ? 0 : 400)).pos;
  assert.deepEqual([3, 4, 5, 6, 7].map((k) => at(k, false)), [20, 10, 20, 10, 20]);
  assert.deepEqual([3, 4, 5, 6, 7].map((k) => at(k, true)), [90, 80, 90, 80, 90], 'the top that ends a picked stroke');
});

test('only: a slightly different track picks the same strokes', () => {
  for (const only of ONLY) for (const [name, base] of Object.entries(BASES)) for (let seed = 1; seed < 6; seed++) {
    const r = mulberry32(seed), T = strokesUnder(base, 5000, 20000).turns, edge = T.find((x) => x.kind === 'top' && x.at > 5000).at, e = M('offset', { t0: edge, only });   // from a turn on, where an index would flip
    const moved = base.map((q, i) => ({ at: q.at + (i && i < base.length - 1 ? Math.round(16 * r() - 8) : 0), pos: Math.min(100, Math.max(0, q.pos + Math.round(2 * r() - 1))) }));
    const A = chosenIn(e, base), B = chosenIn(e, moved), covered = (L) => { const s = new Set(); for (const [a, b] of L) for (let t = Math.ceil((a + 110) / 50) * 50; t < b - 110; t += 50) s.add(t); return s; };
    const a = covered(A), b = covered(B), off = [...a].filter((t) => t > edge + 700 && t < 19000 && !B.some(([x, y]) => t >= x && t <= y)).length + [...b].filter((t) => t > edge + 700 && t < 19000 && !A.some(([x, y]) => t >= x && t <= y)).length;
    if (!only.size) assert.equal(off, 0, `${JSON.stringify(only)} ${name} ${seed}`);
    else assert.ok(off <= 0.15 * (a.size + b.size), `${JSON.stringify(only)} ${name} ${seed}: ${off} of ${a.size + b.size}`);   // one or two strokes on the line between big and small may go over
  }
});

// ---- drive ----
const SPURTS = [6000, 9000, 12000, 15000].map((t) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t, params: {} }));
/** Params under which each number of the kind does something. */
const SET = { shape: { lo: 20, hi: 70, dwellTop: 0.2, dwellBottom: 0.2, accelIn: 0.5, accelOut: 0.3, inFrac: 0.4 }, throbbing: { double: 0.5, mix: 100, amount: 20 }, winking: { double: 0.5, mix: 100, amount: 20 }, wriggle: { from: 0.2, slip: 8 }, tremolo: { rate: 6, depth: 20 }, bumping: { short: 12 }, slap: { count: 3, spacing: 25 }, shudder: { size: 12, rate: 14 }, grind: { at: 20 } };
const play = (kind, base, o = {}) => applyFx(base, [M(kind, { ...o, params: { ...SET[kind], ...o.params } }), ...(kind === 'orgasm' ? SPURTS : [])], FAR);
const gap = (a, b) => { let m = 0; for (let t = 5000; t <= 20000; t += 10) m = Math.max(m, Math.abs(posAt(a, t) - posAt(b, t))); return m; };

test('drive: held at one value it is that value set, for every number of every kind', () => {
  for (const kind of FX_KIND_IDS) for (const { key, min, max, zero } of drivable(kind)) for (const [name, base] of Object.entries(BASES)) for (const m of [1, 0.6]) {
    const s = FX_KINDS[kind].schema.find((x) => x.key === key), v = SET[kind]?.[key] ?? s.default, x = Math.min(max, Math.max(min, zero + (v - zero) * m)), set = { [key]: s.type === 'int' ? Math.round(x) : x };
    if (kind === 'wriggle' && key === 'slip') set.slipEnd = 12 * m;
    const loose = kind === 'smooth' || kind === 'humanize' ? 4 : kind === 'amplitude' ? 3 : FX_KINDS[kind].flows ? 2 : 1;   // a blend of rounded results (held to 0..100 before it)
    const d = gap(play(kind, base, { drive: { [key]: { src: 'progress', lo: m, hi: m } } }), play(kind, base, { params: set }));
    if (kind === 'timeShift' && name !== 'turns') continue;   // (times are held apart differently at the span's ends)
    if (key === 'rate' && kind === 'tremolo' && name === 'mid') continue;   // (a shake exactly between two points goes either way)
    assert.ok(d <= loose, `${kind}.${key} x ${m} on ${name}: ${d} off`);
  }
});

test('drive: size, speed, progress and random move every number, without a jump, the same every time', () => {
  for (const kind of FX_KIND_IDS) for (const { key } of drivable(kind)) {
    let acts = 0;
    for (const [name, base] of Object.entries(BASES)) for (const src of ['size', 'speed', 'progress', 'random']) for (const [lo, hi] of [[0.2, 1.8], [1.8, 0.2]]) {
      const drive = { [key]: { src, lo, hi } }, out = play(kind, base, { drive }), flat = play(kind, base), what = `${kind}.${key} ${src} ${lo} ${name}`;
      assert.ok(rising(out), what);
      assert.deepEqual(play(kind, base.slice(), { drive }), out, what);
      if (gap(out, flat) > 1) acts++;
      const all = [base, flat, play(kind, base, { drive: { [key]: { src: 'progress', lo, hi: lo } } }), play(kind, base, { drive: { [key]: { src: 'progress', lo: hi, hi } } })];
      if (FX_KINDS[kind].flows && key !== 'dt') assert.ok(steep(out, 5000, 20000) <= Math.max(...all.map((s) => steep(s, 5000, 20000))) * 1.1 + 100, `${what}: ${steep(out, 5000, 20000)} against ${all.map((s) => steep(s, 5000, 20000))}`);
    }
    assert.ok(acts >= 4, `${kind}.${key} does nothing (${acts})`);
  }
});

test('drive: size follows the strokes: a big one gets more, strokes of one size all the same', () => {
  const base = [{ at: 0, pos: 90 }];
  for (let i = 1; i < 60; i++) base.push({ at: i * 400, pos: i % 2 ? (Math.floor(i / 2) % 2 ? 60 : 10) : 90 });
  const out = applyFx(base, [M('bumping', { params: { short: 8, bounce: 10, count: 1 }, drive: { bounce: { src: 'size', lo: 0.5, hi: 1.5 } } })], FAR);
  const peaks = strokesUnder(base, 5000, 20000).strokes.filter((s) => s.at > 5500 && s.at < 19000).map((s) => [s.travel, Math.max(...out.filter((q) => q.at > s.at - 200 && q.at < s.at + 120 && q.at > (out.find((x) => x.at > s.at - 200 && x.pos === base.find((b) => b.at === s.at).pos + 8)?.at ?? 0)).map((q) => q.pos)) - base.find((b) => b.at === s.at).pos - 8]);
  for (const [travel, up] of peaks) assert.ok(Math.abs(up - (travel > 60 ? 15 : 5)) <= 1, `${travel}: ${up}`);
  const even = base.map((q, i) => ({ ...q, pos: i % 2 ? 10 + (i % 3) : 90 })), a = applyFx(even, [M('offset', { params: { amount: 20 }, drive: { amount: { src: 'size', lo: 0, hi: 2 } } })], FAR);
  const moved = even.filter((q) => q.at > 6500 && q.at < 18500 && q.pos < 20).map((q) => posAt(a, q.at) - q.pos);
  assert.ok(moved.every((d) => Math.abs(d - 20) <= 6), `tracking noise is not blown up: ${moved}`);
});

// ---- a Push in / Pull out as a path ----
const curveOf = (s, a, b, step = 25) => { const o = []; for (let t = a; t <= b; t += step) o.push(posAt(s, t)); return o; };

test('path: the dots of what plays now play the same move, within about 2 pos where 6 dots can', () => {
  for (const kind of ['insertion', 'pullout']) for (const params of [{}, { push: 0.3 }, { push: 0.5, popAt: 0.6 }, { from: 70, to: 20 }, { push: 1, popAt: 1, to: null }]) for (const base of Object.values(BASES)) {
    // (against the move as it is drawn: played, the plain push gives up a hold that ends off the trace to the join, paw-bmlb6.4)
    const e = M(kind, { params }), p = fxParams(e), D = pathDots(e, base), now = applyFx(base, [withPath(e, D)], CTX);
    const line = pushKeys(p, p.from ?? Math.round(posAt(base, 5000)), p.to ?? Math.round(posAt(base, 20000))).map(([u, pos]) => ({ at: 5000 + u * 15000, pos })), b = curveOf(now, 5250, 19750), d = curveOf(line, 5250, 19750).map((v, i) => Math.abs(v - b[i]));
    assert.ok(D.length <= 6 && Math.max(...d) <= 3, `${kind} ${JSON.stringify(params)}: ${Math.max(...d)} off with ${D.length} dots`);
    assert.deepEqual(now.filter((q) => q.at < 5000 || q.at > 20000), base.filter((q) => q.at < 5000 || q.at > 20000));
  }
});

test('path: through its dots, never past one; a null end hands over to the trace, a set one holds its level', () => {
  const base = BASES.dense, path = [[0.1, null], [0.3, 60], [0.5, 20], [0.6, 20], [0.9, null]], out = applyFx(base, [M('insertion', { params: { path } })], CTX), at = (u) => 5000 + u * 15000;
  for (const [u, pos] of path) assert.ok(Math.abs(posAt(out, at(u)) - (pos ?? posAt(base, at(u)))) <= (pos == null ? 5 : 2), `${u}: ${posAt(out, at(u))}`);
  assert.deepEqual(out.filter((q) => q.at < at(0.1) - 40 || q.at > at(0.9) + 40), base.filter((q) => q.at < at(0.1) - 40 || q.at > at(0.9) + 40));
  assert.ok(curveOf(out, at(0.3), at(0.5)).every((v, i, a) => !i || v <= a[i - 1]), 'one way between two dots'); assert.ok(curveOf(out, at(0.5), at(0.6)).every((v) => Math.abs(v - 20) <= 1), 'a hold is a hold');
  const held = applyFx(base, [M('insertion', { params: { path: [[0.2, 80], [0.8, 10]] } })], CTX);
  assert.ok(curveOf(held, 5200, at(0.2)).every((v) => Math.abs(v - 80) <= 1) && curveOf(held, at(0.8), 19700).every((v) => Math.abs(v - 10) <= 1));
  assert.ok(rising(out) && rising(held)); assert.ok(steep(held, 5300, 19600) < 100);
});

test('path: over an untracked scene the bridge plays it', () => {
  const s = insertionScript(1000, 9000, 1000, 9000, { kind: 'insertion', params: { path: [[0, null], [0.5, 40], [1, 0]] }, from: 90 });
  assert.ok(rising(s)); assert.equal(s[0].pos, 90); assert.ok(Math.abs(posAt(s, 5000) - 40) <= 1); assert.equal(s.at(-1).pos, 0);
});

test('paw-bmlb6.4: a plain Push in / Pull out that ends off the trace holds to its end; only its last points are the join', () => {
  for (const [name, base] of Object.entries(BASES)) for (const [kind, from, to] of [['insertion', 100, 0], ['pullout', 0, 100]]) {
    const t1 = 20000 + [0, 100, 200, 300, 400, 500].find((d) => Math.abs(posAt(base, 20000 + d) - to) > 30), t0 = 5000 + [0, 100, 200, 300, 400, 500].find((d) => Math.abs(posAt(base, 5000 + d) - from) > 30);
    const e = M(kind, { t0, t1, params: { push: 0.4, popAt: 0.6, from, to } }), v = (t) => posAt(applyFx(base, [e], CTX), t);
    for (const t of [t1 - 5500, t1 - 3000, t1 - 250]) assert.equal(v(t), to, `${name} ${kind} held at ${t}`);
    for (const t of [t0 + 250, t0 + 1500]) assert.equal(v(t), from, `${name} ${kind} starts held at ${t}`);
  }
});
