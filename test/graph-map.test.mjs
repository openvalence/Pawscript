// lib/graph nodes/map.js and mask.js: every map node on synthetic grids, today's rule as the default chain, sources, recipe,
// serialization. Synthetic heat only (made in code here).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeMap, rangeMap, levels, gainMap, smooth, threshold, components, islands, rankIslands, morph, fillHoles, combine, resize, upscale,
  createMaskCatalog,
} from '../src/lib/graph/nodes/map.js';
import { makeMaskSources, defaultChain, runChain, chainOutput, proposalsOf, toRecipe, layerMap } from '../src/lib/graph/mask.js';
import { MASK_KEEP, maskPreset } from '../src/lib/graph/presets.js';
import { checkValue, typeOfValue, compat, summarize, bytesOf } from '../src/lib/graph/types.js';
import { setParams, setNodeProps, emptyGraph, applyPreset } from '../src/lib/graph/model.js';
import { serializeGraphs, parseGraphs, stringifyGraphFile, parseGraph } from '../src/lib/graph/serialize.js';

const M = (w, h, vals, cell = 1) => ({ w, h, v: Float32Array.from(vals), cell });
const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const freeze = (m) => { Object.freeze(m); return m; };
const reg = createMaskCatalog();

// a synthetic seed_heat layer: soft cones of (cx, cy, radius, peak), 0..255 per cell
function layer(w, h, cones) {
  const map = new Array(w * h).fill(0);
  for (const [cx, cy, r, pk] of cones) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d < r) map[y * w + x] = Math.max(map[y * w + x], Math.round(255 * pk * (1 - d / r)));
  }
  return { w, h, map };
}

test('map type: checked, recognized, summarized, sized; it feeds only maps', () => {
  const m = makeMap(3, 2, 0.5);
  assert.equal(checkValue('map', m), '');
  assert.match(checkValue('map', { w: 3, h: 2, v: new Float32Array(5) }), /w × h/);
  assert.equal(typeOfValue(m), 'map');
  assert.equal(typeOfValue({ i0: 0, dt: 20, v: new Float32Array(2) }), 'signal');
  assert.equal(summarize('map', m), '3×2 · 0.5–0.5 · 100% on');
  assert.equal(bytesOf('map', m), 4 * 6 + 32);
  assert.deepEqual(compat('map', 'map'), { ok: true });
  for (const t of ['script', 'signal', 'spans', 'number']) { assert.equal(compat('map', t).ok, false); assert.equal(compat(t, 'map').ok, false); }
});

test('Range: min..max to 0..1; percentiles; a flat map is returned unchanged', () => {
  const m = freeze(M(4, 1, [0.2, 0.4, 0.6, 0.8]));
  const r = rangeMap(m);
  [0, 1 / 3, 2 / 3, 1].forEach((x, i) => near(r.v[i], x));
  const p = rangeMap(M(5, 1, [0, 0.25, 0.5, 0.75, 1]), { low: 25, high: 75 });
  [0, 0, 0.5, 1, 1].forEach((x, i) => near(p.v[i], x));
  assert.deepEqual([...rangeMap(M(3, 1, [0.7, 0.7, 0.7])).v].map((x) => +x.toFixed(4)), [0.7, 0.7, 0.7]);
  assert.deepEqual([...rangeMap(M(2, 1, [0, 0])).v], [0, 0]);
  assert.deepEqual([...m.v].map((x) => +x.toFixed(2)), [0.2, 0.4, 0.6, 0.8], 'input untouched');
});

test('Trim (levels): under low 0, over high 1, gamma bends the middle; a step when high <= low', () => {
  const m = M(5, 1, [0.1, 0.2, 0.5, 0.8, 0.9]);
  const t = levels(m, { inLow: 0.2, inHigh: 0.8 });
  [0, 0, 0.5, 1, 1].forEach((x, i) => near(t.v[i], x));
  near(levels(m, { inLow: 0.2, inHigh: 0.8, gamma: 2 }).v[2], Math.sqrt(0.5));
  assert.deepEqual([...levels(m, { inLow: 0.5, inHigh: 0.5 }).v], [0, 0, 1, 1, 1]);
});

test('Gain: multiply and offset, clamped', () => {
  const g = gainMap(M(3, 1, [0.1, 0.4, 0.9]), { gain: 2, offset: -0.1 });
  [0.1, 0.7, 1].forEach((x, i) => near(g.v[i], x));
});

test('Smooth: a 3 x 3 box on an impulse, mix half and half, a flat map stays flat', () => {
  const imp = new Array(25).fill(0); imp[12] = 1;
  const b = smooth(M(5, 5, imp), { kind: 'box', radius: 1 });
  near(b.v[12], 1 / 9); near(b.v[6], 1 / 9); assert.equal(b.v[0], 0);
  near(smooth(M(5, 5, imp), { kind: 'box', radius: 1, mix: 0.5 }).v[12], 0.5 + 0.5 / 9);
  for (const x of smooth(makeMap(6, 4, 0.3), { kind: 'gaussian', radius: 1.5 }).v) near(x, 0.3);
  assert.deepEqual([...smooth(M(2, 1, [0.2, 0.9]), { radius: 0 }).v].map((x) => +x.toFixed(2)), [0.2, 0.9]);
});

test('Threshold: plain, and hysteresis growth from the seeds through the low cells (8-connected) only', () => {
  //  0.9 0.6 0.6 0   0.6
  //  0   0   0.6 0   0
  const m = M(5, 2, [0.9, 0.6, 0.6, 0, 0.6, 0, 0, 0.6, 0, 0]);
  assert.deepEqual([...threshold(m, { level: 0.5, low: 0.5 }).v], [1, 1, 1, 0, 1, 0, 0, 1, 0, 0]);
  assert.deepEqual([...threshold(m, { level: 0.8, low: 0.8 }).v], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...threshold(m, { level: 0.8, low: 0.5 }).v], [1, 1, 1, 0, 0, 0, 0, 1, 0, 0], 'the lone 0.6 at the right never joins a seed');
  const diag = M(3, 3, [0.9, 0, 0, 0, 0.6, 0, 0, 0, 0.6]);
  assert.deepEqual([...threshold(diag, { level: 0.8, low: 0.5 }).v], [1, 0, 0, 0, 1, 0, 0, 0, 1], 'diagonal steps grow');
});

test('Islands: 8-connected, best by peak x sqrt(area), specks dropped, ties in raster order', () => {
  // three islands: A (4 cells, heat 0.5), B (1 cell, heat 1), C (1 cell, heat 1)
  const mask = M(6, 3, [1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  const heat = M(6, 3, [0.5, 0.5, 0, 0, 1, 0, 0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(components(mask).length, 3);
  const r = rankIslands(mask, heat);
  assert.deepEqual(r.map((c) => c.first), [0, 4, 17], 'A 0.5 x 2 = 1 first, then B and C tie at 1 x 1: raster order');
  assert.deepEqual([...islands(mask, heat, { keep: 2 }).v], [1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(rankIslands(mask, heat, { measure: 'peak' }).map((c) => c.first), [4, 17, 0]);
  assert.deepEqual(rankIslands(mask, heat, { measure: 'area' }).map((c) => c.first), [0, 4, 17]);
  assert.deepEqual([...islands(mask, heat, { keep: 0, minArea: 2 }).v].filter(Boolean).length, 4, 'specks under 2 cells dropped, keep 0 = all');
  const big = { ...mask, cell: 4 };   // after an upscale of x2 each way: 4 px per heat cell
  assert.deepEqual(rankIslands(big, heat, { minArea: 1 }).map((c) => c.first), [0], 'min area counts heat cells');
  const diag = M(2, 2, [1, 0, 0, 1]);
  assert.equal(components(diag).length, 1, 'diagonal neighbors join');
});

test('Shrink / Grow and Fill holes', () => {
  const sq = new Array(25).fill(0);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) sq[y * 5 + x] = 1;
  const s = morph(M(5, 5, sq), { op: 'shrink', cells: 1 });
  assert.deepEqual([...s.v].map((x, i) => (x ? i : -1)).filter((i) => i >= 0), [12]);
  assert.equal([...morph(M(5, 5, sq), { op: 'grow', cells: 1 }).v].filter(Boolean).length, 25);
  const ring = [...sq]; ring[12] = 0;
  assert.equal(fillHoles(M(5, 5, ring)).v[12], 1);
  const open = [...ring]; open[13] = 0; open[14] = 0;   // the hole opens to the border
  assert.equal(fillHoles(M(5, 5, open)).v[12], 0);
});

test('Combine: min, max, multiply, subtract, inside; b resized to a', () => {
  const a = M(2, 1, [0.8, 0.3]), b = M(2, 1, [0.5, 0.6]);
  const v = (op, amount) => [...combine(a, b, { op, amount }).v].map((x) => +x.toFixed(3));
  assert.deepEqual(v('min'), [0.5, 0.3]);
  assert.deepEqual(v('max'), [0.8, 0.6]);
  assert.deepEqual(v('multiply'), [0.4, 0.18]);
  assert.deepEqual(v('subtract', 1), [0.3, 0]);
  assert.deepEqual(v('inside'), [0.8, 0.3]);
  assert.deepEqual([...combine(a, M(2, 1, [0.4, 1]), { op: 'inside' }).v].map((x) => +x.toFixed(2)), [0, 0.3]);
  assert.equal(combine(makeMap(4, 2, 0.5), makeMap(2, 1, 1), { op: 'multiply' }).v.length, 8);
});

test('Upscale: to the mask size, cell scales, soft 0 is plain bilinear, values stay 0..1', () => {
  const m = M(2, 1, [0, 1]);
  const u = upscale(m, { w: 8, h: 4 }, { soft: 0 });
  assert.equal(u.w, 8); assert.equal(u.h, 4); assert.equal(u.cell, 16);
  assert.equal(u.v[0], 0); assert.equal(u.v[7], 1);
  near(u.v[3], 0.375); near(u.v[4], 0.625);
  const s = upscale(m, { w: 80, h: 40 }, { soft: 0.4 });
  assert.ok([...s.v].every((x) => x >= 0 && x <= 1));
  assert.ok(s.v[39] > 0.4 && s.v[39] < 0.6, 'the soft edge is centered');
  assert.equal(resize(makeMap(3, 3, 0.25), 6, 6).v[20], 0.25);
});

// ---- today's rule, written out independently (seeder.py regions, minus the Python path's later steps) ----
function todayRule(l, size, keep) {
  const { w, h } = l, v = l.map.map((x) => x / 255), b = new Array(w * h).fill(0);
  const R = (i, n) => (i < 0 ? -i : i >= n ? 2 * n - 2 - i : i);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += v[R(y + dy, h) * w + R(x + dx, w)];
    b[y * w + x] = (s / 9) * 0.5 + v[y * w + x] * 0.5;
  }
  const up = upscale(M(w, h, b), size, { soft: 0.4 }), W = size.w, H = size.h, cell = (W / w) * (H / h);
  const seen = new Uint8Array(W * H), cand = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || up.v[i] < 0.5) continue;
    const q = [i]; seen[i] = 1;
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % W, y = Math.floor(q[k] / W);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * W + X;
        if (X >= 0 && Y >= 0 && X < W && Y < H && !seen[j] && up.v[j] >= 0.5) { seen[j] = 1; q.push(j); }
      }
    }
    if (q.length < cell) continue;
    const pk = Math.max(...q.map((j) => up.v[j]));
    cand.push({ q, s: pk * Math.sqrt(q.length / cell), pk });
  }
  return cand.sort((a, b2) => b2.s - a.s).slice(0, keep);
}

test("the default chain is today's rule: same islands, same scores, the per-part counts", () => {
  // Hydra's grid (43 heat cells on a 16:9 picture's long side): the grid the default chain's lengths are exact on
  const l = layer(43, 24, [[7, 7, 7, 1], [21.5, 7, 5.4, 0.95], [34, 7, 5.4, 0.9], [9, 18.5, 5.4, 0.92], [25, 18.5, 6.3, 0.88], [37.5, 18.5, 4.5, 0.97]]);
  const size = { w: 320, h: 180 };
  for (const part of ['torso', 'hand']) {
    const heat = { parts: { [part]: { ...l, score: 1 } }, tags: {} };
    const { program, result } = runChain(defaultChain(reg, part), reg, makeMaskSources({ heat, part, size }));
    assert.equal(result.diags.filter((d) => d.severity === 'error').length, 0);
    const got = proposalsOf(chainOutput(program, result)), want = todayRule(l, size, MASK_KEEP[part] ?? 2);
    assert.equal(todayRule(l, size, 99).length, 6, 'six islands to choose from');
    assert.equal(got.length, part === 'hand' ? 4 : 2);
    assert.equal(got.length, want.length);
    const key = (cells) => [...cells].sort((a, b) => a - b).join(',');
    assert.deepEqual(new Set(got.map((p) => key(p.a.reduce((acc, x, i) => (x ? [...acc, i] : acc), [])))), new Set(want.map((c) => key(c.q))));
    assert.deepEqual(got.map((p) => +p.score.toFixed(5)).sort(), want.map((c) => +c.pk.toFixed(5)).sort());
  }
  assert.equal(maskPreset('foot').nodes.find((n) => n.type === 'map.islands').params.keep, 4);
  assert.equal(maskPreset('penis').nodes.find((n) => n.type === 'map.islands').params.keep, 2);
});

test('sources: a part, a tag (with its probability), this part by default, body, painted, size; a missing layer is an error', () => {
  const heat = { parts: { torso: { ...layer(4, 2, [[1, 1, 2, 1]]), score: 0.9 }, hand: { ...layer(4, 2, [[3, 0, 2, 0.6]]), score: 0.6 } },
    tags: { balls: { ...layer(4, 2, [[2, 1, 1, 1]]), p: 0.12 } } };
  const s = makeMaskSources({ heat, part: 'torso', size: { w: 8, h: 4 }, painted: [{ name: 'c1_torso', part: 'torso', w: 2, h: 1, a: Float32Array.from([1, 0]) }] });
  assert.equal(s.get('heat', '').score, 0.9);
  assert.equal(s.get('heat', 'p:torso'), s.get('heat', ''), 'stable identity: cache keys hold');
  assert.equal(s.get('heat', 't:balls').score, 0.12);
  assert.equal(s.get('heat', 'p:nope'), undefined);
  near(s.get('body').v[3], Math.max(heat.parts.torso.map[3], heat.parts.hand.map[3]) / 255);
  assert.deepEqual([...s.get('painted', '').v], [1, 0]);
  assert.deepEqual(s.get('size'), { w: 8, h: 4 });
  assert.deepEqual(s.list('heat').map((x) => x.id), ['', 'p:torso', 'p:hand', 't:balls']);
  // a chain reading the tag and its probability
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: 't:balls' } }, { id: 'g', type: 'map.gain', x: 200, y: 0 }, { id: 'o', type: 'map.mask', x: 400, y: 0 }],
    links: [{ from: 'h', out: 'map', to: 'g', in: 'map' }, { from: 'h', out: 'score', to: 'g', in: 'p:gain' }, { from: 'g', out: 'map', to: 'o', in: 'mask' }] }).graph;
  const { program, result } = runChain(g, reg, s);
  const gid = g.nodes.find((n) => n.type === 'map.gain').id, hid = g.nodes.find((n) => n.type === 'src.heat').id;
  assert.equal(result.values.get(`${hid}:score`), 0.12);
  near(result.values.get(`${gid}:map`).v[5], Math.min(1, (heat.tags.balls.map[5] / 255) * 0.12));
  assert.ok(chainOutput(program, result));
  const bad = setParams(g, reg, hid, { layer: 'p:nope' });
  const r2 = runChain(bad, reg, s);
  assert.equal(r2.result.status.get(hid), 'error');
  assert.equal(chainOutput(r2.program, r2.result), null, 'a failed chain has no output');
  assert.equal(layerMap(heat.parts.torso), layerMap(heat.parts.torso));
});

test('recipe: evaluation order, sources named, the part and its source stored, a bypassed node resolved away', () => {
  let g = defaultChain(reg, 'thigh');
  const smoothId = g.nodes.find((n) => n.type === 'map.smooth').id;
  const r = toRecipe(g, reg, { part: 'thigh', source: { head: 'taggerine', tags: 'hydra' } });
  assert.equal(r.format, 'pawscript-mask-recipe'); assert.equal(r.part, 'thigh'); assert.deepEqual(r.source, { head: 'taggerine', tags: 'hydra' });
  assert.deepEqual(r.steps.map((s) => s.op), ['src.heat', 'map.smooth', 'map.upscale', 'map.threshold', 'map.islands', 'map.mask']);
  assert.equal(r.steps[0].params.layer, 'p:thigh');
  assert.equal(r.steps.find((s) => s.op === 'map.islands').params.keep, 4);
  assert.match(r.output, /\.mask$/);
  for (const s of r.steps) for (const ref of Object.values(s.inputs)) assert.ok(r.steps.some((t) => ref.startsWith(t.id + '.')), 'inputs name earlier steps');
  g = setNodeProps(g, smoothId, { muted: true });
  const m = toRecipe(g, reg, { part: 'thigh' });
  assert.ok(!m.steps.some((s) => s.op === 'map.smooth'));
  assert.equal(m.steps.find((s) => s.op === 'map.upscale').inputs.map, `${m.steps[0].id}.map`);
  assert.equal(JSON.parse(JSON.stringify(r)).steps.length, 6, 'plain JSON');
});

test('serialization: a chain round-trips through the graphs block and a .pawgraph file', () => {
  const g = { ...setParams(defaultChain(reg, 'torso'), reg, defaultChain(reg, 'torso').nodes[0].id, {}), part: 'torso' };
  const back = parseGraphs(JSON.parse(JSON.stringify(serializeGraphs([g]))), reg).graphs[0];
  assert.equal(back.part, 'torso');
  assert.deepEqual(back.nodes.map((n) => [n.type, n.params]), g.nodes.map((n) => [n.type, n.params]));
  assert.deepEqual(back.links.map((l) => [l.out, l.in]), g.links.map((l) => [l.out, l.in]));
  const f = parseGraph(JSON.parse(stringifyGraphFile(g)).graph, reg);
  assert.equal(f.graph.nodes.length, g.nodes.length);
  assert.equal(f.diags.length, 0);
});

// ---- other parts' results, the order, occlusion ----
import { bridge, behind } from '../src/lib/graph/nodes/map.js';
import { chainDeps, chainOrder, partResolver, partSource } from '../src/lib/graph/mask.js';

const grid = (rows) => M(rows[0].length, rows.length, rows.join('').split('').map((c) => (c === '#' ? 1 : 0)));
const cells = (m) => [...m.v].map((x, i) => (x >= 0.5 ? i : -1)).filter((i) => i >= 0);

test('order: a part after the parts its chain reads; a cycle is cut and named', () => {
  const deps = { torso: ['penis', 'thigh'], thigh: ['penis'], penis: [], tail: ['thigh'] };
  const { order, cycles } = chainOrder(['torso', 'tail', 'penis', 'thigh'], (p) => deps[p]);
  assert.deepEqual(order, ['penis', 'thigh', 'torso', 'tail']);
  assert.deepEqual(cycles, []);
  const c = chainOrder(['torso', 'penis'], (p) => ({ torso: ['penis'], penis: ['torso'] })[p]);
  assert.deepEqual(c.order, ['penis', 'torso']);
  assert.deepEqual(c.cycles, ['penis>torso']);
});

test('Bridge: two halves across a bar of the part in front join; across empty space they do not; holes under it fill', () => {
  const self = grid(['.####.', '.####.', '......', '.####.', '.####.']);
  const front = grid(['......', '......', '######', '......', '......']);
  const r = bridge(self, front, { gap: 1, add: 'report' });
  assert.deepEqual(cells(r.map), cells(self), 'report only: the visible mask as it was');
  assert.deepEqual(cells(r.occluded), [13, 14, 15, 16], 'the bar between the halves, inside their box');
  assert.equal(components(bridge(self, front, { gap: 1, add: 'add' }).map).length, 1, 'added: one island');
  const none = bridge(self, makeMap(6, 5, 0), { gap: 1 });
  assert.equal(cells(none.occluded).length, 0, 'nothing in front: no join');
  const side = bridge(grid(['##..##', '##..##', '......']), grid(['......', '......', '######']), { gap: 1 });
  assert.equal(cells(side.occluded).length, 0, 'both islands on the same side of the front island: no join');
  const holed = grid(['#####', '#...#', '#...#', '#####']);
  const cover = grid(['.....', '.###.', '.###.', '.....']);
  assert.deepEqual(cells(bridge(holed, cover, { gap: 0 }).occluded), [6, 7, 8, 11, 12, 13]);
  assert.equal(cells(bridge(holed, makeMap(5, 4, 0), { gap: 0 }).occluded).length, 0, 'a hole nothing covers stays a hole');
});

test('Behind: per island, the share of its edge touching the part in front', () => {
  const self = grid(['##....#', '##....#', '.......']);
  const front = grid(['..#....', '..#....', '.......']);
  const r = behind(self, front, { gap: 1 });
  near(r.map.v[0], 0.5); near(r.map.v[6], 0); near(r.top, 0.5);
  assert.equal(behind(makeMap(3, 3, 0), front, {}).top, 0);
});

test("Part result: a chain reads another part's result after it; a cycle falls back to that part's default chain", () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 }, penis: { ...layer(16, 9, [[12, 4, 3, 1]]), score: 1 } }, tags: {} };
  const args = { heat, size: { w: 64, h: 36 }, painted: [], parts: ['torso', 'penis'] };
  // torso: its default chain, plus a Part result of penis combined in (max) before the Mask
  let torso = defaultChain(reg, 'torso');
  torso = applyPreset(torso, reg, { nodes: [{ id: 'pr', type: 'src.part', x: 0, y: 400, params: { part: 'penis' } }, { id: 'c', type: 'map.combine', x: 300, y: 400, params: { op: 'max' } }], links: [{ from: 'pr', out: 'map', to: 'c', in: 'b' }] }).graph;
  const isl = torso.nodes.find((n) => n.type === 'map.islands').id, out = torso.nodes.find((n) => n.type === 'map.mask').id, comb = torso.nodes.find((n) => n.type === 'map.combine').id;
  torso = { ...torso, links: torso.links.filter((l) => !(l.to === out && l.in === 'mask')).concat([{ id: 'l1', from: isl, out: 'mask', to: comb, in: 'a' }, { id: 'l2', from: comb, out: 'map', to: out, in: 'mask' }]) };
  assert.deepEqual(chainDeps(torso), ['penis']);
  const chains = { torso, penis: defaultChain(reg, 'penis') }, memo = new Map();
  let runs = 0;
  const graphOf = (p) => { runs++; return chains[p]; };
  const resolve = partResolver(reg, graphOf, (p) => defaultChain(reg, p), args, memo);
  const t = resolve('torso'), p = resolve('penis');
  assert.equal(components(t.out.mask).length, 2, 'torso + the penis island');
  assert.equal(components(p.out.mask).length, 1);
  const again = partResolver(reg, graphOf, (q) => defaultChain(reg, q), args, memo)('torso');
  assert.equal(again, t, 'nothing changed: both parts reused');
  chains.torso = setParams(torso, reg, isl, { keep: 1 });
  const r2 = partResolver(reg, graphOf, (q) => defaultChain(reg, q), args, memo);
  r2('torso');
  assert.equal(memo.get('penis').r, p, 'editing torso never reruns penis');
  // a cycle: penis reads torso, torso reads penis
  let pc = defaultChain(reg, 'penis');
  pc = applyPreset(pc, reg, { nodes: [{ id: 'pt', type: 'src.part', x: 0, y: 400, params: { part: 'torso' } }], links: [] }).graph;
  const pr = pc.nodes.find((n) => n.type === 'src.part').id, po = pc.nodes.find((n) => n.type === 'map.mask').id;
  pc = { ...pc, links: pc.links.filter((l) => !(l.to === po && l.in === 'occluded')).concat([{ id: 'l3', from: pr, out: 'map', to: po, in: 'occluded' }]) };
  chains.penis = pc;
  const r3 = partResolver(reg, (q) => chains[q], (q) => defaultChain(reg, q), args, new Map());
  const tc = r3('torso');
  assert.ok(tc?.out, 'a cycle never hangs: torso has a result');
  const pd = r3('penis');
  assert.ok(pd.result.diags.some((d) => d.severity === 'warn' && /cycle/.test(d.message)), 'the read cut by the order (penis > torso) says cycle');
  assert.ok(!tc.result.diags.some((d) => /cycle/.test(d.message)), 'torso reads the real penis result');
  const r4 = partResolver(reg, (q) => chains[q], (q) => defaultChain(reg, q), args, new Map());
  assert.ok(r4('penis').result.diags.some((d) => /cycle/.test(d.message)), 'the same edge is cut whichever part is asked first');
  assert.equal(partSource(t.out.mask), partSource(t.out.mask), 'stable source objects');
  assert.equal(partSource(t.out.mask).count, 2);
});

test('the Mask keeps Occluded as information: each proposal carries the hidden cells near it', () => {
  const mask = grid(['##....', '##....', '......', '....##']), occ = grid(['......', '......', '##....', '......']);
  const ps = proposalsOf({ mask, occluded: occ });
  assert.equal(ps.length, 2);
  assert.ok(ps.every((p) => p.occluded && p.occluded[12] === 1), 'near both (8 cells reach on a tiny grid)');
  assert.equal(proposalsOf({ mask }).every((p) => !p.occluded), true);
});

// ---- SAM prompts (the node asks the sidecar's segment) ----
import { samPrompts, samPick, samMerge, spreadPoints } from '../src/lib/graph/nodes/map.js';

test('SAM prompts: spread-out strongest points, the island box, negatives from Avoid near it; per island or one for all', () => {
  const p = grid(['##........', '##........', '..........', '.......###', '.......###']);
  const ps = samPrompts(p, null, { mode: 'both', points: 2, per: 'island' });
  assert.equal(ps.length, 2);
  assert.deepEqual(ps[0].box, [0, 0, 0.2, 0.4]);
  assert.equal(ps[0].pos.length, 1, 'a 2 x 2 island cannot keep two points apart: one placed');
  assert.ok(ps[0].pos.every(([x, y]) => x < 0.2 && y < 0.4), 'points inside their island');
  assert.deepEqual(ps[1].box, [0.7, 0.6, 1, 1]);
  assert.equal(samPrompts(p, null, { per: 'all' }).length, 1);
  assert.deepEqual(samPrompts(p, null, { per: 'all' })[0].box, [0, 0, 1, 1]);
  assert.equal(samPrompts(p, null, { mode: 'box' })[0].pos.length, 0);
  assert.equal(samPrompts(p, null, { mode: 'points' })[0].box, null);
  const avoid = grid(['..#.......', '..........', '..........', '..........', '#.........']);
  const n = samPrompts(p, avoid, { negatives: 1 });
  assert.deepEqual(n[0].neg, [[0.25, 0.1]], 'the avoid cell near the first island');
  assert.equal(samPrompts(p, avoid, { negatives: 0 })[0].neg.length, 0);
  assert.deepEqual(samPrompts(makeMap(4, 4, 0), null, {}), [], 'nothing to ask');
  // a graded prompt: the strongest cell first
  const g = M(3, 1, [0.6, 1, 0.7]);
  assert.deepEqual(spreadPoints(g, [0, 1, 2], 1), [[1, 0]]);
});

test('SAM answers: which candidate is taken, and per-island answers merged at the prompt size', () => {
  const c = [{ score: 0.8, area: 0.2 }, { score: 0.95, area: 0.3 }, { score: 0.9, area: 0.05 }];
  assert.equal(samPick(c, 'best'), 1); assert.equal(samPick(c, 'smallest'), 2); assert.equal(samPick(c, 'largest'), 1); assert.equal(samPick([], 'best'), -1);
  const prompt = makeMap(4, 2, 0);
  const m = samMerge(prompt, [{ map: M(2, 1, [1, 0]), score: 0.8 }, null, { map: M(4, 2, [0, 0, 0, 1, 0, 0, 0, 1]), score: 0.6 }]);
  assert.equal(m.map.w, 4); near(m.score, 0.7);
  assert.equal(m.map.v[0], 1); assert.equal(m.map.v[3], 1);
});

test('the SAM node: the prompt passes with "SAM running" until the answer, then the answer; a recipe step marks the model', () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 } }, tags: {} };
  let g = defaultChain(reg, 'torso');
  g = applyPreset(g, reg, { nodes: [{ id: 's', type: 'map.sam', x: 1400, y: 300 }], links: [] }).graph;
  const sam = g.nodes.find((n) => n.type === 'map.sam').id, isl = g.nodes.find((n) => n.type === 'map.islands').id, out = g.nodes.find((n) => n.type === 'map.mask').id;
  g = { ...g, links: g.links.filter((l) => !(l.to === out && l.in === 'mask')).concat([{ id: 'a', from: isl, out: 'mask', to: sam, in: 'prompt' }, { id: 'b', from: sam, out: 'map', to: out, in: 'mask' }]) };
  let answer = null;
  const svc = { ask: () => (answer ? { answers: [answer] } : { pending: true }), keep() {} };
  const run = () => runChain(g, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 }, sam: { line: () => svc } }));
  const r1 = run();
  assert.ok(r1.result.diags.some((d) => d.node === sam && /SAM running/.test(d.message)));
  assert.equal(r1.result.values.get(`${sam}:map`), r1.result.values.get(`${isl}:mask`), 'the prompt passes');
  answer = { map: makeMap(64, 36, 1), score: 0.88 };
  const r2 = run();
  assert.equal(r2.result.values.get(`${sam}:score`), 0.88);
  assert.ok(cells(r2.result.values.get(`${sam}:map`)).length < 64 * 36, 'the leash keeps the answer near its prompt');
  g = setParams(g, reg, sam, { leash: 0 });
  assert.equal(cells(run().result.values.get(`${sam}:map`)).length, 64 * 36, 'leash 0: the whole answer');
  const noSam = runChain(g, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 } }));
  assert.ok(noSam.result.diags.some((d) => /not available/.test(d.message)), 'no SAM line: the reason, the prompt passes');
  const step = toRecipe(g, reg, { part: 'torso' }).steps.find((s) => s.op === 'map.sam');
  assert.equal(step.needs, 'sam2'); assert.ok(!('slot' in step.params), 'the node line is not a parameter of the recipe');
});

// ---- the edge as a shape ----
import { traceRings, fillRings, ringArea, smoothRing, simplifyRing, convexHull } from '../src/lib/graph/nodes/contour.js';
import { smoothEdge, wrap, simplifyEdge, closeOpen } from '../src/lib/graph/nodes/map.js';

const disc = (w, h, cx, cy, r) => M(w, h, Array.from({ length: w * h }, (_, i) => (Math.hypot((i % w) + 0.5 - cx, Math.floor(i / w) + 0.5 - cy) <= r ? 1 : 0)));

test('tracing: rings along the pixel borders fill back to the same cells; holes and diagonal touches', () => {
  const m = grid(['.....', '.###.', '.#.#.', '.###.', '#....']);
  const rings = traceRings(m);
  assert.equal(rings.length, 2, 'one outline (the corner cell touches diagonally: same outline) and one hole');
  assert.ok(rings.some((r) => ringArea(r) > 0) && rings.some((r) => ringArea(r) < 0), 'outline clockwise, hole the other way');
  assert.deepEqual([...fillRings(rings, 5, 5).v], [...m.v], 'exact round trip');
  const d = disc(40, 30, 20, 15, 9);
  assert.deepEqual([...fillRings(traceRings(d), 40, 30).v], [...d.v]);
});

test('Smooth edge: the staircase rounded, the area kept, corners kept on request', () => {
  const d = disc(60, 60, 30, 30, 18), a0 = cells(d).length;
  const s = smoothEdge({ ...d, cell: 16 }, { radius: 3 });
  assert.ok(Math.abs(cells(s).length - a0) / a0 < 0.03, 'area within 3 %');
  const sq = grid(Array.from({ length: 20 }, (_, y) => Array.from({ length: 20 }, (_, x) => (x >= 3 && x < 17 && y >= 3 && y < 17 ? '#' : '.')).join('')));
  const round = smoothEdge(sq, { radius: 3, corners: 0 }), keep = smoothEdge(sq, { radius: 3, corners: 1 });
  assert.equal(round.v[3 * 20 + 3], 0, 'the corner cell rounded off');
  assert.equal(keep.v[3 * 20 + 3], 1, 'corners: 1 keeps it');
  const noArea = smoothRing([[0, 0], [10, 0], [10, 10], [0, 10]], { radius: 3, keepArea: false });
  assert.ok(Math.abs(ringArea(noArea)) < 100, 'without keep area a blur shrinks the shape');
});

test('Wrap: 0 is the convex hull, 1 the outline, between bridges small notches and keeps big ones; holes on request', () => {
  const rows = Array.from({ length: 24 }, (_, y) => Array.from({ length: 30 }, (_, x) => {
    const inBody = x >= 2 && x < 28 && y >= 2 && y < 22, smallNotch = x >= 6 && x < 8 && y >= 2 && y < 8, bigNotch = x >= 14 && x < 24 && y >= 2 && y < 16;
    return inBody && !smallNotch && !bigNotch ? '#' : '.';
  }).join(''));
  const m = grid(rows), at = (x, y) => (r) => r.v[y * 30 + x];
  const hull = wrap(m, { tightness: 0 });
  assert.equal(at(18, 5)(hull), 1, 'the hull fills the big notch'); assert.equal(at(6, 3)(hull), 1);
  assert.deepEqual(cells(wrap(m, { tightness: 1 })), cells(m), 'tightness 1: the outline');
  const mid = wrap(m, { tightness: 0.6 });
  assert.equal(at(6, 3)(mid), 1, 'the 2-cell notch bridged'); assert.equal(at(18, 10)(mid), 0, 'the 10-cell notch kept');
  const ring = grid(['......', '.####.', '.#..#.', '.####.', '......']);
  assert.equal(wrap(ring, { tightness: 1, holes: 'fill' }).v[2 * 6 + 2], 1);
  assert.equal(wrap(ring, { tightness: 1, holes: 'keep' }).v[2 * 6 + 2], 0);
  const two = grid(['##...##', '##...##']);
  assert.equal(components(wrap(two, { tightness: 0 })).length, 2, 'islands never merge');
});

test('Simplify and Close / Open', () => {
  const d = disc(60, 60, 30, 30, 18);
  const r = traceRings(d)[0];
  assert.ok(simplifyRing(r, 2).length < r.length);
  assert.ok(Math.abs(cells(simplifyEdge(d, { tolerance: 1 })).length - cells(d).length) / cells(d).length < 0.05);
  const gapped = grid(['###.###', '###.###', '###.###']);
  assert.equal(components(closeOpen(gapped, { mode: 'close', cells: 1 })).length, 1, 'close bridges a 1-cell gap');
  const specky = grid(['#.....', '..###.', '..###.', '..###.']);
  assert.deepEqual(cells(closeOpen(specky, { mode: 'open', cells: 1 })), [8, 9, 10, 14, 15, 16, 20, 21, 22], 'open drops the speck');
  assert.equal(convexHull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2]]).length, 4);
});

test('edge nodes warn on the coarse heat grid; recipes note what a port needs', () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 } }, tags: {} };
  let g = defaultChain(reg, 'torso');
  g = applyPreset(g, reg, { nodes: [{ id: 'se', type: 'map.smooth_edge', x: 0, y: 400 }], links: [] }).graph;
  const se = g.nodes.find((n) => n.type === 'map.smooth_edge').id, hid = g.nodes.find((n) => n.type === 'src.heat').id, out = g.nodes.find((n) => n.type === 'map.mask').id;
  g = { ...g, links: g.links.filter((l) => !(l.to === out && l.in === 'mask')).concat([{ id: 'q1', from: hid, out: 'map', to: se, in: 'map' }, { id: 'q2', from: se, out: 'map', to: out, in: 'mask' }]) };
  const { result } = runChain(g, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 } }));
  assert.ok(result.diags.some((d) => d.node === se && /after Upscale/.test(d.message)));
  assert.match(toRecipe(g, reg, { part: 'torso' }).steps.find((s) => s.op === 'map.smooth_edge').port, /findContours/);
});

// ---- resolution independence ----
import { migrateUnits, HEAT_LONG } from '../src/lib/graph/mask.js';
import { perUnit, toCells } from '../src/lib/graph/nodes/map.js';

test('units: px at 1000 to cells of the map at hand; a nonzero length is never zero cells', () => {
  const hydra = makeMap(43, 24), fine = makeMap(86, 48);
  near(toCells(1000 / 43, hydra), 1); near(toCells(1000 / 43, fine), 2);
  assert.equal(toCells(3, hydra, true), 1, 'at least a cell'); assert.equal(toCells(0, hydra, true), 0);
  near(perUnit(makeMap(320, 180)), 0.32);
});

test('migration: a chain stored in cells gives the same result on its grid, and about the same shape on a 2x finer grid', () => {
  // an old chain (node tv 1, lengths in cells): heat -> smooth r 1 (heat grid) -> upscale 0.4 -> threshold -> islands min 1 -> shrink 2 (mask grid) -> mask
  const old = { v: 1, id: 'g1', name: 'old', part: 'torso', rate: 50, links: [], nodes: [
    { id: 'h', type: 'src.heat', tv: 1, x: 0, y: 0, params: { layer: '' } },
    { id: 's', type: 'map.smooth', tv: 1, x: 0, y: 0, params: { kind: 'box', radius: 1, mix: 0.5 } },
    { id: 'u', type: 'map.upscale', tv: 1, x: 0, y: 0, params: { soft: 0.4 } },
    { id: 't', type: 'map.threshold', tv: 1, x: 0, y: 0, params: { level: 0.5, low: 0.5 } },
    { id: 'i', type: 'map.islands', tv: 1, x: 0, y: 0, params: { keep: 2, measure: 'peakArea', minArea: 1 } },
    { id: 'm', type: 'map.morph', tv: 1, x: 0, y: 0, params: { op: 'shrink', cells: 2 } },
    { id: 'o', type: 'map.mask', tv: 1, x: 0, y: 0, params: {} }] };
  old.links = [['h', 'map', 's', 'map'], ['s', 'map', 'u', 'map'], ['u', 'map', 't', 'map'], ['t', 'map', 'i', 'mask'], ['u', 'map', 'i', 'heat'], ['i', 'mask', 'm', 'map'], ['m', 'map', 'o', 'mask']]
    .map(([from, out, to, inp], k) => ({ id: 'l' + k, from, out, to, in: inp }));
  const mg = migrateUnits(old);
  assert.equal(mg.nodes.find((n) => n.id === 's').params.radius, Math.round((1000 / HEAT_LONG.hydra) * 1e6) / 1e6, 'heat grid');
  assert.equal(mg.nodes.find((n) => n.id === 'm').params.cells, 6.25, 'below the Upscale: the mask grid');
  assert.equal(migrateUnits(mg), mg, 'once');
  const g = parseGraph(mg, reg).graph;
  const c = (v, k) => (v + 0.5) * k - 0.5;   // the same picture point at k x the cells
  const scene = (w, h, k) => layer(w, h, [[c(7, k), c(7, k), 6 * k, 1], [c(30, k), c(14, k), 6 * k, 0.9]]);
  const size = { w: 320, h: 180 }, run = (l) => { const r = runChain(g, reg, makeMaskSources({ heat: { parts: { torso: { ...l, score: 1 } }, tags: {} }, part: 'torso', size })); return chainOutput(r.program, r.result).mask; };
  // the old semantics, written out with the pure functions in cells
  const l1 = scene(43, 24, 1), base = M(43, 24, l1.map.map((x) => x / 255));
  const up = upscale(smooth(base, { kind: 'box', radius: 1, mix: 0.5 }), size, { soft: 0.4 });
  const want = morph(islands(threshold(up, { level: 0.5, low: 0.5 }), up, { keep: 2, measure: 'peakArea', minArea: 1 }), { op: 'shrink', cells: 2 });
  assert.deepEqual(cells(run(l1)), cells(want), 'identical on the grid it was tuned on');
  const a = run(l1), b = run(scene(86, 48, 2));
  let i = 0, u = 0;
  for (let k = 0; k < a.v.length; k++) { const p = a.v[k] >= 0.5, q = b.v[k] >= 0.5; if (p && q) i++; if (p || q) u++; }
  assert.ok(i / u > 0.85, `the same shape on a 2x finer grid (IoU ${(i / u).toFixed(2)})`);
});

test('a length too fine for the grid says so on the node; recipes name the unit', () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 } }, tags: {} };
  let g = defaultChain(reg, 'torso');
  const sm = g.nodes.find((n) => n.type === 'map.smooth').id;
  g = setParams(g, reg, sm, { radius: 10 });
  const { result } = runChain(g, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 } }));
  assert.ok(result.diags.some((d) => d.node === sm && /1 cell = 63 at this grid/.test(d.message)));
  const r = toRecipe(g, reg, { part: 'torso' });
  assert.equal(r.steps.find((s) => s.op === 'map.smooth').units.radius, 'px@1000');
  assert.equal(r.steps.find((s) => s.op === 'map.islands').units.minArea, 'px²@1000');
  assert.match(r.lengths, /px@1000/);
});

// ---- parts over each other: Exclusive, Avoid, Other parts ----
import { exclusive, avoid, maxFilter, isBinary } from '../src/lib/graph/nodes/map.js';

test('Exclusive: strongest, priority, score (tidy: the kept share), the contest margin, an allowed pair left alone', () => {
  const a = M(4, 1, [0.9, 0.6, 0.2, 0]), b = M(4, 1, [0.1, 0.7, 0.8, 0.5]);
  const s = exclusive([a, b], { mode: 'strongest' });
  assert.deepEqual([...s[0].v].map((x) => +x.toFixed(1)), [0.9, 0, 0, 0]); assert.deepEqual([...s[1].v].map((x) => +x.toFixed(1)), [0, 0.7, 0.8, 0.5]);
  const p = exclusive([a, b], { mode: 'priority' });
  assert.deepEqual([...p[1].v].map((x) => +x.toFixed(1)), [0, 0, 0, 0.5], 'the first input wins wherever it is on');
  const big = grid(['######..', '######..']), small = grid(['....####', '....####']);
  const hiBig = { ...big, v: big.v.map((x) => x * 0.9) }, loSmall = { ...small, v: small.v.map((x) => x * 0.6) };
  const sc = exclusive([loSmall, hiBig], { mode: 'score', keep: 0.4 });
  assert.equal(cells(sc[1]).length, 12, 'the stronger island keeps all');
  assert.deepEqual(cells(sc[0]), [6, 7, 14, 15], 'the weaker gives up the shared cells, half of it is left (over 0.4)');
  const sc2 = exclusive([loSmall, hiBig], { mode: 'score', keep: 0.6 });
  assert.equal(cells(sc2[0]).length, 0, 'under the kept share: dropped');
  const l = grid(['##....']), r = grid(['...###']);
  const m0 = exclusive([l, r], { mode: 'priority', margin: 0 }), m1 = exclusive([l, r], { mode: 'priority', margin: 2 });
  assert.equal(cells(m0[1]).length, 3); assert.deepEqual(cells(m1[1]), [4, 5], 'cells within the margin of the earlier part are contested');
  const ok = exclusive([a, b], { mode: 'strongest', allowed: () => true });
  assert.deepEqual([...ok[0].v], [...a.v], 'an allowed pair is untouched');
  assert.equal(exclusive([a, null, b], {})[1], null);
  assert.ok(isBinary(l) && !isBinary(a));
});

test('Avoid: the others grown and taken away, a stronger part kept, the share removed', () => {
  const self = M(5, 1, [1, 1, 1, 1, 0]), other = M(5, 1, [0, 0, 0, 0.9, 0]);
  const r = avoid(self, [other], { grow: 1, edge: 'hard', keepBy: 1.1 });
  assert.deepEqual([...r.map.v], [1, 1, 0, 0, 0], 'grown by a cell'); near(r.removed, 0.5);
  const weak = M(5, 1, [0, 0, 0.3, 0.3, 0]);
  assert.deepEqual([...avoid(self, [weak], { grow: 0, keepBy: 0.3 }).map.v], [1, 1, 1, 1, 0], "a rival's weak haze never eats a strong part");
  near(avoid(self, [weak], { grow: 0, edge: 'soft', keepBy: 1.1 }).map.v[2], 0.7);
  const two = avoid(self, [M(5, 1, [0.9, 0, 0, 0, 0]), M(5, 1, [0, 0, 0, 0.9, 0])], { grow: 0, keepBy: 1.1 });
  assert.deepEqual([...two.map.v], [0, 1, 1, 0, 0], 'several others at once');
  assert.deepEqual([...maxFilter(M(3, 1, [0, 1, 0]), 1).v], [1, 1, 1]);
});

test("Other parts: every other part's heat as one map, the exclude list, a flow's own parts by default; results of named parts", () => {
  const heat = { parts: { torso: { w: 3, h: 1, map: [255, 0, 0], score: 1 }, hand: { w: 3, h: 1, map: [0, 128, 0], score: 1 }, penis: { w: 3, h: 1, map: [0, 0, 255], score: 1 } }, tags: {} };
  const s = makeMaskSources({ heat, part: 'torso' });
  assert.deepEqual([...s.get('others', 'heat||').v].map((x) => +x.toFixed(2)), [0, 0.5, 1], 'every other part');
  assert.deepEqual([...s.get('others', 'heat||penis').v].map((x) => +x.toFixed(2)), [0, 0.5, 0], 'the exclude list');
  const f = makeMaskSources({ heat, part: 'torso', flowParts: ['torso', 'hand'] });
  assert.deepEqual([...f.get('others', 'heat||').v].map((x) => +x.toFixed(2)), [0, 0.5, 0], "in a flow: its other parts");
  const res = makeMaskSources({ heat, part: 'torso', partOf: (n) => (n === 'hand' ? { map: M(3, 1, [0, 1, 1]) } : undefined) });
  assert.deepEqual([...res.get('others', 'result|hand|').v], [0, 1, 1]);
  assert.equal(res.get('others', 'result||'), undefined, 'results need the parts named');
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'o', type: 'src.others', x: 0, y: 0, params: { use: 'result', only: 'hand, penis' } }], links: [] }).graph;
  assert.deepEqual(chainDeps({ ...g, parts: ['torso'] }), ['hand', 'penis'], 'named results order the parts');
});

import { regridUnits } from '../src/lib/graph/mask.js';
test('re-grid: a chain migrated as Hydra but tuned on taggerine: heat-grid lengths x 43/64, areas by the square, once; mask grid untouched', () => {
  const g = { nodes: [{ id: 's', type: 'map.smooth', tv: 2, params: { radius: 1000 / 43 } }, { id: 'u', type: 'map.upscale', tv: 2, params: { soft: 400 / 43 } },
    { id: 'i', type: 'map.islands', tv: 2, params: { minArea: (1000 / 43) ** 2 } }, { id: 'm', type: 'map.morph', tv: 2, params: { cells: 6.25 } }],
    links: [{ from: 's', out: 'map', to: 'u', in: 'map' }, { from: 'u', out: 'map', to: 'i', in: 'mask' }, { from: 'i', out: 'mask', to: 'm', in: 'map' }] };
  const r = regridUnits(g, 'taggerine'), p = (id) => r.nodes.find((n) => n.id === id).params;
  near(p('s').radius, 1000 / 64, 1e-4); near(p('u').soft, 400 / 64, 1e-4); near(p('i').minArea, (1000 / 64) ** 2, 1e-2);
  assert.equal(p('m').cells, 6.25, 'below the Upscale: the mask grid, left alone');
  assert.equal(r.regrid, 'taggerine'); assert.equal(regridUnits(r, 'taggerine'), r, 'once');
  near(toCells(p('s').radius, makeMap(64, 36)), 1, 1e-4, 'one taggerine cell again');
});

// ---- seeds: Median, Hotspot, Core, Mass, Inscribed; cleanliness ----
import { median, hotspot, cleanliness, core, mass, inscribed, spreadByDepth, samMerge as samMerge2 } from '../src/lib/graph/nodes/map.js';
const field = (w, h, fn) => M(w, h, Array.from({ length: w * h }, (_, i) => fn(i % w, Math.floor(i / w))));
const bump = (cx, cy, r, pk = 1) => (x, y) => Math.max(0, pk * (1 - Math.hypot(x - cx, y - cy) / r));

test('Median: a speck and a pinhole go, a square keeps its corners; graded maps take the window median', () => {
  const sq = field(12, 12, (x, y) => (x >= 3 && x <= 8 && y >= 3 && y <= 8 && !(x === 5 && y === 5) ? 1 : 0));
  sq.v[0] = 1;
  const r = median(sq, { radius: 1 });
  assert.equal(r.v[0], 0, 'speck gone'); assert.equal(r.v[5 * 12 + 5], 1, 'pinhole filled');
  assert.equal(r.v[3 * 12 + 3], 0, 'a 3 x 3 vote takes the very corner cell'); assert.equal(r.v[4 * 12 + 4], 1);
  assert.deepEqual([...median(M(5, 1, [0, 0.2, 0.9, 0.3, 0.4]), { radius: 1 }).v].map((x) => +x.toFixed(2)), [0.1, 0.2, 0.3, 0.4, 0.35]);
});

test('Hotspot: the hot spots and nothing else: split at the saddle, rival and keep, keep-out, tidy never empties, the share inside', () => {
  const two = field(32, 16, (x, y) => Math.max(bump(8, 8, 6)(x, y), bump(22, 8, 6, 0.8)(x, y), 0.1 * ((x * 7 + y * 3) % 2)));
  const r = hotspot(two, { keep: 0 });
  assert.equal(r.count, 2); near(r.best, 0.83, 0.02, 'the peak of the lightly denoised heat');
  const lab = components(r.map);
  assert.equal(lab.length, 2, 'two clean regions, the haze between them never joins');
  assert.equal(hotspot(two, { keep: 1 }).count, 1, 'keep');
  assert.equal(hotspot(two, { keep: 0, rival: 0.9 }).count, 1, 'a weaker second peak under rival x best is dropped');
  assert.ok(r.share > 0.4 && r.share < 1);
  const ko = hotspot(two, { keep: 0, keepOut: field(32, 16, (x) => (x < 16 ? 1 : 0)) });
  assert.equal(ko.count, 1); assert.ok(cells(ko.map).every((i) => i % 32 >= 16), 'keep-out cells are gone before the search');
  const tiny = field(9, 9, (x, y) => (Math.abs(x - 4) <= 1 && Math.abs(y - 4) <= 1 ? 1 : 0));
  assert.ok(cells(hotspot(tiny, { tidy: 1 }).map).includes(40), 'tidy never empties a hotspot');
  assert.equal(hotspot(makeMap(8, 8), {}).count, 0);
  const clean = field(32, 16, bump(16, 8, 6)), messy = field(32, 16, (x, y) => 0.5 * (((x * 5 + y * 11) % 7) / 6));
  assert.ok(cleanliness(clean) > 2 * cleanliness(messy), 'one clean peak beats scattered haze');
  near(cleanliness(clean, 0.5), cleanliness(clean) / 2, 1e-6);
});

test('the Hotspot node: Keep -1 is the part\'s usual count (2 for a paired part), it reports its hotspots', () => {
  const l = { ...layer(32, 16, [[8, 8, 6, 1], [22, 8, 6, 0.9]]), score: 1 };
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: '' } }, { id: 'p', type: 'map.hotspot', x: 300, y: 0 }], links: [{ from: 'h', out: 'map', to: 'p', in: 'map' }] }).graph;
  const hp = g.nodes.find((n) => n.type === 'map.hotspot').id;
  const run = (part, paired) => runChain(g, reg, makeMaskSources({ heat: { parts: { [part]: l }, tags: {} }, part, size: { w: 64, h: 32 }, paired })).result;
  assert.equal(run('penis', ['hand']).values.get(`${hp}:count`), 1);
  const rh = run('hand', ['hand']);
  assert.equal(rh.values.get(`${hp}:count`), 2);
  assert.ok(rh.diags.some((d) => d.node === hp && /2 hotspots/.test(d.message)));
});

test('Core, Mass, Inscribed: the middle by its own size, the center of mass, the biggest blob that fits; never empty, never outside', () => {
  const blob = field(30, 20, (x, y) => (Math.hypot(x - 15, y - 10) <= 7 ? 1 : 0));
  const c = core(blob, { depth: 0.5 });
  assert.ok(cells(c).length > 0 && cells(c).length < cells(blob).length / 2, 'the inner part');
  assert.ok(cells(c).every((i) => blob.v[i] === 1));
  assert.equal(cells(core(field(5, 5, (x, y) => (x === 2 && y === 2 ? 1 : 0)), { depth: 1 })).length, 1, 'one cell stays');
  const m = mass(blob, null, { size: 0.5 });
  near(m.info.cx, 15.5 / 30, 0.02); near(m.info.cy, 10.5 / 20, 0.02);
  assert.ok(cells(m.map).every((i) => blob.v[i] === 1), 'clipped to the island');
  const crescent = field(30, 30, (x, y) => (Math.hypot(x - 15, y - 15) <= 12 && Math.hypot(x - 20, y - 15) > 9 ? 1 : 0));
  const mc = mass(crescent, null, {});
  assert.equal(mc.info.moved, true, 'a center outside the crescent moves inside'); assert.ok(cells(mc.map).every((i) => crescent.v[i] === 1));
  const ins = inscribed(blob, { size: 0.8 });
  near(ins.info.radius, 7.5, 1); assert.ok(cells(ins.map).every((i) => blob.v[i] === 1));
  const ko = inscribed(blob, { keepOut: field(30, 20, (x) => (x < 15 ? 1 : 0)) });
  assert.ok(cells(ko.map).length > 0 && cells(ko.map).every((i) => i % 30 >= 15), 'off keep-out');
  const bar = field(40, 10, (x, y) => (x >= 2 && x < 38 && y >= 3 && y < 7 ? 1 : 0));
  const pts = spreadByDepth(bar, cells(bar), 3, { spacing: 2 });
  assert.equal(pts.length, 3); assert.ok(Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) > 20, 'spread along a long part');
});

test('SAM output at the mask grid whatever grid its prompt was on', () => {
  const prompt = makeMap(16, 9, 0); prompt.v[4 * 16 + 5] = 1;
  const r = samMerge2(prompt, [{ map: makeMap(64, 36, 1), score: 0.5 }], { w: 64, h: 36 });
  assert.equal(r.map.w, 64); assert.equal(r.map.h, 36); near(r.map.cell, 16);
  assert.equal(samMerge2(makeMap(64, 36), [{ map: makeMap(16, 9, 1), score: 1 }], { w: 32, h: 18 }).map.w, 64, 'a finer prompt keeps its grid');
});

// ---- patchy heat: one part, a few very hot patches over weak or broken heat ----
import { evenHeat, patchesOf, samPrompts as samPrompts2, PATCH_JOIN, gaussKernel } from '../src/lib/graph/nodes/map.js';
const PW = 40, PH = 12;
const inPart = (x, y) => x >= 4 && x <= 35 && y >= 3 && y <= 8;
// three hot patches over a weak base of the same part (0.3), nothing elsewhere
const patchy = field(PW, PH, (x, y) => (inPart(x, y) ? Math.max(0.3, ...[8, 20, 32].map((cx) => bump(cx, 6, 3)(x, y))) : 0));
// three patches with nothing between them (heat broken into pieces)
const broken = field(PW, PH, (x, y) => Math.max(...[8, 13, 18].map((cx) => bump(cx, 6, 3)(x, y))));

test('Hotspot on patchy heat: three hot patches over weak heat are one hotspot through Join down to; a deep gap keeps them apart', () => {
  const one = hotspot(patchy, { keep: 0, rival: 0, joinWithin: 0 });
  assert.equal(one.count, 1); assert.equal(one.patches, 3);
  assert.equal(components(one.map).length, 1, 'one island');
  assert.equal(patchesOf(one.map, cells(one.map)).length, 3, 'its three patches marked (1), the joining cells PATCH_JOIN');
  assert.ok(cells(one.map).some((i) => Math.abs(one.map.v[i] - PATCH_JOIN) < 1e-6));
  assert.ok(cells(one.map).every((i) => inPart(i % PW, Math.floor(i / PW))), 'never outside the part');
  assert.equal(hotspot(patchy, { keep: 0, rival: 0, joinWithin: 0, joinDown: 0.9 }).count, 3, 'a gap deeper than Join down to: three');
});

test('Hotspot on broken heat: patches within Join within are one; never across a rival part\'s heat; never below the part\'s count', () => {
  const r = hotspot(broken, { keep: 1, rival: 0, joinDown: 0.9 });
  assert.equal(r.count, 1); assert.equal(r.patches, 3); assert.equal(components(r.map).length, 1);
  assert.equal(hotspot(broken, { keep: 0, rival: 0, joinDown: 0.9, joinWithin: 0 }).count, 3, 'Join within 0: three');
  const rival = field(PW, PH, (x) => (x === 10 || x === 11 ? 1 : 0));
  const blocked = hotspot(broken, { keep: 0, rival: 0, joinDown: 0.9, rivals: rival });
  assert.equal(blocked.count, 2, "the first patch stays apart across the rival's heat, the other two join");
  assert.equal(hotspot(broken, { keep: 3, rival: 0, joinDown: 0.9 }).count, 3, 'a part expected three times keeps three');
});

test('Even: a weak half of a blob comes up to its hot half, an empty background stays at zero, amount blends', () => {
  const blob = field(PW, PH, (x, y) => (inPart(x, y) ? (x < 20 ? 1 : 0.3) : 0));
  const e = evenHeat(blob, { radius: 3, floor: 0.15, amount: 1 });
  const mean = (pred) => { let s = 0, k = 0; for (let i = 0; i < e.v.length; i++) { const x = i % PW, y = Math.floor(i / PW); if (inPart(x, y) && pred(x)) { s += e.v[i]; k++; } } return s / k; };
  assert.ok(mean((x) => x >= 20) >= 0.7 * mean((x) => x < 20), `weak half within 0.7 of the hot half (${mean((x) => x >= 20).toFixed(2)})`);
  assert.ok(e.v.every((x, i) => inPart(i % PW, Math.floor(i / PW)) || x === 0), 'the background stays at zero');
  const noise = field(PW, PH, () => 0.05), lone = evenHeat({ ...noise, v: Float32Array.from(noise.v, (x, i) => (i === 6 * PW + 20 ? 1 : x)) }, { radius: 3, floor: 0.15 });
  assert.ok(lone.v[0] < 0.06, 'haze under the floor is not lifted');
  near(evenHeat(blob, { radius: 3, amount: 0 }).v[6 * PW + 30], 0.3);
});

test('SAM prompts on a joined hotspot: a point in every patch first; the box over the whole part grows it whole (separate patches half-grow)', () => {
  const one = hotspot(patchy, { keep: 1, rival: 0, joinWithin: 0 });
  const [q] = samPrompts2(one.map, null, { points: 3 });
  const xs = q.pos.map(([x]) => Math.floor(x * PW)).sort((a, b) => a - b);
  assert.equal(xs.length, 3); assert.ok(Math.abs(xs[0] - 8) <= 1 && Math.abs(xs[1] - 20) <= 1 && Math.abs(xs[2] - 32) <= 1, `one point per patch: ${xs}`);
  // a fake SAM answering the true part inside the prompt's box grown by 2 cells
  const answer = (box) => field(PW, PH, (x, y) => (inPart(x, y) && x >= box[0] * PW - 2 && x < box[2] * PW + 2 && y >= box[1] * PH - 2 && y < box[3] * PH + 2 ? 1 : 0));
  const cover = (m) => samPrompts2(m, null, { points: 3 }).reduce((acc, p) => { const a = answer(p.box); for (const i of cells(a)) acc.add(i); return acc; }, new Set()).size / cells(field(PW, PH, (x, y) => (inPart(x, y) ? 1 : 0))).length;
  const apart = hotspot(patchy, { keep: 0, rival: 0, joinWithin: 0, joinDown: 0.9 });
  assert.ok(cover(one.map) >= 0.9, `joined: ${cover(one.map).toFixed(2)}`);
  assert.ok(cover(apart.map) < 0.8, `apart: ${cover(apart.map).toFixed(2)}`);
});

test('Inscribed on a joined hotspot: a blob in every patch, still one island', () => {
  const one = hotspot(patchy, { keep: 1, rival: 0, joinWithin: 0 });
  const ins = inscribed(one.map, {});
  assert.equal(components(ins.map).length, 1, 'one island: one SAM prompt');
  assert.equal(patchesOf(ins.map, cells(ins.map)).length, 3, 'a blob in each patch');
});

test('SAM answers of one part merge into one; separate instances stay separate islands', () => {
  const prompt = makeMap(PW, PH);
  const disc2 = (cx, r) => field(PW, PH, (x, y) => (Math.hypot(x - cx, y - 6) <= r ? 1 : 0));
  const same = samMerge2(prompt, [{ map: disc2(20, 4), score: 0.9 }, { map: disc2(21, 4), score: 0.8 }, { map: disc2(20, 2), score: 0.7 }]);
  assert.equal(same.merged, 2); assert.equal(components(same.map).length, 1); near(same.score, 0.9);
  const two = samMerge2(prompt, [{ map: disc2(12, 4), score: 0.9 }, { map: disc2(19, 4), score: 0.8 }]);
  assert.equal(two.merged, 0); assert.equal(components(two.map).length, 2, 'two touching instances kept apart by a gap');
  assert.equal(samMerge2(prompt, [{ map: disc2(20, 4), score: 0.9 }, { map: disc2(21, 4), score: 0.8 }], null, { merge: false }).merged, 0);
});

test('the blur keeps its exact result (the seeder\'s) after the speedup', () => {
  const m = field(37, 23, (x, y) => ((x * 13 + y * 7) % 11) / 10);
  const slow = (k) => { const r = (k.length - 1) / 2, refl = (i, n) => { if (n === 1) return 0; while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i; return i; }, t = new Float32Array(37 * 23), o = new Float32Array(37 * 23);
    for (let y = 0; y < 23; y++) for (let x = 0; x < 37; x++) { let s = 0; for (let j = -r; j <= r; j++) s += m.v[y * 37 + refl(x + j, 37)] * k[j + r]; t[y * 37 + x] = s; }
    for (let y = 0; y < 23; y++) for (let x = 0; x < 37; x++) { let s = 0; for (let j = -r; j <= r; j++) s += t[refl(y + j, 23) * 37 + x] * k[j + r]; o[y * 37 + x] = s; }
    return o; };
  const fast = smooth(m, { kind: 'gaussian', radius: 2.5, mix: 1 }), ref = slow(gaussKernel(2.5));
  assert.ok(fast.v.every((x, i) => x === Math.min(1, Math.max(0, ref[i]))), 'bit for bit');
});

// ---- SAM: best match, candidates by number, Box, Expect, Leash, the prompt shown; Ring; footers ----
import { samChoose, promptMap, mapFooter, iou, ringNode } from '../src/lib/graph/nodes/map.js';
import { parseGraph as parseGraph2 } from '../src/lib/graph/serialize.js';
test('SAM best match: the candidate closest to Expect within Cap x its size; a candidate by number; no Expect: the best score', () => {
  const sq = (n) => field(20, 20, (x, y) => (x < n && y < n ? 1 : 0));
  const cands = [{ map: sq(3), score: 0.7, area: 9 }, { map: sq(8), score: 0.8, area: 64 }, { map: sq(20), score: 0.95, area: 400 }];
  assert.equal(samChoose(cands, 'match', sq(7), 3), 1, 'closest to Expect');
  assert.equal(samChoose(cands, 'match', sq(19), 1.2), 2);
  assert.equal(samChoose(cands, 'match', sq(2), 1), 0, 'none under the cap: the smallest');
  assert.equal(samChoose(cands, 'match', null), 2, 'no Expect: the best score');
  assert.equal(samChoose(cands, 'c2'), 1); assert.equal(samChoose(cands.slice(0, 1), 'c3'), 0);
  near(iou(sq(4), sq(8)), 16 / 64);
});

test('the SAM node: Expect picks the candidate, Box sets the box, Leash cuts what strays, the prompt is shown', () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 } }, tags: {} };
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: '' } }, { id: 'u', type: 'map.upscale', x: 200, y: 0 }, { id: 't', type: 'map.threshold', x: 400, y: 0, params: { level: 0.5, low: 0.5 } },
    { id: 's', type: 'map.sam', x: 600, y: 0, params: { leash: 0 } }, { id: 'b', type: 'src.painted', x: 400, y: 200 }],
  links: [{ from: 'h', out: 'map', to: 'u', in: 'map' }, { from: 'u', out: 'map', to: 't', in: 'map' }, { from: 't', out: 'map', to: 's', in: 'prompt' }, { from: 't', out: 'map', to: 's', in: 'expect' }] }).graph;
  const S = g.nodes.find((n) => n.type === 'map.sam').id, T = g.nodes.find((n) => n.type === 'map.threshold').id;
  const rect = (x0, x1) => ({ map: field(64, 36, (x, y) => (x >= x0 && x < x1 && y >= 8 && y < 28 ? 1 : 0)), score: x1 - x0 > 30 ? 0.99 : 0.5 });
  let asked = null;
  const svc = { keep() {}, ask(prompts) { asked = prompts; const c = [rect(18, 24), rect(12, 30), rect(0, 64)]; return { answers: prompts.map(() => ({ ...c[2], cands: c.map((x) => ({ ...x, area: 0 })) })) }; } };
  const run = (gg) => runChain(gg, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 }, sam: { line: () => svc } })).result;
  const r = run(g), m = r.values.get(`${S}:map`);
  assert.ok(iou(m, rect(12, 30).map) > 0.99, 'best match: the middle candidate, not the best-scored whole picture');
  assert.ok(r.diags.some((d) => d.node === S && /candidate 2 of 3/.test(d.message)));
  const shown = r.values.get(`${S}:shown`);
  assert.equal(shown.w, 64); assert.ok(shown.v.some((x) => x === 1) && shown.v.some((x) => Math.abs(x - 0.6) < 1e-6), 'points and the box drawn');
  const c3 = setParams(g, reg, S, { pick: 'c3', leash: 25 });
  const cut = run(c3);
  assert.ok(cells(cut.values.get(`${S}:map`)).length < 64 * 20, 'the leash cuts the whole-picture candidate');
  assert.ok(cut.diags.some((d) => /leash cut \d+%/.test(d.message)));
  // Box: the box comes from that map
  const boxed = { ...g, links: [...g.links, { id: 'bx', from: T, out: 'map', to: S, in: 'box' }] };
  run(boxed); const tb = asked[0].box;
  assert.ok(tb[0] >= 0 && tb[2] <= 1 && tb[2] > tb[0]);
  // stored SAM nodes from before Leash load with Leash 0
  const old = parseGraph2({ ...g, nodes: g.nodes.map((n) => (n.type === 'map.sam' ? { ...n, tv: 1, params: { ...n.params, leash: undefined, pick: 'best' } } : n)) }, reg);
  const sp = (old.graph || old).nodes.find((n) => n.type === 'map.sam').params;
  assert.equal(sp.leash, 0); assert.equal(sp.pick, 'best');
});

test('Ring: a band Gap away and Width wide around each island; footers give islands and the area in px at 1000 squared', () => {
  const blob = field(20, 20, (x, y) => (x >= 8 && x < 12 && y >= 8 && y < 12 ? 1 : 0));
  const ring = ringNode.eval({ map: blob }, { gap: 100, width: 100 }, {}).map;   // 1 cell = 50 px at 1000: gap 2, width 2
  assert.equal(cells(ring).length, 12 * 12 - 8 * 8); assert.ok(cells(ring).every((i) => blob.v[i] === 0));
  const pm = promptMap([{ pos: [[0.5, 0.5]], neg: [[0.1, 0.1]], box: [0.25, 0.25, 0.75, 0.75] }], 20, 20);
  near(pm.v[10 * 20 + 10], 1); near(pm.v[2 * 20 + 2], 0.3); near(pm.v[5 * 20 + 7], 0.6);
  assert.equal(mapFooter(blob), '1 island · 40,000 px²@1000');
  assert.equal(mapFooter(makeMap(4, 4, 0.5)), null, 'a graded map keeps the usual summary');
  assert.equal(mapFooter(makeMap(4, 4, 0)), 'empty');
});

// ---- Check and Correct: did it grow too big, did it miss part, did it spill ----
import { check, samNode, maskOut, checkNode } from '../src/lib/graph/nodes/map.js';
const CW = 40, CH = 20;
const rectM = (x0, x1, y0 = 6, y1 = 14) => field(CW, CH, (x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? 1 : 0));
const orM = (...ms) => ({ ...ms[0], v: Float32Array.from(ms[0].v, (_, i) => Math.max(...ms.map((m) => m.v[i]))) });
const ctxOf = (svc, claimed = null) => { const notes = []; return { notes, read: (k) => (k === 'sam' ? svc : k === 'size' ? { w: CW, h: CH } : k === 'claimed' ? claimed : undefined), info: (m) => notes.push(m), warn: (m) => notes.push(m) }; };
const SAMP = (o = {}) => ({ mode: 'both', points: 2, negatives: 0, per: 'all', pick: 'match', cap: 3, leash: 0, correct: 1, merge: 'merge', iou: 0.5, slot: 1, ...o });
const asCands = (...ms) => ms.map((m) => ({ map: m, score: 0.9, area: cells(m).length }));

test('Check: covered, supported, growth and spill against the heat; patchy heat with a whole-part mask is not overgrown', () => {
  const hot = rectM(10, 20);
  assert.equal(check(hot, hot).state, 'ok'); near(check(hot, hot).covered, 1);
  const big = check(rectM(0, 40, 0, 20), hot, { reach: 2 });
  assert.match(big.state, /^overgrown x \d/); assert.ok(big.growth > 4 && big.overgrown.v.some((x) => x === 1));
  const half = check(rectM(10, 15), hot);
  assert.match(half.state, /^missed 50%/); assert.ok(cells(half.missed).length > 0);
  const sp = check(rectM(10, 26), rectM(10, 20), { rivals: rectM(20, 26), reach: 8 });
  assert.equal(sp.state, 'spill'); near(sp.spill, 6 / 16, 1e-6);
  // three hot patches over weak heat: the mask over the whole part is fair, not overgrown
  const patchyHeat = field(CW, CH, (x, y) => (x >= 4 && x < 36 && y >= 6 && y < 14 ? Math.max(0.3, ...[8, 20, 32].map((cx) => bump(cx, 10, 3)(x, y))) : 0));
  const whole = check(rectM(4, 36), patchyHeat);
  assert.equal(whole.state, 'ok', `${whole.state} (${whole.covered.toFixed(2)}, ${whole.supported.toFixed(2)})`);
  assert.ok(whole.verdict > 0.8);
});

test('Correct: an overgrown answer goes to the next smaller cached candidate; a good answer is never touched nor made worse', () => {
  const part = rectM(10, 20), asks = [];
  const svc = { keep() {}, ask(ps) { asks.push(ps); return { answers: ps.map(() => ({ map: rectM(0, 40, 0, 20), score: 0.99, cands: asCands(rectM(13, 17), part, orM(part, rectM(0, 40, 2, 18))) })) }; } };
  const ctx = ctxOf(svc), r = samNode.eval({ prompt: rectM(13, 17), expect: part }, SAMP({ pick: 'c3' }), ctx);
  assert.ok(iou(r.map, part) > 0.99, 'corrected to the part');
  assert.equal(asks.length, 1, 'no new request: the candidates were cached');
  assert.ok(ctx.notes.some((m) => /2 passes: overgrown x [\d.]+, smaller candidate/.test(m)), ctx.notes.join(' | '));
  const good = ctxOf(svc), g = samNode.eval({ prompt: rectM(13, 17), expect: part }, SAMP({ pick: 'c2' }), good);
  assert.ok(iou(g.map, part) > 0.99); assert.ok(good.notes.some((m) => /check 1\.00$/.test(m)), good.notes.join(' | '));
  const off = samNode.eval({ prompt: rectM(13, 17), expect: part }, SAMP({ pick: 'c3', correct: 0 }), ctxOf(svc));
  assert.ok(cells(off.map).length > cells(part).length * 2, 'Correct 0: as SAM answered');
});

test('Correct: a result covering one of two hotspots is completed by a retry with a point in the missed one', () => {
  const a = rectM(4, 12), b = rectM(28, 36), both = orM(a, b), asks = [];
  const svc = { keep() {}, ask(ps) { asks.push(ps); const right = ps.some((q) => q.pos.some(([x]) => x > 0.6)); const m = right ? both : a; return { answers: ps.map(() => ({ map: m, score: 0.9, cands: asCands(m) })) }; } };
  const ctx = ctxOf(svc), r = samNode.eval({ prompt: rectM(6, 10), expect: both }, SAMP(), ctx);
  assert.ok(iou(r.map, both) > 0.99, 'both hotspots grown');
  assert.equal(asks.length, 2); assert.ok(asks[1][0].pos.length > asks[0][0].pos.length, 'the retry adds a positive point');
  assert.ok(ctx.notes.some((m) => /missed 50%, corrected/.test(m)), ctx.notes.join(' | '));
});

test('Correct: a result running onto a rival is flagged spill and pulled back with negatives; a pending retry keeps the first answer', () => {
  const mine = rectM(8, 20), rival = rectM(20, 30), asks = [];
  let pendingRetry = false;
  const svc = { keep() {}, ask(ps) {
    asks.push(ps);
    const negs = ps.some((q) => q.neg.some(([x]) => x > 0.5));
    if (negs && pendingRetry) return { pending: true };
    const m = negs ? mine : orM(mine, rival);
    return { answers: ps.map(() => ({ map: m, score: 0.9, cands: asCands(m) })) };
  } };
  const claimed = { map: rival, by: ['penis'] };
  const ctx = ctxOf(svc, claimed), r = samNode.eval({ prompt: rectM(10, 16), expect: mine }, SAMP(), ctx);
  assert.ok(iou(r.map, mine) > 0.99, 'pulled back off the rival');
  assert.ok(asks[1][0].neg.length > 0);
  assert.ok(ctx.notes.some((m) => /spill, corrected/.test(m)), ctx.notes.join(' | '));
  pendingRetry = true;
  const ctx2 = ctxOf(svc, claimed), r2 = samNode.eval({ prompt: rectM(10, 16), expect: mine }, SAMP(), ctx2);
  assert.ok(iou(r2.map, orM(mine, rival)) > 0.99, 'until the retry lands: the first answer');
  assert.ok(ctx2.notes.some((m) => /spill, correcting/.test(m)));
  const ck = checkNode.eval({ result: orM(mine, rival), heat: mine }, { low: 0.2, tolerate: 0, reach: 100, want: 0.7 }, ctxOf(null, claimed));
  assert.ok(ck.spill > 0.4);
});

test('a hopeless case yields no proposal, with its reason; the trust rides on each proposal', () => {
  const notes = [], ctx = { info: (m) => notes.push(m), warn: (m) => notes.push(m) };
  const none = maskOut.eval({ mask: rectM(10, 20), trust: 0.2 }, { part: '', floor: 0.5 }, ctx);
  assert.equal(cells(none.mask).length, 0); assert.ok(notes.some((m) => /trust 0\.20 under 0\.5: no proposal/.test(m)));
  const ok = maskOut.eval({ mask: rectM(10, 20), trust: 0.9 }, { part: '', floor: 0.5 }, ctx);
  const props = proposalsOf({ mask: ok.mask, trust: ok.trust });
  assert.equal(props.length, 1); near(props[0].trust, 0.9);
});

// ---- grids: Subdivide, any grid between heat and mask, mixed inputs, the Mask at the mask grid ----
import { subdivideNode, subdivideTo, resampleTo, alignMaps } from '../src/lib/graph/nodes/map.js';
const sctx = (size) => { const notes = []; return { notes, read: (k) => (k === 'size' ? size : undefined), info: (m) => notes.push(m), warn: (m) => notes.push(m) }; };

test('Subdivide: the factor, capped at the mask grid, the footer; nearest stays binary, linear and smooth soften a step', () => {
  const m = field(37, 64, (x) => (x < 18 ? 1 : 0)), c1 = sctx({ w: 320, h: 554 });
  const r = subdivideNode.eval({ map: m }, { factor: '2', blend: 'nearest' }, c1).map;
  assert.equal(r.w, 74); assert.equal(r.h, 128); near(r.cell, 4); assert.ok(isBinaryMap(r), 'nearest: still binary');
  assert.deepEqual(c1.notes, ['74 x 128 · 2 left']);
  const c2 = sctx({ w: 320, h: 554 }), big = subdivideNode.eval({ map: field(148, 256, () => 0) }, { factor: '4', blend: 'linear' }, c2).map;
  assert.equal(big.w, 320); assert.equal(big.h, 554); assert.deepEqual(c2.notes, ['capped at 320 x 554']);
  const step = field(8, 1, (x) => (x < 4 ? 1 : 0));
  const lin = subdivideTo(step, 16, 1, 'linear'), sm = subdivideTo(step, 16, 1, 'smooth'), nn = subdivideTo(step, 16, 1, 'nearest');
  assert.deepEqual([...nn.v], [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.ok(lin.v[7] > 0 && lin.v[7] < 1 && lin.v[8] > 0 && lin.v[8] < 1, 'linear: a ramp across the step');
  assert.ok(sm.v.every((x) => x >= 0 && x <= 1), 'smooth: clamped 0..1 (no ringing past it)'); near(sm.v[0], 1); near(sm.v[15], 0);
});
const isBinaryMap = (m) => m.v.every((x) => x === 0 || x === 1);

test('every map node runs on a 2 x subdivided grid with the same shapes within a cell (px at 1000 parameters)', () => {
  const coarse = field(40, 24, (x, y) => Math.max(bump(12, 12, 8)(x, y), bump(30, 10, 5, 0.8)(x, y)));
  const fine = subdivideTo(coarse, 80, 48, 'linear');
  const binC = threshold(coarse, { level: 0.4, low: 0.4 }), binF = threshold(fine, { level: 0.4, low: 0.4 });
  const defaults = (def) => Object.fromEntries((def.params || []).map((q) => [q.key, q.default]));
  const ctx = { read: (k) => (k === 'size' ? { w: 320, h: 192 } : k === 'count' ? 1 : undefined), info() {}, warn() {} };
  let ran = 0;
  const run = (type, m) => { const def = reg.get(type); const ins = { map: m }; if (type === 'map.islands') { ins.mask = m; ins.heat = m; } return def.eval(ins, defaults(def), ctx); };
  for (const [type, src] of [['map.smooth', 'g'], ['map.threshold', 'g'], ['map.islands', 'b'], ['map.morph', 'b'], ['map.close_open', 'b'], ['map.fill', 'b'], ['map.median', 'b'], ['map.core', 'b'], ['map.ring', 'b'], ['map.hotspot', 'g'], ['map.inscribed', 'b'], ['map.smooth_edge', 'b'], ['map.mass', 'b'], ['map.wrap', 'b'], ['map.simplify', 'b'], ['map.even', 'g'], ['map.trim', 'g'], ['map.gain', 'g']]) {
    assert.ok(reg.get(type), type);
    ran++;
    const pick = (r) => r.map ?? r.mask, a = pick(run(type, src === 'g' ? coarse : binC)), b = pick(run(type, src === 'g' ? fine : binF));
    const A = threshold(subdivideTo(a, 80, 48, 'nearest'), { level: 0.5, low: 0.5 }), B = threshold(b, { level: 0.5, low: 0.5 });
    // within a coarse cell: every fine cell that differs lies within one coarse cell (2 fine cells) of the other's edge
    const grow = (m) => morph(m, { op: 'grow', cells: 2 }), shrink = (m) => morph(m, { op: 'shrink', cells: 2 });
    const gA = grow(A), sA = shrink(A);
    const bad = cells(B).filter((i) => gA.v[i] < 0.5).length + cells(sA).filter((i) => B.v[i] < 0.5).length;
    assert.ok(bad <= 0.02 * Math.max(1, cells(A).length), `${type}: ${bad} cells off by more than a coarse cell`);
  }
  assert.equal(ran, 18);
});

test('mixed grids: a two-input node resamples the coarser input to the finer one (nearest for binary, linear for graded)', () => {
  const coarse = field(10, 5, (x) => (x < 5 ? 1 : 0)), fine = field(40, 20, () => 1);
  const al = alignMaps({ a: coarse, b: fine, n: 3 });
  assert.equal(al.a.w, 40); assert.ok(isBinaryMap(al.a)); assert.equal(al.b, fine); assert.equal(al.n, 3);
  const def = reg.get('map.combine'), out = def.eval({ a: coarse, b: fine }, { op: 'min', amount: 1 }, { info() {}, warn() {} }).map;
  assert.equal(out.w, 40, 'the finer grid, whichever input it came in on'); near(cells(out).length, 20 * 20);
  near(resampleTo(field(2, 1, (x) => x * 0.5), 4, 1).v[1], 0.125);
});

test('a chain ending on a coarse map still yields a Mask at the mask grid', () => {
  const heat = { parts: { torso: { ...layer(16, 9, [[5, 4, 4, 1]]), score: 1 } }, tags: {} };
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: '' } }, { id: 't', type: 'map.threshold', x: 200, y: 0, params: { level: 0.5, low: 0.5 } }, { id: 'o', type: 'map.mask', x: 400, y: 0 }],
    links: [{ from: 'h', out: 'map', to: 't', in: 'map' }, { from: 't', out: 'map', to: 'o', in: 'mask' }] }).graph;
  const { program, result } = runChain(g, reg, makeMaskSources({ heat, part: 'torso', size: { w: 64, h: 36 } }));
  const out = chainOutput(program, result);
  assert.equal(out.mask.w, 64); assert.equal(out.mask.h, 36); assert.ok(isBinaryMap(out.mask));
  assert.ok(cells(out.mask).length > 0);
});

// ---- the picture as a guide; Upscale modes; morph by running counts ----
import { guided, pictureGray, upscale as upscale2, morph as morph2 } from '../src/lib/graph/nodes/map.js';
test('Guided: a soft mask snaps to the edge of the guide; Picture is the brightness at the mask grid', () => {
  const guide = field(40, 10, (x) => (x < 22 ? 0.9 : 0.1)), soft = field(40, 10, (x) => Math.min(1, Math.max(0, (26 - x) / 12)));
  const g = guided(soft, guide, { radius: 4, eps: 0.001 });
  const edge = (m) => { let k = 0; while (k < 39 && m.v[5 * 40 + k] >= 0.5) k++; return k; };
  assert.equal(edge(g), 22, `the 0.5 line moves onto the guide's edge (was ${edge(soft)})`);
  assert.ok(g.v[5 * 40 + 21] - g.v[5 * 40 + 22] > 3 * (soft.v[5 * 40 + 21] - soft.v[5 * 40 + 22]), 'a step at the edge where the input had a ramp');
  const px = { w: 4, h: 2, data: Uint8ClampedArray.from([255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255]) };
  const pg = pictureGray(px, 2, 1);
  near(pg.v[0], 1); near(pg.v[1], 0);
});

test('Upscale modes: fast (blur on the coarse grid) is close to exact; guided follows the guide', () => {
  const heat = field(37, 64, (x, y) => Math.max(0, 1 - Math.hypot(x - 18, y - 30) / 12)), size = { w: 320, h: 554 };
  const def = reg.get('map.upscale'), ctx = { read: (k) => (k === 'size' ? size : undefined), info() {}, warn() {} };
  const exact = def.eval({ map: heat }, { soft: 9.302, mode: 'exact' }, ctx).map, fast = def.eval({ map: heat }, { soft: 9.302, mode: 'fast' }, ctx).map;
  const bin = (m) => threshold(m, { level: 0.5, low: 0.5 });
  assert.ok(iou(bin(exact), bin(fast)) > 0.98, `fast ~ exact (IoU ${iou(bin(exact), bin(fast)).toFixed(3)})`);
  const stepHeat = field(37, 64, (x) => (x < 18 ? 1 : 0)), guide = field(320, 554, (x) => (x < 150 ? 1 : 0));
  const ex2 = def.eval({ map: stepHeat }, { soft: 9.302, mode: 'exact' }, ctx).map, gd = def.eval({ map: stepHeat, guide }, { soft: 9.302, mode: 'guided' }, ctx).map;
  const edgeAt = (m) => { let k = 0; while (k < 319 && m.v[277 * 320 + k] >= 0.5) k++; return k; };
  assert.equal(gd.w, 320); assert.ok(Math.abs(edgeAt(gd) - 150) < Math.abs(edgeAt(ex2) - 150), `guided edge ${edgeAt(gd)} nearer the guide's 150 than ${edgeAt(ex2)}`);
  void upscale2;
});

test('morph by running counts is the windowed min / max it replaced, at every radius', () => {
  const ref = (m, op, r) => { const { w, h } = m, b = Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0)), pick = op === 'grow' ? Math.max : Math.min, t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = b[y * w + x]; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) s = pick(s, b[y * w + k]); t[y * w + x] = s; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = t[y * w + x]; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) s = pick(s, t[k * w + x]); o[y * w + x] = s; }
    return o; };
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const m = field(31, 17, () => (rnd() < 0.55 ? 1 : 0));
  for (const op of ['grow', 'shrink']) for (const r of [1, 2, 3, 6, 20]) assert.deepEqual([...morph2(m, { op, cells: r }).v], [...ref(m, op, r)], `${op} ${r}`);
});

// ---- the refine pass, the leash fence, Upscale at the mask grid, Grow, Two-pass grow ----
import { growNode } from '../src/lib/graph/nodes/map.js';
import { twoPassPreset } from '../src/lib/graph/presets.js';
test('the refine pass: pass 2 asks with pass 1 as the mask prompt (box and points from it) and takes the better answer', () => {
  const part = rectM(8, 32), half = rectM(8, 20), asks = [];
  const svc = { keep() {}, ask(ps) { asks.push(ps); const m = ps.some((q) => q.mask) ? part : half; return { answers: ps.map(() => ({ map: m, score: 0.9, cands: asCands(m) })) }; } };
  const ctx = ctxOf(svc), r = samNode.eval({ prompt: rectM(10, 14) }, SAMP({ passes: 2, correct: 0 }), ctx);
  assert.ok(iou(r.map, part) > 0.99, 'the whole part');
  assert.equal(asks.length, 2); assert.equal(asks[1][0].mask.w, CW, 'the mask prompt at the mask grid');
  near(asks[1][0].box[0], 8 / CW); near(asks[1][0].box[2], 20 / CW);
  assert.ok(ctx.notes.some((m) => /^2 passes/.test(m)));
  const pend = { keep() {}, ask(ps) { return ps.some((q) => q.mask) ? { pending: true } : { answers: ps.map(() => ({ map: half, score: 0.9, cands: asCands(half) })) }; } };
  const c2 = ctxOf(pend), r2 = samNode.eval({ prompt: rectM(10, 14) }, SAMP({ passes: 2, correct: 0 }), c2);
  assert.ok(iou(r2.map, half) > 0.99, 'until pass 2 lands: pass 1'); assert.ok(c2.notes.some((m) => /^refining/.test(m)));
});

test('the leash puts the negatives on a fence around Expect; Upscale passes a map already at the mask grid', () => {
  let asked = null;
  const svc = { keep() {}, ask(ps) { asked = ps; return { pending: true }; } };
  const blob = rectM(14, 26);
  samNode.eval({ prompt: rectM(18, 22), expect: blob }, SAMP({ leash: 125, negatives: 4, per: 'island' }), ctxOf(svc));   // 125 px@1000 = 5 cells here
  assert.equal(asked[0].neg.length, 4);
  for (const [x, y] of asked[0].neg) { const cx = Math.floor(x * CW), cy = Math.floor(y * CH), d = Math.max(14 - cx - 1, cx - 25, 6 - cy - 1, cy - 13); assert.ok(d >= 3 && d <= 7, `negative ${cx},${cy} on the fence`); }
  const def = reg.get('map.upscale'), notes = [], at = field(320, 180, (x) => (x < 100 ? 1 : 0));
  const up = def.eval({ map: at }, { soft: 9.302, mode: 'exact' }, { read: (k) => (k === 'size' ? { w: 320, h: 180 } : undefined), info: (m) => notes.push(m), warn: (m) => notes.push(m) }).map;
  assert.equal(up.w, 320); assert.deepEqual(notes, ['at the mask grid: soft only']);
  assert.ok(iou(threshold(up, { level: 0.5, low: 0.5 }), at) > 0.99, 'no resampling: the same shape');
});

test('Grow: the common case in one node (Core seed, the blob as Box and Expect, leash, best match); its recipe is the explicit steps', () => {
  const blob = rectM(10, 30), asks = [];
  const svc = { keep() {}, ask(ps) { asks.push(ps); return { answers: ps.map(() => ({ map: blob, score: 0.9, cands: asCands(rectM(16, 24), blob, rectM(0, 40, 0, 20)) })) }; } };
  const r = growNode.eval({ map: blob }, { depth: 0.3, points: 3, leash: 100, negatives: 4, slot: 1 }, ctxOf(svc));
  assert.ok(iou(r.map, blob) > 0.99, 'best match: the blob-sized candidate');
  near(asks[0][0].box[0], 10 / CW); near(asks[0][0].box[2], 30 / CW);
  let g = emptyGraph();
  g = applyPreset(g, reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: '' } }, { id: 'g', type: 'map.grow', x: 200, y: 0 }, { id: 'o', type: 'map.mask', x: 400, y: 0 }],
    links: [{ from: 'h', out: 'map', to: 'g', in: 'map' }, { from: 'g', out: 'map', to: 'o', in: 'mask' }] }).graph;
  const steps = toRecipe(g, reg, { part: 'torso' }).steps, gid = g.nodes.find((n) => n.type === 'map.grow').id;
  assert.deepEqual(steps.map((s) => s.op), ['src.heat', 'map.threshold', 'map.core', 'map.sam', 'map.mask']);
  const sam = steps.find((s) => s.op === 'map.sam');
  assert.equal(sam.id, gid); assert.equal(sam.inputs.prompt, `${gid}.seed.map`); assert.equal(sam.inputs.expect, `${gid}.blob.map`); assert.equal(sam.needs, 'sam2');
});

test("Two-pass grow (the owner's chain: SAM on the heat grid before Upscale) evaluates and keeps the second answer's shape", () => {
  const heat = { parts: { penis: { ...layer(16, 9, [[6, 4, 3, 1]]), score: 1 } }, tags: {} }, size = { w: 64, h: 36 };
  const truth = field(64, 36, (x, y) => (x >= 14 && x < 34 && y >= 8 && y < 26 ? 1 : 0));
  // SAM answers the true part at the mask grid, whatever the prompt
  const svc = { keep() {}, ask(ps) { return { answers: ps.map(() => ({ map: truth, score: 0.9, cands: asCands(truth) })) }; } };
  const g = applyPreset(emptyGraph(), reg, twoPassPreset()).graph;
  const { program, result } = runChain(g, reg, makeMaskSources({ heat, part: 'penis', size, sam: { line: () => svc } }));
  const out = chainOutput(program, result);
  assert.equal(out.mask.w, 64); assert.ok(iou(out.mask, truth) > 0.97, `the second SAM's shape kept (${iou(out.mask, truth).toFixed(3)})`);
  const up = program.order.find((x) => program.nodes.get(x).node.type === 'map.upscale');
  assert.ok(result.diags.some((d) => d.node === up && /soft only/.test(d.message)), 'Upscale saw a map at the mask grid and passed it');
});

// ---- inner sections nested on their owner (groups.js INNER): the attach step after the owner and the section ----
import { nestInner, withoutInner } from '../src/lib/graph/mask.js';
const INNER_T = { penis: 'knot', head: 'tongue' };

test('nesting: each owner island keeps the section inside it; escapes keep the island whole; an island in no owner island is dropped', () => {
  const owner = grid(['............', '.####..####.', '.####..####.', '.####..####.', '.####..####.', '............']);
  const sec = grid(['............', '............', '...###..##..', '...###......', '............', '#...........']);
  const n = nestInner({ mask: owner }, sec, 'knot');
  assert.equal(n.outside, 1, 'the corner island is in no owner island');
  assert.deepEqual(cells({ ...owner, v: n.pieces[0] }), [27, 28, 39, 40], 'the first owner island: its own cells of the section only');
  assert.deepEqual(cells({ ...owner, v: n.pieces[1] }), [32, 33], 'the second owner island gets its own piece');
  assert.ok(cells(n.map).every((i) => owner.v[i] >= 0.5), 'clipped to the owner');
  const e = nestInner({ mask: owner }, sec, 'tongue', true);
  assert.deepEqual(cells({ ...owner, v: e.pieces[0] }), [27, 28, 29, 39, 40, 41], 'escapes: the island whole, on the owner island it overlaps most');
  const ps = proposalsOf({ mask: owner, inner: n });
  assert.deepEqual(ps.map((p) => p.section?.id), ['knot', 'knot']);
  assert.deepEqual(cells({ ...owner, v: ps[1].section.a }), [32, 33]);
});

test('Inner on the owner\'s Mask: auto nests the section\'s result, wired replaces it, none attaches nothing; owner, then section, then attach', () => {
  const heat = { parts: { penis: { ...layer(16, 9, [[6, 4, 4, 1]]), score: 1 }, knot: { ...layer(16, 9, [[7, 4, 2, 1], [14, 1, 1.5, 1]]), score: 1 } }, tags: {} };
  const args = { heat, size: { w: 32, h: 18 }, painted: [], parts: ['penis', 'knot'], inner: INNER_T, escapes: ['tongue'] };
  const maskOfG = (g) => g.nodes.find((n) => n.type === 'map.mask').id;
  // the knot's chain reads its owner's result (a Part result): by definition no cycle, the owner's own mask (without the section)
  let knot = defaultChain(reg, 'knot');
  knot = applyPreset(knot, reg, { nodes: [{ id: 'own', type: 'src.part', x: 0, y: 400, params: { part: 'penis' } }], links: [] }).graph;
  const chains = { penis: defaultChain(reg, 'penis'), knot };
  const memo = new Map(), resolve = partResolver(reg, (p) => chains[p], (p) => defaultChain(reg, p), args, memo);
  const r = resolve.nested('penis'), own = resolve('penis'), k = resolve('knot');
  assert.ok(r.out.inner, 'auto: nested');
  assert.equal(r.out.mask, own.out.mask, 'the owner\'s mask is computed without its section');
  assert.ok(cells(k.out.mask).length && cells(k.out.mask).every((i) => own.out.mask.v[i] >= 0.5), 'the section\'s default chain stays inside its owner');
  assert.equal(k.result.values.get(`${k.program.order.find((x) => k.program.nodes.get(x).node.type === 'src.part')}:map`), own.out.mask, 'the section read the owner\'s result');
  assert.deepEqual(cells(r.out.inner.map), cells(k.out.mask)); assert.equal(r.out.inner.outside, 0);
  assert.equal(resolve.nested('penis'), r, 'the attach is memoized');
  // none
  const base = defaultChain(reg, 'penis');
  chains.penis = setParams(base, reg, maskOfG(base), { innerMode: 'none' });
  assert.equal(partResolver(reg, (p) => chains[p], (p) => defaultChain(reg, p), args, new Map()).nested('penis').out.inner, undefined, 'none: nothing');
  // wired: the knot heat thresholded inside the penis chain (its far blob falls outside the penis)
  const put = applyPreset(defaultChain(reg, 'penis'), reg, { nodes: [{ id: 'kh', type: 'src.heat', x: 0, y: 400, params: { layer: 'p:knot' } }, { id: 'kt', type: 'map.threshold', x: 300, y: 400, params: { level: 0.3, low: 0.3 } }], links: [{ from: 'kh', out: 'map', to: 'kt', in: 'map' }] });
  let wired = put.graph;
  const kt = put.ids[1];
  wired = { ...wired, links: [...wired.links, { id: 'li', from: kt, out: 'map', to: maskOfG(wired), in: 'inner' }] };
  assert.notEqual(withoutInner(wired), wired); assert.equal(withoutInner(withoutInner(wired)).links.length, wired.links.length - 1);
  chains.penis = wired;
  const m2 = new Map(), w = partResolver(reg, (p) => chains[p], (p) => defaultChain(reg, p), args, m2).nested('penis');
  assert.equal(w.out.inner.outside, 1, 'the far blob is counted, not kept');
  assert.ok(!m2.has('knot'), 'wired replaces auto: the knot\'s own chain never ran');
  assert.equal(partResolver(reg, (p) => chains[p], (p) => defaultChain(reg, p), args, new Map())('penis').out.mask.v.length, 32 * 18, 'the owner\'s run never waits on its Inner');
  chains.penis = setParams(wired, reg, maskOfG(wired), { innerMode: 'none' });
  assert.equal(partResolver(reg, (p) => chains[p], (p) => defaultChain(reg, p), args, new Map()).nested('penis').out.inner, undefined, 'none beats a wire');
  // the recipe names the section by reference, or the wire, with the attach rule
  const ref = toRecipe(defaultChain(reg, 'penis'), reg, { part: 'penis', inner: INNER_T, escapes: ['tongue'] });
  assert.deepEqual([ref.inner.part, ref.inner.recipe], ['knot', 'knot']); assert.match(ref.inner.rule, /^clip to owner/);
  assert.equal(toRecipe(wired, reg, { part: 'penis', inner: INNER_T }).inner.from, `${kt}.map`);
  assert.match(toRecipe(defaultChain(reg, 'head'), reg, { part: 'head', inner: INNER_T, escapes: ['tongue'] }).inner.rule, /^escapes/);
});

test('Check on the owner: the inner section\'s hot cells are never spill', () => {
  const heat = { parts: { penis: { ...layer(16, 9, [[6, 4, 4, 0.6]]), score: 1 }, knot: { ...layer(16, 9, [[6, 4, 2.5, 1]]), score: 1 } }, tags: {} };
  const result = M(16, 9, layerMap(heat.parts.penis).v.map((x) => (x > 0.1 ? 1 : 0)));
  const rivals = layerMap(heat.parts.knot);
  const def = reg.get('map.check'), run = (inner) => def.eval({ result, heat: layerMap(heat.parts.penis), rivals }, { low: 0.2, tolerate: 0, reach: 100, want: 0.7 },
    { read: (k) => makeMaskSources({ heat, part: 'penis', inner }).get(k), info: () => {}, warn: () => {} });
  assert.ok(run({}).spill > 0, 'without the section known: the knot reads as spill');
  assert.equal(run(INNER_T).spill, 0, 'the section\'s cells are not spill');
});

test('Correct: the point for a missed region goes at its Inscribed center (a long patch: the middle, not its first deepest cell)', async () => {
  const { inscribed } = await import('../src/lib/graph/nodes/map.js');
  const a = rectM(4, 12), b = rectM(18, 38), both = orM(a, b), asks = [];
  const svc = { keep() {}, ask(ps) { asks.push(ps); return { answers: ps.map(() => ({ map: a, score: 0.9, cands: asCands(a) })) }; } };
  samNode.eval({ prompt: rectM(6, 10), expect: both }, SAMP(), ctxOf(svc));
  const added = asks[1][0].pos.filter((p) => !asks[0][0].pos.some((q) => q[0] === p[0] && q[1] === p[1]));
  const want = inscribed(b).info;
  assert.equal(added.length, 1); near(added[0][0], want.cx); near(added[0][1], want.cy);
  assert.ok(Math.abs(added[0][0] - 28 / CW) < 0.05, `in the middle of the patch: ${added[0][0]}`);
});

test('Grow\'s recipe writes the SAM node\'s own defaults (Grow\'s points, negatives and leash on top)', async () => {
  const { growSam } = await import('../src/lib/graph/nodes/map.js');
  const p = { depth: 0.3, points: 5, negatives: 2, leash: 50 }, s = growSam(p);
  const defaults = Object.fromEntries(samNode.params.filter((q) => !q.hidden).map((q) => [q.key, q.default]));
  assert.deepEqual(Object.keys(s).sort(), Object.keys(defaults).sort());
  assert.deepEqual({ ...s, points: defaults.points, negatives: defaults.negatives, leash: defaults.leash }, defaults);
  let g = applyPreset(emptyGraph(), reg, { nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0, params: { layer: '' } }, { id: 'g', type: 'map.grow', x: 200, y: 0, params: p }, { id: 'o', type: 'map.mask', x: 400, y: 0 }],
    links: [{ from: 'h', out: 'map', to: 'g', in: 'map' }, { from: 'g', out: 'map', to: 'o', in: 'mask' }] }).graph;
  assert.deepEqual(toRecipe(g, reg, { part: 'torso' }).steps.find((x) => x.op === 'map.sam').params, s);
});
