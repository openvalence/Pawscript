// chainworker.js -- paw-yiim.10: the mask chains off the window's main thread (chain.worker.js). Two workers of the same script: one
// runs the chains (createRunner here, serveChains there), one draws the results (offPaint). No Worker (tests, a failed load): the
// same functions inline, in slices. Same functions, same data: the same masks, bit for bit (test/mask-chain-worker.test.mjs).
//
// What crosses, once each: a picture's heat, pixels and painted groups and the graphs go in by reference number (kept there while the
// window has them), so the resolver's memo sees the same objects as inline; a result's maps come back as transferred copies and are
// the same object here for as long as they are the same map there (an unchanged card does not redraw). The SAM line (masksam.js) runs
// in the worker, beside the nodes that ask; its requests come out here and go to the tracker's queue as before.
import { createMaskCatalog, mapFooter } from '../../lib/graph/nodes/map.js';
import { createCache } from '../../lib/graph/eval.js';
import { summarize } from '../../lib/graph/types.js';
import { partResolver, defaultChain, checkOutput, inSlices } from '../../lib/graph/mask.js';
import { PAIRED, ON_PART, INNER, ESCAPES } from '../tracking/groups.js';
import { viewRasters, stackRGBA, viewPixels, invertCells, contourPath } from './heat.js';
import { mapBitmaps } from '../graph/editor/plot.js';
import { SamCore } from './masksam.js';

/** Parts that may overlap (groups.js ON_PART, either way round: a knot on a penis, a sheath on a torso): Exclusive leaves them alone. */
export const related = (a, b) => (ON_PART[a] || []).includes(b) || (ON_PART[b] || []).includes(a);
/** A resolver of every part's result on a picture: args as MaskChains.setSources takes them, stored: part -> his edited chain. */
export const chainResolver = (reg, stored, defaultOf, args, sam, memo, cache) => partResolver(reg, (p) => stored[p] ?? defaultOf(p), defaultOf,
  { ...args, related, inner: INNER, escapes: ESCAPES, paired: PAIRED, sam: sam?.view(args.picture) ?? null, parts: [...new Set([...(args.parts || []), ...Object.keys(stored)])] }, memo, cache);

/** A card's footer: its node's own line on its outputs, else the first output's. */
function cardNote(e, values) {
  const outs = {}, first = e.ports?.outs?.[0];
  for (const o of e.ports?.outs || []) { const v = values?.get(`${e.node.id}:${o.name}`); if (v !== undefined) outs[o.name] = v; }
  try {
    if (e.def?.summary && Object.keys(outs).length) return e.def.summary(outs, e.node.params);
    if (first && outs[first.name] !== undefined) return (first.type === 'map' && mapFooter(outs[first.name])) || summarize(first.type, outs[first.name]);
  } catch { /* a footer never breaks a result */ }
  return '';
}
const picks = new WeakMap();   // a part's result -> what was picked from it (the same result, the same object: nothing redraws)
/**
 * What the window needs of a part's result (partResolver): 'all': {out, check, result, feet: node -> its card's
 * footer} (the shown chain's cards read every value);
 * 'out': {out, check, result: {values: the probe's only}}; 'note': {out: {claimedBy, inner: {outside}}}, no map. null: no result.
 */
export function pickOf(r, want = 'all', probe = '') {
  if (!r) return null;
  const k = `${want}|${probe}`;
  let by = picks.get(r);
  if (!by) picks.set(r, (by = new Map()));
  if (!by.has(k)) {
    const { out, result, program } = r, check = want !== 'note' && result && program ? checkOutput(program, result) : null, v = probe ? result?.values?.get(probe) : undefined;
    by.set(k, want === 'note' ? { out: out && { claimedBy: out.claimedBy, inner: out.inner && { outside: out.inner.outside } } }
      : want === 'all' ? { out, check, result, feet: new Map([...(program?.nodes || [])].map(([id, e]) => [id, cardNote(e, result?.values)])) }
      : { out, check, result: { values: new Map(v === undefined ? [] : [[probe, v]]) } });
  }
  return by.get(k);
}

// ---- a result across: every map (and every value of a chain) once, then by its number ----
const isMap = (x) => x.w > 0 && x.h > 0 && ArrayBuffer.isView(x.v);
/** pack(value) -> a message for unpack. kept: WeakMap object -> number (what the window holds); note(x): one more, its number;
 *  cards: each map comes with its card's picture. */
function packer(kept, note, transfer, cards) {
  const pack = (x, keep = false) => {
    if (x === null || typeof x !== 'object') return x;
    if (kept.has(x)) return { $ref: kept.get(x) };
    if (ArrayBuffer.isView(x)) { const c = x.slice(); transfer.push(c.buffer); return c; }   // the worker's own copy stays in its cache
    const body = x instanceof Map ? { $map: [...x].map(([k, v]) => [k, pack(v, true)]) } : Array.isArray(x) ? x.map((v) => pack(v)) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, pack(v)]));
    if (!keep && !isMap(x)) return body;
    const bmp = cards && isMap(x) ? grayBitmap(x) : null;
    if (bmp) transfer.push(bmp);
    return { $new: note(x), body, bmp };
  };
  return pack;
}
/** A map as its card draws it (graph/editor/plot.js drawMap: gray, one pixel a cell), made in the worker. */
function grayBitmap(m) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const px = new Uint8ClampedArray(m.w * m.h * 4), c = new OffscreenCanvas(m.w, m.h);
  for (let i = 0; i < m.v.length; i++) { const g = Math.round(255 * Math.min(1, Math.max(0, m.v[i]))); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g; px[i * 4 + 3] = 255; }
  c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(px, m.w, m.h), 0, 0);
  return c.transferToImageBitmap();
}
function unpack(x, held) {
  if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
  if ('$ref' in x) return held.get(x.$ref);
  if ('$new' in x) { const v = unpack(x.body, held); held.set(x.$new, v); if (x.bmp) mapBitmaps.set(v, x.bmp); return v; }
  if (x.$map) return new Map(x.$map.map(([k, v]) => [k, unpack(v, held)]));
  if (Array.isArray(x)) return x.map((v) => unpack(v, held));
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, unpack(v, held)]));
}

// ---- the worker's side ----
class WorkerSam extends SamCore {
  #v = 0; #p = 0; #e = '';
  constructor(job, tell) { super(job); this.tell = tell; }
  get version() { return this.#v; } set version(x) { this.#v = x; this.tell(); }
  get pending() { return this.#p; } set pending(x) { this.#p = x; this.tell(); }
  get error() { return this.#e; } set error(x) { this.#e = x; this.tell(); }
}
/** A newer run of a lane ends the older one at its next node; one for the shown chain ('all') is first given this long to finish, so a
 *  value dragged shows its results on the way (an edit a frame would end every one of them). */
export const GRACE_MS = 100;
/** Answers createRunner's messages: post(message, transfer) sends one back. -> the message handler. */
export function serveChains(post, { pause = tick } = {}) {
  const reg = createMaskCatalog(), cache = createCache({ budgetMB: 32 }), held = new Map(), memos = new Map(), defaults = new Map(), lanes = new Map(), asks = new Map();
  const kept = new WeakMap();
  let ids = 0, asked = 0, ranks = new Map();
  const gone = new FinalizationRegistry((id) => post({ gone: id }));   // a map dropped here is dropped in the window
  const note = (x) => { kept.set(x, ++ids); gone.register(x, ids); return ids; };
  const own = (p) => { if (!defaults.has(p)) defaults.set(p, defaultChain(reg, p)); return defaults.get(p); };
  const state = () => ({ version: sam.version, pending: sam.pending, error: sam.error, waiting: sam.waiting });
  const sam = new WorkerSam((req) => new Promise((res) => { asks.set(++asked, res); post({ ask: asked, req }); }), () => post({ sam: state() }));
  sam.rank = (id) => ranks.get(id) ?? 0;
  // lane -> {t0, grace, next (the newest run waiting), ended}: one run of a lane at a time
  async function line(m) {
    const L = m.lane ? lanes.get(m.lane) : null;
    if (L) { if (L.next) post({ done: L.next.run, stopped: true }); L.next = m; return; }
    const now = { t0: performance.now(), grace: m.want === 'all' ? GRACE_MS : 0, next: null, ended: false };
    if (m.lane) lanes.set(m.lane, now);
    try { await run(m, () => !now.ended && !(now.next && performance.now() - now.t0 >= now.grace)); } catch (e) { post({ done: m.run, error: String(e?.message || e) }); }
    if (m.lane) { lanes.delete(m.lane); if (now.next) line(now.next); }
  }
  async function run({ run: id, part, nested, want, probe, stored, defs, args, memo }, alive) {
    const obj = (o) => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, held.get(n)])), chains = obj(stored), given = obj(defs);
    if (!memos.has(memo)) memos.set(memo, new Map());
    const { heat, painted, pixels, ...rest } = args, resolve = chainResolver(reg, chains, (p) => given[p] ?? own(p), { ...rest, heat: held.get(heat) ?? null, painted: held.get(painted) ?? [], pixels: held.get(pixels) ?? null }, sam, memos.get(memo), cache);
    const r = await inSlices(resolve[nested ? 'nestedSteps' : 'steps'](part), { pause, alive });
    if (r === undefined) return post({ done: id, stopped: true });
    const transfer = [], pack = packer(kept, note, transfer, want === 'all');
    post({ done: id, r: pack(pickOf(r, want, probe), true), sam: state() }, transfer);
  }
  return (m) => {
    if (m.hold) for (const [id, x] of m.hold) held.set(id, x);
    if (m.ranks) for (const [id, k] of m.ranks) ranks.set(id, k);
    if (m.run) line(m);
    else if (m.stop) { const L = lanes.get(m.stop); if (L) { L.ended = true; L.next = null; } }
    else if (m.answer) { asks.get(m.answer)?.(m.r); asks.delete(m.answer); }
    else if (m.edit) sam.edit();
    else if (m.drop) { held.delete(m.drop); memos.delete(m.drop); }
  };
}
/** The pause between slices in the worker: a task of its own, behind the messages already waiting (a newer edit is read first). */
function tick() {
  return new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); res(); }; c.port2.postMessage(0); });
}

// ---- the window's side ----
const newWorker = () => new Worker(new URL('./chain.worker.js', import.meta.url), { type: 'module' });
/**
 * The chain runner of a MaskChains (ctl: its sam, stored, defaults). run(job) -> Promise<pickOf's object | null | undefined (stopped:
 * a newer run of its lane, stop(lane) or close())>. job: {args, memo (a Map: what the results are kept under), part, nested, want,
 * probe, lane, inline (the same run here)}. make: a Worker's maker (tests pass their own).
 */
export function createRunner(ctl, make = typeof Worker === 'undefined' ? null : newWorker) {
  let worker = null, failed = !make, seq = 0, nums = new WeakMap(), hold = [], held = new Map(), wait = new Map(), version = 0;
  let gone = null;
  function start() {
    let w;
    try { w = worker = make(); } catch (e) { return fail(e); }
    nums = new WeakMap(); hold = []; held = new Map(); wait = new Map(); version = 0;
    gone = new FinalizationRegistry((id) => { if (worker === w) w.postMessage({ drop: id }); });
    ctl.sam.remote = { waiting: [], edit: () => w.postMessage({ edit: true }), clear: close };
    w.onmessage = ({ data: m }) => {
      if (worker !== w) return;
      if (m.sam) {
        ctl.sam.remote.waiting = m.sam.waiting; ctl.sam.pending = m.sam.pending; ctl.sam.error = m.sam.error;
        if (m.sam.version !== version) { version = m.sam.version; ctl.sam.version++; }
      }
      if (m.gone) held.delete(m.gone);
      if (m.ask) {
        const answer = (r) => { if (worker === w) w.postMessage({ answer: m.ask, r, ranks: ctl.sam.waiting.map((id) => [id, ctl.sam.rank(id)]) }); };
        Promise.resolve().then(() => ctl.sam.job(m.req)).then(answer, (e) => answer({ error: String(e?.message || e) }));
      }
      if (m.done) {
        const j = wait.get(m.done);
        const r = m.error || m.stopped ? undefined : unpack(m.r, held);   // also when nobody waits: later results name what it brought
        if (!j) return;
        wait.delete(m.done);
        if (m.error) { console.info('[mask chain] run on the main thread:', m.error); j.inline().then(j.res); } else j.res(r);
      }
    };
    w.onerror = (e) => { if (worker === w) fail(e); };
  }
  /** It did not load or died: what was asked, and everything from now on, inline. */
  function fail(e) {
    console.info('[mask chain] runs on the main thread:', e?.message || e);
    failed = true;
    const jobs = [...wait.values()];
    drop();
    for (const j of jobs) j.inline().then(j.res);
  }
  function drop() { worker?.terminate(); worker = null; wait = new Map(); held = new Map(); if (ctl.sam) ctl.sam.remote = null; }
  /** Ends the worker and what it holds (the view closed); the next run starts one. A run without a lane is not the view's (Suggest): it finishes inline. */
  function close() { const jobs = [...wait.values()]; drop(); for (const j of jobs) if (j.lane) j.res(undefined); else j.inline().then(j.res); }
  /** The number of an object the worker holds, sent along with the next message when it does not yet. */
  const num = (x) => {
    if (!x || typeof x !== 'object') return 0;
    if (!nums.has(x)) { const id = ++seq; nums.set(x, id); gone.register(x, id); if (!(x instanceof Map)) hold.push([id, x]); }
    return nums.get(x);
  };
  const numsOf = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, num(x)]));
  return {
    run({ args, memo, part, nested = true, want = 'all', probe = '', lane = '', inline }) {
      if (!worker && !failed && ctl.sam) start();
      if (!worker) return inline();
      const { heat, painted, pixels, size, picture, parts } = args, id = ++seq;
      const m = { run: id, lane, part, nested, want, probe, stored: numsOf(ctl.stored), defs: numsOf(ctl.defaults), memo: num(memo),
        args: { heat: num(heat), painted: num(painted), pixels: num(pixels), size: size && { w: size.w, h: size.h }, picture: picture && { ...picture }, parts: [...(parts || [])] },
        ranks: picture?.id && ctl.sam ? [[picture.id, ctl.sam.rank(picture.id)]] : [], hold };
      hold = [];
      return new Promise((res) => {
        wait.set(id, { res, lane, inline });
        try { worker.postMessage(m); } catch (e) { fail(e); }   // something that does not clone: never a lost run
      });
    },
    /** The runs of a lane end at their next node. */
    stop(lane) { if (!worker) return; for (const [k, j] of wait) if (j.lane === lane) { wait.delete(k); j.res(undefined); } worker.postMessage({ stop: lane }); },
    close,
  };
}

// ---- the results' drawing: stateless calls in a worker of their own (a chain that runs never holds up a picture) ----
export const PAINT = {
  /** A map in a view's rasters, stacked (heat.js); outline: the contour cells where the view has no raster. */
  stack: (map, view, rgb, opts, outline = false) => stackRGBA(viewRasters(map, view, rgb, opts)) ?? (outline ? viewPixels(map, 'outline', rgb, null, null, opts?.section) : null),
  invert: invertCells,
  contour: contourPath,
};
let painter = null, asked = 0;
const waits = new Map();   // id -> {res, fn, args}
function startPainter() {
  if (typeof Worker === 'undefined') return (painter = false);
  try { painter = newWorker(); } catch { return (painter = false); }
  painter.onmessage = ({ data: { paint, r } }) => { const w = waits.get(paint); waits.delete(paint); w?.res(r); };
  painter.onerror = (e) => {
    console.info('[mask chain] draws on the main thread:', e?.message || e);
    painter.terminate(); painter = false;
    for (const w of waits.values()) w.res(PAINT[w.fn](...w.args));
    waits.clear();
  };
}
/** PAINT[fn](...args), off the main thread. */
export function offPaint(fn, ...args) {
  if (painter === null) startPainter();
  if (!painter) return Promise.resolve(PAINT[fn](...args));
  return new Promise((res) => { const id = ++asked; waits.set(id, { res, fn, args }); painter.postMessage({ paint: id, fn, args }); });
}
/** PAINT.stack off the main thread (view: the stored view, copied: it is state). */
export const paintView = (map, view, rgb, opts, outline = false) => offPaint('stack', map, { ...view }, rgb, opts, outline);
/** show(promise | null) hands take() each answer that comes, never an older one after a newer (a drag shows what is ready); null: at once. */
export function newest(take) {
  let n = 0, shown = 0;
  return (p) => { const k = ++n; if (!p) { shown = k; take(null); } else p.then((x) => { if (k > shown) { shown = k; take(x); } }); };
}
