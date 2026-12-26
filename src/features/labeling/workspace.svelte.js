// workspace.svelte.js -- the image-labeling workspace's state (paw-714j): a folder of stills, the one on screen, its
// label (the Groups tool's groups on it), saving, and the seeder training offer. The painting is the Groups tool itself
// (groups.svelte.js / GroupsOverlay.svelte), run against a small FRAME-SOURCE FACADE instead of the project: an app-like
// object whose doc holds one scene (the image, 1 s long) and whose player is a still (overlays layer, view, bitmap). The
// project's document, player and history are never touched, so the project cannot become dirty from labeling.
//
//   enter(folder?)   open the folder (a picker when none) and switch to the workspace; leave() returns to the project
//   show(i) / next() / prev() / nextUnlabeled() / skip() / clearSkips() / done() (Enter) / toggleNone() / sameParts()
//   labels: <app data>/seeder/labels/<key>.json (labels.js), saved a moment after every stroke, flushed on moving on
import { rooted } from '../../lib/rooted.svelte.js';
import { History } from '../../app/history.js';
import { Overlays } from '../video/overlays.svelte.js';
import { DEFAULT_VIEW } from '../video/view.js';
import { groupsFor } from '../tracking/groups.svelte.js';
import { needsTagger } from '../models/boot.js';
import { adoptTracking } from '../tracking/tracking.svelte.js';
import { splitName, isUnassigned, isSuggested, isCopy, isIgnore, suggestedGroups, splitByConfidence, encodeMask, rasterPoly, maskOf, whoNote, rosterOf, decodeMask, resolveOwners, sectionOf, TAXONOMY as TAXO, partWord } from '../tracking/groups.js';
import { landOn, markOfLabel, listImages, createLabelStore, makeLabel, restoreGroups, splitStored, nextTodo, counts, counterText, partNames, IMAGE_EXTS, arrangeShuffled, createOrderStore, agreement } from './labels.js';
import { suggestGroupsRequest, tagImageRequest, seedHeatRequest } from '../../lib/protocol.js';
import { nameMasks } from '../tracking/autoname.js';
import { HEAT_MS, HEAT_STROKE_MS, heatKey, normView, viewOfMode } from './heat.js';
import { MaskChains, paintedMaps } from './maskchains.svelte.js';
import { MaskTests, priorityOf } from './masktests.svelte.js';
import { normLayout } from './masktests.js';
import { SamService } from './masksam.svelte.js';
import { POOL_KEY, normPool, stage, unstage, staged, stagedIds, islandItems, planAdds, commitItems, undoItems } from './pool.js';
import { toRecipe } from '../../lib/graph/mask.js';
import { VIDEO_EXT } from '../../app/project-logic.js';
import { normWin, DEFAULT_WIN } from '../../ui/kit/dockwin.js';
import { withoutAbsent, allGuesses, regionsOf, CARD_TAGS, circleMedian, EYE, backgroundOf, mergeBackgrounds, groundOf } from '../tracking/cards.js';
import { noteSeen, autofillRecords, swapRecord } from '../tracking/cardlog.js';
import { Roster, normRoster } from '../tracking/roster.svelte.js';
import { actGuesses, ACT_TAG_NAMES } from '../timeline/acts.js';
import { fitSkeleton } from '../tracking/skeleton.js';
if (import.meta.hot) import.meta.hot.on('vite:beforeFullReload', () => { for (const s of liveSpaces) s.flush(); });   // dev only: a reload writes the open label first
import { countGuess, arrangeAhead, pickAhead, mayTag, tagWait, progressTip, parseTag, tagJson, SORT_AHEAD, scanCount, nextWorth } from './duos.js';
import { joinPath, copiedFrom, isCurrent } from './datasets.js';
import { ImageLoader, readAhead, thumbFile, thumbKeys, THUMB_PX } from './loader.js';
import { importSourceOf, fromV2 } from './importer.js';

const SAVE_MS = 400;
export const GUESS_IDLE_MS = 400;   // the card guesses (From paint, attention, parts) follow the paint this long after it rests
const BG_SAVE_MS = 2000;            // <dataset>/background.json is written this long after a picture's background changed
const ALLOW = new Set(['edit.undo', 'edit.redo', 'tracking.groupsDelete', 'tracking.groupsGrab', 'tracking.groupsScale', 'tracking.groupsWho1', 'tracking.groupsWho2', 'tracking.groupsWho3', 'tracking.groupsWho4', 'tracking.groupsSwap', 'tracking.groupsSmaller', 'tracking.groupsBigger', 'tracking.groupsClose', 'tracking.groupsConfirm', 'tracking.groupsCircle', 'tracking.groupsGrow', 'tracking.groupsLooser', 'tracking.groupsTighter', 'tracking.groupsGrowFill', 'tracking.groupsIgnore', 'tracking.groupsDecline', 'tracking.groupsAssign', 'tracking.groupsAssignType', 'tracking.groupsFlip', 'tracking.groupsFindKnot', 'tracking.groupsKnot']);
const ALLOW_PREFIX = ['labeling.', 'palette.', 'help.', 'view.theme.', 'view.density.'];

/** The labeling document: one scene holding the image's groups (the shape the Groups tool reads from app.doc) and the picture's roster
 *  (its characters and their cards, roster.svelte.js; saved with its label). Every write of the groups (a stroke, Suggest, undo, a load)
 *  passes `own` (groups.js resolveOwners: one owner per pixel; the groups stored before the write keep theirs); a load is repaired in
 *  the tool only, the file follows at the next edit. */
class LabelDoc {
  #shots = $state.raw([]);
  own = null;   // (groups, prev) -> groups
  // Task 2.4: stores shots like the app's Doc; `scenes` is the read view the shared Groups store reads (one shot, no marks: the same list)
  get shots() { return this.#shots; }
  set shots(v) {
    const s = v?.[0], fixed = s?.groups?.length && this.own ? this.own(s.groups, this.#shots[0]?.groups) : s?.groups;
    this.#shots = fixed === s?.groups ? v : [{ ...s, groups: fixed }, ...v.slice(1)];
  }
  get scenes() { return this.#shots; }
  /** The timeline the Groups store reads (read.js Timeline): the one shot, nothing else. */
  get timeline() { return { shots: this.#shots, marks: [], detail: { spans: [] }, signal: { spans: [] }, fx: [], dur: this.#shots[0]?.end_ms || 0 }; }
  roster = $state.raw(null);
  media = $state.raw(null);
  dirty = false;
  read() { return { shots: this.shots, roster: this.roster }; }
  write(p, v) { this[p] = v ?? (p === 'roster' ? null : v); }
}
/** A still as the player the overlays draw on (features/video overlays + view). */
class StillPlayer {
  overlays = new Overlays();
  view = $state({ ...DEFAULT_VIEW });
  bmp = $state.raw(null);
  timeMs = 0; frameMs = 1000 / 30; el = null; stab = null; ui = {};
  get vw() { return this.bmp?.width || 0; }
  get vh() { return this.bmp?.height || 0; }
  pause() {}
  seek() {}
  frameBitmap = () => this.bmp;   // groups.svelte.js: the pixels for the edge snap
}

export class LabelWorkspace {
  on = $state(false);
  folder = $state('');
  images = $state.raw([]);          // [{path, name, size, mtime_ms, key}] (listed, never decoded)
  labeled = $state.raw(new Set()); // keys with a label file
  skipped = $state.raw(new Set());  // paw-fheb: keys put off "for later" in this dataset (its order file; not a label): U passes over them while others are left
  marks = $state.raw(new Map());    // key -> {none, n}: read lazily for the thumbnails on screen
  index = $state(-1);
  ready = $state(false);            // the image on screen is loaded and its label restored
  failed = $state('');              // why the image on screen cannot be shown
  none = $state(false);             // "nothing to label here" on the image on screen
  others = $state.raw(new Map());   // paw-855t: dataset id -> the keys labeled THERE (a faint mark on the strip: "labeled in v1, not here")
  copied = $state('');              // the label on screen was started from another dataset's (its id): provenance, stored with it
  pendingCopy = $state(false);      // ... and has not been edited or accepted yet: nothing of it is saved, it is a starting point only
  complete = $state(false);         // "fully labeled" on the image on screen: its unpainted patches are reliable negatives for training
  queue = $state.raw([]);           // part names still to paint on this image ("same parts as the last image")
  busy = $state(false);             // the folder is being opened (nothing listed yet)
  listing = $state(false);          // names are still arriving (the strip and counter are partial)
  placeholder = $state('');         // the small thumbnail of the image on screen while it loads
  thumbs = $state.raw(new Set());   // keys that have a thumbnail file in <app data>/seeder/thumbs
  thumbsDir = '';
  suggesting = $state(false);       // a Suggest job is running for the image on screen
  compare = $state.raw(null);       // after Suggest: {rows: agreement per part, shown, hadLabels, learned, tagger, ms}
  duos = $state(false);             // paw-9p1h: duos first (pictures guessed to show two characters come ahead of the cursor; the tagger looks lazily)
  guesses = $state.raw(new Map());  // key -> {count, conf, tags}: the tagger's count guess per picture (cached in <app data>/seeder/tags)
  shuffle = $state(true);           // shuffled order (stable per folder: a stored seed) or folder order (by name)
  note = $state('');
  layersOn = $state(false);           // the live heat overlay (what the models see on the picture on screen)
  heat = $state.raw(null);          // seed_heat's answer for the picture on screen + {key, ms (asked -> answered)}
  heatBusy = $state(false);         // a heat request is out
  heatNote = $state('');            // why there is no heat ('' = none to say)
  heatSolo = $state('');            // the legend chip soloed ('p:torso', 't:abs'; '' = all)
  hoverSolo = $state('');           // the chip under the pointer or focus draws alone; transient, never saved, never layer or heatSolo
  /** A chip is hovered or focused / left: the picture shows only that chip's layer meanwhile. */
  hoverChip(id) { this.hoverSolo = id; }
  leaveChip(id) { if (this.hoverSolo === id) this.hoverSolo = ''; }
  layer = $state('');               // the strip's layer shown on the main picture ('' = none)
  maskOn = $state(false);           // the mask chain panel (MaskPanel.svelte) is open
  maskWin = $state(normWin(null));  // the picture window over it: floating / docked, place and size (kit dockwin.js; settings, per app)
  saveMaskWin(s) { this.maskWin = normWin(s); this.real.settings.set('labeling.maskWindow', this.maskWin); }
  resetMaskWin() { this.saveMaskWin({ ...DEFAULT_WIN }); }
  maskView = $state(normView(null));   // how the picture window shows the map (heat.js normView: layers that combine; settings)
  maskLayout = $state('single');    // the picture window: 'single' picture, the test set's 'sheet' (MaskTests.svelte), the 'compare' row (MaskCompare.svelte); settings
  setMaskLayout(l) { this.maskLayout = normLayout(l); this.real.settings.set('labeling.maskLayout', this.maskLayout); }
  pool = $state.raw([]);            // the train pool (pool.js): staged chain results, every dataset's; settings labeling.pool; trains nothing
  lastCommit = $state.raw(null);    // {entries: [{key, before, after}], added: [paths]}: Undo commit writes those label files back exactly and removes those pictures
  get datasetId() { return this.ds?.active?.id || ''; }
  #savePool() { this.real.settings.set(POOL_KEY, this.pool); }
  /** The picture the mask chain shows: a scratch one ({key: its id, path: its file, scratch}) or the dataset picture on screen. */
  get shownPic() { const T = this.maskTests, it = this.maskScratch ? T.current : null; return this.maskScratch ? (it && T.fileOf(it) ? { key: it.id, path: T.fileOf(it), scratch: true } : null) : this.current; }
  /** Stage a part's chain result on a picture, one item per island (pool.js islandItems); a scratch picture too (nothing is written:
   *  Commit adds it to the dataset). out: the chain's output {mask, score?, inner?}; painted: the picture's painted maps at the mask's
   *  size (default: the picture on screen's). */
  stageResult(img, part, out, heat, painted = null) {
    if (!img || !out?.mask) return;
    const recipe = JSON.stringify(toRecipe(this.masks.graphOf(part), this.masks.registry, { part }));
    let h = 2166136261;
    for (let i = 0; i < recipe.length; i++) h = Math.imul(h ^ recipe.charCodeAt(i), 16777619) >>> 0;
    const base = { dataset: this.datasetId, key: img.key, image: img.path, part, ...(img.scratch ? { scratch: true } : {}), recipe: h.toString(36), features: heat?.source || (Object.keys(heat?.parts || {}).length ? 'hydra' : null), at: Date.now() };
    const { items, refused } = islandItems(base, out, painted ?? (!img.scratch && img.key === this.current?.key && this.ready ? paintedMaps(this.parts, this.G.size) : []));
    if (!items.length) { this.real.toast(`${partWord(part)} not staged: ${refused[0] || 'no island'}${refused.length ? ' is already painted there' : ''}`, 'warn'); return; }
    this.pool = stage(this.pool, items); this.#savePool();
    this.real.toast(`${partWord(part)} staged for the train pool${items.length > 1 ? `: ${items.length} islands` : ''}${refused.length ? ` · ${refused.length} already painted` : ''}`, 'quiet', { action: { label: 'Undo', run: () => this.unstageResult(img.key, part) } });
  }
  isStaged(key, part) { return staged(this.pool, this.datasetId, key, part); }
  unstageResult(key, part) { this.unstageItems(stagedIds(this.pool, this.datasetId, key, part)); }
  unstageItems(ids) { this.pool = unstage(this.pool, ids); this.#savePool(); }
  /** Commit staged items as partial labels through the label store (pool.js commitItems: a scratch picture copied into the folder
   *  first); an island the owner already painted is refused. One Undo commit for the batch. */
  async commitPool(ids) {
    const items = normPool(this.pool).filter((x) => ids.includes(x.id) && x.dataset === this.datasetId);
    if (!items.length || this.readOnly || !this.#store) return;
    const be = this.real.backend, plan = await planAdds(be, this.folder, items), adds = [...plan.values()].filter((p) => p.dest && !p.have).length;
    const ok = await this.real.confirm?.({ title: `Commit ${items.length} to labels${adds ? `, ${adds} picture${adds === 1 ? '' : 's'} added` : ''}?`, message: 'Each becomes a group of its part in that picture\'s label (the rest of the picture says nothing).', ok: 'Commit' });
    if (ok === false) return;
    await this.flush();
    const r = await commitItems(items, { be, store: this.#store, plan, labeled: this.labeled, imageOf: (key) => this.images.find((im) => im.key === key) || null,
      sizeOf: async (img) => { try { const b = await this.loader.get(img, 0); return { w: b.width, h: b.height }; } catch { return null; } } });
    this.labeled = r.labeled;
    if (r.listed.length) this.#merge(r.listed);
    this.pool = unstage(this.pool, r.done); this.#savePool();
    const batch = r.entries.length ? { entries: r.entries, added: r.added } : null;
    if (batch) this.lastCommit = batch;
    if (r.entries.some((e) => e.key === this.current?.key)) { this.#dirty = false; await this.show(this.index); }
    this.real.toast(`${r.done.length} committed to labels${r.added.length ? `, ${r.added.length} picture${r.added.length === 1 ? '' : 's'} added` : ''}${r.refused.length ? ` · ${r.refused.length} refused: ${r.refused[0]}` : ''}`, r.refused.length ? 'warn' : 'ok', batch ? { action: { label: 'Undo', run: () => this.undoCommit(batch) } } : undefined);   // paw-o3a22: its own commit
  }
  /** Undo the last commit: every label file it wrote back as it was (removed where there was none), the pictures it added removed. A
   *  label he saved since stays his (pool.js undoItems). The commit belongs to the set it went into: #bind drops it. `b`: an older
   *  commit's toast passes its own (paw-o3a22): refused once a later commit or a set switch replaced it. */
  async undoCommit(b = this.lastCommit) {
    if (b && b !== this.lastCommit) { this.real.toast('Only the last commit can be undone', 'quiet'); return; }
    if (!b || !this.#store) return;
    this.lastCommit = null;
    await this.flush();   // his strokes since the commit are on disk first, so they count as edited since
    if (this.#dirty) { this.lastCommit = b; return; }   // they could not be saved (its toast says so): undoing would drop them, so the commit stays
    const r = await undoItems(b, { be: this.real.backend, store: this.#store }), labeled = new Set(this.labeled);
    for (const k of r.gone) labeled.delete(k);
    this.labeled = labeled;
    if (r.removed.length) { const gone = new Set(r.removed); this.#raw = this.#raw.filter((e) => !gone.has(e.path)); this.#arrange(); }
    if (b.entries.some((e) => e.key === this.current?.key && !r.kept.includes(e.key))) { this.#dirty = false; await this.show(this.index); }
    const n = b.entries.filter((e) => !r.kept.includes(e.key)).length;
    this.real.toast(`Commit undone: ${n} label${n === 1 ? '' : 's'} as they were${r.removed.length ? `, ${r.removed.length} added picture${r.removed.length === 1 ? '' : 's'} removed` : ''}${r.kept.length ? ` · ${r.kept.length} kept: edited after the commit` : ''}`, 'quiet');
  }
  maskScratch = $state(false);      // the picture window shows a scratch picture (ScratchView.svelte), the chain runs on it
  /** A video frame of a scratch item as a picture file in the app's data dir, made once by the native frame extractor (as the home
   *  cards' stills): seed_heat reads a picture path. -> the path | null. Private: the app data dir only, never logged. */
  async scratchFrame(it) {
    const be = this.real.backend;
    if (typeof be.saveFrame !== 'function' || typeof be.appPaths !== 'function') return null;
    let h = 2166136261;
    for (const c of it.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const dir = (await be.appPaths()).data_dir + '\\scratch', dest = `${dir}\\${h.toString(36)}.jpg`;
    if (!(await be.stat(dest).catch(() => null))?.exists) { await be.makeDir(dir); await be.saveFrame(it.video, it.t, dest, { maxWidth: 1920 }); }
    return dest;
  }
  /** Add pictures: a file dialog for images and videos (several at once) into the scratch list. */
  async addScratchDialog() {
    const p = await this.real.backend.openDialog?.({ title: 'Add pictures', multiple: true, filters: [{ name: 'Pictures and videos', extensions: [...IMAGE_EXTS.map((e) => e.slice(1)), ...VIDEO_EXT] }] });
    if (p) this.maskTests.addPaths(Array.isArray(p) ? p : [p]);
  }
  /** A labeled picture's label (the test set reads its painted groups and ignore regions), else null. */
  readLabel(key) { return this.labeled.has(key) && this.#store ? this.#store.read(key) : Promise.resolve(null); }
  /** One seed_heat job for a test picture: its own owner, so the picture on screen keeps its requests (and cancels only its own). */
  testHeatJob = (req) => groupsFor(this.real).tr.job('seed', req, { title: 'Reading the models', owner: 'maskTests', task: false });
  /** A test picture's heat, as the picture on screen asks for it (its label's ignore regions). -> the heat answer | null. */
  async testHeat(img, label) {
    const real = groupsFor(this.real), dir = await real.seedDir(), ds = await real.dataset(), ignore = (label?.ignore || []).filter((m) => m?.rle);
    const r = await this.testHeatJob(seedHeatRequest({ image: img.path, ignore, seed: dir ? { dir, dataset: ds?.dir, features: this.real.settings.get('tracking.seeder.features', 'auto') } : null, cardTags: null }));
    if (r.canceled || r.error) return null;
    return { ...(r.result?.heat || { parts: {}, tags: {} }), key: img.key, source: r.result?.seeder?.features?.source || null };
  }
  /** A sheet picture's pixels at most 640 wide (the chains' Picture source reads them at the mask grid), else null. */
  async picturePixels(path) {
    if (!path || typeof OffscreenCanvas === 'undefined') return null;
    const b = await this.loader.decode(await this.loader.read(path)), k = Math.min(1, 640 / b.width);
    const c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k))), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(b, 0, 0, c.width, c.height); b.close?.();
    return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
  }
  /** Some of the view's layers changed ({fill: 'dither'}, {edge: true}, ...). */
  setMaskView(patch) { this.maskView = normView({ ...this.maskView, ...patch }); this.real.settings.set('labeling.maskView', this.maskView); }
  /** The mask chain panel open / closed; open: the heat is asked for (the chains read it). */
  setMask(on) {
    on = !!on;
    if (on === this.maskOn) return;
    this.maskOn = on;
    const G = this.G;
    // the view tunes the seeder, it never paints: the Groups tool is off while it is open, back as it was after
    if (on) { this.#gActive = G.active; if (G.on) G.toggle(false); this.#heatAsked = ''; this.#heatSoon(0); }
    else {
      this.maskTests.clear(); this.masks.sam?.clear(); groupsFor(this.real).tr?.cancelOwner?.('maskTests'); groupsFor(this.real).tr?.cancelOwner?.('maskSam');
      if (this.ready && !G.on) { G.toggle(true); if (this.#gActive < this.groups.length) G.active = this.#gActive; }
    }
  }
  #gActive = -1;
  /** Open the mask chain on a part. */
  openMask(part) { if (part) this.masks.setPart(part); this.setMask(true); }
  /** Click on a strip cell: that layer on the picture; again: off. */
  pickLayer(id) { this.layer = this.layer === id ? '' : id; this.heatSolo = ''; this.hoverSolo = ''; }
  #heatTok = 0; #heatTimer = 0; #heatAsked = '';
  #hv = $state(0);
  #tok = 0; #timer = 0; #dirty = false; #prev = []; #lastNames = []; #store = null; #raw = []; #ltok = 0; #want = -1; #sugMasks = new Set(); #held = []; #seed = 0; #saved = null; #orders = null; #bad = new Set();
  loader = new ImageLoader({
    // the bytes come natively over the asset protocol (no IPC copy); readBytes only where there is no such URL (tests)
    read: async (path) => {
      const be = this.real.backend, u = be.mediaUrl?.(path);
      if (u && /^(https?|asset):/.test(u) && typeof fetch === 'function') { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }
      return new Blob([await be.readBytes(path)]);
    },
    decode: (blob) => createImageBitmap(blob),   // off the main thread
    delay: () => (import.meta.env?.VITE_EXPOSE_APP ? globalThis.__labelReadDelay || 0 : 0),   // test builds only: a slow share
  });
  stage = null;                     // the stage element (set by LabelWorkspace.svelte)
  pic = null;   // the picture's roster (roster.svelte.js on this document; made in the constructor), saved with its label
  // ---- the Cards pane (owner ruling 2026-11-21): the picture's character cards, guesses from its tags, attention and paint ----
  cardsOn = $state(false);            // the pane on / off (remembered, key C)
  dropper = $state.raw(null);         // the eyedropper while live: {w, slot, done(result)}
  eyeD = $state(EYE.def);             // its circle's diameter, a share of the picture's shorter side (remembered)
  #declined = new Set();              // pictures whose Toy / Tentacle offer the owner dismissed (this session)
  declinedTick = $state(0);
  seen = {};                          // the guesses shown so far on this picture (cardlog.js noteSeen), logged when it is left
  /** The picture's pixels (at most 1280 wide) for From paint, the eyedropper and the Color layer: {w, h, data} | null. */
  pixels = $derived.by(() => {
    const b = this.player.bmp;
    if (!b?.width || typeof OffscreenCanvas === 'undefined') return null;
    const k = Math.min(1, 1280 / b.width), c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k))), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(b, 0, 0, c.width, c.height);
    return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
  });
  partsIdle = $state.raw(null);       // {key, parts, ignore}: the painted parts and ignore regions once painting rested GUESS_IDLE_MS; the guesses read only these (never on a stroke's task)
  #idleTimer = 0;
  #guessCache = {};                   // cards.js allGuesses: each character's From paint and attention, reused while its regions are the same
  settleParts(parts) { const ignore = this.painted.filter(isIgnore); clearTimeout(this.#idleTimer); this.#idleTimer = setTimeout(() => { this.partsIdle = { key: this.current?.key, parts, ignore }; }, GUESS_IDLE_MS); }
  #bgCache = {};                      // cards.js backgroundOf: reused while the picture and its group objects are the same
  /** The picture's background ranges (cards.js backgroundRanges) from the parts once painting rested; null until they have. */
  background = $derived.by(() => {
    const idle = this.partsIdle;
    if (!this.ready || !idle || idle.key !== this.current?.key || !this.pixels) return null;
    return backgroundOf(this.pixels, idle.parts, idle.ignore, this.G.size, maskOf, this.#bgCache);
  });
  // ---- the dataset's background: each labeled picture's ranges in <dataset>/background.json (local derived data: never exported) ----
  #bgPics = new Map(); #bgFile = ''; #bgTimer = 0;
  /** Keep the picture on screen's background ranges for the dataset (LabelWorkspace calls it when they change). */
  noteBackground(ranges) {
    const key = this.current?.key;
    if (!ranges || !key || this.readOnly || JSON.stringify(ranges) === JSON.stringify(this.#bgPics.get(key) || [])) return;
    if (ranges.length) this.#bgPics.set(key, ranges); else this.#bgPics.delete(key);
    clearTimeout(this.#bgTimer);
    const file = this.#bgFile, pics = this.#bgPics;
    if (file) this.#bgTimer = setTimeout(() => { Promise.resolve().then(() => this.real.backend.writeText(file, JSON.stringify({ version: 1, pictures: Object.fromEntries(pics) }))).catch(() => {}); }, BG_SAVE_MS);   // ponytail: a change in the last BG_SAVE_MS before quitting is learned again on the next visit
  }
  /** The dataset's background summary (cards.js mergeBackgrounds over its pictures): [{c, spread?, n}]. */
  datasetBackground() { return mergeBackgrounds([...this.#bgPics.values()]); }
  async #loadBackground(dir) {
    const file = joinPath(dir, 'background.json'), pics = new Map();
    try { for (const [k, v] of Object.entries(JSON.parse(await this.real.backend.readText(file))?.pictures || {})) if (Array.isArray(v)) pics.set(k, v.filter((r) => Array.isArray(r?.c))); } catch { /* none yet */ }
    clearTimeout(this.#bgTimer); this.#bgFile = file; this.#bgPics = pics;
  }
  skeletonOn = $state(false);         // the seed skeleton layer on / off (remembered)
  setSkeleton(on) { this.skeletonOn = !!on; this.real.settings.set('labeling.skeleton', this.skeletonOn); }
  #skel = null;                       // the last fit and the groups it read: reused while they are the same objects
  /** The seed skeleton (skeleton.js) of the parts once painting rested: never on a stroke's task. */
  skeleton = $derived.by(() => {
    if (!this.skeletonOn || !this.ready) return null;
    const idle = this.partsIdle, groups = idle && idle.key === this.current?.key ? idle.parts : [], size = this.G.size, c = this.#skel, bg = this.background;
    if (c && c.w === size.w && c.h === size.h && c.bg === bg && c.groups.length === groups.length && c.groups.every((g, i) => g === groups[i])) return c.fit;
    // what lies under the unpainted cells (the background ranges): an inferred bone under cover may be drawn, one over background not
    const ground = groundOf(this.pixels, bg, size, (idle?.key === this.current?.key ? idle.ignore : []).map((g) => maskOf(g, size)));
    const fit = fitSkeleton(groups.map((g) => { const n = splitName(g.name); return { ...n, name: g.name, mask: maskOf(g, size), knot: n.part === 'penis' ? sectionOf(g, size) : null }; }), null, ground);
    this.#skel = { groups, w: size.w, h: size.h, bg, fit };
    return fit;
  });
  /** Every card guess on this picture (cards.js allGuesses), after the swaps. */
  guessesNow = $derived.by(() => {
    if (!this.cardsOn || !this.ready) return {};
    const idle = this.partsIdle, groups = idle && idle.key === this.current?.key ? idle.parts : [], roster = rosterOf(groups, this.pic?.added || []), size = this.G.size;
    const regions = Object.fromEntries(roster.map((w) => [w, regionsOf(groups, w, size, maskOf, decodeMask)]).filter(([, r]) => r.length));
    const h = this.heat && this.heat.key === this.current?.key ? this.heat : null;
    return allGuesses({ roster, cards: this.pic?.cards || {}, swaps: this.pic?.swaps || [], scores: h?.card_scores || null, cams: h?.card || null, regions, img: this.pixels, cache: this.#guessCache });
  });
  /** The act chips' guesses from the same tag scores (timeline/acts.js actGuesses): {act id: {value, score, by}}. */
  actGuessesNow = $derived.by(() => {
    const h = this.cardsOn && this.ready && this.heat && this.heat.key === this.current?.key ? this.heat : null;
    return h?.card_scores ? actGuesses(h.card_scores) : {};
  });
  /** The act guesses and the applied acts as a card of the pseudo character 'picture' (the fix log reads fields 'act.<id>'). */
  #actCard() { return { picture: Object.fromEntries((this.pic?.act?.tags || []).map((id) => ['act.' + id, 'present'])) }; }
  #actGuess() { return { picture: Object.fromEntries(Object.entries(this.actGuessesNow).map(([id, g]) => ['act.' + id, g])) }; }
  /** The Toy 1 / Tentacle 1 the tagger sees on a solo picture with penetration (Skip solo's guess), unless dismissed. */
  get offer() {
    this.declinedTick;
    const g = this.current && this.guesses.get(this.current.key);
    return g?.count === 'solo' && g.pen && g.extra && !this.#declined.has(this.current.key) ? g.extra : null;
  }
  declineOffer() { if (this.current) { this.#declined.add(this.current.key); this.declinedTick++; } }
  setCards(on) { this.cardsOn = !!on; this.real.settings.set('labeling.cards', this.cardsOn); if (this.cardsOn) { this.#heatAsked = ''; this.#heatSoon(0); } }
  /** Keep the guesses shown (LabelWorkspace calls it when they change). */
  noteGuesses() { this.seen = noteSeen(this.seen, { ...this.guessesNow, ...this.#actGuess() }, { ...(this.pic?.cards || {}), ...this.#actCard() }); }
  /** One fix-log record per guessed field of the picture being left (cardlog.js). */
  #logCards() {
    const img = this.current, groups = this.parts;
    if (img && Object.keys(this.seen).length) {
      const painted = new Set(groups.map((g) => g.who).filter(Boolean));
      for (const r of autofillRecords({ key: img.key, taxonomy: TAXO, seen: this.seen, cards: { ...(this.pic?.cards || {}), ...this.#actCard() }, painted })) this.real.fixes?.cardRecord?.(r);
    }
    this.seen = {};
  }
  logSwap(w, level) { if (this.current) this.real.fixes?.cardRecord?.(swapRecord({ key: this.current.key, taxonomy: TAXO, who: w, level })); }
  /** The eyedropper: resolves with {lab, add} on the next click on the picture (LabelWorkspace draws the ring and maps through the view). */
  pick(w, slot) { this.dropper?.done(null); return new Promise((done) => { this.dropper = { w, slot, done: (r) => { this.dropper = null; done(r); } }; }); }
  /** A click on the picture while the eyedropper is live: nx, ny normalized; add: Shift. */
  sampleAt(nx, ny, add) { const px = this.pixels; this.dropper?.done(px && nx >= 0 && ny >= 0 && nx <= 1 && ny <= 1 ? { lab: circleMedian(px, nx, ny, this.eyeD), add } : null); }
  setEye(d) { this.eyeD = d; this.real.settings.set('labeling.eyedropper', d); }
  /** One seed_heat job (injectable for tests): the app's tracker queue, its own owner so a newer picture cancels it. */
  heatJob = (req) => groupsFor(this.real).tr.job('seed', req, { title: 'Reading the models', owner: 'heat', task: false });
  /** The heat overlay on / off (remembered). Off: the request out is canceled. */
  setLayers(on) {
    this.layersOn = !!on; this.real.settings.set('labeling.layers', this.layersOn);
    if (!this.layersOn && !this.maskOn) { this.#heatCancel(); this.heat = null; this.heatNote = ''; return; }
    this.#heatAsked = ''; this.#heatSoon(0);
  }
  #heatCancel() { clearTimeout(this.#heatTimer); this.#heatTok++; this.heatBusy = false; groupsFor(this.real).tr?.cancelOwner?.('heat'); }
  #heatSoon(ms = HEAT_MS) { clearTimeout(this.#heatTimer); if ((this.layersOn || this.cardsOn || this.maskOn) && this.on) this.#heatTimer = setTimeout(() => this.#heatAsk(), ms); }
  async #heatAsk(force = false) {
    const img = this.current;
    if (!(force || this.layersOn || this.cardsOn || this.maskOn) || !this.on || !img || !this.ready) return;
    const real = groupsFor(this.real), ignore = this.painted.filter(isIgnore).map((g) => g.mask).filter((m) => m?.rle);
    const key = heatKey(img.key, ignore, real.seeder?.fingerprint) + (this.cardsOn ? ':cards' : '');
    if (key === this.#heatAsked && this.heat) return;   // nothing the models read changed
    this.#heatCancel();
    const tok = this.#heatTok, t0 = performance.now();
    this.heatBusy = true; this.#heatAsked = key;
    const dir = await real.seedDir(), ds = await real.dataset();
    const r = await this.heatJob(seedHeatRequest({ image: img.path, ignore, seed: dir ? { dir, dataset: ds?.dir, features: this.real.settings.get('tracking.seeder.features', 'auto') } : null, cardTags: this.cardsOn ? [...CARD_TAGS, ...ACT_TAG_NAMES] : null }));
    if (tok !== this.#heatTok) return;   // the picture changed (or a newer ask) meanwhile: dropped
    this.heatBusy = false; this.#tagSoon(0);   // the tagger takes its turn between heat requests
    if (r.canceled) { this.#heatAsked = ''; return; }
    if (r.error) { this.heat = null; this.heatNote = 'no heat: ' + String(r.error).split(/\r?\n/)[0]; this.#heatAsked = ''; return; }
    this.heat = { ...(r.result?.heat || { parts: {}, tags: {} }), key: img.key, ms: Math.round(performance.now() - t0), sidecarMs: r.result?.ms, source: r.result?.seeder?.features?.source || null };
    this.heatNote = '';
  }

  constructor(app) {
    this.real = app;
    this.masks = new MaskChains(app);
    this.maskWin = normWin(app.settings?.get?.('labeling.maskWindow'));
    const view = app.settings?.get?.('labeling.maskView');
    this.maskView = typeof view === 'string' ? viewOfMode(view) : normView(view);
    if (typeof view === 'string') app.settings.set('labeling.maskView', this.maskView);   // the old dropdown's mode, rewritten once
    this.maskLayout = normLayout(app.settings?.get?.('labeling.maskLayout'));
    this.pool = normPool(app.settings?.get?.(POOL_KEY));
    this.maskTests = new MaskTests(this);
    this.masks.sam = new SamService((req) => groupsFor(this.real).tr.job('segment', req, { task: false, owner: 'maskSam' }));
    this.masks.sam.rank = (id) => priorityOf(this, id);
    const doc = this.doc = new LabelDoc(), player = this.player = new StillPlayer();
    const h = this.hist = new History({ read: () => doc.read(), write: (p, v) => doc.write(p, v), window: 0, onChange: () => { this.#hv++; } });
    const ws = this;
    // the frame-source facade the Groups tool and its overlay run on
    this.app = {
      doc, player, mode: 'track', labeling: true, real: app,
      settings: app.settings, commands: app.commands, backend: app.backend,
      toast: (...a) => app.toast(...a),
      transact: (label, fn, opts) => { if (ws.readOnly) { ws.viewOnly(); return undefined; } const r = h.transact(label, fn, opts); ws.#edited(); return r; },
      get history() { ws.#hv; return h; },   // paw-o1un: the Groups tool ties held suggestions to their undo step (the picture's own history)
      stageEl: () => ws.stage,
      get skeleton() { return ws.skeleton; },   // GroupsOverlay draws it with the groups (hidden while Space peels)
    };
    adoptTracking(this.app, {   // the tracker store a project has: nothing here runs (no video, no jobs)
      get aspect() { return doc.media?.width && doc.media?.height ? doc.media.width / doc.media.height : 4 / 3; },
      videoPath: null, busy: '', owner: '', axisOn: false, runs: [], tracker: null, params: {}, roi: null, busyRange: null, currentScene: -1, scenes: [],
      toggleAxisTool() {}, cancelOwner() {}, job: async () => ({ error: 'no tracker in the labeling workspace' }),
    });
    this.G.labelMode = true;
    doc.own = (groups, prev) => resolveOwners(groups, { size: this.G.size, maskOf: (g) => this.G.maskFor(g), prev: new Set(prev || []) });
    this.pic = new Roster(this.app, { block: false });
    this.G.labelRoster = this.pic;   // the picture's own roster: its plus entities and cards (stored with its label)
    this.G.labelSuggest = () => this.suggest();
    this.G.labelCtx = () => this.current?.path;
    this.G.edgeBg = () => this.background;   // the magnet: a part against a known background color snaps to that boundary
    this.G.nameJob = (req) => this.nameJob(req);                        // paw-p9ve: the proposals of unnamed blobs (sidecar name_groups) through the same queue
    this.G.labelTarget = () => (this.current ? { image: this.current.path, key: this.current.key } : null);
  }

  get G() { return groupsFor(this.app); }
  /** Taxonomy v3: a dataset of an older taxonomy is view-only here (its labels never convert; v3 starts empty). */
  get readOnly() { return !!this.ds.active && !isCurrent(this.ds.active); }
  viewOnly() { this.real.toast(`${this.ds.active?.name || 'This dataset'} is view-only: label in v3`, 'quiet'); }
  /** Make or pick the v3 dataset and switch to it (the bar's one button while an older set is open). */
  async useV3() {
    if (!this.on) return null;
    await this.flush();
    const was = this.ds.reg?.active, id = await this.ds.useV3();
    if (id && id !== was) await this.#afterDatasetChange();
    return id;
  }
  get current() { return this.images[this.index] || null; }
  get counts() { return counts(this.images, this.labeled, this.skipped); }
  /** The image U would land on from image i (-1: everything labeled). */
  todo(i) { return nextTodo(this.images, this.labeled, this.skipped, i); }
  get counter() { return counterText(this.counts); }
  get canUndo() { this.#hv; return this.hist.canUndo; }
  get canRedo() { this.#hv; return this.hist.canRedo; }
  undo() { const e = this.hist.undo(); if (e) { this.#edited(); this.real.toast('Undo: ' + e.label, 'quiet'); } return e; }
  redo() { const e = this.hist.redo(); if (e) { this.#edited(); this.real.toast('Redo: ' + e.label, 'quiet'); } return e; }
  get groups() { return this.doc.shots[0]?.groups || []; }
  /** The owner's groups on the image: painted or accepted. Suggestions still on offer (and anything from a tool) are not labels. */
  get painted() { return this.groups.filter((g) => !isSuggested(g) && !isCopy(g)); }
  /** The parts among them (paw-855t: ignore regions are painted too, but are not parts). */
  get parts() { return this.painted.filter((g) => !isIgnore(g)); }
  get unassigned() { return this.groups.filter(isUnassigned).length; }

  // ---- entering and leaving ----
  /** paw-855t: the seeder datasets (shared with the Groups tool: one active dataset, one head for Suggest everywhere). */
  get ds() { return groupsFor(this.real).datasets; }
  /** The ACTIVE dataset's labels folder (<app data>/seeder/datasets/<id>/labels), or null outside the app. */
  async labelsDir() { await this.ds.ready(); return this.ds.info()?.labels || null; }
  /** Point the stores at the active dataset: its labels, its shuffle order of `folder`, who is labeled there and in the others. */
  async #bind(folder) {
    const be = this.real.backend, info = this.ds.info();
    this.#store = createLabelStore(be, info.labels); this.lastCommit = null;   // Undo commit only ever writes the set it committed to
    this.#orders = createOrderStore(be, joinPath(info.dir, 'order'), folder);
    const [keys, st] = await Promise.all([this.#store.keys(), this.#orders.read(), this.#loadOthers(), this.#loadBackground(info.dir)]);
    this.labeled = keys; this.marks = new Map();
    this.#seed = st ? st.seed : Math.floor(Math.random() * 2 ** 32); this.#saved = st ? st.order : null; this.skipped = new Set(st?.skipped || []);
  }
  async #loadOthers() {
    const be = this.real.backend, m = new Map();
    await Promise.all((this.ds.reg?.datasets || []).filter((d) => d.id !== this.ds.reg.active && !d.archived).map(async (d) => m.set(d.id, await createLabelStore(be, this.ds.infoOf(d.id).labels).keys())));
    this.others = m;
  }
  /** Other datasets that have a label for this image: [{id, name}]. */
  otherLabeled(im) { const out = []; for (const [id, keys] of this.others) if (keys.has(im.key)) out.push({ id, name: this.ds.reg.datasets.find((d) => d.id === id)?.name || id }); return out; }
  /** Datasets (names) that have a label for this image, other than the active one. */
  otherNames(im) { const out = []; for (const [id, keys] of this.others) if (keys.has(im.key)) out.push(this.ds.reg.datasets.find((d) => d.id === id)?.name || id); return out; }
  /** Switch the active dataset (the picker): what is labeled, the strip's marks, the counter, "next unlabeled", the order and Suggest follow it. */
  async switchDataset(id) {
    if (!this.on || id === this.ds.reg?.active) return false;
    await this.flush();
    if (!(await this.ds.switchTo(id))) return false;
    await this.#afterDatasetChange();
    return true;
  }
  /** A new empty dataset, active at once. */
  async createDataset(name) {
    if (!this.on) return null;
    await this.flush();
    const id = await this.ds.create(name);
    if (id) await this.#afterDatasetChange();
    return id;
  }
  async #afterDatasetChange() {
    const cur = this.current?.key;
    this.#tok++; this.ready = false;
    await this.#bind(this.folder);
    this.#arrange(cur);
    const real = groupsFor(this.real);
    real.seeder = null; real.cross = null;
    real.loadSeeder();
    this.note = ''; this.entryNote = '';
    if (this.images.length) await this.show(Math.max(0, this.index));
  }
  /** "Start from the v1 label": the picture's label in another dataset as a starting point here (never automatic). It lives in the tool, not
   *  on disk, until the owner edits it or accepts it as it is (Done): until then it is not a label of this dataset and trains nothing. */
  async startFrom(id) {
    const img = this.current;
    if (!this.ready || !img || !this.others.get(id)?.has(img.key) || this.groups.length) return false;
    const src = copiedFrom(await createLabelStore(this.real.backend, this.ds.infoOf(id).labels).read(img.key), id);
    if (!src) return false;
    this.doc.shots = [{ start_ms: 0, end_ms: 1000, groups: restoreGroups(src) }];
    this.hist.reset();
    this.none = !!src.none; this.complete = !!src.complete; this.copied = id; this.pendingCopy = true;
    this.G.active = this.groups.length ? 0 : -1;
    this.real.toast(`Started from the ${this.ds.reg.datasets.find((d) => d.id === id)?.name || id} label: edit it, or Done keeps it`, 'quiet');
    return true;
  }
  /** Open the workspace on `folder` (none given: the folder picker, starting at the last one). */
  async enter(folder, { key = '', restore = false, pick = false } = {}) {
    if (this.on) return false;
    const be = this.real.backend, st = this.real.settings, last = st.get('labeling.folder', '');
    await this.ds.ready();
    this.entryNote = '';
    if (!restore && this.ds.active && !isCurrent(this.ds.active) && await this.ds.useV3()) this.entryNote = 'v3 opened; older sets view-only';   // once per entry: a set opened later stays
    if (!folder && !pick) {   // the folder this set used last, without asking; gone or none: the folder picker as before
      const mem = st.get('labeling.folders', {})?.[this.ds.active?.id] || last;
      if (mem && await be.listDir(mem).then(() => true, () => false)) folder = mem;
      else if (mem) this.entryNote = 'last folder gone: pick another';
    }
    if (!folder) {
      folder = await be.openDialog?.({ directory: true, title: 'Label images in a folder', ...(last ? { defaultPath: last } : {}) });
      if (!folder || Array.isArray(folder)) return false;
    }
    const dir = await this.labelsDir();
    if (!dir) { this.real.toast('Image labels need the app’s data folder (not available here)', 'warn'); return false; }
    if (this.ds.reg?.error) this.real.toast('The old labels could not be moved into dataset v1: ' + this.ds.reg.error, 'warn');
    this.busy = true; this.listing = true;
    const ltok = ++this.#ltok;
    this.thumbsDir = joinPath(this.ds.info().seed, 'thumbs');
    this.images = []; this.#raw = []; this.marks = new Map(); this.thumbs = new Set(); this.#bad.clear(); this.loader.clear(); this.index = -1; this.#want = -1;
    this.shuffle = this.real.settings.get('labeling.shuffle', true) !== false;
    this.duos = this.real.settings.get('labeling.duos', false) === true;
    this.layersOn = this.real.settings.get('labeling.layers', false) === true;
    this.cardsOn = this.real.settings.get('labeling.cards', false) === true;
    this.skeletonOn = this.real.settings.get('labeling.skeleton', false) === true;
    this.eyeD = Math.min(EYE.max, Math.max(EYE.min, Number(this.real.settings.get('labeling.eyedropper', EYE.def)) || EYE.def));
    this.guesses = new Map(); this.#tagFail.clear(); this.#tagMade = false;
    this.#tagDir = joinPath(this.ds.info().seed, 'tags');
    try {
      [this.thumbs] = await Promise.all([be.listDir(this.thumbsDir).then(thumbKeys, () => new Set()), this.#bind(folder)]);
    }
    catch (e) { this.busy = this.listing = false; this.real.toast('Cannot open the folder: ' + (e?.message || e), 'error'); return false; }
    // names arrive in batches (off the UI thread in the backend): labeling starts on the first ones
    let failed = null, gotFirst;
    const first = new Promise((r) => { gotFirst = r; });
    const onBatch = (entries) => { if (ltok === this.#ltok) { this.#merge(entries); gotFirst(); } };
    const run = be.listDirStream ? be.listDirStream(folder, IMAGE_EXTS, onBatch) : be.listDir(folder).then((l) => onBatch(l));
    const listed = run.then(() => {}, (e) => { failed = e; }).then(() => { if (ltok === this.#ltok) { this.listing = false; this.#merge([]); this.#saveOrder(); } gotFirst(); });
    await first;
    if (key && !this.images.some((im) => im.key === key)) await listed;   // restoring: the picture is landed on by its key, never by a guess while the listing runs
    this.busy = false;
    if (failed && !this.images.length) { this.listing = false; this.real.toast('Cannot open the folder: ' + (failed?.message || failed), 'error'); return false; }
    this.folder = folder;
    this.real.settings.set('labeling.folder', folder);
    if (this.ds.active) this.real.settings.set('labeling.folders', { ...(this.real.settings.get('labeling.folders', {}) || {}), [this.ds.active.id]: folder });
    this.real.player?.pause?.();   // the project's video stays where it is, silent
    this.real.labeling = this;
    this.real.commands.setGate?.((c) => ALLOW.has(c.id) || ALLOW_PREFIX.some((p) => c.id.startsWith(p)));
    this.on = true;
    this.real.settings.set('labeling.open', true);
    globalThis.addEventListener?.('pagehide', this.#unload);
    this.ready = false; this.index = -1;
    groupsFor(this.real).loadSeeder();
    if (!this.images.length) { this.note = 'No jpg, png or webp images in this folder'; return true; }
    this.note = '';
    const land = key ? landOn(this.images, key, this.#saved || this.#order || []) : null;
    if (land && !land.exact) this.entryNote = 'picture gone: nearest one shown';
    await this.show(land ? Math.max(0, land.index) : Math.max(0, this.todo(-1)));
    this.#loadGuesses().then(() => this.#tagSoon(), () => {});
    return true;
  }
  /** At launch (and after a reload, dev hot reloads included): back on the picture the owner was on, in the set and folder it was. */
  async restore() {
    const s = this.real.settings;
    if (this.on || s.get('labeling.open', false) !== true) return false;
    const folder = s.get('labeling.folder', ''), key = s.get('labeling.key', '');
    return folder ? this.enter(folder, { key, restore: true }) : false;
  }
  /** Another folder (the bar's one control): the picker first, then the workspace reopens on it. */
  async changeFolder() {
    if (!this.on) return false;
    const last = this.real.settings.get('labeling.folder', '');
    const f = await this.real.backend.openDialog?.({ directory: true, title: 'Label images in a folder', ...(last ? { defaultPath: last } : {}) });
    if (!f || Array.isArray(f)) return false;
    await this.leave();
    return this.enter(f);
  }
  // the page going away: committed groups are written now (a draft stroke is dropped: only what is in the label counts)
  #unload = () => { this.flush(); };
  /** Back to the project exactly as it was (nothing of it was touched). */
  async leave() {
    if (!this.on) return;
    globalThis.removeEventListener?.('pagehide', this.#unload);
    this.real.settings.set('labeling.open', false);
    this.#logCards(); this.dropper?.done(null);
    await this.flush();
    this.#tok++; this.#ltok++; this.listing = false; this.#stopTagging(); this.#heatCancel(); this.heat = null;
    this.ready = false; this.setMask(false);   // closed as Escape closes it: the sheet cleared, its SAM and heat jobs canceled (not ready: the Groups tool stays off)
    const G = this.G;
    if (G.on) G.toggle(false);
    this.real.commands.setGate?.(null);
    this.on = false;
    this.player.bmp = null; this.doc.media = null; this.doc.shots = [];
    this.loader.clear();
  }
  /** Names arrived: merge, sort (natural order), keep the image on screen where it is by its key. */
  #merge(entries) {
    if (entries.length) this.#raw = this.#raw.concat(entries);
    else if (this.#raw.length === this.images.length) return;
    const cur = this.current?.key;
    this.#arrange(cur);
  }
  /** images = the listing in the active order; the image on screen (by key) keeps being the current one. */
  #arrange(cur = this.current?.key) {
    const list = listImages(this.#raw), want = this.images[this.#want]?.key;   // the picture Next / L count from follows its key too
    const base = this.shuffle ? arrangeShuffled(list, this.#saved, this.#seed, cur).images : list;
    this.#order = this.shuffle ? base.map((im) => im.key) : null;
    const at = cur ? this.images.findIndex((im) => im.key === cur) : -1;   // paw-9p1h: duos first re-sorts only AHEAD of the picture on screen
    this.images = this.duos || this.#duoOff ? arrangeAhead(base, this.images, at + 1, this.guesses, this.duos) : base;
    this.#duoOff = false;
    if (cur) this.index = this.images.findIndex((im) => im.key === cur);
    if (want) this.#want = this.images.findIndex((im) => im.key === want);
    if (this.index >= 0) this.#aim(this.index);
  }
  #order = null; #duoOff = false; #tagging = 0; #tagBusy = new Set(); #tagFail = new Set(); #tagTimer = 0; #tagDir = '';
  /** Remember the shuffle (seed and order) of a fully listed folder. */
  #saveOrder() {
    if (!this.shuffle || this.listing || !this.#order || !this.#orders) return;
    this.#saved = this.#order;
    this.#writeState();
  }
  #writeState() { this.#orders?.write({ seed: this.#seed, order: this.#saved, ...(this.skipped.size ? { skipped: [...this.skipped] } : {}) }).catch(() => {}); }
  /** Shuffled <-> folder order (remembered). */
  setShuffle(on) {
    if (!this.on || on === this.shuffle) return;
    this.shuffle = on; this.real.settings.set('labeling.shuffle', on);
    this.#arrange(); this.#saveOrder();
  }
  // ---- duos first (paw-9p1h) ----
  get looked() { let n = 0; for (const im of this.images) if (this.guesses.has(im.key)) n++; return n; }
  entryNote = $state('');   // the status slot's note when entering switched an older set to v3
  #failV = $state(0);       // bumped when a picture fails: the scan state re-reads the (plain) fail set
  #failToast = false;
  scan = $state.raw(null);   // "sort next 100": {key: the picture it started on} while the tagger looks at the SORT_AHEAD pictures after it
  /** The scan's progress over the SORT_AHEAD pictures after the one it started on: {done, total, duos} | null. */
  get scanState() { if (!this.scan) return null; this.#failV; const at = this.images.findIndex((im) => im.key === this.scan.key); return scanCount(this.images, at, SORT_AHEAD, this.guesses, this.#tagFail); }
  /** Sort next 100: the tagger looks at the SORT_AHEAD pictures after this one (the duos queue: duos first ahead), duos turned on. */
  sortNext() {
    if (!this.on || !this.current) return;
    this.scan = { key: this.current.key }; this.#tagFail.clear(); this.#failV++; this.#failToast = false;   // a new scan tries the failed pictures again
    if (!this.duos) this.setDuos(true); else this.#tagSoon(0);
  }
  get duoTip() { return progressTip(this.looked, this.images.length); }
  isDuo(im) { return this.guesses.get(im.key)?.count === 'duo'; }
  /** Duos first on / off (remembered). On: the tagger starts looking a few pictures ahead; the list re-sorts only ahead of the cursor. */
  setDuos(on) {
    if (!this.on || on === this.duos) return;
    this.duos = on; this.real.settings.set('labeling.duos', on);
    if (!on) { this.#duoOff = true; this.#stopTagging(); this.scan = null; }
    this.#arrange(); this.#tagSoon();
  }
  /** The tagger may look at the next picture now (pure rule in duos.js): the workspace is open and ready, nothing else uses the sidecar, the owner is not painting. */
  get #tagIn() {
    const G = this.G, tr = groupsFor(this.real).tr;
    return { ready: this.ready, trackerBusy: !!tr?.busy || !!tr?.locked || this.training, painting: !!(G.draft || G.xf || G.picker || G.lasso || G.busy || this.suggesting) };
  }
  get #mayTag() { return mayTag({ on: this.on, enabled: this.duos, ...this.#tagIn }); }
  /** Why the scan is not progressing right now ('' = it is): the status slot says it. */
  get tagWait() {
    if (!this.on || !this.duos || this.#tagging) return '';   // a tag job in flight is progress, not waiting
    const empty = !pickAhead(this.images.filter((x) => !this.#tagFail.has(x.key)), this.index, this.guesses, this.#tagBusy, 1).length;
    return tagWait({ ...this.#tagIn, listing: this.listing, empty });
  }
  tagJob = (req) => groupsFor(this.real).tr.job('tag', req, { title: 'Looking at pictures', owner: 'duos', task: false });   // injectable for tests; the normal job queue
  #tagSoon(ms = 1500) { clearTimeout(this.#tagTimer); if (this.on && this.duos) this.#tagTimer = setTimeout(() => this.#tagNext(), ms); }
  async #tagNext() {
    if (this.#tagging || !this.on || !this.duos) return;
    if (!this.#mayTag) { this.#tagSoon(4000); return; }   // painting or another job: look again in a few seconds
    const [im] = pickAhead(this.images.filter((x) => !this.#tagFail.has(x.key)), this.images.findIndex((x) => x.key === this.current?.key), this.guesses, this.#tagBusy, 1);
    if (!im) { this.#tagSoon(8000); return; }   // nothing ahead is unlooked-at (or a folder still listing): check again later
    const ltok = this.#ltok;
    this.#tagging++; this.#tagBusy.add(im.key);
    try {
      let g = null;
      const be = this.real.backend, file = this.#tagFile(im.key);
      if (file) { try { g = parseTag(await be.readText(file)); } catch { /* not cached */ } }
      if (!g) {
        const r = await this.tagJob(tagImageRequest({ image: im.path }));
        if (!this.on || !this.duos || ltok !== this.#ltok) return;
        if (r.canceled) return;
        if (r.error || !r.result?.scores) {
          this.#tagFail.add(im.key); this.#failV++;
          if (r.error && /GPU|CUDA|graphics card|dependencies/.test(String(r.error))) { this.real.toast('Skip solo stopped: ' + String(r.error).split(/\r?\n/)[0], 'warn'); this.setDuos(false); }
          else if (this.scan && !this.#failToast) { this.#failToast = true; this.real.toast('Tagger failed: ' + String(r.error || 'no answer').split(/\r?\n/)[0], 'warn'); }
          return;
        }
        g = countGuess(r.result.scores);
        if (file) { try { if (!this.#tagMade) { await be.makeDir(this.#tagDir); this.#tagMade = true; } await be.writeText(file, tagJson(im.key, g)); } catch { /* the guess still counts this session */ } }
      }
      this.#gotGuess(im.key, g);
    } finally { this.#tagging--; this.#tagBusy.delete(im.key); this.#tagSoon(this.#mayTag ? 50 : 4000); }
  }
  #tagMade = false;
  #tagFile(key) { return this.#tagDir ? joinPath(this.#tagDir, key + '.json') : ''; }
  #gotGuess(key, g) {
    this.guesses = new Map(this.guesses).set(key, g);
    this.#arrange();   // ahead of the cursor only
  }
  /** Stop looking (leaving, or the setting went off): the job in flight is canceled, nothing is queued. */
  #stopTagging() { clearTimeout(this.#tagTimer); groupsFor(this.real).tr?.cancelOwner?.('duos'); }
  /** The cached guesses of the folder's pictures (one read per key, in the background, only those on the list). */
  async #loadGuesses() {
    const be = this.real.backend, dir = this.#tagDir;
    if (!dir) return;
    const names = await be.listDir(dir).then((l) => new Set(l.map((e) => (e.name || '').replace(/\.json$/, ''))), () => new Set());
    const got = new Map(this.guesses);
    await Promise.all(this.images.filter((im) => names.has(im.key) && !got.has(im.key)).map(async (im) => { try { const g = parseTag(await be.readText(this.#tagFile(im.key))); if (g) got.set(im.key, g); } catch { /* skip */ } }));
    if (dir === this.#tagDir && this.on) { this.guesses = got; this.#arrange(); }
  }
  /** A new random order (the current image stays where it is on screen). */
  reshuffle() {
    if (!this.on) return;
    this.#seed = Math.floor(Math.random() * 2 ** 32); this.#saved = null;
    if (!this.shuffle) { this.shuffle = true; this.real.settings.set('labeling.shuffle', true); }
    this.#arrange(); this.#saveOrder();
  }

  // ---- moving through the folder ----
  /** Read-ahead: while image i is worked on, the next few (and the previous, and the next unlabeled one) load at lower priority. */
  #aim(i) {
    const im = this.images, want = readAhead(im, this.labeled, i, { next: this.todo(i) }), keep = new Set([im[i]?.key, ...want.map((j) => im[j].key)]);
    this.loader.keep(keep);
    want.forEach((j, r) => this.loader.prefetch(im[j], 1 + r));
  }
  /** The strip's tiles on screen need thumbnails: made once by the backend (local cache), nearest the current image first, at most
   *  MAX_LOW at a time and never ahead of an image read. A failure leaves the neutral tile. */
  wantThumbs(list) {
    const be = this.real.backend;
    if (!be.imageThumbnail || !this.thumbsDir) return;
    const keys = new Set(list.map((im) => im.key)), ci = this.index;
    this.loader.queue.cancel((j) => j.kind === 'thumb' && !keys.has(j.key.slice(2)));
    const at = (im) => Math.abs(this.images.indexOf(im) - ci);
    for (const im of [...list].sort((a, b) => at(a) - at(b))) {
      if (this.thumbs.has(im.key) || this.#bad.has(im.key)) continue;
      this.loader.queue.add('t:' + im.key, 10 + at(im), async () => {
        const d = this.loader.delay(); if (d) await new Promise((r) => setTimeout(r, d));
        await be.imageThumbnail(im.path, thumbFile(this.thumbsDir, im.key), THUMB_PX);
      }, { low: true, kind: 'thumb' }).then(() => { if (this.on) this.thumbs = new Set(this.thumbs).add(im.key); }, (e) => { if (e?.code !== 'canceled') this.#bad.add(im.key); });
    }
  }
  thumbUrl(im) { return this.thumbs.has(im.key) ? this.real.backend.mediaUrl?.(thumbFile(this.thumbsDir, im.key)) || '' : ''; }
  /** Show image i: save the one on screen, show the new one as soon as it is decoded (a cached one at once; else the
   *  thumbnail blurred meanwhile), its label restored. A load for an image the owner has left is ignored. */
  async show(i) {
    if (!this.on || i < 0 || i >= this.images.length) return;
    const tok = ++this.#tok;
    if (this.images[i]?.key !== this.current?.key) { this.#logCards(); this.dropper?.done(null); }
    this.#want = i;   // the image the owner is heading for: fast presses of next count from here, not from the one still on screen
    const key = this.images[i].key;
    await this.flush();
    if (tok !== this.#tok) return;
    i = this.images.findIndex((im) => im.key === key);   // a re-arrange during the save moved it (#arrange re-aims #want by key too)
    if (i < 0) return;
    const G = this.G, img = this.images[i];
    this.ready = false; this.failed = ''; this.index = i; this.queue = []; G.disarm();
    this.real.settings.set('labeling.key', img.key);
    this.#heatCancel(); this.heat = null; this.heatNote = '';   // a new picture: the old answer and any request out for it go
    this.compare = null; this.#held = []; this.#sugMasks = new Set();
    if (G.draft) G.cancel();
    this.loader.pin(img.key);
    this.#aim(i);
    let bmp = this.loader.peek(img.key), label = null;
    if (!bmp) {
      this.placeholder = this.thumbUrl(img);
      this.player.bmp = null; this.doc.shots = [{ start_ms: 0, end_ms: 1000, groups: [] }];   // the old picture's shapes must not sit on the new one
    } else this.placeholder = '';
    try {
      const lp = this.labeled.has(img.key) ? this.#store.read(img.key) : null;
      if (!bmp) bmp = await this.loader.get(img, 0);
      label = await lp;
    } catch (e) { if (tok === this.#tok) this.failed = e?.code === 'timeout' ? 'it took too long' : e?.message || String(e); return; }
    if (tok !== this.#tok) return;
    this.placeholder = '';
    const groups = restoreGroups(label);
    this.player.bmp = bmp;
    this.player.view = { ...DEFAULT_VIEW };
    this.doc.media = { path: img.path, name: img.name, width: bmp.width, height: bmp.height, hash: { value: img.key } };
    this.doc.shots = [{ start_ms: 0, end_ms: 1000, groups }];
    this.doc.roster = normRoster(label?.roster);
    this.hist.reset(); this.#dirty = false;   // the tool holds the stored label now: a failed save of the picture before is not this one's
    this.none = !!label?.none; this.complete = !!label?.complete; this.copied = label?.copied || ''; this.pendingCopy = false;
    this.#prev = partNames(groups);
    G.scene = 0; G.active = groups.length ? 0 : -1; G.xf = null; G.picker = null;
    if (!G.on && !this.maskOn) G.toggle(true);
    this.ready = true;
    this.#heatSoon();
  }
  /** Try the image on screen again after a failed read. */
  retry() { return this.index >= 0 ? this.show(this.index) : undefined; }
  get #at() { return this.#want >= 0 ? this.#want : this.index; }
  /** Next: with duos on the next picture guessed a duo (none ahead: the next one), else the next in order. */
  next() { return this.show(Math.min(this.images.length - 1, this.duos ? nextWorth(this.images, this.#at, this.guesses) : this.#at + 1)); }
  prev() { return this.show(Math.max(0, this.#at - 1)); }
  /** The next image with no label (wrapping round; skipped ones only when nothing else is left); -1 / a toast when everything is labeled. */
  async nextUnlabeled() {
    const j = this.todo(this.#at);
    if (j < 0 || (j === this.index && this.labeled.has(this.current?.key))) { this.real.toast('Everything in this folder is labeled', 'quiet'); return false; }
    await this.show(j);
    return true;
  }
  /** paw-bybk: leaving the picture by U or Skip does what Enter does first: the confident name proposals are confirmed (nothing is asked);
   *  the unsure ones stay unnamed, and a quiet toast says how many were left on the picture just left. -> the blobs left unnamed. */
  async settleNames() {
    if (!this.ready || this.G.draft || !this.on) return 0;
    if (this.unassigned) { await this.G.proposalsSettled(); this.G.confirmProposals(); }
    const n = this.unassigned;
    if (n) this.real.toast(`${n} group${n === 1 ? '' : 's'} left unnamed on the picture you left`, 'quiet');
    return n;
  }
  /** U: the names are settled (settleNames), then the next unlabeled image. */
  async advance() { await this.settleNames(); return this.nextUnlabeled(); }
  /** paw-fheb: put the image on screen off "for later" (stored with this dataset's order, not in its label) and go to the next one to label. */
  async skip() {
    const img = this.images[this.#at];
    if (!this.on || !img) return false;
    if (this.parts.length || this.unassigned) await this.settleNames();   // paw-bybk: painted blobs are saved with their confident names
    if (!this.labeled.has(img.key) && !this.skipped.has(img.key)) { this.skipped = new Set(this.skipped).add(img.key); this.#writeState(); }
    return this.nextUnlabeled();
  }
  /** Every skipped image is offered again in its place. */
  clearSkips() {
    if (!this.skipped.size) return;
    const n = this.skipped.size;
    this.skipped = new Set(); this.#writeState();
    if (this.index >= 0) this.#aim(this.index);
    this.real.toast(`${n} skipped image${n === 1 ? '' : 's'} back in the walk`, 'quiet');
  }
  /** The confident name proposals are confirmed (named_by 'auto'), the unassigned groups left get their parts (the assign pass), the
   *  label is saved. next (the Done, next button): then on to the next unlabeled image. Enter passes next false: it never leaves
   *  the image (the owner: "enter should also not go to the next img"); U moves on. */
  async done({ next = true } = {}) {
    const G = this.G;
    if (!this.ready || G.draft) return;
    if (this.unassigned) { await G.proposalsSettled(); G.confirmProposals(); }   // paw-p9ve: paint, paint, Enter: the confident proposals are named first
    if (this.unassigned && G.startPass()) return;
    if (this.pendingCopy) { this.pendingCopy = false; this.#dirty = true; }   // Done on a started-from label keeps it as it is
    await this.flush();
    if (next) await this.nextUnlabeled();
  }
  /** "Nothing to label here": stored (so the image is not offered again and can serve as a negative); again: back to unlabeled. */
  async toggleNone() {
    if (!this.ready) return;
    if (!this.none && this.parts.length) { this.real.toast('This image has groups: delete them first', 'quiet'); return; }
    this.none = !this.none;
    this.#dirty = true;
    await this.flush();
    if (this.none) await this.nextUnlabeled();
  }
  /** Y: "everything worth labeling in this picture is painted" (default off: partial). Stored; training then takes its unpainted
   *  patches as strong negatives. Needs painted parts (a picture with nothing on it is "nothing here"). */
  async toggleComplete() {
    if (!this.ready) return;
    if (!this.complete && !this.parts.length) { this.real.toast('Paint the parts first, or use Nothing here', 'quiet'); return; }
    this.complete = !this.complete;
    this.#dirty = true;
    this.real.toast(this.complete ? 'Fully labeled: unpainted areas teach the seeder “nothing here”' : 'Partial again: unpainted areas are unknown to the seeder', 'quiet');
    await this.flush();
  }
  /** R: the part names of the last image with groups become this image's to-paint list; the first is armed. */
  sameParts() {
    if (!this.ready) return;
    const names = this.#lastNames.filter((n) => !this.groups.some((g) => g.name === n));
    if (!names.length) { this.real.toast(this.#lastNames.length ? 'This image already has those parts' : 'No earlier image with parts yet', 'quiet'); return; }
    this.queue = names;
    this.#armNext();
  }
  /** Arm a queued part (click on its chip, or the next one). */
  arm(name) {
    const q = splitName(name), G = this.G;
    if (q.who) G.setWho(q.who);
    if (!(G.armed && G.nextName === name && G.active < 0)) G.pickPart(q.part || 'other', q.side || undefined);
  }
  #armNext() {
    const todo = this.queue.filter((n) => !this.groups.some((g) => g.name === n));
    if (!todo.length) { this.G.disarm(); return; }
    this.arm(todo[0]);
  }

  // ---- Suggest on the image (sidecar suggest_groups with image) ----
  /** Runs one Suggest job (injectable for tests): the app's tracker queue (the sidecar's normal job rules). */
  /** paw-p9ve: one name_groups job (injectable for tests): same queue and VRAM rules as Suggest. */
  nameJob = (req) => groupsFor(this.real).tr.job('name', req, { title: 'Naming groups', owner: 'name' });
  suggestJob = (req) => groupsFor(this.real).tr.job('groups', req, { title: 'Suggesting groups' });
  /** What the learned head + tagger would pin on the image on screen, shown as suggestions (dashed / faint) among the owner's groups,
   *  never replacing them; a per-part agreement when the image already has the owner's labels. A suggestion is NOT a label. */
  async suggest() {
    const img = this.current;
    if (!this.ready || this.suggesting || !img || needsTagger(this.real)) return;
    const real = groupsFor(this.real), tok = this.#tok, G = this.G;
    this.suggesting = true; G.busy = true;
    try {
      if (Object.keys(this.masks.stored).length && this.heat?.key !== img.key) await this.#heatAsk(true);   // an edited mask chain reads this picture's heat
      const dir = await real.seedDir(), ds = await real.dataset();
      const ignore = this.painted.filter(isIgnore).map((g) => g.mask).filter((m) => m?.rle);
      const painted = nameMasks(this.parts).masks.filter((m) => m.part);   // the owner's named regions: secondaries ride on them, names fit them
      const r = await this.suggestJob(suggestGroupsRequest({ image: img.path, cards: G.cardsReq, painted, ...(ignore.length ? { ignore } : {}), params: { head_shape: this.real.settings.get('tracking.seeder.sam') ? 'sam' : 'head', paint_margin: G.margin }, seed: dir ? { dir, ...(ds ? { dataset: ds.dir } : {}), key: img.key, features: this.real.settings.get('tracking.seeder.features', 'auto') } : null }));
      if (r.canceled) return;
      if (r.error) { this.real.toast('Suggest failed: ' + String(r.error).split(/\r?\n/)[0], 'error'); return; }
      if (tok !== this.#tok) return;   // the owner moved on meanwhile
      const res = r.result || {};
      if ('seeder' in res) real.seeder = res.seeder ? { ...(real.seeder || {}), ...res.seeder } : null;
      await this.#offer(res);
    } finally { this.suggesting = false; G.busy = false; }
  }
  /** Draw a suggest_groups result as suggestions among the painted groups; compare against them. */
  async #offer(res) {
    const G = this.G, own = this.parts, size = G.size, img = this.current;
    const heat = this.heat?.key === this.current?.key ? this.heat : null;
    res = await this.masks.propose(res, { heat, size, painted: paintedMaps(own, size) });   // a part with an edited mask chain: the chain proposes it
    if (img !== this.current) return;   // the owner moved on meanwhile
    res = { ...res, groups: withoutAbsent(res.groups, G.rosterStore.cards, G.painted) };   // a part a card marks absent is never offered
    const sug = suggestedGroups(res, 0, own, (poly) => encodeMask(rasterPoly(poly, size)));
    this.#sugMasks = new Set(sug.map((g) => g.mask.rle.join(',')));
    this.#held = [];
    const iou = (a, b) => { const x = maskOf(a, size).a, y = maskOf({ poly: b.poly }, size).a; let i = 0, u = 0; for (let k = 0; k < x.length; k++) { const p = x[k] > 0.5, q = y[k] > 0.5; if (p && q) i++; if (p || q) u++; } return u ? i / u : 0; };
    const rows = agreement(own, res.groups || [], iou, !(this.complete || this.none));
    this.compare = { rows, shown: true, hadLabels: own.length > 0, who: whoNote(res.who), learned: sug.filter((g) => g.source === 'seeder').length, tagger: sug.filter((g) => g.source !== 'seeder').length, ms: res.ms || 0 };
    const { shown, hidden } = splitByConfidence(sug, G.suggestConf);   // paw-r6t0: only the candidates at or above the shown confidence are in the picture
    this.compare = { ...this.compare, learned: shown.filter((g) => g.source === 'seeder').length, tagger: shown.filter((g) => g.source !== 'seeder').length, hidden: hidden.length };
    this.app.transact('Groups: suggest', () => { this.doc.shots = [{ ...this.doc.shots[0], groups: [...this.groups.filter((g) => !isSuggested(g)), ...shown] }]; });
    G.holdSuggestions(hidden);   // paw-o1un: after the step, so they are held with it
    if (shown.length) G.active = this.groups.length - shown.length;
    this.real.toast(shown.length ? `${shown.length} suggested${hidden.length ? ` · ${hidden.length} more below ${Math.round(G.suggestConf * 100)} %` : ''} (dashed until you accept them)` : hidden.length ? `Nothing above ${Math.round(G.suggestConf * 100)} % (${hidden.length} below: lower the confidence beside Suggest)` : 'Nothing suggested on this image', 'quiet');
  }
  /** Compare: hide / show the suggestions over the owner's labels (they stay held, not discarded). */
  toggleSuggestions() {
    if (!this.compare) return;
    const on = !this.compare.shown, keep = this.groups.filter((g) => !isSuggested(g));
    if (!on) this.#held = this.groups.filter(isSuggested);
    this.doc.shots = [{ ...this.doc.shots[0], groups: on ? [...keep, ...this.#held.filter((h) => !keep.some((k) => k.name === h.name))] : keep }];
    this.compare = { ...this.compare, shown: on };
  }
  /** Drop the suggestions (the owner's groups stay). */
  dismissSuggestions() {
    this.doc.shots = [{ ...this.doc.shots[0], groups: this.painted }];
    this.compare = null; this.#held = []; this.G.holdSuggestions([]); this.G.active = this.groups.length ? 0 : -1;
  }
  get suggestionCount() { return this.groups.filter(isSuggested).length; }

  // ---- saving ----
  /** A stroke / edit / undo finished: save soon; advance the part queue. */
  #edited() {
    this.#dirty = true; this.pendingCopy = false;   // an edit makes a started-from label this dataset's own
    if (this.parts.length && this.none) this.none = false;   // painting on a "nothing here" image makes it a labeled one
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), SAVE_MS);
    if (this.queue.length) this.#armNext();
    this.#heatSoon(HEAT_STROKE_MS);   // asked again only when what the models read changed (heatKey)
  }
  /** Write (or delete) the label of the image on screen when it changed. */
  async flush() {
    clearTimeout(this.#timer);
    const img = this.current;
    if (!this.#dirty || !img || !this.#store || !this.ready || this.readOnly) return;
    this.#dirty = false;
    const { width: w, height: h } = this.doc.media || {}, none = this.none && !this.parts.length, complete = this.complete && !none && this.parts.length > 0;
    // ONLY what the owner painted or accepted is a label (source user); suggestions still on offer are never written. A group that is
    // exactly a suggestion's mask (accepted untouched) is marked from: 'suggest' (ponytail: an accepted one edited later keeps the mark)
    const { groups: parts, ignore } = splitStored(this.painted), groups = parts.map((g) => (g.mask?.rle && this.#sugMasks.has(g.mask.rle.join(',')) ? { ...g, from: 'suggest' } : g));
    const set = new Set(this.labeled), marks = new Map(this.marks);
    try {
      if (groups.length || ignore.length || none) {   // ponytail: ignore regions alone are saved (not lost on moving on) and count as labeled; they train nothing until a part or "nothing here" is there
        await this.#store.write(makeLabel({ image: img.path, key: img.key, w, h, groups, ignore, none, complete, copied: this.copied || undefined, roster: normRoster(this.doc.roster) || undefined }));
        set.add(img.key); marks.set(img.key, { none, n: groups.length, ign: ignore.length, complete, at: Date.now(), image: img.path });
        if (this.skipped.has(img.key)) { const k = new Set(this.skipped); k.delete(img.key); this.skipped = k; this.#writeState(); }   // labeling a skipped image clears its skip
        if (groups.length) { this.#lastNames = partNames(groups); this.#prev = this.#lastNames; }
      } else { await this.#store.remove(img.key); set.delete(img.key); marks.delete(img.key); }
    } catch (e) { this.#dirty = true; this.real.toast('Could not save the label: ' + (e?.message || e), 'error'); return; }
    this.labeled = set; this.marks = marks;
    this.#aim(this.index);   // the next unlabeled image may have changed
  }
  /** Read the stored label of a labeled thumbnail on screen (none / n groups) for its mark. */
  async markOf(img) {
    if (this.marks.has(img.key) || !this.labeled.has(img.key)) return;
    const l = await this.#store.read(img.key);
    if (this.marks.has(img.key)) return;
    this.marks = new Map(this.marks).set(img.key, markOfLabel(l));
  }
  /** Read the labels of the whole active set (the gallery): the marks gain their saved time and picture path; a few at a time, in the background. */
  async loadInfo() {
    const todo = [...this.labeled].filter((k) => !this.marks.get(k)?.at), tok = this.#tok;
    for (let i = 0; i < todo.length && this.on; i += 24) {
      const got = await Promise.all(todo.slice(i, i + 24).map(async (k) => [k, markOfLabel(await this.#store.read(k))]));
      if (!this.on || tok !== this.#tok) return;
      const m = new Map(this.marks); for (const [k, mk] of got) m.set(k, mk); this.marks = m;
    }
  }
  // ---- Import from v2 (importer.js): the v2 set is only read ----
  importList = $state.raw(null);   // the v2 labels while the browse view is open (arriving in batches); null: closed
  /** The set the import reads (v2 while a v3 set is active), or null: no entry. */
  get importFrom() { return importSourceOf(this.ds.reg); }
  /** Read every v2 label for the browse view, a few at a time. */
  async loadImport() {
    const src = this.importFrom;
    if (!src || !this.on) return;
    const store = createLabelStore(this.real.backend, this.ds.infoOf(src.id).labels), keys = [...(await store.keys())];
    this.importList = [];
    for (let i = 0; i < keys.length && this.importList; i += 24) {
      const got = (await Promise.all(keys.slice(i, i + 24).map((k) => store.read(k)))).filter(Boolean);
      if (!this.importList) return;
      this.importList = [...this.importList, ...got];
    }
  }
  closeImport() { this.importList = null; }
  /** Done: the chosen v2 labels converted into the active v3 set, each marked imported (unreviewed) until edited and saved; a picture v3
   *  already has is skipped. -> {added, skipped, unassigned} | null. */
  async importSelected(keys) {
    const src = this.importFrom;
    if (!src || !this.on || this.readOnly || !this.#store) return null;
    await this.flush();
    const by = new Map((this.importList || []).map((l) => [l.key, l])), have = await this.#store.keys(), set = new Set(this.labeled), marks = new Map(this.marks);
    let added = 0, skipped = 0, unassigned = 0;
    for (const k of keys) {
      const l = by.get(k);
      if (!l) continue;
      if (have.has(k)) { skipped++; continue; }
      const r = fromV2(l, src.id);
      try { await this.#store.write(r.label); } catch (e) { this.real.toast('Could not save the label: ' + (e?.message || e), 'error'); break; }
      added++; unassigned += r.unassigned; set.add(k); marks.set(k, markOfLabel(r.label));
    }
    this.labeled = set; this.marks = marks;
    if (this.current && keys.includes(this.current.key)) await this.show(this.index);   // the picture on screen was imported: shown with its label
    else if (this.index >= 0) this.#aim(this.index);
    return { added, skipped, unassigned };
  }
  /** The gallery's click: that picture in the workspace. -> 'shown' | 'opened' (its folder was opened first) | 'folder' (it cannot be reached from here: said). */
  async goTo(key) {
    const at = this.images.findIndex((im) => im.key === key);
    if (at >= 0) { await this.show(at); return 'shown'; }
    const image = this.marks.get(key)?.image, dir = image ? image.replace(/[\\/][^\\/]*$/, '') : '';
    if (!dir || dir === image) { this.real.toast("That picture's folder is not open", 'quiet'); return 'folder'; }
    await this.leave();
    return (await this.enter(dir, { key, restore: true })) ? 'opened' : 'folder';
  }
  /** The seeder's tool state (the project's Groups tool owns the record and the job): what it learned, is it training. */
  get seeder() { return groupsFor(this.real).seeder; }
  get training() { return groupsFor(this.real).training; }
  /** "Train the seeder": the request the app already sends (seed_train: projects' groups + these image labels); the labels are
   *  flushed first; a no-op in the sidecar when nothing changed since the last training. */
  async train() {
    await this.flush();
    return groupsFor(this.real).retrain({ images: true });
  }
}

const stores = new WeakMap(), liveSpaces = new Set();   // liveSpaces: dev only (the flush above); it held every closed document in memory
/** Files dropped while the mask chain view is open are its scratch pictures (never a tab, never the dataset). -> taken. */
export function dropOnMaskChain(app, payload) {
  const ws = stores.get(app);
  if (!ws?.on || !ws.maskOn) return false;
  ws.maskTests.addPaths(payload.paths || []);
  return true;
}
export function labelingFor(app) {
  let s = stores.get(app);
  if (!s) { s = rooted(() => new LabelWorkspace(app), app); stores.set(app, s); if (import.meta.hot) liveSpaces.add(s); }   // paw-b7da: its own root, never the asking component's
  return s;
}
