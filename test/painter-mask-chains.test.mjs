// The dataset painter's mask chains (features/labeling/maskchains.svelte.js): one chain per part, stored in the settings, edits and
// undo, copy from another part, Suggest proposals from an edited chain only; the picture window's view modes (heat.js viewPixels). Synthetic heat.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { viewPixels, contourOf, rampAt, MASK_FILL, OVERLAY_MAX } from '../src/features/labeling/heat.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MC, G;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
  G = await server.ssrLoadModule('/src/features/tracking/groups.js');
});
after(() => server?.close());

const fakeApp = (init = {}) => { const s = { ...init }; return { s, settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } } }; };
function cone(w, h, cx, cy, r) {
  const map = new Array(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) map[y * w + x] = Math.round(255 * (1 - d / r)); }
  return map;
}
const heat = { parts: { torso: { w: 16, h: 9, map: cone(16, 9, 5, 4, 4), score: 1 }, hand: { w: 16, h: 9, map: cone(16, 9, 12, 4, 3), score: 1 } }, tags: {} };
const size = { w: 64, h: 36 };

test('one chain per part: unedited parts show today\'s rule and are not stored; an edit stores that part only, undo takes it back', () => {
  const app = fakeApp(), c = new MC.MaskChains(app);
  c.setPart('torso');
  const g0 = c.graph;
  assert.equal(g0.part, 'torso'); assert.equal(g0.id, 'mask-torso');
  assert.equal(c.isEdited(), false);
  const thr = g0.nodes.find((n) => n.type === 'map.threshold').id;
  assert.equal(c.mutate('set level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.7 } } : n)) })), '');
  assert.equal(c.isEdited('torso'), true); assert.equal(c.isEdited('hand'), false);
  assert.deepEqual(app.s['labeling.maskChains'].items.map((g) => g.part), ['torso']);
  c.setPart('hand');
  assert.equal(c.graph.part, 'hand');
  assert.equal(c.graph.nodes.find((n) => n.type === 'map.islands').params.keep, 4, 'hand keeps 4, as Suggest does');
  c.undo();
  assert.equal(c.part, 'torso', 'undo shows the part it changed');
  assert.equal(c.isEdited('torso'), false);
  c.redo();
  assert.equal(c.isEdited('torso'), true);
  // reloaded from the settings
  const c2 = new MC.MaskChains(app);
  assert.equal(c2.stored.torso.nodes.find((n) => n.type === 'map.threshold').params.level, 0.7);
});

test('a scrub is one undo entry; copy from another part; reset goes back to today\'s rule', () => {
  const app = fakeApp(), c = new MC.MaskChains(app);
  c.setPart('torso');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id, set = (v) => (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: v } } : n)) });
  const h = c.gesture('scrub');
  h.update(set(0.6)); h.update(set(0.65)); h.commit();
  assert.equal(c.graph.nodes.find((n) => n.id === thr).params.level, 0.65);
  c.undo();
  assert.equal(c.isEdited('torso'), false, 'one entry for the whole scrub');
  c.redo();
  c.setPart('penis');
  c.copyFrom('torso');
  assert.equal(c.graph.part, 'penis'); assert.equal(c.graph.id, 'mask-penis');
  assert.equal(c.graph.nodes.find((n) => n.type === 'map.threshold').params.level, 0.65);
  assert.equal(c.graph.nodes.find((n) => n.type === 'src.heat').params.layer, '', "'' reads this part: the copy reads penis heat");
  c.reset();
  assert.equal(c.isEdited('penis'), false);
  const { recipes: [rec, knot] } = JSON.parse(c.recipeText());   // the owner's recipe, then its section's (nested by reference)
  assert.equal(rec.part, 'penis'); assert.equal(rec.steps[0].params.layer, 'p:penis');
  assert.equal(knot.part, 'knot'); assert.deepEqual([rec.inner.part, rec.inner.recipe], ['knot', 'knot']); assert.match(rec.inner.rule, /^clip to owner/);
});

test('Suggest: only parts with an edited chain are replaced; names follow the seeder proposal they overlap; a failing chain keeps the seeder', async () => {
  const app = fakeApp(), c = new MC.MaskChains(app);
  const seeder = { groups: [
    { name: 'c2_torso', part: 'torso', poly: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.9], [0.1, 0.9]], score: 0.9, source: 'seeder' },
    { name: 'c1_hand_l', part: 'hand', poly: [[0.6, 0.2], [0.9, 0.2], [0.9, 0.8], [0.6, 0.8]], score: 0.8, source: 'seeder' },
  ] };
  assert.deepEqual(await c.propose(seeder, { heat, size, painted: [] }), seeder, 'no edited chain: nothing changes');
  c.setPart('torso');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id;
  c.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.3 } } : n)) }));
  const out = await c.propose(seeder, { heat, size, painted: [] });
  assert.equal(out.groups.filter((g) => g.part === 'hand')[0], seeder.groups[1], 'hand untouched');
  const t = out.groups.filter((g) => g.part === 'torso');
  assert.equal(t.length, 1);
  assert.equal(t[0].name, 'c2_torso', 'who kept from the overlapped seeder proposal');
  assert.ok(t[0].poly.length >= 3 && t[0].score > 0.3 && t[0].score <= 1);
  c.setPart('hand');
  const heatNode = c.graph.nodes.find((n) => n.type === 'src.heat').id;
  c.mutate('layer', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === heatNode ? { ...n, params: { ...n.params, layer: 't:missing' } } : n)) }));
  const out2 = await c.propose(seeder, { heat, size, painted: [] });
  assert.equal(out2.groups.find((g) => g.part === 'hand'), seeder.groups[1], 'a chain that fails here leaves the seeder proposal');
  assert.equal(await c.propose(seeder, { heat: null, size, painted: [] }), seeder, 'no heat: nothing changes');
});

test('the panel controller: values, status and the source label', async () => {
  const c = new MC.MaskChains(fakeApp());
  c.setPart('torso');
  c.setSources({ heat: { ...heat, source: 'taggerine' }, size, painted: [] });
  await c.evaluate();
  const out = c.output;
  assert.ok(out && out.mask.w === 64);
  assert.match(c.statusOf(out.node).summary, /^1 island$/);
  assert.equal(c.valueOf(c.graph.nodes[0].id, 'score'), 1);
  assert.equal(MC.sourceLabel({ ...heat, source: 'taggerine' }), 'head: taggerine · tags: Hydra');
  assert.equal(MC.sourceLabel({ parts: {}, tags: {} }), 'no head · tags: Hydra');
  assert.equal(JSON.parse(c.recipeText()).recipes[0].source.head, 'taggerine');
  // preview: a node's own map is shown, the Mask node (or none) shows the result
  assert.equal(c.shownMap, out.mask); assert.equal(c.shownTitle, 'Mask');
  const up = c.graph.nodes.find((n) => n.type === 'map.upscale').id;
  c.setProbe(up);
  assert.equal(c.shownMap, c.valueOf(up, 'map')); assert.equal(c.shownTitle, 'Upscale');
  c.setProbe(out.node);
  assert.equal(c.probe, null, 'the Mask node: back to the result');
  c.setProbe(c.graph.nodes[0].id);
  assert.deepEqual(c.probe, { node: c.graph.nodes[0].id, port: 'map' }, 'the Heat source: its map, not its score');
  c.setPreview(false);
  assert.equal(c.probe, null);
});

test('view modes: dither (contour solid, inside at the fill density), overlay, outline, mask, mask over picture, heat', () => {
  const v = new Float32Array(25);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) v[y * 5 + x] = 1;
  v[0] = 0.5 - 1e-3;
  const m = { w: 5, h: 5, v }, A = (px, i) => px.data[i * 4 + 3], RGB = (px, i) => [...px.data.slice(i * 4, i * 4 + 3)];
  assert.equal(contourOf(m).reduce((a, b) => a + b, 0), 8, 'the ring of the 3 x 3, not its middle');
  const d = viewPixels(m, 'dither', [10, 20, 30]);
  assert.equal(A(d, 6), 255); assert.equal(A(d, 12), MASK_FILL); assert.deepEqual(RGB(d, 12), [10, 20, 30]);
  assert.equal(A(d, 0), Math.round(MASK_FILL * v[0]), 'a graded cell: density follows the value');
  assert.equal(A(d, 4), 0);
  const o = viewPixels(m, 'overlay', [10, 20, 30]);
  assert.equal(A(o, 12), Math.round(255 * OVERLAY_MAX)); assert.equal(A(o, 4), 0);
  const t = viewPixels(m, 'outline', [1, 2, 3]);
  assert.equal(A(t, 6), 255); assert.equal(A(t, 12), 0); assert.equal(A(t, 0), 0);
  const k = viewPixels(m, 'mask', [0, 0, 0]);
  assert.deepEqual([...k.data.slice(12 * 4, 12 * 4 + 4)], [255, 255, 255, 255]); assert.deepEqual([...k.data.slice(4 * 4, 4 * 4 + 4)], [0, 0, 0, 255]);
  const p = viewPixels(m, 'over', [0, 0, 0]);
  assert.equal(A(p, 12), 0, 'the picture shows where the map is on'); assert.equal(A(p, 4), 255);
  const hm = viewPixels(m, 'heat', [0, 0, 0]);
  assert.deepEqual(RGB(hm, 12), rampAt(1)); assert.deepEqual(RGB(hm, 4), rampAt(0)); assert.equal(A(hm, 4), 255);
  assert.ok(rampAt(0.5)[1] > rampAt(0)[1] && rampAt(1)[0] > rampAt(0.5)[0], 'the ramp brightens');
  assert.equal(viewPixels(null, 'dither', [0, 0, 0]), null);
});

test('occluded cells show as stripes in overlay and dither only; a chain reading another part copies as the set in order', () => {
  const v = new Float32Array(16); v[0] = 1;
  const occ = { w: 4, h: 4, v: new Float32Array(16).fill(1) };
  const d = viewPixels({ w: 4, h: 4, v }, 'dither', [9, 9, 9], occ);
  assert.deepEqual([...d.data.slice(4, 8)], [255, 255, 255, 220], 'cell (1, 0): a stripe');
  assert.equal(d.data[2 * 4 + 3], 0, 'cell (2, 0): between stripes');
  assert.equal(viewPixels({ w: 4, h: 4, v }, 'outline', [9, 9, 9], occ).data[7], 0, 'outline: no stripes');
  const c = new MC.MaskChains(fakeApp());
  c.setPart('torso');
  c.mutate('read penis', (g) => ({ ...g, nodes: [...g.nodes, { id: 'pr', type: 'src.part', tv: 1, x: 0, y: 300, params: { part: 'penis' } }],
    links: [...g.links, { id: 'lx', from: 'pr', out: 'map', to: g.nodes.find((n) => n.type === 'map.mask').id, in: 'occluded' }] }));
  const set = JSON.parse(c.recipeText());
  assert.equal(set.format, 'pawscript-mask-recipes');
  assert.deepEqual(set.order, ['penis', 'torso', 'stomachbulge']);
  assert.deepEqual(set.recipes[1].depends, ['penis']);
  assert.equal(set.recipes[1].steps.find((s) => s.op === 'src.part').params.part, 'penis');
  assert.deepEqual(c.orderOf(['torso', 'penis']).order, ['penis', 'torso']);
});

test('the SAM line: answers cached by picture and prompt, a newer ask replaces an older one not sent, sent at once unless the chain was just edited', async () => {
  const SS = (await server.ssrLoadModule('/src/features/labeling/masksam.svelte.js'));
  const sent = [], timers = [];
  let release;
  const job = (req) => { sent.push(req); return new Promise((r) => { release = () => r({ result: { masks: [{ mask: { w: 2, h: 1, rle: [15, 1, 0, 1] }, score: 0.9, area: 0.5 }, { mask: { w: 2, h: 1, rle: [15, 2] }, score: 0.7, area: 1 }] } }); }); };
  const svc = new SS.SamService(job, { wait: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clear: () => {} });
  const pic = { id: 'k1', image: 'P.png' }, v = svc.view(pic), line = v.line(7), other = v.line(8), elsewhere = svc.view({ id: 'k2', image: 'Q.png' });
  const p1 = [{ pos: [[0.1, 0.1]], neg: [], box: null }], p2 = [{ pos: [[0.2, 0.2]], neg: [], box: null }];
  assert.equal(v.line(7), line, 'one object per line');
  assert.ok(line.ask(p1, 'best').pending);
  assert.equal(svc.pending, 0, 'ask writes no state while a node evaluates');
  await Promise.resolve();
  assert.equal(svc.pending, 1, 'the count lands after the evaluation');
  assert.equal(timers.at(-1).ms, 0, 'no edit: it goes out at once');
  assert.ok(line.ask(p2, 'best').pending, 'the same node asks again before the send');
  assert.equal(svc.view(pic), v, 'no answer yet: the same view');
  timers.at(-1).f();
  await Promise.resolve();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].pos, [[0.2, 0.2]], 'only the newest prompt of that node went out');
  assert.equal(sent[0].image, 'P.png'); assert.equal(sent[0].cmd, 'segment');
  release(); await svc.sending;
  assert.notEqual(svc.view(pic), v, 'an answer: a new view of that picture');
  assert.notEqual(svc.view(pic).line(7), line, 'and a new object for the line that asked (cache keys change)');
  assert.equal(svc.view(pic).line(8), other, 'another node on the same picture keeps its line');
  assert.equal(svc.view({ id: 'k2', image: 'Q.png' }), elsewhere, 'another picture keeps its view');
  const a = svc.view(pic).line(7).ask(p2, 'best');
  assert.equal(a.answers[0].score, 0.9);
  assert.equal(svc.view(pic).line(7).ask(p2, 'largest').answers[0].score, 0.7, 'Take changes without a new request');
  assert.equal(sent.length, 1);
  assert.equal(SS.samKey(pic, p2[0]), SS.samKey({ id: 'k1', image: 'other' }, p2[0]), 'keyed by the picture id');
  // a chain edit: asks wait for its quiet period, each edit restarts it
  svc.edit();
  svc.view(pic).line(7).ask([{ pos: [[0.3, 0.3]], neg: [], box: null }], 'best');
  assert.equal(timers.at(-1).ms, SS.SAM_DEBOUNCE_MS, 'just edited: the ask waits');
  svc.edit();
  timers.at(-1).f(); await Promise.resolve();
  assert.equal(sent.length, 2, 'sent once the quiet period passed');
  release(); await svc.sending;
  // the refine pass: a mask prompt goes out as {w, h, rle} and is part of the key
  const withMask = { ...p2[0], mask: { w: 2, h: 1, v: Float32Array.from([1, 0]) } };
  assert.notEqual(SS.samKey(pic, withMask), SS.samKey(pic, p2[0]));
  svc.view(pic).line(8).ask([withMask], 'best');
  timers.at(-1).f(); await Promise.resolve();
  assert.deepEqual(Object.keys(sent.at(-1).mask).sort(), ['h', 'rle', 'w']); assert.equal(sent.at(-1).mask.w, 2);
  release(); await svc.sending;
  assert.notEqual(SS.samKey(pic, p2[0]), SS.samKey({ id: 'k2', image: 'P.png' }, p2[0]));
  // a refusal passes the prompt with its reason
  const bad = new SS.SamService(async () => ({ error: 'segment needs SAM 2' }), { wait: (f) => { f(); return 0; }, clear: () => {} });
  bad.view(pic).line(1).ask(p1, 'best');
  await bad.sending;
  assert.match(bad.view(pic).line(1).ask(p1, 'best').error, /needs SAM 2/);
});

test("the SAM line sends the picture on screen first, then the visible ones, a picture's prompts together", async () => {
  const SS = (await server.ssrLoadModule('/src/features/labeling/masksam.svelte.js'));
  const sent = [], timers = [];
  const svc = new SS.SamService(async (req) => { sent.push(req.image); return { result: { masks: [{ mask: { w: 2, h: 1, rle: [15, 2] }, score: 0.9, area: 1 }] } }; }, { wait: (f) => { timers.push(f); return timers.length; }, clear: () => {} });
  const rank = { S: 0, V: 1 };
  svc.rank = (id) => rank[id] ?? 2;
  const q = (x) => [{ pos: [[x, 0.5]], neg: [], box: null }];
  for (const id of ['H', 'V', 'S']) svc.view({ id, image: id }).line(1).ask(q(0.1), 'best');
  svc.view({ id: 'V', image: 'V' }).line(2).ask(q(0.2), 'best');
  timers.at(-1)(); await svc.sending;
  assert.deepEqual(sent, ['S', 'V', 'V', 'H']);
  assert.equal(svc.busy('H'), false);
});

test('flows: one graph making several parts, each part\'s chain brought in, evaluated once, split out again; stored one-part chains load as flows of one', async () => {
  const app = fakeApp(), c = new MC.MaskChains(app);
  c.setPart('torso');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id;
  c.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.3 } } : n)) }));
  c.newFlow('front', ['torso', 'hand']);
  const f = c.flowOf('torso');
  assert.ok(f && c.flowOf('hand') === f, 'one graph for both parts');
  assert.deepEqual(MC.flowParts(f), ['torso', 'hand']);
  assert.ok(f.nodes.some((n) => n.type === 'map.threshold' && n.params.level === 0.3), "torso's own chain came in, his edit kept");
  assert.deepEqual(f.nodes.filter((n) => n.type === 'map.mask').map((n) => n.params.part).sort(), ['hand', 'torso']);
  assert.ok(f.nodes.filter((n) => n.type === 'src.heat').every((n) => /^p:/.test(n.params.layer)), 'each Heat names its part');
  // both outputs from one evaluation: the second part's nodes all come from the cache
  const resolve = c.resolverFor({ heat, size, painted: [], parts: ['torso', 'hand'] });
  const rt = resolve('torso'), rh = resolve('hand');
  assert.ok(rt.out && rh.out && rt.out.node !== rh.out.node);
  const torsoMask = f.nodes.find((n) => n.type === 'map.mask' && n.params.part === 'torso').id, handMask = rh.out.node;
  assert.ok(!rh.result.values.has(`${torsoMask}:mask`) && !rt.result.values.has(`${handMask}:mask`), 'each part runs its own branch (with its own claim)');
  // stored as one graph with its parts; reloaded the same
  const saved = app.s['labeling.maskChains'].items;
  assert.equal(saved.length, 1); assert.deepEqual(saved[0].parts, ['torso', 'hand']);
  const c2 = new MC.MaskChains(app);
  assert.equal(c2.flowOf('hand'), c2.flowOf('torso'));
  // split hand out: its own chain, the flow keeps torso (one left: a chain of its own)
  c.splitPart('hand');
  assert.equal(c.flowOf('hand'), null); assert.deepEqual(MC.flowParts(c.stored.hand), ['hand']);
  assert.ok(!c.stored.torso.nodes.some((n) => n.type === 'map.mask' && n.params.part === 'hand'));
  c.undo();
  assert.ok(c.flowOf('hand'), 'undo puts the flow back');
  c.undo();
  assert.equal(c.flowOf('torso'), null, 'and before it, the one-part chains'); assert.equal(c.stored.torso.nodes.find((n) => n.id === thr).params.level, 0.3);
  // a one-part chain stored before flows (`part`, no `parts`) loads as a flow of one
  const old = fakeApp({ 'labeling.maskChains': { v: 1, items: [{ ...c.defaultOf('tail'), parts: undefined, part: 'tail', id: 'mask-tail' }] } });
  const c3 = new MC.MaskChains(old);
  assert.deepEqual(MC.flowParts(c3.stored.tail), ['tail']);
});

test('flow order: a flow reading another flow\'s part runs after it; inside a flow its own parts are graph order', () => {
  const c = new MC.MaskChains(fakeApp());
  c.newFlow('a', ['torso', 'hand']);
  c.setPart('penis');
  c.mutate('read hand', (g) => ({ ...g, nodes: [...g.nodes, { id: 'pr', type: 'src.part', tv: 1, x: 0, y: 300, params: { part: 'hand' } }] }));
  assert.deepEqual(c.orderOf(['penis', 'torso', 'hand']).order.indexOf('penis') > c.orderOf(['penis', 'torso', 'hand']).order.indexOf('hand'), true);
  c.setPart('torso');
  c.mutate('read own', (g) => ({ ...g, nodes: [...g.nodes, { id: 'own', type: 'src.part', tv: 1, x: 0, y: 900, params: { part: 'hand' } }] }));
  assert.deepEqual(c.orderOf(['torso', 'hand']).cycles, [], 'a read of its own part is no dependency');
  const rec = JSON.parse(c.recipeText()).recipes[0];
  assert.deepEqual(rec.parts, ['torso', 'hand']); assert.deepEqual(Object.keys(rec.inner), ['torso', 'hand'], 'each owner nests its section'); assert.deepEqual(Object.keys(rec.outputs).sort(), ['hand', 'torso'], 'one recipe, an output per part');
});

test('the taggerine re-grid is offered, never applied by itself: Rescale once and undo, Keep remembered, an edited chain is never asked', () => {
  const c0 = new MC.MaskChains(fakeApp());
  const chain = (part, extra = {}) => ({ ...c0.defaultOf(part), id: 'mask-' + part, part, parts: [part], ...extra });
  const app = fakeApp({ 'labeling.maskChains': { v: 1, items: [chain('penis'), chain('balls'), chain('head'), chain('taint', { grid: { source: 'taggerine', w: 64, h: 36 } })] } });
  const before = JSON.stringify(app.s['labeling.maskChains']);
  const c = new MC.MaskChains(app), r = (part) => c.stored[part].nodes.find((n) => n.type === 'map.smooth').params.radius;
  assert.ok(Math.abs(r('penis') - 1000 / 43) < 1e-3, 'load applies nothing'); assert.equal(JSON.stringify(app.s['labeling.maskChains']), before, 'nor saves');
  c.setPart('penis'); assert.equal(c.regridNotice, true);
  c.setPart('balls'); assert.equal(c.regridNotice, false, 'balls is never asked');
  c.setPart('taint'); assert.equal(c.regridNotice, false, 'an edited (stamped) chain is never asked');
  c.setPart('penis'); c.regrid();
  assert.ok(Math.abs(r('penis') - 1000 / 64) < 1e-3, 'one taggerine cell'); assert.equal(c.stored.penis.regrid, 'taggerine'); assert.equal(c.regridNotice, false);
  c.regrid(); assert.ok(Math.abs(r('penis') - 1000 / 64) < 1e-3, 'exactly once');
  c.undo(); assert.ok(Math.abs(r('penis') - 1000 / 43) < 1e-3, 'undone exactly'); assert.equal(c.regridNotice, true, 'the offer comes back');
  c.setPart('head'); c.keepSizes();
  assert.equal(c.regridNotice, false);
  assert.equal(new MC.MaskChains(app).stored.head.regrid, 'kept', 'Keep is remembered');
  c.setPart('balls'); c.setSources({ heat: { parts: { balls: { w: 64, h: 36, map: new Array(64 * 36).fill(0), score: 1 } }, tags: {}, source: 'taggerine' }, size, painted: [] });
  c.mutate('touch', (g) => ({ ...g, name: 'b2' }));
  assert.deepEqual(c.stored.balls.grid, { source: 'taggerine', w: 64, h: 36 }, 'edits record their grid');
});

// ---- claims inside a flow: who goes first takes its cells from the parts after it ----
const HW = 16, HH = 9;
const layerAt = (cones) => { const map = new Array(HW * HH).fill(0); for (const [cx, cy, r, pk = 1] of cones) cone(HW, HH, cx, cy, r).forEach((v, i) => { map[i] = Math.max(map[i], Math.round(v * pk)); }); return { w: HW, h: HH, map, score: 1 }; };
const on = (m) => { const o = []; for (let i = 0; i < m.v.length; i++) if (m.v[i] >= 0.5) o.push(i); return o; };

test('claims: the parts before take their cells out of the later ones; sections stay inside their owner; a part claimed away says by whom', () => {
  const heat = { parts: { penis: layerAt([[6, 4, 5]]), balls: layerAt([[9, 4, 4, 0.9]]), knot: layerAt([[7, 4, 3]]), taint: layerAt([[6, 4, 2, 0.8]]) }, tags: {} };
  const c = new MC.MaskChains(fakeApp());
  c.setPart('penis'); c.newFlow('genitals', ['balls', 'penis', 'knot', 'taint']);
  assert.deepEqual(c.flowOf('penis').priority.slice(0, 4), ['penis', 'knot', 'balls', 'taint'], "the genitals preset's order, penis first");
  const resolve = c.resolverFor({ heat, size, painted: [], parts: ['penis', 'balls', 'knot', 'taint'] });
  const p = resolve('penis').out.mask, b = resolve('balls').out.mask, k = resolve('knot').out.mask, t = resolve('taint').out;
  assert.ok(on(p).length && on(b).length);
  assert.ok(!on(b).some((i) => p.v[i] >= 0.5), 'balls never overlaps the penis');
  assert.ok(on(k).length && on(k).every((i) => p.v[i] >= 0.5), 'the knot is clipped to its owner, not claimed away');
  assert.equal(on(t.mask).length, 0); assert.ok(t.claimedBy.includes('penis') && !t.claimedBy.includes('balls'), 'the taint under the penis: nothing, and by whom');
  // claims off: parts may overlap again
  c.setPart('penis'); c.setFlow({ claims: 'off' });
  const r2 = c.resolverFor({ heat, size, painted: [], parts: ['penis', 'balls'] });
  assert.ok(on(r2('balls').out.mask).some((i) => r2('penis').out.mask.v[i] >= 0.5), 'claims off: the overlap is back');
  c.undo(); assert.notEqual(c.flowOf('penis').claims, 'off');
  // fixed priority moved: balls first, now the penis yields
  c.movePriority('balls', -1); c.movePriority('balls', -1);
  assert.equal(c.priority[0], 'balls');
  const r3 = c.resolverFor({ heat, size, painted: [], parts: ['penis', 'balls'] });
  const b3 = r3('balls').out.mask, p3 = r3('penis').out.mask;
  assert.ok(!on(p3).some((i) => b3.v[i] >= 0.5), 'the penis gives way to balls');
});

test('claims: cleanest first ranks the parts per picture by how clean their heat is', () => {
  const messy = { w: HW, h: HH, map: Array.from({ length: HW * HH }, (_, i) => ((i * 37) % 11 < 4 ? 160 : 0)), score: 1 };
  const heat = { parts: { torso: messy, hand: layerAt([[8, 4, 4]]) }, tags: {} };
  const c = new MC.MaskChains(fakeApp());
  c.setPart('torso'); c.newFlow('front', ['torso', 'hand']);
  c.setSources({ heat, size, painted: [] });
  assert.deepEqual(c.priority, ['torso', 'hand'], 'fixed: the order they were picked in');
  c.setFlow({ order: 'cleanest' });
  assert.deepEqual(c.priority, ['hand', 'torso'], 'the clean hand goes first');
  assert.ok(c.cleanness.hand > c.cleanness.torso);
});

test('Seed and grow: a flow of Hotspot, Inscribed, SAM, Smooth edge per part; Claimed keeps the later part off the earlier one', () => {
  const heat = { parts: { penis: layerAt([[4, 4, 3]]), balls: layerAt([[11, 4, 3, 0.9]]) }, tags: {} };
  const asks = [];
  // a SAM that overgrows: a disc twice the prompt box around its center, at the mask grid
  const svc = { keep() {}, ask(prompts) {
    asks.push(prompts);
    return { answers: prompts.map((q) => {
      const [x0, y0, x1, y1] = q.box, cx = (x0 + x1) / 2 * size.w, cy = (y0 + y1) / 2 * size.h, r = Math.max((x1 - x0) * size.w, (y1 - y0) * size.h, 4) * 1.5;
      return { map: { w: size.w, h: size.h, v: Float32Array.from({ length: size.w * size.h }, (_, i) => (Math.hypot((i % size.w) - cx, Math.floor(i / size.w) - cy) <= r ? 1 : 0)), cell: 1 }, score: 0.9 };
    }) };
  } };
  const c = new MC.MaskChains(fakeApp());
  c.sam = { view: () => ({ line: () => svc }), edit() {} };
  c.setPart('penis'); c.newFlow('genitals', ['penis', 'balls'], { seed: true });
  const f = c.flowOf('penis');
  for (const t of ['src.claimed', 'map.hotspot', 'map.inscribed', 'map.sam', 'map.smooth_edge']) assert.equal(f.nodes.filter((n) => n.type === t).length, 2, t);
  const heatToHot = f.links.filter((l) => f.nodes.find((n) => n.id === l.from).type === 'src.heat' && l.in !== 'score').map((l) => f.nodes.find((n) => n.id === l.to).type);
  assert.deepEqual([...new Set(heatToHot)], ['map.hotspot'], 'Hotspot is the first node after Heat');
  const resolve = c.resolverFor({ heat, size, painted: [], parts: ['penis', 'balls'] });
  const p = resolve('penis').out.mask, b = resolve('balls').out.mask;
  assert.equal(p.w, size.w, 'at the mask grid');
  assert.ok(on(p).length > 0);
  assert.ok(!on(b).some((i) => p.v[i] >= 0.5), 'balls never reaches into the penis');
  assert.ok(asks.some((ps) => ps.some((q) => q.neg.length > 0)), 'the claimed penis went to SAM as negatives');
  c.undo(); assert.equal(c.flowOf('penis'), null, 'one undo step');
});

// ---- inner sections (groups.js INNER) nested on their owner's proposals ----
const sheat = { parts: { penis: { w: 16, h: 9, map: cone(16, 9, 6, 4, 4), score: 1 }, knot: { w: 16, h: 9, map: cone(16, 9, 7, 4, 2), score: 1 } }, tags: {} };
const cellsOn = (a) => [...a].map((x, i) => (x >= 0.5 ? i : -1)).filter((i) => i >= 0);

test('Suggest: an edited owner chain proposes its section as the Alt brush stores it; Accept keeps it', async () => {
  const c = new MC.MaskChains(fakeApp());
  c.setPart('penis');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id;
  c.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.4 } } : n)) }));
  const out = await c.propose({ groups: [] }, { heat: sheat, size, painted: [] }), p = out.groups.find((g) => g.part === 'penis');
  assert.ok(p.knot?.rle, 'the proposal carries its knot');
  assert.ok(!out.groups.some((g) => g.part === 'knot'), 'never a knot proposal of its own');
  const stored = G.suggestedGroups(out, 0, [], (poly) => G.encodeMask(G.rasterPoly(poly, size)))[0];
  const { knot: _, ...bare } = stored, piece = G.decodeMask(p.knot).a;   // eslint-disable-line no-unused-vars
  assert.deepEqual(stored.knot, G.clipSection(G.withSection(bare, piece, size)).knot, 'the painter\'s own helpers give the same section');
  assert.ok(cellsOn(G.sectionOf(stored, size)).every((i) => G.maskOf(stored, size).a[i] >= 0.5), 'inside its owner');
});

test('Suggest: a section with an edited chain nests on the seeder\'s owner groups, replacing the seeder\'s section', async () => {
  const c = new MC.MaskChains(fakeApp());
  c.setPart('knot');
  const thr = c.graph.nodes.find((n) => n.type === 'map.threshold').id;
  c.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.3 } } : n)) }));
  const seeder = { groups: [{ name: 'c1_penis', part: 'penis', poly: [[0.1, 0.1], [0.7, 0.1], [0.7, 0.9], [0.1, 0.9]], source: 'seeder', section: { part: 'knot', poly: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]] } }] };
  const out = await c.propose(seeder, { heat: sheat, size, painted: [] });
  assert.equal(out.groups.length, 1); assert.ok(out.groups[0].knot?.rle); assert.equal(out.groups[0].section, undefined);
  assert.ok(G.decodeMask(out.groups[0].knot).a[18 * 64 + 30] >= 0.5, 'the chain\'s knot, at the knot heat');
});

test('a flow of penis and knot evaluates each once; the Mask counts section islands outside; parts listed owner then section', async () => {
  const { createRegistry } = await server.ssrLoadModule('/src/lib/graph/model.js'), { MAP_NODES } = await server.ssrLoadModule('/src/lib/graph/nodes/map.js');
  const c = new MC.MaskChains(fakeApp()), runs = {};
  c.registry = createRegistry(MAP_NODES.map((d) => (d.type === 'map.mask' ? { ...d, eval: (ins, p, ctx) => { runs[p.part] = (runs[p.part] || 0) + 1; return d.eval(ins, p, ctx); } } : d)));
  c.setPart('penis');
  c.newFlow('g', ['penis', 'knot']);
  c.setSources({ heat: sheat, size, painted: [] });
  await c.evaluate();
  assert.deepEqual(runs, { penis: 1, knot: 1 });
  assert.ok(c.finalOut.inner?.map, 'the knot nested on the penis'); assert.equal(c.shownInner.part, 'knot');
  // wire the knot heat (a far blob too) into the penis Mask's Inner: wired replaces auto, the far blob is counted on the node
  const far = { ...sheat, parts: { ...sheat.parts, knot: { ...sheat.parts.knot, map: sheat.parts.knot.map.map((v, i) => Math.max(v, i === 15 ? 255 : 0)) } } };
  c.setSources({ heat: far, size, painted: [] });
  const mk = c.graph.nodes.find((n) => n.type === 'map.mask' && n.params.part === 'penis').id;
  c.mutate('wire', (g) => ({ ...g, nodes: [...g.nodes, { id: 'kh', type: 'src.heat', tv: 2, x: 0, y: 900, params: { layer: 'p:knot' } }, { id: 'kt', type: 'map.threshold', tv: 1, x: 200, y: 900, params: { level: 0.5, low: 0.5 } }],
    links: [...g.links, { id: 'k1', from: 'kh', out: 'map', to: 'kt', in: 'map' }, { id: 'k2', from: 'kt', out: 'map', to: mk, in: 'inner' }] }));
  await c.evaluate();
  assert.match(c.statusOf(mk).summary, /1 outside$/);
  assert.deepEqual(MC.nestOrder(['knot', 'torso', 'penis', 'tail']), ['torso', 'penis', 'knot', 'tail']);
  assert.deepEqual(MC.nestOrder(['knot', 'tail']), ['knot', 'tail'], 'no owner listed: where it was');
});

test('the picture window draws the nested section in its own color inside the owner (modes that show the picture)', () => {
  const m = { w: 4, h: 4, v: new Float32Array(16).fill(1) }, s = { w: 4, h: 4, v: new Float32Array(16) };
  s.v[5] = 1;
  const sec = { map: s, rgb: [1, 2, 3] };
  assert.deepEqual([...viewPixels(m, 'overlay', [9, 9, 9], null, null, sec).data.slice(20, 23)], [1, 2, 3]);
  assert.deepEqual([...viewPixels(m, 'dither', [9, 9, 9], null, null, sec).data.slice(20, 24)], [1, 2, 3, 255], 'its own edge');
  assert.deepEqual([...viewPixels(m, 'mask', [9, 9, 9], null, null, sec).data.slice(20, 23)], [255, 255, 255], 'the map alone: no section');
  const P = paintedOf(G);
  assert.deepEqual(P.map((x) => x.part), ['penis', 'knot'], 'a painted section is a map of its own part');
});
const paintedOf = (Gm) => { const g = Gm.withSection({ name: 'c1_penis', part: 'penis', poly: [[0, 0], [1, 0], [1, 1], [0, 1]] }, new Float32Array(64 * 36).fill(1), size); return MC.paintedMaps([g], size); };
