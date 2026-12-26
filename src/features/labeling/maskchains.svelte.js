// The dataset painter's mask chains: one node graph per part turning the seeder head's heat into that part's proposals
// (lib/graph/mask.js, nodes/map.js). This is the controller the graph editor (features/graph/GraphEditor.svelte) drives in the
// painter, in place of the script graph's GraphCore: the same ctl surface (graph, registry, program, statusOf, valueOf, mutate,
// gesture, undo, applyPreset), backed by the chains stored in app.settings 'labeling.maskChains' ({v: 1, items: Graph[]}, the
// .pawproj graphs block's form; each graph carries its `part`). A part with no stored chain shows today's rule and Suggest keeps
// the seeder's own proposals for it: only an edited chain changes what is offered.

import { createMaskCatalog } from '../../lib/graph/nodes/map.js';
import { makeMaskSources, defaultChain, chainOutput, checkOutput, proposalsOf, toRecipe, inSlices, chainDeps, chainOrder, migrateUnits, regridUnits, flowPriority, flowCleanliness, nestInner } from '../../lib/graph/mask.js';
import { maskPreset, seedPreset, twoPassPreset } from '../../lib/graph/presets.js';
import { createCache, compile, withGraph, yieldToLoop } from '../../lib/graph/eval.js';
import { applyPreset as placePreset, createHistory, setParams, emptyGraph, newId, removeNodes } from '../../lib/graph/model.js';
import { parseGraphs, serializeGraphs, stringifyGraphFile } from '../../lib/graph/serialize.js';
import { fitPoly, groupName, rasterPoly, splitName, encodeMask, maskOf, sectionOf, innerOf, withSection, clipSection, PAIRED, INNER, ESCAPES } from '../tracking/groups.js';
import { maskKeyAction, MASK_MENU_KEYS } from './maskkeys.js';
import { templateFlow, TEMPLATES } from '../../lib/graph/mask-templates.js';
import { related, chainResolver, pickOf, createRunner } from './chainworker.js';
export { TEMPLATES, related };

export const MASK_KEY = 'labeling.maskChains';
const isGraph = (x) => !!x && typeof x === 'object' && Array.isArray(x.nodes);
const errText = (e) => String(e?.message || e);
const idOf = (part) => 'mask-' + part;   // one stable id per part: the editor keeps each part's view under it
/** The parts a graph owns: a flow's `parts`, a one-part chain's `part`. */
export const flowParts = (g) => (Array.isArray(g?.parts) && g.parts.length ? g.parts.filter((p) => typeof p === 'string' && p) : typeof g?.part === 'string' && g.part ? [g.part] : []);
// the owner's penis / head / taint chains were tuned on taggerine but migrated as Hydra (their heat-grid sizes 64/43 too large there);
// balls was rebuilt in the new units. Nothing is rescaled by itself: the panel offers Rescale on such a chain until it is edited.
export const REGRID_TAGGERINE = ['penis', 'head', 'taint'];
/** A suggested grouping for New flow (a starting point, never made by itself). */
export const FLOW_PRESETS = Object.freeze([{ name: 'genitals', parts: ['penis', 'knot', 'sheath', 'balls', 'taint', 'anus', 'slit', 'clit'] }]);
/** Where the picture's maps came from, one fragment: the head's feature source and the tagger. */
export const sourceLabel = (heat) => (!heat ? '' : `${Object.keys(heat.parts || {}).length ? `head: ${heat.source === 'taggerine' ? 'taggerine' : 'Hydra'}` : 'no head'} · tags: Hydra`);
/** Parts with each inner section (groups.js INNER) right after its owner when both are listed. */
export function nestOrder(list) {
  const has = new Set(list), owned = new Set(Object.entries(INNER).filter(([o, s]) => has.has(o) && has.has(s)).map(([, s]) => s));
  return list.flatMap((p) => (owned.has(p) ? [] : INNER[p] && owned.has(INNER[p]) ? [p, INNER[p]] : [p]));
}
/** A picture's painted groups as the chains read them: each group's mask, and its inner section as a map of the section's part. */
export const paintedMaps = (groups, size) => (groups || []).flatMap((g) => {
  const own = { name: g.name, part: splitName(g.name).part, ...maskOf(g, size) }, sec = innerOf(g), a = sec && sectionOf(g, size);
  return a ? [own, { name: `${g.name}.${sec}`, part: sec, w: size.w, h: size.h, a }] : [own];
});
const sourceMeta = (heat) => ({ head: Object.keys(heat?.parts || {}).length ? (heat.source === 'taggerine' ? 'taggerine' : 'hydra') : null, tags: 'hydra' });

export class MaskChains {
  part = $state('');
  stored = $state.raw({});          // part -> his edited chain
  result = $state.raw(null);        // the last run of the shown chain on `sources`
  feet = null;                      // node -> its card's footer (chainworker.js cardNote), set with `result`
  sources = $state.raw(makeMaskSources());
  heat = $state.raw(null);          // the answer `sources` were made from (the source label)
  hoverTime = $state(null);
  finalOut = $state.raw(null);      // the shown part's output after its flow's claims (what Suggest gets)
  checkOn = $state(false);          // the picture window draws the Check's missed / overgrown / spill over the result
  previewOn = $state(false);        // a click on a node shows that node's output in the picture window (the probe)
  probe = $state.raw(null);         // {node, port}: the previewed output; null: the chain's Mask
  selectRequest = $state.raw(null);
  #rev = $state(0);
  #peek = $state(0);                // bumped when the flow's other parts are done: the cards' footers read #notes
  pause = yieldToLoop; sliceMs = 8; // the pause between evaluation slices and a slice's budget (tests pass their own)
  pins = { A: null, B: null }; busy = false; slow = null; live = true;
  registry = createMaskCatalog();
  keyAction = maskKeyAction;        // the canvas's keys are Blender's node editor's (maskkeys.js), not the script graph's
  menuKeys = MASK_MENU_KEYS;
  history = createHistory(100);
  defaults = {};                    // part -> today's rule for it (defaultOf)
  #prog = null;
  #cache = createCache({ budgetMB: 32 });
  #gest = null;

  constructor(app) {
    this.app = app;
    try {
      const blk = app.settings?.get?.(MASK_KEY) ?? null;   // chains from before units: in px at 1000 (Hydra's grid assumed)
      const { graphs } = parseGraphs(blk && Array.isArray(blk.items) ? { ...blk, items: blk.items.map((g) => migrateUnits(g)) } : blk, this.registry);
      // a stored graph owns its parts (a flow: several; a one-part chain from before flows: its `part`)
      const s = {};
      for (const g of graphs) { const parts = flowParts(g); if (!parts.length) continue; const ng = { ...g, parts }; for (const p of parts) s[p] = ng; }
      this.stored = s;
    } catch { this.stored = {}; }
  }

  // ---- the ctl surface the graph editor reads ----
  get graph() { return this.stored[this.part] ?? this.defaultOf(this.part); }
  get graphs() { return [this.graph]; }
  get activeId() { return this.graph.id; }
  get presets() { return [maskPreset(this.part), seedPreset(), twoPassPreset()]; }
  get program() {
    const g = this.graph, cur = this.#prog;
    if (cur?.graph === g) return cur;
    try { return (this.#prog = cur && cur.graph.id === g.id ? withGraph(cur, g) : compile(g, this.registry)); } catch { return (this.#prog = compile(g, this.registry)); }
  }
  get canUndo() { this.#rev; return this.history.canUndo; }
  get canRedo() { this.#rev; return this.history.canRedo; }
  get diags() {
    const by = new Map();
    for (const d of [...(this.program?.diags || []), ...(this.result?.diags || [])]) if (!by.has(d.id)) by.set(d.id, d);
    return [...by.values()];
  }
  /** Today's rule for a part (built once per part, so its identity holds while it is shown). */
  defaultOf(part) {
    return (this.defaults[part] ??= { ...defaultChain(this.registry, part), id: idOf(part) });
  }
  isEdited(part = this.part) { return !!this.stored[part]; }
  setPart(part) { if (part && part !== this.part) { this.#gest = null; this.part = part; this.probe = null; } }
  #args = {};
  #memo = new Map();   // each part's result on the picture shown (lib/graph/mask.js partResolver; in the worker: its key there): a new one when the picture changes
  #notes = new Map();  // part -> what its Mask card's footer says of it there: {claimedBy, outside}
  sam = null;   // the SAM node's line to the sidecar (masksam.svelte.js), set by the workspace; told of every chain edit (its quiet period)
  setSources(args) {
    const a = this.#args;
    if (a.heat !== args.heat || a.painted !== args.painted || a.size?.w !== args.size?.w || a.size?.h !== args.size?.h || a.picture?.id !== args.picture?.id) { this.#memo = new Map(); this.#notes = new Map(); }
    this.#args = args; this.heat = args.heat || null;
    this.sources = makeMaskSources({ ...args, part: this.part, sam: this.sam?.view(args.picture), related, flowParts: flowParts(this.graph) });
  }
  /** The chain a part runs: its edited one, else today's rule. */
  graphOf = (part) => this.stored[part] ?? this.defaultOf(part);
  /** A resolver of every part's result on a picture (args as setSources takes them), each part after the parts it reads. */
  resolverFor(args, memo = new Map()) {
    return chainResolver(this.registry, this.stored, (p) => this.defaultOf(p), args, this.sam, memo, this.#cache);
  }
  runner = createRunner(this);   // the worker the chains run in (chainworker.js); none there: inline, in slices
  /** One part's result on a picture (args as setSources takes them, memo: the picture's), in the worker. want, probe: chainworker.js
   *  pickOf; lane: a newer run of the same lane (after GRACE_MS), or runner.stop(lane), ends this one at its next node. inline: {pause, alive} of the
   *  slices without a worker. -> a promise: pickOf's object | null (no result) | undefined (ended). */
  resolvePart(args, memo, part, { nested = true, want = 'all', probe = '', lane = '', pause = this.pause, alive } = {}) {
    const inline = async () => {
      const r = await inSlices(this.resolverFor(args, memo)[nested ? 'nestedSteps' : 'steps'](part), { pause, budgetMs: this.sliceMs, alive });
      return r === undefined ? undefined : pickOf(r, want, probe);
    };
    return this.runner.run({ args, memo, part, nested, want, probe, lane, inline });
  }
  #evalTok = 0; #shownTok = 0;
  /** Runs the shown chain on the current picture (every node: the cards' thumbnails), the parts its claims and reads need first, then
   *  the rest of its flow. A newer call stops an older one. -> a promise resolved when done. */
  async evaluate() {
    const tok = ++this.#evalTok, alive = () => tok === this.#evalTok, part = this.part, args = this.#args, memo = this.#memo, notes = this.#notes;
    const note = (p, r) => notes.set(p, { claimedBy: r?.out?.claimedBy ?? null, outside: r?.out?.inner?.outside || 0 });
    const r = await this.resolvePart(args, memo, part, { lane: 'view', alive });
    // a result a newer edit has overtaken still shows until the newer one is there (a drag), on the same part and picture only
    if (r === undefined || tok < this.#shownTok || part !== this.part || memo !== this.#memo) return;
    this.#shownTok = tok;
    this.result = r?.result ?? null; this.feet = r?.feet ?? null; this.finalOut = r?.out ?? null; note(part, r);
    for (const [node, s] of this.result?.stats || []) if (!s.hit && Number.isFinite(s.ms)) this.#lastMs.set(node, s.ms);
    for (const q of alive() ? flowParts(this.flowOf(part)) : []) {
      if (q === part) continue;
      const o = await this.resolvePart(args, memo, q, { want: 'note', lane: 'view', alive });
      if (!alive()) return;
      note(q, o);
    }
    if (alive()) this.#peek++;
  }
  #lastMs = new Map();   // node -> its last computed time (a cached card still shows what it costs)
  /** The shown chain's cost: every node it ran or took from the cache, at its last computed time. */
  get chainMs() {
    let t = 0;
    for (const [node, st] of this.result?.status || []) if (st !== 'skipped') t += this.#lastMs.get(node) || 0;
    return t;
  }
  /** The parts in evaluation order (a part after the parts its chain reads) and the reads cut as cycles ('torso>penis'). */
  orderOf(parts) { return chainOrder(parts, (p) => chainDeps(this.graphOf(p))); }
  get output() { const p = this.program, r = this.result; return p && r ? chainOutput(p, r, this.part) : null; }
  /** The parts that left a flow's part nothing on the picture shown, or null (as last evaluated). */
  claimedBy(part) { this.#peek; return this.#notes.get(part)?.claimedBy ?? null; }
  /** Preview a node's output (its first map output; the Mask node or null: the chain's result). */
  setProbe(node, port = null) {
    const e = node && this.program?.nodes?.get(node);
    const out = e && (port ? e.ports.outs.find((o) => o.name === port) : e.ports.outs.find((o) => o.type === 'map'));
    this.probe = out && out.type === 'map' && e.node.type !== 'map.mask' ? { node, port: out.name } : null;
  }
  setPreview(on) { this.previewOn = !!on; if (!on) this.probe = null; }
  /** The shown part's Check on this picture, or null (no Check node in its chain). */
  get check() { const p = this.program, r = this.result; return p && r ? checkOutput(p, r) : null; }
  /** The map the picture window shows: the previewed output while it has one, else the chain's Mask. */
  get shownMap() {
    const p = this.probe, v = p ? this.valueOf(p.node, p.port) : null;
    return v?.w > 0 ? v : this.finalOut?.mask ?? this.output?.mask ?? null;
  }
  /** The shown part's nested section ({map, part}) while the window shows its Mask, else null. */
  get shownInner() { const i = this.probe ? null : this.finalOut?.inner; return i?.map?.w > 0 ? { map: i.map, part: i.id } : null; }
  get shownTitle() {
    const p = this.probe, e = p && this.program?.nodes?.get(p.node);
    return e && this.valueOf(p.node, p.port)?.w > 0 ? `${e.node.label || e.def?.title || e.node.type}${e.ports.outs.length > 1 ? '.' + p.port : ''}` : 'Mask';
  }

  valueOf(node, port = null) {
    const e = this.program?.nodes?.get(node), name = port || e?.ports?.outs?.[0]?.name;
    return name ? this.result?.values?.get(`${node}:${name}`) : undefined;
  }
  statusOf(node) {
    const r = this.result, st = r?.status?.get(node) ?? 'skipped', stats = r?.stats?.get(node), e = this.program?.nodes?.get(node);
    let summary = this.feet?.get(node) ?? '';
    if (e?.node?.type === 'map.mask' && this.flowOf(this.part)) {   // a flow's Mask: its priority number (and why it is empty)
      const k = this.priority.indexOf(e.node.params?.part) + 1, cb = this.claimedBy(e.node.params?.part);
      if (k > 0) summary = `#${k} · ${cb ? `claimed by ${cb.join(', ')}` : summary}`;
    }
    if (e?.node?.type === 'map.mask') {   // its section's islands that fell in none of its own
      this.#peek;
      const o = this.#notes.get(e.node.params?.part || this.part)?.outside || 0;
      if (o) summary = `${summary} · ${o} outside`;
    }
    return { status: st, ms: stats?.ms ?? 0, lastMs: this.#lastMs.get(node) ?? 0, hit: !!stats?.hit, key: r?.keys?.get(node) ?? '', summary, diags: this.diags.filter((d) => d.node === node) };
  }

  // ---- edits: one undo entry each; a gesture is one entry on commit ----
  /** The part's graph set (a flow's under every part it owns; parts it no longer owns let go), or removed (null). */
  #set(part, g) {
    const s = { ...this.stored }, cur = s[part];
    if (cur) for (const p of flowParts(cur)) if (s[p] === cur) delete s[p];
    if (g) {
      const parts = flowParts(g).length ? flowParts(g) : [part];
      const ng = parts.length === 1 ? (g.part === parts[0] && g.id === idOf(parts[0]) && g.parts?.length === 1 ? g : { ...g, part: parts[0], parts, id: idOf(parts[0]) }) : (g.parts === parts ? g : { ...g, parts });
      for (const p of parts) s[p] = ng;
    }
    this.stored = s; this.sam?.edit();
  }
  #save() { this.app.settings?.set?.(MASK_KEY, serializeGraphs([...new Set(Object.values(this.stored))])); }
  /** A flow structure change: one undo entry holding every chain as it was. */
  #commitAll(next, part = this.part) { this.history.push({ all: this.stored, part: this.part }); this.stored = next; this.sam?.edit(); this.part = part; this.#save(); this.#rev++; }
  /** The feature source and heat grid the chain is being edited on, recorded on it (a future migration never guesses). */
  #stamp(g) {
    const l = Object.values(this.heat?.parts || {})[0];
    if (!g || !l) return g;
    const grid = { source: this.heat.source === 'taggerine' ? 'taggerine' : 'hydra', w: l.w, h: l.h };
    return g.grid?.source === grid.source && g.grid.w === grid.w && g.grid.h === grid.h ? g : { ...g, grid };
  }
  #commit(part, next, base) { this.history.push({ part, graph: base }); this.#set(part, this.#stamp(next)); this.#save(); this.#rev++; }
  mutate(label, fn) {
    const g = this.graph;
    let r;
    try { r = fn(g); } catch (e) { return errText(e); }
    if (r && !isGraph(r) && r.reason) return r.reason;
    const next = isGraph(r) ? r : r?.graph;
    if (!next || next === g) return '';
    this.#commit(this.part, next, this.stored[this.part]);
    return '';
  }
  gesture() {
    const part = this.part, base = this.stored[part];
    let changed = false, done = false;
    const h = {
      update: (fn) => {
        if (done || this.part !== part) return;
        const g = this.graph, r = fn(g), next = isGraph(r) ? r : r?.graph;
        if (!next || next === g) return;
        changed = true; this.#set(part, next);
      },
      commit: () => { if (done) return; done = true; if (changed) { this.history.push({ part, graph: base }); this.#set(part, this.#stamp(this.stored[part])); this.#save(); this.#rev++; } },
      cancel: () => { if (done) return; done = true; if (changed) this.#set(part, base); },
    };
    this.#gest = h;
    return h;
  }
  #swap = (e) => {
    if (e.all) { const cur = { all: this.stored, part: this.part }; this.stored = e.all; this.sam?.edit(); this.part = e.part; return cur; }
    const cur = { part: e.part, graph: this.stored[e.part] }; this.#set(e.part, e.graph); this.part = e.part; return cur;
  };
  // ---- flows: one graph producing several parts (a Mask node per part); a part is owned by at most one flow ----
  /** The flow the part belongs to (a graph owning more than one part), or null. */
  flowOf(part = this.part) { const g = this.stored[part]; return g && flowParts(g).length > 1 ? g : null; }
  // ---- the taggerine re-grid, offered (never applied by itself) ----
  /** Does the shown chain get the Rescale offer: one of REGRID_TAGGERINE, never balls, never edited since units were stamped
   *  (an edit means he tuned it by eye), not already rescaled or kept. */
  get regridNotice() {
    const g = this.stored[this.part], parts = flowParts(g);
    return !!g && !g.grid && !g.regrid && !parts.includes('balls') && parts.some((p) => REGRID_TAGGERINE.includes(p));
  }
  /** Rescale the shown chain's heat-grid sizes for taggerine (x 43/64, areas squared): one undo step. */
  regrid() { const g = this.stored[this.part]; if (g && this.regridNotice) this.#commit(this.part, regridUnits(g, 'taggerine'), g); }
  /** Keep the shown chain's sizes as they are: never asked again. */
  keepSizes() { const g = this.stored[this.part]; if (g && this.regridNotice) this.#commit(this.part, { ...g, regrid: 'kept' }, g); }
  // ---- a flow's priority: who claims first (fixed order or cleanest first per picture), the claim margin, claims on / off ----
  /** The shown flow's parts in priority on the current picture. */
  get priority() { const f = this.flowOf(this.part); return f ? flowPriority(f, this.heat, INNER) : []; }
  get cleanness() { const f = this.flowOf(this.part); return f ? flowCleanliness(f, this.heat) : {}; }
  /** A flow field (priority, order, claimMargin, claims): one undo step. */
  setFlow(patch) { const f = this.flowOf(this.part); if (f) this.#commit(this.part, { ...f, ...patch }, f); }
  /** Move a part up (-1) or down (+1) in the flow's fixed priority. */
  movePriority(part, d) {
    const f = this.flowOf(this.part);
    if (!f) return;
    const list = flowPriority({ ...f, order: 'fixed' }, null, {}), i = list.indexOf(part), j = i + d;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.setFlow({ priority: list });
  }
  /** A part's chain laid into graph g at row y: its own chain (or today's rule), its Heat for this part named, its Mask for part. */
  #bring(g, part, y, seed = false) {
    const src = seed ? seedPreset() : this.stored[part] && !this.flowOf(part) ? this.stored[part] : this.defaultOf(part);
    const pre = { nodes: src.nodes.map((n) => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: n.params, ...(n.label ? { label: n.label } : {}) })), links: src.links.map((l) => ({ from: l.from, out: l.out, to: l.to, in: l.in })) };
    const r = placePreset(g, this.registry, pre, { x: 0, y });
    let out = r.graph;
    for (const id of r.ids) {
      const n = out.nodes.find((x) => x.id === id);
      if (n.type === 'src.heat' && !n.params.layer) out = setParams(out, this.registry, id, { layer: 'p:' + part });
      if (n.type === 'map.mask' && !n.params.part) out = setParams(out, this.registry, id, { part });
    }
    return out;
  }
  #below(g) { return (g.nodes || []).reduce((m, n) => Math.max(m, n.y), -400) + 400; }
  /** A part taken out of the flow that owns it: its Mask node goes, the flow keeps its other parts (one left: its own chain). */
  #without(s, part) {
    const f = s[part] && flowParts(s[part]).length > 1 ? s[part] : null;
    if (!f) { if (s[part]) delete s[part]; return; }
    const ids = f.nodes.filter((n) => n.type === 'map.mask' && n.params?.part === part).map((n) => n.id), parts = flowParts(f).filter((p) => p !== part);
    const g = { ...removeNodes(f, ids), parts };
    for (const p of flowParts(f)) delete s[p];
    const ng = parts.length === 1 ? { ...g, part: parts[0], id: idOf(parts[0]) } : g;
    for (const p of parts) s[p] = ng;
  }
  /** New flow owning `parts`: each part's own chain (or today's rule) brought in beside the others, never dropped; seed: each part
   *  gets a Seed and grow chain instead (its own chain stays in history: undo brings it back). */
  newFlow(name, parts, { seed = false } = {}) {
    parts = [...new Set(parts)].filter(Boolean);
    if (!parts.length) return;
    // the genitals grouping's priority is its preset order (penis first); any other flow: the order its parts were picked in
    const pre = FLOW_PRESETS.find((p) => p.parts.every((q) => parts.includes(q)) || p.name === name);
    let g = { ...emptyGraph({ name: name || parts.join(' + ') }), id: newId('flow'), priority: pre ? [...pre.parts.filter((p) => parts.includes(p)), ...parts.filter((p) => !pre.parts.includes(p))] : [...parts], order: 'fixed', claimMargin: 3.125 };
    for (const p of parts) g = this.#bring(g, p, g.nodes.length ? this.#below(g) : 0, seed);
    const s = { ...this.stored };
    for (const p of parts) this.#without(s, p);
    const ng = { ...g, parts };
    for (const p of parts) s[p] = ng;
    this.#commitAll(s, parts.includes(this.part) ? this.part : parts[0]);
  }
  /** A template flow (mask-templates.js) for its parts; one undo step. It replaces the chains those parts had; a part outside the
   *  template that shared a flow with a replaced part returns to today's rule (a flow never lists a part it no longer makes).
   *  keep: parts with a chain of their own are left alone. -> {parts: made, kept: left alone, replaced, dropped}. */
  newTemplate(name, { keep = false } = {}) {
    const tpl = TEMPLATES.find((t) => t.name === name), own = tpl ? tpl.parts.filter((p) => this.stored[p]) : [];
    const g = tpl && templateFlow(this.registry, name, keep ? tpl.parts.filter((p) => !this.stored[p]) : tpl.parts);
    const replaced = g && !keep ? own : [], hit = new Set(replaced);
    const dropped = g ? Object.keys(this.stored).filter((p) => !g.parts.includes(p) && flowParts(this.stored[p]).some((q) => hit.has(q))) : [];
    if (g) { const s = { ...this.stored }; for (const p of dropped) delete s[p]; for (const p of g.parts) s[p] = g; this.#commitAll(s, g.parts.includes(this.part) ? this.part : g.parts[0]); }
    return { parts: g?.parts || [], kept: keep ? own : [], replaced, dropped };
  }
  /** A part joins the shown flow (a one-part chain becomes a flow of two). */
  addPart(part) {
    if (!part || flowParts(this.graph).includes(part)) return;
    const own = this.stored[this.part] ? flowParts(this.graph) : [this.part];
    let g = this.stored[this.part] ?? this.defaultOf(this.part);
    if (own.length === 1) {   // the one-part chain names its Heat and Mask for its part before it shares the canvas
      for (const n of g.nodes) {
        if (n.type === 'src.heat' && !n.params.layer) g = setParams(g, this.registry, n.id, { layer: 'p:' + this.part });
        if (n.type === 'map.mask' && !n.params.part) g = setParams(g, this.registry, n.id, { part: this.part });
      }
      g = { ...g, id: newId('flow'), name: g.name?.startsWith('Mask: ') ? `${this.part} + ${part}` : g.name };
    }
    g = this.#bring(g, part, this.#below(g));
    const s = { ...this.stored };
    this.#without(s, part);
    for (const p of own) delete s[p];
    const parts = [...own, part], ng = { ...g, parts };
    for (const p of parts) s[p] = ng;
    this.#commitAll(s);
  }
  /** A part leaves its flow with a copy of the flow (the other parts' Mask nodes taken out): its own chain from now on. */
  splitPart(part = this.part) {
    const f = this.flowOf(part);
    if (!f) return;
    const others = f.nodes.filter((n) => n.type === 'map.mask' && n.params?.part !== part).map((n) => n.id);
    const mine = { ...removeNodes(f, others), part, parts: [part], id: idOf(part), name: `Mask: ${part}` };
    const s = { ...this.stored };
    this.#without(s, part);
    s[part] = mine;
    this.#commitAll(s, part);
  }
  undo() { const e = this.history.undo(this.#swap); if (e) { this.#save(); this.#rev++; } return e; }
  redo() { const e = this.history.redo(this.#swap); if (e) { this.#save(); this.#rev++; } return e; }
  applyPreset(id, { x = 0, y = 0 } = {}) {
    const pre = this.presets.find((p) => p.id === id);
    if (!pre) return { ids: [], reason: `no preset "${id}"` };
    let ids = [];
    const reason = this.mutate(`add ${pre.name}`, (g) => { const r = placePreset(g, this.registry, pre, { x, y }); ids = r.ids; return r.graph; });
    return { ids: reason ? [] : ids, reason };
  }
  applyFix(fix) {
    if (fix?.kind === 'setParam') return this.mutate(fix.label || 'fix', (g) => setParams(g, this.registry, fix.args.node, { [fix.args.key]: fix.args.value }));
    if (fix?.kind === 'select') { this.selectRequest = { node: fix.args.node, seq: (this.selectRequest?.seq || 0) + 1 }; return ''; }
    return 'not available in a mask chain';
  }
  /** This part's chain becomes a copy of another part's (its own chain, or today's rule there). */
  copyFrom(other) {
    if (!other || other === this.part) return;
    const src = this.stored[other] ?? this.defaultOf(other);
    this.#commit(this.part, { ...src, name: `Mask: ${this.part}`, part: this.part, parts: [this.part] }, this.stored[this.part]);
  }
  /** Back to today's rule (Suggest offers the seeder's own proposals for the part again). */
  reset() { if (this.stored[this.part]) this.#commit(this.part, null, this.stored[this.part]); }
  exportText() { return stringifyGraphFile(this.graph); }
  /** The flat recipe of the shown part's chain or flow (a flow: one recipe, an output per part); with the parts it reads, the whole
   *  set in evaluation order, a flow once. */
  recipeText() {
    const meta = (part) => ({ part, source: sourceMeta(this.heat), inner: INNER, escapes: ESCAPES });
    const own = flowParts(this.graph).length ? flowParts(this.graph) : [this.part];
    // an owner nesting its section by reference: the section's recipe comes along, after it
    const secs = own.map((p) => { const r = toRecipe(this.graphOf(p), this.registry, meta(p)), i = r?.flow ? r.inner?.[p] : r?.inner; return i?.recipe; }).filter((s) => s && !own.includes(s));
    const { order } = chainOrder([...own, ...secs], (p) => chainDeps(this.graphOf(p)));
    const graphs = [...new Set(order.map((p) => this.graphOf(p)))];
    if (graphs.length === 1) return JSON.stringify(toRecipe(this.graph, this.registry, meta(this.part)), null, 1);
    return JSON.stringify({ format: 'pawscript-mask-recipes', version: 1, order, recipes: graphs.map((g) => toRecipe(g, this.registry, meta(flowParts(g)[0] || this.part))) }, null, 1);
  }
  /** The parts whose results feed the Occluded input of a chain's Mask (Part result nodes upstream of it). */
  occludersOf(graph) {
    const out = graph.nodes.find((n) => n.type === 'map.mask' && !n.muted), l0 = out && graph.links.find((l) => l.to === out.id && l.in === 'occluded');
    const by = new Set(), seen = new Set(), stack = l0 ? [l0.from] : [];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const n = graph.nodes.find((x) => x.id === id);
      if (n?.type === 'src.part' && n.params?.part) by.add(n.params.part);
      for (const l of graph.links) if (l.to === id) stack.push(l.from);
    }
    return [...by];
  }

  /**
   * Suggest: the seeder's result with each part that has an edited chain proposed by that chain instead (the chain run on this
   * picture's heat). A chain that fails here (no heat for its layer) leaves that part's seeder proposals as they were.
   * A proposal takes the name of the seeder proposal of its part it overlaps most (who and side kept), else Bottom's.
   * args: {heat, size, painted} as makeMaskSources takes them. A proposal of a chain with an Occluded input carries `occluded`
   * {by: the parts in front, w, h, rle}: on the suggestion only (never painted, never saved in a label).
   * An owner's proposals carry its inner section as the Alt brush stores it (groups.js withSection, clipSection); a section with an
   * edited chain is never a proposal of its own: nested on its owner's chain proposals, or on the seeder's owner groups.
   */
  async propose(res, args) {
    if (!args?.heat || !args.size) return res;
    let groups = [...(res?.groups || [])];
    const memo = new Map(), outs = {}, stored = this.stored;
    for (const part of Object.keys(stored)) outs[part] = (await this.resolvePart(args, memo, part, { want: 'out' }))?.out ?? null;
    const ownerOf = Object.fromEntries(Object.entries(INNER).map(([o, sec]) => [sec, o]));
    for (const [part, g] of Object.entries(stored)) {
      await this.pause();   // a part's outlines are fitted here, one part a task
      const owner = ownerOf[part];
      if (owner) {
        const ours = (x) => !x.unconfirmed && x.poly?.length >= 3 && (x.part || splitName(x.name).part) === owner, sec = outs[part]?.mask;
        if (stored[owner] || !sec || !groups.some(ours)) continue;
        const own = groups.filter(ours), size = { w: sec.w, h: sec.h };
        const isl = own.map((x) => { const a = rasterPoly(x.poly, size).a, cells = []; for (let i = 0; i < a.length; i++) if (a[i] >= 0.5) cells.push(i); return { cells }; });
        const { pieces } = nestInner({ mask: sec }, sec, part, ESCAPES.includes(part), isl);
        groups = groups.map((x) => { const k = own.indexOf(x), { section: _, ...rest } = x; return k < 0 ? x : clipSection(withSection(rest, pieces[k], size)); });   // eslint-disable-line no-unused-vars
        continue;
      }
      const out = outs[part];
      if (!out) continue;
      const by = out.occluded ? this.occludersOf(g) : [];
      const mine = (x) => !x.unconfirmed && (x.part || splitName(x.name).part) === part;
      const old = groups.filter(mine), size = { w: out.mask.w, h: out.mask.h };
      const oldA = old.map((x) => (x.poly?.length >= 3 ? rasterPoly(x.poly, size).a : null));
      groups = groups.filter((x) => !mine(x));
      for (const p of proposalsOf(out)) {
        const poly = fitPoly({ w: p.w, h: p.h, a: p.a }).poly;
        if (!poly) continue;
        let best = -1, bi = 0;
        oldA.forEach((a, k) => { if (!a) return; let i = 0; for (let j = 0; j < a.length; j++) if (a[j] >= 0.5 && p.a[j]) i++; if (i > bi) { bi = i; best = k; } });
        const name = best >= 0 ? old[best].name : groupName({ who: 'c1', part, side: PAIRED.includes(part) ? 'l' : null });
        const grp = { name, part, poly, source: 'seeder', ...(Number.isFinite(p.score) ? { score: p.score } : {}),
          ...(p.occluded ? { occluded: { by, ...encodeMask({ w: p.w, h: p.h, a: p.occluded }) } } : {}) };   // information only: what the chain believes is hidden
        groups.push(p.section ? clipSection(withSection(grp, p.section.a, { w: p.w, h: p.h })) : grp);
      }
    }
    return { ...res, groups };
  }
}
