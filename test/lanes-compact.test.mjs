// paw-g56v: compact axis lanes (heights without a header bar) and the timeline's overscroll with the loop wrap ghost.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laneHeights, loopWrap, MIN_H, SHORT_MIN_H, COLLAPSED_H } from '../src/features/lanes/geom.js';
import { moveLimits, resolveMove } from '../src/features/lanes/drag.js';
import { oobBands, clampView } from '../src/lib/lane.js';
import { drawBase, readTheme, draftAt } from '../src/features/lanes/render.js';

test('lane heights: minimums without a header bar', () => {
  assert.equal(MIN_H, 36); assert.equal(SHORT_MIN_H, 28); assert.equal(COLLAPSED_H, 22);
  assert.deepEqual(laneHeights([168, 104, 0], 400), [296, 104, 0]);   // spare room to the first open lane, collapsed stays 0
  const six = laneHeights([168, 104, 104, 104, 104, 104], 300);   // six lanes in 300 px: proportional, never under MIN_H, sum = avail
  const sum = six.reduce((a, b) => a + b, 0);
  assert.equal(sum, 300, String(six));   // the px the floors round off go to the first open lane: no gap under the lanes
  assert.deepEqual(laneHeights([168, 104], 179), [111, 68]);   // so a drag of the last lane's grip leaves the lane above where it was
  assert.ok(six.every((h) => h >= MIN_H), String(six));
  const tight = laneHeights([168, 104, 104, 104, 104, 104], 120);   // no room even for MIN_H: an even share, floored at SHORT_MIN_H
  assert.ok(tight.every((h) => h === SHORT_MIN_H), String(tight));
  assert.deepEqual(laneHeights([0, 0], 100), [0, 0]);
});

const S = [{ at: 0, pos: 10 }, { at: 1000, pos: 90 }, { at: 2000, pos: 20 }, { at: 9000, pos: 80 }, { at: 9800, pos: 30 }];
const D = 10000, LOOP = { t0: 0, t1: 10000 };

test('loop wrap: before the start the end of the loop, after the end its start, joined across the boundary', () => {
  const w = loopWrap(S, LOOP, D, { start: -1500, span: 4000 }, 33);
  // the last points shifted back by the loop's length (one past the view's edge, so the line runs off it), then the join to the real first point
  assert.deepEqual(w.before, [{ at: -8000, pos: 20 }, { at: -1000, pos: 80 }, { at: -200, pos: 30 }, { at: 0, pos: 10 }]);
  assert.equal(w.after, null);   // the view does not reach past the end
  const e = loopWrap(S, LOOP, D, { start: 8500, span: 3000 }, 33);
  // the join from the real last point, then the first points shifted on
  assert.deepEqual(e.after, [{ at: 9800, pos: 30 }, { at: 10000, pos: 10 }, { at: 11000, pos: 90 }, { at: 12000, pos: 20 }]);
  assert.equal(e.before, null);
});

test('loop wrap: only where the looped span reaches that end of the video; nothing when not looping', () => {
  assert.deepEqual(loopWrap(S, null, D, { start: -1500, span: 4000 }), { before: null, after: null });
  const inner = { t0: 1000, t1: 9000 };   // a loop inside the video would draw over real points
  assert.deepEqual(loopWrap(S, inner, D, { start: -1500, span: 20000 }, 33), { before: null, after: null });
  const head = loopWrap(S, { t0: 20, t1: 2000 }, D, { start: -3000, span: 20000 }, 33);   // starts within a frame of 0, ends inside
  assert.deepEqual(head.before.at(-1), { at: 1000, pos: 90 });   // the join lands on the loop's first point (1000: the first >= t0)
  assert.equal(head.after, null);
  assert.deepEqual(loopWrap([], LOOP, D, { start: -1500, span: 4000 }), { before: null, after: null });
});

test('the out-of-range bands of a view', () => {
  assert.deepEqual(oobBands({ start: 0, span: D }, D), { pre: 0, post: 100 });
  assert.deepEqual(oobBands({ start: -2000, span: 4000 }, D), { pre: 50, post: 100 });   // time 0 mid-view
  assert.deepEqual(oobBands({ start: 8000, span: 4000 }, D), { pre: 0, post: 50 });   // the end mid-view
  assert.deepEqual(oobBands(clampView({ start: -1e9, span: 4000 }, D), D), { pre: 50, post: 100 });   // never past half a view
  assert.deepEqual(oobBands({ start: 0, span: 200 }, 0), { pre: 0, post: 100 });   // no duration: nothing hatched
});

test('no point moves past the video end; existing clamps hold', () => {
  const s = [{ at: 100, pos: 0 }, { at: 5000, pos: 50 }, { at: 9900, pos: 100 }];
  assert.equal(moveLimits(s, [2], 'clamp', 1, D).dtMax, 100);
  assert.equal(moveLimits(s, [1, 2], 'clamp', 1, D).dtMax, 100);
  assert.equal(moveLimits(s, [0], 'push', 1, D).dtMax, 100);   // push moves everything after: the last point stops at the end
  assert.equal(moveLimits(s, [0], 'clamp', 1, D).dtMin, -100);   // and nothing before 0
  assert.equal(moveLimits([{ at: 12000, pos: 1 }], [0], 'clamp', 1, D).dtMax, 0);   // an old point already past the end: never further
  const r = resolveMove({ script: s, idx: [2], anchor: 2, t: 14000, pos: 100, mode: 'clamp', fms: 0, snap: false, targets: [], tolMs: 0, constrain: false, dxPx: 1, dyPx: 0, minGap: 1, dur: D });
  assert.equal(s[2].at + r.dt, D);
  const l = resolveMove({ script: s, idx: [0], anchor: 0, t: -3000, pos: 0, mode: 'clamp', fms: 0, snap: false, targets: [], tolMs: 0, constrain: false, dxPx: 1, dyPx: 0, minGap: 1, dur: D });
  assert.equal(s[0].at + l.dt, 0);
});

/** Every fillText a drawBase call makes (a recording context). */
function texts(L, view = { start: 0, span: D }) {
  const said = [];
  const ctx = new Proxy({}, { get: (o, k) => (k === 'fillText' ? (t) => said.push(t) : k === 'measureText' ? () => ({ width: 40 }) : k === 'getTransform' ? () => ({ a: 1 }) : k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  drawBase(ctx, 800, 120, view, { theme: readTheme(), selIdx: [], bookmarks: [], loops: [], ghosts: [], ...L });
  return said;
}

test('an empty lane draws no hint; the wrap is labeled; the canvas carries no scale and no counts (the header cell does)', () => {
  assert.deepEqual(texts({ script: [] }), []);   // owner 2026-11-15: no "Empty lane: press 0-9" text
  const view = { start: -2000, span: 4000 }, wrap = loopWrap(S, LOOP, D, view, 33);
  assert.ok(texts({ script: S, wrap, dur: D }, view).includes('↻ end of loop'));
  const v2 = { start: 8000, span: 4000 };
  assert.ok(texts({ script: S, wrap: loopWrap(S, LOOP, D, v2, 33), dur: D }, v2).includes('↻ start of loop'));
  assert.deepEqual(texts({ script: S, dur: D }), [], 'strokes cross whatever is written on the lane: 100 / 50 / 0 and the point count are LaneHeader\'s');
  const head = readFileSync(new URL('../src/features/lanes/LaneHeader.svelte', import.meta.url), 'utf8');
  assert.match(head, /\{#each ticks as p \(p\)\}/); assert.match(head, /not soloed/); assert.match(head, /ghostsOn && !filtered/, 'filtered ghosts keep their button in view');
});

test('Autorange\'s suggested gap fills stay dashed zoomed out and say what they are; what plays (the final) is no draft', () => {
  const script = Array.from({ length: 60 }, (_, k) => ({ at: 100 + k * 160, pos: k % 2 ? 100 : 82 }));   // 13 px a point in an 800 px lane
  const ghost = (kind) => ({ id: 'g', name: 'Autorange gap fills (suggested)', color: '#F5B94D', axis: 'stroke', script, source: { kind } });
  const dashOf = (g) => {   // the dash its line is stroked with
    let dash = [], out = null;
    const ctx = new Proxy({}, { get: (o, k) => (k === 'setLineDash' ? (d) => { dash = d; } : k === 'stroke' ? () => { if (o.strokeStyle === '#F5B94D') out = dash; } : k === 'getTransform' ? () => ({ a: 1 }) : k === 'measureText' ? () => ({ width: 1 }) : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
    drawBase(ctx, 800, 120, { start: 0, span: D }, { theme: readTheme(), selIdx: [], bookmarks: [], loops: [], script: [], ghosts: [g] });
    return out;
  };
  assert.deepEqual(dashOf(ghost('autorange-preview')), [6, 3]);
  assert.equal(draftAt([ghost('autorange-preview')], 260, 98), 'Autorange gap fills (suggested): not in the script');
  assert.equal(draftAt([ghost('autorange-preview')], 260, 50), null, 'away from its line');
  assert.equal(draftAt([ghost('final-preview')], 260, 98), null);
});

test('three kinds of line, the same at every zoom: what plays is the full line, the points under it a thin one, only a ghost is dashed', () => {
  const pts = (n, gap, lo, hi) => Array.from({ length: n }, (_, k) => ({ at: k * gap, pos: k % 2 ? hi : lo }));
  const W = 800, theme = { ...readTheme(), val: '#444444' }, COL = { '#111111': 'plays', '#222222': 'run', '#333333': 'ref', '#444444': 'points' };
  /** Every line of one paint: {who, w, dash, cols}: its width and dash as stroked, or (zoomed far out) the pixel columns of its edges. */
  const lines = (L, span) => {
    const out = []; let dash = [], ring = false;
    const say = (o, x) => out.push(x ? { who: COL[o.fillStyle], col: x[0], w: x[3], a: o.globalAlpha } : { who: COL[o.strokeStyle], w: o.lineWidth, dash });
    const ctx = new Proxy({}, { get: (o, k) => (k === 'setLineDash' ? (d) => { dash = d; } : k === 'beginPath' ? () => { ring = false; } : k === 'arc' ? () => { ring = true; } : k === 'stroke' ? () => { if (!ring) say(o); } : k === 'fillRect' ? (...x) => { if (x[2] === 1) say(o, x); } : k === 'getTransform' ? () => ({ a: 1 }) : k === 'measureText' ? () => ({ width: 1 }) : k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
    drawBase(ctx, W, 120, { start: 0, span }, { theme, selIdx: [], loops: [], color: '#111111', ...L });
    return out.filter((x) => x.who);
  };
  const g = (id, color, kind, script) => ({ id, color, axis: 'stroke', script, source: { kind } });
  const n = 4000, script = pts(n, 100, 20, 80), run = g('r1', '#222222', 'tracker', pts(n, 100, 25, 75)), ref = g('r2', '#333333', 'reference', pts(n, 100, 10, 90));
  const final = g('final', undefined, 'final-preview', pts(n, 100, 0, 100));
  for (const span of [3000, 12000, 25000, 60000, 400000]) {   // rings, dots, a bare line, hairlines, the envelope
    const all = lines({ script, ghosts: [run, ref, final] }, span), of = (who) => all.filter((x) => x.who === who);
    for (const who of ['run', 'ref']) {
      const L = of(who); assert.ok(L.length, `${who} is drawn at ${span}`);
      for (const x of L.filter((q) => q.dash)) assert.ok(x.dash.length, `${who} at ${span} ms is dashed`);
      const cols = new Set(L.filter((q) => q.col != null).map((q) => q.col));
      if (cols.size) assert.ok(cols.size > W * 0.4 && cols.size < W * 0.75, `${who}'s edges have gaps at ${span}: ${cols.size} of ${W} columns`);
    }
    const width = (L) => Math.max(...L.filter((x) => x.dash || x.a === 1).map((x) => x.w)), P = of('plays'), S = of('points');
    assert.ok(P.length && S.length, `both are drawn at ${span}`);
    assert.ok([...P, ...S].every((x) => !x.dash?.length), `neither what plays nor the points' line is dashed at ${span}`);
    assert.ok(span === 25000 ? width(S) === width(P) : width(S) < width(P), `the points' line is the thinner one at ${span} (at 25 s both are hairlines, apart by color)`);
    // with nothing over the points they are what plays: the same line, and no thin one
    const own = lines({ script: final.script, ghosts: [] }, span);
    assert.equal(width(own.filter((x) => x.who === 'plays')), width(P), `what plays looks the same with and without a modifier at ${span}`);
    assert.ok(!own.some((x) => x.who === 'points'), `one line at ${span}`);
    // a modifier that adds points (a Tremolo) changes neither its width nor how it is drawn, up to one point a pixel
    const many = g('final', undefined, 'final-preview', final.script.flatMap((p, i, s) => (s[i + 1] ? [p, ...[1, 2, 3].map((k) => ({ at: p.at + k * 25, pos: p.pos + ((s[i + 1].pos - p.pos) * k) / 4 }))] : [p])));
    if (span <= 12000) assert.equal(width(lines({ script, ghosts: [many] }, span).filter((x) => x.who === 'plays')), width(P), `four times the points, the same line at ${span}`);
  }
});
