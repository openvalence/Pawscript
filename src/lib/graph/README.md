# `src/lib/graph/` — node-graph CONTRACT

> **2026-12-13:** the script graph is gone (its Graph panel, `doc.js`, `index.js`, the script nodes `nodes/{sources,script,amp,spans,flow,analyze,out,fx,edit,gen,index}.js`,
> `features/graph/integration`, the `.pawproj` `graphs` block). What is left: the engine (`model`, `eval`, `serialize`, `types`), the mask chains
> (`mask.js`, `mask-templates.js`, `presets.js`, `nodes/map.js`, `nodes/contour.js`), the four signal nodes `lib/six-axis.js` runs (`nodes/signal.js`,
> `nodes/util.js`) and the editor (`features/graph/GraphEditor.svelte`) Labeling's mask panel opens. The sections on the
> removed parts (7, 9, 10, 11) are gone with them; the other numbers stay, the code cites them.

This file is the contract the four graph builders code against. They work in parallel and cannot talk to
each other, so every signature here is final: **add, never change**. The design and its reasons are in
`src/features/graph/DESIGN.md`. The user guide is `src/features/graph/README.md`.

Conventions used throughout:
- Everything in `src/lib/graph/` is pure ES modules: no DOM, no Svelte, no `import.meta.glob`, no `app`.
- Scripts follow `src/lib/core/script.js`: `{at:int ms, pos:int 0..100}`, strictly increasing `at`,
  **pos 0 = deepest, 100 = out**.
- Values are immutable. Nothing mutates its input. Tests deep-freeze inputs to enforce this.
- Every refusal is a human sentence in a `reason` string. `''` means OK.
- Colors are `SERIES` keys from `src/ui/kit/tokens.js` (`sky, orange, green, yellow, blue, vermilion,
  pink, gray, violet, lime`), never hex. Resolving them to CSS colors happens in features only.
- Param schemas use the dialect of `src/ui/kit/params.js`. Sanitize with its `coerce` / `normalizeValues`.

## 0. Files and owners

| File | Owner | Exports (sections below) |
|---|---|---|
| `types.js` | ENGINE | port types, compat, adapters, signal/spans/script helpers (§2) |
| `model.js` | ENGINE | ids, `defineNode`, `createRegistry`, graph edit functions, history (§1, §3, §4) |
| `eval.js` | ENGINE | `compile`, `validate`, `createCache`, `evaluate`, `evaluateSync`, hashing (§5) |
| `serialize.js` | ENGINE | versioned load/save, `.pawproj` block, `.pawgraph` files (§6) |
| `index.js` | ENGINE | re-exports every public name of all lib/graph files, including nodes, presets and doc |
| `nodes/**` | NODES | `createCatalog`, `BUILTINS`, wrappers, node definitions (§7) |
| `presets.js` | NODES | `PRESETS` (§8) |
| `doc.js` | INTEGRATION | `makeSources`, bake and preview adapters (§9) |
| `src/features/graph/integration.js` | INTEGRATION | `graphController(app)` (§10) |

Builders' tests import the specific module, never `index.js`, so a sibling file that has not landed yet
cannot break them.

## 1. Graph JSON (version 1)

```js
Graph = {
  v: 1,
  id: 'g…',                       // newId('g')
  name: string,
  rate: 25 | 50 | 100 | 200,       // signal grid in Hz, default 50. dt = 1000/rate ms: 40 | 20 | 10 | 5 (integers)
  nodes: Node[],
  links: Link[],
  frames?: Frame[],                // visual groups only; no effect on evaluation
  lastBake?: { [outNodeId]: { axis: string, key: string, hash: string, time: number } },
  // any other key: preserved untouched
}
Node = {
  id: 'n…',
  type: string,                    // a NodeDef.type. An unknown type is kept verbatim (see §6).
  tv: int,                         // the node type version it was saved with (NodeDef.version)
  x: number, y: number,            // canvas units, snapped to GRID on release
  params: { [key]: value },        // ALL params, defaults included (a library default changing later never changes a saved graph)
  byKind?: { [kind]: { [key]: value } },   // perSpan nodes only: overrides per span kind (§3)
  label?: string | null,           // user title; null = def.title
  muted?: boolean,                 // bypass (§5.6)
  collapsed?: boolean,
  preview?: boolean,               // out.axis only: publish its result as a ghost (default true)
  color?: string | null,           // SERIES key tint
  // any other key: preserved
}
Link  = { id: 'l…', from: nodeId, out: outPortName, to: nodeId, in: inPortName | 'p:<paramKey>' }
Frame = { id: 'f…', title: string, x, y, w, h, color: string | null }
```

Rules:
- One link per input. Wiring a second link into the same input replaces the first. Outputs fan out freely.
- A link into `p:<key>` drives that param (§3, "modulation"). The stored constant stays as the fallback.
- No type is stored on links. Types are resolved by `compile`.
- The view (pan/zoom) and the selection are **not** part of the graph. The editor persists the view in
  `app.settings` key `graph.view.<graphId>`.

## 2. Port types and values (`types.js`)

```js
export const TYPES = {
  script: { label: 'Script', color: 'sky' },
  signal: { label: 'Signal', color: 'green' },
  spans:  { label: 'Spans',  color: 'yellow' },
  number: { label: 'Number', color: 'gray' },
  map:    { label: 'Map',    color: 'orange' },   // the dataset painter's mask chains only (§12)
  any:    { label: 'Any',    color: 'violet' },   // type variable, resolved per node by compile (§5.1)
};
```

| type | JS value | invariant |
|---|---|---|
| `script` | `Action[]` | `isValid` (core). |
| `signal` | `{ i0: int, dt: int, v: Float32Array, range?: [lo, hi] }` | Sample `k` is at `t = (i0 + k) * dt` ms. `dt` = the graph's `1000/rate`. **NaN = unknown** (tracker lost, cut, outside a sampled script). Position-like signals are in pos units (0..100, 0 = deep). Confidence, phase and amplitude are 0..1. `range` is a display hint only. |
| `spans` | `Span[]`, `Span = { t0: int, t1: int, kind?: string, label?: string, value?: number, data?: object }` | Sorted by `t0`, then `t1`. Half-open `[t0, t1)`. `t0 === t1` is a **point** (turns, bookmarks, selections, events). Overlaps are allowed. `data` carries the source record (e.g. a plan segment's `{id, recipe, params, intensity}`). |
| `number` | finite JS number | Booleans are numbers 0/1. A non-finite result is an error, never a silent 0. |
| `map` | `{ w: int, h: int, v: Float32Array, cell?: number }` | A 2D grid, row-major, values 0..1 (binary maps 0/1). `cell` = picture px per heat patch cell (1 on the patch grid). Feeds only `map`; `any` ports never resolve to it. |

### 2.1 Compatibility

```js
compat(from: TypeId, to: TypeId) ->
    { ok: true }                                  // same type, or either side 'any'
  | { ok: true, adapter: 'sample' | 'const' }     // drawn as a diamond badge on the wire
  | { ok: false, reason: string, suggest: string[] }   // suggest = node types that convert
```

| from → to | result |
|---|---|
| same → same | ok |
| `script → signal` | adapter `sample`: linear `posAt` on the grid, NaN outside `[first.at, last.at]`, all-NaN for an empty script. O(n+m) merge walk. |
| `number → signal` | adapter `const`: a filled signal on the grid |
| `signal → script` | refuse. suggest `['sig.toScript', 'sig.sampleAt']` |
| `script → spans` | refuse. suggest `['script.turns', 'script.strokes']` |
| `signal → spans` | refuse. suggest `['spans.threshold']` |
| `spans → signal` | refuse. suggest `['spans.toSignal', 'spans.kindValue']` |
| `script|signal → number` | refuse. suggest `['an.stat']` |
| `spans → script` | refuse. suggest `['flow.switch', 'script.splice']` |
| anything else | refuse, reason names both types |

Param ports follow §3: a `mod:'signal'` param port accepts `signal`, `number` (no adapter) and `script`
(adapter `sample`). A `mod:'number'` param port accepts `number` only.

### 2.2 Helpers (all pure, all exported)

```js
gridFor(range: {t0, t1}, dt) -> { i0, n, dt }       // i0 = floor(t0/dt), n = floor(t1/dt) - i0 + 1
makeSignal(i0, n, dt, fill = NaN) -> Signal
signalAt(sig, t) -> number                          // linear between samples; NaN outside or if a needed neighbor is NaN
sliceSignal(sig, t0, t1) -> Signal                  // subarray view covering [t0, t1] (shares the buffer; values are immutable)
sampleScript(script, grid) -> Signal                // the 'sample' adapter
resampleSeries(t: Float64Array, v: Float32Array, grid, { maxGapMs = Infinity, scale = 1, offset = 0 } = {}) -> Signal
                                                    // irregular series (tracker samples) -> grid; v*scale+offset; NaN where the source is NaN or the gap > maxGapMs
clipScript(script, t0, t1) -> Script                // actions in [t0, t1] PLUS the nearest action outside on each side (keeps interpolation exact)
normSpans(list) -> Spans                            // ints, t0 <= t1 (swapped), sorted; drops non-finite entries
flattenSpans(spans) -> Spans                        // disjoint; where two overlap, the one that starts later owns the overlap (plan semantics); points kept
unionSpans(a, b = []) -> Spans                      // disjoint merge; a merged span keeps the kind/label of its earliest member
intersectSpans(a, b) -> Spans                       // disjoint; kind/label from a
invertSpans(spans, t0, t1) -> Spans                 // the gaps inside [t0, t1)
spanAt(spans, t) -> Span | null                     // on the flattened list; a point matches only t === t0
spansToAts(script, spans) -> Set<int>               // ats inside any span ([t0, t1); a point matches at === t0)
atsToSpans(ats: Iterable<int>, kind?) -> Spans      // sorted points
valueAt(type, value, t) -> number | Span | null     // time-cursor readout: script -> posAt, signal -> signalAt, spans -> spanAt, number -> value
summarize(type, value) -> string                    // default card status: '4 812 pts · 0:00–9:58 · 5–95' | '30 001 smp · 38–92 · 12% gaps' | '14 spans · climax 3, oral 6' | '62.4'
checkValue(type, value) -> ''                       // or a reason (used by the engine on every node output)
bytesOf(type, value) -> number                      // cache estimate: script 40 B/action, signal 4 B/sample, spans 64 B/span, number 8
adapt(adapter, value, grid) -> Value                // applies 'sample' | 'const'
```

## 3. Node definitions (`model.js`)

A node type is one plain object that holds both its declaration and its evaluator.

```js
defineNode(def) -> NodeDef      // validates once and freezes; throws Error('defineNode <type>: <problem>') on a malformed def

NodeDef = {
  type: string,                 // 'group.name'. Stable forever: stored in graphs. Rename = new type + migrate.
  version?: int,                // default 1. Saved as node.tv. migrate() runs when tv < version.
  title: string,
  group: string,                // palette path, segments joined by ' · ', e.g. 'Edit · amplitude'
  icon?: string,                // a kit ICON_NAMES name
  help?: string,                // one or two sentences; shown in search results and the inspector
  aliases?: string[],           // extra search words
  ins: Port[],
  outs: Port[],
  params: Param[],
  variants?: [{ id, title, params, aliases? }],   // palette items that create this type with these params (e.g. gen recipes)
  perSpan?: true,               // the engine adds the optional input `where` (spans) and honors node.byKind (below)
  timeShift?: true,             // the node moves actions in time; downstream spans are not moved (engine adds a 'time-shift' info diag)
  halo?: (p) => number,         // ms of input context needed on each side of a requested range. Default: () => Infinity (global)
  local?: true,                 // output on [a,b] depends only on inputs on [a - halo, b + halo]. Must be proven by the halo test (§11)
  reads?: (p) => [kind, ref?][],// SOURCE nodes only: the document values it depends on (§9). Their identities enter the cache key
  bypass?: { [outName]: inName },   // muted mapping. Default: each output takes the first input of the same type
  migrate?: (params, fromVersion) => params,
  summary?: (outs, p) => string,    // card status line; default summarize() of the first output
  eval(inputs, p, ctx) -> { [outName]: Value },   // synchronous, pure; see below
}

Port = {
  name: string,                 // unique among ins (resp. outs). 'where' and names starting 'p:' are reserved
  type: 'script' | 'signal' | 'spans' | 'number' | 'any',
  label?: string,
  required?: boolean,           // ins only; default false
  accepts?: TypeId[],           // for type 'any': the allowed concrete types (default all four)
  hint?: 'points',              // spans that are points: the editor draws a distinct socket glyph
}

Param = kit params.js Param   // { key, label, type, default, min?, max?, step?, unit?, choices?, group?, hint?, control? }
      & {
  mod?: 'number' | 'signal',    // can be driven by a link into port 'p:<key>' (number-typed params only)
  inline?: boolean,             // shown on the node card (else only in the inspector). Default: first two numeric params
  hidden?: boolean,             // never shown (internal)
  seed?: true,                  // set to a fresh random int when the node is created (stored; duplicates copy it)
  editor?: 'axis' | 'ghost' | 'run' | 'channel' | 'kinds' | 'kindTable' | 'expr' | 'script' | 'spans' | 'shape' | 'color',
}
```

Param `type` is one of `number | float | int | bool | choice` (sanitized by kit `coerce`) or a type the kit
does not know (`text`, `shape`, `json`, `list`), which passes through `coerce` unchanged. A node must tolerate
any JSON value in those. `editor` picks a custom widget: `axis` (AXES ids), `ghost` / `run` (pickers from
`sources.list`), `channel` (the selected run's channel names), `kinds` (multi-select of plan kinds, value
`string[]`), `kindTable` (rows per kind, value `{ [kind]: number | [lo, hi] }`), `expr` (text with live
parse errors), `script` / `spans` (small embedded editors for `const.*`), `shape` (gen shape dropdown),
`color` (SERIES picker).

### 3.1 `eval(inputs, p, ctx)`

- `inputs[name]`: values already adapted to the declared type. An optional input that is not connected is
  `undefined`. For `any` ports the value is of the resolved type.
- `p`: every param coerced, plus, for linked `mod:'number'` params, the linked number (coerced by the
  schema). For a linked `mod:'signal'` param, `p[key]` stays the stored constant and `ctx.param(key)`
  gives the time function.
- Returns an object keyed by output name. A missing key = no value on that output.
- Throwing an `Error` is the error path: its message becomes the diagnostic. Never return NaN silently.
- No `Date`, no `Math.random`, no globals: use `ctx.rng()`.

### 3.2 The evaluation context `ctx`

```js
ctx = {
  range:   { t0, t1 },          // the time range this node must produce correct output on (ms, inclusive)
  full:    { t0: 0, t1: durationMs },
  window:  boolean,             // true when range is a preview window rather than the full timeline
  durationMs: number,
  rate: number, dt: number,     // graph signal grid
  grid(): { i0, n, dt },        // gridFor(ctx.range, ctx.dt): make output signals on this grid
  frameMs: number,              // media frame duration (1000/fps), else 1000/30
  fps: number,
  media: { durationMs, fps, isVfr, width, height } | null,
  param(key): (t: number) => number,   // per-time value of a numeric param: linked signal (NaN -> stored constant), linked number, or constant
  where:  Spans | null,         // perSpan nodes: the flattened `where` input, or null when unconnected
  paramsFor(span): object,      // perSpan nodes: p merged with node.byKind[span.kind] (coerced); span null -> p
  read(kind, ref?): any,        // source nodes: a value declared by def.reads (throws if not declared)
  rng(): () => number,          // seeded [0,1): mulberry32(hashSeed(p.seed ?? 0, def.type)) from gen/util.js
  warn(message, fix?): void,    // a 'warn' diagnostic on this node
  info(message, fix?): void,
  abort: AbortSignal,           // long loops may check ctx.abort.aborted and throw ABORT (exported by eval.js)
}
```

A `local` node must produce correct output on `ctx.range`. Values outside it may be missing. Scripts carry
one neighbor outside each end (`clipScript`). Signals cover `ctx.grid()`.

### 3.3 `perSpan` and `byKind`

For a def with `perSpan: true`:
- the engine adds `{ name: 'where', type: 'spans', label: 'Only inside', required: false }` to its inputs;
- `node.byKind` may hold per-kind param overrides. They are coerced like params, unknown kinds kept;
- `ctx.where` is `flattenSpans(inputs.where)` (or `null`) and `ctx.paramsFor(span)` merges the overrides.

The node decides how to use them. The wrappers in `nodes/` (§7) fold: one call per span, with that span's
params, `timeShift` nodes right to left.

### 3.4 Registry

```js
createRegistry(defs = []) -> Registry
Registry = {
  add(defOrDefs) -> Registry,          // chainable; a duplicate type throws
  get(type) -> NodeDef | null,
  has(type) -> boolean,
  list() -> NodeDef[],                 // registration order
  groups() -> [{ name, items: NodeDef[], groups: [...] }],   // tree from the ' · ' group paths, registration order
  portsOf(node, graph?) -> { ins: Port[], outs: Port[], params: Port[] },
    // ins: def.ins (+ 'where' when perSpan); params: one Port per mod param, name 'p:<key>', type 'signal' | 'number';
    // unknown type: ports inferred from the links touching the node in `graph`, typed 'any' ([] without graph)
}
```

## 4. Graph editing (`model.js`)

All functions are pure. Each returns a new graph, or the same graph plus a reason when refused.

```js
GRID = 20
snap(v, grid = GRID) -> number
newId(prefix) -> string                     // prefix + Date.now().toString(36) + (seq++).toString(36)
emptyGraph({ name = 'Graph', rate = 50 } = {}) -> Graph

addNode(g, reg, type, { x = 0, y = 0, params = {}, byKind, label } = {}) -> { graph, id }
    // params: defaults filled from the def, seed params randomized, then `params` applied and coerced. Unknown type -> throws
removeNodes(g, ids) -> graph               // also removes their links; also deletes lastBake entries
moveNodes(g, ids, dx, dy) -> graph
setParams(g, reg, id, patch) -> graph      // coerced; unknown keys kept
setByKind(g, reg, id, kind, patch | null) -> graph    // null removes that kind's overrides; {} keeps an empty entry
setNodeProps(g, id, { label?, muted?, collapsed?, preview?, color? }) -> graph

planLink(g, reg, { from, out, to, in }) ->
    { ok: true, replace?: linkId, adapter?: 'sample' | 'const' }
  | { ok: false, reason: string, suggest?: string[] }
    // reasons (exact text may vary, meaning may not): 'refused: would loop', 'refused: no such input "x"',
    // 'refused: no such output "y"', 'refused: a node cannot feed itself', 'refused: signal cannot feed script — insert "Signal → Script"'
connect(g, reg, link) -> { graph, id, reason }      // id null and graph unchanged when refused
disconnect(g, linkIds) -> graph
insertOnLink(g, reg, linkId, nodeId) -> { graph, reason }
    // link.from → node's first compatible input, node's first compatible output → link.to
dissolveNodes(g, reg, ids) -> graph        // remove, reconnecting each bypass pair (input source → output targets)
duplicate(g, ids, { dx = 40, dy = 40 } = {}) -> { graph, map: { [oldId]: newId } }   // copies links among the copied nodes
wouldLoop(g, from, to) -> boolean          // DFS: does `to` already reach `from`
upstreamOf(g, ids) -> Set<nodeId>          // excluding ids
downstreamOf(g, ids) -> Set<nodeId>

addFrame(g, { title, x, y, w, h, color = null }) -> { graph, id }
patchFrame(g, id, patch) -> graph
removeFrames(g, ids) -> graph

toPreset(g, ids, { name = '' } = {}) -> Preset            // copy: the nodes, links among them, frames fully inside
applyPreset(g, reg, preset, { x = 0, y = 0 } = {}) -> { graph, ids, map }
    // ids remapped, positions offset so the preset's top-left lands at (x, y), params completed with defaults

createHistory(limit = 100) -> { push(entry), undo(swap) -> entry|null, redo(swap) -> entry|null, canUndo, canRedo, clear() }
    // Phosphor's: undo pops `back`, pushes swap(entry) onto `fwd`; push clears `fwd`. Used only in local-undo mode (§10)
```

## 5. Evaluation (`eval.js`)

### 5.1 Compile and validate

```js
compile(graph, reg) -> Program
Program = {
  graph, reg,
  order: nodeId[],                       // topological; ties broken by node id (deterministic)
  nodes: Map<nodeId, { node, def: NodeDef | null, ports: { ins, outs, params }, inLinks: Map<inPortName, Link> }>,
  types: Map<'nodeId:port', TypeId>,     // resolved; 'any' replaced by the concrete type where it can be
  adapters: Map<linkId, 'sample' | 'const'>,
  outputs: nodeId[],                     // nodes of type out.axis / out.ghost
  diags: Diag[],                         // static diagnostics (below)
  structureKey: string,                  // hash of nodes' ids/types and links; params excluded
}
validate(graph, reg) -> Diag[]           // = compile(graph, reg).diags
withGraph(program, graph) -> Program     // same structure, new params; throws if the structureKey differs
```

`compile` runs only when structure changes (nodes added/removed, links, type versions). A param edit
reuses the Program: `evaluate` reads params from `program.graph`, which the caller may swap with
`withGraph(program, graph)`, which returns a Program sharing everything but `graph`. It is only valid when
`structureKey` is unchanged, and it throws otherwise.

`any` resolution: per node, the first connected input in port order that is typed `any` fixes T. Every
`any` input and output then takes T. A later conflicting input gets a `type` diagnostic on its link.

Static checks: `cycle` (error on every node of the cycle; files can lie), `unknown-type` (error),
`dangling-link` (warn; the link is ignored), `type` (error on the link), `missing-input` (error: a required
input is unconnected), `param` (warn: a stored value was out of range and coerced), `output-collision`
(error on every unmuted `out.axis` writing the same axis), `self-reference` (warn: an `out.axis` whose
upstream contains `src.axis` of the same axis; fix kind `freezeSource`).

### 5.2 Diagnostics

```js
Diag = {
  id: string,                    // stable: `${code}@${node ?? link}${port ? ':' + port : ''}`
  node?: nodeId, port?: string, link?: linkId,
  severity: 'error' | 'warn' | 'info',
  code: 'cycle' | 'unknown-type' | 'dangling-link' | 'type' | 'missing-input' | 'param' | 'output-collision'
      | 'self-reference' | 'throw' | 'upstream' | 'invalid-output' | 'source-missing' | 'time-shift'
      | 'empty' | 'gaps' | 'slow' | 'note',
  message: string,
  origin?: nodeId,               // 'upstream': the failing node
  fix?: Fix,
}
Fix =
    { label, kind: 'insertBefore', args: { node, port, type } }     // insert a node of `type` on the link into node.port
  | { label, kind: 'insertAfter',  args: { node, port, type } }     // insert after node's output port (rewires its links)
  | { label, kind: 'setParam',     args: { node, key, value } }
  | { label, kind: 'freezeSource', args: { node } }                 // src.axis → pinned ghost + src.ghost (integration)
  | { label, kind: 'select',       args: { node } }
```

`ctx.warn` / `ctx.info` messages from nodes get code `note`. Nodes may pass a `fix`.

### 5.3 Cache keys (computed before a node runs)

```
key(node) = H(type, tv, stableJSON(params), stableJSON(byKind ?? null), rate, muted,
              for each connected input and param port in port order: [port, key(src), srcPort, adapter],
              rangeKey (only when this node runs windowed), sourceTokens (source nodes: tokenOf of each reads() value))
```

- Node ids never enter keys. Identical sub-chains share cache entries and a preset remap keeps them.
- `tokenOf(value)`: objects are keyed by identity through a `WeakMap` counter, primitives by JSON, and
  `undefined` by `'∅'`. Document values are immutable, so identity changes iff content may have changed.
  Undo hands back the old array, so it hits the cache. A false hit is impossible. A false miss (equal
  content, new array) only recomputes.
- A muted node's key = `H('mute', key of the input it passes)`.

```js
hashKey(...parts) -> string     // FNV-1a over the parts' canonical strings, 53-bit, base 36
stableJSON(value) -> string     // sorted object keys; typed arrays refused (never part of params)
tokenOf(value) -> string
ABORT                           // the Error instance a node throws to abort cooperatively
```

### 5.4 Cache

```js
createCache({ budgetMB = 64 } = {}) -> Cache
Cache = {
  get(key) -> { outs, bytes } | undefined,
  set(key, outs, bytes) -> void,
  pinOnly(keys: Iterable<string>) -> void,   // entries outside the LRU budget (the latest value of every node); replaces the previous pin set
  clear() -> void,
  stats() -> { entries, bytes, pinnedBytes, hits, misses },
}
```

The cache is an LRU over keys against a byte budget (`bytesOf`), plus a pinned set. `evaluate` pins the
keys of every node it evaluated or hit, so flipping a param back and forth or A/B never thrashes. It is
in memory only and never persisted.

### 5.5 Evaluate

```js
evaluate(program, run: RunContext, opts?: EvalOptions) -> Promise<Result>   // yields to the event loop every run.yieldMs between nodes
evaluateSync(program, run, opts) -> Result                                  // same, no yielding (tests, bake fallbacks)

RunContext = {
  sources: Sources,            // §9
  durationMs: number,
  media?: object | null, frameMs?: number,
  cache: Cache,
  abort?: AbortSignal,
  yieldMs?: number,            // default 8
}
EvalOptions = {
  targets?: (nodeId | `${nodeId}:${port}`)[],   // default program.outputs
  range?: { t0, t1 } | null,                     // null (default) = the full timeline
}
Result = {
  values: Map<`${nodeId}:${port}`, Value>,       // every output of every node evaluated or hit (never faults)
  status: Map<nodeId, 'ok' | 'cached' | 'error' | 'blocked' | 'muted' | 'skipped'>,
  keys:   Map<nodeId, string>,                   // content key per evaluated node (bake status, preview dedup)
  stats:  Map<nodeId, { ms: number, bytes: number, hit: boolean }>,
  diags:  Diag[],                                // static + runtime, deduplicated by id
  ms: number,
  aborted: boolean,
  range: { t0, t1 },
  window: boolean,
}
```

Semantics:
1. **Pull.** Only targets and their ancestors are evaluated, in `program.order`.
2. **Memo.** On a key hit, the node is `cached` and its outputs are reused. Otherwise `def.eval` runs and
   every output is checked with `checkValue`. An invalid script is repaired by `normalize`, invalid spans by
   `normSpans`, and the node gets a `warn` `invalid-output` diag. Other invalid values make the node an error.
3. **Windowed.** With `opts.range`, a node whose own def and every ancestor's def are `local` with a finite
   halo runs on `range` widened by the summed downstream halos. Any other node runs on the full timeline,
   which is cached, so it is computed once. Values are therefore valid **at least** on `opts.range`.
   Consumers slice.
4. **Errors.** A node that throws, has a missing required input, or has an unknown type, is `error` and has
   no outputs. A node whose required input comes from an `error`/`blocked` node is `blocked`, with an
   `info` `upstream` diag naming `origin`. Only root causes are drawn red. Optional inputs from a failed
   node arrive as `undefined`. Outputs that do not depend on a failure still evaluate.
5. **Abort.** It is checked between nodes, and in nodes that poll `ctx.abort`. An aborted run resolves
   with `aborted: true`. Completed nodes stay cached.
6. **Determinism.** The same graph with the same source tokens gives bit-identical values.

### 5.6 Mute

A muted node is not evaluated. Each output takes the value of `def.bypass[out]` (default: the first input of
the same type). With no such input, the output is missing, and downstream required inputs make those
nodes `blocked`. A muted `out.*` node is `muted` and is skipped by preview and bake.

## 6. Serialization (`serialize.js`)

```js
GRAPH_VERSION = 1
MIGRATIONS = {}                                  // { [v]: (obj) => obj of version v+1 }
parseGraph(raw, reg) -> { graph, diags }
  // tolerant: migrates; fills missing ids/name/rate (rate snapped to 25|50|100|200, default 50); x/y finite;
  // KEEPS nodes of unknown type verbatim (their params and links survive; compile reports 'unknown-type');
  // runs def.migrate when node.tv < def.version; coerces params of known types (unknown keys kept);
  // drops links whose endpoints are missing ('dangling-link' warn); renames duplicate ids; keeps unknown keys at every level.
  // Never throws for content problems; throws Error('not a graph: ...') only when raw is not an object.
serializeGraph(graph) -> object                  // plain JSON (drops undefined fields only)
parseGraphs(block, reg) -> { graphs: Graph[], diags }     // block = .pawproj feature block value { v: 1, items: Graph[] }; null/undefined -> []
serializeGraphs(graphs) -> { v: 1, items: object[] }
stringifyGraphFile(graphOrPreset) -> string      // JSON text { format: 'pawgraph', version: 1, graph }
parseGraphFile(text, reg) -> { graph, diags }    // throws Error('not a .pawgraph file: ...')
```

The `.pawproj` block key is **`graphs`**, holding `{ v: 1, items: Graph[] }` (lib/io `getBlock`/`setBlock`).

## 8. Presets (`presets.js`, NODES)

```js
PRESETS: Preset[]
Preset = {
  id, name, description, tags: string[],
  rate?: number,
  nodes: [{ id, type, x, y, params?, byKind?, label? }],   // params may be partial: applyPreset fills defaults
  links: [{ from, out, to, in }],
  frames?: Frame[],
  slots?: [{ node, param, auto: 'tracker' | 'reference' | 'run' | `axis:${string}` }],   // bound by integration on placement
}
```

Required ids (the user guide refers to them): `tracker-cleanup`, `mix-trackers`, `roll-from-phase`,
`twist-from-phase`, `ab-smoothing`, `polish`, `fill-dropouts`, `scene-flip-fix`. Also `tracked-effects` (tracker ghost → `fx.apply` ← `src.fx` → stroke, `inside`).

## 12. Mask chains (`nodes/map.js`, `mask.js`)

The dataset painter's heat -> mask playground: one graph per part (`graph.part`), stored in app.settings
`labeling.maskChains` as `{ v: 1, items: Graph[] }`. Its registry is `createMaskCatalog()` (map nodes and the painter
sources `src.heat`, `src.body`, `src.painted` only; `createCatalog` never lists them). Every map node is a pure function
with plain numeric params. `makeMaskSources` gives the reads (`heat`, `body`, `size`, `painted`), `runChain` evaluates
every node synchronously (the painter runs `partResolver` in a Web Worker, `features/labeling/chainworker.js`), `chainOutput` / `proposalsOf` read the `map.mask` output, `toRecipe` flattens a chain into
ordered `{id, op, params, inputs}` steps for fixed code. `presets.js maskPreset(part)` is today's Suggest rule
(test/graph-map.test.mjs checks it against an independent implementation).

Grids. A map runs on any grid between the heat grid (about 16 px patches, e.g. 37 x 64) and the mask grid (320 wide, e.g.
320 x 554; not a multiple of the heat grid). Lengths and areas in params are px@1000 / px²@1000 (the picture's long side
taken as 1000 px), converted to the cells of the map at hand, so a Subdivide changes no physical size. A node with two map
inputs or more resamples the coarser ones to the finest grid among them: nearest for a binary map (it stays binary), bilinear
(pixel centers) for a graded one (`alignMaps`; SAM and Check resample their inputs themselves). The Mask output takes any grid
and brings it to the mask grid at the end (Upscale's resampling, soft 0.4 cells; a binary mask stays binary), so neither
Upscale nor Subdivide is needed for a valid chain. Subdivide multiplies the grid by 2, 3 or 4 and never passes the mask grid.

Inner sections. A part with an inner section (groups.js `INNER`: penis -> knot, head -> tongue, ...) nests it on its proposals in
an order fixed by definition: the owner's mask first, computed without its Inner (`withoutInner` drops the wire from every run);
then the section, which may read the owner's result (outside its owner's flow its heat and mask are clipped to the owner, unless it
is in `ESCAPES`; inside a flow the claims do it); then the attach (`partResolver(...).nested`, `nestInner`). The owner's Mask has an
optional Inner map and `innerMode`: auto (no wire: the section's own result), wired (the wire: a flow part's Mask gives that part's
result, any other node its value in the owner's run), none. Each owner island keeps the section's cells inside it (an escaping
section: each of its islands whole, on the owner island it overlaps most); a section island in no owner island is dropped and
counted on the Mask ("1 outside"). A proposal carries its piece as `section: {id, a}`; Suggest and the train pool store it on the
group as the Alt brush does (`withSection`, `clipSection`). The owner's recipe names the section by reference (`inner.recipe`) or
by its wire (`inner.from`) with the attach rule; Check on the owner reads the section's heat and never counts it as spill.

## PROVENANCE

Adapted from OpenValence/Phosphor (same owner, Apache-2.0, a sibling checkout):
- From `src/model/graph.js`:
  - `newId` (l.210), `snap`/`GRID` (l.351);
  - `createHistory` (l.359-370);
  - `wouldLoop` (l.238, rels removed) and `topo` (l.595, generalized to all nodes with deterministic ties);
  - the `planLink`/`addLink` refusal-string shape (l.561-592);
  - the MATH/COMPARE tables (l.435-494);
  - `lowpassStep`/`slewStep`/`hysteresis` (l.58-78), rewritten as zero-phase whole-array functions;
  - load-time filtering (l.719-735), changed to KEEP unknown node types.
- From `src/plugins/graph.js`: the `step` snapshot/restore pattern (l.462-542) and the preset id remap (`applyPreset`, l.696).
- From `src/ui/graph/GraphEditor.svelte` and `GraphPalette.svelte` (editor, see DESIGN.md).
- `docs/GRAPH.md`, as the behavior-spec template.

Record the same in each adapted file's header.
