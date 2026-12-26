// The mask chain's test set and scratch pictures in the painter (masktests.js and scratch.js have the pure rules). Each picture's
// heat is read once while the view is open (its own job owner: the picture on screen keeps its own requests); then the shown part's
// chain runs on every picture, DEBOUNCE_MS after the chain stops changing (a drag never runs the sheet per step): the visible
// pictures first (priorityOf), the hidden ones once no visible picture waits on SAM; a task per changed tile. A tile keeps its last
// result until its new one is ready. Each picture keeps its own memo of part results (an edit of the torso chain never reruns the
// penis chain there either) and its last tile (an unchanged result is the same tile object: nothing redraws).
// Scratch pictures (dropped images, chosen video frames) are listed by path in settings 'labeling.scratch' (per app): never in the
// dataset, never labeled or trained on, never in a project.

import { untrack } from 'svelte';
import { normTests, toggleTest, snapshotRefs, snapshotScratch, maskMeasure, dropNote, iouOf, drawRandom, RANDOM_N, normCompare, toggleCompare, randomRow } from './masktests.js';
import { normScratch, addScratch, sortDrop, frameItem, changeNote, itemName } from './scratch.js';
import { components } from '../../lib/graph/nodes/map.js';
import { maskSize, isIgnore } from '../tracking/groups.js';
import { restoreGroups } from './labels.js';
import { flowParts, paintedMaps } from './maskchains.svelte.js';

export const TESTS_KEY = 'labeling.maskTests', SCRATCH_KEY = 'labeling.scratch', COMPARE_KEY = 'labeling.maskCompare';
export const DEBOUNCE_MS = 400;
/** A picture's place in line for SAM and the sheet's runs: 0 the picture on screen, 1 a visible one (the compare row in the compare
 *  layout, every sheet picture in the sheet layout), 2 a hidden one. */
export function priorityOf(ws, id) {
  if (id === (ws.maskScratch ? ws.maskTests?.current?.id : ws.current?.key)) return 0;
  return ws.maskLayout !== 'compare' || ws.maskTests?.compare.ids.includes(id) ? 1 : 2;
}

export class MaskTests {
  tests = $state(normTests(null));
  scratch = $state.raw([]);        // scratch items (scratch.js)
  compare = $state(normCompare(null));   // the compare row (masktests.js normCompare): evaluated first, with the sheet
  scratchAt = $state(0);           // the scratch picture the window shows in its scratch view
  videos = $state.raw([]);         // dropped videos waiting for frames to be picked (the first is shown)
  tiles = $state.raw(new Map());   // key | scratch id -> {map (what the window shows), islands, iou, drop, failed, inner (the nested section), innerIou}
  fetching = $state(null);         // {done, total} while pictures' heat is read
  random = $state.raw([]);         // keys of the Random draw (not saved; Keep moves one into the test set)
  randomNote = $state('');
  allOn = $state(false);           // after the shown part, compute every other part with an edited chain (All parts)
  allDefaults = $state(false);     // ... and the parts on today's rule too
  show = $state('part');           // what the tiles draw: 'part' (the shown part), 'flow' (its flow's parts), 'all' (every computed part)
  allProgress = $state(null);      // {part, done, total} while other parts are computed
  byPart = $state.raw(new Map());  // part -> Map(id -> map): what the tiles draw with all parts on
  #data = $state.raw(new Map());   // key | id -> {heat, size, painted, memo, file?} | {failed: true}
  #tok = 0; #timer = 0; #fetchTok = 0; #fetchP = null;
  /** The run of the sheet in progress (a promise; resolved when it and the parts after it are done): tests await it. */
  running = Promise.resolve();

  /** wait(fn, ms) / clear(id): the debounce's timer; tick(): the pause between pictures. Tests pass a fake clock. */
  constructor(ws, { wait = (fn, ms) => setTimeout(fn, ms), clear = (id) => clearTimeout(id), tick = () => new Promise((r) => setTimeout(r, 0)) } = {}) {
    Object.assign(this, { wait, clearWait: clear, tick });
    this.ws = ws;
    this.tests = normTests(ws.real.settings?.get?.(TESTS_KEY));
    this.scratch = normScratch(ws.real.settings?.get?.(SCRATCH_KEY));
    this.compare = normCompare(ws.real.settings?.get?.(COMPARE_KEY));
  }
  has(key) { return !!key && this.tests.keys.includes(key); }
  /** The test pictures in this folder (a key from another folder stays stored, not shown). */
  get images() { return this.tests.keys.map((k) => this.ws.images.find((im) => im.key === k)).filter(Boolean); }
  get randomImages() { return this.random.map((k) => this.ws.images.find((im) => im.key === k)).filter(Boolean); }
  /** The compare row as shown: {id, im | it} for each stored id in this folder or the scratch list. */
  get compareItems() {
    return this.compare.ids.map((id) => { const it = this.scratch.find((x) => x.id === id), im = it ? null : this.ws.images.find((x) => x.key === id); return it ? { id, it } : im ? { id, im } : null; }).filter(Boolean);
  }
  #saveCompare() { this.ws.real.settings?.set?.(COMPARE_KEY, this.compare); }
  toggleCompare(id) {
    const r = toggleCompare(this.compare.ids, id);
    if (r.reason) { this.ws.real.toast?.(`Not added: ${r.reason}`, 'warn'); return; }
    this.compare = { ids: r.ids }; this.#saveCompare(); this.fetch();
  }
  /** A fresh random row: test set and scratch pictures first, the folder tops it up. */
  randomCompare(rand = Math.random) {
    this.compare = normCompare({ ids: randomRow({ pool: [...this.tests.keys.filter((k) => this.ws.images.some((im) => im.key === k)), ...this.scratch.map((it) => it.id)], images: this.ws.images, labeled: this.ws.labeled || new Set(), rand }) });
    this.#saveCompare(); this.fetch();
  }
  /** A sheet or compare picture becomes the one the window shows. */
  open(id) {
    const s = this.scratch.findIndex((x) => x.id === id);
    if (s >= 0) { this.scratchAt = s; this.ws.maskScratch = true; return; }
    const i = this.ws.images.findIndex((im) => im.key === id);
    if (i >= 0) { this.ws.maskScratch = false; this.ws.show(i); }
  }
  /** A new Random draw from the open folder (replaces the last one): unlabeled pictures first, none already in the test set. */
  drawRandom(rand = Math.random) {
    const r = drawRandom(this.ws.images, { exclude: new Set(this.tests.keys), labeled: this.ws.labeled || new Set(), n: RANDOM_N, rand });
    this.random = r.keys;
    this.randomNote = `${r.keys.length} random, ${r.unlabeled} unlabeled`;
    this.fetch();
  }
  /** A Random picture moves into the test set. */
  keep(key) { this.random = this.random.filter((k) => k !== key); if (!this.has(key)) this.toggle(key); }
  /** Stage the shown part's result on a picture of the sheet for the train pool (a scratch one too), or take it out again. */
  togglePool(key) {
    const part = this.ws.masks.part, it = this.scratch.find((x) => x.id === key), t = this.tiles.get(key), d = this.#data.get(key);
    const img = it ? (d?.file ? { key, path: d.file, scratch: true } : null) : this.ws.images.find((im) => im.key === key);
    if (this.ws.isStaged(key, part)) this.ws.unstageResult(key, part);
    else if (img && t?.mask) this.ws.stageResult(img, part, { mask: t.mask, score: t.score, inner: t.inner }, d?.heat, d?.painted || []);
  }
  setAll(on) { this.allOn = !!on; if (!on) { this.#allTok++; this.ws.masks.runner?.stop('others'); this.allProgress = null; } else this.refresh(0); }
  setAllDefaults(on) { this.allDefaults = !!on; if (this.allOn) this.refresh(0); }
  #save() { this.ws.real.settings?.set?.(TESTS_KEY, this.tests); }
  #saveScratch() { this.ws.real.settings?.set?.(SCRATCH_KEY, this.scratch); }
  toggle(key) {
    if (!key) return;
    const r = toggleTest(this.tests, key);
    if (r.reason) { this.ws.real.toast?.(`Not added: ${r.reason}`, 'warn'); return; }
    this.tests = r.tests; this.#save();
    if (!this.has(key)) { const t = new Map(this.tiles); t.delete(key); this.tiles = t; }
    this.fetch();
  }

  // ---- scratch ----
  get current() { return this.scratch[Math.min(this.scratchAt, this.scratch.length - 1)] ?? null; }
  /** The current scratch picture's sources for the panel ({heat, size, painted: []}), once its heat is read; else null. */
  get currentArgs() { const d = this.current && this.#data.get(this.current.id); return d?.heat ? { heat: d.heat, size: d.size, painted: [], pixels: d.pixels ?? null } : null; }
  /** Whether a read picture has its pixels (the Picture source reads them). */
  hasPixels(id) { return !!this.#data.get(id)?.pixels; }
  /** What a compare cell's region of interest comes from (masktests.js roiRegions): painted groups, the result, the part's heat. */
  roiSources(id, part) { const d = this.#data.get(id); return { painted: d?.painted || [], mask: this.tiles.get(id)?.mask ?? null, heat: d?.heat?.parts?.[part] ?? null }; }
  /** The picture file a scratch item shows (a video frame: its extracted still, once made). */
  fileOf(it) { return it?.kind === 'frame' ? this.#data.get(it.id)?.file || '' : it?.path || ''; }
  nameOf = itemName;
  step(d) { if (this.scratch.length) this.scratchAt = (Math.min(this.scratchAt, this.scratch.length - 1) + d + this.scratch.length) % this.scratch.length; }
  /** Dropped or picked paths: images join the scratch list, videos wait for frames to be picked. */
  addPaths(paths) {
    const { images, videos, ignored } = sortDrop(paths);
    if (images.length) this.#add(images);
    if (videos.length) this.videos = [...this.videos, ...videos];
    if (ignored) this.ws.real.toast?.(`${ignored} file${ignored === 1 ? '' : 's'} skipped: not a picture or a video`, 'quiet');
  }
  addFrames(video, times) { this.#add(times.map((t) => frameItem(video, t))); }
  doneVideo() { this.videos = this.videos.slice(1); }
  #add(items) {
    const r = addScratch(this.scratch, items);
    this.scratch = r.list; this.#saveScratch();
    if (r.refused) this.ws.real.toast?.(`${r.refused} not added: scratch holds ${this.scratch.length} at most`, 'warn');
    if (r.added) { this.scratchAt = this.scratch.length - r.added; this.ws.maskScratch = true; }
    this.fetch();
  }
  removeScratch(id) { this.scratch = this.scratch.filter((x) => x.id !== id); this.#saveScratch(); const t = new Map(this.tiles); t.delete(id); this.tiles = t; }
  clearScratch() { this.scratch = []; this.scratchAt = 0; this.#saveScratch(); this.tiles = new Map([...this.tiles].filter(([k]) => !k.startsWith('img:') && !k.startsWith('frm:'))); this.ws.maskScratch = false; }

  /** What the sheet still runs in the worker ends (chainworker.js). */
  #stop() { this.ws.masks.runner?.stop('sheet'); this.ws.masks.runner?.stop('others'); }
  /** The view closed: the heat read goes (read again next time). */
  clear() { this.#stop(); this.#fetchTok++; this.#tok++; this.#allTok++; this.clearWait(this.#timer); this.#data = new Map(); this.tiles = new Map(); this.byPart = new Map(); this.random = []; this.randomNote = ''; this.fetching = null; this.allProgress = null; }
  #put(id, d) { const m = new Map(this.#data); m.set(id, d); this.#data = m; }
  /** Read the heat of every test and scratch picture not read yet, one at a time (pictures added meanwhile too); then evaluate the
   *  sheet. -> a promise resolved when the reading is done (one in flight: the same promise). */
  fetch() { return (this.#fetchP ??= this.#fetchAll().finally(() => { this.#fetchP = null; })); }
  #todo() { return [...this.compareItems, ...[...this.images, ...this.randomImages].map((im) => ({ id: im.key, im })), ...this.scratch.map((it) => ({ id: it.id, it }))].filter((x, i, a) => !this.#data.has(x.id) && a.findIndex((y) => y.id === x.id) === i); }
  async #fetchAll() {
    const tok = ++this.#fetchTok;
    for (let todo = this.#todo(); todo.length; todo = this.#todo()) {
      this.fetching = { done: 0, total: todo.length };
      for (const x of todo) {
      if (tok !== this.#fetchTok || !this.ws.maskOn) { this.fetching = null; return; }
      let d = { failed: true };
      try {
        if (x.im) {
          const label = await this.ws.readLabel(x.id), heat = await this.ws.testHeat(x.im, label);
          if (heat) {
            const size = maskSize(label?.w && label?.h ? label.w / label.h : aspectOf(heat));
            d = { heat, size, painted: paintedMaps(restoreGroups(label).filter((g) => !isIgnore(g)), size), memo: new Map(), picture: { id: x.id, image: x.im.path }, pixels: await this.#pixels(x.im.path) };
          }
        } else {
          const file = x.it.kind === 'frame' ? await this.ws.scratchFrame(x.it) : x.it.path, heat = file ? await this.ws.testHeat({ path: file, key: x.id }, null) : null;
          if (heat) d = { heat, size: maskSize(aspectOf(heat)), painted: [], memo: new Map(), file, picture: { id: x.id, image: file }, pixels: await this.#pixels(file) };
          else if (file) d = { failed: true, file };
        }
      } catch { /* the tile shows no result */ }
      if (tok !== this.#fetchTok) return;
      this.#put(x.id, d);
      this.fetching = { done: this.fetching.done + 1, total: this.fetching.total };
      }
    }
    this.fetching = null;
    this.refresh(0);
  }
  async #pixels(path) { try { return (await this.ws.picturePixels?.(path)) ?? null; } catch { return null; } }
  /** Evaluate the sheet after `ms` of quiet. */
  refresh(ms = DEBOUNCE_MS) {
    this.clearWait(this.#timer);
    const tok = ++this.#tok;
    this.#stop();
    this.#timer = this.wait(() => { this.running = this.#run(tok); }, ms);
  }
  /** Every picture evaluated: the compare row first, then the sheet's test set, Random draw and scratch pictures. */
  get ids() { return [...new Set([...this.compareItems.map((x) => x.id), ...this.images.map((im) => im.key), ...this.randomImages.map((im) => im.key), ...this.scratch.map((it) => it.id)])]; }
  #args(d) { return { heat: d.heat, size: d.size, painted: d.painted, parts: Object.keys(d.heat.parts || {}), picture: d.picture, pixels: d.pixels ?? null }; }
  #allTok = 0;
  async #run(tok) {
    const ctl = this.ws.masks, part = ctl.part, probe = ctl.probe, refs = this.tests.refs[part] || {}, xrefs = this.tests.xrefs[part] || {};
    const rank = new Map(this.ids.map((id) => [id, priorityOf(this.ws, id)])), ids = [...rank.keys()].sort((a, b) => rank.get(a) - rank.get(b));
    let next = new Map([...this.tiles].filter(([k]) => rank.has(k)));
    if (next.size !== this.tiles.size) this.tiles = next;
    for (const id of ids) {
      if (tok !== this.#tok) return;
      // the visible pictures' SAM stages first: the hidden ones after them
      if (rank.get(id) === 2 && ids.some((k) => rank.get(k) < 2 && ctl.sam?.busy(k))) return;
      const d = this.#data.get(id);
      if (!d) continue;
      const r = d.failed ? null : await ctl.resolvePart(this.#args(d), d.memo, part, { want: 'out', probe: probe ? `${probe.node}:${probe.port}` : '', lane: 'sheet', pause: this.tick, alive: () => tok === this.#tok });
      if (tok !== this.#tok) return;
      const t = d.failed ? FAILED : this.#tile(id, d, part, r, probe, refs, xrefs);
      if (t === next.get(id)) continue;
      next = new Map(next).set(id, t);
      this.tiles = next;
      await this.tick();   // a task per changed tile: the page stays live
    }
    if (tok !== this.#tok) return;
    this.#setPart(part, new Map([...next].map(([k, t]) => [k, t.mask ?? null])));
    const hasIou = [...next.values()].some((t) => Number.isFinite(t.iou)), hasScratch = this.scratch.some((it) => next.get(it.id)?.measure);
    if ((hasIou && !this.tests.refs[part]) || (hasScratch && !this.tests.xrefs[part])) this.snapshot();   // a part's first reference
    await this.#runOthers(tok, this.allOn);
  }
  /** A picture's tile from its part result r: the same object while r, the probe and the reference note are the same. */
  #tile(id, d, part, r, probe, refs, xrefs) {
    const pk = probe ? `${probe.node}:${probe.port}` : '';
    let c = d.cell;
    if (!c || c.r !== r || c.pk !== pk) {
      const out = r?.out, inner = out?.inner?.map ? out.inner : null, pv = probe ? r?.result?.values?.get(pk) : null, islands = out ? components(out.mask).length : null;
      const iou = out ? iouOf(out.mask, d.painted, part) : null, measure = out ? maskMeasure(out.mask, islands) : null;
      const ck = r?.check ?? null, trust = Number.isFinite(out?.trust) ? out.trust : ck?.verdict ?? null;
      c = d.cell = { r, pk, tile: null, base: { map: pv?.w ? pv : out?.mask ?? null, mask: out?.mask ?? null, islands, iou, measure, failed: !out,
        trust, state: ck?.state ?? '', inner, score: out?.score ?? null, innerIou: inner ? iouOf(inner.map, d.painted, inner.id) : null } };
    }
    const drop = d.painted.length || this.has(id) ? dropNote(c.base.iou, refs[id]) : changeNote(c.base.measure, xrefs[id]);
    if (!c.tile || c.tile.drop !== drop) c.tile = { ...c.base, drop };
    return c.tile;
  }
  #setPart(part, m) {
    const o = this.byPart.get(part);
    if (o?.size === m.size && [...m].every(([k, v]) => o.get(k) === v)) return;
    const b = new Map(this.byPart); b.set(part, m); this.byPart = b;
  }
  /** All parts: after the shown part, each other part with an edited chain (and, asked, those on today's rule) in evaluation
   *  order, a task per changed picture, with a count per part; a newer run or All parts off stops it. Each picture's memo makes a part
   *  whose chain and inputs did not change instant. */
  async #runOthers(tok, all) {
    const ctl = this.ws.masks, at = ++this.#allTok, shown = ctl.part, flow = flowParts(ctl.flowOf(shown));
    const heatParts = new Set([...this.#data.values()].flatMap((d) => (d.heat ? Object.keys(d.heat.parts || {}) : [])));
    // the shown part's flow always (its graph ran already: each part is a cache hit), every other edited part with All parts
    const want = [...new Set([...flow, ...(all ? [...Object.keys(ctl.stored), ...(this.allDefaults ? heatParts : [])] : [])])].filter((p) => p !== shown);
    if (!want.length) return;
    const { order } = ctl.orderOf(want);
    for (const part of order.filter((p) => want.includes(p))) {
      const m = new Map(), ids = this.ids, was = this.byPart.get(part);
      this.allProgress = { part, done: 0, total: ids.length };
      for (const id of ids) {
        if (tok !== this.#tok || at !== this.#allTok) return;
        const d = this.#data.get(id);
        if (d?.heat) m.set(id, (await ctl.resolvePart(this.#args(d), d.memo, part, { nested: false, want: 'out', lane: 'others', pause: this.tick, alive: () => tok === this.#tok && at === this.#allTok }))?.out?.mask ?? null);
        if (tok !== this.#tok || at !== this.#allTok) return;
        this.allProgress = { part, done: this.allProgress.done + 1, total: ids.length };
        if (m.get(id) !== was?.get(id)) await this.tick();   // a task per changed picture
      }
      this.#setPart(part, m);
    }
    if (at === this.#allTok) this.allProgress = null;
  }
  /** Each picture's result now becomes its reference: the overlap of a labeled one, the mask itself of a scratch one. */
  snapshot() {
    const part = this.ws.masks.part, tiles = [...this.tiles];
    let t = snapshotRefs(this.tests, part, Object.fromEntries(tiles.filter(([k]) => this.has(k)).map(([k, v]) => [k, v.iou])));
    t = snapshotScratch(t, part, Object.fromEntries(tiles.filter(([k, v]) => !this.has(k) && v.measure).map(([k, v]) => [k, v.measure])));
    this.tests = t; this.#save();
    const refs = t.refs[part] || {}, xrefs = t.xrefs[part] || {};
    this.tiles = new Map(tiles.map(([k, v]) => [k, { ...v, drop: this.has(k) ? dropNote(v.iou, refs[k]) : changeNote(v.measure, xrefs[k]) }]));
  }
}
/** The sheet's runs while a view of it is mounted (MaskTests.svelte, MaskCompare.svelte): call during the component's init. */
export function watchSheet(ws) {
  const T = ws.maskTests, ctl = ws.masks;
  $effect(() => { void T.tests.keys; void T.scratch; void T.random; void T.compare.ids; untrack(() => T.fetch()); });
  $effect(() => { void ctl.graph; void ctl.stored; void ctl.probe; untrack(() => T.refresh()); });
  $effect(() => { void ctl.part; untrack(() => T.refresh(0)); });   // another part: its results come from each picture's memo at once
  $effect(() => { if (ctl.sam?.version) untrack(() => T.refresh(0)); });   // a SAM answer landed: the tiles that asked show it
}
const FAILED = Object.freeze({ failed: true });
/** A heat answer's picture aspect (its patch grid's), when no label says the picture's size. */
const aspectOf = (heat) => { const l = Object.values(heat?.parts || {})[0] || Object.values(heat?.tags || {})[0]; return l?.w && l?.h ? l.w / l.h : 16 / 9; };
