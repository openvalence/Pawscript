// paw-7h8im. Every pair of handles / markers on the stroke lane that can land on
// the same spot, and the one rule (timeline/lane-stack.js): what is painted on top is what a press takes; a marker that only selects
// sits under every handle; a point a layer covers takes the press and shows through; two handles on one spot are set apart.
// Components cannot mount here: the layers' pure hit / order functions are run, their paint and press order read from the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as CL from '../src/features/timeline/cut-lines.js';
import { rangeHitAt } from '../src/features/timeline/range-edit.js';

// each pair's test fails on its own (master has neither these exports nor lane-stack.js)
const { joinAt = () => assert.fail('no joinAt'), cutAt = () => assert.fail('no cutAt'), JOIN_MARK = 7 } = CL;
const LS = await import('../src/features/timeline/lane-stack.js').catch(() => ({}));
const { nearest = () => assert.fail('no nearest'), paintOrder = () => assert.fail('no paintOrder'), inward = () => assert.fail('no inward') } = LS;

const src = (f) => readFileSync(new URL('../src/features/' + f, import.meta.url), 'utf8');
const body = (s, name) => { const i = s.indexOf('function ' + name + '('); let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; if (s[k] === '}' && --d === 0) return s.slice(i, k + 1); } return ''; };
// the stroke window's layers, bottom-up (paint) = reversed for the press: timeline/stroke-overlay.js's z
const Z = Object.fromEntries([...src('timeline/stroke-overlay.js').matchAll(/z: (\d+), component: (\w+)/g)].map((m) => [m[2], +m[1]]));
const H = 180, X = (t) => t / 10, PAD = 10, Y0 = H - PAD;   // 10 ms a px; pos 0 at y 170 (lanes/geom.js PAD)
const noPoint = () => false, pointHere = (px, py) => (x, y) => Math.hypot(x - px, y - py) <= 8;

test('Join marker vs an Autorange end bar at a cut on pos 0 (the screenshot): the marker is painted and pressed under the band', () => {
  const mods = src('timeline/ModHandles.svelte'), cuts = src('timeline/CutLinesLane.svelte');
  assert.ok(Z.CutLinesLane < Z.RangeOverlay && Z.RangeOverlay < Z.ModHandles, JSON.stringify(Z));
  // the marker belongs to the cut layer (z 50) now: ModHandles (z 60, over the band) neither paints nor presses it
  assert.doesNotMatch(body(mods, 'paint'), /for \(const c of cuts\)/, 'ModHandles paints no Join marker');
  assert.doesNotMatch(body(mods, 'hit'), /cuts/, 'ModHandles presses no Join marker');
  assert.match(cuts, /joinAt\(joins, geom\.X, geom\.h, x, y, geom\.pointAt\)/, 'the cut layer presses it');
  // where the marker and the bar meet, both hit: the bar's layer is asked first, so the bar takes the press
  const cut = 12000, bar = { id: 'e0', part: 'end', x: X(cut) + inward(X(cut), X(cut + 8000), 0), y0: Y0 - 60, y1: Y0 + 6 };
  assert.equal(joinAt([cut], X, H, bar.x, Y0), cut, 'the marker is there too');
  assert.equal(rangeHitAt([bar], bar.x, Y0), bar, 'the bar is pressed (its layer before the marker)');
});

test('Join marker vs a point on the cut at pos 0: the point takes the press; the marker is an outline, so the point shows', () => {
  const cut = 20000;
  assert.equal(joinAt([cut], X, H, X(cut), Y0, pointHere(X(cut), Y0)), null, 'on the point: the point');
  assert.equal(joinAt([cut], X, H, X(cut), H - 3, pointHere(X(cut), Y0)), null, 'within the point\'s reach (8 px)');
  assert.equal(joinAt([cut], X, H, X(cut) + 5, H - 2 - JOIN_MARK, noPoint), cut, 'no point: the marker selects its Join');
  assert.equal(joinAt([cut], X, H, X(cut), H - 40, noPoint), null, 'only at the foot');
  const paint = src('timeline/CutLinesLane.svelte'), loop = paint.slice(paint.indexOf('for (const c of joins)'), paint.indexOf('ctx.globalAlpha = 1;\n    canvas.dataset'));
  assert.match(loop, /closePath\(\); ctx\.stroke\(\)/, 'stroked');
  assert.doesNotMatch(loop, /fill\(/, 'never filled');
});

test('cut line vs a point on the cut: the point takes the press, the line the rest of its height', () => {
  const starts = [0, 12000, 20000];
  assert.equal(cutAt(starts, X, X(20000), 60, pointHere(X(20000), 60)), -1, 'on the point');
  assert.equal(cutAt(starts, X, X(20000) + 2, 100, pointHere(X(20000), 60)), 2, 'elsewhere on the line: the cut');
  assert.equal(cutAt(starts, X, X(12000) - 3, 10), 1);
  assert.equal(cutAt(starts, X, X(12000) - 6, 10), -1, 'more than 4 px off');
  // the grip over a point: an outline (the point shows); the cut layer asks pointAt for its line and its marker
  assert.match(src('timeline/CutLinesLane.svelte'), /geom\.pointAt\?\.\(l\.x, H \/ 2\)\) \{ ctx\.strokeStyle/);
});

test('a piece\'s end bar vs the next piece\'s start bar at the same cut: set apart, each pressed on its own side', () => {
  const cut = 12000, a = X(cut) + inward(X(0), X(cut), 1), b = X(cut) + inward(X(cut), X(20000), 0);
  assert.ok(a < X(cut) && b > X(cut) && b - a >= 7, `a bar each: ${a} ${b}`);
  const e1 = { id: 'e1', part: 'end', x: a, y0: 20, y1: Y0 }, e0 = { id: 'e0', part: 'end', x: b, y0: 20, y1: Y0 };
  assert.equal(rangeHitAt([e1, e0], a, Y0), e1);
  assert.equal(rangeHitAt([e1, e0], b, Y0), e0);
  assert.equal(inward(100, 104, 0), 2, 'never past the middle of a narrow piece');
  assert.match(src('timeline/range-edit.js'), /\['t0', p\.t0, x0 \+ inward\(x0, x1, 0\)\], \['t1', p\.t1, x1 \+ inward\(x0, x1, 1\)\]/);
});

test('two handles of one layer on the same spot: the press takes the one painted on top, and the hot one is painted last', () => {
  const p = { id: 'p', x: 50, y: 50 }, q = { id: 'q', x: 50, y: 50 };
  assert.equal(nearest([p, q], 50, 50), q);
  assert.equal(nearest([p, { id: 'r', x: 58, y: 50 }], 55, 50).id, 'r', 'else the nearest');
  assert.deepEqual(paintOrder([p, q, { id: 'r' }], 'p').map((h) => h.id), ['q', 'r', 'p'], 'the hot one on top');
  assert.equal(paintOrder([p, q], null).map((h) => h.id).join(), 'p,q');
  assert.match(body(src('timeline/ModHandles.svelte'), 'paint'), /paintOrder\(handles, drag\?\.h\.id \?\? hot\)/);
  assert.match(body(src('timeline/RangeOverlay.svelte'), 'paint'), /paintOrder\(handles\.filter\(\(q\) => q\.part !== 'edge'\), cur\?\.id\)/, 'Range: the hot bar / key last');
  assert.match(body(src('timeline/ModHandles.svelte'), 'hit'), /pressed\(shown/, 'ModHandles: a throbbing pulse over an envelope dot, a knot pill over the pop pill: the nearest');
});

test('a point beside a modifier handle takes the press; the handle keeps its own glyph', () => {
  const pill = { id: 'hi', glyph: 'hpill', x: 369, y: 54 }, xy = (q) => [q.x, q.y], point = (x, y) => Math.hypot(x - 374, y - 42) <= 8;
  const at = (x, y, p) => LS.pressed([pill], x, y, xy, 14, p);
  assert.equal(at(374, 42, point), null, 'on the point, 13 px off the pill: the point');
  assert.equal(at(374, 42), pill, 'no point there: the pill is reached 14 px out');
  assert.equal(at(372, 50, () => true), pill, 'on the pill: the pill, a point under it or not');
  assert.match(body(src('timeline/ModHandles.svelte'), 'hit'), /geom\.pointAt/);
});

test('an Autorange handle over a point: the point takes the press; the handle is painted in full with a dark outline (paw-y9knm)', () => {
  const key = { id: 'k', part: 'key', x: 100, y: Y0 };
  assert.equal(rangeHitAt([key], 100, Y0, pointHere(100, Y0)), null);
  const p = body(src('timeline/RangeOverlay.svelte'), 'paint');
  assert.doesNotMatch(p, /pointAt|hollow/, 'never faded to an outline over a point');
  assert.match(p, /g\.strokeStyle = DARK; g\.fillStyle = /);
});

test('the lane\'s selection box handles and depth grips (painted over every layer) are asked before the layers', () => {
  const s = src('lanes/LaneView.svelte'), down = body(s, 'onDown'), top = body(s, 'topAt');
  assert.match(down, /if \(!ownTop\(x, y\)\) for \(const t of topsDesc\(\)\) if \(t\.down\?\.\(e, x, y\)\)/);
  assert.match(top, /ownTop\(x, y\)\) x = y = -1/, 'hover: the layers let go over them');
  assert.match(body(s, 'onDbl'), /if \(!ownTop\(x, y\)\) for \(const t of topsDesc\(\)\) if \(t\.dbl/);
  assert.match(s, /if \(dh\?\.grip\) return \{ kind: 'depth', which: dh\.which, grip: true \}/);
});

// paw-tx09c: a level-curve knot (the Track tab's claim layer, painted on the under canvas) is pressed through the claim layer, which
// LaneView asks last; the layers over it must yield to it as they do to a point, or a knot under a cut can never be grabbed
test('a level-curve knot under a cut line, a Join marker or an Autorange handle: the knot takes the press (the layers yield)', () => {
  const lane = src('lanes/LaneView.svelte'), track = src('tracking/TrackingLane.svelte');
  assert.match(lane, /pointAt: \(x, y\) => \(\(handlesShown \|\| selIdx\.length > 0\) && hitPoint\(doc, app\.view, w, h, x, y, 8\) >= 0\) \|\| \(elAt\(x, y\) < 0 && !!claim\?\.knotAt\?\.\(x, y\)\)/,
    'geom.pointAt asks the claim layer for a knot, only where no element of modes 2-4 beats it (onDown: elAt before claim.down)');
  assert.ok(body(lane, 'onDown').indexOf('elAt(x, y)') < body(lane, 'onDown').indexOf('claim.down'), 'an element takes the press before the claim layer');
  assert.match(track, /knotAt: \(x, y\) => !!pickRun && !!hitKnot\(x, y\)/, 'the claim layer answers with the knot its press would take');
  const cut = 12000, knot = pointHere(X(cut), 60), starts = [0, cut, 20000];
  assert.equal(cutAt(starts, X, X(cut), 60, knot), -1, 'on the knot: the cut lets go');
  assert.equal(cutAt(starts, X, X(cut), 120, knot), 1, 'the rest of the line: the cut');
  assert.equal(joinAt([cut], X, H, X(cut), Y0, pointHere(X(cut), Y0)), null, 'a knot at pos 0 on the Join marker');
  assert.equal(rangeHitAt([{ id: 'e0', part: 'end', x: 100, y0: 20, y1: Y0 }], 100, Y0, pointHere(100, Y0)), null, 'a knot on an Autorange end bar');
});

test('the depth bar (painted over the layers on the over canvas, as its grip) is asked before the layers', () => {
  const s = src('lanes/LaneView.svelte');
  assert.match(s, /const ownTop = \(x, y\) => \{ const k = hitAt\(x, y\); return k\.kind === 'handle' \|\| k\.kind === 'depth'; \}/);
  // the bar yields to a point (hitAt asks the points before it), so a point on the bar still goes on to the layers, which yield to it
  const hit = body(s, 'hitAt');
  assert.ok(hit.indexOf("kind: 'point'") < hit.indexOf("if (dh) return { kind: 'depth'"), hit);
});
