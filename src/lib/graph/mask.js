// Mask chains (the dataset painter's heat -> mask playground): the painter's picture as graph sources, one synchronous run of a
// part's chain, its proposals, and the flat recipe a later slice turns into fixed code. Pure: no DOM, no app; the painter
// passes plain values in. test/graph-map.test.mjs.

import { compile, evaluateSteps, createCache } from './eval.js';
import { applyPreset, emptyGraph } from './model.js';
import { maskPreset } from './presets.js';
import { rankIslands, morph, resize, resampleTo, components, toCells, cleanliness, growSam } from './nodes/map.js';
import { tokenOf } from './eval.js';

const layerMaps = new WeakMap(), layerSrcs = new WeakMap(), bodyMaps = new WeakMap(), paintMaps = new WeakMap(), sizes = new Map();
/** A seed_heat layer {w, h, map: 0..255[]} as a map (one per layer object, so the graph's cache keys stay stable). */
export function layerMap(l) {
  let m = layerMaps.get(l);
  if (!m) {
    const v = new Float32Array(l.w * l.h);
    for (let i = 0; i < v.length; i++) v[i] = (l.map[i] ?? 0) / 255;
    layerMaps.set(l, (m = { w: l.w, h: l.h, v, cell: 1 }));
  }
  return m;
}
const okLayer = (l) => !!l && l.w > 0 && l.h > 0 && l.map?.length === l.w * l.h;

/**
 * The sources a mask chain reads, for one picture and one part.
 * heat: seed_heat's answer {parts: {name: {w, h, map, score}}, tags: {name: {w, h, map, p}}} | null; part: the chain's part;
 * size: the painter's mask size {w, h}; painted: [{name, part, w, h, a: Float32Array 0..1}] (the painted groups, decoded).
 * get(kind, ref): 'heat' (ref 'p:<part>' | 't:<tag>' | '' = this part) -> {map, score} | 'body' -> map | 'size' -> {w, h}
 *   | 'painted' (ref a group name | '' = this part's groups) -> map | 'part' (ref a part) -> partOf(ref): {map, count, cycle?}
 *   | 'sam' (ref the node's slot) -> that node's line on this picture ({ask, keep}; sam: features/labeling/masksam.svelte.js view)
 *   | 'section' -> the heat of this part's inner section (inner: {owner: section}) | undefined.
 *   Missing: undefined. parts: the part names a Part result node offers.
 */
export function makeMaskSources({ heat = null, part = '', size = null, painted = [], partOf = null, parts = [], sam = null, flowParts = [], related = null, claim = null, paired = [], pixels = null, inner = {} } = {}) {
  const layerOf = (ref) => {
    const id = ref || 'p:' + part, l = id.startsWith('t:') ? heat?.tags?.[id.slice(2)] : heat?.parts?.[id.slice(2)];
    if (!okLayer(l)) return undefined;
    if (!layerSrcs.has(l)) layerSrcs.set(l, Object.freeze({ map: layerMap(l), score: Number(id.startsWith('t:') ? l.p : l.score) || 0 }));
    const src = layerSrcs.get(l);
    return claim && id === 'p:' + part ? claimedLayer(src, claim) : src;   // this part's heat: never where the parts before it are
  };
  const body = () => {
    if (!heat) return undefined;
    let m = bodyMaps.get(heat);
    if (!m) {
      const L = Object.values(heat.parts || {}).filter(okLayer);
      if (!L.length) return undefined;
      const { w, h } = L[0], v = new Float32Array(w * h);
      for (const l of L) if (l.w === w && l.h === h) for (let i = 0; i < v.length; i++) v[i] = Math.max(v[i], l.map[i] / 255);
      bodyMaps.set(heat, (m = { w, h, v, cell: 1 }));
    }
    return m;
  };
  const paintedMap = (ref) => {
    const list = (painted || []).filter((g) => g.a?.length === g.w * g.h && (ref ? g.name === ref : g.part === part));
    if (!list.length) return undefined;
    const key = list.length === 1 ? list[0] : painted;
    let byRef = paintMaps.get(key);
    if (!byRef) paintMaps.set(key, (byRef = new Map()));
    const k = ref || 'part:' + part;
    if (!byRef.has(k)) {
      const { w, h } = list[0], v = new Float32Array(w * h);
      for (const g of list) if (g.w === w && g.h === h) for (let i = 0; i < v.length; i++) v[i] = Math.max(v[i], g.a[i] >= 0.5 ? 1 : 0);
      byRef.set(k, { w, h, v, cell: 1 });
    }
    return byRef.get(k);
  };
  // Other parts: the per-cell top of other parts' heat (in a flow, its other parts unless named), or of the named parts' results
  const othersMemo = new Map();
  const othersMap = (ref) => {
    if (othersMemo.has(ref)) return othersMemo.get(ref);
    const [use, only, exclude] = String(ref || '').split('|'), list = (s) => s.split(/[\s,]+/).filter(Boolean), not = new Set([part, ...list(exclude || '')]);
    let names = list(only || '');
    if (!names.length && use !== 'result') names = (flowParts.length > 1 ? flowParts : Object.keys(heat?.parts || {}));
    names = names.filter((n) => !not.has(n));
    const maps = names.map((n) => (use === 'result' ? partOf?.(n)?.map : layerOf('p:' + n)?.map)).filter(Boolean);
    let m;
    if (maps.length) {
      const { w, h } = maps[0], v = new Float32Array(w * h);
      for (const x of maps) if (x.w === w && x.h === h) for (let i = 0; i < v.length; i++) if (x.v[i] > v[i]) v[i] = x.v[i];
      m = { w, h, v, cell: maps[0].cell ?? 1 };
    }
    othersMemo.set(ref, m);
    return m;
  };
  const sizeOf = () => {
    if (!size) return undefined;
    const k = `${size.w}x${size.h}`;
    if (!sizes.has(k)) sizes.set(k, Object.freeze({ w: size.w, h: size.h }));
    return sizes.get(k);
  };
  return {
    part,
    get(kind, ref) {
      if (kind === 'heat') return layerOf(ref);
      if (kind === 'body') return body();
      if (kind === 'size') return sizeOf();
      if (kind === 'painted') return paintedMap(ref);
      if (kind === 'part') return ref && partOf ? partOf(ref) : undefined;
      if (kind === 'sam') return sam?.line(ref) || undefined;
      if (kind === 'related') return related || undefined;
      if (kind === 'count') return paired.includes(part) ? 2 : 1;
      if (kind === 'picture_px') return pixels || undefined;
      if (kind === 'claimed') return claim ? { map: claim.map, by: claim.by } : undefined;
      if (kind === 'others') return othersMap(ref);
      if (kind === 'section') return inner[part] ? layerOf('p:' + inner[part])?.map : undefined;
      return undefined;
    },
    list(kind) {
      if (kind === 'heat') {
        return [{ id: '', name: 'This part' },
          ...Object.entries(heat?.parts || {}).map(([n, l]) => ({ id: 'p:' + n, name: n, detail: `head ${Math.round(100 * (l.score ?? 0))}` })),
          ...Object.entries(heat?.tags || {}).map(([n, l]) => ({ id: 't:' + n, name: n, detail: `tag ${Math.round(100 * (l.p ?? 0))}` }))];
      }
      if (kind === 'part') return parts.filter((n) => n !== part).map((n) => ({ id: n, name: n }));
      if (kind === 'flowpart') return [{ id: '', name: 'This part' }, ...flowParts.map((n) => ({ id: n, name: n }))];
      if (kind === 'painted') return [{ id: '', name: 'This part' }, ...[...new Set((painted || []).map((g) => g.name))].map((n) => ({ id: n, name: n }))];
      return [];
    },
  };
}

// ---- resolution independence: lengths in px at 1000 (nodes/map.js L1000); chains stored before were in cells of their grid ----
/** Heat cells on the long side of a 16:9 picture, per feature source (Hydra: about 1024 patches; taggerine: 1024 px at 16 px). */
export const HEAT_LONG = Object.freeze({ hydra: 43, taggerine: 64 });
export const MASK_LONG = 320;   // the painter's mask grid (groups.js MASK_W) on a landscape picture
const LENGTHS = { 'map.smooth': ['radius'], 'map.morph': ['cells'], 'map.close_open': ['cells'], 'map.bridge': ['gap'], 'map.behind': ['gap'], 'map.smooth_edge': ['radius'], 'map.simplify': ['tolerance'] };
/**
 * A stored chain from before units (node tv 1: lengths in cells of the grid the node ran on) in px at 1000, so it gives the same result
 * on the grid it was tuned on: a node downstream of an Upscale ran on the mask grid (MASK_LONG), any other on the heat grid of `source`
 * (HEAT_LONG; Hydra when unknown). Islands' min area was in heat cells, Upscale's soft in heat cells. -> the graph (raw JSON) migrated.
 */
export function migrateUnits(g, source = g?.grid?.source || 'hydra') {
  const old = (n) => !(Number.isInteger(n.tv) && n.tv >= 2) && (LENGTHS[n.type] || n.type === 'map.islands' || n.type === 'map.upscale');
  if (!Array.isArray(g?.nodes) || !g.nodes.some(old)) return g;
  const heat = 1000 / (HEAT_LONG[source] || HEAT_LONG.hydra), mask = 1000 / MASK_LONG, below = new Set(), stack = g.nodes.filter((n) => n.type === 'map.upscale').map((n) => n.id);
  while (stack.length) { const id = stack.pop(); for (const l of g.links || []) if (l.from === id && !below.has(l.to)) { below.add(l.to); stack.push(l.to); } }
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return { ...g, nodes: g.nodes.map((n) => {
    if (!old(n)) return n;
    const p = { ...(n.params || {}) }, per = below.has(n.id) ? mask : heat;
    for (const k of LENGTHS[n.type] || []) if (Number.isFinite(p[k])) p[k] = r6(p[k] * per);
    if (n.type === 'map.islands' && Number.isFinite(p.minArea)) p.minArea = r6(p.minArea * heat * heat);
    if (n.type === 'map.upscale' && Number.isFinite(p.soft)) p.soft = r6(p.soft * heat);
    return { ...n, params: p, tv: 2 };
  }) };
}

/**
 * A chain migrated as Hydra's grid that was tuned on another (its heat-grid lengths x HEAT_LONG.hydra / HEAT_LONG[source], areas by
 * the square; mask-grid values left alone), once: the graph is marked regrid: source. -> the graph (raw JSON) corrected.
 */
export function regridUnits(g, source) {
  if (!Array.isArray(g?.nodes) || g.regrid || !HEAT_LONG[source] || source === 'hydra') return g;
  const k = HEAT_LONG.hydra / HEAT_LONG[source], below = new Set(), stack = g.nodes.filter((n) => n.type === 'map.upscale').map((n) => n.id);
  while (stack.length) { const id = stack.pop(); for (const l of g.links || []) if (l.from === id && !below.has(l.to)) { below.add(l.to); stack.push(l.to); } }
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return { ...g, regrid: source, nodes: g.nodes.map((n) => {
    const p = { ...(n.params || {}) };
    if (!below.has(n.id)) for (const key of LENGTHS[n.type] || []) if (Number.isFinite(p[key])) p[key] = r6(p[key] * k);
    if (n.type === 'map.islands' && Number.isFinite(p.minArea)) p.minArea = r6(p.minArea * k * k);
    if (n.type === 'map.upscale' && Number.isFinite(p.soft)) p.soft = r6(p.soft * k);
    return { ...n, params: p };
  }) };
}

/** A fresh default chain for a part (today's rule: presets.js maskPreset), named and tagged with its part. */
export function defaultChain(reg, part) {
  const g = emptyGraph({ name: `Mask: ${part}` });
  return { ...applyPreset(g, reg, maskPreset(part), { x: 0, y: 0 }).graph, part };
}

/** One run of a chain: every node evaluated (thumbnails need them all). -> {program, result}. A cache keeps a drag cheap. */
export function runChain(graph, reg, sources, { cache = createCache({ budgetMB: 32 }), program = null, part = '' } = {}) {
  const it = runChainSteps(graph, reg, sources, { cache, program, part });
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
const programs = new WeakMap();   // graph -> registry -> its compiled program (a flow's parts compile it once)
/** runChain as a generator yielding before each node. */
export function* runChainSteps(graph, reg, sources, { cache = createCache({ budgetMB: 32 }), program = null, part = '' } = {}) {
  const g = withoutInner(graph);
  let p = program && program.graph === g ? program : programs.get(g)?.get(reg);
  if (!p) { p = compile(g, reg); if (!programs.has(g)) programs.set(g, new Map()); programs.get(g).set(reg, p); }
  const result = yield* evaluateSteps(p, { sources, durationMs: 1, cache, yieldMs: 0 }, { targets: part ? partTargets(p, g, part) : p.order });
  return { program: p, result };
}
const bare = new WeakMap();
/** The graph without the Inner wires into its Mask nodes: an owner's mask never waits on its section (the attach step reads the
 *  wire after both ran). Same graph, same object. */
export function withoutInner(graph) {
  if (!graph?.links?.length) return graph;
  let g = bare.get(graph);
  if (!g) {
    const masks = new Set((graph.nodes || []).filter((n) => n.type === 'map.mask').map((n) => n.id)), links = graph.links.filter((l) => !(l.in === 'inner' && masks.has(l.to)));
    bare.set(graph, (g = links.length === graph.links.length ? graph : { ...graph, links }));
  }
  return g;
}
/** In a flow, the nodes a part's run evaluates: everything but what feeds only the other parts' Masks (those run with their own
 *  claims: evaluated here they would be wrong, and a SAM among them would ask twice). */
const targetsOf = new WeakMap();
function partTargets(p, graph, part) {
  if (!targetsOf.has(p)) targetsOf.set(p, new Map());
  const memo = targetsOf.get(p);
  if (!memo.has(part)) memo.set(part, partTargetsOf(p, graph, part));
  return memo.get(part);
}
function partTargetsOf(p, graph, part) {
  const masks = p.order.filter((x) => p.nodes.get(x).node.type === 'map.mask');
  if (masks.length < 2) return p.order;
  const up = (ids) => { const seen = new Set(ids), st = [...ids]; while (st.length) { const id = st.pop(); for (const l of graph.links || []) if (l.to === id && !seen.has(l.from)) { seen.add(l.from); st.push(l.from); } } return seen; };
  const mine = maskNode(p, part), own = up(mine ? [mine] : []), others = up(masks.filter((x) => x !== mine));
  return p.order.filter((x) => own.has(x) || !others.has(x));
}

/** A flow's Mask node for `part` (its part param); else the first unmuted Mask without one (a one-part chain's). */
const maskNode = (program, part = '') => {
  const masks = program.order.filter((x) => program.nodes.get(x).node.type === 'map.mask' && !program.nodes.get(x).node.muted);
  return (part && masks.find((x) => program.nodes.get(x).node.params?.part === part)) || masks.find((x) => !program.nodes.get(x).node.params?.part) || (!part ? masks[0] : undefined);
};
/** The chain's output for a part (a flow has a Mask node per part): {mask, score?, occluded?, node} from a run, or null. */
export function chainOutput(program, result, part = '') {
  const id = maskNode(program, part);
  const mask = id && result.values.get(`${id}:mask`);
  const trust = result.values.get(`${id}:trust`);
  return mask ? { node: id, mask, score: result.values.get(`${id}:score`), occluded: result.values.get(`${id}:occluded`), ...(Number.isFinite(trust) ? { trust } : {}) } : null;
}
/** The chain's Check (its last evaluated Check node): {node, verdict, state (its footer), missed, overgrown, spill} or null. */
export function checkOutput(program, result) {
  const id = [...program.order].reverse().find((x) => program.nodes.get(x).node.type === 'map.check' && result.values.has(`${x}:verdict`));
  if (!id) return null;
  const g = (k) => result.values.get(`${id}:${k}`), note = result.diags.find((d) => d.node === id && d.severity === 'info')?.message || '';
  return { node: id, verdict: g('verdict'), state: note.split(' · ')[0], missed: g('missed'), overgrown: g('overgrown'), spill: g('spillMap') };
}

// ---- claims inside a flow: the parts decided before a part take their cells from it (the owner's rule: nothing that is not the
// region may reach SAM) ----
const claimed = new WeakMap();
/** A heat layer with the claimed cells (any part of the cell) at 0, or clipped to an owner's mask for its section. Memoized. */
function claimedLayer(src, claim) {
  let m = claimed.get(src);
  if (!m) claimed.set(src, (m = new WeakMap()));
  if (!m.has(claim)) {
    const { w, h } = src.map, v = Float32Array.from(src.map.v);
    if (claim.map) { const C = resize(claim.map, w, h); for (let i = 0; i < v.length; i++) if (C.v[i] > 0.05) v[i] = 0; }
    if (claim.clip) { const K = resize(claim.clip, w, h); for (let i = 0; i < v.length; i++) if (!(K.v[i] > 0.05)) v[i] = 0; }
    m.set(claim, Object.freeze({ map: { w, h, v, cell: src.map.cell }, score: src.score }));
  }
  return m.get(claim);
}
const claimMemo = new Map();
/** The claim of a part: the union of the masks before it grown by margin (cells), the owner's mask for a section. Same inputs, same
 *  object (stable cache keys). -> {map, clip, by} | null. */
export function claimOf(masks, by, clip = null, marginCells = 0) {
  if (!masks.length && !clip) return null;
  const key = [...masks.map(tokenOf), clip ? tokenOf(clip) : '-', marginCells, ...by].join('|');
  if (claimMemo.has(key)) return claimMemo.get(key);
  let map = null;
  if (masks.length) {
    const { w, h } = masks[0], v = new Float32Array(w * h);
    for (const m of masks) { const M = m.w === w && m.h === h ? m : resize(m, w, h); for (let i = 0; i < v.length; i++) if (M.v[i] >= 0.5) v[i] = 1; }
    map = marginCells > 0 ? morph({ w, h, v, cell: masks[0].cell }, { op: 'grow', cells: marginCells }) : { w, h, v, cell: masks[0].cell };
  }
  const c = Object.freeze({ map, clip, by, masks });
  if (claimMemo.size > 512) claimMemo.clear();
  claimMemo.set(key, c);
  return c;
}
/**
 * A flow's parts in priority: fixed (the flow's own list, parts not in it after) or cleanest first (per picture: cleanliness of each
 * part's heat x its score, highest first); an owner always before its section (inner: {owner: section}). -> [part].
 */
export function flowPriority(graph, heat, inner = {}) {
  const parts = graph.parts || [], listed = (graph.priority || []).filter((p) => parts.includes(p));
  let order = [...listed, ...parts.filter((p) => !listed.includes(p))];
  if (graph.order === 'cleanest') {
    const c = (p) => { const l = heat?.parts?.[p]; return l && okLayer(l) ? cleanliness(layerMap(l), l.score ?? 1) : 0; };
    order = [...order].sort((a, b) => c(b) - c(a));
  }
  for (const [owner, sec] of Object.entries(inner)) {   // the owner first, whatever the order says
    const io = order.indexOf(owner), is = order.indexOf(sec);
    if (io > is && is >= 0) { order.splice(io, 1); order.splice(is, 0, owner); }
  }
  return order;
}
/** Each part's cleanliness on this picture (the panel shows why a part went first). -> {part: value}. */
export const flowCleanliness = (graph, heat) => Object.fromEntries((graph.parts || []).map((p) => { const l = heat?.parts?.[p]; return [p, l && okLayer(l) ? cleanliness(layerMap(l), l.score ?? 1) : 0]; }));
const finals = new WeakMap();
/** A part's mask with its claim taken out (a section: kept inside its owner). Memoized. */
function minusClaim(mask, claim) {
  if (!claim) return mask;
  let m = finals.get(mask);
  if (!m) finals.set(mask, (m = new WeakMap()));
  if (!m.has(claim)) {
    const { w, h } = mask, v = Float32Array.from(mask.v), C = claim.map && resize(claim.map, w, h), K = claim.clip && resize(claim.clip, w, h);
    for (let i = 0; i < v.length; i++) if ((C && C.v[i] >= 0.5) || (K && K.v[i] < 0.5)) v[i] = 0;
    m.set(claim, { ...mask, v });
  }
  return m.get(claim);
}

// ---- chains reading other parts' results (src.part): the order, and each part's result once per picture ----
/** The parts a chain reads through Part result nodes (unmuted ones). */
export const chainDeps = (graph) => {
  const own = graph?.parts || [], reads = [];
  for (const n of graph?.nodes || []) {
    if (n.muted) continue;
    if (n.type === 'src.part' && n.params?.part) reads.push(n.params.part);
    if (n.type === 'src.others' && n.params?.use === 'result') reads.push(...String(n.params.only || '').split(/[\s,]+/).filter(Boolean));
  }
  return [...new Set(reads)].filter((p) => !own.includes(p));   // a flow's own parts are plain graph order inside it
};   // a flow's own parts are plain graph order inside it
/**
 * The evaluation order of parts from their chains' Part result reads (a part after every part it reads), depth first in the
 * given order; a read that closes a cycle is cut. depsOf(part) -> part[]. -> {order, cycles: ['a>b' (a reads b, cut)]}.
 */
export function chainOrder(parts, depsOf) {
  const order = [], state = new Map(), cycles = [];
  const visit = (p) => {
    state.set(p, 1);
    for (const d of depsOf(p) || []) {
      if (state.get(d) === 1) { cycles.push(`${p}>${d}`); continue; }
      if (!state.has(d)) visit(d);
    }
    state.set(p, 2); order.push(p);
  };
  for (const p of parts) if (!state.has(p)) visit(p);
  return { order, cycles };
}
const partSrcs = new WeakMap();
/** A part's result as the Part result source gives it (one object per mask: stable cache keys). */
export function partSource(mask, cycle = '') {
  if (!mask) return undefined;
  if (cycle) return Object.freeze({ map: mask, count: rankIslands(mask, null).length, cycle });
  if (!partSrcs.has(mask)) partSrcs.set(mask, Object.freeze({ map: mask, count: rankIslands(mask, null).length }));
  return partSrcs.get(mask);
}
/**
 * Every part's result on one picture, each part evaluated after the parts its chain reads, each once. graphOf(part) -> its chain,
 * defaultOf(part) -> today's rule (used on a cycle edge: it reads only heat), args: makeMaskSources' {heat, size, painted, parts}.
 * memo: a Map kept across calls for this picture: an entry is reused while its chain, its claim, its dependencies' masks and the SAM
 * lines it read are the same objects (an edit of the torso chain never reruns the penis chain; an answer for one part's SAM reruns
 * that part and the parts it claims for). -> resolve(part) -> {out, program, result} | null; resolve.nested(part) adds the section.
 * resolve.steps(part), resolve.nestedSteps(part): the same as generators yielding before each node (inSlices drives them). Pure: no
 * state of the app is read or written; every input comes in args, every result goes out in the return value.
 */
export function partResolver(reg, graphOf, defaultOf, args, memo = new Map(), cache = createCache({ budgetMB: 32 })) {
  const stack = [];
  // done: each part's result once per resolver; without it a flow part's claim resolves every part before it, each of those again
  // (2^parts runs). A result a cycle cut shaped (it depends on what was being resolved: taint) is never kept.
  const done = new Map();
  let taint = 0;
  const onStack = (q) => { const on = stack.includes(q); if (on) taint++; return on; };
  // the SAM lines a run read (slot -> line): its memo entry holds while each is still the line the view gives
  const samOf = (seen) => (args.sam ? { line: (slot) => { const l = args.sam.line(slot); seen.set(slot, l); return l; } } : null);
  const samSame = (hit) => !!hit.sam === !!args.sam && [...(hit.sam || [])].every(([slot, l]) => args.sam.line(slot) === l);
  function* run(graph, part, partOf, claim = null) {
    try {
      const seen = new Map();
      const r = yield* runChainSteps(graph, reg, makeMaskSources({ ...args, sam: samOf(seen), part, partOf, claim, flowParts: graph.parts || [part] }), { cache, part: (graph.parts || []).length > 1 ? part : '' });
      const out = chainOutput(r.program, r.result, part), sam = args.sam ? seen : null;
      if (out && claim) {
        const mask = minusClaim(out.mask, claim), raw = args.heat?.parts?.[part];
        const empty = !mask.v.some((x) => x >= 0.5), hot = raw && okLayer(raw) && raw.map.some((x) => x >= 128);
        // by whom: the parts whose masks cover this part's hot cells
        const by = empty && hot ? claim.by.filter((_, i) => { const M = resize(claim.masks[i], raw.w, raw.h); return raw.map.some((x, j) => x >= 128 && M.v[j] >= 0.5); }) : [];
        return { ...r, sam, out: { ...out, mask, ...(empty && hot && claim.by.length ? { claimedBy: by.length ? by : claim.by } : {}) } };
      }
      return { ...r, sam, out };
    } catch { return null; }
  }
  const drive = (it) => { for (;;) { const r = it.next(); if (r.done) return r.value; } };
  // the claim of a part of a flow: the masks of the parts before it in priority (not its owner, not a part it may overlap), grown by
  // the flow's margin; a section is clipped to its owner instead
  function* claimFor(graph, part) {
    const parts = graph.parts || [], inner = args.inner || {};
    if (parts.length < 2 || graph.claims === 'off') {   // a section outside its owner's flow: inside its owner's result (not an escaping one)
      const owner = Object.keys(inner).find((o) => inner[o] === part);
      if (!owner || parts.includes(owner) || (args.escapes || []).includes(part) || onStack(owner)) return null;
      const clip = (yield* steps(owner))?.out?.mask;
      return clip ? claimOf([], [], clip, 0) : null;
    }
    const order = flowPriority(graph, args.heat, inner), before = order.slice(0, Math.max(0, order.indexOf(part)));
    const owner = before.find((o) => inner[o] === part);
    const rivals = before.filter((q) => q !== owner && inner[part] !== q && !args.related?.(q, part) && !onStack(q));
    const masks = [];
    for (const q of rivals) { const m = (yield* steps(q))?.out?.mask; if (m) masks.push(m); }
    const clip = owner && !onStack(owner) ? (yield* steps(owner))?.out?.mask ?? null : null;
    const ref = masks[0] || clip;
    return claimOf(masks, rivals, clip, ref ? toCells(graph.claimMargin ?? 3.125, ref, true) : 0);
  }
  // the reads cut as cycles, decided once over every part (chainOrder): the same part falls back whichever part is asked first
  const cut = new Set(chainOrder(args.parts || [], (p) => chainDeps(graphOf(p))).cycles);
  const viaDefault = (d) => partSource(drive(run(defaultOf(d), d, () => undefined))?.out?.mask, stack.includes(d) ? [...stack.slice(stack.indexOf(d)), d].join(' > ') : `${stack[stack.length - 1]} > ${d} > ${stack[stack.length - 1]}`);
  function* steps(part) {
    if (done.has(part)) return done.get(part);
    const graph = graphOf(part), deps = chainDeps(graph), t0 = taint;
    if (stack.includes(part)) taint++;
    stack.push(part);
    try {
      const r = yield* once(part, graph, deps);
      if (taint === t0) done.set(part, r);
      return r;
    } finally { stack.pop(); }
  }
  function* once(part, graph, deps) {
    const got = new Map();
    const back = (d) => cut.has(`${part}>${d}`) || onStack(d);
    for (const d of deps) if (!back(d)) got.set(d, (yield* steps(d))?.out?.mask);   // the parts it reads first (each once: memo)
    const claim = yield* claimFor(graph, part);
    const hit = memo.get(part), cyclic = deps.some(back);
    if (hit && !cyclic && hit.graph === graph && samSame(hit) && hit.claim === claim && deps.every((d) => hit.deps.get(d) === got.get(d))) return hit.r;
    // a read not resolved above (a cycle edge) runs at once inside the node that reads it
    const r = yield* run(graph, part, (d) => (back(d) ? viaDefault(d) : partSource(got.has(d) ? got.get(d) : drive(steps(d))?.out?.mask)), claim);
    memo.set(part, { graph, deps: got, sam: r ? r.sam : args.sam ? new Map() : null, claim, r });
    return r;
  }
  // the attach, a last step of its own: the owner's result (computed without its section), then the section's, then the nesting.
  // The owner's Mask: Inner wired (a flow part's Mask: that part's result; else the wire's value in the owner's run) or, auto and
  // unwired, the section's own result; none: nothing. -> the owner's {out, program, result}, out.inner = nestInner's | as resolve.
  function* nestedSteps(part) {
    const r = yield* steps(part), sec = (args.inner || {})[part];
    if (!sec || !r?.out) return r;
    const mode = r.program.nodes.get(r.out.node)?.node.params?.innerMode || 'auto', link = (graphOf(part).links || []).find((l) => l.to === r.out.node && l.in === 'inner');
    if (mode === 'none') return r;
    let map = null;
    if (link) { const src = r.program.nodes.get(link.from)?.node; map = src?.type === 'map.mask' && src.params?.part ? (yield* steps(src.params.part))?.out?.mask : r.result.values.get(`${link.from}:${link.out}`); }
    else if (mode === 'auto') map = (yield* steps(sec))?.out?.mask;
    if (!(map?.w > 0)) return r;
    const key = 'inner:' + part, hit = memo.get(key);
    if (hit?.r === r && hit.map === map) return hit.ret;
    const ret = { ...r, out: { ...r.out, inner: nestInner(r.out, map, sec, (args.escapes || []).includes(sec)) } };
    memo.set(key, { r, map, ret });
    return ret;
  }
  const resolve = (part) => drive(steps(part));
  resolve.nested = (part) => drive(nestedSteps(part));
  resolve.steps = steps;
  resolve.nestedSteps = nestedSteps;
  return resolve;
}
/**
 * Drives steps (resolve.steps / nestedSteps) to their result, awaiting pause() each time budgetMs has passed since the last pause
 * (0: after every node), so no synchronous stretch runs more than one node past the budget. alive() false after a pause: stops,
 * -> undefined. One driver per resolver at a time: two would share its stack.
 */
export async function inSlices(it, { pause, budgetMs = 8, alive = () => true, now = () => performance.now() } = {}) {
  let t = now();
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    if (now() - t >= budgetMs) {
      await pause();
      if (!alive()) { it.return(); return undefined; }
      t = now();
    }
  }
}

/** A chain output's islands in proposal order (proposalsOf). */
const islandsOf = (out) => rankIslands(out.mask, out.score || null, { measure: 'peak', minArea: 0 });
/**
 * A section map nested on the owner's islands (groups.js INNER): each section island goes to the owner islands it overlaps, clipped
 * to each (escapes: whole, to the one it overlaps most); an island in no owner island is dropped and counted. At the owner's grid;
 * isl: the owner's islands [{cells}] (default: out's in proposal order).
 * -> {id, map (the nested section), pieces: [Float32Array 0/1 | null] per island in proposal order, outside, escapes}.
 */
export function nestInner(out, map, id, escapes = false, isl = islandsOf(out)) {
  const { w, h } = out.mask, n = w * h, S = map.w === w && map.h === h ? map : resampleTo(map, w, h), on = new Int32Array(n);
  isl.forEach((c, k) => { for (const i of c.cells) on[i] = k + 1; });
  const pieces = isl.map(() => null), all = new Float32Array(n);
  let outside = 0;
  for (const c of components(S)) {
    const hits = isl.map(() => 0);
    for (const i of c.cells) if (on[i]) hits[on[i] - 1]++;
    const best = hits.reduce((b, x, k) => (x > hits[b] ? k : b), 0);
    if (!hits[best]) { outside++; continue; }
    for (const i of c.cells) { const k = escapes ? best : on[i] - 1; if (k >= 0) { (pieces[k] ??= new Float32Array(n))[i] = 1; all[i] = 1; } }
  }
  return { id, map: { w, h, v: all, cell: out.mask.cell ?? 1 }, pieces, outside, escapes };
}

/** What a Python port of an edge op needs, one line each (written into the recipe's step). */
export const PORT_NOTES = Object.freeze({
  'map.smooth_edge': 'cv2.findContours (outer + holes) -> closed-curve Gaussian along each contour, area rescaled about its centroid -> cv2.fillPoly',
  'map.wrap': 'per island: cv2.convexHull (tightness 0) or a closing of reach round((1 - t)^2 x equivalent radius); holes kept or filled',
  'map.simplify': 'cv2.findContours -> cv2.approxPolyDP(tolerance) per contour -> cv2.fillPoly (even-odd: holes)',
  'map.close_open': 'cv2.morphologyEx MORPH_CLOSE / MORPH_OPEN with a (2 cells + 1) square',
  'map.morph': 'cv2.dilate / cv2.erode with a (2 cells + 1) square, the window clipped at the border',
});
export const OCCLUDED_REACH = 8;   // cells: the hidden cells a proposal carries lie within this of its bounding box
/** The output's islands as proposals: [{a: Float32Array 0/1 at the mask's size, w, h, score?, area, occluded?: Float32Array, section?:
 *  {id, a}}], best first; occluded: the Occluded cells near the island (information only); section: its piece of out.inner. */
export function proposalsOf(out) {
  if (!out?.mask) return [];
  const { mask, score, occluded } = out, { w, h } = mask, oc = occluded?.v?.length === mask.v.length ? occluded.v : null;
  const sec = out.inner;
  return islandsOf(out).map((c, k) => {
    const a = new Float32Array(mask.v.length);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const i of c.cells) { a[i] = 1; const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    let hid = null;
    if (oc) {
      const R = OCCLUDED_REACH;
      for (let y = Math.max(0, y0 - R); y <= Math.min(h - 1, y1 + R); y++) for (let x = Math.max(0, x0 - R); x <= Math.min(w - 1, x1 + R); x++) if (oc[y * w + x] >= 0.5) (hid ??= new Float32Array(w * h))[y * w + x] = 1;
    }
    return { a, w, h, area: c.area, ...(score ? { score: c.peak } : {}), ...(hid ? { occluded: hid } : {}), ...(Number.isFinite(out.trust) ? { trust: out.trust } : {}),
      ...(sec?.pieces?.[k] ? { section: { id: sec.id, a: sec.pieces[k] } } : {}) };
  });
}

/**
 * The chain flattened for fixed code: the steps the Mask output depends on, in evaluation order, bypassed nodes resolved away.
 * meta: {part, source: {head: 'hydra' | 'taggerine' | null, tags: 'hydra'}, inner?: {owner: section}, escapes?: [section]}. -> {format,
 * version, part, source, steps: [{id, op, params, inputs: {port: 'stepId.output'}}], output: 'stepId.output', inner?} | null (no Mask
 * output). A '' Heat layer is written as the part's. inner (a flow: per part): the section nested on the islands, by reference (recipe:
 * the section's part, its own recipe) or wired (from: a step output), and the attach rule.
 */
export function toRecipe(graph, reg, meta = {}) {
  const p = compile(graph, reg), flow = (graph.parts || []).length > 1 ? graph.parts : null;
  const outs = flow ? flow.map((q) => [q, maskNode(p, q)]).filter(([, id]) => id) : [[meta.part || graph.part || '', maskNode(p)]];
  const outId = outs[0]?.[1];
  if (!outId) return null;
  const nodeOf = (id) => p.nodes.get(id);
  // a muted node passes its bypass input: follow it upstream
  const resolve = (id, port) => {
    for (let k = 0; k < 64; k++) {
      const e = nodeOf(id);
      if (!e?.node.muted) return [id, port];
      const inName = e.def?.bypass?.[port] ?? e.ports.ins.find((q) => q.type === e.ports.outs.find((o) => o.name === port)?.type)?.name;
      const l = inName && e.inLinks.get(inName);
      if (!l) return null;
      [id, port] = [l.from, l.out];
    }
    return null;
  };
  const need = new Set(), stack = outs.map(([, id]) => id);
  while (stack.length) {
    const id = stack.pop();
    if (need.has(id)) continue;
    need.add(id);
    for (const l of nodeOf(id).inLinks.values()) { const r = resolve(l.from, l.out); if (r) stack.push(r[0]); }
  }
  const steps = [];
  for (const id of p.order) {
    if (!need.has(id)) continue;
    const e = nodeOf(id), hidden = new Set((e.def?.params || []).filter((q) => q.hidden).map((q) => q.key));
    const params = Object.fromEntries(Object.entries(e.node.params || {}).filter(([k]) => !hidden.has(k)));
    if (e.node.type === 'src.heat' && !params.layer) params.layer = 'p:' + (meta.part || graph.part || graph.parts?.[0] || '');
    if (e.node.type === 'src.painted' && !params.group) params.group = 'part:' + (meta.part || graph.part || '');
    const inputs = {};
    for (const [port, l] of e.inLinks) { const r = resolve(l.from, l.out); if (r) inputs[port] = `${r[0]}.${r[1]}`; }
    const units = Object.fromEntries((e.def?.params || []).filter((q) => String(q.unit || '').includes('@1000') && q.key in params).map((q) => [q.key, q.unit]));
    if (e.node.type === 'map.grow') {   // Grow is shorthand: its explicit steps (threshold, Core seed, SAM with the blob as Box and Expect)
      const src = inputs.map;
      steps.push({ id: `${id}.blob`, op: 'map.threshold', params: { level: 0.5, low: 0.5 }, inputs: { map: src } });
      steps.push({ id: `${id}.seed`, op: 'map.core', params: { depth: params.depth, min: 0 }, units: { min: 'px@1000' }, inputs: { map: `${id}.blob.map` } });
      steps.push({ id, op: 'map.sam', params: growSam(params), units: { leash: 'px@1000' },
        inputs: { prompt: `${id}.seed.map`, box: `${id}.blob.map`, expect: `${id}.blob.map`, ...(inputs.avoid ? { avoid: inputs.avoid } : {}) }, needs: 'sam2' });
      continue;
    }
    steps.push({ id, op: e.node.type, params, ...(Object.keys(units).length ? { units } : {}), inputs, ...(e.node.type === 'map.sam' ? { needs: 'sam2' } : {}), ...(PORT_NOTES[e.node.type] ? { port: PORT_NOTES[e.node.type] } : {}) });   // needs: a model the fixed code must run
  }
  const innerOf = (q, id) => {
    const sec = (meta.inner || {})[q], e = nodeOf(id), mode = e.node.params?.innerMode || 'auto', l = e.inLinks.get('inner'), r = l && resolve(l.from, l.out);
    if (!sec || mode === 'none' || (mode === 'wired' && !r)) return null;
    return { part: sec, ...(r ? { from: `${r[0]}.${r[1]}` } : { recipe: sec }), outside: 'a section island in no owner island is dropped',
      rule: (meta.escapes || []).includes(sec) ? 'escapes: each section island whole, on the owner island it overlaps most' : 'clip to owner: each owner island keeps the section inside it' };
  };
  const inner = Object.fromEntries(outs.map(([q, id]) => [q, innerOf(q, id)]).filter(([, x]) => x));
  const depends = chainDeps(graph);
  return { format: 'pawscript-mask-recipe', version: 2, lengths: 'px@1000: pixels were the picture\'s long side 1000 px; areas px²@1000', part: meta.part || graph.part || '', source: meta.source || null, ...(depends.length ? { depends } : {}), steps,
    ...(flow ? { flow: graph.name || '', parts: flow, outputs: Object.fromEntries(outs.map(([q, id]) => [q, `${id}.mask`])) } : { output: `${outId}.mask` }),
    ...(Object.keys(inner).length ? { inner: flow ? inner : Object.values(inner)[0] } : {}) };
}
