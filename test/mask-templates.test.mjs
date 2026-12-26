// lib/graph/mask-templates.js: the ready-made mask flows (a frame per part, the priority, sections inside their owner, claims), on
// synthetic heat with a fake SAM that answers the true region under its points; the painter's New flow template (maskchains.svelte.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createMaskCatalog } from '../src/lib/graph/nodes/map.js';
import { partResolver, defaultChain, flowPriority } from '../src/lib/graph/mask.js';
import { compile } from '../src/lib/graph/eval.js';
import { serializeGraphs, parseGraphs } from '../src/lib/graph/serialize.js';
import { templateFlow, TEMPLATES, PRIORITY, FAMILIES, familyOf } from '../src/lib/graph/mask-templates.js';
import { INNER, PAIRED, ON_PART, PARTS, RETIRED, partWord } from '../src/features/tracking/groups.js';

const reg = createMaskCatalog();
const related = (a, b) => (ON_PART[a] || []).includes(b) || (ON_PART[b] || []).includes(a);
const HW = 32, HH = 18, size = { w: 128, h: 72 };
// heat: soft cones (heat cells); truth: the same parts as discs at the mask grid
const layer = (cones) => { const map = new Array(HW * HH).fill(0); for (const [cx, cy, r] of cones) for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) map[y * HW + x] = Math.max(map[y * HW + x], Math.round(255 * (1 - d / r))); } return { w: HW, h: HH, map, score: 1 }; };
const disc = (cx, cy, r) => Float32Array.from({ length: size.w * size.h }, (_, i) => (Math.hypot((i % size.w) + 0.5 - cx * 4, Math.floor(i / size.w) + 0.5 - cy * 4) <= r * 4 ? 1 : 0));
// a SAM answering the union of the true regions under its positive points, three candidates (smaller, exact, everything)
const fakeSam = (truths) => {
  const asks = [];
  const svc = { keep() {}, ask(prompts) {
    asks.push(prompts);
    return { answers: prompts.map((q) => {
      const v = new Float32Array(size.w * size.h);
      for (const t of truths) if (q.pos.some(([x, y]) => t[Math.min(size.h - 1, Math.floor(y * size.h)) * size.w + Math.min(size.w - 1, Math.floor(x * size.w))])) for (let i = 0; i < v.length; i++) if (t[i]) v[i] = 1;
      const m = { w: size.w, h: size.h, v, cell: 1 }, all = { ...m, v: new Float32Array(v.length).fill(1) };
      return { map: m, score: 0.9, cands: [{ map: m, score: 0.8, area: 0 }, { map: m, score: 0.9, area: 0 }, { map: all, score: 0.5, area: 1 }] };
    }) };
  } };
  return { svc, asks };
};
const resolverOf = (g, heat, sam) => partResolver(reg, () => g, (p) => defaultChain(reg, p), { heat, size, painted: [], parts: g.parts, related, inner: INNER, paired: PAIRED, sam: { line: () => sam } }, new Map());
const on = (m) => { const o = []; for (let i = 0; i < m.v.length; i++) if (m.v[i] >= 0.5) o.push(i); return o; };

test('the full body template: every part the head outputs once, a frame titled with its name holding its nodes, valid and wired', () => {
  const g = templateFlow(reg, 'Full body', PRIORITY);
  const v3 = PARTS.filter((p) => !['slit', 'anus', 'body', 'other'].includes(p) && !RETIRED[p]);
  assert.deepEqual([...g.parts].sort(), [...v3].sort(), 'every v3 part the head outputs, no retired name');
  assert.ok(g.parts.every((p) => familyOf(p)), 'every part has a family');
  assert.equal(compile(g, reg).diags.filter((d) => d.severity === 'error').length, 0);
  assert.equal(g.frames.length, g.parts.length);
  for (const part of g.parts) {
    const f = g.frames.find((x) => x.title.toLowerCase() === partWord(part).toLowerCase());
    assert.ok(f, `a frame for ${part}`);
    const mine = g.nodes.filter((n) => n.x >= f.x && n.y >= f.y && n.x < f.x + f.w && n.y < f.y + f.h);
    assert.equal(mine.length, 8, `${part}: its eight nodes inside its frame`);
    assert.ok(mine.some((n) => n.type === 'map.mask' && n.params.part === part) && mine.some((n) => n.type === 'src.heat' && n.params.layer === 'p:' + part));
    assert.ok(new Set(mine.map((n) => n.y)).size <= 2, 'one row (Claimed under Heat)');
  }
  for (const t of ['map.hotspot', 'map.sam', 'map.check', 'map.smooth_edge']) assert.ok(g.nodes.filter((n) => n.type === t).length >= g.parts.length, t);
  const slots = g.nodes.filter((n) => n.type === 'map.sam').map((n) => n.params.slot);
  assert.equal(new Set(slots).size, slots.length, 'every SAM node its own request line');
  const two = templateFlow(reg, 'T', ['hand'], { families: { ...FAMILIES, handsfeet: { ...FAMILIES.handsfeet, sam: { ...FAMILIES.handsfeet.sam, layout: 'two' } } } });
  const sams = two.nodes.filter((n) => n.type === 'map.sam');
  assert.deepEqual(sams.map((n) => n.params.mode), ['points', 'both'], 'two SAM nodes: points, then box and points');
  assert.ok(two.links.some((l) => l.from === sams[0].id && l.to === sams[1].id && l.in === 'box'), "the second's box is the first's answer");
  const trust = g.links.filter((l) => l.in === 'trust');
  assert.equal(trust.length, g.parts.length, 'every Mask takes its Check verdict as Trust');
  assert.ok(g.nodes.filter((n) => n.type === 'map.mask').every((n) => n.params.floor === FAMILIES[familyOf(n.params.part)].floor));
});

test('priority: the stated order, a section right after its owner, rows top to bottom, sections indented under their owner', () => {
  const g = templateFlow(reg, 'Full body', PRIORITY);
  assert.deepEqual(g.priority, PRIORITY.filter((p) => g.parts.includes(p)));
  assert.equal(g.order, 'fixed');
  assert.deepEqual(flowPriority(g, null, INNER), g.priority, 'the flow runs in that order');
  assert.deepEqual(g.priority.slice(0, 3), ['penis', 'knot', 'balls'], 'the sharpest heat first');
  assert.equal(g.priority.at(-2), 'torso', 'the torso is what is left');
  for (const [owner, sec] of Object.entries(INNER)) assert.equal(g.priority.indexOf(sec), g.priority.indexOf(owner) + 1, `${sec} after ${owner}`);
  const frameOf = (p) => g.frames.find((f) => f.title.toLowerCase() === partWord(p).toLowerCase());
  const ys = g.priority.map((p) => frameOf(p).y);
  assert.deepEqual(ys, [...ys].sort((a, b) => a - b));
  assert.ok(frameOf('knot').x > frameOf('penis').x, 'indented');
  // a region keeps the same order
  const legs = templateFlow(reg, 'Legs', TEMPLATES.find((t) => t.name === 'Legs').parts);
  assert.deepEqual(legs.priority, ['foot', 'toes', 'calf', 'thigh']);
});

test('claims: a section stays inside its owner; two overlapping parts never share cells; a part with no heat proposes nothing', () => {
  // penis and its knot (the knot's heat reaches past the penis); hand and foot overlapping; no heat at all for the tail
  const heat = { parts: { penis: layer([[8, 9, 5]]), knot: layer([[11, 9, 3]]), hand: layer([[22, 8, 4]]), foot: layer([[26, 8, 4]]) }, tags: {} };
  const truth = [disc(8, 9, 4), disc(12, 9, 2.5), disc(22, 8, 3.5), disc(25.5, 8, 3.5)];
  const g = templateFlow(reg, 'Test', ['penis', 'knot', 'hand', 'foot', 'tail']), { svc, asks } = fakeSam(truth), r = resolverOf(g, heat, svc);
  const m = Object.fromEntries(g.parts.map((p) => [p, r(p)?.out]));
  assert.ok(on(m.penis.mask).length > 0 && on(m.hand.mask).length > 0 && on(m.foot.mask).length > 0);
  assert.equal(m.penis.mask.w, size.w, 'at the mask grid');
  assert.ok(on(m.knot.mask).length > 0 && on(m.knot.mask).every((i) => m.penis.mask.v[i] >= 0.5), 'the knot inside the penis');
  assert.ok(!on(m.foot.mask).some((i) => m.hand.mask.v[i] >= 0.5), 'the foot gives way to the hand');
  assert.ok(asks.some((ps) => ps.some((q) => q.neg.length > 0)), 'the claimed hand went to SAM as negatives');
  assert.ok(asks.every((ps) => ps.every((q) => !q.box)) && asks.some((ps) => ps.some((q) => q.mask)), 'points only (no box from a hot core), refined with its own answer');
  assert.ok(!m.tail || on(m.tail.mask).length === 0, 'no heat: no proposal');
});

test('the Floor: a verdict under it leaves no proposal rather than a wrong one', () => {
  const heat = { parts: { hand: layer([[16, 9, 4]]) }, tags: {} };
  const wrong = [Float32Array.from({ length: size.w * size.h }, (_, i) => ((i % size.w) < 100 ? 1 : 0))];   // SAM spills over half the picture
  const strict = { ...FAMILIES, handsfeet: { ...FAMILIES.handsfeet, floor: 0.95 } }, lax = { ...FAMILIES, handsfeet: { ...FAMILIES.handsfeet, floor: 0 } };
  const run = (fams) => resolverOf(templateFlow(reg, 'T', ['hand'], { families: fams }), heat, fakeSam(wrong).svc)('hand').out;
  const a = run(lax), b = run(strict);
  assert.ok(on(a.mask).length > 0 && Number.isFinite(a.trust) && a.trust < 0.95);
  assert.equal(on(b.mask).length, 0);
});

test('the template serializes and loads: same parts, priority, frames and result', () => {
  const g = templateFlow(reg, 'Genitals', TEMPLATES.find((t) => t.name === 'Genitals').parts);
  const { graphs: [h] } = parseGraphs(JSON.parse(JSON.stringify(serializeGraphs([g]))), reg);
  assert.deepEqual(h.parts, g.parts); assert.deepEqual(h.priority, g.priority);
  assert.deepEqual(h.frames.map((f) => f.title), g.frames.map((f) => f.title));
  assert.equal(h.nodes.length, g.nodes.length); assert.equal(h.links.length, g.links.length);
  const heat = { parts: { penis: layer([[8, 9, 5]]), balls: layer([[14, 11, 3]]) }, tags: {} }, truth = [disc(8, 9, 4), disc(14, 11, 2.5)];
  const a = resolverOf(g, heat, fakeSam(truth).svc)('balls').out.mask, b = resolverOf(h, heat, fakeSam(truth).svc)('balls').out.mask;
  assert.deepEqual(on(a), on(b));
});

// ---- the painter's New flow: a template made for the parts with no chain of their own ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MC;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
});
after(() => server?.close());
const fakeApp = (init = {}) => { const s = { ...init }; return { s, settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } } }; };

test('New flow from a template: a flow with frames for the parts with no chain; his own chains left alone and named; one undo step', () => {
  const c = new MC.MaskChains(fakeApp());
  c.setPart('head');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id;
  c.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.3 } } : n)) }));
  const own = c.stored.head;
  const r = c.newTemplate('Head and neck', { keep: true });
  assert.deepEqual(r.kept, ['head']); assert.deepEqual(r.parts, ['tongue', 'neck', 'neckbulge']);
  assert.equal(c.stored.head, own, 'his head chain untouched');
  const f = c.flowOf('neck');
  assert.ok(f && c.flowOf('tongue') === f && f.frames.length === 3);
  c.undo();
  assert.equal(c.flowOf('neck'), null, 'one undo step');
  const r2 = c.newTemplate('Head and neck');
  assert.deepEqual(r2.replaced, ['head']); assert.deepEqual(r2.parts, ['head', 'tongue', 'neck', 'neckbulge']);
  assert.ok(c.stored.head !== own && c.flowOf('head') === c.flowOf('neck'), 'the template takes the head over');
  c.undo();
  assert.equal(c.stored.head, own, 'undo brings his chain back');
  assert.deepEqual(MC.TEMPLATES.map((t) => t.name)[0], 'Full body');
});
