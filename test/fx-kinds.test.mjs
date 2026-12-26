// The overhaul's modifier kinds (src/lib/fx-kinds.js, paw-1292.3): the edit library's operations run live, tremolo, nudge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValid, posAt } from '../src/lib/core/script.js';
import { applyFx, baseTurns, fxParams } from '../src/lib/fx.js';
import { MORE_KINDS, tremoloFx, nudgeFx, shudderFx, grindFx } from '../src/lib/fx-kinds.js';

// strokes 10..90 every 500 ms with a little wobble point in each half-stroke
function strokes() {
  const out = [];
  for (let k = 0; k * 500 <= 20000; k++) {
    out.push({ at: k * 500, pos: k % 2 ? 90 : 10 });
    if (k * 500 < 20000) out.push({ at: k * 500 + 250, pos: 50 + (k % 3) - 1 });
  }
  return out;
}
const BASE = Object.freeze(strokes().map(Object.freeze));
const run = (kind, params = {}, t0 = 5000, t1 = 15000) => applyFx(BASE, [{ id: 'm', kind, t0, t1, params }]);

for (const kind of Object.keys(MORE_KINDS)) {
  test(`${kind}: valid, deterministic, changes only around its span`, () => {
    const params = kind === 'nudge' ? { at: 10000, dpos: -8 } : kind === 'speedLimit' ? { maxSpeed: 100 } : {};
    const out = run(kind, params);
    assert.ok(isValid(out));
    assert.notDeepEqual(out, BASE, 'it does something');
    assert.deepEqual(run(kind, params), out);
    for (const q of out) if (q.at < 4000 || q.at > 16000) assert.ok(BASE.includes(q), `${kind}: untouched at ${q.at}`);
  });
}

test('amplitude 1.3 around the middle: 10..90 strokes grow to the clamps; 0.5 halves them', () => {
  const T = baseTurns(run('amplitude', { factor: 0.5 }), 8000, 12000);
  for (const x of T) assert.equal(x.pos, x.kind === 'top' ? 70 : 30);
});

test('tremolo shakes a hold stored as two points, and a tracked line with a point every frame, alike', () => {
  const p = fxParams({ kind: 'tremolo', params: { rate: 8, depth: 12 } }), ctx = { maxSpeed: 800, minGapMs: 20 };
  const turns = (s, a, b) => { let n = 0; for (let i = 1; i + 1 < s.length; i++) if (s[i].at > a && s[i].at < b && (s[i].pos - s[i - 1].pos) * (s[i + 1].pos - s[i].pos) < 0) n++; return n; };
  const hold = [{ at: 0, pos: 90 }, { at: 1000, pos: 20 }, { at: 9000, pos: 20 }, { at: 9400, pos: 90 }];
  for (const cur of [hold, [...hold.slice(0, 2), ...Array.from({ length: 239 }, (_, i) => ({ at: 1033 + i * 33, pos: 20 })), ...hold.slice(2)]]) {
    const out = tremoloFx(cur, 2000, 8000, p, ctx);
    assert.ok(Math.abs(turns(out, 2000, 8000) - 96) <= 3, `16 turns a second: ${turns(out, 2000, 8000)}`);
    for (const t of [1500, 2000, 8000, 8500]) assert.equal(posAt(out, t), 20);
    assert.ok(out.every((q) => q.at <= 2000 || q.at >= 8000 || Math.abs(q.pos - 20) <= 6));
  }
});

test('tremolo keeps a fast stroke\'s turns and stays under the ceiling', () => {
  const cur = Array.from({ length: 40 }, (_, i) => ({ at: i * 170, pos: i % 2 ? 5 : 95 })), out = tremoloFx(cur, 0, 6000, fxParams({ kind: 'tremolo', params: { rate: 14, depth: 40 } }), { maxSpeed: 800, minGapMs: 20 });
  assert.ok(out.length > cur.length);
  for (const q of cur) assert.ok(out.some((x) => x.at === q.at && x.pos === q.pos));
  for (let i = 1; i < out.length; i++) { const d = out[i].at - out[i - 1].at; assert.ok(d >= 20 && Math.abs(out[i].pos - out[i - 1].pos) <= 0.8 * d + 1, JSON.stringify(out.slice(i - 1, i + 1))); }
});

test('tremolo: shakes between the turns at its rate, the turns kept', () => {
  const out = tremoloFx(BASE, 5000, 15000, fxParams({ kind: 'tremolo', params: { rate: 10, depth: 10 } }));
  const inside = out.filter((q) => q.at > 5000 && q.at < 15000);
  assert.ok(inside.length > 150, `${inside.length} points`);
  for (const q of BASE.filter((q) => q.at % 500 === 0 && q.at > 5000 && q.at < 15000)) assert.ok(out.some((o) => o.at === q.at && o.pos === q.pos), `turn ${q.at}`);
});

test('nudge: the turn nearest its time moves; after a re-track (strokes 60 ms later) it moves the new nearest turn', () => {
  const p = { at: 10000, dms: 30, dpos: -5 };
  const out = nudgeFx(BASE, 9000, 11000, p);
  assert.ok(out.some((q) => q.at === 10030 && q.pos === 5));
  const retracked = BASE.map((q) => ({ at: q.at + 60, pos: q.pos }));
  assert.ok(nudgeFx(retracked, 9000, 11000, p).some((q) => q.at === 10090 && q.pos === 5));
  assert.equal(nudgeFx(BASE, 30000, 31000, p), BASE, 'no turn in its span: nothing');
});

test('speed limit holds the cap inside the span', () => {
  const out = run('speedLimit', { maxSpeed: 200 });
  for (let i = 1; i < out.length; i++) if (out[i - 1].at >= 5000 && out[i].at <= 15000) assert.ok(Math.abs(out[i].pos - out[i - 1].pos) / (out[i].at - out[i - 1].at) * 1000 <= 201);
  assert.ok(posAt(out, 1000) === posAt(BASE, 1000));
});

// paw-bmlb6.1: the two kinds measured on 65 scripts (Dec 23)
const saw = (n, d, lo = 8, hi = 88) => Array.from({ length: n }, (_, i) => ({ at: i * d, pos: i % 2 ? lo : hi })), C = { maxSpeed: 800, minGapMs: 20 };
const P = (kind, params) => fxParams({ kind, params }), fastest = (s) => Math.max(...s.slice(1).map((q, i) => Math.abs(q.pos - s[i].pos) / (q.at - s[i].at)));

test('shudder: slips on both sides of each deep turn, the turns kept, the rest of the stroke clean', () => {
  const cur = saw(14, 700), out = shudderFx(cur, 0, 9100, P('shudder', {}), C);
  assert.ok(isValid(out) && fastest(out) <= 0.8);
  for (const q of cur) assert.ok(out.some((x) => x.at === q.at && x.pos === q.pos), `turn ${q.at}`);
  const B = 2100, slips = (a, b, up) => out.filter((q, i) => q.at > a && q.at < b && (up ? q.pos < out[i - 1].pos : q.pos > out[i - 1].pos)).length;   // a deep turn at 2100
  assert.equal(slips(1400, B, false), 2, 'two slips back on the way in');
  assert.equal(slips(B, 2800, true), 2, 'and two on the way out');
  assert.ok(out.every((q) => Math.abs(q.at - B) > 700 || Math.abs(q.at - B) <= 200 || Math.abs(q.at - B) === 700), 'nothing outside its 400 ms');
  assert.ok(Math.abs(posAt(out, B - 200) - 28) <= 1, 'the window covers a quarter of the travel');
  assert.deepEqual(shudderFx(cur, 2200, 3400, P('shudder', {}), C), cur, 'no whole stroke in its span');
});

test('shudder: at the top, at both ends, a hold on the turn, no room', () => {
  const cur = saw(14, 700), near = (o, t) => o.filter((q) => q.at !== t && Math.abs(q.at - t) <= 200).length;
  const top = shudderFx(cur, 0, 9100, P('shudder', { at: 'top' }), C), both = shudderFx(cur, 0, 9100, P('shudder', { at: 'both', reach: 0.6 }), C);
  assert.deepEqual([near(top, 2100), near(top, 2800) > 4], [0, true]);
  assert.ok(near(both, 2100) >= 4 && near(both, 2800) >= 4 && isValid(both) && fastest(both) <= 0.8);
  assert.equal(shudderFx(saw(40, 90), 0, 3500, P('shudder', {}), C).length, 40, 'fast strokes stay');
  const held = [{ at: 0, pos: 90 }, { at: 700, pos: 10 }, { at: 1500, pos: 10 }, { at: 2200, pos: 90 }, { at: 2900, pos: 10 }], out = shudderFx(held, 0, 2500, P('shudder', {}), C);
  assert.equal(out.filter((q) => q.at > 700 && q.at < 1500).length, 0, 'the hold rests');
  assert.ok(out.filter((q) => q.at > 1500 && q.at < 1710).length >= 4, 'it leaves after the hold');
});

test('grind: small even strokes at its end between that end\'s first and last turn; on a hold too', () => {
  const cur = saw(30, 500), out = grindFx(cur, 2000, 9000, P('grind', { uneven: 0 }), C), w = out.filter((q) => q.at >= 2500 && q.at <= 8500);
  assert.ok(isValid(out) && fastest(out) <= 0.8);
  assert.deepEqual([w.filter((q) => q.pos === 0).length, w.filter((q) => q.pos === 20).length], [25, 24], '4 a second over 6 s');
  assert.deepEqual(out.filter((q) => q.at < 2500 || q.at > 8500), cur.filter((q) => q.at < 2500 || q.at > 8500));
  const t = grindFx(cur, 2000, 9000, P('grind', { at: 95, size: 15 }), C).filter((q) => q.at >= 2000 && q.at <= 9000);
  assert.ok(t.length > 40 && t.every((q) => q.pos > 70), 'at the top');
  const sizes = new Set(grindFx(cur, 2000, 9000, P('grind', { uneven: 0.3 }), C).filter((q) => q.at > 2500 && q.at < 8500 && q.pos).map((q) => q.pos)); assert.ok(sizes.size > 4);
  for (const at of [0, 60]) {
    const hold = [{ at: 0, pos: 90 }, { at: 1000, pos: 30 }, { at: 9000, pos: 30 }, { at: 9800, pos: 90 }], g = grindFx(hold, 3000, 7000, P('grind', { at }), C);
    assert.ok(isValid(g) && fastest(g) <= 0.8 && g.length > 30);
    for (const x of [2000, 3000, 7000, 8000]) assert.equal(posAt(g, x), 30, `on the line at ${x}`);
  }
  assert.equal(grindFx(cur, 2000, 2150, P('grind', {}), C), cur, 'too short');
});
