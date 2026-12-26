// The effects layer (src/lib/fx.js): effects modulate the tracked motion inside their span only, from its own turns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValid, posAt } from '../src/lib/core/script.js';
import { applyFx, baseTurns, liveFx, fxSchema, FX_KIND_IDS, FX_KINDS, fitProfile, moveCurve, fxParams, orgasmLo, bandHi } from '../src/lib/fx.js';

// tracked-looking strokes: 0..20 s slow (half-stroke 500 ms), 20..40 s fast (180 ms); bottoms ~5, tops ~90, uneven
function tracked() {
  const out = [];
  let t = 0, top = false, k = 0;
  while (t <= 40000) {
    out.push({ at: Math.round(t), pos: top ? 88 + (k % 3) : 4 + (k % 2) });
    t += t < 20000 ? 500 + (k % 4) * 10 : 180 + (k % 3) * 5;
    top = !top; k++;
  }
  return out;
}
const BASE = Object.freeze(tracked().map(Object.freeze)), BASE0 = BASE;
const MIDS = Object.freeze(BASE.flatMap((a, i) => (i && a.at - BASE[i - 1].at > 40 ? [Object.freeze({ at: Math.round((a.at + BASE[i - 1].at) / 2), pos: Math.round((a.pos + BASE[i - 1].pos) / 2) }), a] : [a])));
const turnTimes = (s, a, b) => baseTurns(s, a, b).map((x) => x.at);

function outsideIdentical(out, base, t0, t1) {
  const keep = (s) => s.filter((a) => a.at < t0 || a.at > t1);
  const o = keep(out), b = keep(base);
  assert.equal(o.length, b.length, 'same number of points outside');
  o.forEach((a, i) => assert.equal(a, b[i], `point ${i} outside is the same object`));
}

for (const kind of FX_KIND_IDS) {
  test(`${kind}: outside the span the base is byte-identical, inside it changes, output valid and deterministic`, () => {
    const pt = !!FX_KINDS[kind].point, P = { shape: { dwellTop: 0.2 }, nudge: { at: 20000, dpos: -8 }, match: { down: [], up: [[0.2, 0.1], [0.4, 0.02]] } }[kind];   // nudge: the turn it moves; match: a stroke's shape, the base's are bare
    const e = { id: 'e1', kind, t0: 15000, t1: pt ? 15000 : 30000, ...(P ? { params: P } : {}) };
    const BASE = kind === 'turnsOnly' ? MIDS : BASE0;   // turnsOnly keeps the turns: it needs points between them to drop
    const out = applyFx(BASE, [e]);
    assert.ok(isValid(out));
    outsideIdentical(out, BASE, pt ? 14500 : 15000, pt ? 15800 : 30000);   // a spurt's way in and out widens for the cap
    assert.notDeepEqual(out, BASE, 'the effect does something');
    assert.deepEqual(applyFx(BASE, [e]), out);
    assert.equal(applyFx(BASE, [{ ...e, muted: true }]), BASE, 'muted = gone');
  });
}

test('no live effects, or an effect beyond the base, returns the base itself', () => {
  assert.equal(applyFx(BASE, []), BASE);
  assert.equal(applyFx(BASE, [{ id: 'x', kind: 'nope', t0: 0, t1: 5000 }]), BASE);
  assert.equal(applyFx(BASE, [{ id: 'x', kind: 'orgasm', t0: 50000, t1: 60000 }]), BASE);
  assert.deepEqual(liveFx([{ id: 'b', kind: 'shape', t0: 5, t1: 9 }, { id: 'a', kind: 'shape', t0: 1, t1: 2 }, { id: 'c', kind: 'shape', t0: 3, t1: 3 }]).map((e) => e.id), ['a', 'b']);
});

test('knotting: one knot cycle on every tracked stroke, landing on the tracked turns', () => {
  const t0 = 4000, t1 = 16000, out = applyFx(BASE, [{ id: 'k', kind: 'knotting', t0, t1 }]);
  const at = new Map(out.map((a) => [a.at, a.pos]));
  const turns = baseTurns(BASE, t0 + 1000, t1 - 1000);
  assert.ok(turns.length > 15);
  for (const x of turns) assert.equal(at.get(x.at), x.kind === 'top' ? 80 : 0, `${x.kind} at ${x.at}`);
  // the knot levels are there between them (knotOut 17, popTo 64)
  const inside = out.filter((a) => a.at > t0 + 1000 && a.at < t1 - 1000).map((a) => a.pos);
  assert.ok(inside.includes(17) && inside.includes(64));
});

// ---- paw-nhxuq: the orgasm as the dataset's scripters do it ----
const free = { maxSpeed: 0, minGapMs: 1 };
const jitter = (t0, t1, c, a) => { const o = []; for (let t = t0, k = 0; t <= t1; t += 40, k++) o.push({ at: t, pos: c + [0, a, -a, a / 2, -a / 2][k % 5] }); return o; };

test('orgasm (paw-nhxuq): every tracked turn time kept, a trace bigger than the band squeezed into it (bottom on lo), slow or fast strokes alike', () => {
  const t0 = 10000, t1 = 30000, out = applyFx(BASE, [{ id: 'o', kind: 'orgasm', t0, t1 }]);
  const times = new Set(out.map((a) => a.at));
  for (const t of BASE.filter((a) => a.at >= t0 && a.at <= t1).map((a) => a.at)) assert.ok(times.has(t), `base point ${t} kept`);
  const mid = out.filter((a) => a.at > t0 + 1000 && a.at < t1 - 1000).map((a) => a.pos);
  assert.deepEqual([Math.min(...mid), Math.max(...mid)], [0, 40], 'the 4..90 strokes into the default band 0..40');
  const band = applyFx(BASE, [{ id: 'o', kind: 'orgasm', t0, t1, params: { lo: 20, hi: 50 } }]).filter((a) => a.at > t0 + 1000 && a.at < t1 - 1000).map((a) => a.pos);
  assert.ok(Math.min(...band) === 20 && Math.max(...band) <= 50 && Math.max(...band) >= 49, `${Math.min(...band)}..${Math.max(...band)}`);
  // nothing added between the turns: no tremor, no flutter
  assert.ok(out.filter((a) => a.at > t0 + 1000 && a.at < t1 - 1000).every((a) => BASE.some((b) => b.at === a.at)), 'only the trace\'s own points');
});

test('orgasm (paw-nhxuq): a still trace with +-3 tracking jitter stays that small at the deep end (compress only, never stretched); hi = lo holds it deep', () => {
  const still = jitter(0, 20000, 50, 3), out = applyFx(still, [{ id: 'o', kind: 'orgasm', t0: 5000, t1: 15000 }], free);
  const mid = out.filter((a) => a.at > 7000 && a.at < 13000).map((a) => a.pos);
  assert.deepEqual([Math.min(...mid), Math.max(...mid)], [0, 6], 'its 47..53 onto 0..6, not stretched to the band');
  const lo10 = applyFx(still, [{ id: 'o', kind: 'orgasm', t0: 5000, t1: 15000, params: { lo: 10 } }], free).filter((a) => a.at > 7000 && a.at < 13000).map((a) => a.pos);
  assert.ok(lo10.every((v) => v >= 10 && v <= 16), 'within +-3 of its center, its bottom on lo 10');
  const hold = applyFx(still, [{ id: 'o', kind: 'orgasm', t0: 5000, t1: 15000, params: { hi: 0 } }], free).filter((a) => a.at > 7000 && a.at < 13000);
  assert.ok(hold.every((a) => a.pos === 0), 'Deep hold (hi = lo): flat at the deep end');
  // an older orgasm's tremor / mix and a spurt's rise / fall / hold are dropped, its half-swing count too (no crash)
  const old = fxParams({ kind: 'orgasm', params: { tremor: 12, mix: 50, rise: 47, count: 12, amount: 24 } });
  assert.ok(!('tremor' in old) && !('mix' in old) && !('rise' in old) && old.count === 4 && old.amount === 24, JSON.stringify(old));
  assert.ok(isValid(applyFx(BASE, [{ id: 'o', kind: 'orgasm', t0: 2000, t1: 9000, params: { tremor: 12, mix: 0, hold: 300 } }, { id: 's', kind: 'spurt', t0: 5000, t1: 5000, params: { rise: 80, depth: 0, hold: 200 } }])));
});

test('spurt markers (paw-mxn5j): count kicks on the trace from the marker\'s frame, each decay x the one before, swing ms each way, the trace between and after; the orgasm\'s shape at the marker\'s velocity', () => {
  const strokes = [];
  for (let t = 0; t <= 20000; t += 400) strokes.push({ at: t, pos: (t / 400) % 2 ? 90 : 20 });
  const org = (params = {}) => ({ id: 'o', kind: 'orgasm', t0: 2000, t1: 18000, params: { lo: 10, hi: 40, ...params } });
  const marks = [7000, 9130, 11500], sp = (t, params = {}) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t, params });
  const bed = applyFx(strokes, [org()], free), out = applyFx(strokes, [org(), ...marks.map((t) => sp(t))], free), at = (t) => posAt(out, t);
  for (const m of marks) {
    const dir = posAt(bed, m) > 50 ? -1 : 1, on = (t, o) => Math.round(posAt(bed, t) + dir * o);
    assert.equal(at(m), on(m, 0), `on the orgasm's trace on the frame ${m}`);
    [25, 20, 16, 12.8].forEach((a, k) => { assert.equal(at(m + (2 * k + 1) * 60), on(m + (2 * k + 1) * 60, a), `kick ${k} at ${m}`); assert.equal(at(m + (2 * k + 2) * 60), on(m + (2 * k + 2) * 60, 0), `back on the trace after kick ${k}`); });
  }
  // its own shape: count 2, decay 0.5, swing 100, amount 30 from the orgasm; vel 0.5 from the marker
  const O = org({ count: 2, decay: 0.5, swing: 100, amount: 30 }), bed2 = applyFx(strokes, [O], free), own = applyFx(strokes, [O, sp(9000, { vel: 0.5, amount: 80, count: 9 })], free);
  const dir = posAt(bed2, 9000) > 50 ? -1 : 1;
  assert.deepEqual([0, 100, 200, 300, 400].map((d) => posAt(own, 9000 + d)), [0, 15, 0, 7.5, 0].map((o, k) => Math.round(posAt(bed2, 9000 + 100 * k) + dir * o)), 'the orgasm\'s kicks at the marker\'s velocity (its own amount and count are not read)');
  assert.deepEqual(own.filter((a) => a.at > 9400), bed2.filter((a) => a.at > 9400), 'the trace after the last kick');
  // its deep end does not move it: the kicks ride on whatever band the orgasm squeezes the trace into
  const low = applyFx(strokes, [org({ lo: 0, hi: 30 }), sp(9130)], free), bedLow = applyFx(strokes, [org({ lo: 0, hi: 30 })], free);
  assert.equal(posAt(low, 9190) - posAt(bedLow, 9190), posAt(out, 9190) - posAt(bed, 9190), 'the same kick over either band');
  // under a cap nothing passes the cap
  const ctx = { maxSpeed: 300, minGapMs: 20 }, capped = applyFx(strokes, [org({ hi: 90 }), sp(9130)], ctx);
  for (let i = 1; i < capped.length; i++) assert.ok(Math.abs(capped[i].pos - capped[i - 1].pos) * 1000 / (capped[i].at - capped[i - 1].at) <= 300 + 1e-9, `under the cap at ${capped[i].at}`);
});

test('a lone spurt (paw-mxn5j): kicks on the trace away from its nearer end, the trace itself outside the kicks; outside the trace it does nothing', () => {
  const strokes = [];
  for (let t = 0; t <= 20000; t += 500) strokes.push({ at: t, pos: (t / 500) % 2 ? 80 : 30 });
  const out = applyFx(strokes, [{ id: 's', kind: 'spurt', t0: 10250, t1: 10250 }], free);
  assert.ok(isValid(out));
  // mid-stroke at 55 (over 50): the kicks go down from the trace
  assert.deepEqual([0, 60, 120, 180].map((d) => posAt(out, 10250 + d)), [0, -25, 0, -20].map((o, k) => Math.round(posAt(strokes, 10250 + 60 * k) + o)));
  outsideIdentical(out, strokes, 10250, 10250 + 8 * 60);
  for (const t of [-100, 19800]) assert.equal(applyFx(strokes, [{ id: 'x', kind: 'spurt', t0: t, t1: t }]), strokes, `at ${t}`);
});

test('paw-mxn5j: a spurt on a held top kicks down from it and never drags the line to the bottom; one on the bottom kicks up from there', () => {
  const held = (v) => [{ at: 0, pos: 50 }, { at: 2000, pos: v }, { at: 8000, pos: v }, { at: 10000, pos: 50 }], m = 5000, w = 60;
  for (const ctx of [free, {}]) {
    const top = applyFx(held(95), [{ id: 's', kind: 'spurt', t0: m, t1: m }], ctx), inner = top.filter((a) => a.at >= 2000 && a.at <= 8000);
    assert.ok(Math.min(...inner.map((a) => a.pos)) > 95 - 25 - 1, `stays up: min ${Math.min(...inner.map((a) => a.pos))}`);
    assert.ok(inner.every((a) => a.pos <= 95), 'only down from the top');
    assert.equal(posAt(top, m + w), 70, 'its first kick down from 95');
    const bottom = applyFx(held(5), [{ id: 's', kind: 'spurt', t0: m, t1: m }], ctx);
    assert.equal(posAt(bottom, m + w), 30, 'its first kick up from 5');
    assert.ok(bottom.filter((a) => a.at >= 2000 && a.at <= 8000).every((a) => a.pos >= 5), 'only up from the bottom');
  }
  // the kicks' times as before: on the frame, a peak every other swing, back on the trace between them; the trace outside
  const out = applyFx(held(95), [{ id: 's', kind: 'spurt', t0: m, t1: m }], free), at = new Map(out.map((a) => [a.at, a.pos]));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((h) => at.get(m + h * w)), [95, 70, 95, 75, 95, 79, 95, 82, 95]);
  assert.deepEqual(out.filter((a) => a.at < m || a.at > m + 8 * w), held(95));
});

const spurtStrokes = () => { const s = []; for (let t = 0; t <= 20000; t += 400) s.push({ at: t, pos: (t / 400) % 2 ? 90 : 20 }); return s; };
const orgAt = (params = {}, o = {}) => ({ id: 'o', kind: 'orgasm', t0: 2000, t1: 18000, params: { lo: 10, hi: 40, ...params }, ...o });
const spAt = (t, params = {}) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t, params });

test('paw-nhxuq review: on a device\'s min gap every kick survives (a swing is at least the gap), scaled together to the cap: the decay as set', () => {
  const strokes = spurtStrokes(), m = 9130;
  // a deep hold (hi = lo = 10): a flat trace under the kicks, so they go up from 10
  for (const [name, ctx, first] of [['Generic', { maxSpeed: 250, minGapMs: 80 }, 20], ['Keon', { maxSpeed: 300, minGapMs: 80 }, 24], ['min gap 100', { maxSpeed: 450, minGapMs: 100 }, 25]]) {
    const out = applyFx(strokes, [orgAt({ hi: 10 }), spAt(m)], ctx), w = Math.max(60, ctx.minGapMs);
    assert.equal(posAt(out, m), 10, `${name}: on the trace on the frame`);
    for (let k = 0; k < 4; k++) {
      assert.equal(posAt(out, m + (2 * k + 1) * w), Math.round(10 + first * 0.8 ** k), `${name}: kick ${k}`);
      assert.equal(posAt(out, m + (2 * k + 2) * w), 10, `${name}: back on the trace after kick ${k}`);
    }
    for (let i = 1; i < out.length; i++) {
      const a = out[i - 1], b = out[i];
      if (b.at < m - 1000 || a.at > m + 1500) continue;
      assert.ok(Math.abs(b.pos - a.pos) * 1000 / (b.at - a.at) <= ctx.maxSpeed + 1e-9, `${name}: under the cap at ${b.at}`);
      assert.ok(b.at - a.at >= ctx.minGapMs || strokes.some((q) => q.at === a.at) && strokes.some((q) => q.at === b.at), `${name}: no gap under ${ctx.minGapMs} ms at ${b.at}`);
    }
  }
  // the room left at the frame: amount 80 at vel 2 on a trace at 10 is 90, the rest decay from there
  const big = applyFx(strokes, [orgAt({ amount: 80, hi: 10 }), spAt(m, { vel: 2 })], free);
  assert.deepEqual([1, 3, 5, 7].map((h) => posAt(big, m + h * 60)), [100, 82, 68, 56]);
});

test('paw-mxn5j review: a tied orgasm\'s markers kick on its held band', () => {
  const strokes = spurtStrokes();   // 20..90: tied, the band is the trace's own, its bottom 20
  const bed = applyFx(strokes, [orgAt({ lo: 0 }, { held: true })], free), held = applyFx(strokes, [orgAt({ lo: 0 }, { held: true }), spAt(9130)], free);
  assert.equal(posAt(held, 9130), Math.round(posAt(bed, 9130)), 'on the held band on the frame');
  assert.equal(posAt(held, 9190), Math.round(posAt(bed, 9190) + 25), 'its first kick up from there');
  assert.ok(held.every((a) => a.pos >= 20), 'never below the held band');
});

test('paw-nhxuq review: a marker listed before its orgasm on its t0 still plays after it', () => {
  const strokes = spurtStrokes();
  const first = applyFx(strokes, [spAt(2000), orgAt()], free), after = applyFx(strokes, [orgAt(), spAt(2000)], free), bed = applyFx(strokes, [orgAt()], free);
  assert.deepEqual(first, after, 'the same either way');
  assert.equal(posAt(bed, 2000), 90);
  assert.equal(posAt(first, 2060), Math.round(posAt(bed, 2060) - 25), 'its kick whole, down from the orgasm\'s trace at 90');
});

test('paw-nhxuq review: a deep-end drag in a deep hold takes the ceiling with it, else stays under the ceiling; Band opens above the deep end', async () => {
  assert.deepEqual(orgasmLo({ lo: 0, hi: 0 }, 30), { lo: 30, hi: 30 });
  assert.deepEqual(orgasmLo({ lo: 0, hi: 40 }, 60), { lo: 40 });
  assert.deepEqual(orgasmLo({ lo: 0, hi: 40 }, 20), { lo: 20 });
  assert.deepEqual([0, 10, 50, 80].map(bandHi), [40, 40, 80, 100]);
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  const o = { id: 'o', kind: 'orgasm', t0: 0, t1: 10000, params: { lo: 0, hi: 0 } }, lo = handlesOf(o, fxParams(o), {}).find((h) => h.id === 'lo');
  assert.deepEqual(lo.set({ t: 2000, pos: 25 }, { t: 2000, pos: 0, p: fxParams(o) }), { lo: 25, hi: 25 }, 'the lane pill in a deep hold');
  const b = { id: 'o', kind: 'orgasm', t0: 0, t1: 10000, params: { lo: 30, hi: 60 } }, hi = handlesOf(b, fxParams(b), {}).find((h) => h.id === 'hi');
  assert.deepEqual(hi.set({ t: 1000, pos: 10 }, { t: 1000, pos: 60, p: fxParams(b) }), { hi: 30 }, 'the ceiling pill stops at the deep end');
  assert.deepEqual(hi.set({ t: 1000, pos: 75 }, { t: 1000, pos: 60, p: fxParams(b) }), { hi: 75 });
});

test('paw-d1g7 the Modifiers row: an orgasm\'s markers sit on its block (its row), not in a sub-row under it', async () => {
  const { fxRows, markerOwners } = await import('../src/features/timeline/fx-edit.js');
  const L = [{ id: 'o', kind: 'orgasm', t0: 1000, t1: 9000 }, { id: 'a', kind: 'spurt', t0: 3000, t1: 3000 }, { id: 'b', kind: 'spurt', t0: 9000, t1: 9000 }, { id: 'k', kind: 'knotting', t0: 2000, t1: 4000 }, { id: 'f', kind: 'spurt', t0: 12000, t1: 12000 }];
  const r = fxRows(L);
  assert.deepEqual(['o', 'a', 'b', 'k', 'f'].map((id) => r.row.get(id)), [0, 0, 0, 1, 0]);
  assert.equal(r.rows, 2, 'the markers add no row');
  assert.deepEqual([...markerOwners(L).keys()], ['a', 'b']);
});

test('reshape: keeps every tracked turn (time and pos) and re-draws the moves between them', () => {
  const t0 = 2000, t1 = 12000, out = applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1, params: { dwellTop: 0.25, dwellBottom: 0.25 } }]);
  assert.equal(applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1 }]), BASE, 'all params "as tracked": no change');
  const at = new Map(out.map((a) => [a.at, a.pos]));
  for (const t of turnTimes(BASE, t0 + 1, t1 - 1)) assert.equal(at.get(t), BASE.find((a) => a.at === t).pos, `turn ${t}`);
  // dwell 0.25 at both ends: each whole move inside arrives at 75 % of its time and holds
  const pairs = BASE.filter((a) => a.at > t0 + 600 && a.at < t1 - 600);
  for (let i = 0; i + 1 < pairs.length; i++) {
    const a = pairs[i], b = pairs[i + 1], u = Math.round(a.at + 0.75 * (b.at - a.at));
    assert.equal(at.get(u), b.pos, `held at ${u}`);
  }
  // ease leaving / arriving: points between the turns, still the same turns
  const eased = applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1, params: { accelIn: 1, accelOut: 1 } }]), ea = new Map(eased.map((a) => [a.at, a.pos]));
  for (const t of turnTimes(BASE, t0 + 1, t1 - 1)) assert.equal(ea.get(t), BASE.find((a) => a.at === t).pos);
  assert.ok(eased.length > BASE.length + 40);
  // fast in / slow out: the deep turns stay, the tops move earlier in their stroke
  const fio = applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1, params: { inFrac: 0.35 } }]);
  const bottoms = baseTurns(BASE, t0 + 1, t1 - 1).filter((x) => x.kind === 'bottom').map((x) => x.at), fa = new Set(fio.map((a) => a.at));
  for (const t of bottoms) assert.ok(fa.has(t), `bottom ${t} kept`);
  assert.ok(isValid(fio));
  // depth lo / hi: the span's turns onto 20..70
  const deep = applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1, params: { lo: 20, hi: 70 } }]).filter((a) => a.at > t0 + 600 && a.at < t1 - 600);
  assert.equal(Math.min(...deep.map((a) => a.pos)), 20); assert.equal(Math.max(...deep.map((a) => a.pos)), 70);
});

test('fit from motion: a square-ish track reads as dwells, a linear one as none; the fit is a param preset', () => {
  const keys = BASE.filter((a) => a.at <= 20000);
  const track = (prof) => {   // 100 Hz samples drawn through the keyframes with a profile, scale 0..1 like a tracker
    const t = [], v = [];
    for (let i = 0; i + 1 < keys.length; i++) {
      const a = keys[i], b = keys[i + 1];
      for (let x = a.at; x < b.at; x += 10) { const u = (x - a.at) / (b.at - a.at); t.push(x); v.push((a.pos + prof(u) * (b.pos - a.pos)) / 100); }
    }
    return { t, v };
  };
  const sq = fitProfile(track((u) => moveCurve(u, 0, 0, 0.3)), BASE, 2000, 18000);
  assert.ok(sq.dwellTop >= 0.2 && sq.dwellBottom >= 0.2, JSON.stringify(sq));
  const lin = fitProfile(track((u) => u), BASE, 2000, 18000);
  assert.ok(lin.dwellTop <= 0.05 && Math.abs(lin.accelIn) < 0.1 && Math.abs(lin.accelOut) < 0.1, JSON.stringify(lin));
  const ease = fitProfile(track((u) => moveCurve(u, 0.8, 0.8)), BASE, 2000, 18000);
  assert.ok(ease.accelIn > 0.3 && ease.accelOut > 0.3, JSON.stringify(ease));
  assert.ok(!('inFrac' in sq) && sq.lo <= 5 && sq.hi >= 88, 'the fit never moves turns: inFrac stays as tracked');
  // applied: the keyframe-only base gains the holds the track showed, turns unchanged
  const out = applyFx(BASE, [{ id: 'f', kind: 'shape', t0: 2000, t1: 18000, params: sq }]);
  assert.ok(out.length > BASE.length + 20 && isValid(out));
  assert.equal(fitProfile({ t: [], v: [] }, BASE, 0, 5000), null);
});

test('every kind has a parameter form', () => {
  for (const k of FX_KIND_IDS) assert.ok(fxSchema(k).length > 0 || k === 'idle', k);   // idle is a hold: no params
  assert.ok(!fxSchema('knotting').some((p) => p.key === 'timing'), 'knot timing is always the tracked turns');
  assert.ok(Math.abs(moveCurve(0.5) - 0.5) < 1e-12 && moveCurve(0.9, 0, 0, 0.2) === 1);
});

test('Modifiers row edits and the popover curves: every handle reads back its own value; labels stay in the box', async () => {
  const { makeFx, dropSpan, toggleMute, curveModel, curveTwins, fxRows, dragFx, duplicateFx } = await import('../src/features/timeline/fx-edit.js');
  const { fxParams } = await import('../src/lib/fx.js');
  const { placeLabels, snapTo } = await import('../src/ui/kit/curve.js');
  const g = dropSpan(8000, { cuts: [6000, 12000], dur: 60000 }), g2 = dropSpan(7000, { cuts: [6000, 12000], dur: 60000 });
  let L = [makeFx('a', 'orgasm', 1000, 5000), makeFx('b', 'shape', 2000, 3000), makeFx('k', 'knotting', g.t0, g.t1), makeFx('k2', 'shape', g2.t0, g2.t1)];
  assert.deepEqual(L.map((e) => [e.id, e.t0, e.t1]), [['a', 1000, 5000], ['b', 2000, 3000], ['k', 6000, 12000], ['k2', 6000, 12000]], 'effects stack (layers)');
  const { row, rows } = fxRows(L);
  assert.equal(rows, 2); assert.deepEqual([row.get('a'), row.get('b'), row.get('k'), row.get('k2')], [0, 1, 0, 1]);
  const m = dragFx(L, 'b', 'body', { dt: 5000, dur: 60000 });
  assert.deepEqual(m.map((e) => e.id), ['a', 'k', 'k2', 'b']); assert.equal(m.find((e) => e.id === 'b').t0, 7000);
  assert.equal(m.find((e) => e.id === 'k'), L.find((e) => e.id === 'k'), 'other layers never move');
  assert.equal(dragFx(L, 'a', 't1', { t: 500, minLen: 100 })[0].t1, 1100, 'an edge keeps minLen');
  assert.equal(duplicateFx(L, 'a', { newId: () => 'a2', dur: 60000 }).list.find((e) => e.id === 'a2').t0, 5000);
  assert.equal(toggleMute(toggleMute(L, 'a'), 'a')[0].muted, undefined);
  const vals = { shape: { inFrac: 0.4, accelIn: 0.3, accelOut: -0.2, dwellTop: 0.2, dwellBottom: 0.1, lo: 10, hi: 80 }, orgasm: { pulse: 1.2, rampIn: 0.25, rampOut: 0.4 }, knotting: {}, spurt: { amount: 30, swing: 80, count: 3, decay: 0.7 } };
  for (const [kind, params] of Object.entries(vals)) {
    const p = fxParams({ kind, params }), m = curveModel(kind, p);
    assert.ok(m.lines.length && m.handles.length, kind);
    for (const h of m.handles) assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${kind}.${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
    assert.ok(curveTwins(kind, p).length <= m.handles.length + 5, `${kind}: twins are the handles' numbers (+ a few), not the whole schema`);
  }
  const items = [{ x: 50, y: 50, w: 40, h: 14 }, { x: 55, y: 52, w: 40, h: 14 }];
  const r = placeLabels(items, [[[0, 60], [200, 60]]], 200, 100);
  for (const [i, q] of r.entries()) assert.ok(q.x >= 0 && q.y >= 0 && q.x + items[i].w <= 200 && q.y + items[i].h <= 100);
  assert.ok(!(r[0].x < r[1].x + 40 && r[1].x < r[0].x + 40 && r[0].y < r[1].y + 14 && r[1].y < r[0].y + 14), 'labels do not overlap');
  // paw-k7fv3, a drag: a label goes with its handle, stops at the edge, and one with no room anywhere (wider than the box) moves nobody
  const held = [{ dx: 8, dy: 8, w: 40 }, null], wide = { x: 150, y: 20, w: 500, h: 14 }, drag = (y) => placeLabels([{ x: 50, y, w: 40, h: 14 }, wide], [], 200, 100, 8, true, { held, last: 0 });
  assert.deepEqual([40, 76, 98].map((y) => [drag(y)[0].x, drag(y)[0].y]), [[58, 48], [58, 84], [58, 86]]); assert.ok(drag(76)[1].hit);
  // the card's pictures (seek): no label on a handle, on another label or out of the box, and one that fits beside its handle stands there
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const kind of ['wriggle', 'throbbing', 'shape', 'bumping', 'winking', 'knotting']) {
    const c = curveModel(kind, fxParams({ kind, params: {} })), k = [316 / 300, 150 / 140];
    const it = c.handles.map((h) => ({ x: h.x * k[0], y: h.y * k[1], w: String(h.text ?? '').length * 7.8 + 8, h: 14 })), at = placeLabels(it, c.lines.map((l) => l.pts.map(([x, y]) => [x * k[0], y * k[1]])), 316, 150, 8, true);
    const box = at.map((q, i) => ({ ...it[i], x: q.x, y: q.y }));
    for (const [i, b] of box.entries()) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 316 && b.y + b.h <= 150 && !at[i].hit, `${kind} ${i}: in the box`);
      assert.ok(!it.some((h) => h.x > b.x - 6 && h.x < b.x + b.w + 6 && h.y > b.y - 6 && h.y < b.y + b.h + 6), `${kind} ${i}: off the handles`);
      assert.ok(!box.some((o, j) => j !== i && over(o, b)), `${kind} ${i}: off the other labels`);
    }
    assert.ok(at.filter((q) => q.bg).length <= 2, `${kind}: ${at.filter((q) => q.bg).length} on a line`);
  }
});

test('baked effects are skipped (un-bake = clear the flag)', async () => {
  const { markBaked } = await import('../src/lib/fx.js');
  const fx = [{ id: 's', kind: 'spurt', t0: 21000, t1: 21000 }, { id: 'o', kind: 'orgasm', t0: 30000, t1: 34000 }];
  const baked = markBaked(fx, { t0: 20000, t1: 22000 });
  assert.deepEqual(baked.map((e) => !!e.baked), [true, false]);
  assert.deepEqual(applyFx(BASE, baked), applyFx(BASE, [fx[1]]), 'a baked effect does not apply twice');
  assert.equal(markBaked(baked, { t0: 0, t1: 1000 }), baked);
});

test('paw-rsc: an edited baked effect stays baked (params, span): it never acts on top of the points it is in; a copy acts', async () => {
  const { setFxParams, dragFx, duplicateFx, toggleMute } = await import('../src/features/timeline/fx-edit.js');
  const { markBaked } = await import('../src/lib/fx.js');
  const baked = markBaked([{ id: 'o', kind: 'orgasm', t0: 21000, t1: 30000, params: {} }]);
  assert.equal(applyFx(BASE, baked), BASE, 'baked: skipped');
  const edits = [setFxParams(baked, 'o', { hi: 60 }), dragFx(baked, 'o', 'body', { dt: 1000 }), dragFx(baked, 'o', 't1', { t: 32000 })];
  for (const L of edits) { assert.ok(L.length === 1 && L[0].baked && L[0] !== baked[0]); assert.equal(applyFx(BASE, L), BASE); }
  const copy = duplicateFx(baked, 'o', { newId: () => 'o2' }).list.filter((e) => e.id === 'o2');
  assert.ok(!('baked' in copy[0])); assert.notEqual(applyFx(BASE, copy), BASE);
  assert.equal(toggleMute(baked, 'o')[0].baked, true, 'mute is not an edit of the output: still baked');
});

test('a baked effect dragged and let go where it started: the same list, still baked (FxLane: no undo step, no un-bake)', async () => {
  const { dragFx } = await import('../src/features/timeline/fx-edit.js');
  const base = [{ id: 'r', kind: 'shape', t0: 10000, t1: 14000, params: {}, baked: true }];
  assert.equal(dragFx(base, 'r', 't0', { t: 10000, dur: 50000, minLen: 33 }), base, 'left edge snapped back onto its frame');
  assert.equal(dragFx(base, 'r', 't1', { t: 14000, dur: 50000, minLen: 33 }), base);
  assert.equal(dragFx(base, 'r', 'body', { dt: 0, dur: 50000 }), base);
  assert.equal(dragFx(base, 'r', 't1', { t: 9000, dur: 50000, minLen: 4000 }), base, 'clamped back onto where it was');
  assert.equal(dragFx(base, 'gone', 't0', { t: 5000 }), base, 'deleted mid-drag: nothing');
  const moved = dragFx(base, 'r', 't0', { t: 9000, dur: 50000 });
  assert.equal(moved[0].t0, 9000); assert.equal(moved[0].baked, true, 'moved: still baked');
});

test('a scene selection goes to its linked run, else the newest run covering it', async () => {
  const { runForScene } = await import('../src/lib/runs.js');
  const g = (id, t0, t1) => ({ id, source: { kind: 'tracker', range: { t0, t1 } }, script: [{ at: t0, pos: 0 }, { at: t1, pos: 100 }] });
  const ghosts = [g('run1', 0, 20000), g('run2', 5000, 15000), { id: 'ref', pinned: true, source: { kind: 'reference' }, script: [{ at: 0, pos: 0 }, { at: 60000, pos: 0 }] }];
  const scene = { start_ms: 6000, end_ms: 12000 };
  assert.equal(runForScene(scene, [], ghosts), 'run2', 'newest covering');
  assert.equal(runForScene(scene, [{ t0: 6000, t1: 12000, run: 'run1', channel: 'g1_proj' }], ghosts), 'run1', 'the link wins');
  assert.equal(runForScene(scene, [{ t0: 6000, t1: 12000, run: 'gone', channel: 'primary' }], ghosts), 'run2', 'a link whose ghost is gone: fallback');
  assert.equal(runForScene({ start_ms: 30000, end_ms: 40000 }, [], ghosts), null);
});

// ---- knotting, mode 'single': one slow insertion (push, pop, settle, the tie) ----
const SLOW = Object.freeze([{ at: 0, pos: 90 }, { at: 1000, pos: 20 }, { at: 2000, pos: 85 }, { at: 3000, pos: 60 }, { at: 9000, pos: 55 }, { at: 10000, pos: 80 }, { at: 11000, pos: 10 }].map(Object.freeze));

test('knotting single (a Tie): from the tracked level to the catch, the press, a one-frame pop, the drift to the tie, the pull-out onto the trace', () => {
  const t0 = 3000, t1 = 8000, e = { id: 'k', kind: 'knotting', t0, t1, params: { mode: 'single' } }, FREE = { maxSpeed: 0 }, out = applyFx(SLOW, [e], FREE);
  assert.ok(isValid(out));
  outsideIdentical(out, SLOW, t0, t1);
  assert.notDeepEqual(applyFx(SLOW, [{ ...e, params: {} }], FREE), out, 'paw-x11iy: no mode is knot cycles, never an auto one knot');
  const at = (t) => out.find((a) => a.at === t)?.pos;
  // defaults: from the trace (60), the push from t0 to popAt 0.49 (5450): the catch 30 at 0.32 (4600), the knot depth 20 at
  // 5450, the pop to 0 in one frame (33 ms, no grid), the tie 17 by + 0.27 span (6833), the pull-out over the last 0.2:
  // the tie at 7000, then toward popTo 64 (capped at the trace's end level 56) by 7360, the trace at 8000
  assert.equal(at(3000), 60, 'from the tracked level'); assert.equal(at(4600), 30); assert.equal(at(5450), 20);
  assert.equal(at(5483), 0, 'the pop takes one frame'); assert.equal(at(6833), 17); assert.equal(at(7000), 17);
  assert.equal(at(7360), 56); assert.equal(at(8000), Math.round(posAt(SLOW, 8000)), 'pulled out onto the trace');
  // paw-b7rl9, held (finish.js: a tied stretch after it): pulled out onto the trace where it goes on, its next point (55), never interpolated
  const tied = applyFx(SLOW, [{ ...e, held: true }], FREE), hat = (t) => tied.find((a) => a.at === t)?.pos;
  assert.equal(hat(7360), 55); assert.equal(hat(8000), 55);
  assert.ok(out.filter((a) => a.at > t0 && a.at <= 5483).every((a, i, l) => !i || a.pos <= l[i - 1].pos), 'the push only goes deeper');
  // pullOut 0: held at the tie; a set start level wins over the trace
  const held = applyFx(SLOW, [{ ...e, params: { mode: 'single', pullOut: 0, from: 100 } }], FREE);
  assert.equal(held.find((a) => a.at === 3000).pos, 100); assert.equal(held.find((a) => a.at === 8000).pos, 17);
  assert.ok(held.filter((a) => a.at >= 6833 && a.at <= 8000).every((a) => a.pos === 17), 'held at the tie to the end');
});

test('knotting cycles: unchanged by the single-mode params; no mode is cycles where the old auto rule picked single', () => {
  const t0 = 4000, t1 = 16000, base = applyFx(BASE, [{ id: 'k', kind: 'knotting', t0, t1 }]);
  assert.deepEqual(applyFx(BASE, [{ id: 'k', kind: 'knotting', t0, t1, params: { mode: 'cycles', push: 0.3, popAt: 0.4, pressTakes: 0.2, settle: 0.3, pullOut: 0, from: 20 } }]), base);
  assert.deepEqual(applyFx(BASE, [{ id: 'k', kind: 'knotting', t0, t1, params: { mode: 'bogus' } }]), base, 'an unknown mode is cycles');
  const single = applyFx(SLOW, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000, params: { mode: 'single' } }]), cyc = applyFx(SLOW, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000, params: { mode: 'cycles' } }]);
  assert.notDeepEqual(cyc, single);
  assert.deepEqual(applyFx(SLOW, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000 }]), cyc, 'no mode: cycles');
});

test('fitKnotIn: push / pop timing off noisy samples of either sign; null where the samples do not show a push', async () => {
  const { fitKnotIn } = await import('../src/lib/fx.js');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  // 30 fps, 0..6 s: out (0.9) until 1.0 s, a slow push to 0.4 at 3.6 s, the pop drops to 0.15 by 3.7 s, holds; +-0.02 noise
  const t = [], v = [];
  for (let ms = 0; ms <= 6000; ms += 33.3) {
    const y = ms < 1000 ? 0.9 : ms < 3600 ? 0.9 - (0.5 * (ms - 1000)) / 2600 : ms < 3700 ? 0.4 - (0.25 * (ms - 3600)) / 100 : 0.15;
    t.push(ms); v.push(y + 0.04 * rnd());
  }
  const f = fitKnotIn({ t, v }, 500, 5500);
  assert.equal(f.mode, 'single');
  assert.ok(Math.abs(f.popAt - 0.62) <= 0.03, `pop at ${f.popAt}`);   // 3.6 s of a 0.5..5.5 s span
  assert.ok(Math.abs(f.push - 0.52) <= 0.06, `push ${f.push}`);      // 1.0 .. 3.6 s
  assert.ok(f.settle <= 0.05);
  const g = fitKnotIn({ t, v: v.map((x) => 5 - 3 * x) }, 500, 5500);   // any scale, other sign: same timing
  assert.deepEqual([g.popAt, g.push], [f.popAt, f.push]);
  // no pop: the arrival is the pop time
  const smooth = fitKnotIn({ t, v: t.map((ms) => (ms < 1000 ? 0.9 : ms < 4000 ? 0.9 - (0.7 * (ms - 1000)) / 3000 : 0.2)) }, 500, 5500);
  assert.ok(Math.abs(smooth.popAt - 0.69) <= 0.03, `arrival ${smooth.popAt}`);
  // strokes all around, nothing monotone in the span worth a push: null
  const strokes = t.map((ms) => 0.5 + 0.4 * Math.sin(ms / 160));
  assert.equal(fitKnotIn({ t, v: strokes }, 500, 5500), null);
  assert.equal(fitKnotIn({ t: [], v: [] }, 0, 1000), null);
});

test('knotting single popover: every handle reads back its value; twins are its own numbers', async () => {
  const { curveModel, curveTwins } = await import('../src/features/timeline/fx-edit.js');
  const { fxParams } = await import('../src/lib/fx.js');
  const { snapTo } = await import('../src/ui/kit/curve.js');
  for (const params of [{ mode: 'single' }, { mode: 'single', push: 0.5, popAt: 0.7, pressTakes: 0.2, knotIn: 34, press: 25, lo: 4, settle: 0.12, knotOut: 10, popTo: 70, from: 85 }, { mode: 'single', pullOut: 0 }]) {
    const p = fxParams({ kind: 'knotting', params }), m = curveModel('knotting', p);
    assert.equal(m.handles.length, p.pullOut ? 11 : 10, 'the level the pull-out passes only with a pull-out');
    for (const h of m.handles) if (h.value != null) assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
    assert.deepEqual(curveTwins('knotting', p).map((x) => x.key).sort(), m.handles.map((h) => h.key).sort());
  }
});

// ---- knotting, mode 'unknot': the knot coming out (tie, pull with tugs, pop out, settle) ----
const TIED = Object.freeze([{ at: 0, pos: 90 }, { at: 1000, pos: 10 }, { at: 2000, pos: 5 }, { at: 9000, pos: 8 }, { at: 10000, pos: 95 }, { at: 11000, pos: 20 }].map(Object.freeze));

test('knotting unknot (an Untie): held at the tie, pulled to the catch, a one-frame pop, settled at `to`', async () => {
  const { knotMode, fxParams } = await import('../src/lib/fx.js');
  const t0 = 3000, t1 = 8000, e = { id: 'u', kind: 'knotting', t0, t1 };
  assert.equal(knotMode(fxParams(e)), 'cycles', 'paw-x11iy: no mode is cycles, whatever the trace does');
  assert.equal(knotMode({ mode: 'unknot' }), 'unknot');
  const out = applyFx(TIED, [{ ...e, params: { mode: 'unknot', tugs: 0 } }]);
  assert.ok(isValid(out));
  outsideIdentical(out, TIED, t0, t1);
  const at = (t) => out.find((a) => a.at === t)?.pos;
  // defaults (the one level set): the tie 17 until popAt 0.49 - pull 0.35 (t 3700), the pull reaches the catch 30 at 5450,
  // the pop lands on popTo 64, settles onto 100 by + 0.27 span
  assert.equal(at(3000), 17); assert.equal(at(3700), 17); assert.equal(at(5450), 30);
  // paw-b7rl9, held (finish.js: a tied stretch before it): from where the trace is before it (5), no jump to the tie, then the pull
  const tied = applyFx(TIED, [{ ...e, held: true, params: { mode: 'unknot', tugs: 0 } }]), hat = (t) => tied.find((a) => a.at === t)?.pos;
  assert.equal(hat(3000), 5); assert.equal(hat(3700), 5); assert.equal(hat(5450), 30);
  const free = applyFx(TIED, [{ ...e, params: { mode: 'unknot', tugs: 0 } }], { maxSpeed: 0 }), pop = free.find((a) => a.at > 5450);
  assert.equal(pop.pos, 64); assert.equal(pop.at - 5450, 33, 'the pop takes one frame');
  assert.equal(at(8000), 100, 'settled and held at `to`');
  assert.ok(out.filter((a) => a.at >= t0 && a.at <= t1).every((a, i, l) => !i || a.pos >= l[i - 1].pos), 'without tugs it only comes out');
  // speed cap (paw-xu4v, paw-ig235): the pop takes the time the cap needs and lands where its handle says; nothing over the cap, still settled at `to`
  const big = applyFx(TIED, [{ ...e, params: { mode: 'unknot', tugs: 0, popTo: 100 } }], { maxSpeed: 300 }), bp = big.find((a) => a.at > 5450);
  assert.equal(bp.pos, 100); assert.ok(bp.at - 5450 >= 70 * 1000 / 300 && bp.at - 5450 <= 70 * 1000 / 300 + 3, `the pop takes ${bp.at - 5450} ms`);
  for (let i = 1; i < big.length; i++) assert.ok(Math.abs(big[i].pos - big[i - 1].pos) * 1000 / (big[i].at - big[i - 1].at) <= 300, 'under the cap');
  assert.equal(big.find((a) => a.at === 8000).pos, 100);
  // tugs: slips back in during the pull, still ending at the catch; `to` as tracked = the trace at the span end
  const tug = applyFx(TIED, [{ ...e, params: { mode: 'unknot', tugs: 3, tugAmp: 6 } }]).filter((a) => a.at > 3700 && a.at <= 5450);
  assert.equal(tug.filter((a, i) => i && a.pos < tug[i - 1].pos).length, 3, 'three slips back in');
  assert.equal(applyFx(TIED, [{ ...e, params: { mode: 'unknot', to: null } }]).find((a) => a.at === 8000).pos, Math.round(posAt(TIED, 8000)));
});

test('paw-ig235: under the ceiling, 24 to 60 fps, "pop out to" (Untie) and "deep" (Tie) play over their whole range', async () => {
  const { CEILING } = await import('../src/lib/ceiling.js');
  for (const fps of [24, 30, 60]) {
    const ctx = { ...CEILING, grid: 1000 / fps }, play = (params) => applyFx(TIED, [{ id: 'u', kind: 'knotting', t0: 3000, t1: 8000, params }], ctx);
    const top = (popTo) => Math.max(...play({ mode: 'unknot', tugs: 0, popTo, to: 0 }).filter((a) => a.at > 5000 && a.at < 7900).map((a) => a.pos));
    for (const v of [40, 56, 64, 75, 86, 100]) assert.equal(top(v), v, `${fps} fps: the pop out to ${v}`);
    const deep = (lo) => Math.min(...play({ mode: 'single', press: 70, knotOut: 60, lo }).filter((a) => a.at > 5000 && a.at < 6000).map((a) => a.pos));
    for (const v of [0, 20, 40]) assert.equal(deep(v), v, `${fps} fps: the pop in to ${v}`);
  }
});

test('knotting cycles and single: byte-identical with the unknot params set', () => {
  const cyc = applyFx(BASE, [{ id: 'k', kind: 'knotting', t0: 4000, t1: 16000 }]);
  assert.deepEqual(applyFx(BASE, [{ id: 'k', kind: 'knotting', t0: 4000, t1: 16000, params: { pull: 0.2, tugs: 5, tugAmp: 20, to: 30 } }]), cyc);
  const one = applyFx(SLOW, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000, params: { mode: 'single' } }]);
  assert.deepEqual(applyFx(SLOW, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000, params: { mode: 'single', pull: 0.2, tugs: 5, tugAmp: 20, to: 30 } }]), one);
});

test('fitKnotOut: pull / pop timing off noisy samples; null on strokes', async () => {
  const { fitKnotOut } = await import('../src/lib/fx.js');
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  // tied (0.15) until 1.0 s, a slow pull to 0.4 at 3.6 s, the pop out to 0.8 by 3.7 s, settles to 0.9 by 4.0 s
  const t = [], v = [];
  for (let ms = 0; ms <= 6000; ms += 33.3) {
    const y = ms < 1000 ? 0.15 : ms < 3600 ? 0.15 + (0.25 * (ms - 1000)) / 2600 : ms < 3700 ? 0.4 + (0.4 * (ms - 3600)) / 100 : ms < 4000 ? 0.8 + (0.1 * (ms - 3700)) / 300 : 0.9;
    t.push(ms); v.push(y + 0.02 * rnd());
  }
  const f = fitKnotOut({ t, v }, 500, 5500);
  assert.equal(f.mode, 'unknot');
  assert.ok(Math.abs(f.popAt - 0.62) <= 0.03, `pop at ${f.popAt}`);
  assert.ok(f.pull >= 0.38 && f.pull <= 0.56, `pull ${f.pull}`);
  assert.ok(f.settle <= 0.12, `settle ${f.settle}`);
  assert.deepEqual(fitKnotOut({ t, v: v.map((x) => 3 - 2 * x) }, 500, 5500), f, 'any scale or sign');
  assert.equal(fitKnotOut({ t, v: t.map((ms) => 0.5 + 0.4 * Math.sin(ms / 160)) }, 500, 5500), null);
});

test('unknot popover: every handle reads back its value (tug count too); twins are its own numbers', async () => {
  const { curveModel, curveTwins } = await import('../src/features/timeline/fx-edit.js');
  const { fxParams } = await import('../src/lib/fx.js');
  const { snapTo } = await import('../src/ui/kit/curve.js');
  for (const params of [{ mode: 'unknot' }, { mode: 'unknot', tugs: 0 }, { mode: 'unknot', tugs: 5, tugAmp: 9, pull: 0.4, popAt: 0.7, knotIn: 25, popTo: 70, settle: 0.15, knotOut: 8, to: 90 }, { mode: 'unknot', tugs: 1 }]) {
    const p = fxParams({ kind: 'knotting', params }), m = curveModel('knotting', p);
    assert.equal(m.handles.length, p.tugs ? 9 : 8);
    for (const h of m.handles) assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
    assert.deepEqual(curveTwins('knotting', p).map((x) => x.key).sort(), m.handles.map((h) => h.key).sort());
  }
});

// ---- linked effects: one set of params over several effects ----
test('linked effects: link per kind, params fan out (spans stay), duplicate keeps the link, unlink keeps params, bake marks every member', async () => {
  const { linkFx, unlinkFx, linkMembers, setFxParams, duplicateFx } = await import('../src/features/timeline/fx-edit.js');
  const { markBaked } = await import('../src/lib/fx.js');
  const L0 = [{ id: 'a', kind: 'spurt', t0: 1000, t1: 1000, params: { amount: 40 } }, { id: 'b', kind: 'spurt', t0: 2000, t1: 2000, params: {} },
    { id: 'c', kind: 'spurt', t0: 3000, t1: 3000, params: { count: 5 } }, { id: 'o', kind: 'orgasm', t0: 0, t1: 5000, params: {} }];
  let n = 0;
  const L = linkFx(L0, ['a', 'b', 'c', 'o'], { primary: 'a', newLink: () => `L${++n}` });
  assert.deepEqual(L.map((e) => e.link), ['L1', 'L1', 'L1', undefined], 'per kind; a lone orgasm is left alone');
  assert.deepEqual(L.map((e) => e.params), [{ amount: 40 }, { amount: 40 }, { amount: 40 }, {}], "the primary's params");
  assert.deepEqual(linkMembers(L, 'b').map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(linkFx(L0, ['a', 'b'], { primary: 'b', newLink: () => 'L9' })[1].params, { amount: 40 }, 'a default primary does not wipe a tuned one');
  const P = setFxParams(L, 'c', { decay: 0.5 });
  assert.deepEqual(P.slice(0, 3).map((e) => e.params), Array(3).fill({ amount: 40, decay: 0.5 }), 'fan-out');
  assert.deepEqual(P.map((e) => e.t0), L.map((e) => e.t0), 'spans stay their own');
  assert.equal(P[3], L[3]);
  const d = duplicateFx(P, 'b', { newId: () => 'b2' });
  assert.equal(d.list.find((e) => e.id === 'b2').link, 'L1', 'a copy stays in the group');
  const U = unlinkFx(P, ['c']);
  assert.deepEqual([U[2].link, U[2].params], [undefined, { amount: 40, decay: 0.5 }], 'unlinked, params as they are');
  assert.equal(setFxParams(U, 'c', { amount: 5 })[0].params.amount, 40, 'an unlinked edit stays its own');
  assert.equal(unlinkFx(U, ['b']).find((e) => e.id === 'a').link, undefined, 'a group of one drops its link');
  const B = markBaked(P);
  assert.ok(B.slice(0, 3).every((e) => e.baked && e.link === 'L1'), 'bake marks every member (the link survives)');
  const E = setFxParams(B, 'a', { amount: 30 });
  assert.deepEqual(E.slice(0, 3).map((e) => [!!e.baked, e.params.amount]), [[true, 30], [true, 30], [true, 30]], 'the shared params, all still baked');
});

// ---- throb: a heartbeat on the trace ----
test('throbbing: the measured heartbeat at defaults (40 ms down by 10, 290 ms back, every 667 ms) on a flat trace at 100', () => {
  const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }], e = { id: 'th', kind: 'throbbing', t0: 1000, t1: 5000 };
  const out = applyFx(flat, [e]);
  assert.ok(isValid(out));
  const beat = (tb) => out.filter((a) => a.at >= tb && a.at <= tb + 330).map((a) => [a.at - tb, a.pos]);
  for (let k = 0; k < 6; k++) assert.deepEqual(beat(1000 + 667 * k), [[0, 100], [40, 90], [330, 100]], `beat ${k}`);
  assert.equal(out.filter((a) => a.pos === 90).length, 6, '6 whole beats in 4 s (a 7th would run past the span)');
  assert.deepEqual(out.filter((a) => a.at < 1000 || a.at > 5000), flat, 'the trace outside');
  // squeezed near 0: a dip on a trace at 4 only goes to 0; a swell there goes out
  const low = [{ at: 0, pos: 4 }, { at: 30000, pos: 4 }];
  assert.equal(Math.min(...applyFx(low, [e]).map((a) => a.pos)), 0);
  assert.equal(Math.max(...applyFx(low, [{ ...e, params: { dir: 'swell' } }]).map((a) => a.pos)), 14);
  // the envelope: the first beats small, the full dip mid-span
  const env = applyFx(flat, [{ ...e, t1: 9000, params: { rampIn: 0.4 } }]), d = (tb) => 100 - env.find((a) => a.at === tb + 40).pos;
  assert.ok(d(1000 + 667) < d(1000 + 667 * 4) && d(1000 + 667 * 6) === 10, 'builds');
  // lub-dub: a second dip of half at +120 ms
  const dub = applyFx(flat, [{ ...e, params: { double: 0.5 } }]);
  assert.deepEqual(dub.filter((a) => a.at >= 1000 && a.at <= 1450).map((a) => [a.at - 1000, a.pos]), [[0, 100], [40, 90], [120, 100], [160, 95], [450, 100]]);
  // a speed cap (paw-xu4v: the limiter, last): the dip stays on its time, its size gives way; a minimum interval longer
  // than the attack moves the beat's start back along the hold (the dip still on its time)
  const capped = applyFx(flat, [{ ...e, params: { amount: 30 } }], { maxSpeed: 300 });
  assert.equal(capped.find((a) => a.at === 1040).pos, 88);
  const gap = applyFx(flat, [e], { maxSpeed: 360, minGapMs: 60 });
  assert.deepEqual(gap.filter((a) => a.at >= 900 && a.at <= 1400).map((a) => [a.at, a.pos]), [[980, 100], [1040, 90], [1330, 100]]);
  // jitter: seeded (deterministic), the beats move
  const j = applyFx(flat, [{ ...e, t1: 9000, params: { jitter: 0.2 } }]);
  assert.deepEqual(applyFx(flat, [{ ...e, t1: 9000, params: { jitter: 0.2 } }]), j);
  assert.notDeepEqual(j, applyFx(flat, [{ ...e, t1: 9000 }]));
});

test('throbbing popover and fit: every handle reads back its value; the period is the median spacing of the pulses', async () => {
  const { curveModel } = await import('../src/features/timeline/fx-edit.js');
  const { fxParams, throbPeriod } = await import('../src/lib/fx.js');
  const { snapTo } = await import('../src/ui/kit/curve.js');
  for (const params of [{}, { amount: 20, attack: 60, release: 200, period: 900, double: 0.4, rampIn: 0.2, rampOut: 0.3, dir: 'swell' }]) {
    const p = fxParams({ kind: 'throbbing', params }), m = curveModel('throbbing', p);
    assert.equal(m.handles.length, 5, 'paw-ajvq: no build / fade handles of its own (the strength envelope has them)');
    if (params.rampIn) assert.deepEqual([p.envIn, p.envOut, p.rampIn, p.rampOut], [0.2, 0.3, undefined, undefined], 'an older build / fade is the strength envelope');
    for (const h of m.handles) assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
  }
  assert.equal(fxParams({ kind: 'throbbing', params: { dir: 'sideways' } }).dir, 'dip');
  assert.equal(throbPeriod([0, 660, 1340, 2000, 2670, 3500]), 670);
  assert.equal(throbPeriod([0, 700]), null);
});

test('a single throb (Shift+U) is a throbbing range one beat long: its dip on the frame (40 ms down by 10, 290 ms back); its popover has no period', async () => {
  const { singleThrob, isPointFx, fxParams } = await import('../src/lib/fx.js');
  const { curveModel, curveTwins } = await import('../src/features/timeline/fx-edit.js');
  const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }], s = singleThrob(2000), e = { id: 'th1', kind: 'throbbing', ...s };
  assert.deepEqual([s.t0, s.t1], [1960, 2291]);
  assert.equal(isPointFx(e), false, 'a range, not a point');
  const out = applyFx(flat, [e]);
  assert.ok(isValid(out));
  assert.deepEqual(out, [{ at: 0, pos: 100 }, { at: 1960, pos: 100 }, { at: 2000, pos: 90 }, { at: 2290, pos: 100 }, { at: 30000, pos: 100 }], 'exactly one beat');
  const p = fxParams(e), m = curveModel('throbbing', p, true);
  assert.ok(!m.handles.some((h) => ['period', 'rampIn', 'rampOut'].includes(h.key)), 'one beat: no period, build or fade');
  assert.ok(!curveTwins('throbbing', p, m.handles, true).some((t) => t.key === 'jitter'));
});

// ---- paw-xu4v: base mix on the kinds that ride on the trace, one limiter last ----
const strokesHz = (t0, t1, hz, lo, hi) => { const o = []; let top = true; for (let t = t0; t <= t1; t += 500 / hz) { o.push({ at: Math.round(t), pos: top ? hi : lo }); top = !top; } return o; };
const travelIn = (s, a, b) => { const T = baseTurns(s, a, b); return Math.max(0, ...T.slice(1).map((x, i) => Math.abs(x.pos - T[i].pos))); };
const vmaxOf = (s) => { let m = 0; for (let i = 1; i < s.length; i++) m = Math.max(m, (Math.abs(s[i].pos - s[i - 1].pos) * 1000) / (s[i].at - s[i - 1].at)); return m; };

test('base mix: 100 keeps every stroke under a throb (base + beat), 50 halves them, 0 holds the center line; the span edges sit on the trace', async () => {
  const { fxParams } = await import('../src/lib/fx.js');
  const b = strokesHz(0, 12000, 2, 10, 90), e = (params) => ({ id: 't', kind: 'throbbing', t0: 1000, t1: 11000, params });
  // the mix alone (no beat): the strokes' travel inside the span scales with it
  assert.equal(applyFx(b, [e({ amount: 0, mix: 100 })], free), b, 'mix 100, no beat: the base itself');
  assert.equal(travelIn(applyFx(b, [e({ amount: 0, mix: 50 })], free), 3000, 9000), 40);
  assert.ok(travelIn(applyFx(b, [e({ amount: 0, mix: 0 })], free), 3000, 9000) <= 1, 'mix 0: held at the center line');
  for (const mix of [0, 50]) {
    const out = applyFx(b, [e({ mix })], free);
    assert.ok(isValid(out));
    outsideIdentical(out, b, 1000, 11000);
    for (const t of [1000, 11000]) assert.equal(out.find((a) => a.at === t).pos, Math.round(posAt(b, t)), `mix ${mix}: on the trace at ${t}`);
  }
  // mix 100: every base point in the span is still there, at the base plus the beat's offset there (nothing deleted)
  const out = applyFx(b, [e({ mix: 100 })], free), beat = applyFx([{ at: 0, pos: 50 }, { at: 12000, pos: 50 }], [e({ mix: 100 })], free), at = new Map(out.map((a) => [a.at, a.pos]));
  for (const p of b.filter((a) => a.at > 1000 && a.at < 11000)) assert.equal(at.get(p.at), clampPos(p.pos + posAt(beat, p.at) - 50), `base point ${p.at}`);
  // the defaults (BASE_MIX): throbbing 0; the orgasm and the spurt have no base mix (paw-nhxuq: the band's ceiling does it)
  assert.deepEqual(['orgasm', 'throbbing', 'spurt'].map((kind) => fxParams({ kind }).mix), [undefined, 0, undefined]);
});
const clampPos = (v) => Math.min(100, Math.max(0, Math.round(v)));

test('one limiter last: no step over the cap and no gap under the minimum interval among the points a modifier changed; outside untouched', () => {
  const b = strokesHz(0, 12000, 2, 10, 90), changed = (out) => { const B = new Set(b); return out.map((a, i) => i && (!B.has(a) || !B.has(out[i - 1]))); };
  const cases = [
    ['spurt mid-stroke', [{ id: 's', kind: 'spurt', t0: 4125, t1: 4125 }]],
    ['throbbing on strokes', [{ id: 't', kind: 'throbbing', t0: 2000, t1: 8000, params: { mix: 100 } }]],
    ['knot cycles (no pop allowance over the cap)', [{ id: 'k', kind: 'knotting', t0: 2000, t1: 8000 }]],
    ['reshape dwell', [{ id: 'r', kind: 'shape', t0: 2000, t1: 8000, params: { dwellTop: 0.3, dwellBottom: 0.3, accelIn: 0.5, accelOut: 0.5 } }]],
    ['orgasm with spurts', [{ id: 'o', kind: 'orgasm', t0: 2000, t1: 8000 }, ...[4000, 4400, 4800].map((t) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t }))]],
  ];
  for (const [name, fx] of cases) for (const ctx of [{ maxSpeed: 360, minGapMs: 60 }, { maxSpeed: 330, minGapMs: 60 }]) {
    const out = applyFx(b, fx, ctx), ch = changed(out);
    assert.ok(isValid(out), name);
    for (let i = 1; i < out.length; i++) {
      if (!ch[i]) continue;
      const dt = out[i].at - out[i - 1].at;
      assert.ok(dt >= ctx.minGapMs, `${name} @ ${ctx.maxSpeed}: gap ${dt} ms at ${out[i].at}`);
      assert.ok((Math.abs(out[i].pos - out[i - 1].pos) * 1000) / dt <= ctx.maxSpeed, `${name} @ ${ctx.maxSpeed}: over the cap at ${out[i].at}`);
    }
    outsideIdentical(out, b, 1500, 8500);
  }
  // the anchors hold: a spurt next to a base turn on 3 Hz strokes, the step into the next base point is under the cap too
  const fast = strokesHz(0, 4000, 3, 20, 80), s = applyFx(fast, [{ id: 's', kind: 'spurt', t0: 2000, t1: 2000 }], { maxSpeed: 400 });
  assert.ok(vmaxOf(s.filter((a) => a.at >= 1700 && a.at <= 2400)) <= 400);
  // old projects: a stored pop allowance or a spurt's old absolute depth still plays (no crash, a valid script)
  const old = applyFx(b, [{ id: 'k', kind: 'knotting', t0: 2000, t1: 8000, params: { popSpeed: 900 } }, { id: 's', kind: 'spurt', t0: 9100, t1: 9100, params: { depth: 0 } }], { maxSpeed: 200, minGapMs: 100 });
  assert.ok(isValid(old));
});

// ---- paw-ajvq: one envelope per modifier ----
test('paw-ajvq: no kind has a build / fade of its own (rampIn / rampOut / edgeMs are gone; an older one is the strength envelope) and the orgasm stays continuous at its edges', () => {
  for (const k of FX_KIND_IDS) for (const key of ['rampIn', 'rampOut', 'edgeMs']) assert.ok(!fxSchema(k).some((s) => s.key === key), `${k}.${key}`);
  assert.deepEqual([fxParams({ kind: 'orgasm', params: { rampIn: 0.4, edgeMs: 900 } }).envIn, fxParams({ kind: 'orgasm', params: { rampIn: 0.4, envIn: 0.1 } }).envIn], [0.4, 0.1]);
  const strokes = [];
  for (let t = 0; t <= 20000; t += 250) strokes.push({ at: t, pos: (t / 250) % 2 ? 90 : 10 });
  const out = applyFx(strokes, [{ id: 'o', kind: 'orgasm', t0: 5000, t1: 15000 }]);
  for (const te of [5000, 15000]) {
    assert.ok(Math.abs(posAt(out, te) - posAt(strokes, te)) <= 1, `on the trace at ${te}`);
    const near = out.filter((a) => Math.abs(a.at - te) <= 60).map((a) => Math.abs(a.pos - posAt(strokes, a.at)));
    assert.ok(Math.max(...near) <= 12, `no jump next to ${te}: ${near}`);
  }
});

test('a mask pulse within a beat of the script\'s first or last point is clipped to the script: the modifier and its other pulses still play', () => {
  for (const kind of ['throbbing', 'winking']) {
    const flat = (a, b) => [{ at: a, pos: 100 }, { at: b, pos: 100 }];
    const e = (t0, t1, ats) => ({ id: 'p', kind, t0, t1, params: { beat: 'mask' }, mask: { t0, t1, twitches: ats.map((at) => ({ at, size: 5 })) } });
    const dipped = (out, ats) => ats.map((t) => out.find((a) => a.at === t)?.pos < 100);
    const end = applyFx(flat(0, 10000), [e(6000, 10500, [7000, 8500, 9900])]);
    assert.deepEqual(dipped(end, [7000, 8500, 9900]), [true, true, true], `${kind}: a pulse 100 ms before the script's end`);
    assert.deepEqual(end.at(-1), { at: 10000, pos: 100 }, `${kind}: its return pulled in to the script's last point`);
    const start = applyFx(flat(2000, 12000), [e(1000, 6000, [2020, 3500, 5000])]);
    assert.deepEqual(dipped(start, [2020, 3500, 5000]), [true, true, true], `${kind}: a pulse 20 ms after the script's start`);
    assert.deepEqual(start[0], { at: 2000, pos: 100 }, `${kind}: its attack starts on the script's first point`);
    assert.ok(isValid(end) && isValid(start));
  }
});

test('the even beat over the script\'s first point on a frame grid still plays: its first dip on a frame start inside the script', async () => {
  const { frameStartOf } = await import('../src/lib/lane.js');
  const flat = [{ at: 2000, pos: 100 }, { at: 12000, pos: 100 }], grid = 1000 / 30;
  for (const kind of ['throbbing', 'winking']) for (const first of [2000, 2010, 2020]) {
    const base = [{ at: first, pos: 100 }, flat[1]], e = { id: 'ev', kind, t0: 1000, t1: 8000, params: { beat: 'even' } };
    const out = applyFx(base, [e], { grid }), dips = out.filter((a) => a.pos < 100);
    assert.ok(dips.length > 3, `${kind}, script from ${first}: plays`);
    assert.equal(dips[0].at, frameStartOf(dips[0].at, grid), `${kind}: the first dip on a frame start`);
    assert.ok(dips[0].at - fxParams(e).attack >= first, `${kind}: the first beat starts inside the script`);
    assert.ok(isValid(out));
  }
});

test('an even beat inside the script on a frame grid keeps its first dip on frameStartOf(t0 + attack)', async () => {
  const { frameStartOf, frameTime } = await import('../src/lib/lane.js');
  const base = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }];
  for (const fps of [30, 24, 60, 29.97]) for (const kind of ['throbbing', 'winking']) for (const f of [31, 77, 150]) {
    const grid = 1000 / fps, t0 = frameTime(f, grid), e = { id: 'ev', kind, t0, t1: t0 + 6000, params: { beat: 'even' } };
    const dips = applyFx(base, [e], { grid }).filter((a) => a.pos < 100);
    assert.equal(dips[0]?.at, frameStartOf(t0 + fxParams(e).attack, grid), `${kind} at ${fps} fps from frame ${f}`);
  }
});

test('a one-beat Throbbing span on a frame start inside the script plays its beat', async () => {
  const { frameTime } = await import('../src/lib/lane.js');
  const base = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }];
  for (const [fps, n] of [[30, 10], [60, 20]]) for (let f = 30; f < 60; f++) {
    const grid = 1000 / fps, t0 = frameTime(f, grid), e = { id: 'one', kind: 'throbbing', t0, t1: frameTime(f + n, grid), params: { beat: 'even' } };
    assert.ok(applyFx(base, [e], { grid }).some((a) => a.pos < 100), `${n} frames at ${fps} fps from frame ${f}`);
  }
});

test('an even beat with a fractional attack and no frame grid does not throw', () => {
  // inside the script, and from the script's own first point (t0 + attack - attack falls below it by floating point)
  for (const first of [0, null]) for (const [t0, attack] of [[2040, 40.7], [4090, 61.9], [8180, 33.3], [65500, 61.9]]) {
    const base = [{ at: first ?? t0, pos: 100 }, { at: 80000, pos: 100 }];
    const out = applyFx(base, [{ id: 'e', kind: 'winking', t0, t1: t0 + 5000, params: { beat: 'even', attack } }], {});
    assert.ok(isValid(out) && out.some((a) => a.pos < 100), `t0 ${t0}, attack ${attack}`);
  }
});

// paw-txcdg, Wriggle (lib/fx-kinds.js wriggleFx): on each stroke going its way the stroke slips back from the crest it reached
// and catches up; the crests stay on the trace, the turns and the strokes going the other way stay; the slip grows; the
// device's rate and cap hold it (the slips shrink to fit, never a buzz).
test('Wriggle: slips on the up strokes only, crests on the trace, turns kept, the slip growing', async () => {
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  const base = [];
  for (let k = 0, t = 0; k < 8; k++) { base.push(Object.freeze({ at: t, pos: 0 })); t += 800; base.push(Object.freeze({ at: t, pos: 60 })); t += 400; }
  const e = (params = {}, kind = 'wriggle') => ({ id: 'w', kind, t0: 1000, t1: 8000, params });
  const out = applyFx(base, [e()]), up = (q) => q.at > 1200 && q.at < 2000;
  for (const b of base) assert.ok(out.includes(b), `turn ${b.at} kept as it is`);
  assert.deepEqual(out.filter((q) => q.at < 1200 || q.at >= 8000), base.filter((q) => q.at < 1200 || q.at >= 8000), 'outside the strokes in the span: the base');
  const pts = out.filter(up), crests = pts.filter((q, i) => i % 2 === 0), slips = pts.filter((q, i) => i % 2 === 1);
  assert.equal(slips.length, 5, '7 / s: five slips fit the 780 ms after a device gap off the turn');
  for (const c of crests) assert.ok(Math.abs(c.pos - posAt(base, c.at)) <= 0.5, `crest ${c.at} on the trace`);
  const sizes = slips.map((q) => posAt(base, q.at - 80) - q.pos);
  assert.ok(sizes.every((s, i) => s >= (i ? 3 : 1) && (!i || s >= sizes[i - 1])), `each slips back (the first as far as the stroke has come), growing: ${sizes}`);
  assert.ok(sizes.at(-1) <= 12.5 && sizes[0] < sizes.at(-1), 'to at most slipEnd');
  assert.deepEqual(out.filter((q) => q.at > 2000 && q.at < 2400), [], 'the down stroke: as it was');
  // down / both
  const dn = applyFx(base, [e({ dir: 'down' })]);
  assert.deepEqual(dn.filter(up), [], 'down: the up strokes stay');
  assert.ok(dn.filter((q) => q.at > 2000 && q.at < 2400).length >= 2, 'down: the down strokes slip');
  assert.ok(applyFx(base, [e({ dir: 'both' })]).length > out.length, 'both');
  // never past where the stroke started
  assert.ok(applyFx(base, [e({ slip: 40, slipEnd: 40 })]).every((q) => q.pos >= 0), 'held to the stroke');
  // the device: the generic profile's 80 ms points and 250 pos/s: 5 / s, every step under the cap
  const g = applyFx(base, [e()], { maxSpeed: 250, minGapMs: 80 }), gp = g.filter(up);
  assert.ok(gp.length >= 5 && gp.every((q, i) => !i || q.at - gp[i - 1].at >= 80), 'its rate held to the device');
  for (let i = 1; i < g.length; i++) assert.ok((1000 * Math.abs(g[i].pos - g[i - 1].pos)) / (g[i].at - g[i - 1].at) <= 250 + 1e-9 || base.includes(g[i]), `step ${g[i].at} under the cap`);
  // its handles: a click on the direction cycles up -> down -> both -> up; the slip pills read off the first up stroke
  const H = (p) => handlesOf(e(p), fxParams(e(p)), { base });
  assert.deepEqual([H({}), H({ dir: 'down' }), H({ dir: 'both' })].map((h) => h.find((q) => q.id === 'dir').click()), [{ dir: 'down' }, { dir: 'both' }, { dir: 'up' }]);
  const s = H({}).find((q) => q.id === 'slip');
  assert.deepEqual(s.set({ t: s.t, pos: s.pos - 4 }), { slip: 7 }, 'down 4 on an up stroke: slips 4 more');
});

const WB = []; for (let k = 0, t = 0; k < 4; k++) { WB.push({ at: t, pos: 0 }); t += 800; WB.push({ at: t, pos: 60 }); t += 400; }
const wr = (params = {}) => ({ id: 'w', kind: 'wriggle', t0: 0, t1: 4000, params });
test('Wriggle: the script\'s first stroke wriggles too', () => {
  assert.ok(applyFx(WB, [wr()]).filter((q) => q.at > 0 && q.at < 800).length >= 4, 'the first stroke, off the script\'s start');
});
test('Wriggle: a fast stroke keeps its rhythm: a short small slip, the line never far behind, or no slip at all', () => {
  const C = { maxSpeed: 800, minGapMs: 20 }, saw = (d) => Array.from({ length: 40 }, (_, i) => ({ at: i * d, pos: i % 2 ? 88 : 8 })), play = (d, p) => applyFx(saw(d), [{ ...wr({ dir: 'both', ...p }), t1: 30 * d }], C);
  for (const d of [170, 230, 350]) {
    const s = saw(d), out = play(d, { rate: 7, slip: 4, slipEnd: 14 });
    assert.ok(out.length > s.length, `${d}: it slips`);
    for (let i = 1; i < out.length; i++) {
      const dt = out[i].at - out[i - 1].at, up = Math.floor(out[i - 1].at / d) % 2 ? -1 : 1, k = Math.floor(out[i - 1].at / d);
      assert.ok(Math.abs(out[i].pos - out[i - 1].pos) <= 0.8 * dt + 1);
      if (up * (out[i].pos - out[i - 1].pos) < 0) assert.ok(dt <= d / 5 + 1, `${d}: turned back ${dt} ms`);
      if (out[i].at < 30 * d) assert.ok(Math.abs(posAt(s, out[i].at) - out[i].pos) <= 0.42 * 80, `${d}: far behind at ${out[i].at - k * d}`);
    }
  }
  assert.deepEqual(play(90, { rate: 7 }), saw(90), 'no room for a slip: as it was');
});
test('Wriggle: count slips, one after the other, the stroke as it was after them; fewer when they do not fit', () => {
  const base = []; for (let k = 0, t = 0; k < 8; k++, t += 1000) base.push({ at: t, pos: k % 2 ? 90 : 10 }, { at: t + 700, pos: k % 2 ? 40 : 60 });   // a knee in each stroke, 7/10 along
  const slips = (count, from = 0.2) => { const o = applyFx(base, [{ ...wr({ rate: 8, slip: 8, slipEnd: 8, from, count }), t1: 7000 }], { maxSpeed: 800, minGapMs: 20 }), w = o.filter((q) => q.at >= 2000 && q.at <= 3000); return [w.filter((q, i) => i && q.pos < w[i - 1].pos).length, o]; };
  assert.deepEqual([1, 2, 3].map((n) => slips(n)[0]), [1, 2, 3]);
  assert.equal(slips(12)[0], slips(0)[0]);
  const fast = Array.from({ length: 30 }, (_, i) => ({ at: i * 150, pos: i % 2 ? 80 : 10 })), one = (count) => applyFx(fast, [{ ...wr({ rate: 8, slip: 12, slipEnd: 12, from: 0.4, count }), t1: 4000 }], { maxSpeed: 800, minGapMs: 20 }).length;
  assert.ok(one(0) === 30 && one(1) > 40, 'one short slip where the rate leaves none');
  assert.ok(slips(1)[1].includes(base[5]), 'the knee after it stays');
});
test('Wriggle: its start a device gap off the turn', async () => {
  const { wriggleFx } = await import('../src/lib/fx-kinds.js');   // its own points, before the device's limits pass drops a crowded one
  const g = wriggleFx(WB, 0, 4000, fxParams(wr({ from: 0.01 })), { maxSpeed: 250, minGapMs: 80 });
  assert.ok(g.filter((q) => q.at > 1200 && q.at < 2000).every((q) => q.at - 1200 >= 80), 'no point within 80 ms of the turn');
});
test('Wriggle: the rate handle shows the rate that plays', async () => {
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  assert.equal(handlesOf(wr(), fxParams(wr()), { base: WB, rateMax: 6 }).find((q) => q.id === 'rate').label, '6 slips a second');
});
