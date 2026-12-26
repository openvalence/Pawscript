// project.svelte.js -- app.project: open, import, save, save as, export, close, revert, autosave + crash recovery,
// recent files, close guard (ARCHITECTURE.md "app.project", src-tauri/API.md). Decisions and the write pipeline
// are in project-logic.js (node tested); this file asks the user and moves state in and out of app.doc.
//
// Where things live: the .pawproj path, the pseudo base of a video-less document and the project's pass-through
// keys are in app.doc.project ({path, base, extra, meta, settings, profileId}); per-axis source files in
// app.doc.files ({path, raw, meta, script, bookmarks?, foreign, backedUp}). So everything follows
// app.load.
//
// paw-up1r stage 1 + paw-bztd: the project is continuous. Every change reaches its .pawproj (and .pawruns) about a second
// after it is made (never during a drag or playback, a minute at most): no Save question on close / open another / quit, no
// "Recover unsaved work?". A document that never had a place gets <video stem>.pawproj beside the video, else one in
// <data_dir>/projects. Beside it, <stem>.pawhistory/ (project-history.js) keeps the undo stack (reopened with the project) and
// automatic checkpoints (after a track, before a run is discarded, on close; restorable from the project page). Where the
// owner was (playhead, view, tab, selection ...) is kept per document in localStorage 'pawscript.resume' and put back on open.
// The app-data autosaves (backend.autosave*) remain only as the net when the project cannot be written.

import * as L from './project-logic.js';
import { parseFunscript, parseAxisFile, axisName, axisPath, parse as parseProject, serialize as serializeProject,
  addRecent, removeRecent, pinRecent, markMissing, BUILTIN_PRESETS, devicePreset } from '../lib/io/index.js';
import { activeProfile } from '../features/review/logic/profiles.js';
import { probeRequest } from '../lib/protocol.js';
import { finalAxes, provOf, detailsOf } from '../lib/finish.js';
import { pawOfApp, fingerprintOf, beanText } from '../lib/paw/export.js';
import { withShots, videoShots, noShotsLine } from '../lib/paw/shots.js';
import { parseBean, matchBean, MATCH } from '../lib/paw/vendor/paw.js';
import { readProvenance, originText, APP_BUILD, authorOf } from '../lib/provenance.js';
import { noScriptLine } from '../features/timeline/inspect-facts.js';
import { summarize, thumbTime, thumbKey } from './home.js';
import { readLibrary, touchItem, moveItem } from './library.js';
import { isPackPath, openPack, packProject, packNames } from './pack.js';
import { askWhere, askReplacePublished, keepExport, refused, showInFolder } from './export-where.js';
import { cleanDetails } from './details.js';
import { historyDir, contentKey, pruneCheckpoints, exportHistory, importHistory, UNDO_BYTES, undoText, undoUsable, publishKey, kindOf, nothingNew, bareName, statusOf, lockHeld, lockOwner, liveLocks } from './project-history.js';
import { reopenGuarded } from './open-guard.js';
import { diffDocs, compactChanges, summaryOf, restoreSection, scopeLabel } from './history-diff.js';
import { UNDOABLE, EMPTY } from './doc.svelte.js';
import { MODES } from './modes.js';
import { untrack } from 'svelte';
import { scriptOf } from '../lib/script-of.js';   // paw-x7w7: baked + live
import { handScript } from '../lib/hand.js';
import { macrotask } from '../lib/runs-file.js';
import { startWrite, closeApp, askJobs } from './writing.svelte.js';
import { libFolder, findLibraryProject, writeSource, readSource, SOURCE_FILE, isLibraryPath, folderTaken, libraryPlace } from './library-store.js';
import { pawDest, publishPaw } from './paw-publish.js';
import { stashBefore, stashPickup } from './stash-pickup.js';
import { removeCtx, offerRemove, removeOriginal } from './remove-original.js';
import { downloadScene } from './stash-open.js';
import { moveAll, movedKey, movedRefs, leftText } from './library-fold.js';
import { playheadFrameStart } from '../lib/lane.js';
import { cleanMicroOpts } from './settings.svelte.js';
import { onLinux, theBin } from '../lib/system.js';

/** The name a document's project gets in the library and in the app data projects folder, before its -<id> (#places, #projectOf):
 *  the video's, in any script, cut where the ids and endings behind it would be over the 255 a file name may be */
const placedStem = (base) => (L.fileName(L.stem(base || '')) || 'Untitled').replace(/[^\p{L}\p{M}\p{N}_ .()-]+/gu, '_').slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
/** ... as it was up to 0.2: every letter outside A to Z an underscore */
const placedStemOld = (base) => (L.fileName(L.stem(base || '')) || 'Untitled').replace(/[^\w .()-]+/g, '_');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const refLine = (over) => `${over.map((it) => L.fileName(it.path)).join(', ')} ${over.length === 1 ? "is this project's reference script" : "are this project's reference scripts"}`;
const errText = (e) => e?.message || String(e);
/** A recorded path beside the video at `was` -> the same name beside `base`; any other path as it is. */
const mover = (was, base) => {
  const from = L.pathKey(L.dirName(was)), to = L.dirName(base);
  return (p) => (typeof p === 'string' && L.pathKey(L.dirName(p)) === from ? L.joinPath(to, L.fileName(p)) : p);
};
/** A scriptFiles block with the files it recorded beside the video (`was`: the video's path the record was written with) moved
 *  beside `base`, by name: the files a copied or moved project folder records are its own copies, never the ones in the folder
 *  it came from. A file recorded in another folder (an export there) keeps its path: never a file beside the video. */
const besideBase = (sf, was, base) => {
  if (!Array.isArray(sf?.files)) return sf;
  const move = mover(was, base);
  return { ...sf, files: sf.files.map((x) => (typeof x?.path === 'string' ? { ...x, path: move(x.path), ...(x.from ? { from: move(x.from) } : {}) } : x)) };
};
/** The same for the scripts it holds as references, so they stay protected (L.heldPaths) in the new folder. One that is not there keeps
 *  its path: the video alone was moved. */
const refsBeside = (ghosts, was, base, exists) => {
  const move = mover(was, base);
  return Promise.all((ghosts || []).map(async (g) => {
    const p = g?.source?.kind === 'reference' ? g.source.path : null, to = move(p);
    return p && to !== p && (await exists(to)) ? { ...g, source: { ...g.source, path: to } } : g;
  }));
};
/** A project's scriptFiles block -> {pathKey: {path, sha}}: what Pawscript last wrote to or loaded from each funscript. */
const storedShas = (stored) => Object.fromEntries((Array.isArray(stored?.files) ? stored.files : []).filter((x) => typeof x?.path === 'string' && typeof x.sha256 === 'string').map((x) => [L.pathKey(x.path), { path: x.path, sha: x.sha256 }]));
/** A bean match (lib/paw matchBean) in a few words: 'exact match', 'coarse match, 70% sure', 'perceptual match, 82% sure'. */
const matchText = (r) => (r.match === 'exact' ? 'exact match' : `${r.match} match, ${Math.round((r.confidence || 0) * 100)}% sure`);
/** Why a bean's fingerprint f did not match the video v (lib/paw matchBean's coarse rules), in a few words. */
function beanMiss(f, v) {
  const rate = (r) => +(r[0] / r[1]).toFixed(3), secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
  if (!v.durationMs || !v.fps) return "this video's length or frame rate is unknown";
  if (f.fps[0] * v.fps[1] !== v.fps[0] * f.fps[1]) return `made for ${rate(f.fps)} fps, this video is ${rate(v.fps)} fps`;
  if (Math.abs(f.durationMs - v.durationMs) > MATCH.durationMs) return `made for a ${secs(f.durationMs)} video, this one is ${secs(v.durationMs)}`;
  return `made for ${f.frames} frames, this video has ${v.frames}`;
}
const newSession = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const quiet = (p) => Promise.resolve(p).catch(() => {});
const sameRefs = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// feature state a resume puts back (absent features: nothing), like features/feedback does
const first = (mods, name) => Object.values(mods).map((m) => m?.[name]).find((v) => v != null);
const timelineMods = import.meta.glob('../features/timeline/state.svelte.js', { eager: true });
const trackingMods = import.meta.glob('../features/tracking/tracking.svelte.js', { eager: true });
const RESUME = 'pawscript.resume';
const LOCK_BEAT_MS = 30_000;   // paw-vm6e: the project lock's refresh (LOCK_STALE_MS, project-history.js: the age a crashed window's lock is taken at)
/** The file an older version wrote, converted on open: a checkpoint kept for good, made before the first write goes over it. */
const asOlder = (text, path) => ({ text, path, label: 'As opened, saved by the older version', keep: true, older: true });
const TAKEN_LABEL = 'Written by the other window';   // paw-49la: the kept entry of a project the other window changed, then let go
const RESUME_SEL = 300;         // paw-juqk: a bigger selection is not kept (a few KB per document at most)
const RESUME_CHARS = 400_000;    // the whole store, well under WebView2's ~5 M chars per origin
const RUN_GHOST = new Set(['tracker', 'modrun']);
const runIdsOf = (ghosts = []) => new Set(ghosts.filter((g) => RUN_GHOST.has(g.source?.kind)).map((g) => g.id));
// paw-f4i2: what one write of the document came to, for every caller: {ok: true} | {ok: false, why} (stale: another document
// was loaded meanwhile, nothing of this one to keep)
const WROTE = Object.freeze({ ok: true });
const failed = (why, stale = false) => ({ ok: false, why: String(why || 'failed'), ...(stale ? { stale: true } : {}) });

class Project {
  lastAutosave = $state(0);         // ms of the last write of the project (or of an app-data snapshot)
  writeError = $state('');          // why the project could not be written ('' = it is on disk); the status bar says it
  keptIn = $state('');              // paw-f4i2: the app-data snapshot (read back) holding the work the project file lacks, '' none
  opening = null;                   // the .pawproj an open is reading: no other tab opens it meanwhile (tabs appFor)
  busy = $state('');                // '' | 'open' | 'save' | 'export' | 'publish' | 'revert' (its question is up)
  // paw-up1r stage 2: the published version {version, commit (its history entry id | null), at (ms), key (publishKey),
  // adopted?} | null, and the commit dialog's content (null = closed; {loading} | {groups, scope, empty, since})
  published = $state.raw(null);
  commitDraft = $state.raw(null);
  beansDialog = $state(false);      // paw-qno0.11: File › Linked beans… open (features/beans/BeansDialog.svelte)
  #shas = {};                       // pathKey -> sha256 we last read/wrote there this session (project-logic.js)
  #session = newSession();          // autosave session of the open document
  #sessions = new Set([this.#session]);   // every session this document autosaved under (cleared after a save)
  #timer = 0;
  #running = false;
  #snapKey = null;
  #autosaveFailed = false;
  #q = Promise.resolve();           // writes, checkpoints and snapshots, one at a time; a load waits for them
  #gen = 0;                         // bumped by every load: a write started under one document never lands for another
  #lastText = null;                 // the .pawproj text last written (or read at open): the state on disk
  #opened = null;                   // {text, path} the project file as opened, kept as a checkpoint before its first write
  #wrote = false;                   // written this session (a close checkpoint only then)
  #snapped = false;                 // an app-data snapshot holds this document's work: cleared once the project is written
  #hist = null;                     // {path, dir, list, ready} the open project's .pawhistory folder and checkpoints (list null: not read)
  #runIds = null;                   // the tracker-run ghost ids at the last write (milestones: a run landed / went)
  #mem = { last: null, docs: {} };  // resume store without localStorage (tests, harnesses)
  #persisted = null;                // what of the saved state is not undoable (persistable ghosts, project blocks), at the last check
  #settleUntil = 0;
  #stopWatch;

  constructor(app) {
    this.app = app;
    // Changes that are not undo steps (a reference ghost, a tracker run, the ruler mode in a project
    // block) still change what a save writes: they mark the document dirty, so the continuous write sees them.
    // ponytail: a short settle window after each open re-baselines instead of tracking which feature wrote what.
    (app.cleanups ??= []).push(() => { this.#stopWatch?.(); this.stopAutosave(); });   // paw-shgb: a closed tab's watch ends with it
    this.#stopWatch = $effect.root(() => {
      $effect(() => {
        const now = this.#persistState();
        untrack(() => {
          const was = this.#persisted;
          this.#persisted = now;
          if (!was || this.busy || Date.now() < this.#settleUntil || this.app.doc.dirty) return;
          if (!sameRefs(was.ghosts, now.ghosts) || was.json !== now.json) this.app.history.markDirty();
        });
      });
    });
  }
  #persistState() {
    const d = this.app.doc;
    let blocks = null;
    try { blocks = this.app.saveBlocks?.(); } catch { /* a feature's block failed; reported when saving */ }
    return { ghosts: L.savedGhosts(d.ghosts || []), json: JSON.stringify([L.meaningful(d.project?.extra), L.meaningful(blocks)]) };
  }
  #exists(p) { return Promise.resolve(this.app.backend.exists(p)).catch(() => false); }

  get path() { return this.app.doc.project?.path ?? null; }
  /** paw-hci9m: the backend every write, move and removal of the project's files goes through (project-logic.js guardHeld): a
   *  file the document holds as a reference is never written over, moved onto or recycled. Pack's writes take it too. */
  get be() {
    const raw = this.app.backend;
    if (this.#guard?.raw !== raw) this.#guard = { raw, be: L.guardHeld(raw, () => L.heldPaths(this.app.doc.ghosts)) };
    return this.#guard.be;
  }
  #guard = null;
  /** Path the sibling funscripts derive from: the video, else the project, else a funscript's stem. */
  get base() { return this.app.doc.media?.path || this.path || this.app.doc.project?.base || ''; }
  /** The tab's and the window's name: the project's stem, else the video's ('clip'), so the first write does not rename it. */
  get name() { const p = this.path || this.app.doc.media?.path || this.app.doc.media?.name; return p ? L.fileName(L.stem(p)) : this.base ? L.fileName(this.base) : ''; }
  get hasDoc() { const d = this.app.doc; return !!(d.media || this.path || d.project?.base || Object.values(d.axes).some((s) => s.length)); }
  /** paw-tghb8: the project lives in the library (its mode follows where its .pawproj is). */
  get isLibrary() { return !!this.path && isLibraryPath(this.path, this.#libRoot); }
  #libRoot = null;
  /** appPaths().library, or null (an older shell, a harness: no library step and no library placement). */
  async #libraryRoot() {
    // read each time, never the cached #dataDir: the shell reads the Library folder setting live
    try { return (this.#libRoot = (await this.app.backend.appPaths()).library || null); } catch { return null; }
  }

  // ---------- recent ----------
  get recent() {
    const r = this.app.settings.get('recent');
    return Array.isArray(r) ? r.filter((e) => e && typeof e.path === 'string').map((e) => ({ name: L.fileName(e.path), kind: 'video', pinned: false, missing: false, ...e, openedAt: e.openedAt ?? e.at ?? 0 })) : [];
  }
  #touchRecent(path, kind) {
    this.app.settings.set('recent', addRecent(this.recent, { path, kind, ...this.#recentFacts() }));
    this.#touchLibrary(path);
    if (typeof this.app.backend.recentAdd === 'function') quiet(this.app.backend.recentAdd(path));   // feeds the OS-level list
    quiet(this.#thumb());
  }
  /** The open document's recent entry key: its project, else its video, else its funscript base. */
  get #recentPath() { return this.path || this.app.doc.media?.path || this.app.doc.project?.base || null; }
  /** The same, for the tabs (paw-shgb: the open tabs come back at start by it). */
  get key() { return this.hasDoc ? this.#recentPath : null; }
  /** What the project page shows of the open document (home.js summarize), stored in its recent entry. */
  #recentFacts(blocks = undefined) {
    const d = this.app.doc;
    let links = null;
    try { links = (blocks === undefined ? this.app.saveBlocks?.() : blocks)?.links ?? null; } catch { /* a block failed: no links */ }
    // app.doc's fields are accessors (a $state class): named here, a spread of it would be empty
    // paw-pjlg: the points as they play (baked + live runs), not the baked ones only
    const axes = Object.fromEntries([...new Set([...Object.keys(d.axes || {}), 'stroke'])].map((a) => [a, scriptOf(this.app, a)]));
    return { video: d.media?.path || null, summary: summarize({ axes, shots: d.shots, marks: d.marks, runRanges: d.runRanges, project: d.project, media: { ...(d.media || {}), durationMs: this.app.mediaMs || d.media?.durationMs || 0 } }, { links }) };
  }
  /** paw-jgfk: the home tab shows (tabs.svelte.js): the open document's card reads what it holds now, not its last save. */
  refreshCard() { this.#noteRecent(); }
  /** Refresh the open document's entry (summary) without moving it in the list. */
  #noteRecent(blocks) {
    const p = this.#recentPath, list = this.recent, i = p ? list.findIndex((e) => L.pathKey(e.path) === L.pathKey(p)) : -1;
    if (i < 0) return;
    const next = list.slice();
    next[i] = { ...list[i], ...this.#recentFacts(blocks) };
    this.app.settings.set('recent', next);
    this.#touchLibrary(p);
  }
  #patchRecent(path, patch) { this.app.settings.set('recent', this.recent.map((e) => (L.pathKey(e.path) === L.pathKey(path) ? { ...e, ...patch } : e))); this.#touchLibrary(path); }
  /** paw-01iz: a project in a Projects page folder or with a tag keeps its card's facts there too (library.js touchItem). */
  /** The document's key moved (Save As, a video's project placed beside it): its Projects page folder and tags follow it. */
  #moveLibrary(from, to) {
    const lib = readLibrary(this.app.settings.get('library')), next = moveItem(lib, from, to);
    if (next !== lib) this.app.settings.set('library', next);
  }
  #touchLibrary(path) {
    const lib = readLibrary(this.app.settings.get('library')), e = this.recent.find((x) => L.pathKey(x.path) === L.pathKey(path));
    const next = e ? touchItem(lib, e) : lib;
    if (next !== lib) this.app.settings.set('library', next);
  }
  #dataDir = null;
  /** The card's still: one frame (home.js thumbTime) as a small JPEG in <data_dir>/thumbs, written by the native frame extractor
   *  at open / save time (a video never opened gets its own on the Projects page: library-facts.js), keyed by the entry and the video's size + mtime. Errors are swallowed:
   *  the page shows a placeholder. Private: the app data dir only, never logged. */
  async #thumb() {
    const be = this.app.backend, d = this.app.doc, video = d.media?.path, key = this.#recentPath;
    if (!video || !key || typeof be.saveFrame !== 'function' || typeof be.appPaths !== 'function' || typeof be.makeDir !== 'function') return;
    try {
      const st = await be.stat(video);
      if (!st?.exists) return;
      let links = null;
      try { links = this.app.saveBlocks?.()?.links ?? null; } catch { /* none */ }
      const tk = thumbKey(key, st), ms = thumbTime(d, { links, durationMs: this.app.mediaMs });
      const e = this.recent.find((x) => L.pathKey(x.path) === L.pathKey(key));
      if (!e || (e.thumbKey === tk && Math.abs((e.thumbMs ?? -1e9) - ms) < 1000 && e.thumb && (await this.#exists(e.thumb)))) return;
      const dir = L.joinPath((await (this.#dataDir ??= Promise.resolve(be.appPaths()))).data_dir, 'thumbs');
      await be.makeDir(dir);
      const dest = L.joinPath(dir, `${tk}-${ms}.jpg`);
      await be.saveFrame(video, ms, dest, { maxWidth: 480 });
      this.#patchRecent(key, { thumb: dest, thumbKey: tk, thumbMs: ms });
      if (e.thumb && L.pathKey(e.thumb) !== L.pathKey(dest) && L.pathKey(e.thumb).includes('/thumbs/')) await quiet(be.remove(e.thumb));
    } catch { /* no still: the card shows a placeholder */ }
  }
  removeRecent(path) {
    const e = this.recent.find((x) => L.pathKey(x.path) === L.pathKey(path));
    this.app.settings.set('recent', removeRecent(this.recent, path));
    const filed = readLibrary(this.app.settings.get('library')).items.some((i) => i.thumb && L.pathKey(i.thumb) === L.pathKey(e?.thumb || ''));   // its card in a folder or with a tag still shows it
    if (e?.thumb && !filed && L.pathKey(e.thumb).includes('/thumbs/')) quiet(this.app.backend.remove?.(e.thumb));   // our own cached still only, never the user's files
  }
  pinRecent(path, on = true) { this.app.settings.set('recent', pinRecent(this.recent, path, on)); }
  /** Re-check which recent entries still exist (sets `missing`). */
  async refreshRecent() {
    const list = this.recent;
    const ok = await Promise.all(list.map((e) => Promise.resolve(this.app.backend.exists(e.path)).catch(() => false)));
    const gone = new Set(list.filter((_, i) => !ok[i]).map((e) => L.pathKey(e.path)));
    this.app.settings.set('recent', markMissing(this.recent, (p) => !gone.has(L.pathKey(p))));
  }
  async openRecent(path) {
    if (!path) return false;
    if (!(await Promise.resolve(this.app.backend.exists(path)).catch(() => false))) {
      this.app.toast(`${L.fileName(path)} is no longer there`, 'warn');
      this.app.settings.set('recent', this.recent.map((e) => (L.pathKey(e.path) === L.pathKey(path) ? { ...e, missing: true } : e)));
      return false;
    }
    return this.#openTab([path]);
  }
  /** paw-shgb: what the owner opens goes into a tab of its own (the open one again only switches to it); without tabs
   *  (harnesses) it replaces the document. */
  #openTab(paths) { return this.app.tabs?.open ? this.app.tabs.open(paths) : this.openPaths(paths); }

  // ---------- open ----------
  async openDialog() {
    const p = await this.app.backend.openDialog({ title: 'Open', multiple: true,
      filters: [{ name: 'Video, project or funscript', extensions: [...L.VIDEO_EXT, 'pawproj', 'paw', 'pawpack', 'funscript'] }] });
    const list = [].concat(p || []);
    return list.length ? this.#openTab(list) : false;
  }

  /** A dropped / picked set: a .pawproj wins; else a video (+ funscripts that are not its siblings are imported); else funscripts.
   *  opts.recover: an unsaved autosave of what is opened is restored without asking (the project page's cards). The ONE
   *  entry point the project page opens through (the tabs work swaps it). */
  async openPaths(paths, opts = {}) {
    const recover = !!opts.recover;
    const pack = [].concat(paths || []).find(isPackPath);   // paw-2k9s: a .paw or .pawpack unpacks, then its project opens
    if (pack) return openPack(this.app, pack);
    const c = L.classifyPaths([].concat(paths || []));
    const n = c.projects.length + c.videos.length + c.funscripts.length;
    if (c.projects.length) {
      if (n > 1) this.app.toast(`Opened ${L.fileName(c.projects[0])} only, not the other files`, 'warn');
      return this.openProject(c.projects[0], { recover });
    }
    if (c.videos.length) {
      if (c.videos.length > 1) this.app.toast(`Opening ${L.fileName(c.videos[0])} (one video at a time)`, 'warn');
      const v = c.videos[0], extras = L.foreignScripts(c);
      // the video's own project: opening the video again goes back into it
      const own = await this.#projectOf(v);
      if (own?.failed) return false;
      const ok = own ? await this.openProject(own, { recover, video: v }) : await this.openVideo(v, { recover });
      if (ok) await this.#importWith(own || v, extras);
      return ok;
    }
    if (c.funscripts.length) {
      if (this.hasDoc) { let ok = false; for (const f of c.funscripts) ok = (await this.importFile(f)) || ok; return ok; }
      return this.#openFunscripts(c.funscripts, { recover });
    }
    if (c.other.length) this.app.toast(`Can't open ${L.fileName(c.other[0])}: not a video, .pawproj or .funscript`, 'warn');
    return false;
  }

  /** The scripts opened together with a project's video: imported here, or in the tab that has the project (openProject showed it). */
  async #importWith(own, scripts, picked = null) {
    const to = this.hasDoc || !(scripts.length || picked) ? this : (await this.app.tabs?.whenOpen(this.app.tabs.appFor(own)))?.project;
    // picked: the script opened by itself. One the project neither loaded nor wrote nor holds as a reference is someone else's: asked about
    if (picked && to?.hasDoc && !to.#known[L.pathKey(picked)] && !L.heldPaths(to.app.doc.ghosts).has(L.pathKey(picked))) scripts = [picked, ...scripts];
    if (to?.hasDoc) for (const f of scripts) await to.importFile(f);
  }
  /** clip.pawproj beside clip.mkv is clip.mp4's, a video of its own that is there too. That one gone, it is taken as this video's (the file
   *  in another container); one that cannot be read is left to the open, which says why. */
  async #ofAnother(project, v) {
    let m = null;
    try { m = JSON.parse(await this.app.backend.readText(project))?.media; } catch { return false; }
    const name = typeof m?.path === 'string' ? L.fileName(m.path) : '';
    if (!name || name.toLowerCase() === L.fileName(v).toLowerCase()) return false;
    return (await this.#exists(L.joinPath(L.dirName(project), name))) || ([L.hostOf(project), ''].includes(L.hostOf(m.path)) && this.#exists(m.path));
  }
  /** A video's own project: the one the continuous write made beside it, else (paw-tghb8) its library project by oshash, else
   *  (paw-49la) the one it placed in the projects folder (its recent entry names the video) | null | {failed: true} (the video
   *  could not be read to look it up in the library: said, the open stops) */
  projectOf(v) { return this.#projectOf(v); }   // paw-tghb8: a Stash scene's file in place (stash-open.js)
  async #projectOf(v) {
    const beside = L.stem(v) + '.pawproj', be = this.app.backend;
    if ((await this.#exists(beside)) && !(await this.#ofAnother(beside, v))) return beside;
    const root = await this.#libraryRoot();
    if (root) {
      let oshash = null, q1 = null;
      try { oshash = await be.fileOshash(v); q1 = (await be.fileFingerprint(v))?.fingerprint || null; }
      catch (e) {
        if (e?.code !== 'too_small') { this.app.toast(`Couldn't read ${L.fileName(v)} to find its library project: ${errText(e)}`, 'error'); return { failed: true }; }
      }
      const hit = oshash && (await findLibraryProject(be, root, { oshash, q1 }));
      if (hit) {
        if (hit.others.length) this.app.toast(`Opened ${L.fileName(hit.project)}; ${hit.others.join(', ')} in the same library folder ${hit.others.length === 1 ? 'is' : 'are'} left as ${hit.others.length === 1 ? 'it is' : 'they are'}`, 'warn');
        return hit.project;
      }
    }
    const e = this.recent.find((x) => /\.pawproj$/i.test(x.path) && x.video && L.pathKey(x.video) === L.pathKey(v));
    if (e && (await this.#exists(e.path))) return e.path;
    // one that fell off the recent list: the projects folder's <video stem>-<id>.pawproj files (#places), newest first
    let list = [];
    const pres = [placedStem(v), placedStemOld(v)].map((s) => (s + '-').toLowerCase());   // listDir's stem matches a whole stem only (files.rs matches_stem)
    try { list = (await be.listDir(await this.#projectsDir(), { ext: '.pawproj' })).filter((f) => pres.some((p) => f.name.toLowerCase().startsWith(p))); } catch { /* none */ }
    for (const f of list.sort((a, b) => (b.mtime_ms || 0) - (a.mtime_ms || 0))) {
      try { if (L.pathKey(JSON.parse(await be.readText(f.path))?.media?.path || '') === L.pathKey(v)) return f.path; } catch { /* unreadable: not it */ }
    }
    return null;
  }

  /** Open a video: probe it, find sibling funscripts for every axis, offer autosave recovery, then load. paw-tghb8: library:
   *  true places its project in the library whatever project.newIn says; source goes into its source.json (default: the
   *  local path). hidden: only the video, no scripts from beside it and no question about them. */
  openVideo(path, opts = {}) { return this.#openAt({ base: path, video: path, ...opts }); }

  /** Funscripts without a video: use a same-stem video if there is one, else edit the files on their own. */
  async #openFunscripts(paths, opts = {}) {
    let first = parseAxisFile(paths[0]);
    if (!first) return false;
    // 'Solo.Twist.funscript' with a 'Solo.Twist.mp4' (or its project) beside it is that video's stroke, not the twist of 'Solo'
    const named = L.stem(paths[0]).replace(/\.pawscript$/i, '');
    if (first.axis !== 'stroke') for (const e of ['pawproj', ...L.VIDEO_EXT]) if (await this.#exists(`${named}.${e}`)) { first = parseAxisFile(paths[0], `${named}.${e}`); break; }
    // a missing or empty file is reported, not opened as an empty document under its name
    let f0 = null;
    try { f0 = await L.readMaybe(this.app.backend, paths[0]); } catch (e) { this.app.toast(`Could not read ${L.fileName(paths[0])}: ${errText(e)}`, 'error'); return false; }
    if (!f0) { this.app.toast(`${L.fileName(paths[0])} ${(await this.#exists(paths[0])) ? 'is empty' : 'was not found'}`, 'error'); return false; }
    const others = paths.filter((f) => L.pathKey(parseAxisFile(f, first.base + '.x')?.base || '') !== L.pathKey(first.base));
    let own = first.base + '.pawproj', ok = (await this.#exists(own)) ? await this.openProject(own, opts) : null;
    for (const e of ok === null ? L.VIDEO_EXT : []) {
      const v = first.base + '.' + e;
      // paw-hci9m: a funscript opened directly is the one to edit, no question
      if (await this.#exists(v)) { own = await this.#projectOf(v); ok = own?.failed ? false : own ? await this.openProject(own, { ...opts, video: v }) : await this.openVideo(v, { mode: 'edit', ...opts }); own ||= v; break; }
    }
    if (ok === null) { own = ''; ok = await this.#openAt({ base: first.base + '.funscript', video: null, mode: 'edit', ...opts }); }
    if (ok) await this.#importWith(own, others, /\.pawproj$/i.test(own) ? paths[0] : null);
    return ok;
  }

  /** restore: {cand, pd} chosen already (checkRecovery) -> no recovery question. */
  async #openAt({ base, video, mode = null, force = false, restore = null, reverting = false, picked = null, library = false, source = null, hidden = false }) {
    this.app.usage?.note('project:open', { file: L.fileName(base || video || ''), kind: video ? 'video' : 'funscript' });
    const app = this.app, be = app.backend;
    if (this.busy && !(reverting && this.busy === 'revert')) { app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    // a video open in another tab with no project yet (its script opened from the Projects page, its pack opened again): that tab shows, as openProject does
    const other = video && !restore && !reverting && !hidden && app.tabs?.appFor?.(video, app);
    if (other) return app.tabs.show(other.tabId);
    if (video && !restore && !(await this.#exists(video))) { app.toast(`${L.fileName(video)} was not found`, 'error'); return false; }
    // paw-tjy6: a file that is there but ffprobe cannot read (empty, damaged, not a video) opens nothing: no card, no decode
    const probe = video ? await this.#probe(video) : null;
    if (probe?.unreadable && !restore) {
      const st = await Promise.resolve(be.stat?.(video)).catch(() => null);
      app.toast(`${L.fileName(video)} can't be read as a video${st?.exists && !st.size ? ' (empty file)' : ''}`, 'error');
      return false;
    }
    if (!force && !(await this.#leave())) return false;   // paw-f4i2: work kept nowhere stays open
    const libRoot = video ? await this.#libraryRoot() : null;
    this.busy = 'open';
    try {
      const [disc, offer] = await Promise.all([
        L.discover(be, base),
        restore || L.findCandidate(be, { base }),
      ]);
      // paw-tghb8: a video bound for the library (#places): its project is placed there, with this source; an autosave of
      // one (offer.lib) is still bound there, with its source. A video inside the library folder (a download) is always
      // bound there: a project beside it would sit in media\ with no source.json
      const lib = libRoot && (library || offer?.lib || isLibraryPath(video, libRoot) || app.settings.get('project.newIn') === 'appData') ? { source: source || offer?.lib?.source || { kind: 'local', path: video } } : null;
      const media = video ? L.mediaFrom(video, probe?.media) : null;
      const unprobed = video && !probe?.media ? [`Video not probed (${probe?.error || 'no probe'}); duration comes from the player`] : [];
      let notes = [...unprobed, ...disc.notes];
      const project = video ? null : { path: null, base };

      // an app-data snapshot of work never written to a project (a failed write, an older version's autosave): it is the
      // newest state, so it opens without a question; the files beside the video are picked by its record, as a project's are
      if (offer) {
        const d = L.appDocFrom(offer.pd, { base: project?.base ?? null });
        if (media) d.media = probe?.media || !d.media ? media : { ...d.media, path: video, name: media.name };
        const sf = besideBase(offer.pd.extra?.scriptFiles, offer.pd.media?.path || base, base), own = await this.#ownDiscover(base, sf, offer.pd);
        if (!(await this.#applyRestore(d, offer.cand, own.disc, { ...Object.fromEntries(Object.entries(storedShas(sf)).map(([k, x]) => [k, x.sha])), ...L.shasFrom(own.mine.found) }, [...unprobed, ...own.notes], null, sf, own.from, { lib }))) return false;
        this.#knowFiles(own.mine.found, sf);
        this.#touchRecent(video || base, video ? 'video' : 'funscript');
        this.#resume(video || base, offer.pd);
        return true;
      }

      // paw-hci9m: the first open of a video with scripts beside it asks, per file, Edit / Reference / Ignore; files Pawscript
      // wrote default to Edit, every other file to Reference. All of them Pawscript's: no question, they load as Edit. A mode
      // given (a funscript opened directly: 'edit') asks nothing. picked (Revert): the answer given at the open, no question.
      let rows = null, asked = false;
      if (!mode && video && !hidden) {   // hidden (a Stash scene added to the library, nothing shown): no question, and none of them loaded: the first real open asks
        const b = await L.besideFiles(be, disc, base);
        notes.push(...b.notes);
        if (b.files.length) {
          rows = L.openRows(b.files);
          notes = notes.filter((n) => !disc.shadowNotes?.includes(n));   // the dialog lists those files: its answer is what loads
          if (picked?.video === video) rows.forEach((r, i) => { const v = picked.rows[L.pathKey(r.path)]; if (v) L.pickRow(rows, i, v); });
          else if (!rows.every((r) => r.value === 'edit')) {   // two of Pawscript's files on one axis: it asks too
            asked = true;
            if (!(await this.#askFiles(rows, video))) return false;
          }
        }
      }
      mode ||= 'edit';
      const found = hidden ? {} : rows ? Object.fromEntries(rows.filter((r) => r.value === 'edit').map((r) => [r.axis, r])) : disc.found;
      const d = L.buildOpenDoc({ media, found, mode, refs: rows ? rows.filter((r) => r.value === 'reference') : [], project });
      if (rows) {
        for (const [axis, f] of Object.entries(found)) {   // a variant picked as Edit is saved to a free name, never another file beside it (L.editTarget)
          const to = L.editTarget(video, f, new Set(rows.filter((r) => r !== f).map((r) => L.pathKey(r.path))));
          if (to !== f.path && d.files[axis]) { d.files[axis] = { ...d.files[axis], path: to, from: f.path, foreign: false, script: null }; notes.push(`Saving writes ${L.fileName(to)}; ${L.fileName(f.path)} is left as it is`); }
        }
      }
      await this.#load(d, mode === 'edit' ? L.shasFrom(found) : {}, notes, { lib, undecided: hidden });
      // paw-tghb8: a Stash scene is placed in the library at the next tick, edited or not: a reopen by path (tab restore,
      // Recent, reopenLast) finds it by oshash (#projectOf) and never falls back to a project beside the file on Stash's share
      if (lib?.source.kind === 'stash') app.history.markDirty();
      this.#picked = rows ? { video, rows: Object.fromEntries(rows.map((r) => [L.pathKey(r.path), r.value])) } : null;
      if (mode === 'edit') this.#knowFiles(found);
      this.#touchRecent(video || base, video ? 'video' : 'funscript');
      this.#resume(video || base, null);
      const got = Object.values(found), others = rows ? [] : [...Object.values(disc.shadowed || {}), ...(disc.others || [])];
      if (video && got.length && !asked) {
        app.toast(`Loaded ${got.map((f) => L.fileName(f.path)).join(', ')} from beside the video${others.length ? ` (${plural(others.length, 'other script')} there too)` : ''}`, 'quiet', { timeout: 4000 });
      }
      return true;
    } catch (e) {
      app.toast(`Could not open ${L.fileName(video || base)}: ${errText(e)}`, 'error');
      return false;
    } finally { this.busy = ''; }
  }

  /** paw-hci9m: the funscripts beside `base` by a project's (or snapshot's) record sf and its references (pd's): each axis's
   *  recorded file first, never a file it holds as a reference; the found files that are its own (L.ownFiles: a file the record
   *  does not list is someone else's); and discover's notes less the ones that say a file it does not own was loaded.
   *  -> {disc, from, mine, notes} */
  async #ownDiscover(base, sf, pd) {
    const be = this.app.backend, held = L.heldPaths(L.normRefs(pd.ghosts, pd.axes).ghosts);
    const wrote = Object.fromEntries((sf?.files || []).filter((x) => x?.axis && typeof x.path === 'string').map((x) => [x.axis, x.path]));
    const disc = await L.discover(be, base, { held, wrote }), from = await L.loadedFrom(be, sf), mine = L.ownFiles(disc.found, sf, from);
    const notLoaded = new Set(disc.shadowNotes.filter((_, i) => !mine.found[disc.shadowAxis[i]]));
    return { disc, from, mine, notes: disc.notes.filter((n) => !notLoaded.has(n)) };
  }

  /** Load a restored document: dirty, so the continuous write puts it in its project; the snapshot goes once that is done. */
  async #applyRestore(d, cand, disc, shas, notes, taken = null, sf = null, from = {}, ctx = {}) {
    d.ghosts = await L.rehydrateGhosts(this.app.backend, d.ghosts);
    d.files = L.ownFiles(L.unheld(disc?.found, d.ghosts), sf, from).files;
    // paw-but9u: work from a hidden write that failed: the scripts beside the video are asked about now (as openProject does)
    const decided = sf?.undecided && disc && d.media?.path ? await this.#decideBeside(d, disc, d.media.path) : {};
    if (!decided) return false;
    Object.assign(shas, L.shasFrom(decided));
    // blocks may keep a file in the autosave folder (tracking: runs.pawruns): their load reads it from there
    await this.#load(d, shas, notes, { ...ctx, autosaveDir: cand.snapshots?.[0]?.path ? L.dirName(cand.snapshots[0].path) : null });
    this.#knowFiles(decided);
    // an older version's work that never had a project: its snapshot is the only file of it, kept in the history of the one it gets
    if (d.project?.meta?.migratedFrom && !d.project.path) this.#opened = asOlder(await this.app.backend.readText(cand.snapshots[0].path), null);
    this.app.history.markDirty();
    if (cand.session) { this.#session = cand.session; this.#sessions.add(cand.session); }   // its next snapshot (if any) replaces it
    this.#snapped = true;
    this.app.toast(taken ? `${L.fileName(taken)} was changed in the other Pawscript window. Your changes from this window are open, and they do not include that window's changes. Its version is kept in Commits as "${TAKEN_LABEL}"`
      : `Restored the work kept in app data on ${new Date(cand.updated_ms).toLocaleString()} (newer than the files)`, taken ? 'info' : 'ok', taken ? { timeout: 12000 } : undefined);
    return true;
  }

  /** ffprobe (native) first; the sidecar probe only when ffmpeg is missing. -> {media} | {error} */
  async #probe(path) {
    const be = this.app.backend;
    if (typeof be.mediaProbe === 'function') {
      try { return { media: await be.mediaProbe(path) }; }
      // unreadable: ffprobe ran and could not read it (not: ffprobe could not start, media.rs/ffmpeg.rs "cannot start")
      catch (e) { if (e?.code !== 'ffmpeg_missing') return { error: errText(e), unreadable: e?.code === 'no_media' || (e?.code === 'ffmpeg_failed' && !/cannot start/.test(errText(e))) }; }
    }
    try {
      if (typeof be.sidecar !== 'function') return { error: 'no ffprobe and no sidecar' };
      const r = await be.sidecar(probeRequest(path));
      return r?.result?.media ? { media: r.result.media } : { error: String(r?.error || 'no result').split('\n')[0] };
    } catch (e) { return { error: errText(e) }; }
  }

  /** The open dialog's answer for the video open now ({video, rows: {pathKey: value}}): Revert opens it the same way. */
  #picked = null;
  /** paw-hci9m: the open dialog, one row per file beside the video (project-logic.js openRows / pickRow). rows' values are
   *  the answer. -> true (Open) | false (canceled) */
  async #askFiles(rows, video) {
    const opts = [
      { value: 'edit', label: 'Edit', tip: 'Load as the points of its axis' },
      { value: 'reference', label: 'Reference', tip: 'Draw as a read-only line to compare with' },
      { value: 'ignore', label: 'Ignore', tip: 'Leave this file out' },
    ];
    const r = await this.app.choose({
      title: `Scripts beside ${L.fileName(video)}`,
      message: 'Edit loads a file as the points you work on. Reference draws it as a read-only line to compare with. Each axis takes one Edit file.',
      rows: rows.map((f) => ({ label: L.fileName(f.path), note: `${f.axis} · ${this.originOf(f.parsed.raw)}`, options: opts, get value() { return f.value; }, set value(v) { f.value = v; } })),
      onpick: (_, i, v) => L.pickRow(rows, i, v),
      choices: [{ id: 'open', label: 'Open', kind: 'primary' }, { id: 'cancel', label: 'Cancel' }],
    });
    return r === 'open';
  }

  /** The scripts beside a video a library project was written without (it was added hidden): the same question a first open asks
   *  (Edit / Reference / Ignore, unless every file is Pawscript's own), its answer put into d. -> the files loaded as Edit
   *  ({} none), or null when the question was canceled (nothing opens). */
  async #decideBeside(d, disc, video) {
    const b = await L.besideFiles(this.app.backend, disc, video);
    if (!b.files.length) return {};
    const rows = L.openRows(b.files);
    if (!rows.every((r) => r.value === 'edit') && !(await this.#askFiles(rows, video))) return null;
    const found = Object.fromEntries(rows.filter((r) => r.value === 'edit').map((r) => [r.axis, r]));
    const n = L.buildOpenDoc({ media: d.media, found, refs: rows.filter((r) => r.value === 'reference'), project: d.project });
    Object.assign(d, { axes: { ...d.axes, ...n.axes }, files: { ...d.files, ...n.files }, ghosts: [...d.ghosts, ...n.ghosts], bookmarks: n.bookmarks.length ? n.bookmarks : d.bookmarks, project: n.project });
    return found;
  }

  /** What Pawscript last wrote to or loaded from each funscript beside the document: pathKey -> {path, sha}. Kept in the project
   *  ('scriptFiles'), so "changed outside" means changed since then, never "the project is ahead of its funscript". */
  #known = {};
  #undecided = false;   // written hidden (a Stash scene added to the library): the scripts beside the video were never offered; the first real open asks (#decideBeside)
  /** found: discover().found; stored: the project's scriptFiles block. A file it has no sha for (an older project) is taken as
   *  known now. -> the files changed outside since. Each file is known as it is now: a change is raised once (paw-hci9m: the
   *  stale sha raised it again at every open). A stored file not in found (a free name it saved to, paw-hci9m) stays known. */
  #knowFiles(found, stored = null) {
    const was = storedShas(stored);
    const changed = [];
    for (const [axis, f] of Object.entries(found || {})) {
      const k = L.pathKey(f.path), sha = was[k]?.sha;
      if (sha && sha !== f.sha256) changed.push({ ...f, axis });
      this.#known[k] = { path: f.path, sha: f.sha256 };
    }
    for (const [k, x] of Object.entries(was)) this.#known[k] ??= x;
    return changed;
  }
  #knowWritten(path, sha) { if (path && sha) this.#known[L.pathKey(path)] = { path, sha }; }
  /** A multi-axis stroke file's other axes, less the ones that have points here or come from a file of their own (L.takeEmbedded). */
  #embeddedIn(parsed, own = []) { return L.takeEmbedded(parsed, (a) => own.includes(a) || scriptOf(this.app, a).length > 0); }
  /** The toast's "Load the file": the files on disk become the axes, one undo step, a checkpoint first. */
  async #takeFiles(list) {
    const app = this.app, names = list.map((f) => L.fileName(f.path)).join(', ');
    await this.checkpoint(`Before loading ${names}`);
    const d = app.doc, st = list.find((f) => f.axis === 'stroke'), em = st && this.#embeddedIn(st.parsed, list.map((f) => f.axis));
    app.transact(`Load ${names}`, () => { d.axes = { ...d.axes, ...em?.axes, ...Object.fromEntries(list.map((f) => [f.axis, f.parsed.script])) }; });
    d.files = { ...d.files, ...L.filesFrom(Object.fromEntries(list.map((f) => [f.axis, f === st ? { ...f, parsed: { ...f.parsed, meta: em.meta } } : f])), d) };
    for (const f of list) { this.#knowWritten(f.path, f.sha256); this.#shas[L.pathKey(f.path)] = f.sha256; }
    d.project = L.withOpened(d.project, list);   // the loaded points are the as-opened copy now (provenance's imported)
    d.ghosts = d.ghosts.filter((g) => !(g.source?.compare && list.some((f) => L.pathKey(f.path) === L.pathKey(g.source.path))));
    app.toast(`Loaded ${names}`, 'ok');
  }

  /** paw-49la: files on disk [{path, script, axis, sha256?}] as compare ghosts (project-logic.js compareGhost), one row per
   *  file: an earlier row of the same file keeps its id, eye, diff and color (paw-hci9m) and takes the file's points and sha. */
  #compare(list) {
    const d = this.app.doc;
    let g = d.ghosts;
    for (const f of list) g = L.addRef(g, L.compareGhost(f.path, f.script, f.axis, 'disk', { color: null, sha256: f.sha256 }));
    d.ghosts = g;
  }

  /** app.load + session state. notes: parse repairs etc. -> one toast. Waits for a write in flight first: its last
   *  step (the blocks' files: tracking's runs) reads the stores this load replaces, and would write B's runs into
   *  A's place (paw-xn04). */
  async #load(d, shas, notes = [], ctx = {}) {
    await this.#q;
    // paw-tghb8: a library project (or one bound for the library) has no save target beside the video; its files there are
    // still read (the open question, "changed outside")
    const root = await this.#libraryRoot();
    if (ctx.lib || (d.project?.path && isLibraryPath(d.project.path, root))) d.files = Object.fromEntries(Object.entries(d.files || {}).map(([a, f]) => [a, f && { ...f, path: null }]));
    this.#lib = ctx.lib || null;
    this.#gen++;
    this.#known = {};
    this.#undecided = !!ctx.undecided;
    this.#picked = null;
    this.#fpPath = null;
    this.app.load(d);
    this.app.loadBlocks?.(d.project?.extra || {}, ctx);
    if ((d.project?.meta?.migratedFrom ?? 5) < 5) L.bakeLive(this.app, cleanMicroOpts(this.app.settings), d);   // a file of this version has null, and null < 5
    this.#shas = shas;
    this.#snapKey = null;
    this.#session = newSession();
    this.#sessions = new Set([this.#session]);
    this.#persisted = null;
    this.#lastText = this.#opened = this.#hist = this.#docs = null;
    this.checkpoints = [];
    this.published = this.commitDraft = null;
    this.#wrote = this.#snapped = false;
    this.writeError = this.keptIn = this.readOnly = '';
    // paw-49la: the failure toasts were about what this replaces (writeError, which a good write clears them by, is gone)
    this.#told = false;
    for (const id of this.#failToasts.splice(0)) if (id != null) this.app.dismiss?.(id);
    this.#copyKey = null;
    this.#lockAt = 0;
    this.#settleUntil = Date.now() + 1500;
    this.#runIds = runIdsOf(this.app.doc.ghosts);
    const media = this.app.mediaMs, end = this.app.scriptEndMs;
    if (media && end > media + 500) notes = [...notes, `The script runs ${((end - media) / 1000).toFixed(1)} s past the end of the video (the timeline shows all of it)`];
    if (notes.length) this.app.toast(notes.join('\n'), 'info', { timeout: 8000 });
  }

  /** reverting: Revert's own open (it holds busy until this takes over). video: the video it was looked up by (#projectOf):
   *  a library project whose recorded video is gone takes it (found by oshash and q1: the same file, renamed or moved). */
  async openProject(path, { force = false, restore = null, reverting = false, video = null } = {}) {
    this.app.usage?.note('project:open', { file: L.fileName(path), kind: 'project' });   // the file name only, never the folder
    const app = this.app, be = app.backend;
    if (this.busy && !(reverting && this.busy === 'revert')) { app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    // one project, one tab, whichever way it is opened (its video, the library, a tab from the last start): two would each write
    // over the other's edits. The tab that has it shows
    const other = app.tabs?.appFor?.(path, app);
    if (other) return app.tabs.show(other.tabId);
    this.opening = path;
    if (!force && !(await this.#leave())) { this.opening = null; return false; }   // paw-f4i2: work kept nowhere stays open
    this.busy = 'open';
    try {
      let file;
      try { file = await L.readMaybe(be, path); } catch (e) { app.toast(`Could not read ${L.fileName(path)}: ${errText(e)}`, 'error'); return false; }
      if (!file) { app.toast(`${L.fileName(path)} is missing or empty`, 'error'); return false; }
      const warnings = [];
      let pd;
      try { pd = parseProject(file.text, { lenient: true, warnings }); }
      catch (e) {
        const hist = (await this.#exists(L.joinPath(historyDir(path), 'index.json'))) && !/update Pawscript/.test(errText(e)) ? `\nKeep a copy of it, then copy the newest .pawproj from ${L.fileName(historyDir(path))} over it` : '';
        app.toast(`${L.fileName(path)} is not a usable project: ${(e.errors || []).slice(0, 3).map((x) => `${x.path}: ${x.message}`).join('; ') || errText(e)}${hist}`, 'error', { timeout: 0 });
        return false;
      }
      const notes = warnings.map((w) => `${L.fileName(path)}: ${w}`);
      if (!(await this.#mayConnect(path, pd))) return false;
      let moved = null;
      const was = pd.media?.path || path;   // the video the record was written beside, before a relink or the copy's own

      if (pd.media?.path) {
        // the video beside the project (its saved relative path) wins: a copied project folder edits its own copy. paw-49la: when
        // it is the same video (its saved fingerprint), never another download of the same name
        const rel = pd.media.relativePath && L.joinPath(L.dirName(path), pd.media.relativePath);
        const beside = rel && L.pathKey(rel) !== L.pathKey(pd.media.path) && (await this.#exists(rel));
        const other = beside && !(await this.#sameVideo(rel, pd.media.hash));
        if (beside && !other) {
          if (await this.#exists(pd.media.path)) notes.push(`Using the video beside the project (${rel}), not ${pd.media.path}`);
          pd.media = { ...pd.media, path: rel };
        } else if (!(await this.#exists(pd.media.path))) {
          const lib = isLibraryPath(path, await this.#libraryRoot());
          const own = lib && !video ? await this.#fromPack(path, pd.media) : null;
          moved = (video && lib ? video : null) || own || (await this.#relink(pd.media, [L.dirName(path), L.dirName(pd.media.path)]));
          if (moved) { notes.push(own ? `${pd.media.path} is gone, so the copy in the library plays instead` : `Video found at ${moved} (same file, moved)`); pd.media = { ...pd.media, path: moved }; }
          // the video pane says it is missing and has the Locate button (Hud.svelte); here only what it cannot know
          else if (other) notes.push(`${L.fileName(rel)} beside the project is another video, so it is not used`);
          if (moved) this.app.settings.set('recent', removeRecent(this.recent, was));   // the video's own entry, from before it had a project: a second card of this one, marked missing
        }
      }
      const base = pd.media?.path || path;
      const sf = besideBase(pd.extra?.scriptFiles, was, base), offer = await (restore || L.findCandidate(be, { projectPath: path }));
      // newer work kept in app data: its record picks the files beside the video
      const rsf = offer ? besideBase(offer.pd.extra?.scriptFiles, offer.pd.media?.path || was, base) ?? sf : sf;
      for (const x of offer ? [pd, offer.pd] : [pd]) x.ghosts = await refsBeside(x.ghosts, x.media?.path && x !== pd ? x.media.path : was, base, (p) => this.#exists(p));
      const { disc, from, mine, notes: own } = await this.#ownDiscover(base, rsf, offer?.pd || pd);
      notes.push(...own);
      // paw-hci9m: a funscript it wrote that discover does not pick (a free name beside a reference) is known by its recorded sha
      const shas = { ...Object.fromEntries(Object.entries(storedShas(rsf)).map(([k, x]) => [k, x.sha])), ...L.shasFrom(mine.found), [L.pathKey(path)]: file.sha256 };

      // newer work kept in app data (an older version's autosave, a write that failed): it opens, no question; the file as
      // it was becomes a checkpoint at the first write
      if (offer) {
        const d = L.appDocFrom(offer.pd, { path });
        d.media = pd.media || d.media;
        if (!(await this.#applyRestore(d, offer.cand, disc, shas, notes, offer.taken ? path : null, rsf, from))) return false;
        this.#resume(path, offer.pd);   // paw-abi2: at once (its tab shows from the load on), not after the reads below
        // paw-49la: the other window's newer version is kept for good, never pruned with the automatic entries
        this.#opened = offer.taken ? { text: file.text, path, label: TAKEN_LABEL, keep: true } : pd.meta?.migratedFrom ? asOlder(file.text, path) : { text: file.text, path, label: 'As opened, before the work kept in app data' };
        this.#knowFiles(mine.found, rsf);
        this.#lastText = file.text;
        // its history and published version as the file records them (the snapshot has neither): the next write keeps them;
        // not its undo stack, which belongs to the file's state, not the snapshot's
        await this.#loadHistory(path, file.sha256, { undo: false });
        this.published = this.#publishedFrom(pd.extra?.published, mine.found, sf);
        await this.checkLock();
        this.#touchRecent(path, 'project');
        return true;
      }
      const d = L.appDocFrom(pd, { path });
      d.ghosts = await L.rehydrateGhosts(be, d.ghosts);
      const found = mine.found;
      d.files = mine.files;
      // written hidden: the scripts beside the video are asked about now, as the first open of a video asks
      const decided = sf?.undecided && pd.media?.path ? await this.#decideBeside(d, disc, pd.media.path) : {};
      if (!decided) return false;
      Object.assign(shas, L.shasFrom(decided));
      await this.#load(d, shas, notes);
      if (sf?.undecided) this.#knowFiles(decided);
      this.#resume(path, pd);   // paw-abi2: at once (app.load showed its tab), not after the history and lock reads below
      // a funscript beside it changed by another tool since Pawscript last wrote (or loaded) it: the project stays, the file is a
      // ghost to compare, one quiet toast offers it (paw-kdck); the project merely ahead of its own funscript is nothing
      // paw-hci9m: a file whose compare ghost already holds it (the same sha) was raised before: nothing again
      // a file the owner keeps as a reference is someone else's: its changes are the reference's, never "changed outside"
      const seen = new Set(app.doc.ghosts.filter((g) => g.source?.compare && g.source.sha256).map((g) => L.pathKey(g.source.path) + '|' + g.source.sha256));
      const outside = this.#knowFiles(found, sf).filter((f) => !seen.has(L.pathKey(f.path) + '|' + f.sha256));
      if (outside.length) {
        this.#compare(outside.map((f) => ({ path: f.path, script: f.parsed.script, axis: f.axis, sha256: f.sha256 })));
        app.toast(`${outside.map((f) => L.fileName(f.path)).join(', ')} changed outside Pawscript since it last wrote ${outside.length === 1 ? 'it' : 'them'}: shown as a ghost to compare`, 'info',
          { timeout: 12000, action: { label: outside.length === 1 ? 'Load the file' : 'Load the files', run: () => this.#takeFiles(outside) } });
      }
      this.#opened = pd.meta?.migratedFrom ? asOlder(file.text, path) : { text: file.text, path, label: 'As opened' };
      this.#lastText = file.text;
      await this.#loadHistory(path, file.sha256);
      this.published = this.#publishedFrom(pd.extra?.published, found, sf);
      if (moved) app.history.markDirty();   // the video's new place is written at the next tick
      if (sf?.undecided) app.history.markDirty();   // the answer to the question is written: the next open does not ask again
      if (outside.length) app.history.markDirty();   // paw-hci9m: the project records the compare row and the file's sha, so the next open says nothing
      await this.checkLock();
      this.#touchRecent(path, 'project');
      return true;
    } catch (e) {
      app.toast(`Could not open ${L.fileName(path)}: ${errText(e)}`, 'error');
      return false;
    } finally { this.busy = ''; this.opening = null; }
  }

  /** Looking at a path on another computer makes Windows sign in there, so a project not opened here before asks first when it names one
   *  (its own computer, and one a recent file is on, are known). -> open it */
  async #mayConnect(path, pd) {
    const r = this.recent, known = new Set([path, ...r.flatMap((e) => [e.path, e.video])].map(L.hostOf)), rel = pd.media?.relativePath, x = pd.extra || {};
    const named = [pd.media?.path, x.exportDir, rel && L.joinPath(L.dirName(path), rel), ...pd.ghosts.map((g) => g.source?.path),
      ...[x.scriptFiles?.files, x.publishedEarlier, x.beans].flatMap((l) => (Array.isArray(l) ? l : [])).flatMap((f) => [f?.path, f?.from])];
    const hosts = [...new Set(named.map(L.hostOf))].filter((h) => h && !known.has(h));
    if (!hosts.length || r.some((e) => L.pathKey(e.path) === L.pathKey(path)) || isLibraryPath(path, await this.#libraryRoot())) return true;
    const placed = await this.#projectsDir().catch(() => null);   // where Pawscript puts a project itself
    if (placed && L.pathKey(path).startsWith(L.pathKey(placed) + '/')) return true;
    return this.app.confirm({ title: `Connect to ${hosts.join(', ')}?`, message: `${L.fileName(path)} names files on another computer. ${onLinux() ? 'Your system' : 'Windows'} signs in there to look for them.`,
      detail: 'Cancel if you do not know this address.', ok: 'Connect' });
  }

  /** At launch (paw-bztd): the document that was open when the app last quit opens again, where it was; not when its last
   *  start-up reopen never came back (paw-a82t, open-guard.js: it crashed the renderer). -> bool */
  async reopenLast() {
    const p = this.#store().last;
    if (!p || this.busy || this.hasDoc || !(await this.#exists(p))) return false;
    return reopenGuarded(this.app, p, (x) => this.openPaths([x]));
  }
  /** The project page: restore one autosave by id, without the question (a card is the answer). -> bool */
  async restoreAutosave(id) {
    const app = this.app, be = app.backend;
    if (this.busy || typeof be.autosaveList !== 'function') return false;
    const cand = (await be.autosaveList().catch(() => [])).find((c) => c.id === id && c.snapshots?.length);
    if (!cand) { app.toast('That autosave is gone', 'warn'); return false; }
    let s;
    try { s = L.parseAutosave(await be.readText(cand.snapshots[0].path)); }
    catch (e) { app.toast(`The autosave of ${cand.title || 'a document'} could not be read: ${errText(e)}`, 'warn'); return false; }
    if (!(await this.#leave())) return false;
    return this.#restoreCand(cand, s);
  }
  /** The project page: drop one autosave, after an explicit confirmation (never automatic). unsaved false: a saved project's recovered changes. -> bool */
  async discardAutosave(id, title = '', unsaved = true) {
    const name = title || 'This document';
    const ok = await this.app.confirm({ ...(unsaved ? { title: 'Discard unsaved work?', message: `${name} was never saved: its autosave is the only copy of that work.` }
      : { title: 'Discard recovered changes?', message: `${name} keeps its last saved state. The recovered changes are deleted.` }), ok: 'Discard', danger: true, help: unsaved ? 'messages#d/discard-unsaved-work' : 'messages#d/discard-recovered-changes' });
    if (!ok) return false;
    await quiet(this.app.backend.autosaveClear(id));
    return true;
  }
  /** more.taken: the other window let go of a project it changed (#reopenTaken) */
  async #restoreCand(cand, s, more = {}) {
    const be = this.app.backend, restore = { cand, pd: s.pd, base: s.base, lib: s.lib, ...more };
    const exists = (p) => Promise.resolve(be.exists(p)).catch(() => false);
    if (cand.project_path && (await exists(cand.project_path))) return this.openProject(cand.project_path, { force: true, restore });
    if (!cand.project_path && s.base) {
      const video = s.pd.media?.path && L.pathKey(s.pd.media.path) === L.pathKey(s.base) ? s.base : null;
      return this.#openAt({ base: s.base, video, force: true, restore });
    }
    // project file gone, or a document that never had a file: restore as is (Save recreates the project)
    await this.#applyRestore(L.appDocFrom(s.pd, { path: cand.project_path || null }), cand, null, {}, []);
    return true;
  }

  /** paw-tghb8: a library project whose video is gone (removed after Publish, or its download freed): the copy in its
   *  media\ when there is one, else the video entry unpacked from the .paw source.json records; a freed download whose
   *  .paw can't be read here offers Download again. -> the video's path, or null */
  async #fromPack(path, media) {
    const app = this.app, be = app.backend, folder = L.dirName(path), entry = L.fileName(media.path), dir = L.joinPath(folder, 'media'), to = L.joinPath(dir, entry);
    if (await this.#exists(to)) return to;
    let source = null;
    try { source = readSource(await be.readText(L.joinPath(folder, SOURCE_FILE))); } catch { return null; }
    // only a video he removed, or a freed download: an original merely moved is relinked, never unpacked over
    if (!source?.removed && !source?.video?.downloaded) return null;
    const pack = source?.pack?.path;
    if (pack && typeof be.packUnpack === 'function' && (await this.#exists(pack))) {
      let job = null;
      const task = app.task?.(`Unpack ${entry} from ${L.fileName(pack)}`, { cancel: () => job?.cancel() });
      try {
        job = be.packUnpack(pack, dir, { only: [entry], onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
        await job.promise;
        return to;
      } catch (e) {
        if (e?.code === 'canceled') app.toast(`Unpack canceled. Open the project again to unpack ${entry}`, 'info');
        else app.toast(`Couldn't unpack ${entry} from ${L.fileName(pack)}: ${errText(e)}`, 'error', { timeout: 0 });
        return null;
      } finally { task?.end(); }
    }
    if (source?.video?.kind === 'stash' && source.video.downloaded) {
      const again = async () => { if ((await downloadScene(app, source, to)) && this.path === path) { await this.flush(); await this.openProject(path, { force: true }); } };
      app.toast(`${entry} was freed from the library${pack ? `, and ${L.fileName(pack)} can't be read from this PC` : ''}`, 'warn', { timeout: 0, action: { label: 'Download again', run: again } });
    }
    return null;
  }
  /** Is the file at p the video of this saved fingerprint? Yes when that cannot be told (no 'q1' fingerprint, none taken). */
  async #sameVideo(p, hash) {
    const be = this.app.backend;
    if (hash?.algo !== 'q1' || !hash.value || typeof be.fileFingerprint !== 'function') return true;
    try { return (await be.fileFingerprint(p))?.fingerprint === hash.value; } catch { return true; }
  }
  /** A moved video: files with the saved fingerprint (file_fingerprint, 'q1') under the given folders, same name first. */
  async #relink(media, dirs) {
    const be = this.app.backend;
    if (typeof be.relinkSearch !== 'function' || media?.hash?.algo !== 'q1' || !media.hash.value) return null;
    const want = L.fileName(media.path).toLowerCase();
    for (const dir of [...new Set(dirs.filter(Boolean))]) {
      let list = [];
      try { list = (await be.relinkSearch(dir, media.hash.value, { maxDepth: 3 })) || []; } catch { continue; }
      if (list.length) return list.find((p) => L.fileName(p).toLowerCase() === want) || list[0];
    }
    return null;
  }

  // ---------- import ----------
  async importDialog() {
    const p = await this.app.backend.openDialog({ title: 'Import funscript', multiple: true, filters: [{ name: 'Funscript', extensions: ['funscript'] }] });
    const list = [].concat(p || []);
    if (!list.length) return false;
    if (!this.hasDoc) return this.openPaths(list);
    for (const f of list) await this.importFile(f);
    return true;
  }

  /** Load a funscript into its axis (from the file name; asks if that axis has points) or as a reference ghost. as: 'axis'|'ghost' skips the question.
   *  compare: the ghost is the file shown to compare (#compare), never the project's reference. */
  async importFile(path, { as = null, compare = false } = {}) {
    const app = this.app, d = app.doc;
    let file, parsed;
    try { file = await L.readMaybe(app.backend, path); if (!file) throw new Error('missing or empty'); parsed = parseFunscript(file.text); }
    catch (e) { app.toast(`Can't import ${L.fileName(path)}: ${errText(e)}`, 'error'); return false; }
    const axis = parseAxisFile(path, this.base)?.axis || 'stroke', cur = scriptOf(app, axis);   // what plays: a script made only of tracks counts too
    const how = as || (cur.length ? await app.choose({
      title: `Import ${L.fileName(path)}`, message: `The ${axis} axis already has ${plural(cur.length, 'point')}.`,
      choices: [{ id: 'axis', label: `Replace ${axis}`, kind: 'danger' }, { id: 'ghost', label: 'Add as reference ghost', kind: 'primary' }, { id: 'cancel', label: 'Cancel' }],
    }) : 'axis');
    const em = how === 'axis' && axis === 'stroke' ? this.#embeddedIn(parsed) : null, more = Object.keys(em?.axes || {});   // a multi-axis file's other axes come along, as at an open
    if (how === 'ghost' && compare) this.#compare([{ path, script: parsed.script, axis, sha256: file.sha256 }]);
    else if (how === 'ghost') {
      d.ghosts = L.addRef(d.ghosts, L.refGhost(path, parsed.script, true, axis, 'ref', null, authorOf(parsed.raw)), { keep: ['diff', 'color'] });   // the same file again: its row, shown
      app.history.markDirty();   // here: the change watcher takes the first 1.5 s after an open for the load itself
    }
    else if (how === 'axis') {
      app.transact(`Import ${L.fileName(path)}`, () => {
        d.axes = { ...d.axes, ...em?.axes, [axis]: parsed.script };
        if (axis === 'stroke' && !d.bookmarks.length && parsed.meta.bookmarks.length) d.bookmarks = parsed.meta.bookmarks;
      });
      app.setActiveAxis(axis);
      // importing the very file a save writes to: keep its unknown keys, and replacing it needs no confirmation
      const target = d.files[axis]?.path || (this.base ? axisPath(this.base, axis) : null);
      if (target && L.pathKey(target) === L.pathKey(path)) {
        d.files = { ...d.files, [axis]: L.filesFrom({ [axis]: { path, parsed: em ? { ...parsed, meta: em.meta } : parsed } }, axis === 'stroke' ? d : null)[axis] };
        this.#shas[L.pathKey(path)] = file.sha256;
        this.#knowWritten(path, file.sha256);
      }
    } else return false;
    app.toast(`Imported ${L.fileName(path)} ${how === 'ghost' ? 'as a reference ghost' : 'into ' + [axis, ...more].join(', ')}${parsed.notes.length ? ': ' + parsed.notes.join('; ') : ''}\n${this.originOf(parsed.raw)}`, 'ok');
    return true;
  }

  // ---------- save ----------
  /** Ctrl+S during an open / save / export: said out loud, never a silent no-op. */
  #busyNotSaved() {
    if (!this.busy) return false;
    this.app.toast(`Not saved: still busy (${this.busy}), save again when it finishes`, 'warn');
    return true;
  }

  /** Save: the .pawproj (if there is one) and every non-empty axis as its sibling funscript. opts.funscriptsOnly skips the project.
   *  A video without a project gets one beside it (<video stem>.pawproj, no dialog) unless that name is taken. */
  async save({ funscriptsOnly = false, scripts = true } = {}) {
    const app = this.app, d = app.doc;
    if (this.#busyNotSaved()) return false;
    // paw-49la: the project and its funscripts are the other window's to write (Save project as… another name is not)
    if (this.readOnly) { app.toast(`Not saved: ${L.fileName(this.path)} is ${this.readOnly}`, 'warn'); return false; }
    if (!this.path && !funscriptsOnly && d.media?.path) {
      const beside = L.stem(d.media.path) + '.pawproj';
      return (await this.#exists(beside)) ? this.saveAs() : this.#saveTo(beside);
    }
    const projectPath = funscriptsOnly ? null : this.path, base = this.base;
    if (!base) {
      if (this.hasDoc) return this.saveAs();
      app.toast('Nothing to save', 'quiet');
      return false;
    }
    // loops, scenes, tracker runs ... only fit in a .pawproj: a session without one gets one
    const lost = projectPath ? [] : L.projectOnlyData(d);
    if (lost.length && !funscriptsOnly) return this.saveAs();
    this.busy = 'save';
    try {
      await this.#q;   // a continuous write in flight finishes first (the same files)
      if (scripts || !projectPath) await this.#followVideo();
      if (projectPath) await this.#fingerprint();   // before the refs: its media change is no edit made while saving
      const refs = this.#refs(), kept = this.#persistState();
      // the funscripts get the final; the .pawproj keeps the layers. scripts false (Save As, stage 2): only Publish writes them
      const all = scripts || !projectPath ? L.saveItems({ axes: finalAxes(app), bookmarks: d.bookmarks, files: d.files, prov: this.#prov(projectPath) }, base) : { items: [], empty: [], skipped: [] };
      const moved = this.#toFree(all.items), { items, empty, skipped } = all;
      let picked = null;
      const ask = async (c) => { picked = { choice: await this.#askConflicts(c), conflicts: c }; return picked.choice; };
      const res = await L.writeFiles({ backend: this.be, items, shas: this.#shas, ask, keep: app.settings.get('backup.keep') });
      if (res.canceled) {
        if (picked?.choice === 'reload' || picked?.choice === 'ghost') { this.busy = ''; await this.#onConflictChoice(picked); }
        else app.toast('Save canceled', 'quiet');
        return false;
      }
      this.#recordWritten(res.written, refs);
      if (res.failed) { this.#reportFailure('Save', res); return false; }
      // the project after its funscripts: it records what was just written to them (scriptFiles), so the next open knows them
      let undo, ghostIds;
      if (projectPath) {
        undo = this.#undoJson();   // paw-zrru: with the text below
        ghostIds = new Set((d.ghosts || []).map((g) => g.id));
        const text = this.#text(app.saveBlocks?.(), projectPath);
        await this.#blocksSaving(projectPath, this.#gen);   // paw-abi2
        const pr = await L.writeFiles({ backend: this.be, items: [{ axis: null, path: projectPath, unchanged: false, text }], shas: this.#shas, ask: async () => 'replace', keep: app.settings.get('backup.keep') });
        res.written.push(...pr.written); res.backups.push(...pr.backups);
        if (pr.failed) { res.failed = pr.failed; this.#reportFailure('Save', res); return false; }
      }
      // files features keep beside the project (tracking: <stem>.pawruns); a failure keeps the document dirty
      const beside = projectPath ? (await app.blocksSaved?.(projectPath, { keep: ghostIds })) || [] : [];
      const proj = res.written.find((w) => !w.axis);
      if (proj) { this.#lastText = proj.text; this.#wrote = true; await this.#writeUndo(projectPath, undo).catch((e) => console.warn('[project] undo history not written:', e)); }

      const notes = [];
      for (const p of empty) notes.push(`${L.fileName(p)} left unchanged (its axis is empty)`);
      notes.push(...moved);
      if (skipped.length) notes.push(`Not saved (no file name): ${skipped.join(', ')}`);
      if (!projectPath && !scriptOf(app, 'stroke').length && d.bookmarks.length) notes.push('Bookmarks are kept in the stroke file, which is empty: use Save As for a project');
      // funscripts written but project-only data is not on disk: the document stays dirty and its autosaves stay
      if (lost.length) notes.push(`Not saved: ${lost.join(', ')} need a project. Use Save As… (your changes stay unsaved and autosaved)`);
      else if (beside.length) { this.#settle(refs, kept, false); notes.push(`Not saved: ${beside.join('; ')} (your changes stay unsaved and autosaved)`); }
      else if (this.#settle(refs, kept)) {
        this.#writeOk();   // Save project as… out of a folder that refused
        await this.#clearAutosaves();
        this.#noteRecent();
        quiet(this.#thumb());
      } else notes.push('Edits made while saving are not saved yet');
      const n = res.written.length;
      app.usage?.note('project:save', { files: n, project: !!projectPath, notes: notes.length });
      app.toast((n ? `Saved ${plural(n, 'file')}` : 'Saved (files already up to date)') +
        (res.backups.length ? `. Originals kept as ${res.backups.map(L.fileName).join(', ')}` : '') + (notes.length ? '\n' + notes.join('\n') : ''), notes.length ? 'warn' : 'ok');
      return true;
    } catch (e) {
      app.toast(`Save failed: ${errText(e)}`, 'error', { timeout: 0 });
      return false;
    } finally { this.busy = ''; }
  }

  /** paw-hci9m: items aimed at a file held as a reference go to the next free name beside it (project-logic.js freeFor), so
   *  they never reach the guard (this.be). Changes items in place. -> Save's notes */
  #toFree(items) {
    const d = this.app.doc, held = L.heldPaths(d.ghosts);
    return L.overReference(items, d.ghosts).map((it) => {
      const was = it.path;
      it.path = this.#freeOf(was, it.axis, held);
      return `${L.fileName(was)} is this project's reference script, so the ${it.axis} axis was saved to ${L.fileName(it.path)}`;
    });
  }
  /** Where a write aimed at `path` goes: itself, or the next free name beside it when it is held as a reference (freeFor).
   *  The export dialog's names and #toFree both take it, so the dialog names the file the write makes. */
  #freeOf(path, axis, held = L.heldPaths(this.app.doc.ghosts)) { return held.has(L.pathKey(path)) ? L.freeFor(path, held, axis) : path; }
  /** The video has another name or folder than the scripts were written under (renamed, located elsewhere, replaced): from here on they are
   *  written beside it under its name, where a player looks. The old files stay. One renamed with the video is still the project's own. */
  async #followVideo() {
    const d = this.app.doc, video = d.media?.path, files = { ...d.files };
    let n = 0;
    for (const [axis, f] of Object.entries(files)) {
      const to = video && f?.path && axisName(axis) && !L.besideVideo(f.path, video) ? axisPath(video, axis) : null;
      if (!to || L.pathKey(to) === L.pathKey(f.path)) continue;
      const sha = this.#known[L.pathKey(f.path)]?.sha;
      if (sha && (await L.readMaybe(this.app.backend, to).catch(() => null))?.sha256 === sha) this.#shas[L.pathKey(to)] = sha;
      files[axis] = { ...f, path: to, foreign: false, backedUp: false, script: null };
      n++;
    }
    if (n) d.files = files;
  }
  /** What a written funscript says of where it came from (lib/finish.js provOf): the project's file name and, per axis, how and the section log. */
  #prov(projectPath) { return provOf(this.app, projectPath ? L.fileName(projectPath) : null); }
  /** "Written by Pawscript 0.1.0 on ... from this project" / "From OpenFunscripter, by X" / ... for a parsed file's raw. */
  originOf(raw) { return originText(readProvenance(raw), { project: this.path ? L.fileName(this.path) : null }); }

  /** What a write compares to know nothing changed while it ran: every undoable value (doc.svelte.js UNDOABLE: finish and roster
   *  too, paw-49la; bookmarks second, #recordWritten) and the video (a relink). */
  #refs() { const d = this.app.doc; return [d.axes, ...UNDOABLE.map((k) => d[k]), d.media]; }

  /** media.size + media.hash (file_fingerprint) in the project, so a moved video can be found again. Taken once per video
   *  path per opened document (paw-o2ij: every write, not only Ctrl+S), so a replaced or relinked video is fingerprinted anew. */
  #fpPath = null;
  async #fingerprint() {
    const d = this.app.doc, be = this.app.backend, m = d.media;
    if (!m?.path || this.#fpPath === m.path || typeof be.fileFingerprint !== 'function') return;
    this.#fpPath = m.path;
    try { const f = await be.fileFingerprint(m.path); if (f?.fingerprint && d.media === m && f.fingerprint !== m.hash?.value) d.media = { ...m, size: f.size ?? m.size ?? null, hash: { algo: 'q1', value: f.fingerprint } }; }
    catch { /* video gone or unreadable: written with the fingerprint it had */ }
  }
  #same(refs) { const now = this.#refs(); return refs.every((v, i) => v === now[i]); }
  /** paw-zrru: the project file now holds the state of refs / kept (taken when its write started). That is the saved position
   *  only when nothing changed since and all of it was written (all); else NO position is: an undo / redo made during the write
   *  back to the position saved before looked written (history dirty = top entry != saved entry), so nothing wrote it again
   *  and close / quit / parking a tab kept the older file. -> clean */
  #settle(refs, kept, all = true) {
    const clean = all && this.#same(refs) && this.#samePersist(kept);
    if (clean) this.app.history.markSaved(); else this.app.history.markDirty();
    return clean;
  }
  /** Changes that are not undo steps (a run finished, a channel pick) made while the save ran are not in what it wrote. */
  #samePersist(was) { const now = this.#persistState(); return now.json === was.json && sameRefs(now.ghosts, was.ghosts); }

  /** After a (partial) save: written axis files become ours, and their raw keeps the keys for the next save. */
  #recordWritten(written, [, bookmarks]) {
    const d = this.app.doc;
    let files = d.files;
    for (const it of written) {
      if (!it.axis) continue;
      this.#knowWritten(it.path, it.result?.sha256);
      const prev = files[it.axis];
      files = { ...files, [it.axis]: { ...prev, path: it.path, raw: it.raw, meta: prev?.meta, script: it.script,
        ...(axisName(it.axis) === 'stroke' ? { bookmarks } : {}), foreign: false, backedUp: true } };
    }
    if (files !== d.files) d.files = files;
  }

  #reportFailure(what, res) {
    const f = res.failed;
    const msg = `${what} failed at ${L.fileName(f.path)}: ${f.code === 'conflict' ? 'it changed on disk again, nothing was replaced' : f.error}.` +
      (res.written.length ? ` Written before the failure: ${res.written.map((w) => L.fileName(w.path)).join(', ')}.` : ' Nothing was written.') +
      (res.backups.length ? ` Originals kept as ${res.backups.map(L.fileName).join(', ')}.` : '') + ' Your changes are still open.';
    this.app.toast(msg, 'error', { timeout: 0 });
  }

  async #askConflicts(conflicts) {
    const names = conflicts.map((c) => L.fileName(c.path)).join(', ');
    // paw-hci9m: "Save as" never lands on a file held as a reference: the next free name, said on the button
    const alts = L.altTargets(conflicts, L.heldPaths(this.app.doc.ghosts)), held = [...alts].some(([c, p]) => p !== L.altPathOf(c.path, c.axis));
    const r = await this.app.choose({
      title: 'Replace files on disk?',
      message: `${names} ${conflicts.length === 1 ? 'is' : 'are'} not the version opened here (created or changed by something else since).`,
      detail: 'Replacing a file Pawscript did not write keeps the original as name.bak beside it.',
      choices: [{ id: 'replace', label: 'Replace', kind: 'danger' },
        ...(alts.size ? [{ id: 'alt', label: held ? `Save as ${[...alts.values()].map(L.fileName).join(', ')}` : 'Save as .pawscript.funscript' }] : []),
        ...(conflicts.some((c) => c.axis && !c.error) ? [{ id: 'ghost', label: 'Compare (show theirs as ghost)' }, { id: 'reload', label: 'Reload from disk…' }] : []),
        { id: 'cancel', label: 'Cancel', kind: 'primary' }],
    });
    return r || 'cancel';
  }
  /** Conflict answers that cancel the save: compare (the files on disk as reference ghosts) or reload (asks first). */
  async #onConflictChoice({ choice, conflicts }) {
    if (choice === 'reload') return this.revert();
    for (const c of conflicts) if (c.axis && !c.error) await this.importFile(c.path, { as: 'ghost', compare: true });
    this.app.toast('Save canceled: the files on disk are shown as ghosts', 'info');
  }

  /** A file picked to save a project into, open in another tab or window: refused, that one would write over it. -> bool */
  async #openElsewhere(p) {
    const be = this.app.backend, tab = this.app.tabs?.appFor?.(p, this.app);
    if (!tab && !(await lockHeld(be, L.joinPath(await this.#histDir(p), 'lock.json'), { ...(await lockOwner(be)), id: this.#lockId }))) return false;
    this.app.toast(`Not saved: ${L.fileName(p)} is open in another ${tab ? 'tab' : 'Pawscript window'}. Close it there first, or pick another name`, 'warn', { timeout: 10000 });
    return true;
  }
  /** Save as a .pawproj (picked with the save dialog; null = canceled). If the dialog cannot open: funscripts next to the video. */
  async saveAs() {
    const app = this.app;
    if (this.#busyNotSaved()) return false;
    const defaultPath = this.path || (this.base ? L.stem(this.base) + '.pawproj' : 'untitled.pawproj');
    let p;
    try { p = await app.backend.saveDialog({ title: 'Save project', defaultPath, filters: [{ name: 'Pawscript project', extensions: ['pawproj'] }] }); }
    catch (e) {
      if (!this.base) { app.toast(`The save dialog could not open (${errText(e)})`, 'error'); return false; }
      app.toast(`Save dialog failed (${errText(e)}), saving the funscripts next to the video`, 'warn');
      return this.save({ funscriptsOnly: true });
    }
    if (!p) return false;
    if (!/\.pawproj$/i.test(p)) p += '.pawproj';
    if (await this.#openElsewhere(p)) return false;
    // stage 2: Save As moves the project; only Publish writes the funscripts beside the video
    return this.#saveTo(p, { scripts: false });
  }
  /** Save as the project at p; on failure the document keeps its previous project path. */
  async #saveTo(p, opts = {}) {
    const d = this.app.doc, prev = d.project, from = this.#recentPath, ro = this.readOnly;
    // a read-only window saved under another name: a project of its own, written from here (its lock taken below)
    if (ro && L.pathKey(p) !== L.pathKey(this.path || '')) this.readOnly = '';
    d.project = { ...(prev || {}), path: p };
    if (!(await this.save(opts))) { if (d.project?.path === p) { d.project = prev; this.readOnly = ro; } return false; }
    if (prev?.path && L.pathKey(prev.path) !== L.pathKey(p)) await this.#unlock(prev.path);   // the file it was in is free again
    await this.checkLock();
    this.#moveLibrary(from, p);
    this.#touchRecent(p, 'project');
    return true;
  }

  /** paw-tghb8: File > Move to library, asked first. The .pawproj, its .pawruns and its history folder move into the library
   *  folder of its video; the video and the funscripts Publish wrote beside it stay, recorded as published earlier
   *  (extra.publishedEarlier), never as save targets. A failed step moves back what moved. -> bool
   *  batch (the setup's move, library-fold.js moveProjects): nothing is asked, the old files go to the Recycle Bin, and what came of it is
   *  returned in place of a toast -> {left} (moved) | {why} */
  async moveToLibrary({ batch = false } = {}) {
    const app = this.app, be = app.backend, from = this.path, video = app.doc.media?.path, root = await this.#libraryRoot();
    const no = (why, ...toast) => { if (batch) return { why }; app.toast(...toast); return false; };
    if (!from || !video || this.isLibrary) return batch ? { why: 'it has no video' } : false;
    if (!root) return no('there is no library folder', 'Not moved: this build of Pawscript has no library folder', 'error');
    if (this.busy) return no(`it is busy: ${this.busy}`, 'Busy: ' + this.busy, 'quiet');
    if (app.jobBusy?.()) return no('a track or another job is running on it', `Not moved: a track or another job is running on ${L.fileName(from)}`, 'warn');   // it is opened again after the move, which would end the job
    if (this.readOnly) return no(`it is ${this.readOnly}`, `Not moved: ${L.fileName(from)} is ${this.readOnly}`, 'warn');
    const name = L.fileName(from);
    if (!batch && !(await app.confirm({ title: 'Move to library?', message: `${name}, its runs and its history move into the library at ${root}. The video and the funscripts published beside it stay where they are.`, ok: 'Move', help: 'messages#m/move-to-library' }))) return false;
    await this.flush();
    if (app.doc.dirty) return no(`it could not be written first (${this.writeError || 'failed'})`, `Not moved: ${name} could not be written first (${this.writeError || 'failed'})`, 'error');
    let id;
    try { id = { oshash: await be.fileOshash(video), q1: (await be.fileFingerprint(video))?.fingerprint || null }; }
    catch (e) { return no('its video could not be read', `Not moved: couldn't read ${L.fileName(video)} to find its library folder: ${errText(e)}`, 'error'); }
    const place = await libraryPlace(be, root, id);
    if (place.taken) {
      const open = () => (app.tabs?.open ? app.tabs.open([place.taken]) : this.openProject(place.taken));
      return no('its video already has a project in the library', `This video already has a library project, ${L.fileName(place.taken)}`, 'warn', { timeout: 12000, action: { label: 'Open it', run: open } });
    }
    if (!place.folder) return no('its library folder holds the project of another video', `Not moved: the library folders for ${L.fileName(video)} already hold another video's project`, 'error');
    const pub = this.published, earlier = [];
    if (pub) for (const [axis, f] of Object.entries(app.doc.files || {})) if (f?.path && (await this.#exists(f.path))) earlier.push({ path: f.path, axis, version: pub.version });
    const to = L.joinPath(place.folder, name), runs = (p) => L.stem(p) + '.pawruns', pairs = [[from, to]];
    if (await this.#exists(runs(from))) pairs.push([runs(from), runs(to)]);
    const hist = await this.#histDir(from);
    this.busy = 'move to library';
    let left = [];
    try {
      await this.#unlock();
      if (await Promise.resolve(be.stat(hist)).then((s) => s?.exists).catch(() => false)) pairs.push([hist, historyDir(to)]);
      await be.makeDir(place.folder);
      left = await moveAll(be, pairs, () => writeSource(be, place.folder, { v: 1, oshash: id.oshash, project: name, video: { kind: 'local', path: video } }), batch);
    } catch (e) {
      this.busy = '';
      // the project or its runs moved and could not be moved back (a share gone meanwhile): the open document writes both here again
      if (!(await this.#exists(from)) || (pairs.some(([p]) => p === runs(from)) && !(await this.#exists(runs(from))))) { const tr = first(trackingMods, 'peekTracking')?.(app); if (tr) tr.runsDirty = true; app.history.markDirty(); }
      await this.checkLock();
      return no(errText(e), `Not moved to the library: ${errText(e)}`, 'error', { timeout: 0 });
    }
    const moved = batch ? { left } : false;   // batch: from here on it is moved, whatever the steps below say by themselves
    if (left.length && !batch) app.toast(`Moved ${name} into the library. ${leftText(left)}`, 'warn', { timeout: 0 });   // said now: the steps below may stop early
    // from here the document is the moved file: every write (the tick, unload, a retry) goes there and never recreates `from`
    this.#shas[L.pathKey(to)] = this.#shas[L.pathKey(from)];
    app.doc.project = { ...app.doc.project, path: to };
    movedKey(app, from, to);
    try { await movedRefs(be, (await (this.#dataDir ??= Promise.resolve(be.appPaths()))).data_dir, from, to); } catch (e) { console.warn('[project] references not moved:', e); }
    this.busy = '';
    // edits made while it moved (busy held the writes back): written into the moved file, so the reopen below keeps them.
    // Not written: flush said why and kept them in app data; the tick tries the moved file again
    if (app.doc.dirty) await this.flush();
    if (app.doc.dirty) {
      app.toast(`Moved ${name} into the library at ${to}. The changes made during the move are not written there yet`, 'warn', { timeout: 0, tip: to });
      await this.checkLock();
      return moved;
    }
    if (!(await this.openProject(to, { force: true }))) return moved;
    if (earlier.length) {
      app.doc.project = { ...app.doc.project, extra: { ...(app.doc.project?.extra || {}), publishedEarlier: earlier } };
      app.history.markDirty();
      await this.flush();
    }
    app.tabs?.note?.();
    if (batch) return moved;
    if (!left.length) app.toast(`Moved ${name} into the library`, 'ok', { tip: to });
    return true;
  }

  // ---------- export ----------
  /** File › Export funscripts: which axes, then where (export-where.js: next to the video, a chosen place, or a .paw pack).
   *  publishWhy: Publish could not write beside the video; the axes question is skipped (every axis, as is). */
  async exportDialog({ publishWhy = '' } = {}) {
    const app = this.app, d = app.doc;
    const fa = finalAxes(app), axes = Object.keys(fa).filter((a) => fa[a].length);   // paw-x7w7: live runs export like points
    if (!axes.length) { app.toast('Nothing to export: every axis is empty', 'warn'); return false; }
    // paw-v45s: "All, Device safe (250 u/s, light simplify)" was two choices in one button: the button names the preset, the line says what it does.
    // paw-5vp4: Device safe is built from the active device profile (the Device panel's), and the line names it
    const active = d.activeAxis, prof = activeProfile(app.settings), o = devicePreset(prof).default;
    const detail = `Device safe exports every axis for the ${prof.name} profile: speed capped at ${o.speedCap} pos/s${o.minGapMs ? `, points at least ${o.minGapMs} ms apart` : ''}${o.range ? `, the range remapped to ${o.range[0]}-${o.range[1]}` : ''} and a light simplify.`;
    const video = d.media?.path || null;
    // one dialog (paw-j5tlo): what to export, With video, then where. A row value's plan: the axes it writes, the files beside the video
    // (a file held as a reference goes to its free name, #freeOf), and why With video is off for it (a pack holds every axis, with no device profile)
    const listOf = (what) => (what === 'active' ? [active] : axes);
    const forRow = (what) => {
      const list = listOf(what);
      const ids = list.filter(axisName), plain = ids.map((a) => axisPath(video || this.base || 'untitled.mp4', a)), paths = plain.map((p, i) => this.#freeOf(p, axisName(ids[i])));
      const files = paths.map(L.fileName), moved = plain.flatMap((p, i) => (p === paths[i] ? [] : [`${L.fileName(p)} is a reference, so this writes ${files[i]}.`]));
      return { files, next: video && axisName(list[0]) ? axisPath(video, list[0]) : null, note: moved.join('\n'), detail: what === 'safe' ? detail : '',
        noPack: what === 'all' ? '' : what === 'safe' ? 'A pack never applies a device profile, so With video is off for Device safe.' : `A pack holds every axis, so With video is off for Only ${active}.` };
    };
    const rows = publishWhy ? null : [{ label: 'Export', value: 'all', options: [
      { value: 'all', label: 'As is', tip: 'Every axis exactly as the editor plays it' },
      ...(axes.length > 1 && axes.includes(active) ? [{ value: 'active', label: `Only ${active}`, tip: 'The active axis alone; With video is off' }] : []),
      { value: 'safe', label: 'Device safe', tip: 'Speed, spacing and range fit the device profile' }] }];
    const to = await askWhere(app, { title: 'Export funscripts', upload: true, filter: { name: 'Funscript', extensions: ['funscript'] }, ext: '.funscript', why: publishWhy,
      ...(rows ? { rows, forRow } : forRow('all')) });
    if (!to) return false;
    const what = to.row || 'all', list = listOf(what);
    // exportTo names each axis file after `at` (axisPath): the video, or the chosen name less its axis (take2.roll.funscript -> take2),
    // its .pawscript tag kept (alt); a single axis goes to exactly the chosen file, the one the save dialog confirmed
    const ax = to.chosen ? parseAxisFile(to.path, video || this.base) : null;
    const at = !to.chosen ? video : ax ? to.path.slice(0, to.path.length - L.fileName(to.path).length) + L.fileName(ax.base) + '.funscript' : to.path;
    const ok = to.pack ? await packProject(app, to.path)
      : await this.exportTo({ axes: list, at, alt: !!ax?.alt, path: to.chosen ? to.path : null, preset: what === 'safe' ? 'device-safe' : 'as-is', bare: to.bare });
    if (ok) keepExport(app, to);
    return ok;
  }

  /** Programmatic export: {axes: [axis], dir: folder | null (next to the video), at: a file path the axis files are named
   *  after instead (paw-62ia2: the export dialog's), alt: those names with the .pawscript tag, path: a single axis goes to
   *  exactly this file, preset: 'device-safe' (the active device profile's, lib/io/export.js devicePreset) | BUILTIN_PRESETS
   *  id, bare: no Pawscript data in the files}. A published file is replaced only when the user says so (paw-5vp4). */
  async exportTo({ axes, dir = null, at = null, alt = false, path = null, preset = 'as-is', bare = false }) {
    const app = this.app, d = app.doc;
    if (this.busy) { app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    if (!dir && !at && !this.base) { app.toast('Pick a folder to export to', 'warn'); return false; }
    this.busy = 'export';
    try {
      const p = preset === 'device-safe' ? devicePreset(activeProfile(app.settings)) : BUILTIN_PRESETS.find((x) => x.id === preset) || BUILTIN_PRESETS[0];
      const items = L.exportItems({ axes: finalAxes(app), bookmarks: d.bookmarks, files: d.files, prov: this.#prov(this.path) }, { axes, base: at || this.base, dir, preset: p, alt, path, bare });
      const held = L.overReference(items, d.ghosts).map((it) => L.fileName(it.path));
      this.#toFree(items);
      // paw-5vp4: Publish owns the files beside the video; an export never replaces a published one without asking
      const cur = await L.readCurrent(app.backend, items.map((it) => it.path)), beside = L.pathKey(L.dirName(this.base || ''));
      const pub = items.filter((it) => L.pathKey(L.dirName(it.path)) === beside && cur[L.pathKey(it.path)]?.text !== it.text && L.publishedOf(cur[L.pathKey(it.path)]));
      if (pub.length && !(await askReplacePublished(app, pub.map((it) => L.fileName(it.path)), L.publishedOf(cur[L.pathKey(pub[0].path)]), 'To keep it, export to another folder.'))) return false;
      const res = await L.writeFiles({ backend: this.be, items, shas: this.#shas, ask: (c) => this.#askConflicts(c), keep: app.settings.get('backup.keep') });
      if (res.canceled) return false;
      // an export over a save target (any axis's: Only roll can be chosen into the stroke's file): the next save must rewrite it from the document
      let files = d.files;
      for (const it of res.written) this.#knowWritten(it.path, it.result?.sha256);
      for (const it of res.written) for (const [a, f] of Object.entries(files)) if (f && L.pathKey(f.path) === L.pathKey(it.path)) files = { ...files, [a]: { ...f, script: null } };
      if (files !== d.files) d.files = files;
      // the project records what it wrote beside the video (scriptFiles), so a reopen knows that export as its own. Never
      // unsaved work or a new project: an unwritten (or dirty) document records it with its next write (#known), a
      // read-only window never writes the other window's project
      if (!d.dirty && this.path && !this.readOnly && res.written.some((it) => L.pathKey(L.dirName(it.path)) === beside)) {
        const gen = this.#gen;
        await this.#queue(() => this.#writeProject(gen)).catch((e) => console.warn('[project] export record:', e));
      }
      if (res.failed) { this.#reportFailure('Export', res); return false; }
      const folder = dir || L.dirName(at || this.base);   // the folder's name; its full path in the tooltip (paw-p8o2)
      // a held target went to a free name (#toFree), or a chosen name was taken as is (path): the toast names the files, an identical one already there included
      const what = held.length || path ? res.plan.map((it) => L.fileName(it.path)).join(', ') : plural(res.written.length, 'file');
      app.toast(`Exported ${what}${p.id !== 'as-is' ? ` (${p.name})` : ''}${bare ? ' without the Pawscript data' : ''} to ${L.fileName(folder) || 'the video folder'}` +
        (res.backups.length ? `. Originals kept as ${res.backups.map(L.fileName).join(', ')}` : '') +
        (held.length ? `. ${held.join(' and ')} ${held.length === 1 ? "is this project's reference script, so it was" : "are this project's reference scripts, so they were"} left untouched` : ''), 'ok', { tip: folder, timeout: 10000, action: showInFolder(this.be, res.written[0]?.path || res.plan[0]?.path) });
      return true;
    } catch (e) {
      app.toast(`Export failed: ${errText(e)}`, 'error', { timeout: 0 });
      return false;
    } finally { this.busy = ''; }
  }

  /** paw-qno0.1: the project as one paw document (lib/paw/export.js), `<video stem>.paw.json`, where the export dialog says
   *  (export-where.js; With video: a .paw pack). Refused when the document would not play the final script exactly (pawCheck).
   *  pack: the dialog's With video switch starts on (File › Pack project); else off, whatever Export funscripts remembers:
   *  a pack holds the whole project and the video, more than he asked for here. */
  exportPaw({ pack = false } = {}) { return this.#exportPawAs('paw', pack); }
  /** paw-qno0.2: the same document as a bean (spec/bean.md) with the video's fingerprint, `<video stem>.bean`. */
  exportBean() { return this.#exportPawAs('bean'); }
  async #exportPawAs(kind, pack = false) {
    const app = this.app, bean = kind === 'bean', ext = bean ? '.bean' : '.paw.json', what = bean ? 'bean' : 'paw document';
    if (this.busy) { app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    const fp = bean ? fingerprintOf(app.doc.media) : null;
    if (bean && !fp) { app.toast("Not exported: the video's length or frame rate is unknown, so a bean cannot name it", 'error', { timeout: 0 }); return false; }
    const video = app.doc.media?.path || null;
    const to = await askWhere(app, { title: pack ? 'Pack project' : `Export ${what}`, files: [L.fileName(L.stem(video || this.base || 'untitled') + ext)],
      next: video ? L.stem(video) + ext : null, filter: { name: bean ? 'Bean' : 'Paw document', extensions: [bean ? 'bean' : 'json'] }, ext, pack });
    if (!to) return false;
    const ok = to.pack ? await packProject(app, to.path) : await this.#writePaw(to.path, bean, fp, what);
    if (ok) keepExport(app, to);
    return ok;
  }
  async #writePaw(path, bean, fp, what) {
    const app = this.app;
    this.busy = 'export';
    try {
      app.beforeWrite?.();
      const { doc, notes, check: chk } = pawOfApp(app);
      if (!chk.same) { app.toast(`Not exported: the ${what} plays up to ${chk.maxDiff / 10} off the final script`, 'error', { timeout: 0 }); return false; }
      const shot = bean ? await withShots(app, fp) : { fp, why: null };   // spec/bean.md shots: never blocks the export
      const text = bean ? beanText(doc, shot.fp) : JSON.stringify(doc);
      const res = await L.writeFiles({ backend: this.be, items: [{ axis: null, path, text, unchanged: false }], shas: this.#shas, ask: (c) => this.#askConflicts(c), keep: app.settings.get('backup.keep') });
      if (res.canceled) return false;
      for (const it of res.written) this.#knowWritten(it.path, it.result?.sha256);
      if (res.failed) { this.#reportFailure('Export', res); return false; }
      app.toast(`Exported ${L.fileName(path)}${notes.length ? `. Left out: ${[...new Set(notes)].map((n) => n.replace(' left out', '')).join('; ')}` : ''}${shot.why ? `. ${noShotsLine(shot.why)}` : ''}`, notes.length ? 'warn' : 'ok', { tip: path, timeout: notes.length ? 12000 : 10000, action: showInFolder(this.be, path) });
      return true;
    } catch (e) {
      app.toast(`Export failed: ${errText(e)}`, 'error', { timeout: 0 });
      return false;
    } finally { this.busy = ''; }
  }

  /** paw-qno0.2: File › Link beans…: .bean files checked against the open video by fingerprint (matchBean: exact, then
   *  coarse); the ones that match are listed in the project (extra.beans: [{path, match, confidence}]) and Pack carries
   *  them. The video is hashed only when a bean has a sha256 to compare. -> how many were linked */
  async linkBeans() {
    const app = this.app, be = app.backend, m = app.doc.media;
    if (this.busy) { app.toast('Busy: ' + this.busy, 'quiet'); return 0; }
    if (!m?.path) { app.toast('Open the video first: beans are matched to it by fingerprint', 'quiet'); return 0; }
    const paths = [].concat((await be.openDialog({ title: 'Link beans', multiple: true, filters: [{ name: 'Bean', extensions: ['bean'] }] })) || []).filter(Boolean);
    if (!paths.length) return 0;
    const got = [], lines = [];
    for (const p of paths) {
      try { got.push({ path: p, bean: parseBean(await be.readText(p)) }); } catch (e) { lines.push(`${L.fileName(p)}: not a bean this Pawscript reads (${errText(e)})`); }
    }
    const sha = got.some((g) => g.bean.fingerprint.sha256) ? await this.#videoSha(m) : null;
    const video = fingerprintOf(m, sha) ?? (sha ? { sha256: sha } : {}), links = [...(app.doc.project?.extra?.beans || [])];
    // the perceptual layer (a trimmed or re-encoded copy): this video's shots, only when a bean has shots and nothing cheaper matched
    if (video.durationMs && got.some((g) => g.bean.fingerprint.shots && !matchBean(g.bean, video).match)) {
      const { shots } = await videoShots(app, video.durationMs);
      if (shots) video.shots = shots;
    }
    let n = 0;
    for (const g of got) {
      const r = matchBean(g.bean, video), name = L.fileName(g.path);
      if (!r.match) { lines.push(`${name}: not this video (${beanMiss(g.bean.fingerprint, video)})`); continue; }
      const link = { path: g.path, match: r.match, confidence: r.confidence }, i = links.findIndex((x) => L.pathKey(x.path) === L.pathKey(g.path));
      if (i >= 0) links[i] = link; else links.push(link);
      n++;
      lines.push(`${name}: ${matchText(r)}`);
    }
    if (n) app.transact('Link beans', () => app.doc.write('beans', links));   // paw-qno0.11: one undo step (doc.svelte.js 'beans')
    app.toast(`${n ? `Linked ${n} bean${n === 1 ? '' : 's'}` : 'No bean linked'}. ${lines.join('; ')}`, n ? 'ok' : 'warn', { timeout: 12000 });
    return n;
  }
  /** paw-qno0.11: File › Linked beans…'s Unlink: the bean at `path` leaves extra.beans, one undo step. -> bool */
  unlinkBean(path) {
    const app = this.app, links = app.doc.project?.extra?.beans || [], gone = links.find((x) => L.pathKey(x.path) === L.pathKey(path));
    if (!gone) return false;
    const next = links.filter((x) => x !== gone);
    app.transact(`Unlink ${L.fileName(gone.path)}`, () => app.doc.write('beans', next.length ? next : undefined));
    return true;
  }
  #shaOf = new Map();
  /** The open video's SHA-256 (the shell's cancelable job, kept per path and size), or null when it cannot be had. */
  async #videoSha(m) {
    const be = this.app.backend, key = `${m.path}|${m.size ?? ''}`;
    if (typeof be.fileSha256 !== 'function') return null;
    if (this.#shaOf.has(key)) return this.#shaOf.get(key);
    let job = null;
    const task = this.app.task?.('Hash the video', { cancel: () => job?.cancel() });
    try {
      job = be.fileSha256(m.path, { onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
      const h = await job.promise;
      this.#shaOf.set(key, h);
      return h;
    } catch { return null; } finally { task?.end(); }
  }

  // ---------- close ----------
  /** Leaving the document (open another, close, quit): its last change written (an app-data snapshot when that fails), a
   *  checkpoint when it was written this session, and where the owner was kept. Never a question (paw-up1r).
   *  -> where its latest state is (#where): '' = nowhere but here, it must not go (paw-f4i2) */
  async #leave() {
    if (!this.hasDoc) return 'file';
    await this.flush();
    this.#noteResume(true);   // after the write: a document placed by it is kept under its new project
    if (this.#wrote) await this.#queue(() => this.#checkpointNow('On close')).catch((e) => console.warn('[project] checkpoint:', e));
    const where = this.#where();
    if (where) await this.#unlock();
    return where;
  }

  // ---------- one window per project (paw-vm6e) ----------
  // ponytail: a lock file beside the history (<stem>.pawhistory/lock.json: {id, app: data folder, pc, at}) refreshed every 30 s;
  // one older than 90 s, or left by this same app on this PC (a crashed run), is taken over. Two windows opening in the same second can
  // both take it.
  readOnly = $state('');            // why this window does not write its project ('' = it does)
  #lockId = newSession();
  #lockAt = 0;
  #owner = null;
  async #lockFile(path) { return L.joinPath((await this.#histFolder(path)).dir, 'lock.json'); }
  /** The project's lock: this window holds it (and writes), or another live window does (this one only keeps app data). */
  async checkLock() {
    const path = this.path, be = this.app.backend;
    this.#lockAt = Date.now();
    if (!path || typeof be.writeText !== 'function' || typeof be.readText !== 'function') return;
    let file, other = null;
    const me = await (this.#owner ??= lockOwner(be));
    try {
      file = await this.#lockFile(path);
      other = await lockHeld(be, file, { ...me, id: this.#lockId });
    } catch { /* no history folder: free */ }
    if (path !== this.path || !file) return;
    if (other) {
      const own = other.app === me.app && (other.pc || null) === me.pc, w = own ? 'tab' : 'window';   // own: a tab of this window has it by another path (a mapped drive)
      if (!this.readOnly) this.app.toast(`${L.fileName(path)} is open in another ${own ? '' : 'Pawscript '}${w}: this ${w} does not write it. Your changes here are kept in app data; close the other ${w} to write from here`, 'warn', { timeout: 0 });
      this.readOnly = `open in another ${own ? '' : 'Pawscript '}${w}`;
      return;
    }
    // paw-49la: taken over from a window that wrote the project since this one read it: never written over (its runs had no
    // backup), opened again
    if (this.readOnly) {
      if (this.busy) return;
      const now = await L.readMaybe(be, path).catch(() => null);
      if (now && now.sha256 !== this.#shas[L.pathKey(path)]) return this.#reopenTaken(path);
    }
    try { await be.writeText(file, JSON.stringify({ id: this.#lockId, ...me, at: Date.now() })); liveLocks.add(this.#lockId); } catch { /* not lockable: written as before */ }
    if (this.readOnly) {
      this.readOnly = ''; this.#retryAt = 0;
      // its entries made since (a commit of a state already written): the next entry here keeps them
      const h = this.#hist;
      if (h) { try { h.list = await this.#readIndex(h.dir); this.checkpoints = [...h.list].reverse(); } catch { h.list = null; /* read again at the next entry */ } }
      this.app.toast(`${L.fileName(path)} is written from this window now`, 'quiet');
    }
  }
  /** The project as the other window left it, and this window's own changes (kept in app data) opened over it: the file as it
   *  was becomes a kept history entry (never pruned), its history and runs stay. Work kept nowhere but here stays put (still
   *  read-only). */
  async #reopenTaken(path) {
    const be = this.app.backend;
    await this.flush();   // still read-only: the last change goes to app data
    const where = path === this.path ? this.#where() : '';
    if (where === 'file') {
      this.app.toast(`${L.fileName(path)} was changed in the other window: opened again here`, 'quiet');
      await this.openProject(path, { force: true });
      return;
    }
    if (where !== 'app data') return;
    const cand = (await Promise.resolve(be.autosaveList?.()).catch(() => null))?.find((c) => c.snapshots?.[0]?.path === this.keptIn);
    if (cand) await this.#restoreCand(cand, L.parseAutosave(await be.readText(this.keptIn)), { taken: true });
  }
  async #unlock(path = this.path) {
    const be = this.app.backend;
    liveLocks.delete(this.#lockId);
    if (!path || this.readOnly || typeof be.remove !== 'function' || typeof be.readText !== 'function') return;
    try { const file = await this.#lockFile(path); if (JSON.parse(await be.readText(file))?.id === this.#lockId) await be.remove(file); } catch { /* none */ }
  }
  /** Where the document's latest state is: 'file' (its project is written), 'copy' (Save a copy to…), 'app data' (a snapshot
   *  read back), '' (only in memory). */
  #where() {
    if (!this.app.doc.dirty) return 'file';
    const key = this.#keepKey(), same = (k) => k && k.length === key.length && k.every((v, i) => v === key[i]);
    if (same(this.#copyKey)) return 'copy';
    return this.keptIn && same(this.#snapKey) ? 'app data' : '';
  }
  /** The document holds work kept nowhere else (not its file, a copy, nor app data): closing it would lose that work. */
  get unsaved() { return this.hasDoc && !this.#where(); }

  /** Close the document: written, checkpointed, gone; no question but one: a tracker job of his that still runs. quit: the app is closing (it reopens on the next
   *  start, paw-bztd). force is accepted for older scripts and changes nothing. paw-f4i2: a document whose work is kept
   *  nowhere else stays open (and so does a tab closed by hand while only app data has its work, unless `anyway`), saying
   *  what failed and where the work is. -> false while busy or when it stays */
  async close({ quit = false, anyway = false } = {}) {
    if (this.busy && !quit) { this.app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    // a track runs: its work is not written yet, so this one close asks (the window's asked before: closeApp)
    const job = quit ? null : await askJobs(this.app);
    if (job === false) return false;
    if (job) { await this.app.endJob(job === 'keep'); if (!this.hasDoc) return true; }   // gone meanwhile: closed twice
    const where = await this.#leave();
    if (!where || (where === 'app data' && !quit && !anyway)) { this.#notClosed(where, quit); return false; }
    if (quit) return true;
    this.#store((s) => { s.last = null; });
    await this.#load({}, {});
    return true;
  }
  /** The plain word when a close is held: what failed, where the work is; Retry, Save a copy to… (and Close anyway when app
   *  data has it). */
  #notClosed(where, quit) {
    const app = this.app, name = (this.path && L.fileName(this.path)) || this.name || 'This document', why = this.writeError || 'it could not be written';   // the file that failed
    const msg = where
      ? `${name} was not closed: it could not be written (${why}). Your work is kept in app data (${this.keptIn}) and comes back when you open it again.`
      : `${quit ? 'Pawscript did not close' : `${name} was not closed`}: ${name} could not be written (${why}) and its work could not be kept in app data either. It is still open here.`;
    app.tabs?.show?.(app.tabId);
    this.#failToasts.push(app.toast(msg, 'error', { timeout: 0, action: { label: 'Retry', run: () => this.retryWrite({ close: quit ? 'app' : 'tab' }) },
      actions: [{ label: 'Save a copy to…', run: () => this.saveCopy() }, ...(where && !quit ? [{ label: 'Close anyway', run: () => this.close({ anyway: true }) }] : [])] }));
  }
  /** Retry (the held close, the status bar): the write again now; once it is in its file, a held close goes on. -> written */
  async retryWrite({ close = null } = {}) {
    this.#retryAt = 0;
    await this.flush();
    if (this.#where() !== 'file') { this.app.toast(`${(this.path && L.fileName(this.path)) || this.name || 'The document'} is still not written: ${this.writeError || 'it could not be written'}`, 'error'); return false; }
    if (close === 'tab') await this.close();
    else if (close === 'app') await closeApp(this.app);
    return true;
  }
  /** Save a copy to… (offered while the project cannot be written; the one place a save dialog is right): the project as it is
   *  now, and its runs, in a file picked by hand. The document stays where it is. -> bool */
  async saveCopy() {
    const app = this.app, be = app.backend, stem = L.fileName(L.stem(this.path || this.base || '')) || 'Untitled';
    let p;
    try { p = await be.saveDialog({ title: 'Save a copy', defaultPath: `${stem} (copy).pawproj`, filters: [{ name: 'Pawscript project', extensions: ['pawproj'] }] }); }
    catch (e) { app.toast(`The save dialog could not open: ${errText(e)}`, 'error'); return false; }
    if (!p) return false;
    const dest = /\.pawproj$/i.test(p) ? p : p + '.pawproj', key = this.#keepKey();
    if (await this.#openElsewhere(dest)) return false;
    try {
      await this.be.writeWithBackup(dest, this.#text(undefined, dest), {});
      await app.blocks?.get('runs')?.copyTo?.(dest);
    } catch (e) { app.toast(`The copy was not written to ${dest}: ${errText(e)}`, 'error', { timeout: 0 }); return false; }
    this.#copyKey = key;
    app.toast(`A copy of your work is in ${dest}. This document still belongs to ${this.path || 'no file yet'}`, 'ok', { timeout: 10000 });
    return true;
  }

  /** Reload from disk, dropping unsaved changes (asks first). */
  async revert() {
    const d = this.app.doc, path = this.path, video = d.media?.path, base = this.base;
    if (!path && !base) return false;
    if (this.busy) { this.app.toast('Busy: ' + this.busy, 'quiet'); return false; }
    // paw-49la: the continuous write waits until the open below has replaced the document (it would save what the answer
    // discards): while the question is up, the app-data copies go, and the video is probed again
    this.busy = 'revert';
    try {
      if (d.dirty && !(await this.app.confirm({ title: 'Revert to saved?', message: 'Discard all unsaved changes and reload from disk?', ok: 'Revert', danger: true }))) return false;
      await this.#clearAutosaves();
      const again = { force: true, reverting: true };
      if (path) return await this.openProject(path, again);
      if (video) return await this.openVideo(video, { ...again, picked: this.#picked, library: !!this.#lib, source: this.#lib?.source });   // paw-tghb8: still bound for the library
      return await this.#openAt({ base, video: null, mode: 'edit', ...again });
    } finally { if (this.busy === 'revert') this.busy = ''; }
  }

  // ---------- continuous write (paw-up1r stage 1) ----------
  #queue(job) { const p = this.#q.then(job); this.#q = p.catch(() => {}); return p; }

  /** About once a second: where the owner is (resume), and the pending change written. Never during a drag, a look or a
   *  menu row being tried (an open history group) or while the video plays (paw-o60v.3): it waits for a rest, a minute at most. settings 'autosave' off turns writing off. */
  startAutosave() {
    this.stopAutosave();
    this.#running = true;
    const tick = () => {
      this.#timer = setTimeout(async () => {
        if (!this.#running) return;
        try {
          this.#noteResume();
          if (Date.now() - this.#lockAt >= LOCK_BEAT_MS) await this.checkLock();   // paw-vm6e: held, or taken once the other window let go
          const due = this.app.settings.get('autosave') && this.app.doc.dirty && !this.busy && Date.now() >= this.#retryAt;
          if (this.#failedOver) await this.#queue(() => this.#dropFailed());
          if (!due) this.#waitFrom = null;
          else if ((!this.#held && !this.app.history?.busy && !this.app.looking?.() && !this.app.player?.playing) || Date.now() - (this.#waitFrom ??= Date.now()) >= 60000) { this.#waitFrom = null; await this.flush(); }
          // the learned seeder retrains after a save (tracking 'seeder' block): here once the project rested 30 s after a write
          if (this.#seedDue && !this.app.doc.dirty && Date.now() - this.lastAutosave > 30000) { this.#seedDue = false; quiet(this.app.blocks?.get('seeder')?.saved?.(this.app, this.path)); }
        } catch (e) { console.warn('[project] write:', e); }
        finally { if (this.#running) tick(); }
      }, 1000);
    };
    tick();
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.#onUnload);
      for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'blur']) window.addEventListener(t, this.#onPointer, true);
    }
  }
  stopAutosave() {
    this.#running = false;
    clearTimeout(this.#timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.#onUnload);
      for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'blur']) window.removeEventListener(t, this.#onPointer, true);
    }
  }
  #held = false;       // a pointer button is down (a drag in progress)
  #waitFrom = null;    // since when a write waits for a rest
  #retryAt = 0;        // after a failed write: the next try
  #seedDue = false;
  #onPointer = (e) => { this.#held = e.type === 'pointerdown'; };
  #onUnload = () => { this.#noteResume(true); if (this.app.doc.dirty) this.flush(); };

  /** Write the pending change now: the project, else (it, or a block's file, cannot be written) an app-data snapshot, read
   *  back. -> true only when the project and its files were written now */
  async flush() {
    if (!this.hasDoc) return false;
    if (this.#failedOver) await this.#queue(() => this.#dropFailed());
    const r = await this.#queue(() => this.#writeNow());
    if (!r.ok && !r.stale && this.app.doc.dirty) {
      // placed: the project file was just written (without its runs): a fresh snapshot, newer than it, or the next open
      // would take the file and miss the runs
      const kept = await this.#queue(() => this.#autosaveNow(!!r.placed));
      // said once per failure: what failed and whether the work is really in app data (paw-f4i2: never promised unchecked)
      if (this.writeError && !this.#told) {
        this.#told = true;
        const name = this.path ? L.fileName(this.path) : this.name || 'the document';
        this.#failToasts.push(this.app.toast(kept ? `Could not write ${name}: ${this.writeError}\nYour work is kept in app data until it can be written`
          : `Could not write ${name}: ${this.writeError}\nIt could not be kept in app data either: keep Pawscript open and use Save a copy to…`,
        'error', { timeout: 0, action: { label: 'Retry', run: () => this.retryWrite() }, actions: [{ label: 'Save a copy to…', run: () => this.saveCopy() }] }));
      }
    }
    return r.ok;
  }
  /** A write failed, then an undo went back to what the file holds: nothing is left to write. */
  get #failedOver() { return !this.app.doc.dirty && !this.busy && !!(this.writeError || this.#snapped); }
  /** ... so the failure is over, and its snapshot (newer than the file) must not bring the undone edit back at the next open. */
  async #dropFailed() {
    if (!this.#failedOver) return;
    this.#writeOk();
    if (this.#snapped) { this.#snapped = false; await this.#clearAutosaves(); }
  }
  /** The document is in its file: the failure and its messages go. -> there was one */
  #writeOk() {
    const had = !!this.writeError;
    this.writeError = '';
    this.#told = false;
    this.#retryAt = 0;
    for (const id of this.#failToasts.splice(0)) if (id != null) this.app.dismiss?.(id);
    return had;
  }
  #told = false;       // the failure toast was shown (again after the next good write)
  #failToasts = [];    // the failure / held-close toasts: dismissed once the project is written again
  #copyKey = null;     // #keepKey() of the document when Save a copy to… last wrote it
  /** The older name (error nets, scripts). */
  flushAutosave() { return this.flush(); }

  /** The scriptFiles block: what the funscripts beside it were (sha256), and each axis's save target (axis; no sha256 until it
   *  is written). Written empty too: a reopen takes only the files it lists as the project's own (L.ownFiles). */
  #scriptFiles() {
    // from: the file an unwritten target was loaded from (a variant picked as Edit): a reopen keeps its keys (L.ownFiles)
    const own = Object.fromEntries(Object.entries(this.app.doc.files || {}).filter(([, f]) => f?.path).map(([a, f]) => [L.pathKey(f.path), { path: f.path, axis: a, ...(f.from ? { from: f.from } : {}) }]));
    const files = Object.entries(this.#known).map(([k, x]) => ({ path: x.path, sha256: x.sha, ...(own[k] ? { axis: own[k].axis } : {}) }));
    for (const [k, x] of Object.entries(own)) if (!this.#known[k]) files.push(x);
    return { v: 1, ...(this.#undecided && { undecided: true }), files };
  }
  /** The .pawproj text of the open document. No view / playhead: where the owner was is resume state, not the document. */
  #text(blocks = this.app.saveBlocks?.(), path = this.path) {
    // published: the version beside the video (stage 2); kept by the project, never by a restore
    const pub = this.published ? { published: { v: 1, ...this.published } } : {};
    return serializeProject(L.projectDoc(this.app.doc, { blocks: { ...(blocks || {}), scriptFiles: this.#scriptFiles(), ...pub }, blockKeys: [...(this.app.blocks?.keys() || []), 'scriptFiles', 'published'] }),
      { projectPath: path, savedAt: new Date().toISOString(), ghostScripts: true });
  }

  /** -> {ok} | {ok: false, why} (#writeProject) */
  async #writeNow() {
    const app = this.app, d = app.doc;
    if (!d.dirty) return failed('nothing to write');
    if (this.busy) return failed('busy: ' + this.busy);
    if (!this.hasDoc || typeof app.backend.writeWithBackup !== 'function') return failed('no way to write here');
    const gen = this.#gen;
    if (this.path) return this.#writeProject(gen);
    // never had a place: beside its video (as Save named it), else the app data folder; said once, quietly
    let err = '', places = [];
    try { places = await this.#places(); } catch (e) { err = errText(e); }
    for (const p of places) {
      if (gen !== this.#gen) return failed('', true);
      const prev = d.project;
      d.project = { ...(prev || {}), path: p };
      const r = await this.#writeProject(gen, true);
      if (r.ok || r.placed) {   // placed: the project is there, a block's file failed (said by flush)
        this.#moveLibrary(d.media?.path || prev?.base, p);   // a video filed as itself (a linked folder's plain card) keeps its folder and tags
        this.#touchRecent(p, 'project');
        app.tabs?.note?.();   // the tab is kept under its project now
        // paw-vhcd: its name and where, never the full path
        const beside = this.base && L.pathKey(L.dirName(this.base)) === L.pathKey(L.dirName(p));
        app.toast(`Kept as ${L.fileName(p)} ${beside ? (d.media ? 'beside the video' : 'beside the scripts') : this.isLibrary ? 'in the library' : 'in the app data folder'}`, 'quiet', { timeout: 6000, tip: p });   // the full path in its tooltip (paw-p8o2)
        return r;
      }
      if (r.stale) return r;
      err = r.why || err;
      if (gen === this.#gen && d.project?.path === p) d.project = prev;
    }
    if (gen !== this.#gen) return failed('', true);
    this.#writeFailed(err || 'no folder to keep it in');
    return failed(this.writeError);
  }

  /** Where a document that never had a place can go: <stem>.pawproj beside its video / funscript (unless that name is
   *  taken, or project.newIn is the library and it could not go there), then <data_dir>/projects/<name>-<id>.pawproj. */
  async #places() {
    const out = [], base = this.base, be = this.app.backend;
    // paw-tghb8: bound for the library: <library>/<oshash>/<stem>.pawproj only (the clash folder when that one holds another
    // video's project), after its source.json; no other place. A failure throws: the write fails with the reason.
    const root = this.#lib && this.app.doc.media?.path ? await this.#libraryRoot() : null;
    if (root) {
      const video = this.app.doc.media.path;
      let oshash = null;
      try { oshash = await be.fileOshash(video); } catch (e) { if (e?.code !== 'too_small') throw e; }
      if (oshash) {
        const q1 = (await be.fileFingerprint(video))?.fingerprint || null;
        for (const folder of [libFolder(root, oshash), ...(q1 ? [libFolder(root, oshash, q1)] : [])]) {
          if (await folderTaken(be, folder)) continue;
          const name = placedStem(base) + '.pawproj';
          await writeSource(be, folder, { v: 1, oshash, project: name, video: this.#lib.source });
          return [L.joinPath(folder, name)];
        }
        throw new Error(`the library folders for ${L.fileName(video)} already hold another video's project`);
      }
    }
    // scripts with no video cannot be in the library (its folders are named by the video): beside them, whatever the setting
    if (base && (!this.app.doc.media?.path || this.app.settings.get('project.newIn') !== 'appData') && !(await this.#exists(L.stem(base) + '.pawproj'))) out.push(L.stem(base) + '.pawproj');
    try {
      const dir = await this.#projectsDir();
      await be.makeDir?.(dir);
      out.push(L.joinPath(dir, `${placedStem(base)}-${this.#session.slice(0, 8)}.pawproj`));
    } catch { /* no app data folder (harness): beside only */ }
    return out;
  }
  #lib = null;   // paw-tghb8: {source}: the open document is placed in the library at its first write (#openAt, #places)
  async #projectsDir() { return L.joinPath((await (this.#dataDir ??= Promise.resolve(this.app.backend.appPaths()))).data_dir, 'projects'); }

  /** One write of the project, its blocks' files (runs), its undo history. -> {ok} | {ok: false, why, placed?: the project
   *  file was written, a block's was not} (placing: a failed project write is not reported, the next place is tried). */
  async #writeProject(gen, placing = false) {
    const app = this.app, path = this.path;
    if (this.readOnly) { this.#writeFailed(this.readOnly); return failed(this.readOnly); }   // paw-vm6e: the other window writes it (paw-49la: Publish too)
    await this.#fingerprint();
    if (gen !== this.#gen) return failed('', true);
    const refs = this.#refs(), kept = this.#persistState(), blocks = app.saveBlocks?.(), text = this.#text(blocks, path);
    const undo = this.#undoJson();   // paw-zrru: the undo stack of this very state, as undo.json is paired with this text's sha
    const ghostIds = new Set((app.doc.ghosts || []).map((g) => g.id));   // paw-abi2: the runs this text names stay in the runs file
    // its first write here: the file as it was opened is a checkpoint (kept for good when it is the project's first)
    const o = this.#opened;
    if (o && (!o.path || L.pathKey(o.path) === L.pathKey(path))) {
      this.#opened = null;
      try { const h = await this.#history(path); if (o.keep || !h.list.length || o.label.includes('app data')) await this.#checkpointNow(o.label, { text: o.text, keep: o.keep || !h.list.length }); }
      catch (e) {
        console.warn('[project] checkpoint:', e);
        if (o.older && gen === this.#gen) {   // never written over with no copy of it: tried again at the next write, the work goes to app data meanwhile
          this.#opened = o;
          const why = `the older version's file could not be copied to its history first: ${errText(e)}`;
          if (!placing) this.#writeFailed(why);
          return failed(why);
        }
      }
    }
    // milestones (paw-up1r): a run gone since the last write -> the state before (what is on disk) is a checkpoint; a run
    // landed -> the state after it, once written
    const ids = runIdsOf(app.doc.ghosts), had = this.#runIds || ids, gone = [...had].some((id) => !ids.has(id)), landed = [...ids].some((id) => !had.has(id));
    if (gone && this.#lastText) await this.#checkpointNow('Before a run was discarded', { text: this.#lastText }).catch((e) => console.warn('[project] checkpoint:', e));
    await this.#blocksSaving(path, gen);
    if (gen !== this.#gen) return failed('', true);
    let res;
    // the project changed outside Pawscript since we read it: replaced, that version kept as .bak (write_with_backup)
    const job = startWrite(L.fileName(path));   // paw-ee14: what the close panel names
    try { res = await L.writeFiles({ backend: this.be, items: [{ axis: null, path, text, unchanged: false }], shas: this.#shas, ask: async () => 'replace', keep: app.settings.get('backup.keep') }); }
    catch (e) { res = { failed: { error: errText(e) } }; }
    finally { job.end(); }
    if (gen !== this.#gen) return failed('', true);
    if (res.failed) { if (!placing) this.#writeFailed(res.failed.error); return failed(res.failed.error); }
    // only when the file differed from what was opened (a replace confirmed): the shell also keeps a .bak of a file this
    // install never wrote (an unpacked pack, a copy), which is no change outside Pawscript (paw-qf5o)
    if (res.backups?.length && res.written?.some((w) => w.confirmed)) app.toast(`${L.fileName(path)} had been changed outside Pawscript: that version is kept as ${res.backups.map(L.fileName).join(', ')}`, 'warn', { timeout: 10000 });
    this.#lastText = text;
    this.#runIds = ids;
    this.#wrote = this.#seedDue = true;
    const errs = [];
    for (const [k, b] of app.blocks || []) {   // the blocks' own files (tracking: <stem>.pawruns); the seeder's retrain waits for a rest
      if (!b.saved || k === 'seeder' || gen !== this.#gen) continue;
      try { await b.saved(app, path, { keep: ghostIds }); } catch (e) { console.error('[block ' + k + ']', e); errs.push(`${k}: ${errText(e)}`); }
    }
    if (gen !== this.#gen) return failed('', true);
    // the undo stack: the document itself is in its file, so a failure here only costs the reopened undo steps
    try { await this.#writeUndo(path, undo); } catch (e) { console.warn('[project] undo history not written:', e); }
    this.lastAutosave = Date.now();
    // paw-f4i2: a block's file not written (the runs) is a failed write: the document stays dirty and goes to app data
    if (errs.length) { this.#settle(refs, kept, false); this.#writeFailed(errs.join('; ')); return { ...failed(this.writeError), placed: true }; }
    this.#settle(refs, kept);
    if (this.#writeOk()) app.toast(`${L.fileName(path)} is written again`, 'quiet');
    this.#noteRecent(blocks);
    if (this.#snapped) { this.#snapped = false; await this.#clearAutosaves(); }
    if (landed) await this.#checkpointNow('After a track', { text }).catch((e) => console.warn('[project] checkpoint:', e));
    return WROTE;
  }
  /** paw-abi2: the blocks' own files before the .pawproj (block saving: tracking writes every run either .pawproj can name),
   *  so a kill between the two writes never leaves a project naming a run its .pawruns lacks (frames gone for good); a run
   *  only in the .pawruns opens with its ghost back. A failure here is only logged: the write after the .pawproj reports it. */
  async #blocksSaving(path, gen) {
    for (const [k, b] of this.app.blocks || []) {
      if (!b.saving || gen !== this.#gen) continue;
      try { await b.saving(this.app, path); } catch (e) { console.warn('[block ' + k + '] before the project:', e); }
    }
  }
  /** A write failed: the status bar says why, the tick tries again in 10 s (flush says it once and keeps the work). */
  #writeFailed(why) {
    this.writeError = String(why || 'failed');
    this.#retryAt = Date.now() + 10000;
  }

  /** <stem>.pawhistory/undo.json: the undo stack, paired with the .pawproj just written (its sha256). */
  #undoJson() {
    const tr = first(trackingMods, 'peekTracking')?.(this.app);
    return exportHistory(this.app._history, this.app.doc.read(), { edits: tr?.savedEdits?.(), gone: tr?.runGone && ((id) => tr.runGone(id)) }).json;
  }
  async #writeUndo(path, json = this.#undoJson()) {
    const h = await this.#histFolder(path);
    await this.app.backend.writeText(L.joinPath(h.dir, 'undo.json'), undoText(this.#shas[L.pathKey(path)], json));
  }

  // ---------- history folder, checkpoints ----------
  checkpoints = $state.raw([]);   // the open project's checkpoints, newest first: [{id, at, label, auto, keep?}]

  /** Where a project's history is: beside it, else (a protected folder) <data_dir>/history/<key>. */
  async #histDir(path) {
    const has = async (d) => (await this.#exists(L.joinPath(d, 'index.json'))) || (await this.#exists(L.joinPath(d, 'undo.json')));
    const beside = historyDir(path);
    if (await has(beside)) return beside;
    const alt = await this.#appHistDir(path);
    return alt && (await has(alt)) ? alt : beside;
  }
  async #appHistDir(path) {
    try { return L.joinPath((await (this.#dataDir ??= Promise.resolve(this.app.backend.appPaths()))).data_dir, 'history/' + thumbKey(path)); } catch { return null; }
  }
  /** index.json's entries ([] when there is none yet). paw-49la: one that is there but could not be read (a share's hiccup,
   *  no permission) throws, so it is never rewritten from an empty list; a damaged one (not JSON, not even text) is kept
   *  beside as index.bad.json, the list starts again. */
  async #readIndex(dir) {
    const be = this.app.backend, p = L.joinPath(dir, 'index.json'), bad = L.joinPath(dir, 'index.bad.json');
    let text, j;
    try { text = await be.readText(p); }
    catch (e) {
      if (e?.code === 'not_found') return [];
      if (e?.code !== 'not_utf8') throw e;
      await be.writeBytes(bad, await be.readBytes(p));   // not kept beside: throws, so it is never written over
      return [];
    }
    try { j = JSON.parse(text); } catch { await quiet(be.writeText(bad, text)); return []; }
    return (Array.isArray(j?.checkpoints) ? j.checkpoints : []).filter((c) => typeof c?.id === 'string' && /^[\w-]+$/.test(c.id) && Number.isFinite(c.at));   // an id is a file name here, never a path
  }
  /** The open project's history folder {path, dir, list, ready}, made once. list (oldest first) is null until index.json
   *  is read: the lock and undo.json need only the folder, so an index that cannot be read never stops them (paw-49la). */
  async #histFolder(path) {
    if (this.#hist?.path !== path) { const dir = await this.#histDir(path); this.#hist = { path, dir, list: null, ready: false }; this.checkpoints = []; }
    const h = this.#hist, be = this.app.backend;
    if (!h.ready) {
      try { await be.makeDir?.(h.dir); }
      catch (e) { const alt = await this.#appHistDir(path); if (!alt) throw e; await be.makeDir(alt); h.dir = alt; }
      h.ready = true;
    }
    return h;
  }
  /** The history for writing an entry: the folder and its list (unreadable: throws, nothing is written over it). */
  async #history(path) {
    const h = await this.#histFolder(path);
    if (!h.list) { h.list = await this.#readIndex(h.dir); if (this.#hist === h) this.checkpoints = [...h.list].reverse(); }
    return h;
  }
  /** At open: the checkpoints, and the undo stack when it was written with this very file. */
  async #loadHistory(path, sha, { undo = true } = {}) {
    // paw-49la: the editor is live while the reads below run: an edit (or a change marked dirty) made meanwhile is not the
    // file's state, so the stored stack is not put under it (its reset would drop the edit's step and mark it saved)
    const gen = this.#gen, H = this.app._history, at = () => `${H.seq}|${H.index}|${H.savedId}`, was = at();
    try {
      const dir = await this.#histDir(path), list = await this.#readIndex(dir).catch(() => null);   // unreadable: read again at the next entry
      if (gen !== this.#gen) return;
      this.#hist = { path, dir, list, ready: false };
      if (list) this.checkpoints = [...list].reverse();
      if (!undo) return;
      const uf = L.joinPath(dir, 'undo.json'), st = await Promise.resolve(this.app.backend.stat?.(uf)).catch(() => null);
      if (st && st.size > 4 * UNDO_BYTES) return;   // an oversized undo.json (written before the byte bound) is not read: it is replaced at the next write
      const u = JSON.parse(await this.app.backend.readText(uf));
      if (gen !== this.#gen || at() !== was || !undoUsable(u, sha)) return;
      const tr = first(trackingMods, 'peekTracking')?.(this.app), edits = tr?.takeEdits ? new Map() : null;
      importHistory(H, u.entries, this.app.doc.read(), edits);
      if (edits?.size) tr.takeEdits(edits);   // paw-ors0y: a run's flips, picks and colors are steps after a reopen too
    } catch { /* no history yet */ }
  }

  #runRefsNow() { try { return this.app.blocks?.get('runs')?.refs?.() || null; } catch { return null; } }   // null: no runs store
  /** A checkpoint now (its text, or the document's): skipped when the newest one holds the same document (a commit of that
   *  state turns the newest automatic one into the commit). kind 'auto' | 'commit' | 'publish' (stage 2: commits and
   *  publishes are never pruned); each entry keeps what changed since the entry before it (history-diff.js), its scope and
   *  a summary; a commit passes `diff` (since the last commit, what its dialog showed). */
  async #checkpointNow(label, { text = null, keep = false, kind = 'auto', note = '', id = null, version = null, diff = null, status = null } = {}) {
    const path = this.path, be = this.app.backend;
    if (!path || this.readOnly || typeof be.writeText !== 'function') return null;   // paw-49la: the other window writes the history
    text ??= this.#text(undefined, path);
    const h = await this.#history(path), key = contentKey(text), last = h.list[h.list.length - 1];
    // paw-s49h: the runs as the runs file holds them now (record hashes): a restore brings a gone run back whole
    let runRefs = this.#runRefsNow();
    if (runRefs && !Object.keys(runRefs).length) runRefs = null;
    const sameRuns = JSON.stringify(last?.runRefs || null) === JSON.stringify(runRefs);
    // the same document and runs as the newest entry: that entry (a commit of it turns an automatic one into the commit). A run
    // change is not in the .pawproj: it makes a new entry, never replaces the newest one's runRefs (the records those name
    // stay kept, the runs file's collection never drops them while the entry lives)
    // paw-4onkx: a commit that only sets a new status is a new entry, never a rewrite of the commit before it
    const restatus = kind === 'commit' && !!status && status !== statusOf(h.list);
    const top = last?.key === key && !keep && kind !== 'publish' && sameRuns && !(restatus && kindOf(last) !== 'auto');
    if (top) {
      if (kind === 'auto' || kindOf(last) !== 'auto') return last;
      // a commit's scope is its own diff's (since the last commit), never the automatic entry's; a project-wide one has none
      const { scope: was, ...rest } = last, scope = diff ? diff.scope : was;
      const up = { ...rest, label, auto: false, kind, ...(note ? { note } : {}), ...(status ? { status } : {}), ...(scope && scope.kind !== 'project' ? { scope } : {}), ...(diff && !diff.empty ? { changes: compactChanges(diff) } : {}) };
      h.list = [...h.list.slice(0, -1), up];
      await this.#writeIndex(h);
      return up;
    }
    let state = null, changes = [], scope = diff?.scope || null;
    try {
      await macrotask();   // paw-yy2nk: read, compared and sent in tasks of their own (75 ms in one on a long project); what is compared is `text`, never the live document
      state = this.#docOf(text, path);
      await macrotask();
      const d = diff || diffDocs(last ? await this.#entryDoc(h, last) : null, state, [last?.runRefs, runRefs]);
      changes = compactChanges(d);
      scope ??= d.scope;
    } catch (e) { console.warn('[project] checkpoint summary:', e); }
    const cid = id || this.#newId(h), at = Number(cid) || Date.now();   // at = id: unique, so the order never ties
    const c = { id: cid, at, label, auto: kind === 'auto', kind, ...(note ? { note } : {}), ...(status ? { status } : {}), ...(version ? { version } : {}), ...(keep ? { keep: true } : {}), key,
      ...(scope && scope.kind !== 'project' ? { scope } : {}), changes, ...(state ? { sum: summaryOf(state) } : {}), ...(runRefs ? { runRefs } : {}) };
    await macrotask();
    await be.writeText(L.joinPath(h.dir, c.id + '.pawproj'), text);
    if (state) this.#remember(key, state);
    const { keep: stay, drop } = pruneCheckpoints([...h.list, c], { recent: this.app.settings.get('project.checkpoints') });
    h.list = stay.reverse();
    await this.#writeIndex(h);
    for (const x of drop) await quiet(be.remove(L.joinPath(h.dir, x.id + '.pawproj')));
    return c;
  }
  #newId(h, at = Date.now()) { while (h.list.some((c) => c.id === String(at))) at++; return String(at); }
  /** paw-ee14 / paw-s49h: every run record the open project's history entries refer to: the runs file keeps them (and their
   *  frames) until no entry does. */
  runRefsKept() {
    const h = this.#hist;
    if (!h || !this.path || h.path !== this.path) return [];
    if (!h.list) return null;   // paw-49la: index.json not read (yet): unknown, the runs file keeps every record it has
    return [...new Set(h.list.flatMap((c) => Object.values(c.runRefs || {})))];
  }
  async #writeIndex(h) {
    await this.app.backend.writeText(L.joinPath(h.dir, 'index.json'), JSON.stringify({ v: 1, checkpoints: h.list }, null, 1));
    if (this.#hist === h) this.checkpoints = [...h.list].reverse();
  }
  /** A .pawproj text -> the app.load shape (what history-diff compares and a restore applies). */
  #docOf(text, path = this.path) { return L.appDocFrom(parseProject(text, { lenient: true, warnings: [] }), { path, baked: true }); }
  #docs = null;   // contentKey -> parsed entry state, the last few (a diff against the newest entry reads no file)
  #remember(key, state) { const m = (this.#docs ??= new Map()); m.delete(key); m.set(key, state); while (m.size > 3) m.delete(m.keys().next().value); }
  async #entryDoc(h, c) {
    const hit = c.key && this.#docs?.get(c.key);
    if (hit) return hit;
    const state = this.#docOf(await this.app.backend.readText(L.joinPath(h.dir, c.id + '.pawproj')));
    if (c.key) this.#remember(c.key, state);
    return state;
  }
  #entry(id) { const h = this.#hist; return h && this.path && h.path === this.path ? { h, c: h.list?.find((x) => x.id === id) } : { h: null, c: null }; }
  /** A checkpoint of the document as it is now: features call it before a big change ('Before clean'). -> it | null */
  async checkpoint(label) {
    await this.flush();
    return this.#queue(() => this.#checkpointNow(label)).catch((e) => { console.warn('[project] checkpoint:', e); return null; });
  }
  /** Back to a history entry: one undo step (Ctrl+Z takes it back), the state before it a checkpoint first; where the owner
   *  was stays. section: only the entry's scope (a shot / scene commit): points and timed things inside its span, nothing
   *  outside it. Never a run lost: the runs made since stay (their ghosts and frames), a run the entry had comes back as its
   *  points (its frames only if the runs file still holds them). The editable things that are not undo steps (the
   *  features' project blocks) come back with a whole restore and stay with Ctrl+Z. */
  async restoreCheckpoint(id, { section = false } = {}) {
    const app = this.app, path = this.path, { h, c } = this.#entry(id);
    if (!c || !path || this.busy) return false;
    const sc = section ? c.scope : null;
    if (section && !(sc && Number.isFinite(sc.t0) && sc.t1 > sc.t0)) return false;
    let then;
    try { then = await this.#entryDoc(h, c); }
    catch (e) { app.toast(`That entry could not be read: ${errText(e)}`, 'error'); return false; }
    await this.flush();
    const name = bareName(c.note || c.label);
    const before = await this.#queue(() => this.#checkpointNow(`Before going back to “${name}”`)).catch(() => null);
    const d = app.doc, label = `Go back to “${name}”${sc ? ` in ${scopeLabel(sc)}` : ''}`;
    const sec = sc && { t0: sc.t0, t1: sc.t1, last: d.shots.at(-1)?.end_ms === sc.t1, links: then.project?.extra?.links?.scenes || [] };
    let runsThen = null;   // a run's flips and channel are in its record, not in the entry's document
    try { runsThen = c.runRefs ? await app.blocks?.get('runs')?.asThen?.(c.runRefs, sec) : null; } catch (e) { console.warn('[project] runs as then:', e); }
    if (sc) {
      const now = { ...d.read(), axes: d.axes };
      for (const k of Object.keys(now)) if (k.startsWith('axes.')) delete now[k];
      const next = restoreSection(now, then, sec);
      if (!Object.keys(next).length && !runsThen) { app.toast(`${scopeLabel(sc)} is already as in “${name}”`, 'quiet'); return true; }
      app.transact(label, () => {
        const axes = { ...d.axes };
        for (const [k, v] of Object.entries(next)) if (k.startsWith('axes.')) { if (v.length || axes[k.slice(5)]) axes[k.slice(5)] = v; } else d[k] = v;
        if (Object.keys(next).some((k) => k.startsWith('axes.'))) d.axes = axes;
        if (next.runRanges) app.blocks?.get('runs')?.unremove?.(new Set(next.runRanges.map((r) => r.run)));
        runsThen?.();
      });
    } else {
      const ghosts = await L.rehydrateGhosts(app.backend, then.ghosts), ids = new Set(ghosts.map((g) => g.id));
      // paw-49la: the project's extra (its linked beans) and the blocks (the roster's) in the step too: undoable values they
      // set outside it were never taken back by Ctrl+Z, or wiped by Ctrl+Y
      app.transact(label, () => {
        d.axes = { ...(then.asSaved || then.axes || {}) };   // asSaved: bakeLive below
        for (const k of UNDOABLE) d[k] = then[k] ?? EMPTY(k);
        d.ghosts = [...ghosts, ...d.ghosts.filter((g) => !ids.has(g.id))];
        this.#runIds = new Set([...(this.#runIds || []), ...runIdsOf(d.ghosts)]);   // a run brought back is not a track landing
        app.blocks?.get('runs')?.unremove?.(ids);
        d.project = { ...(d.project || {}), extra: then.project?.extra || {}, settings: then.project?.settings || {}, meta: then.project?.meta ?? d.project?.meta ?? null, profileId: then.project?.profileId ?? null };
        // the blocks as they were, but not the runs: those in memory are the newest (a restore drops none), and re-reading the
        // .pawruns is the 1.2 s task measured on the big project (126 MB)
        const ex = then.project?.extra || {};
        for (const [k, b] of app.blocks || []) if (k !== 'runs') { try { b.load(app, ex[k] ?? null, {}); } catch (e) { console.error('[block ' + k + ']', e); } }
        runsThen?.();
        if ((then.project?.meta?.migratedFrom ?? 5) < 5) L.bakeLive(app, cleanMicroOpts(app.settings), then);   // as on open
      });
      // paw-s49h: a run the entry had and the project lost comes back whole (frames too) from the runs file
      if (c.runRefs) await app.blocks?.get('runs')?.revive?.(c.runRefs)?.catch?.((e) => console.warn('[project] runs back:', e));
    }
    app.history.markDirty();   // written at the next tick
    app.toast(`Back to “${name}” (${new Date(c.at).toLocaleString()})${sc ? ` in ${scopeLabel(sc)} only` : ''}. {edit.undo} takes it back${before ? `; what was there is the checkpoint “${before.label}”` : ''}`, 'ok', { timeout: 7000 });
    return true;
  }

  // ---------- commit, publish (paw-up1r stage 2) ----------
  /** What changed since the last commit (or publish; else since the project's first entry), grouped by section. */
  async pendingChanges() {
    await this.flush();
    const path = this.path;
    const h = path ? await this.#history(path) : null, list = h?.list || [];
    const since = [...list].reverse().find((c) => kindOf(c) !== 'auto') || list[0] || null;
    const was = since ? await this.#entryDoc(h, since).catch(() => null) : null;
    return { ...diffDocs(was, this.#docOf(this.#text()), [since?.runRefs, this.#runRefsNow()]), since };
  }
  /** Ctrl+S: the commit dialog (features/history CommitDialog) opens on the changes since the last commit. */
  async askCommit() {
    if (!this.hasDoc || this.commitDraft) return;
    this.commitDraft = { loading: true };
    let p;
    try { p = await this.pendingChanges(); }
    catch (e) { this.commitDraft = null; this.app.toast(`Could not list the changes: ${errText(e)}`, 'error'); return; }
    if (!this.commitDraft?.loading) return;
    // settings project.unchangedSave / project.commitAsk: nothing changed -> a quiet note instead of the dialog; no note asked
    // -> commit at once (as the dialog's Commit with an empty note)
    const S = this.app.settings;
    if (nothingNew(p) && S.get('project.unchangedSave') === 'toast') { this.commitDraft = null; this.app.toast('Nothing changed since the last commit', 'quiet'); return; }
    if (!nothingNew(p) && S.get('project.commitAsk') === false) { this.commitDraft = null; return this.commit({ diff: p }); }
    this.commitDraft = p;
  }
  cancelCommit() { this.commitDraft = null; }
  /** paw-4onkx: the project page's details of the open document (app/details.js): one undo step, written as any change is. -> changed */
  setDetails(details) {
    const app = this.app, next = cleanDetails(details) ?? undefined;
    if (JSON.stringify(next) === JSON.stringify(app.doc.project?.extra?.details)) return false;
    app.transact('Edit details', () => app.doc.write('details', next));
    return true;
  }
  /** paw-4onkx: the project's status (WIP / Draft / Final, its newest entry that has one), null for none. */
  get status() { return statusOf(this.checkpoints); }
  /** A commit: a named entry of the history that is never pruned. note: optional; diff: what the dialog showed (its scope).
   *  -> the entry | null */
  async commit({ note = '', diff = null, status = null } = {}) {
    const app = this.app;
    this.commitDraft = null;
    if (!this.hasDoc) return null;
    if (this.busy) { app.toast(`Not committed: still busy (${this.busy}). Commit again when it finishes.`, 'warn'); return null; }
    if (!this.path) app.history.markDirty();   // a document never written gets its place first
    await this.flush();
    if (!this.path) { app.toast('Not committed: the project could not be written', 'error'); return null; }
    if (this.readOnly) { app.toast(`Not committed: ${L.fileName(this.path)} is ${this.readOnly}`, 'warn'); return null; }
    diff ||= await this.pendingChanges().catch(() => null);
    if (nothingNew(diff) && !(status && status !== this.status)) { app.toast('Nothing changed since the last commit', 'quiet'); return null; }
    const c = await this.#queue(() => this.#checkpointNow('Commit', { kind: 'commit', note: String(note || '').trim(), diff, status })).catch((e) => { app.toast(`Not committed: ${errText(e)}`, 'error'); return null; });
    if (c) this.#noteRecent();   // paw-4onkx: the page's card (its status is read from the history)
    if (c) app.toast(`Committed${c.scope ? ' ' + scopeLabel(c.scope) : ''}${c.note ? `: “${c.note}”` : ''}`, 'ok');
    return c;
  }
  /** Rename / annotate an entry (its note). */
  async annotateCheckpoint(id, note) {
    const { h, c } = this.#entry(id);
    if (!c || this.readOnly) return false;
    const n = String(note || '').trim();
    h.list = h.list.map((x) => (x.id === id ? (n ? { ...x, note: n } : (({ note: _, ...r }) => r)(x)) : x));
    await this.#queue(() => this.#writeIndex(h));
    return true;
  }
  /** Delete an entry (its snapshot goes; a published version's funscripts stay where they are). */
  async deleteCheckpoint(id) {
    const { h, c } = this.#entry(id);
    if (!c || this.readOnly) return false;
    h.list = h.list.filter((x) => x.id !== id);
    await this.#queue(async () => { await this.#writeIndex(h); await quiet(this.app.backend.remove(L.joinPath(h.dir, id + '.pawproj'))); });
    return true;
  }
  /** Compare: the entry's script, every axis, as a ghost over the current one (one entry at a time; again = off). The stroke
   *  as it played: tracked shots and hand edits in (playedStroke's ceiling: no fills, holds, eases or modifiers). -> on */
  async compareCheckpoint(id) {
    const app = this.app, d = app.doc, { h, c } = this.#entry(id);
    const others = d.ghosts.filter((g) => g.source?.kind !== 'checkpoint');
    if (!c || d.ghosts.some((g) => g.source?.kind === 'checkpoint' && g.source.id === id)) { d.ghosts = others; return false; }
    let then;
    const gen = this.#gen;
    try { then = await this.#entryDoc(h, c); } catch (e) { app.toast(`That entry could not be read: ${errText(e)}`, 'error'); return false; }
    if (gen !== this.#gen) return false;
    const stroke = handScript(L.playedStroke(then, then.shots, then.runRanges, then.bakedEmpty, then.project?.extra?.links, then.marks), then.fx);
    const axes = Object.entries({ ...then.axes, stroke }).filter(([, s]) => s?.length);
    if (!axes.length) { app.toast('That version has no points to compare', 'warn'); return false; }
    const name = bareName(c.note || c.label);
    // paw-49la: the list as it is now (a run that landed during the read stays), not as it was before it
    d.ghosts = [...d.ghosts.filter((g) => g.source?.kind !== 'checkpoint'), ...axes.map(([axis, script]) => ({
      id: `cmp-${id}-${axis}`, name: `${name} · ${new Date(c.at).toLocaleString()}`, color: '#c9a0ff', script, visible: true, pinned: true, axis, source: { kind: 'checkpoint', id, axis } }))];
    return true;
  }
  /** The comparing entry's id | null. */
  get comparing() { return this.app.doc.ghosts.find((g) => g.source?.kind === 'checkpoint')?.source.id ?? null; }

  /** Publish: the ONLY write of the funscripts beside the video. Each is stamped with metadata.pawscript.publish {version
   *  (n + 1), commit (the history entry of this very state), date, build}; the project records it (published, scriptFiles)
   *  and a 'publish' entry holds that state, so every published file maps to a restorable one. Nothing changed since the
   *  last publish and its files are still vN on disk: said, nothing written; the document is unchanged but a file is not vN
   *  (an Export replaced it, paw-5vp4): vN is written again. An axis file an earlier publish wrote that this one does not (its
   *  axis emptied or removed) goes to the Recycle Bin. A target that is the file of the project's reference ghost is refused
   *  (paw-ucbp); alt: such targets get their .pawscript name (project-logic.js altPathOf) instead. -> bool */
  async publish(opts = {}) {
    // held from the first await to the end (the remove offer included): busy is set only after the flush, and two publishes
    // past it would write the same .paw.part at once
    if (this.#publishing) { this.app.toast('Not published: still busy (publish). Publish again when it finishes.', 'warn'); return false; }
    this.#publishing = true;
    try { return await this.#publishNow(opts); } finally { this.#publishing = false; }
  }
  #publishing = false;
  async #publishNow({ alt = false } = {}) {
    const app = this.app, d = app.doc;
    if (this.busy) { app.toast(`Not published: still busy (${this.busy}). Publish again when it finishes.`, 'warn'); return false; }
    if (!Object.values(finalAxes(app)).some((s) => s?.length)) { app.toast('Nothing to publish: every axis is empty', 'warn'); return false; }   // paw-x7w7: live runs count
    if (!this.path) app.history.markDirty();
    await this.flush();
    const path = this.path, base = this.base;
    if (!path || !base) { app.toast('Not published: the project could not be written', 'error'); return false; }
    if (this.readOnly) { app.toast(`Not published: ${L.fileName(path)} is ${this.readOnly}`, 'warn'); return false; }   // paw-49la: its funscripts are that window's too
    // paw-tghb8: with a Paw folder set, one .paw into it and nothing beside the video. With none (the library is where new projects go),
    // the scripts go beside the video as any project's; a video that lies in the library itself (Stash's) has no beside
    if (this.isLibrary && (String(app.settings.get('paw.folder') || '').trim() || isLibraryPath(base, this.#libRoot))) return this.#publishPaw();
    // paw-62ia2: the video's folder is read-only for Pawscript (the writers' own check): the export dialog asks where instead
    if (await refused(app.backend, axisPath(base, 'stroke'))) return this.exportDialog({ publishWhy: "Publish writes next to the video, and Pawscript won't write there." });
    this.busy = 'publish';
    try {
      await this.#q;
      await this.#followVideo();
      const axes = finalAxes(app), key = publishKey(axes, d.bookmarks, detailsOf(app)), was = this.published, same = was?.key === key;
      const h = await this.#history(path), now = new Date();
      // same document as vN (paw-5vp4): vN again, same version and entry, if a file beside the video is no longer it
      const id = same ? was.commit : this.#newId(h);
      const version = same ? was.version : Math.max(was?.version || 0, ...h.list.map((c) => (kindOf(c) === 'publish' && c.version) || 0)) + 1;
      const publish = { version, commit: id, date: (same && was.at ? new Date(was.at) : now).toISOString(), build: APP_BUILD.commit || null };
      const refs = this.#refs();
      const { items, skipped } = L.saveItems({ axes, bookmarks: d.bookmarks, files: d.files, prov: { ...this.#prov(path), publish, now } }, base);
      for (const it of items) it.unchanged = false;
      const free = (it) => L.freeAxisPath(base, it.axis, L.heldPaths(d.ghosts));   // paw-hci9m: the .pawscript name may be a reference too
      if (alt) for (const it of L.overReference(items, d.ghosts)) it.path = free(it);
      const stale = L.staleAxisFiles((await L.discover(app.backend, base, { held: L.heldPaths(d.ghosts) })).found, items, new Set(h.list.filter((c) => kindOf(c) === 'publish').map((c) => c.id)));
      if (same && !stale.length) {
        const cur = await L.readCurrent(app.backend, items.map((it) => it.path));
        if (items.every((it) => L.publishedOf(cur[L.pathKey(it.path)], it.raw) === version)) { app.toast(`v${version} is published: nothing changed since`, 'quiet'); return true; }
      }
      const over = L.overReference(items, d.ghosts);
      if (over.length) {
        const to = over.map((it) => L.fileName(free(it))).join(', ');
        app.toast(`Not published: ${refLine(over)}`, 'warn', { timeout: 15000, action: { label: `Publish as ${to}`, run: () => this.publish({ alt: true }) } });
        return false;
      }
      let picked = null;
      const res = await L.writeFiles({ backend: this.be, items, shas: this.#shas, ask: async (cf) => { picked = { choice: await this.#askConflicts(cf), conflicts: cf }; return picked.choice; }, keep: app.settings.get('backup.keep') });
      if (res.canceled) {
        if (picked?.choice === 'reload' || picked?.choice === 'ghost') { this.busy = ''; await this.#onConflictChoice(picked); }
        else app.toast('Not published', 'quiet');
        return false;
      }
      this.#recordWritten(res.written, refs);
      if (res.failed) { this.#reportFailure('Publish', res); return false; }
      // paw-f4i2: published only once the project records it (and its entry): else vN is neither said nor taken, the next
      // Publish writes it again. In the write queue, so the history index never takes two writes at once
      this.published = same ? was : { version, commit: id, at: now.getTime(), key };
      app.history.markDirty();
      const gen = this.#gen, r = await this.#queue(async () => {
        const w = await this.#writeProject(gen);
        // the project records vN: it is taken even if its history entry cannot be written (the file maps to the project then)
        if (w.ok && !same) await this.#checkpointNow(`Published v${version}`, { kind: 'publish', id, version, text: this.#lastText }).catch((e) => console.warn('[project] publish entry:', e));
        return w;
      }).catch((e) => failed(errText(e)));
      const names = res.plan.map((it) => L.fileName(it.path)).join(', ');   // where they went: a conflict's Save as moves an item
      if (!r.ok) {
        if (gen === this.#gen && this.published?.version === version) this.published = was;
        if (!r.stale) app.toast(`Not published: ${names} ${items.length === 1 ? 'is' : 'are'} written, but ${L.fileName(path)} could not record v${version} (${r.why}). Publish again once it can be written.`, 'error', { timeout: 0 });
        return false;
      }
      // paw-5vp4: an earlier publish's file for an axis this one has not (a multi-axis player would load it with vN)
      const gone = [], moved = new Set();
      let stuck = false;
      for (const f of stale) {
        try { const where = await this.be.removeRecoverably(f.path); moved.add(L.pathKey(f.path)); gone.push(`${L.fileName(f.path)} moved to ${where === 'recycle-bin' ? theBin() : where}`); }
        catch (e) { stuck = true; gone.push(`${L.fileName(f.path)} could not be moved (${errText(e)})`); }
      }
      // the axis no longer has a file (Pack reads the published scripts through d.files)
      if (moved.size) d.files = Object.fromEntries(Object.entries(d.files).filter(([, f]) => !moved.has(L.pathKey(f?.path || ''))));
      app.usage?.note('project:publish', { version, files: res.written.length });
      const bare = noScriptLine(axes.stroke, d.timeline);
      app.toast(`Published v${version}${same ? ' again' : ''}: ${names}${bare ? `. ${bare}` : ''}${skipped.length ? `\nNot published (no file name): ${skipped.join(', ')}` : ''}${gone.length ? `\nNot in v${version}: ${gone.join(', ')}` : ''}${res.backups.length ? `\nOriginals kept as ${res.backups.map(L.fileName).join(', ')}` : ''}`, stuck ? 'warn' : 'ok', { timeout: 10000, action: showInFolder(this.be, res.written[0]?.path || res.plan[0]?.path) });
      return true;
    } catch (e) {
      app.toast(`Publish failed: ${errText(e)}`, 'error', { timeout: 0 });
      return false;
    } finally { this.busy = ''; }
  }
  /** paw-tghb8: Publish of a library project: the same version, commit and entry bookkeeping as publish(), but the scripts go
   *  out as one .paw in the Paw folder (paw-publish.js), written as <name>.paw.part and renamed over it. Nothing is written
   *  beside the video, so no axis file there is stale. source.json records the .paw (pack: {path, at}). -> bool */
  async #publishPaw() {
    const app = this.app, d = app.doc, path = this.path, folder = String(app.settings.get('paw.folder') || '').trim();
    if (!folder) {
      app.toast('Not published: set the Paw folder in Settings first', 'warn', { timeout: 12000, action: { label: 'Open settings', run: () => import('../features/settings/commands.js').then((m) => m.openSettingsAt(app, 'Projects & tabs')) } });
      return false;
    }
    const names = packNames({ video: d.media?.path || null, project: path }), srcPath = L.joinPath(L.dirName(path), SOURCE_FILE);
    let source;
    try { source = readSource(await app.backend.readText(srcPath)); } catch (e) { app.toast(`Not published: ${SOURCE_FILE} in the library folder can't be read (${errText(e)})`, 'error', { timeout: 0, tip: srcPath }); return false; }
    if (!source) { app.toast(`Not published: ${SOURCE_FILE} in the library folder isn't a library source file`, 'error', { timeout: 0, tip: srcPath }); return false; }
    this.busy = 'publish';
    try {
      // the video that goes in, which may not be source.json's any more (Locate video): only a .paw that holds this one is replaced
      const plays = d.media?.path ? await app.backend.fileOshash(d.media.path).catch(() => null) : null;
      const dest = await pawDest(app.backend, folder, names.pack, plays, names.video);
      let why = null;
      try { why = await app.backend.writeRefusal?.(dest); } catch { /* a shell that cannot say: the write will */ }
      if (why) { app.toast(`Not published: Pawscript won't write to ${folder} (${why})`, 'error', { timeout: 0 }); return false; }
      // Stash's original of this video, looked up before the .paw exists: a new Stash scene is right only when it has none
      let pre = null, stashNote = null;
      try { pre = await stashBefore(app, source); } catch (e) { stashNote = `Stash couldn't be checked (${errText(e)}), so it wasn't asked to add it and removing the original wasn't offered`; }
      await this.#q;
      const axes = finalAxes(app), key = publishKey(axes, d.bookmarks, detailsOf(app)), was = this.published, same = was?.key === key;
      const h = await this.#history(path), now = new Date();
      const id = same ? was.commit : this.#newId(h);
      const version = same ? was.version : Math.max(was?.version || 0, ...h.list.map((c) => (kindOf(c) === 'publish' && c.version) || 0)) + 1;
      const publish = { version, commit: id, date: (same && was.at ? new Date(was.at) : now).toISOString(), build: APP_BUILD.commit || null };
      const res = await publishPaw(app, { publish, dest });
      // paw-f4i2: published only once the project records it (and its entry), as publish() does
      this.published = same ? was : { version, commit: id, at: now.getTime(), key };
      app.history.markDirty();
      const gen = this.#gen, r = await this.#queue(async () => {
        const w = await this.#writeProject(gen);
        if (w.ok && !same) await this.#checkpointNow(`Published v${version}`, { kind: 'publish', id, version, text: this.#lastText }).catch((e) => console.warn('[project] publish entry:', e));
        return w;
      }).catch((e) => failed(errText(e)));
      const name = L.fileName(res.path);
      if (!r.ok) {
        if (gen === this.#gen && this.published?.version === version) this.published = was;
        if (!r.stale) app.toast(`Not published: ${name} is written, but ${L.fileName(path)} could not record v${version} (${r.why}). Publish again once it can be written.`, 'error', { timeout: 0 });
        return false;
      }
      try { await writeSource(app.backend, L.dirName(path), { ...source, pack: { path: res.path, at: now.getTime() } }); }
      catch (e) { res.notes.push(`${SOURCE_FILE} could not record where the .paw is (${errText(e)})`); }
      if (stashNote) res.notes.push(stashNote);
      app.usage?.note('project:publish', { version, files: 1 });
      const bare = noScriptLine(axes.stroke, d.timeline);
      app.toast(`Published v${version}${same ? ' again' : ''} as ${name}${bare ? `. ${bare}` : ''}${res.notes.length ? `. ${res.notes.join('. ')}` : ''}${res.noShots ? `. ${res.noShots}` : ''}`, res.notes.length ? 'warn' : 'ok', { timeout: 10000, tip: res.path, action: { label: 'Show in folder', run: () => app.backend.reveal(res.path) } });
      this.busy = '';   // the .paw is out: waiting for Stash doesn't hold the project
      // the remove offer: only once Stash took the .paw where it belongs, or when Stash isn't involved at all
      const pick = pre ? await stashPickup(app, { pre, video: names.video, pawPath: res.path }) : null;
      if ((pre && !pick) || stashNote) return true;
      try {
        const ctx = await removeCtx(app, { source: { ...source, pack: { path: res.path, at: now.getTime() } }, pick, folder: L.dirName(path) });
        // asked once per project: "Leave it" (or a dismissed dialog) is its answer, so v2, v3... never ask again (project extra.removeAsked)
        const asked = !!app.doc.project?.extra?.removeAsked, choice = ctx && !asked && (await offerRemove(app, ctx));
        if (ctx && !asked) { const pr = app.doc.project || {}; app.doc.project = { ...pr, extra: { ...(pr.extra || {}), removeAsked: true } }; }
        if (choice) await removeOriginal(app, ctx, choice);
        // the video it plays went: open it again, so it plays the copy unpacked from the .paw (#fromPack) instead of a missing file
        const playing = app.doc?.media?.path;
        if (choice && choice !== 'leave' && this.path === path && playing && !(await this.#exists(playing))) { await this.flush(); await this.openProject(path, { force: true }); }
      } catch (e) { app.toast(`Couldn't offer to remove the original video: ${errText(e)}`, 'error', { timeout: 0 }); }
      return true;
    } catch (e) {
      if (['no_fingerprint', 'bean_off', 'private'].includes(e?.code)) app.toast(`Not published: ${e.message}`, 'error', { timeout: 0 });
      else if (e?.code === 'canceled') app.toast('Publish canceled, the Paw folder is unchanged', 'quiet');
      else app.toast(`Publish failed: ${errText(e)}. The Paw folder is unchanged`, 'error', { timeout: 0 });
      return false;
    } finally { if (this.busy === 'publish') this.busy = ''; }   // released before the Stash wait: another command may hold it now
  }
  /** At open: the published version the project records (or its newest publish entry); a project from before Publish whose
   *  funscripts are exactly what Pawscript last wrote (scriptFiles) adopts them as v1. */
  #publishedFrom(stored, found, scriptFiles) {
    const list = this.#hist?.list || [], last = [...list].reverse().find((c) => kindOf(c) === 'publish');
    const own = stored && Number.isInteger(stored.version) && stored.version > 0 ? { version: stored.version, commit: stored.commit ?? null, at: +stored.at || 0, key: stored.key ?? null, ...(stored.adopted ? { adopted: true } : {}) } : null;
    if (own && (!last || own.version >= last.version)) return own;
    if (last) return { version: last.version, commit: last.id, at: last.at, key: null };
    const known = Object.fromEntries((Array.isArray(scriptFiles?.files) ? scriptFiles.files : []).map((x) => [L.pathKey(x?.path || ''), x?.sha256]));
    const files = Object.values(found || {}), prov = files.map((f) => readProvenance(f.parsed?.raw));
    if (!files.length || !files.every((f, i) => known[L.pathKey(f.path)] === f.sha256 && prov[i].kind === 'pawscript')) return null;
    return { version: 1, commit: null, at: Math.max(0, ...prov.map((p) => Date.parse(p.written) || 0)) || Date.now(), key: null, adopted: true };
  }

  // ---------- resume (paw-bztd) ----------
  #resumeJson = null;
  /** The resume store {last: the document open at quit, docs: {pathKey: state}}: localStorage, else memory. fn changes it. */
  #store(fn) {
    const st = this.app.settings?.storage;
    let s = this.#mem;
    if (st) { try { s = JSON.parse(st.getItem(RESUME) || 'null') || { last: null, docs: {} }; } catch { s = { last: null, docs: {} }; } }
    s.docs ||= {};
    if (!fn) return s;
    fn(s);
    // paw-juqk: at most 60 documents and RESUME_CHARS in all, the oldest going first (the store shares the origin's quota with
    // the settings: it must never crowd them out)
    const old = Object.keys(s.docs).sort((a, b) => (s.docs[a].at || 0) - (s.docs[b].at || 0));
    while (old.length > 60) delete s.docs[old.shift()];
    let text = JSON.stringify(s);
    while (text.length > RESUME_CHARS && old.length) { delete s.docs[old.shift()]; text = JSON.stringify(s); }
    if (st) { try { st.setItem(RESUME, text); } catch (e) { console.warn('[project] resume not kept:', e); } } else this.#mem = s;
    return s;
  }
  /** Where the owner is in the open document (shaped per document, for several open at once: paw-shgb). */
  #resumeOf() {
    const a = this.app, p = a.player, d = a.doc, T = first(timelineMods, 'tlFor')?.(a), tr = first(trackingMods, 'peekTracking')?.(a);
    return {
      t: Math.round(p.displayMs ?? p.timeMs ?? 0), view: a.view, mode: a.mode, axis: d.activeAxis,
      sel: { axis: d.selection?.axis, ats: d.selection?.ats?.size <= RESUME_SEL ? [...d.selection.ats] : [] },   // never the I-O range: session state (QA walk: a stale one was tracked by T)
      loop: p.loop || null, rate: p.rate, video: p.view || null,
      tl: T ? { scene: T.scene, shots: T.shots, fx: T.fx } : null, run: tr?.selectedId || '',
    };
  }
  /** paw-juqk: written only when it changed, and not while the video plays (the tick); leaving and unload always (force). */
  #noteResume(force = false) {
    const k = this.hasDoc && this.#recentPath;
    // paw-zrru: not while a document opens: its loaded state (playhead 0, the whole view) would replace the entry #resume reads
    if (!k || (!force && (this.app.player?.playing || this.busy === 'open'))) return;
    let s;
    try { s = JSON.stringify([k, this.#resumeOf()]); } catch { return; }
    if (s === this.#resumeJson) return;
    this.#resumeJson = s;
    const r = JSON.parse(s)[1];
    this.#store((st) => { st.docs[L.pathKey(k)] = { ...r, at: Date.now() }; st.last = k; });
  }
  /** After an open: back where the owner was in it (an older project without a resume entry: its saved view / playhead). */
  #resume(key, pd) {
    const r = this.#store().docs[L.pathKey(key)] || (pd?.view || pd?.playheadMs != null ? { view: pd.view, t: pd.playheadMs } : null);
    if (r) this.#applyResume(r);
    else this.app.setMode(MODES[0]);   // a new project, or one never opened here: the Scenes tab (owner 2026-12-05)
    first(trackingMods, 'peekTracking')?.(this.app)?.adoptOldRanges?.(r?.run || '');   // paw-05cg: after the selection is back
    this.#resumeJson = null;
    this.#store((s) => { s.last = key; });
  }
  #applyResume(r) {
    if (!r) return;
    const a = this.app, p = a.player, d = a.doc, gen = this.#gen, ok = (x) => x && x.t1 > x.t0;
    try {
      if (r.mode && r.mode !== a.mode) a.setMode(r.mode);
      if (r.axis && d.axes[r.axis]) a.setActiveAxis(r.axis);
      if (r.sel?.ats?.length && d.axes[r.sel.axis]) { const have = new Set(d.axes[r.sel.axis].map((x) => x.at)); a.select(r.sel.ats.filter((t) => have.has(t)), r.sel.axis); }
      if (Number.isFinite(r.rate)) p.setRate?.(r.rate);
      if (ok(r.loop)) p.setLoop?.({ t0: r.loop.t0, t1: r.loop.t1 });
      if (r.video && 'view' in p) p.view = { ...p.view, ...r.video };
      if (r.view) a.setView(r.view);
      const T = first(timelineMods, 'tlFor')?.(a), n = d.shots?.length || 0;   // this document's own (it may open in a hidden tab)
      if (T && r.tl) {
        if (r.tl.scene < n) T.scene = r.tl.scene;
        T.shots = (r.tl.shots || []).filter((i) => i < n);
        const fx = d.fx?.find((x) => x.id === r.tl.fx);
        if (fx?.on) T.mark = fx.on; else if (fx) T.fx = fx.id;   // Dec 23: a script edit is its mark now
      }
      const tr = first(trackingMods, 'peekTracking')?.(a);
      if (tr && r.run && d.ghosts.some((g) => g.id === r.run)) tr.select(r.run);
      // the playhead once the video can seek (and the view again: the duration may only be known then)
      if (Number.isFinite(r.t)) (async () => {
        // a video loading (features/video), not a bare clock; a tab opened in the background has no <video> yet: its clock takes
        // the time now and the pane shows that frame when it mounts (paw-shgb)
        const waits = () => !p.ready && ('url' in p ? !!p.url && !!p.el : !!p.el);
        for (let i = 0; i < 200 && waits() && gen === this.#gen; i++) await new Promise((res) => setTimeout(res, 50));
        if (gen !== this.#gen) return;
        await p.seek(r.t, { exact: true });
        if (r.view && gen === this.#gen) a.setView(r.view);
      })().catch((e) => console.warn('[project] resume:', e));
    } catch (e) { console.warn('[project] resume:', e); }
  }

  // ---------- app-data snapshots: the net when the project cannot be written ----------
  /** What a snapshot or a copy holds is the document now: its undoable parts, ghosts, media, project and blocks. */
  #keepKey() {
    const d = this.app.doc;
    return [...this.#refs(), d.ghosts, d.project, this.#persistState().json];
  }
  /** -> true when app data holds the document as it is now (written now and read back, or already) */
  async #autosaveNow(force) {
    const d = this.app.doc, be = this.app.backend;
    if (!d.dirty || typeof be.autosaveWrite !== 'function' || (!force && (this.busy === 'save' || this.busy === 'open'))) return false;
    const key = this.#keepKey();
    if (!force && this.#snapKey && key.every((v, i) => v === this.#snapKey[i])) return !!this.keptIn;
    try {
      const blocks = this.app.saveBlocks?.(), session = this.#session;
      const content = L.autosaveContent(d, { projectPath: this.path, base: this.base, view: this.app.view, playheadMs: playheadFrameStart(this.app.player), blocks: { ...(blocks || {}), scriptFiles: this.#scriptFiles() }, blockKeys: [...(this.app.blocks?.keys() || []), 'scriptFiles'], lib: this.path ? null : this.#lib });
      const snap = await be.autosaveWrite({ projectPath: this.path, session, title: this.name || 'Untitled', content, keep: 10 });
      // paw-f4i2: kept only once it reads back the same (a full or failing disk can take a write and keep nothing)
      if (!snap?.path || (typeof be.readText === 'function' && (await be.readText(snap.path)) !== content)) throw new Error('the snapshot does not read back');
      // tracking: runs.pawruns, only when runs changed; never another document's runs (a load waits for this; belt and braces)
      if (session === this.#session) await this.app.blocksAutosaved?.(L.dirName(snap.path));
      if (session === this.#session) { this.#noteRecent(blocks); this.keptIn = snap.path; }
      this.#sessions.add(this.#session);
      this.#snapped = true;
      if (this.#autosaveFailed) { this.#autosaveFailed = false; this.app.toast('Autosave works again', 'quiet'); }
    } catch (e) {
      this.keptIn = '';
      this.#snapKey = null;
      if (!this.#autosaveFailed) { this.#autosaveFailed = true; this.app.toast(`Autosave failed: ${errText(e)}`, 'warn'); }
      return false;
    }
    this.#snapKey = key;
    this.lastAutosave = Date.now();
    return true;
  }

  /** After a clean write / save / revert: drop this document's app-data snapshots (its project's, and its untitled sessions'). */
  async #clearAutosaves() {
    const be = this.app.backend;
    if (typeof be.autosaveList !== 'function') return;
    try {
      for (const c of await be.autosaveList(this.path)) {
        if ((c.project_path && this.path && L.pathKey(c.project_path) === L.pathKey(this.path)) || this.#sessions.has(c.session)) await quiet(be.autosaveClear(c.id));
      }
    } catch (e) { console.warn('[project] autosaves not cleared:', e); }
    this.#snapKey = null;
    this.keptIn = '';
  }
}


/** The object the shell mounts as app.project. */
export function createProject(app) { return new Project(app); }
