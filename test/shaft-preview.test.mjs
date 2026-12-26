// The shaft on the video (src/features/tracking/shaft-overlay.js): its geometry as pure helpers, and drawShaft on a recording
// canvas stub. Synthetic shafts only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PREVIEW, HAND, fullLength, previewGeom, scaleAt, scaleTicks, posOnScale, gaugeText, scriptText, tongueText, sizeText, END_R, shaftShape, drawShaft, handleAt, snapAngle, profileAt, dragPatch, liveShaft } from '../src/features/tracking/shaft-overlay.js';
import { SHAFT_FORM, shaftPrior, withShaftRatio } from '../src/features/tracking/cards.js';

const A = 16 / 9, CW = 1280, CH = 720, E = { map: (x, y) => [x * CW, y * CH], w: CW, h: CH };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const close2 = (p, q, eps = 1e-9) => near(p[0], q[0], eps) && near(p[1], q[1], eps);

function stub() {
  const log = { alpha: [], dash: [], strokes: [], fills: [], text: [] };
  const ctx = {
    _a: 1, set globalAlpha(v) { this._a = v; log.alpha.push(v); }, get globalAlpha() { return this._a; },
    strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', textBaseline: '', lineCap: '',
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() { log.fills.push(this.fillStyle); }, clip() {}, fillRect() {}, strokeRect() {}, fillText(s) { log.text.push(s); },
    stroke() { log.strokes.push({ style: this.strokeStyle, alpha: this._a }); }, ellipse() {},
    setLineDash(d) { log.dash.push(d.join(',')); }, measureText: (s) => ({ width: 6 * s.length }),
  };
  return { ctx, log };
}
// a shaft at (x, y) pointing along angle ang (square units), visible length vis, full length full (frame heights)
function shaft(x, y, ang = -0.6, vis = 0.12, { state = 'seen' } = {}) {
  const u = [Math.cos(ang), Math.sin(ang)], base = [x, y];
  return { name: 'c1_penis', base, entry: [x + (vis * u[0]) / A, y + vis * u[1]], u, w: 0.04, in: 0.4, conf: 0.9, knot: null, state };
}

test('full length: the skeleton rest, else the rail, else the longest seen, else the visible length; never under the visible', () => {
  assert.deepEqual(fullLength({ rest: 0.3, rail: 0.25, seen: 0.2, vis: 0.1 }), { L: 0.3, from: 'skeleton' });
  assert.deepEqual(fullLength({ rest: NaN, rail: 0.25, seen: 0.2, vis: 0.1 }), { L: 0.25, from: 'rail' });
  assert.deepEqual(fullLength({ rail: NaN, seen: 0.2, vis: 0.1 }), { L: 0.2, from: 'scene' });
  assert.deepEqual(fullLength({ vis: 0.1 }), { L: 0.1, from: 'visible' });
  assert.equal(fullLength({ rest: 0.05, vis: 0.1 }).L, 0.1, 'a rest shorter than what is seen');
});

test('the tip: the full length from the base along the shaft; without a rail the scale runs base (pos 0) .. tip (pos 100)', () => {
  const s = shaft(0.4, 0.6), g = previewGeom(s, 0.3, null, A);
  const d = [(g.tip[0] - s.base[0]) * A, g.tip[1] - s.base[1]];
  assert.ok(near(Math.hypot(...d), 0.3), `length ${Math.hypot(...d)}`);
  assert.ok(near(Math.atan2(d[1], d[0]), -0.6), 'along the shaft');
  assert.deepEqual(g.D, s.base); assert.deepEqual(g.O, g.tip);
  const noU = { ...s, u: undefined };
  assert.ok(close2(previewGeom(noU, 0.3, null, A).tip, g.tip), 'the axis from base -> entry when u is missing');
  assert.ok(close2(previewGeom(s, 0.05, null, A).tip, s.entry), 'never shorter than the visible part');
  const sc = { D: [0.41, 0.59], O: [0.5, 0.45] };
  assert.equal(previewGeom(s, 0.3, sc, A).D, sc.D, 'a rail is the scale');
});

test('the scale: three marks, 0 / 50 / 100; script positions on it in both conventions', () => {
  const g = { D: [0.2, 0.8], O: [0.6, 0.4] }, T = scaleTicks(g);
  assert.deepEqual(T.map((t) => t.p), [0, 50, 100]);
  assert.ok(close2(scaleAt(g, 0), g.D)); assert.ok(close2(scaleAt(g, 100), g.O)); assert.ok(close2(scaleAt(g, 50), [0.4, 0.6]));
  assert.ok(close2(scaleAt(g, 0, true), g.O)); assert.ok(close2(scaleAt(g, 100, true), g.D));
  for (const flip of [false, true]) for (const p of [0, 25, 50, 100]) assert.ok(near(posOnScale(g, scaleAt(g, p, flip), A, flip), p, 1e-6), `round trip ${p} flip ${flip}`);
});

test('the tracking label: inside the canvas for a shaft near each picture edge', () => {
  const at = { left: [0.02, 0.5, Math.PI], right: [0.98, 0.5, 0], top: [0.5, 0.03, -Math.PI / 2], bottom: [0.5, 0.97, Math.PI / 2], corner: [0.98, 0.02, -0.6] };
  for (const [k, [x, y, ang]] of Object.entries(at)) {
    const { ctx } = stub(), r = drawShaft(ctx, E, { ...shaft(x, y, ang), name: `edge_${k}` }, { color: 'c', ink: 'i', back: 'b', aspect: A, full: 0.3 });
    assert.ok(r && r.w > 0 && r.h > 0, k);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= CW && r.y + r.h <= CH, `${k}: ${JSON.stringify({ x: r.x, y: r.y, w: r.w, h: r.h })}`);
  }
});

test('three kinds of mark, each labeled: "tracked NN" at the entry bar, "script NN" at the diamond in the lane color; a warning line past TOL', () => {
  const s = shaft(0.5, 0.5, -0.6, 0.12), full = 0.3, g = previewGeom(s, full, null, A), pm = posOnScale(g, s.entry, A);
  const run = (p) => { const { ctx, log } = stub(); drawShaft(ctx, E, s, { color: 'c', ink: 'i', back: 'b', warn: 'w', aspect: A, full, script: p == null ? null : { p, color: 'sc' } }); return log; };
  const none = run(null);
  assert.deepEqual(none.text.filter((x) => /tracked|script/.test(x)), [`tracked ${Math.round(pm)}`]);
  assert.equal(none.fills.filter((x) => x === 'sc').length, 0);
  const agree = run(pm), apart = run(Math.min(100, pm + PREVIEW.TOL + 20));
  assert.ok(agree.text.includes(`script ${Math.round(pm)}`) && agree.text.includes(`tracked ${Math.round(pm)}`));
  assert.equal(agree.fills.filter((x) => x === 'sc').length, 1, 'one diamond');
  assert.equal(agree.strokes.filter((x) => x.style === 'w').length, 0, 'no gap line within TOL');
  assert.equal(apart.strokes.filter((x) => x.style === 'w').length, 1, 'the gap line in the warning color');
  assert.equal(gaugeText({ in: 0.38, knot: 1, state: 'held' }, 62), 'tracked 62 · held · knot in');
  assert.equal(scriptText(6.4), 'script 6');
});

test('held / unsure: the entry bar dashed and the label says so; seen: solid', () => {
  const run = (state) => { const { ctx, log } = stub(); drawShaft(ctx, E, shaft(0.5, 0.5, -0.6, 0.12, { state }), { color: 'c', ink: 'i', back: 'b', aspect: A, full: 0.3 }); return log; };
  assert.ok(run('held').text.some((x) => x.endsWith('· held')) && run('low').text.some((x) => x.endsWith('· unsure')));
  assert.ok(run('held').dash.includes('3,2'), 'the entry dashed');
  assert.ok(!run('seen').dash.includes('3,2'));
});

test('handles: tip, base and side under the pointer, near the outline otherwise; the tip handle sits on the ghost tip', () => {
  const s = shaft(0.4, 0.5, 0, 0.1), { ctx } = stub(), r = drawShaft(ctx, E, s, { color: 'c', ink: 'i', back: 'b', aspect: A, full: 0.25 });
  const [tx, ty] = r.handles.tip, [bx, by] = r.handles.base;
  assert.ok(tx > s.entry[0] * CW + 20, 'the tip past the entry: inside the partner');
  assert.equal(handleAt(r, tx + 3, ty), 'tip'); assert.equal(handleAt(r, bx, by + 2), 'base');
  assert.equal(handleAt(r, ...r.handles.side), 'side');
  assert.equal(handleAt(r, (tx + bx) / 2, ty - 30), 'near');
  assert.equal(handleAt(r, 5, 5), null);
  assert.ok(Math.abs(snapAngle(-1.5) + Math.PI / 2) < 1e-9 && Math.abs(snapAngle(0.7) - Math.PI / 4) < 1e-9);
});

test('the profile: parallel when no type; a canine knot, an equine flare, a taper; the base flares into the balls', () => {
  assert.equal(profileAt(0.5, null), 1);
  assert.ok(profileAt(0, null) > 1.2);
  assert.ok(profileAt(0.16, SHAFT_FORM.canine) > 1.5);
  assert.ok(profileAt(0.99, SHAFT_FORM.equine) > 1.25 && Math.abs(profileAt(0.5, SHAFT_FORM.equine) - 1) < 1e-9);
  assert.ok(profileAt(1, SHAFT_FORM.tapered) < 0.55);
});

test('the prior bounds the full length and fills it in; the stored ratio on a card is reused on another shot of the same entity', () => {
  assert.equal(fullLength({ vis: 0.1, prior: 0.4 }).L, 0.4);
  assert.equal(fullLength({ rail: 0.9, vis: 0.1, prior: 0.4 }).L, 0.4 * PREVIEW.BOUND);
  assert.equal(fullLength({ rail: 0.45, vis: 0.1, prior: 0.4 }).L, 0.45);
  const card = withShaftRatio({ shaft: 'equine' }, 8, 5);
  // shot 1: width 0.05 -> L 0.4; shot 2 (zoomed in, width 0.08): the same toy's ratio, not the type's
  assert.ok(Math.abs(shaftPrior(card, 0.05).L - 0.4) < 1e-9 && shaftPrior(card, 0.08).from === 'card');
  assert.ok(Math.abs(shaftPrior(card, 0.08).L - 0.64) < 1e-9);
  assert.ok(Math.abs(shaftPrior({ shaft: 'equine' }, 0.05).L - 0.35) < 1e-9 && shaftPrior({ shaft: 'equine' }, 0.05).from === 'type');
  assert.equal(shaftPrior({ shaft: 'other' }, 0.05), null, 'other: no prior');
  assert.equal(shaftPrior({}, 0.05), null, 'unset: no prior');
});

// ---- the drag (paw-wc45): immediate, from the press, no jumps; a hand-set length is never sprung back ----
const dragOf = (s, full, kind = 'tip') => {
  const { ctx } = stub(), o = { color: 'c', ink: 'i', back: 'b', aspect: A, full };
  const r = drawShaft(ctx, E, s, o), unmap = (x, y) => [x / CW, y / CH];
  return { r, d: { kind, p0: { x: r.handles[kind][0] + 7, y: r.handles[kind][1] - 5 }, h0: r.handles[kind], E: { ...E, unmap }, sh: s, f0: {}, rel: 1, aspect: A, scale: null, full } };
};
const angOf = (u) => (Math.atan2(u[1], u[0]) * 180) / Math.PI;

test('a press that does not move changes nothing (the grab offset is kept: no jump to the pointer)', () => {
  const s = shaft(0.4, 0.5, -0.3, 0.12), { d } = dragOf(s, 0.3), { patch } = dragPatch(d, d.p0);
  assert.ok(Math.abs(patch.L - 0.3) < 1e-6 && patch.da === undefined && patch.a === undefined, JSON.stringify(patch));
});

test('two handles: the length ring changes only the length (the tip on the pointer\'s projection), the angle grip only the angle (exactly)', () => {
  const s = shaft(0.4, 0.5, 0, 0.12), { d } = dragOf(s, 0.3);
  const off = dragPatch(d, { x: d.p0.x + 60, y: d.p0.y + 40 });
  assert.deepEqual(Object.keys(off.patch), ['L'], 'length only, even dragged off the axis');
  const live = liveShaft(s, {}, off.patch, d), tip = previewGeom(live.sh, live.full, null, A).tip;
  assert.ok(Math.abs(tip[0] * CW - (d.h0[0] + 60)) < 1e-6 && Math.abs(live.sh.u[1]) < 1e-12, 'the tip level with the pointer along the axis, the axis unturned');
  const { r } = dragOf(s, 0.3), da = { ...d, kind: 'angle', h0: r.handles.angle, p0: { x: r.handles.angle[0], y: r.handles.angle[1] } }, c = [s.base[0] * CW, s.base[1] * CH];
  for (const deg of [-30, -2, 0.5, 3, 17]) {
    const R = Math.hypot(r.handles.angle[0] - c[0], r.handles.angle[1] - c[1]), q = { x: c[0] + R * Math.cos((deg * Math.PI) / 180), y: c[1] + R * Math.sin((deg * Math.PI) / 180) };
    const pa = dragPatch(da, q).patch;
    assert.ok(!('L' in pa), 'never the length');
    assert.ok(Math.abs(angOf(liveShaft(s, {}, pa, d).sh.u) - deg) < 1e-6, `the axis at ${deg} deg follows the pointer exactly`);
  }
});

test('the angle grip: past the tip, never over the length ring; past the base when the tip side leaves the video; the nearer handle wins', () => {
  for (const vis of [0.03, 0.08, 0.2]) {
    const { r } = dragOf(shaft(0.4, 0.5, 0, vis), vis * 1.5), d = Math.hypot(r.handles.angle[0] - r.handles.tip[0], r.handles.angle[1] - r.handles.tip[1]);
    assert.ok(d > 2 * PREVIEW.HANDLE, `apart at visible ${vis}: ${d.toFixed(1)} px`);
    assert.equal(handleAt(r, ...r.handles.angle), 'angle'); assert.equal(handleAt(r, ...r.handles.tip), 'tip');
  }
  const edge = dragOf(shaft(0.85, 0.5, 0, 0.12), 0.3).r;
  assert.ok(edge.handles.anglePast && edge.handles.angle[0] < edge.handles.base[0], 'mirrored past the base');
});

test('Ctrl pressed or released mid-drag: each move is computed from the press, so releasing it lands where no snap would have', () => {
  const s = shaft(0.4, 0.5, -0.2, 0.12), { d } = dragOf(s, 0.3, 'angle'), q = { x: d.p0.x + 30, y: d.p0.y - 50 };
  const plain = dragPatch(d, q), snapped = dragPatch(d, q, { snap: true }), again = dragPatch(d, q);
  assert.ok(Number.isFinite(snapped.patch.a) && snapped.snap != null);
  assert.deepEqual(again, plain);
});

test('"it goes back to a shorter length": a hand-set length 2.5 x the prior holds in every consumer', async () => {
  const { deriveClean } = await import('../src/lib/rederive.js');
  const { fixAt } = await import('../src/lib/shaft-fix.js');
  const prior = 0.3, hand = 2.5 * prior;
  assert.equal(fullLength({ hand, prior, rest: prior, rail: hand, vis: 0.1 }).L, hand, 'the prior and the skeleton never clamp it');
  assert.equal(fullLength({ hand: 99, vis: 0.1 }).L, HAND.MAX); assert.equal(fullLength({ hand: 0.001 }).L, HAND.MIN);
  const back = deriveClean(JSON.parse(JSON.stringify(deriveClean({ shaft: { fix: [{ t: 500, L: hand }] } }))));
  assert.equal(fixAt(back.shaft.fix, 2000).L, hand, 'the stored key, after a reload, holds over the shot');
  const s = shaft(0.4, 0.5, 0, 0.12), { d } = dragOf(s, prior);
  assert.ok(Math.abs(liveShaft(s, {}, { L: hand }, d).full - hand) < 1e-12, 'the drag shows it');
});

// vNEXT: a tongue on the shaft is the tracked mark, labeled "tongue NN" (its place on the drawn scale), dashed while lifted; no entry label
test('a tongue on the shaft: its contact is the tracked mark, "tongue NN", dashed and "lifted" off the shaft', () => {
  const s0 = shaft(0.5, 0.5, -0.6, 0.12), full = 0.3, g = previewGeom(s0, full, null, A), q = scaleAt(g, 40);
  const run = (contact) => { const { ctx, log } = stub(); drawShaft(ctx, E, { ...s0, tongue: { at: q, contact } }, { color: 'c', ink: 'i', back: 'b', aspect: A, full }); return log; };
  const on = run(true), off = run(false);
  assert.ok(on.text.includes('tongue 40') && !on.text.some((x) => /^tracked/.test(x)), JSON.stringify(on.text));
  assert.ok(off.text.includes('tongue 40 · lifted') && off.dash.includes('3,2') && !on.dash.includes('3,2'));
  assert.equal(tongueText(NaN), 'tongue --');
});

// end-on: no side-view shape (it would be a wedge), a ring at the root with what is read; no handles
test('end-on: a ring at the root labeled "size NN" ("held" when nothing is read), no shape, no handles, a small keep-off outline', () => {
  const s0 = { ...shaft(0.5, 0.5, -0.6, 0.05), endOn: true }, run = (size) => { const { ctx, log } = stub(); const r = drawShaft(ctx, E, s0, { color: 'c', ink: 'i', back: 'b', aspect: A, full: 0.3, size }); return { r, log }; };
  const a = run(104.4), b = run(NaN);
  assert.deepEqual(a.log.text, ['size 104']); assert.deepEqual(b.log.text, ['held']);
  assert.equal(a.r.handles, null); assert.equal(handleAt(a.r, ...E.map(...s0.base)), null);
  const B = E.map(...s0.base), far = Math.max(...shaftShape(E, s0, { aspect: A, full: 0.3 }).outline.map(([x, y]) => Math.hypot(x - B[0], y - B[1])));
  assert.ok(far <= END_R * 1.6 + 1e-9, `the outline stays at the ring: ${far}`);
  assert.equal(sizeText(97.6), 'size 98');
});
