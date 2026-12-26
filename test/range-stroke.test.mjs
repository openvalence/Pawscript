// paw-z1b9 / paw-y9knm: Autorange's band on the stroke lane (range-edit.js bandHandles / rangeHitAt / dragHandle / keyHere): the
// handles are the edges (up / down), a bar at each piece end (sideways, snapping) and the keys (up / down, Alt: in time); the press
// takes what is under the pointer by kind (key > end bar > edge), never the nearest of all, and never a press meant for a point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rangePlan } from '../src/lib/autorange.js';
import { fromScenes } from './timeline-fixtures.mjs';
import { envelope, splitAt, addKey, keyId, cornersOf } from '../src/lib/autorange-env.js';
import { snapTime } from '../src/features/timeline/intervals.js';
import { bandHandles, rangeHitAt, dragHandle, endTargets, keyHere, HIT_PX, axisOf, fadeNear, shareOptions } from '../src/features/timeline/range-edit.js';

const strokes = (t0, t1, half = 400) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? 80 : 20 }); return s; };
const sc = [0, 1, 2].map((k) => ({ start_ms: k * 10000, end_ms: (k + 1) * 10000, tags: ['anal', 'penetration'], ...(k && { join: true }) }));
const base = strokes(0, 30000), T = fromScenes(sc), plan = rangePlan(T, base, {});
const envOf = (ov = {}) => envelope(plan, base, { T, ...ov });
// a 1000 px lane over 0..30 s, 200 px high (pos 100 at y 0)
const W = 1000, H = 200, view = { start: 0, span: 30000 };
const g = { view, X: (t) => (t / view.span) * W, T: (x) => (x / W) * view.span, Y: (p) => H * (1 - p / 100) };
const of = (hs, part, f = () => true) => hs.find((q) => q.part === part && f(q));
const src = (f) => readFileSync(new URL('../src/features/' + f, import.meta.url), 'utf8');

test('the handles: per piece two edges, an end bar at each end (set inside the piece), its keys', () => {
  const ov = splitAt({}, envOf(), envOf().pieces[0], 12000), e = envOf(ov), hs = bandHandles(e, g);
  assert.equal(e.pieces.length, 2);
  assert.deepEqual(hs.map((q) => q.part).sort(), ['edge', 'edge', 'edge', 'edge', 'end', 'end', 'end', 'end']);
  const a = of(hs, 'end', (q) => q.side === 't1' && q.piece === e.pieces[0]), b = of(hs, 'end', (q) => q.side === 't0' && q.piece === e.pieces[1]);
  assert.ok(a.x < g.X(12000) && b.x > g.X(12000), `the touching bars are set apart: ${a.x} ${b.x}`);
  const top = of(hs, 'edge', (q) => q.edge === 'hi' && q.piece === e.pieces[0]);
  assert.ok(Math.abs(top.yAt(g.X(5000)) - g.Y(e.edgeAt(5000)[1])) < 1e-6, 'an edge is the line drawn');
  assert.ok(a.y0 < g.Y(e.edgeAt(a.t, a.piece)[1]) && a.y1 > g.Y(e.edgeAt(a.t, a.piece)[0]), 'a bar spans the band there');
  const k = addKey(ov, 'hi', 5000, -10).ov, hk = bandHandles(envOf(k), g);
  assert.equal(hk.filter((q) => q.part === 'key').length, 1, 'a key: always shown');
  assert.equal(bandHandles(envOf({ ...ov, bands: ov.bands.map((m) => ({ ...m, off: true })) }), g).length, 0, 'an off piece offers none');
});

test('hit: a key over an edge over an end bar wins; a nearer handle of a lower kind never steals the press', () => {
  const e = envOf(), p = e.pieces[0], top = (t) => g.Y(e.edgeAt(t, p)[1]);
  const key = { id: 'k', part: 'key', x: 300, y: top(9000), piece: p };
  const bar = { id: 'b', part: 'end', side: 't0', x: 305, y0: 20, y1: 180, piece: p };
  const edge = { id: 'e', part: 'edge', edge: 'hi', x0: 0, x1: 1000, yAt: (x) => top(g.T(x)), piece: p };
  const hs = [edge, bar, key];
  // the edge passes 1 px from the pointer, the bar 1 px, the key 4 px: the key (top kind) still wins
  assert.equal(rangeHitAt(hs, 304, key.y)?.id, 'k', 'key > bar > edge');
  assert.equal(rangeHitAt([edge, bar], 304, key.y)?.id, 'b', 'bar > edge even with the edge right under the pointer');
  assert.equal(rangeHitAt([edge], 600, top(18000) + HIT_PX)?.id, 'e', 'within HIT_PX of the line');
  assert.equal(rangeHitAt([edge], 600, top(18000) + HIT_PX + 1), null, 'nothing beyond it: never the nearest');
  assert.equal(rangeHitAt([bar], 305, 180 + HIT_PX + 1), null, 'past the bar\'s end');
  assert.equal(rangeHitAt([key], 300 + HIT_PX + 1, key.y), null);
  const b2 = { ...bar, id: 'b2', x: 313 };
  assert.equal(rangeHitAt([bar, b2], 310, 100)?.id, 'b2', 'two bars: the closer one');
  assert.equal(rangeHitAt(hs, 304, key.y, (x, y) => Math.hypot(x - 303, y - key.y) <= 8), null, 'on a point: the lane gets it');
});

test('one axis per handle: an edge moves up / down only, an end bar in time only, a key up / down (Alt: in time only)', () => {
  const ov0 = splitAt({}, envOf(), envOf().pieces[0], 12000), e = envOf(ov0), hs = bandHandles(e, g), p = e.pieces[1];
  // edge, dragged diagonally: the level moves, the times do not
  const edge = of(hs, 'edge', (q) => q.edge === 'hi' && q.piece === p), r = dragHandle(ov0, e, edge, { dt: 3000, dv: -15, at: 20000 }), er = envOf(r.ov);
  assert.deepEqual(er.pieces.map((q) => [q.t0, q.t1]), e.pieces.map((q) => [q.t0, q.t1]), 'no end moved');
  const c0 = cornersOf(e, p), c1 = cornersOf(er, er.pieces[1]);
  assert.deepEqual([c1.hi0 - c0.hi0, c1.hi1 - c0.hi1, c1.lo0 - c0.lo0, c1.lo1 - c0.lo1].map(Math.round), [-15, -15, 0, 0], 'the top only, by dv');
  // end bar, dragged diagonally: that end in time, no level
  const bar = of(hs, 'end', (q) => q.side === 't0' && q.piece === p), s = dragHandle(ov0, e, bar, { dt: 2000, dv: -30 }), es = envOf(s.ov);
  assert.deepEqual(es.pieces.map((q) => [q.t0, q.t1]), [[0, 13999], [14000, 29999]]);
  assert.equal(es.pieces[1].hand.dhi ?? 0, 0, 'no level set');
  // key: up / down only; Alt: in time only
  const { ov: k0, id } = addKey(ov0, 'hi', 20000, 0), ek = envOf(k0), key = of(bandHandles(ek, g), 'key');
  const up = dragHandle(k0, ek, key, { dt: 2500, dv: -12 }), uk = up.ov.keys.find((k) => keyId(k) === up.id);
  assert.deepEqual([uk.t, uk.d], [20000, -12], 'up / down: the time stays');
  const alt = dragHandle(k0, ek, key, { dt: 2500, dv: -12, alt: true }), ak = alt.ov.keys.find((k) => keyId(k) === alt.id);
  assert.deepEqual([ak.t, ak.d], [22500, 0], 'Alt: in time, the level stays');
  assert.notEqual(alt.id, id, 'the key\'s id follows its time');
  // an edge between two keys: that segment (those two keys), the corners stay
  let ov = addKey(k0, 'hi', 25000, 0).ov;
  const e2 = envOf(ov), seg = dragHandle(ov, e2, of(bandHandles(e2, g), 'edge', (q) => q.edge === 'hi' && q.piece === e2.pieces[1]), { dv: -10, at: 22000 });
  assert.deepEqual(seg.ov.keys.map((k) => k.d), [-10, -10]);
  assert.deepEqual(seg.ov.bands, ov.bands, 'the corners stay');
});

test('a dragged end snaps to cuts, the playhead and other pieces\' ends within the tolerance; Shift: no snapping', () => {
  const ov = splitAt({}, envOf(), envOf().pieces[0], 12000), e = envOf(ov), p = e.pieces[1], bar = of(bandHandles(e, g), 'end', (q) => q.side === 't0' && q.piece === p);
  const targets = endTargets(e, p, [{ t: 10000, label: 'cut' }, { t: 15500, label: 'playhead' }]);
  assert.ok(!targets.some((x) => x.t === p.t0 || x.t === p.t1), 'never its own ends');
  const snapT = (off) => (t) => snapTime(t, off ? [] : [...targets].sort((a, b) => a.t - b.t), 210).t;
  const end = (dt, off = false) => envOf(dragHandle(ov, e, bar, { dt, snapT: snapT(off) }).ov).pieces[1].t0;
  assert.equal(end(3400), 15500, 'onto the playhead');
  assert.equal(end(-1850), 10000, 'onto the cut');
  assert.equal(end(3400, true), 15400, 'Shift: no snap');
  assert.equal(end(2000), 14000, 'nothing near: where it was dropped');
});

test('double-click: an edge adds a key there without moving the edge; a key deletes; an end bar resets the piece', () => {
  let ov = addKey({}, 'hi', 20000, -20).ov;
  const e = envOf(ov), p = e.pieces[0], before = e.edgeAt(15000, p)[1];
  const r = keyHere(ov, e, p, 'hi', 15000), er = envOf(r.ov);
  assert.equal(r.ov.keys.length, 2);
  assert.ok(Math.abs(er.edgeAt(15000)[1] - before) <= 0.5, `the edge stays where it was: ${er.edgeAt(15000)[1]} vs ${before}`);
  assert.ok(keyHere(ov, e, p, 'lo', p.t0).ov.keys.some((k) => k.t === p.t0 + 1), 'kept inside the piece (a key on its end would never show)');
  const s = src('timeline/RangeOverlay.svelte'), dbl = s.slice(s.indexOf('export function dbl('), s.indexOf('// ---- right-click'));
  assert.match(dbl, /h\.part === 'key'\) editOv\(app, 'Autorange: delete key', \(ov\) => deleteKeys\(ov, \[keyId\(h\.key\)\]\)\)/);
  assert.match(dbl, /h\.part === 'edge'\) editOv\(app, 'Autorange: add key', \(ov\) => keyHere\(ov, env, h\.piece, h\.edge, geom\.T\(x\)\)\.ov\)/);
  assert.match(dbl, /resetBand\(app, 'piece', h\.piece\)/, 'an end bar: the piece back to auto');
});

test('the lane: one axis per cursor; strength and the fade share in the Range menu, no strip, pills or fade handles', () => {
  const s = src('timeline/RangeOverlay.svelte');
  assert.match(s, /h\.part === 'end' \? 'ew-resize' : h\.part === 'key' && e\.altKey \? 'move' : 'ns-resize'/);
  assert.doesNotMatch(s, /STRIP|pillTime|'strength'|part === 'fade'|hollow|setDash/, 'the removed handles and the dashes are gone');
  assert.match(s, /section: `Strength · \$\{s0\} %`/);
  assert.match(s, /editFadeEnv\(app, fz\.key, \{ share \}\)/);
  assert.match(s, /rangeHitAt\(handles, x, y, geom\.pointAt\)/, 'points win the press');
});

// ---- the review round (paw-y9knm): what made it still feel unpredictable ----
test('a wobble across a handle\'s axis writes nothing: the drag starts 3 px along its own axis; a zero move returns ov itself', () => {
  const ov0 = splitAt({}, envOf(), envOf().pieces[0], 12000), e = envOf(ov0), hs = bandHandles(e, g), p = e.pieces[1];
  const bar = of(hs, 'end', (q) => q.side === 't0' && q.piece === p), edge = of(hs, 'edge', (q) => q.edge === 'hi' && q.piece === p);
  assert.equal(axisOf(bar), 'x'); assert.equal(axisOf(edge), 'y');
  const { ov: k0 } = addKey(ov0, 'lo', 20000, 0), ek = envOf(k0), key = of(bandHandles(ek, g), 'key');
  assert.equal(axisOf(key), 'y'); assert.equal(axisOf(key, true), 'x', 'Alt: in time');
  // a double-click on a bar with 3 px of vertical drift: no time delta, so ov comes back as it was (no hand piece, no merge)
  assert.equal(dragHandle(ov0, e, bar, { dt: 0, dv: -4 }).ov, ov0);
  assert.equal(dragHandle(ov0, e, bar, { dt: 8, snapT: () => p.t0 }).ov, ov0, 'snapped back onto its own end');
  assert.equal(dragHandle(ov0, e, edge, { dv: 0.4, dt: 900 }).ov, ov0, 'an edge under half a level');
  assert.equal(dragHandle(k0, ek, key, { dv: 0, dt: 500 }).ov, k0, 'a key, level 0');
  assert.equal(dragHandle(k0, ek, key, { dv: 9, alt: true }).ov, k0, 'a key with Alt, time 0');
  const m = src('timeline/RangeOverlay.svelte'), mv = m.slice(m.indexOf('export function move('), m.indexOf('export function up('));
  assert.match(mv, /Math\.abs\(axisOf\(d\.h, e\.altKey\) === 'x' \? x - d\.x0 : y - d\.y0\) < 3\) return/);
  assert.ok(mv.indexOf('if (ov === d.ov0 && !d.group) return') < mv.indexOf('app.begin'), 'no undo step until something moved');
});

test('a key stops at its room (the other edge 2 away, the floor, the top) and follows the pointer 1:1; a segment by the room both keys have', () => {
  const lvl = (ov, t, k) => envOf(ov).edgeAt(t)[k];
  const hiK = addKey({}, 'hi', 15000, 0).ov, eh = envOf(hiK), kh = of(bandHandles(eh, g), 'key'), top0 = lvl(hiK, 15000, 1), lo0 = lvl(hiK, 15000, 0);
  const down = dragHandle(hiK, eh, kh, { dv: -500 }).ov;
  assert.equal(down.keys[0].d, Math.round(lo0 + 2 - top0), 'stored at the room\'s end, not 500 past it');
  assert.equal(dragHandle(hiK, eh, kh, { dv: 7.4 - (top0 - 50) }).ov.keys[0].d, Math.round(7.4 - (top0 - 50)), '1:1, no snap to 5');
  if (top0 >= 99.5) assert.equal(dragHandle(hiK, eh, kh, { dv: 10 }).ov, hiK, 'already at the top: nothing written');
  const loK = addKey({}, 'lo', 15000, 0).ov, el = envOf(loK), kl = of(bandHandles(el, g), 'key');
  const deep = dragHandle(loK, el, kl, { dv: -500 }).ov;
  assert.ok(lvl(deep, 15000, 0) >= el.floorAt(15000) - 0.5 && deep.keys[0].d >= Math.round(el.floorAt(15000) - lvl(loK, 15000, 0)), 'never stored past the floor');
  // a segment: both keys move by what the one with less room allows
  const two = addKey(addKey({}, 'lo', 12000, 0).ov, 'lo', 18000, 30).ov, e2 = envOf(two), edge = of(bandHandles(e2, g), 'edge', (q) => q.edge === 'lo');
  const hi2 = (t) => e2.edgeAt(t)[1] - 2 - e2.edgeAt(t)[0], room = Math.min(hi2(12000), hi2(18000));
  const up = dragHandle(two, e2, edge, { dv: 500, at: 15000 }).ov;
  assert.deepEqual(up.keys.map((k) => k.d), [Math.round(room), 30 + Math.round(room)]);
});

test('the fade menu: within 8 px (at least 100 ms) of a fade, the nearest of two; an older share between the choices is its own', () => {
  const fades = [{ key: 'a', t0: 1000, t1: 1300 }, { key: 'b', t0: 1500, t1: 1800 }];
  assert.equal(fadeNear(fades, 1350, 100)?.key, 'a');
  assert.equal(fadeNear(fades, 1460, 100)?.key, 'b', 'the nearer one');
  assert.equal(fadeNear(fades, 1600, 100)?.key, 'b', 'inside');
  assert.equal(fadeNear(fades, 2000, 100), null);
  assert.equal(fadeNear(fades, 2000, 240)?.key, 'b', 'zoomed out: 8 px is more ms');
  assert.deepEqual(shareOptions(0.25), [0, 0.25, 0.5, 0.75]);
  assert.deepEqual(shareOptions(0.63), [0, 0.25, 0.5, 0.63, 0.75]);
  assert.match(src('timeline/RangeOverlay.svelte'), /fadeNear\(fades, t, Math\.max\(100, \(8 \* geom\.view\.span\) \/ geom\.w\)\)/);
});

test('a steep edge is hit beside it, not only above / below; a narrow piece\'s left half takes its start bar, the right half its end bar', () => {
  const p = {}, steep = { id: 'e', part: 'edge', edge: 'hi', piece: p, x0: 0, x1: 200, yAt: (x) => 10 * x - 900 };   // 10 px down per px
  assert.equal(rangeHitAt([steep], 101, 100)?.id, 'e', '1 px beside the line (10 px below it)');
  assert.equal(rangeHitAt([steep], 108, 100), null);
  const q = { t0: 0, t1: 1 }, b0 = { id: 'b0', part: 'end', side: 't0', piece: q, x: 503, mid: 503, y0: 0, y1: 100 }, b1 = { ...b0, id: 'b1', side: 't1' };
  for (const order of [[b0, b1], [b1, b0]]) {
    assert.equal(rangeHitAt(order, 501, 50)?.id, 'b0', 'left half: the start');
    assert.equal(rangeHitAt(order, 505, 50)?.id, 'b1', 'right half: the end');
  }
  const e = envOf(), hs = bandHandles(e, { ...g, X: (t) => (t / 30000) * 6 });   // the whole piece 6 px wide
  assert.ok(hs.filter((h) => h.part === 'end').every((h) => Math.abs(h.mid - 3) < 0.01), 'bars know their piece\'s middle');
});
