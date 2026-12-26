// Task 3.5: the Shots row's insets (cutaways, flush inside their shot) and the shot type chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotInsets, typeChip, insetAt, labelAt, labelParts, flowInstead, LABEL_X } from '../src/features/timeline/shot-insets.js';

const SHOTS = [
  { start_ms: 0, end_ms: 10000, type: 'povTop' },
  { start_ms: 10000, end_ms: 12000, cutaway: 'timing' },
];
const OPT = { view: { start: 0, span: 12000 }, w: 1200, h: 44 };

test('a cutaway is an inset over its whole shot, named by its mode; the camera is the chip\'s, never an inset', () => {
  const L = shotInsets(SHOTS, OPT);
  assert.deepEqual(L, [{ i: 1, id: 'cutaway:1', x0: 1000, x1: 1200, y0: 10, y1: 34, label: 'Tracked', t0: 10000, t1: 12000 }]);
  assert.equal(shotInsets([{ ...SHOTS[1], cutaway: 'scene' }], OPT)[0].label, 'Bridged');
  assert.equal(insetAt(L, 1100, 20).id, 'cutaway:1');
  assert.equal(insetAt(L, 1100, 5), null, 'above the inset: the shot');
  assert.equal(insetAt(L, 500, 20), null, 'beside it: the shot');
});

// a shot's label (ScenesLane): its start x is the shot's visible start + LABEL_X (4)
const lab = (ins, i, x0, numW) => { const r = labelAt(ins, i, Math.max(x0, 0) + LABEL_X, numW); return [r.lead?.id ?? null, r.numX, r.x, r.room]; };

test('labelAt: a cutaway over the label start holds the number (lead) and the rest of the label goes after it; one too narrow does not', () => {
  const L = shotInsets(SHOTS, OPT);
  assert.deepEqual(lab(L, 0, 0), [null, 4, 4, Infinity]);
  assert.deepEqual(lab(L, 1, 1000), ['cutaway:1', 1004, 1203, Infinity]);
  const off = shotInsets([{ start_ms: 0, end_ms: 12000, cutaway: 'scene' }], { ...OPT, view: { start: 7000, span: 5000 } });
  assert.equal(lab(off, 0, -1680)[0], 'cutaway:0', 'a shot that starts off the left edge: its label is at x 4');
  const thin = shotInsets([{ start_ms: 0, end_ms: 250, cutaway: 'scene' }], OPT);
  assert.deepEqual([lab(thin, 0, 0, 30)[0], lab(thin, 0, 0, 12)[0]], [null, 'cutaway:0'], '25 px cannot hold a 30 px number');
});

test('labelParts: a lead shot keeps its kind word, chain and "?" (their hits and tips) after the inset', () => {
  assert.deepEqual(labelParts({ kind: true, chain: true, unconfirmed: true }), ['number', 'chip', 'kind', 'chain', '?']);
  assert.deepEqual(labelParts({ lead: true, kind: true, chain: true, unconfirmed: true }), ['kind', 'chain', '?'], 'the number and chip are on the lead inset');
  assert.deepEqual(labelParts({ lead: true, chain: true }), ['chain'], 'a lead shot with a loop link still draws (and records) its chain');
  assert.deepEqual(labelParts({ cut: true, kind: true, chain: true }), ['number', 'chain'], 'a cutaway: its inset says the kind and is its chip');
});

test('typeChip: POV carries the character name from the roster; with no type, the detected camera in muted ink (set: false)', () => {
  const names = { c1: 'Bottom', c2: 'Top' };
  assert.deepEqual(typeChip({ type: 'povBottom' }, names), { icon: 'shot-pov', label: 'POV · Bottom', set: true });
  assert.deepEqual(typeChip({ type: 'povTop' }, { c1: 'Actor', c2: 'Top' }), { icon: 'shot-pov', label: 'POV · Top', set: true });
  assert.deepEqual(typeChip({ type: 'static' }, names), { icon: 'shot-static', label: 'Static', set: true }, 'Static is stored');
  assert.deepEqual(typeChip({ type: 'reciprocal' }, names), { icon: 'shot-reciprocal', label: 'Rides the stroke', set: true });
  const det = (kind, more = {}) => ({ start_ms: 0, end_ms: 1000, camera: [{ kind, t0: 0, t1: 900 }], ...more });
  assert.deepEqual(typeChip(det('pov'), names), { icon: 'shot-pov', label: 'POV · Top', set: false }, 'a detected POV: the top view (povAngle is only ever bottom by type)');
  assert.deepEqual(typeChip(det('reciprocal'), names), { icon: 'shot-reciprocal', label: 'Rides the stroke', set: false });
  const cm = { icon: 'cam-move', label: 'Moving', set: false };
  for (const k of ['handheld', 'pan', 'zoom']) assert.deepEqual(typeChip(det(k), names), cm, `a detected ${k}: Track removes the camera`);
  assert.deepEqual(typeChip({ type: 'moving' }, names), { ...cm, set: true });
  assert.deepEqual(typeChip(det('orbit'), names), { icon: 'cam-turntable', label: 'Turntable', set: false });
  assert.deepEqual(typeChip({}, names), { icon: 'shot-static', label: 'Static', set: false }, 'nothing set or detected');
  assert.deepEqual(typeChip(det('pov', { type: 'static' }), names), { icon: 'shot-static', label: 'Static', set: true }, 'a set type wins over Detect');
});



test('the Shots legend names the six camera types, none of the old ones', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/features/timeline/ScenesLane.svelte', import.meta.url), 'utf8');
  for (const old of ['Handheld', 'Sway', 'Defocus', 'Pan, Zoom', 'Camera move']) assert.ok(!src.includes(old), old);
  const legend = src.slice(src.indexOf('<div class="legend">'), src.indexOf('</Popover>'));
  for (const now of ['Static', 'POV', 'Rides the stroke', 'Moving', 'Turntable']) assert.ok(legend.includes(now), now);
});


test('paw-2lp7.10: a cutaway too short for its word draws the flow glyph, when the glyph fits', () => {
  assert.equal(flowInstead(40, 30, 10), true);
  assert.equal(flowInstead(40, 40, 10), false, 'the word fits: the word');
  assert.equal(flowInstead(40, 9, 10), false, 'no room for the glyph either');
});
