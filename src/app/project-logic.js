// project-logic.js -- the project layer's decisions and its file pipeline, in plain JS so node can test it
// (test/app-project.test.mjs). project.svelte.js asks the user and moves state in and out of app.doc.
//
// Safety (outline section 11) is split with the native side (src-tauri/API.md):
//   - every user document goes through backend.writeWithBackup: atomic, first overwrite of a file Pawscript did
//     not write is copied to name.bak, our own previous versions go to rolling backups in app data
//   - here: `shas` (pathKey -> sha256 we last read/wrote there this session). A target whose content is not that
//     (appeared since open, or changed by another program) is a `conflict` the user must confirm; the write then
//     still passes the sha the user saw as expectedSha256, so a change in between is caught natively too
//   - a file whose script we did not change is not rewritten; empty axes are never written
//   - the first failure stops the save and is reported by path
// An empty file counts as absent.

import { posAt } from '../lib/core/script.js';
import { cutsOf } from '../lib/join.js';
import { detailClean } from '../lib/detail.js';
import { normShots, shotsFromSaved, scenesFromSaved, splitShotAt } from '../features/timeline/shotlist.js';
import { normMarks, newMarkId, insertBase, repositions } from '../features/timeline/marks.js';
import { oldActions, oldEndings } from '../features/timeline/old-acts.js';
import { marksFromFx, markScripts, ownedFxFor, followOwners, spanOf, knotsAsCycles } from '../features/timeline/owned-fx.js';
import { singleThrob, EVENT_KINDS, isPointFx, isPushFx, spliceOn } from '../lib/fx.js';
import { TAG } from '../features/timeline/acts.js';
import { parseFunscript, serializeFunscript, axisName, axisPath, parseAxisFile, discoverAxes, buildExports,
  parse as parseProject, serialize as serializeProject } from '../lib/io/index.js';
import { stamp, unstamped, readProvenance, authorOf } from '../lib/provenance.js';
import { withDetails } from './details.js';
import { normRanges, fromLinks } from '../lib/run-ranges.js';
import { segmentsOf } from '../lib/plays.js';
import { silentSpansIn } from '../features/timeline/read.js';
import { deriveOf, deriveClean } from '../lib/rederive.js';
import { normEmpty, liveSpans, composeLive, bakeSpans, hasIn } from '../lib/script-of.js';
import { normRenorm } from '../lib/renorm.js';
import { linkFor } from '../lib/runs.js';
import { normLive } from '../features/tracking/live-action.js';
import { normCleared } from '../lib/cleared.js';
import { TAXONOMY, toTaxonomy3, xToEntity, whoName, clipSection, refoundHis } from '../features/tracking/groups.js';
import { REF_SERIES, isRef, nextRefColor } from '../lib/analyze/refdiff.js';

/** Every axis the app knows, by name (sibling files are looked for for each). */
export const ALL_AXES = ['stroke', 'roll', 'pitch', 'twist', 'surge', 'sway', 'vib', 'valve', 'suck', 'lube', 'v8', 'v9'];
/** What ffmpeg reads (no ogv: its Theora decoder fails on what today's encoder writes); one the window cannot play gets a proxy (player.svelte.js). In the order a script's video is looked for. */
import { VIDEO_EXT } from '../lib/video-ext.js';
export { VIDEO_EXT };
/** The finish block a project gets when it has none of its own. */
const FINISH_SAVED = Object.freeze({ autorange: false });
/** Extra top-level key in autosave content only: which video / funscript base an untitled snapshot belongs to. */
export const AUTOSAVE_OF = 'pawscriptAutosaveOf';
export const AUTOSAVE_LIB = 'pawscriptAutosaveLib';   // paw-tghb8: an unplaced document bound for the library: {source}

// ---------- paths ----------
export const pathKey = (p) => String(p).replace(/\\/g, '/').toLowerCase();
export const fileName = (p) => String(p).split(/[\\/]/).pop();
/** The computer a network path is on ('\\nas\v\a.mp4', '\\?\UNC\nas\v\a.mp4' -> 'nas'), '' for a path on this one. */
export const hostOf = (p) => (/^(?:\/\/+|\/\?\?\/)(?:[?.]\/+)?(?:globalroot\/device\/mup\/+|unc\/+)?([^/]+)/.exec(pathKey(p))?.[1] || '').replace(/^[a-z]:$/, '');
export const dirName = (p) => { const s = String(p), i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')); return i < 0 ? '' : s.slice(0, i); };
export const stem = (p) => String(p).replace(/\.[^.\\/]+$/, '');
export const extOf = (p) => { const m = /\.([^.\\/]+)$/.exec(String(p)); return m ? m[1].toLowerCase() : ''; };
/** dir + name with the dir's own separator; '..' segments resolved. */
export function joinPath(dir, name) {
  if (!dir) return name;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  const out = [];
  for (const part of (dir + '/' + name).split(/[\\/]/)) {
    if (part === '..' && out.length > 1) out.pop(); else if (part !== '.') out.push(part);
  }
  return out.join(sep);
}

/** Dropped / picked paths by kind. */
export function classifyPaths(paths) {
  const out = { projects: [], videos: [], funscripts: [], other: [] };
  for (const p of paths || []) {
    const e = extOf(p);
    (e === 'pawproj' ? out.projects : e === 'funscript' ? out.funscripts : VIDEO_EXT.includes(e) ? out.videos : out.other).push(p);
  }
  return out;
}

/** The funscripts of a classified set (classifyPaths) that are not its first video's own. */
export const foreignScripts = (c) => c.funscripts.filter((f) => pathKey(parseAxisFile(f, c.videos[0])?.base || '') !== pathKey(stem(c.videos[0])));

/**
 * Probe -> app media. Takes the native media_probe shape ({duration_ms, video:{fps, is_vfr, display_width, ...,
 * rotation}}) or the sidecar's ({duration_ms, fps, is_vfr, width, height}); null = unknown (player fills duration).
 */
export function mediaFrom(path, m) {
  const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const v = m?.video || m || {};
  let w = pos(v.display_width) || pos(v.width), h = pos(v.display_height) || pos(v.height);
  if (!pos(v.display_width) && (v.rotation === 90 || v.rotation === 270)) [w, h] = [h, w];   // display_*: turned already (media.rs)
  const dur = pos(m?.duration_ms) || pos(v.duration_ms);
  // hasAudio: true / false from ffprobe (has_audio), null when unknown (sidecar probe)
  const fr = v.fps_rational, fpsRational = fr && +(fr.num ?? fr[0]) > 0 && +(fr.den ?? fr[1]) > 0 ? { num: +(fr.num ?? fr[0]), den: +(fr.den ?? fr[1]) } : null;
  return { path, name: fileName(path), durationMs: dur ? Math.round(dur) : 0, fps: pos(v.fps), isVfr: !!v.is_vfr, width: w, height: h, hasAudio: typeof m?.has_audio === 'boolean' ? m.has_audio : null,
    frameCount: pos(v.frame_count) || pos(m?.frame_count), fpsRational,
    ...(v.frame_count_exact ? { framesExact: true } : {}),   // the count the file's own index gives (an .mp4): fewer frames in it = cut off (player.svelte.js)
    ...(pos(m?.start_ms) ? { startMs: pos(m.start_ms) } : {}) };   // paw-ef73.16: the file's first frame time (a file that starts late: the <video> honors it, the app's clock counts from 0)
}

/** {text, sha256} of a file, or null when it is absent or empty. Read errors of an existing file throw. */
export async function readMaybe(backend, path) {
  if (!(await backend.exists(path))) return null;
  const f = await backend.readFile(path);
  return f && f.text && f.text.trim() ? { text: f.text, sha256: f.sha256 } : null;
}

// ---------- open ----------
/**
 * Sibling axis files of `base` (a video path, or any path with the same stem): backend.listDir(dir, {stem, ext})
 * when available, else exists() on the plain and `.pawscript` name of every known axis. The `.pawscript` name
 * wins: it is the file Pawscript saved when the plain one belonged to someone else, so it holds the user's work;
 * the plain file it shadows is reported in `shadowed` and in a note.
 * -> { found: {axis: {path, text, sha256, parsed}}, unreadable: [{path, sha256, error}], notes: [string], shadowed: {axis: path},
 *      shadowNotes: [the notes about shadowed files, also in notes; the open dialog lists those files, so they go there], shadowAxis: [each note's axis],
 *      others: [paths: funscripts beside it that start with its name but are no axis of it ('clip (1).funscript'); listDir only] }
 * held: pathKeys of the files the project holds as references (heldPaths): never an axis's file (paw-hci9m). wrote[axis]: the
 * file the project last wrote for that axis (its scriptFiles): it is that axis's file when it is there, before the name order.
 */
export async function discover(backend, base, { held = new Set(), wrote = {} } = {}) {
  const dir = dirName(base);
  let cands = null, others = [];   // [{axis, path}] in preference order
  if (typeof backend.listDir === 'function') {
    try {
      const listing = (await backend.listDir(dir, { stem: fileName(stem(base)), ext: '.funscript' }))
        .map((e) => (typeof e === 'string' ? (/[\\/]/.test(e) ? e : joinPath(dir, e)) : e.path || joinPath(dir, e.name)));
      const d = discoverAxes(base, listing);
      // 'clip (1)', 'clip_v2', 'clip-alt': variants of this video's script; never 'clip2' (another video's)
      others = d.other.filter((p) => /^[^a-z0-9]/i.test(fileName(p).slice(fileName(stem(base)).length)));
      cands = Object.keys(d.found).flatMap((axis) => [...(d.alternates[axis] || []), d.found[axis]].sort((a, b) => b.alt - a.alt).map((f) => ({ axis, path: f.path })));
    } catch { cands = null; }
  }
  if (!cands) {
    const all = ALL_AXES.flatMap((axis) => [{ axis, path: axisPath(base, axis, { alt: true }) }, { axis, path: axisPath(base, axis) }]);
    const ex = await Promise.all(all.map((c) => Promise.resolve(backend.exists(c.path)).catch(() => false)));
    cands = all.filter((_, i) => ex[i]);
  }
  // the project's own record picks each axis's file: the file it last wrote for that axis first, then the name order
  const k = (c) => pathKey(c.path);
  const own = Object.entries(wrote).filter(([, p]) => !held.has(pathKey(p))).map(([axis, path]) => ({ axis, path, own: true }));
  cands = [...own, ...cands.filter((c) => !held.has(k(c)) && !own.some((b) => k(b) === k(c)))];
  const found = {}, unreadable = [], notes = [], shadowed = {}, shadowNotes = [], shadowAxis = [], ownPick = {};
  for (const c of cands) {
    if (found[c.axis]) {
      shadowed[c.axis] = c.path;
      shadowNotes.push(`${fileName(c.path)} also exists; ${fileName(found[c.axis].path)} (${ownPick[c.axis] ? 'the file this project saves to' : 'saved by Pawscript'}) was loaded instead`);
      shadowAxis.push(c.axis);
      notes.push(shadowNotes[shadowNotes.length - 1]);
      continue;
    }
    let f;
    try { f = await readMaybe(backend, c.path); } catch (e) { notes.push(`${fileName(c.path)}: could not be read (${e?.message || e})`); continue; }
    if (!f) continue;
    try {
      const parsed = parseFunscript(f.text);
      found[c.axis] = { path: c.path, text: f.text, sha256: f.sha256, parsed };
      ownPick[c.axis] = !!c.own;
      if (parsed.notes.length) notes.push(`${fileName(c.path)}: ${parsed.notes.join('; ')}`);
    } catch (e) {
      unreadable.push({ path: c.path, sha256: f.sha256, error: e.message });
      notes.push(`${fileName(c.path)}: ${e.message} (not loaded)`);
    }
  }
  return { found, unreadable, notes, shadowed, others, shadowNotes, shadowAxis };
}

/** Session sha map entries for what discover() loaded: {pathKey: sha256}. A file that could not be parsed is left
 *  out on purpose, so a save over it is a conflict the user confirms (planWrites). */
export function shasFrom(found = {}) {
  const shas = {};
  for (const f of Object.values(found)) shas[pathKey(f.path)] = f.sha256;
  return shas;
}

/** null, false, '', [] and {} (recursively; a `v` version key does not count) hold nothing worth saving. */
const deepEmpty = (v) => v == null || v === false || v === '' || (Array.isArray(v) ? v.every(deepEmpty)
  : typeof v === 'object' ? Object.entries(v).every(([k, x]) => k === 'v' || deepEmpty(x)) : false);
/** An object without its entries that hold nothing (deepEmpty): what a block or extra key really carries. */
export const meaningful = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => k !== AUTOSAVE_OF && !deepEmpty(v)));
// ghosts that are recomputed (previews) are never saved; a reference ghost is saved but reloads from its file; a run's
// secondary axes (kind 'axes', tracking/axes-derive.js) are derived again on demand
// 'checkpoint': a history entry shown to compare (paw-up1r stage 2), never part of the document
const PREVIEW_GHOST = new Set(['plan', 'graph', 'bridge-preview', 'autorange-preview', 'axes', 'checkpoint']);
// paw-wzxu: fx (the modifiers): a deleted modifier's run ghost (source.mod no longer a modifier) is not saved; it stays in memory, so an
// undo of the delete brings it back and the next save keeps it again
export const savedGhosts = (ghosts = [], fx = null) => {
  const mods = fx && new Set(fx.map((e) => e.id));
  return ghosts.filter((g) => g.source !== 'device-preview' && !PREVIEW_GHOST.has(g.source?.kind) && !(mods && g.source?.kind === 'modrun' && g.source.mod && !mods.has(g.source.mod)));
};

/**
 * What only a .pawproj can hold (funscripts carry axes and bookmarks): -> names of the non-empty parts.
 * A save without a project must not report this data as saved.
 */
export function projectOnlyData(d) {
  const out = [];
  if (d.loops?.length) out.push('loops');
  if (d.shots?.length) out.push('shots');
  if (d.marks?.length) out.push('actions');
  if (d.fx?.length) out.push('modifiers');
  if (d.finish?.autorange) out.push('autorange');
  if (Object.keys(d.repeats?.loops || {}).length) out.push('loop frames');
  if (savedGhosts(d.ghosts).some((g) => g.source?.kind !== 'reference')) out.push('tracker runs');
  const extra = d.project?.extra || {};
  for (const [k, v] of Object.entries(extra)) if (k !== AUTOSAVE_OF && k !== 'opened' && k !== 'openedMeta' && !deepEmpty(v)) out.push(k);   // opened: the as-opened copy, never work of its own
  return out;
}

// ---------- references (paw-hci9m) ----------
export { REF_SERIES, isRef, nextRefColor };
/** A reference ghost: a file drawn on its axis's lane to compare with, read-only; removable, its color a series key. */
export const refGhost = (path, script, visible, axis = 'stroke', id = 'ref', color = REF_SERIES[0], author = null) =>
  ({ id, name: fileName(path), color, script, visible, source: { kind: 'reference', path, axis, ...(author ? { author } : {}) } });
/** paw-49la: a file on disk shown to compare (changed outside Pawscript, a conflict's Compare): a reference row too, but never
 *  the project's own reference script (overReference: it is the save target). sha256: the file's, so the same file raises
 *  nothing at the next open. */
export const compareGhost = (path, script, axis = 'stroke', id = 'disk', { color = REF_SERIES[0], sha256 = null } = {}) => {
  const g = refGhost(path, script, true, axis, id, color);
  return { ...g, name: fileName(path) + ' on disk', source: { ...g.source, compare: true, ...(sha256 ? { sha256 } : {}) } };
};
/**
 * ghosts + the reference g. A reference of the same file (by path) is replaced in place: g's script and source, the old row's id
 * and name, and its `keep` keys (eye, diff, color by default). A new one gets a free id ('ref', 'ref2' / 'disk', 'disk2'), the
 * next free color when it has none, and a name no other reference has (the folder, then a number, added); its own id when free. -> the new list.
 */
export function addRef(ghosts = [], g, { keep = ['visible', 'diff', 'color'] } = {}) {
  // only a row of its kind: a compare row never takes over the owner's reference of that file (it would lose overReference's
  // protection and the next save would write over the file), nor the other way round
  const k = pathKey(g.source.path || ''), cmp = !!g.source.compare;
  const i = ghosts.findIndex((x) => isRef(x) && !!x.source.compare === cmp && pathKey(x.source.path || '') === k);
  if (i >= 0) {
    const was = ghosts[i], n = { ...g, id: was.id, name: was.name };
    for (const key of keep) if (key in was) n[key] = was[key];
    return ghosts.map((x, j) => (j === i ? n : x));
  }
  const ids = new Set(ghosts.map((x) => x.id)), stemId = g.source.compare ? 'disk' : 'ref';
  let n = 1;
  while (ids.has(stemId + (n > 1 ? n : ''))) n++;
  const id = g.id && !ids.has(g.id) ? g.id : stemId + (n > 1 ? n : '');
  const names = new Set(ghosts.filter(isRef).map((x) => x.name));
  let name = g.name;
  if (names.has(name)) name = `${g.name} (${fileName(dirName(g.source.path || '')) || 'other folder'})`;
  for (let c = 2; names.has(name); c++) name = `${g.name} ${c}`;
  return [...ghosts, { ...g, id, name, color: g.color && REF_SERIES.includes(g.color) && !ghosts.some((x) => isRef(x) && x.color === g.color) ? g.color : nextRefColor(ghosts) }];
}
/** [{at, pos}] -> [[at, pos]]: the as-opened copy kept in the project (extra.opened, paw-hci9m). */
export const packScript = (s = []) => s.map((p) => [p.at, p.pos]);
/** The project block with files [{axis, path, parsed}] as opened for editing: their points (extra.opened) and, for the .paw's
 *  as-opened bean (paw-tghb8), their names and authors (extra.openedMeta: {axis: {name, author}}). */
export function withOpened(project, list) {
  const ex = project?.extra || {}, of = (fn) => Object.fromEntries(list.map((f) => [f.axis, fn(f)]));
  return { ...(project || { path: null }), extra: { ...ex,
    opened: { ...(ex.opened || {}), ...of((f) => packScript(f.parsed.script)) },
    openedMeta: { ...(ex.openedMeta || {}), ...of((f) => ({ name: fileName(f.path), author: authorOf(f.parsed.raw) })) } } };
}
/** The old hidden copy of the file opened for editing (before paw-hci9m)? Its axis was loaded from it, so the axis has points
 *  and still holds some of its points as they were. The old "Use as reference only" made the same ghost with the axis left
 *  empty; hidden, it is a reference all the same. ponytail: a re-scripted axis that kept none of the file's points reads as
 *  a reference, a hidden row the owner can remove. */
function oldOpenedCopy(g, axes) {
  if (g.id !== 'ref' || !g.pinned || g.visible !== false || g.source.compare) return false;
  const pts = (axes?.[g.source.axis || 'stroke'] || []).map((p) => (Array.isArray(p) ? p[0] + ':' + p[1] : p.at + ':' + p.pos));
  if (!pts.length || !g.script?.length) return pts.length > 0;   // no points kept with it (an old file): the axis decides
  const have = new Set(pts), same = g.script.filter((p) => have.has(Array.isArray(p) ? p[0] + ':' + p[1] : p.at + ':' + p.pos)).length;
  return same * 10 >= g.script.length;
}
/**
 * A loaded project's ghosts, references brought up to date (paw-hci9m): the hidden pinned copy of the file opened for editing
 * (id 'ref', hidden, before paw-hci9m; oldOpenedCopy) leaves the ghosts and becomes the as-opened copy (opened: {axis: [[at,
 * pos]]}); every other reference is unpinned, deduped by path, and gets a series color if it has none. axes: the project's,
 * [[at, pos]] or [{at, pos}]. -> {ghosts, opened}
 */
export function normRefs(ghosts = [], axes = {}) {
  const opened = {};
  let out = [];
  for (const g of ghosts || []) {
    if (!isRef(g)) { out.push(g); continue; }
    const axis = g.source.axis || 'stroke';
    if (oldOpenedCopy(g, axes)) { if (g.script?.length && !opened[axis]) opened[axis] = packScript(g.script); continue; }
    const { pinned: _, ...rest } = g;   // eslint-disable-line no-unused-vars
    // paw-49la: a compare ghost from before it had its kind ('disk' ids) is one
    if (!g.source.compare && /^disk\d*_*$/.test(g.id)) rest.source = { ...g.source, compare: true };
    let name = String(g.name || fileName(g.source.path || g.id)).replace(/^Reference /, '');
    if (rest.source.compare && !/ on disk\b/.test(name)) name = fileName(g.source.path || name) + ' on disk';   // compareGhost's name
    out = addRef(out, { ...rest, name, color: REF_SERIES.includes(g.color) ? g.color : null });
  }
  return { ghosts: out, opened };
}

/** Did Pawscript write this file (its metadata.pawscript block, or the .pawscript name)? f: {path, parsed}. */
export const ourFile = (f) => /\.pawscript\.funscript$/i.test(f.path) || ['pawscript', 'changed'].includes(readProvenance(f.parsed?.raw).kind);
/**
 * Every funscript beside the video (discover: each axis's pick, the plain files a .pawscript name shadows, the variants
 * 'clip.OG', 'clip (1)', ...), read and parsed; base: the video they lie beside: {files: [{path, text, sha256, parsed, axis, ours}], notes}.
 */
export async function besideFiles(backend, disc, base = null) {
  const out = Object.entries(disc.found || {}).map(([axis, f]) => ({ ...f, axis })), notes = [];
  for (const p of [...Object.values(disc.shadowed || {}), ...(disc.others || [])]) {
    if (out.some((f) => pathKey(f.path) === pathKey(p))) continue;
    let f;
    try { f = await readMaybe(backend, p); } catch (e) { notes.push(`${fileName(p)}: could not be read (${e?.message || e})`); continue; }
    if (!f) continue;
    try { out.push({ path: p, text: f.text, sha256: f.sha256, parsed: parseFunscript(f.text), axis: parseAxisFile(p, base)?.axis || 'stroke' }); }
    catch (e) { notes.push(`${fileName(p)}: ${e.message} (not loaded)`); }
  }
  return { files: out.map((f) => ({ ...f, ours: ourFile(f) })), notes };
}
/** The open dialog's rows with their defaults: Edit for the first file Pawscript wrote on each axis (discover's pick comes first),
 *  Reference for every other file. */
export function openRows(files) {
  const taken = new Set();
  return files.map((f) => { const edit = f.ours && !taken.has(f.axis); if (edit) taken.add(f.axis); return { ...f, value: edit ? 'edit' : 'reference' }; });
}
/** Row i set to v; at most one Edit per axis, so another Edit on its axis becomes a Reference. Changes rows in place. */
export function pickRow(rows, i, v) {
  rows[i].value = v;
  if (v === 'edit') rows.forEach((r, k) => { if (k !== i && r.axis === rows[i].axis && r.value === 'edit') r.value = 'reference'; });
  return rows;
}

/** paw-hci9m: where an Edit file picked in the open dialog is saved. A variant of someone else's ('clip.OG', 'clip (1)') is the
 *  original kept beside the video, so saves go to the axis's .pawscript name and the variant stays as it is; the plain name
 *  and Pawscript's own files are saved over (the first save over a foreign file keeps a .bak). taken: pathKeys of the other
 *  files beside the video; a variant's target is never one of them (freeAxisPath). -> a path */
export function editTarget(video, f, taken = new Set()) {
  const plain = axisPath(video, f.axis), alt = axisPath(video, f.axis, { alt: true }), k = pathKey(f.path);
  if (f.ours || k === pathKey(plain) || k === pathKey(alt)) return f.path;
  return taken.has(pathKey(alt)) ? freeAxisPath(video, f.axis, taken) : alt;
}
/** The first name for an axis file beside `base` that is not in `taken` (pathKeys): its .pawscript name, the plain name, then
 *  'clip.pawscript (2).funscript', (3), ... (paw-hci9m: a file held as a reference is never the save target). -> a path */
export function freeAxisPath(base, axis, taken) {
  const alt = axisPath(base, axis, { alt: true });
  const nth = (n) => (n === 0 ? alt : n === 1 ? axisPath(base, axis) : alt.replace(/\.pawscript(?=[^\\/]*$)/, `.pawscript (${n})`));
  let n = 0;
  while (taken.has(pathKey(nth(n)))) n++;
  return nth(n);
}

/** A free axis-file name beside `path` for its axis (freeAxisPath on its video name): where a write aimed at a held file goes.
 *  taken: pathKeys (with path's own when it is held); axis: the axis it holds, when known. -> a path | null (not an axis file) */
export function freeFor(path, taken, axis = null) {
  const a = axisFileOf(path, axis);
  return a ? freeAxisPath(a.base + '.x', a.axis, taken) : null;
}
/** paw-hci9m: THE guard. backend, its writes (writeWithBackup, writeText, writeBytes, copy's target, packWrite), moves and
 *  removals (remove, removeRecoverably) refused for a file held as a reference (held() -> pathKeys, heldPaths), code 'held'.
 *  Callers pick a free name first (freeFor); this is what stops one that did not. held() is on it too (writeFiles' alt). */
const GUARDED = { writeWithBackup: 0, writeText: 0, writeBytes: 0, copy: 1, packWrite: 0, remove: 0, removeRecoverably: 0 };
export function guardHeld(backend, held) {
  return new Proxy(backend, {
    get(t, key, r) {
      if (key === 'held') return held;
      const v = Reflect.get(t, key, r);
      if (typeof v !== 'function' || !(key in GUARDED)) return v;
      return function (...a) {
        const p = a[GUARDED[key]];
        if (p && held().has(pathKey(p))) {
          const e = Object.assign(new Error(`${fileName(p)} is a reference in this project, and Pawscript never writes over, moves or recycles a reference file`), { code: 'held' });
          if (key === 'packWrite') throw e;
          return Promise.reject(e);
        }
        return v.apply(this, a);
      };
    },
  });
}
/** pathKeys of the files the document holds as references (never written over, paw-ucbp); compare rows are not. */
export const heldPaths = (ghosts = []) => new Set(ghosts.filter((g) => g?.source?.kind === 'reference' && g.source.path && !g.source.compare).map((g) => pathKey(g.source.path)));
/** discover().found without the files held as references: an axis's file is never its reference (paw-hci9m). */
export const unheld = (found = {}, ghosts = []) => { const h = heldPaths(ghosts); return Object.fromEntries(Object.entries(found).filter(([, f]) => !h.has(pathKey(f.path)))); };
/** The write items that would replace the file a reference ghost was loaded from (paw-ucbp: a project never writes over its
 *  own reference script); an item that writes nothing (unchanged) is not one. */
export function overReference(items = [], ghosts = []) {
  const refs = heldPaths(ghosts);
  return items.filter((it) => !it.unchanged && refs.has(pathKey(it.path)));
}

/** doc.files entries for loaded files (raw + meta keep unknown keys; script / bookmarks refs detect "unchanged"). */
export function filesFrom(found = {}, doc = null) {
  const files = {};
  for (const [axis, f] of Object.entries(found)) {
    files[axis] = { path: f.path, raw: f.parsed.raw, meta: f.parsed.meta, script: f.parsed.script, foreign: true, backedUp: false };
    if (axis === 'stroke') Object.assign(files[axis], { bookmarks: doc ? doc.bookmarks : f.parsed.meta.bookmarks });
  }
  return files;
}

/**
 * paw-hci9m: the axis files of a reopened project by its own record (sf: its scriptFiles block). A file found beside the video
 * that the record lists with a sha (Pawscript loaded or wrote it) is the project's; an axis's recorded save target stays its
 * target (a free name not written yet is a create); a file the record does not list is someone else's: no axis's file, never
 * known, so a save over it asks. No record (a project from before it, sf null): every file found is the project's.
 * -> {files: doc.files, found: the found files that are the project's}
 */
export function ownFiles(found = {}, sf = null, from = {}) {
  if (!Array.isArray(sf?.files)) return { files: filesFrom(found), found };
  const listed = new Set(sf.files.filter((x) => typeof x?.path === 'string' && typeof x.sha256 === 'string').map((x) => pathKey(x.path)));
  const own = Object.fromEntries(Object.entries(found).filter(([, f]) => listed.has(pathKey(f.path))));
  const files = filesFrom(own);
  for (const x of sf.files) {
    if (!x?.axis || typeof x.path !== 'string' || pathKey(files[x.axis]?.path || '') === pathKey(x.path)) continue;
    // a target not written yet keeps the keys (title, creator, ...) of the file it was loaded from, as at the first open
    const src = from[x.axis] && pathKey(from[x.axis].path) === pathKey(x.from || '') ? filesFrom({ [x.axis]: from[x.axis] })[x.axis] : {};
    files[x.axis] = { ...src, path: x.path, ...(x.from ? { from: x.from } : {}), foreign: false, backedUp: false, script: null };
  }
  return { files, found: own };
}

/** The files the record's save targets were loaded from (a variant picked as Edit saves to a free name: its `from`), read for
 *  their keys (ownFiles): {axis: {path, text, sha256, parsed}}. One gone or unreadable has no keys to keep. */
export async function loadedFrom(backend, sf = null) {
  const out = {};
  for (const x of Array.isArray(sf?.files) ? sf.files : []) {
    if (!x?.axis || typeof x.from !== 'string') continue;
    try { const f = await readMaybe(backend, x.from); if (f) out[x.axis] = { path: x.from, text: f.text, sha256: f.sha256, parsed: parseFunscript(f.text) }; }
    catch { /* unreadable now: the target is written with the document's own keys */ }
  }
  return out;
}

/** The axes embedded in a stroke file that the document takes: all but the ones it has (has(axis)). meta: the file's, listing only
 *  the taken ones, so the next save of that file drops those copies and no other. -> {axes: {axis: Script}, meta} */
export function takeEmbedded(parsed, has) {
  const axes = Object.fromEntries(Object.entries(parsed.embedded || {}).filter(([a]) => !has(a))), { embedded, ...meta } = parsed.meta;
  const keep = (embedded || []).filter((e) => e.axis in axes);
  return { axes, meta: keep.length ? { ...meta, embedded: keep } : meta };
}

/**
 * The document to app.load() after opening a video (or funscripts without one).
 * mode 'edit': found files become axes (+ bookmarks from the stroke file; its chapters are ignored); their points as loaded are
 * kept in the project (extra.opened, provenance's "imported"), never as a ghost (paw-hci9m); 'reference': axes empty, each found
 * file a reference ghost; 'ignore': nothing loaded. refs: more files [{path, parsed, axis}] shown as references.
 * project: the document's project block (null for a video).
 */
export function buildOpenDoc({ media = null, found = {}, mode = 'edit', refs = [], project = null }) {
  const doc = { media, axes: {}, bookmarks: [], loops: [], ghosts: [], files: {}, project };
  if (mode === 'edit') {
    for (const [axis, f] of Object.entries(found)) doc.axes[axis] = f.parsed.script;
    if (found.stroke) doc.bookmarks = found.stroke.parsed.meta.bookmarks;
    doc.files = filesFrom(found, doc);
    // paw-2pcf: axes embedded in the stroke file (funscript 1.1 axes[] / 2.0 channels{}) are axes too, unless a sibling file has
    // that axis (the sibling wins); the ones taken are dropped from the stroke file at its next save (they go to sibling files)
    const em = found.stroke && takeEmbedded(found.stroke.parsed, (a) => !!found[a]);
    if (em) { Object.assign(doc.axes, em.axes); doc.files = { ...doc.files, stroke: { ...doc.files.stroke, meta: em.meta } }; }
    if (Object.keys(found).length) doc.project = withOpened({ ...(project || { path: null }), extra: { ...(project?.extra || {}), opened: {}, openedMeta: {} } }, Object.entries(found).map(([axis, f]) => ({ ...f, axis })));
  }
  const list = [...(mode === 'reference' ? Object.entries(found).map(([axis, f]) => ({ ...f, axis })) : []), ...refs];
  for (const f of list) doc.ghosts = addRef(doc.ghosts, refGhost(f.path, f.parsed.script, true, f.axis || 'stroke', 'ref', null, authorOf(f.parsed.raw)));
  return doc;
}

// ---------- projects and autosave ----------
/** app.doc (+ view/playhead) -> the doc shape lib/io project.js serializes; unknown keys ride in doc.project.extra. */
export function projectDoc(d, { view = null, playheadMs = null, blocks = null, blockKeys = null } = {}) {
  const p = d.project || {};
  // a registered block whose save() returned null is cleared, not left at the value loaded from the file
  const extra = { ...(p.extra || {}) };
  for (const k of blockKeys || []) delete extra[k];
  // the one timeline, pawproj v5: shots always (empty too), the marks block, detail when it holds anything; taxonomy whenever a shot has painted groups. Never the old scenes / acts / shotKinds.
  const shots = d.shots || [], detail = detailClean(d.detail);
  const pd = { media: d.media, axes: d.axes, activeAxis: d.activeAxis, bookmarks: d.bookmarks, loops: d.loops,
    // live previews are recomputed, never saved: the machine preview, the graph's output ghosts, savedGhosts' preview kinds
    ghosts: savedGhosts(d.ghosts, d.fx || []), extra: { ...extra, ...(blocks || {}), shots, marks: { v: 1, list: d.marks || [] }, knots: 'cycles', refound: 'his', detail, modifiers: d.fx?.length ? d.fx : undefined, finish: d.finish || FINISH_SAVED, repeats: d.repeats || undefined, runRanges: d.runRanges ?? undefined, runCuts: d.runCuts || undefined, renorm: d.renorm?.length ? d.renorm : undefined, bakedEmpty: d.bakedEmpty?.length ? d.bakedEmpty : undefined, liveAction: d.liveAction || undefined, cleared: d.cleared?.length ? d.cleared : undefined, taxonomy: shots.some((s) => s.groups?.length) ? TAXONOMY : undefined }, meta: p.meta, settings: p.settings, profileId: p.profileId, view, playheadMs: playheadMs == null ? null : Math.round(playheadMs) };
  return pd;
}

// the project blocks of removed features and the name said for each when the file held something in it: an old project drops them
// (signal: the range overrides before v5; a scene's own are splitSignals'; review: the ignored problems, their list is gone)
const GONE_BLOCKS = { graphs: 'node graph', draft: 'automatic draft', director: 'automatic draft', assist: 'automatic draft', signal: null, review: null };
const held = (v) => (Array.isArray(v) ? v : v?.items ?? Object.keys(v || {})).length > 0;

/** An older project's Detail, kept on each scene, as the document's: the scene's over that scene, its areas on top. */
function oldDetail(scenes) {
  return { spans: scenes.flatMap((x) => {
    const d = detailClean(x?.detail), t0 = x?.start_ms, t1 = x?.end_ms;
    if (!d || !fin(t0) || !fin(t1)) return [];
    return [...(d.shape ? [{ t0, t1, shape: d.shape, sens: d.sens }] : []),
      ...(d.spans || []).map((q) => ({ ...q, t0: Math.max(t0, q.t0), t1: Math.min(t1, q.t1) })).filter((q) => q.t1 > q.t0)];
  }) };
}
/** An older project's range overrides (a scene's `signal` spans: another source inside a run): each its own shot with that source
 *  (a split does it now, paw-o3o6t). -> {shots, n} */
function splitSignals(shots, scenes) {
  let n = 0;
  for (const x of scenes) for (const q of Array.isArray(x?.signal?.spans) ? x.signal.spans : []) {
    const t0 = Math.max(x.start_ms, q?.t0), t1 = Math.min(x.end_ms, q?.t1), set = deriveClean({ source: q?.source, against: q?.against, cam: q?.cam, fuse: q?.fuse });
    if (!set || !(t1 > t0)) continue;
    for (const t of [t0, t1]) shots = splitShotAt(shots, t) ?? shots;
    shots = shots.map((s) => (s.start_ms < t0 || s.end_ms > t1 ? s : { ...s, derive: { ...s.derive, ...set },
      ...(s.derives && { derives: Object.fromEntries(Object.entries(s.derives).map(([id, d]) => [id, { ...d, ...set }])) }) }));
    n++;
  }
  return { shots, n };
}

/** A parsed project (lib/io parse shape) -> app.load() shape (the one timeline: shots, marks, detail, owned fx; an older
 *  project's scenes become shots, its scene data dropped; its chapters Orgasm / Finish modifiers or dropped: chapterMods). path: the .pawproj (or null); base: pseudo base of a video-less doc.
 *  baked: a history entry of a released version (below 5) with its live points baked, as bakeLive does on open. */
export function appDocFrom(pd, { path = null, base = null, baked = false } = {}) {
  const ex = pd.extra || {};
  // the shell's own blocks: detected / edited scene cuts, the modifiers (doc.fx), the finishing stack, the loop frames picked
  const { scenes = [], acts: savedActs, modifiers = [], fx: oldFx = [], finish: fin, repeats = null, runRanges = null, runCuts = null, renorm = null, bakedEmpty = null, liveAction = null, cleared = null, taxonomy = 0, shotKinds: _sk,
    shots: savedShots, marks: savedMarks, detail: savedDetail, knots: knotsDone, refound: refoundDone, ...extra } = ex;   // eslint-disable-line no-unused-vars
  const goneWas = [...new Set([...(pd.meta?.hadPlan ? ['plan'] : []), ...Object.entries(GONE_BLOCKS).filter(([k, w]) => w && held(extra[k])).map(([, w]) => w)])];
  for (const k of Object.keys(GONE_BLOCKS)) delete extra[k];
  // a v5 file by its own version, never by whether `shots` is there
  const v = pd.meta?.migratedFrom ?? pd.meta?.version, dur = pd.media?.durationMs;
  // an older file kept its cuts in the timeline block (features/timeline/state.svelte.js), with no top-level scenes
  const old = Number.isInteger(pd.meta?.migratedFrom) && pd.meta.migratedFrom < 3, flat = scenesFromSaved(scenes?.length || v >= 5 ? scenes : ex.timeline?.scenes);
  // paw-8b4h: a modifier is never a scene tag; one left in a scene's tags (before v5) goes to the modifiers on load. A v5 file's
  // stale `scenes` block is never read for it (final review M7)
  const conv = v >= 5 ? null : old || flat.some((s) => s.tags?.some(isModTag)) ? modsFromV2(old ? oldFx : [], flat, old ? null : Array.isArray(modifiers) ? modifiers : []) : null;
  const fold = foldKinds(conv ? conv.fx : modifiers), mods = fold.fx;
  const tx = taxonomy === TAXONOMY ? null : groupsV3(conv ? conv.scenes : flat), xe = xToEntity(tx ? tx.scenes : conv ? conv.scenes : flat);
  const clip = clippedSections(xe ? xe.shots : tx ? tx.scenes : conv ? conv.scenes : flat);
  const fx0 = Array.isArray(mods) ? mods.filter((e) => e && typeof e.id === 'string' && Number.isFinite(e.t0) && Number.isFinite(e.t1) && (e.t1 > e.t0 || (isPointFx(e) && e.t1 === e.t0))).sort((a, b) => a.t0 - b.t0) : [];
  const tl = v >= 5 ? timelineOf({ shots: normShots(savedShots), marks: savedMarks?.list, chapters: savedChapters(pd.chapters, dur), fx: fx0 },
    { detail: { spans: [], ...detailClean(savedDetail) } })
    : oldTimeline(clip.scenes, savedActs, pd.chapters, fx0, dur, Array.isArray(scenes) ? scenes : []);
  // paw-x11iy: a Knotting is knot cycles; a hand-set One knot / Unknot is a Tie / Untie now
  // (a file saved before it has no `knots` key: its Knottings with no mode picked their own knot, the old auto rule)
  // the old rule ran on the stroke as it played (baked + live, paw-x7w7): turns under a tracked, never-baked span count too
  const auto = knotsDone !== 'cycles', played = auto && tl.fx.some((e) => e.kind === 'knotting') ? playedStroke(pd, tl.shots, normRanges(runRanges), bakedEmpty, extra.links) : [];
  const before5 = v < 5;   // a released version's file (0.2.1): it plays what it played there
  const kn = knotsAsCycles(tl.marks, tl.fx, { auto, base: played, one: before5 }), kc = kn.cycles, kt = kn.ties;
  // paw-bi9gx: a file saved before re-found copies carried `his` (no `refound` key): a copy of his group is his, read once from
  // its prior (groups.js refoundHis); the next save keeps the key
  const shots = refoundDone === 'his' ? tl.shots : refoundHis({ shots: tl.shots, marks: kn.marks, dur: dur ?? tl.shots.at(-1)?.end_ms ?? 0 });
  const knots = (kc || kt) && `made by an older version: ${[kc && `${kc} Knotting modifier${kc === 1 ? ' plays' : 's play'} a knot cycle on every stroke now`,
    kt && `${kt} Knotting modifier${kt === 1 ? '' : 's'} with ${before5 ? 'one' : 'a hand-set'} knot ${kt === 1 ? 'is a 3 s Tie or Untie at its' : 'are 3 s Ties or Unties at their'} pop now`].filter(Boolean).join('; ')}`;
  // paw-1292.9: a project saved before the Joins gets them on every cut (owner 2026-12-03); the toast says so, the next save keeps the key.
  // One from a release has them off: a finished script does not change at its cuts (a command turns them on: library.js joinsOn)
  // no finish block: an older timeline block's rangePolicy is the project's policy
  const obj = (o) => o && typeof o === 'object' && !Array.isArray(o), rp = ex.timeline?.rangePolicy;
  const f0 = obj(fin) ? fin : obj(rp) ? { policy: rp } : undefined, nj = f0?.joins ? 0 : cutsOf(tl.shots).length;
  const finish = before5 && !f0?.joins ? { ...(f0 || {}), joins: { off: true } } : nj ? { ...(f0 || {}), joins: {} } : f0;
  const jn = nj && `a Join now smooths each of the ${nj} cut${nj === 1 ? '' : 's'} (the diamond under a cut shapes it)`;
  // each note a whole sentence (QA walk: they were glued after "This project was ")
  const gone = goneWas.length && `this version has no ${goneWas.join(', no ')}, so what this project had there is left out`;
  const xn = xe && `the third character is ${whoName(xe.to)} now`, kept = "the file as it was is kept in the project's history folder";
  // a released version's file: at most four sentences (what became what; Autorange; baked runs and Joins; what is left out and where the old file is)
  const was = before5 ? playedStroke(pd, tl.shots, normRanges(runRanges), bakedEmpty, extra.links) : null, runs = before5 && was !== pd.axes?.stroke && was.length > 0;   // bakeLive
  const asIt = [runs && 'its tracked shots are baked (Track > Unbake plays the run live again)', nj && 'the Joins at cuts are off (the command Joins at every cut turns them on)'].filter(Boolean).join(' and ');
  const became = [conv?.note, fold.note, tx?.note, xn, clip.note, tl.note, knots].filter(Boolean).map((n) => n.replace(/^made by an older version: /, '')).join('; ');
  const notes = (before5 ? [became, finish.autorange && 'Autorange can play other depths than it did', asIt && `to play as it did, ${asIt}`]
    : [conv?.note, fold.note, tx?.note, xn, clip.note, jn, tl.note, knots, gone]).filter(Boolean);
  if (before5 && (notes.length || gone)) notes.push([gone, kept].filter(Boolean).join('; '));
  const said = notes.map((n) => `${n[0].toUpperCase()}${n.slice(1)}.`).join(' ');
  const refs = normRefs(pd.ghosts, pd.axes);   // paw-hci9m: the old hidden copy of the edited file becomes extra.opened
  if (Object.keys(refs.opened).length && !extra.opened) extra.opened = refs.opened;
  return {
    media: pd.media, axes: baked && runs ? { ...pd.axes, stroke: was } : pd.axes, ...(before5 && { asSaved: pd.axes, offscreen: flat.filter((x) => (x.tags || []).includes('offscreen')).map((x) => [x.start_ms, x.end_ms]),
      rests: fx0.filter((e) => e.kind === 'idle' && !e.muted && !e.baked).map((e) => [e.t0, e.t1]) }),   // for bakeLive
    activeAxis: pd.activeAxis, bookmarks: pd.bookmarks, loops: pd.loops,
    ghosts: refs.ghosts, fx: kn.fx, shots, marks: kn.marks, detail: tl.detail,
    finish, runRanges: normRanges(runRanges), runCuts: runCuts && typeof runCuts === 'object' && !Array.isArray(runCuts) ? runCuts : null, renorm: normRenorm(renorm), bakedEmpty: normEmpty(bakedEmpty), liveAction: normLive(liveAction), cleared: normCleared(cleared), repeats: repeats && typeof repeats === 'object' && !Array.isArray(repeats) ? repeats : null,
    project: { ...(xe ? { xTo: xe.to } : {}), path, base, extra, meta: pd.meta || null, settings: pd.settings || {}, profileId: pd.profileId ?? null, ...(said && { converted: said }) },
  };
}

/** A released version's project (below version 5), just loaded: its live points baked as they are saved, before its runs are read and
 *  composed again (today's tracking code gives a run other depths, on some shots the other way up). Unbake plays the run live
 *  again. No undo step, like the other conversions. */
export function bakeLive(app, clean = null, { offscreen = [], rests = [] } = {}) {
  if (!app.liveOf) return;
  const d = app.doc, put = (axis, next) => { if (next?.length && next !== d.axes[axis]) d.axes = { ...d.axes, [axis]: next }; };
  for (const axis of Object.keys(d.axes)) if (axis !== 'stroke') { const live = app.liveOf(axis); put(axis, bakeSpans(d.axes[axis], live, live?.spans)); }
  const over = (a, b) => a.t0 < b.t1 && a.t1 > b.t0, runs = playedSpans(d, d.shots, d.runRanges, d.bakedEmpty, d.project?.extra?.links);
  const edges = new Set(d.shots.flatMap((s) => [Math.round(s.start_ms), Math.round(s.end_ms)]));
  // what was made where no run plays. Only the newer timeline makes these: the slow move in a gap between two actions, the hold on a
  // Presenting, the rest on an Idle over a part of a shot. That version let the run play there, and with no run nothing
  const made = () => {
    const gaps = repositions(d.marks);
    return (app.liveOf('stroke')?.spans || []).filter((x) => x.kind === 'fill' && x.name !== 'held' && !(x.name === 'idle' && !(edges.has(x.t0) && edges.has(x.t1)))
      && !(x.name === 'positioning' && gaps.some((g) => g.t0 <= x.t0 && g.t1 >= x.t1))
      && (['fill', 'positioning'].includes(x.name) || !runs.some((r) => hasIn(r.script, Math.max(r.t0, x.t0), Math.min(r.t1, x.t1)))));
  };
  let fills = made();
  if (offscreen.length) {   // an Off-screen shot carried the strokes around it with an action over it or not; a cutaway needs one now
    const marks = d.marks, off = offscreen.map(([t0, t1]) => ({ t0, t1 }));
    for (const o of off) d.marks = insertBase(d.marks, { ...o, tag: 'act' }) ?? d.marks;
    const carried = made();
    d.marks = marks;
    fills = [...carried, ...fills.filter((x) => !carried.some((c) => over(c, x)) && (x.name !== 'idle' || !off.some((o) => over(o, x))))].sort((a, b) => a.t0 - b.t0);
  }
  let stroke = composeLive(d.axes.stroke, [...runs, ...fills], clean).script;
  for (const [a, b] of rests) {   // an Idle modifier held the level it started on; the Idle mark it is now leaves the points alone
    const t0 = Math.max(Math.round(a), stroke[0]?.at ?? Infinity), t1 = Math.min(Math.round(b), stroke.at(-1)?.at ?? 0);
    if (!(t1 > t0)) continue;
    const pos = Math.round(posAt(stroke, t0));
    const hold = [{ at: t0, pos }, { at: t1, pos }], shared = d.fx.some((e) => !e.muted && !e.baked && e.t0 <= t1 && e.t1 >= t0);
    // its end yields to a stroke too close after it, as there; under another modifier the level stayed
    stroke = shared ? [...stroke.filter((p) => p.at < t0), ...hold, ...stroke.filter((p) => p.at > t1)] : spliceOn(stroke, hold, t0, t1, { maxSpeed: 250, minGapMs: 80 });   // its default device
  }
  put('stroke', stroke);
  const left = (app.liveOf('stroke')?.spans || []).map(({ t0, t1 }) => ({ axis: 'stroke', t0, t1 }));   // still to play: it did not there
  if (left.length) d.bakedEmpty = [...d.bakedEmpty, ...left];
}

/** paw-4onkx: a closed project's stroke as it plays (the project page's preview): a parsed .pawproj (lib/io parse) ->
 *  [{at, pos}]. playedStroke's ceiling: no fills, holds, eases or modifiers. */
export function savedStroke(pd) {
  const d = appDocFrom(pd);
  return playedStroke(pd, d.shots, d.runRanges, d.bakedEmpty, d.project.extra.links, (pd.meta?.migratedFrom ?? 5) < 5 ? null : d.marks);
}

/** The saved stroke as it played: the baked points with each run piece in where none are baked (lib/script-of.js liveSpans /
 *  composeLive over the run ranges, a project before ranges: its shots' links, as the tracking store composes them).
 *  ponytail: no fills / holds / eases (the store builds those after load); a span played only by a fill counts as unplayed. */
export const playedStroke = (pd, ...a) => composeLive(pd.axes?.stroke || [], playedSpans(pd, ...a)).script;
/** The run pieces of it. marks null: a version before 5, where nothing held a run still. */
function playedSpans(pd, shots, ranges, empty, links, marks = null) {
  const base = pd.axes?.stroke || [], gs = (pd.ghosts || []).filter((g) => (g?.axis ?? 'stroke') === 'stroke' && g.script?.length);
  const L = Array.isArray(links?.scenes) ? links.scenes.filter((l) => l && typeof l.run === 'string' && l.t1 > l.t0) : [];
  const rr = ranges ?? fromLinks(shots, (i) => L[linkFor(L, shots[i])]?.run || null);
  const sh = shots.length ? shots : [{ start_ms: 0, end_ms: Math.max(0, ...rr.map((r) => r.t1)) }];
  const T = { shots: sh, marks: marks || [], fx: [], dur: sh.at(-1)?.end_ms ?? 0 };   // owner Dec 18: a Presenting plays no run he did not pick there
  const none = normEmpty(empty).filter((m) => m.axis === 'stroke');
  const runOf = (i) => segmentsOf(sh[i], { ranges: rr, base, empty: none, ghostOf: (id) => gs.find((g) => g.id === id) ?? null, held: marks ? silentSpansIn(T, sh[i].start_ms, sh[i].end_ms) : [], chosen: (r) => !!deriveOf(sh[i], r.run)?.source }).filter((x) => x.by === 'run');
  return liveSpans({ shots: sh, base, runOf, empty: none });
}

const unowned = ({ on: _, ...e }) => e;   // eslint-disable-line no-unused-vars
/** A new id from mk() that `used` does not hold (it is added). */
const freshId = (used, mk) => { let id; do id = mk(); while (used.has(id)); used.add(id); return id; };
/** list's ids made unique against `used` (it grows; an entry with no id gets one too); the effects owned by a renamed entry
 *  (owns(e)) follow it. Of an id the list itself holds twice, a renamed copy takes the one effect that sits on its span and is its
 *  kind (saved owned effects sit on their owner; an owner brings one, ownedFxFor). -> {list, fx} */
function uniqueIds(list, used, newId, fx, owns) {
  const mine = new Set(), moved = [];
  list = list.map((o) => {
    if (o.id && !used.has(o.id)) { used.add(o.id); mine.add(o.id); return o; }
    const n = { ...o, id: freshId(used, newId) };
    if (o.id) moved.push([o.id, n]);
    return n;
  });
  const fits = (e, o) => { const [a, b] = spanOf(o); return e.t0 === a && e.t1 === b && ownedFxFor(o, String)?.kind === e.kind; };
  const to = new Map();
  for (const [id, n] of moved) {
    for (const e of fx) if (e.on === id && owns(e) && !to.has(e) && (!mine.has(id) || fits(e, n))) { to.set(e, n.id); if (mine.has(id)) break; }
  }
  return { list, fx: to.size ? fx.map((e) => (to.has(e) ? { ...e, on: to.get(e) } : e)) : fx };
}
// ---- chapters (owner 2026-12-14: "the whole thing can go and orgasm and finish go to the modifiers") ----
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
/** A saved chapter's kind: its own, else its name (Round <n>: a repeat); an old Buildup was Action. */
function chapterKind(c) {
  const k = c?.kind === 'buildup' ? 'action' : c?.kind, s = typeof c?.name === 'string' ? c.name.trim().toLowerCase() : '';
  if (['foreplay', 'action', 'climax', 'finish', 'after', 'repeat'].includes(k)) return k;
  return s === 'buildup' ? 'action' : /^round \d+$/.test(s) ? 'repeat' : ['foreplay', 'action', 'climax', 'finish', 'after'].find((x) => x === s) ?? null;
}
const WORD = { foreplay: 'Foreplay', action: 'Action', climax: 'Climax', finish: 'Finish', after: 'After', repeat: 'Round 2' };
/** A saved chapter list -> its usable entries, clipped to [0, dur] when dur is known, sorted. */
function savedChapters(list, dur) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c === 'object' && fin(c.t0) && fin(c.t1))
    .map((c) => ({ ...c, t0: Math.max(0, c.t0), t1: dur > 0 ? Math.min(c.t1, dur) : c.t1 })).filter((c) => c.t1 > c.t0).sort((x, y) => x.t0 - y.t0);
}
/** The chapters a project was saved with, as modifiers: a Climax (or an old Finish that owns an orgasm: paw-ix6c, the cumming) is
 *  an Orgasm modifier over the same span with its id, so its owned orgasm effect and params stay on it; a Finish is a Finish
 *  modifier; Foreplay / Action / After / Round n are dropped (an effect one owned stays, on its own). markIds: the saved marks' ids. -> {marks, fx, note} */
function chapterMods(chapters, fx, markIds) {
  const marks = [], gone = new Set(), n = { orgasm: 0, finish: 0 }, dropped = {};
  for (const c of chapters) {
    const k = chapterKind(c), kind = k === 'finish' && fx.some((e) => e.kind === 'orgasm' && e.on === c.id) ? 'climax' : k;
    const tag = kind === 'climax' ? 'orgasm' : kind === 'finish' ? 'finish' : null;
    if (tag) { marks.push({ id: c.id, kind: 'mod', tag, t0: c.t0, t1: c.t1, mode: 'blend' }); n[tag]++; }
    else { if (!markIds.has(c.id)) gone.add(c.id);   // a saved mark with this id: the effect on it is the mark's, it stays owned
      const w = kind === 'repeat' ? c.name || WORD.repeat : WORD[kind] ?? (c.name || 'unnamed'); dropped[w] = (dropped[w] ?? 0) + 1; }
  }
  const nd = Object.values(dropped).reduce((a, x) => a + x, 0), pl = (k, one, many) => (k === 1 ? one : `its ${k} ${many}`), oth = n.orgasm || n.finish ? ' other' : '';
  const said = [n.orgasm && `${pl(n.orgasm, 'its Climax is an Orgasm modifier', 'Climax chapters are Orgasm modifiers')} now`,
    n.finish && `${pl(n.finish, 'its Finish is a Finish modifier', 'Finish chapters are Finish modifiers')} now`,
    nd && `${nd === 1 ? `its${oth} chapter` : `its ${nd}${oth} chapters`} (${Object.keys(dropped).join(', ')}) ${nd === 1 ? 'is' : 'are'} dropped`].filter(Boolean);
  const note = said.length ? `chapters are gone, so ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}` : '';
  return { marks, fx: fx.map((e) => (e.on && gone.has(e.on) ? unowned(e) : e)), note };
}

/** An older project's timeline: its cuts, shot facts and groups as shots (shotlist.js shotsFromSaved), its scenes' Detail and range
 *  overrides (oldDetail, splitSignals; raw: the scenes as saved),
 *  its actions (regions `acts`, else its scenes' act tags) as marks over their old spans (old-acts.js; paw-ywgc: a label with no
 *  named act today is a "?"), its event effects onto the action line (owned-fx.js marksFromFx: an orgasm an Orgasm modifier). An
 *  orgasm over a saved Climax / Finish chapter stays as it was (that chapter is the modifier: timelineOf). */
function oldTimeline(scenes, acts, saved, fx0, dur, raw = []) {
  const loaded = savedChapters(saved, dur), over = (e) => e.kind === 'orgasm' && loaded.some((c) => ['climax', 'finish'].includes(chapterKind(c)) && c.t0 < e.t1 && c.t1 > e.t0);
  const m = marksFromFx(fx0.filter((e) => !over(e)));
  let old;
  try { old = oldActions(scenes, acts); } catch { old = { marks: [], n: 0, q: 0, bad: true }; }   // loading never crashes
  let marks = normMarks([...old.marks, ...m.marks.filter((x) => x.kind !== 'base')]);
  for (const { id: _, kind: __, ...b } of m.marks.filter((x) => x.kind === 'base')) marks = insertBase(marks, b) ?? marks;   // eslint-disable-line no-unused-vars
  const fx = [...m.fx, ...fx0.filter(over)].sort((a, b) => a.t0 - b.t0);
  const said = old.n && `opened with its ${old.n} old action${old.n === 1 ? '' : 's'} on the Actions row${old.q ? ` (${old.q} unnamed, shown as "?")` : ''}`;
  const sig = splitSignals(oldEndings(scenes, acts, shotsFromSaved(scenes)), raw);
  const tl = timelineOf({ shots: sig.shots, marks, chapters: loaded, fx }, { detail: oldDetail(raw) });
  return { ...tl, note: [said, sig.n && `${sig.n} range override${sig.n === 1 ? ' is a shot of its own' : 's are shots of their own'} now, with the source ${sig.n === 1 ? 'it' : 'they'} had`, old.bad && 'the old actions could not be read, mark them again', m.note, tl.note].filter(Boolean).join('; ') };
}

/** Both: the chapters as modifiers (chapterMods), ids unique across marks and fx (an effect keeps its id: a run ghost points at it),
 *  an Orgasm modifier with no orgasm of its own (and none unowned over it) gets a muted one, a Bumping with no effect its bump, owned effects on their owners' times
 *  (owned-fx.js followOwners). -> {shots, marks, fx, note, ...rest} */
function timelineOf({ shots, marks, chapters, fx }, rest) {
  // owner Dec 18: a Knotting mark whose effect is a push / pull (foldKinds) is that Push in / Pull out mark now
  const pushOn = new Map(fx.filter((e) => isPushFx(e) && e.on).map((e) => [e.on, e.kind]));
  const saved = (Array.isArray(marks) ? marks : []).filter((m) => m && typeof m === 'object')
    .map((m) => (m.kind === 'mod' && m.tag === 'knotting' && pushOn.has(m.id) ? { ...m, tag: pushOn.get(m.id) } : m));
  const ch = chapterMods(chapters, fx, new Set(saved.map((m) => m.id)));
  fx = ch.fx;
  const used = new Set(fx.map((e) => e.id));
  // the saved marks' ids paired with their effects before normMarks (it re-ids a repeat with no regard for the effects on it)
  ({ list: marks, fx } = uniqueIds([...saved, ...ch.marks], used, newMarkId, fx, () => true));
  marks = normMarks(marks);
  const bases = new Set(marks.filter((x) => x.kind === 'base').map((x) => x.id));   // a base owns no effect (it has no span of its own)
  fx = fx.map((e) => (e.on && bases.has(e.on) ? unowned(e) : e));
  // paw-r0vv9: from the mark's id, so every open of the same file names it alike (history compares checkpoints by id)
  const idFor = (c) => { let k = 0; return () => freshId(used, () => `fx-${c.id}${k++ ? `-${k}` : ''}`); };
  // Dec 23: the script edits (the Effects row's) are modifier marks too, each the owner of the effect it was; the ids from the effects'
  ({ marks, fx } = markScripts(marks, fx, (e) => { let k = 0; return freshId(used, () => `mk-${e.id}${k++ ? `-${k}` : ''}`); }, { old: true }));
  const orgasm = (c) => fx.some((e) => e.kind === 'orgasm' && (e.on === c.id || (!e.on && e.t0 < c.t1 && e.t1 > c.t0)));
  // paw-r0vv9: a Bumping saved before it shaped anything owns its bump now, muted: the project plays as it was saved
  // paw-txcdg: a Wriggle (once Wiggle, which shaped nothing) the same, its wriggle muted
  const MUTED = new Set(['bumping', 'wiggle', 'orgasm']);   // an Orgasm loaded with no orgasm of its own: muted too (new ones play, owned-fx.js)
  const bare = (c) => (c.tag === 'orgasm' ? !orgasm(c) : MUTED.has(c.tag) && !fx.some((e) => e.on === c.id));
  const add = marks.filter((c) => c.kind === 'mod' && bare(c)).map((c) => (MUTED.has(c.tag) ? { ...ownedFxFor(c, idFor(c)), muted: true } : ownedFxFor(c, idFor(c))));
  const told = (kind, Label, what) => {
    const n = add.filter((e) => e.kind === kind).length;
    return n && (n === 1 ? `a ${Label} mark has a ${what} now, muted so the project plays as saved (double-click the mark to unmute it)`
      : `${n} ${Label} marks have a ${what} now, muted so the project plays as saved (double-click a mark to unmute its ${what})`);
  };
  const note = [ch.note, told('bumping', 'Bumping', 'bump'), told('wriggle', 'Wriggle', 'wriggle')].filter(Boolean).join('; ');
  fx = [...fx, ...add];
  return { shots, marks, fx: [...followOwners(fx, marks)].sort((a, b) => a.t0 - b.t0), ...rest, ...(note && { note }) };
}

/** Secondaries inside their owners on load (groups.js clipSection; owner ruling 2026-11-21: only the tongue escapes): a part saved with a
 *  secondary reaching outside it has that secondary clipped, once. -> {scenes, note} (note '' when nothing was clipped). */
export function clippedSections(shots) {
  let n = 0;
  const scenes = shots.map((s) => {
    if (!s.groups?.length) return s;
    const groups = s.groups.map((g) => { const c = clipSection(g); if (c !== g) n++; return c; });
    return n && groups.some((g, i) => g !== s.groups[i]) ? { ...s, groups } : s;
  });
  return { scenes, note: n ? `${n} ${n === 1 ? 'secondary' : 'secondaries'} trimmed to ${n === 1 ? 'its part' : 'their parts'}` : '' };
}

/** Taxonomy v3 on load (groups.js toTaxonomy3, owner ruling 2026-11-21): a project saved before it has its painted groups converted once
 *  (hips + torso -> torso, the leg parts renamed, a stomach bulge -> the torso's section); the next save writes `taxonomy`. Its stored runs
 *  keep the channels they were tracked with. -> {scenes, note} | null (nothing to convert). */
export function groupsV3(shots) {
  let merged = 0, renamed = 0, folded = 0;
  const scenes = shots.map((s) => {
    const r = s.groups?.length ? toTaxonomy3(s.groups) : null;
    if (!r) return s;
    merged += r.merged; renamed += r.renamed; folded += r.folded.length;
    return { ...s, groups: r.list };
  });
  if (!merged && !renamed && !folded) return null;
  const n = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : '');
  return { scenes, note: 'parts in the v3 names: ' + [n(merged, 'hips joined to its torso', 'hips joined to their torsos'), n(renamed, 'part renamed', 'parts renamed'), n(folded, 'bulge or tongue now a section', 'bulges or tongues now sections')].filter(Boolean).join(', ') };
}

/**
 * paw-ef73.20, one-shot best effort for a project saved before modifiers (format < 3): its effects and modifier spans
 * become modifiers. An effect stays what it was ('throb' is 'throbbing'; a throb one-shot a one-beat throbbing range); a
 * span with an effect of its family at exactly its times (the old tie) IS that modifier; any other span becomes a muted
 * modifier (it was a mark without a shape: muted, it still feeds Autorange and the sidecar as before); the scene-level
 * insertion tag becomes a Push in over its span unless one is there. The spans and the
 * insertion tag leave the scenes. paw-8b4h: also for any project whose scenes still carry a modifier as a tag (a bare
 * 'orgasm' = the whole scene; a '-orgasm' removal only silenced the tagger's detection, which is a suggestion now: dropped);
 * `mods` = its modifiers block (kept, and one of the kind there is the tie). -> {fx, scenes, note: words for the toast | ''}.
 */
export function modsFromV2(oldFx = [], scenes = [], mods = null) {
  const FAM = { orgasm: ['orgasm'], knotting: ['knotting'], throbbing: ['throb', 'throbbing'], insertion: ['insertion'] };
  const mine = (Array.isArray(mods) ? mods : []).filter((e) => e && typeof e === 'object');   // a hand-edited / garbage entry (null) is dropped
  const own = mine.length;
  const fx = [...mine, ...(Array.isArray(oldFx) ? oldFx : []).filter((e) => e && typeof e.id === 'string' && Number.isFinite(e.t0) && Number.isFinite(e.t1)).map((e) => {
    if (e.kind !== 'throb') return e;
    return e.t1 > e.t0 ? { ...e, kind: 'throbbing' } : { ...e, kind: 'throbbing', ...singleThrob(e.t0, e.params) };
  })];
  let n = 0;
  scenes.forEach((s, i) => {
    if (s.join === true) return;
    let k = i;
    while (scenes[k + 1]?.join === true) k++;
    const a = s.start_ms, b = scenes[k].end_ms;
    for (const t of s.tags || []) {
      const id = typeof t === 'string' ? t : t?.id, t0 = Math.max(a, t?.t0 ?? a), t1 = Math.min(b, t?.t1 ?? b);
      if (!FAM[id] || !(t1 > t0)) continue;   // a span (or a bare id: the whole scene)
      const tied = fx.some((e, j) => FAM[id].includes(e.kind) && (id === 'insertion' || j < own ? e.t0 < t1 && e.t1 > t0 : e.t0 === t0 && e.t1 === t1));
      if (!tied) { fx.push(id === 'insertion' ? { id: `fx${id}${t0}`, kind: 'insertion', t0, t1, params: {} } : { id: `fx${id}${t0}`, kind: id, t0, t1, params: {}, muted: true }); n++; }
    }
  });
  const out = scenes.map((s) => {
    if (!s.tags?.some(isModTag)) return s;
    const { tags, ...rest } = s, keep = tags.filter((t) => !isModTag(t));
    return keep.length ? { ...rest, tags: keep } : rest;
  });
  const note = mods ? (n ? `made by an older version: ${n} scene tag${n === 1 ? '' : 's'} (orgasm, knotting …) ${n === 1 ? 'is an effect' : 'are effects'} now, muted so it plays as before (unmute one to shape it)` : '')
    : fx.length ? `made by an older version: its ${fx.length} effects and modifier spans are effects now${n ? ` (${n} that had no shape are muted, so it plays as before; unmute one to shape it)` : ''}` : '';
  return { fx, scenes: out, note };
}
/** A scene tags entry that is a modifier (paw-8b4h: never a scene tag): 'orgasm', '-knotting', a {id: kind, t0, t1} span.
 *  'idle' as a plain id is the structure tag. */
export const isModTag = (t) => (typeof t === 'string' ? TAG[t.replace(/^-/, '')]?.cat === 'modifier' : EVENT_KINDS.includes(t?.id) || TAG[t?.id]?.cat === 'modifier');

/**
 * Any project (no back-compat beyond this): the modifier kinds that changed. Owner Dec 18: a knotting push / pull (mode
 * 'none', paw-ajvq) is a Push in (`to` at most 50) / Pull out (`to` over 50, or none: it played 100) again, its params kept
 * but the mode, so it plays the same points (timelineOf moves its Knotting mark over). A v3 Insertion / Pull-out keeps its
 * kind (arrive = popAt, the eases dropped as paw-ajvq did). A Climax run-in is dropped (Reshape's depth band does it).
 * Params that are no object (a damaged file) are left out: the modifier plays its defaults.
 * -> {fx, note: words for the toast | ''}.
 */
export function foldKinds(list) {
  if (!Array.isArray(list)) return { fx: list, note: '' };
  let moved = 0, dropped = 0, changed = false;
  const fx = list.flatMap((e) => {
    if (e?.params !== undefined && (!e.params || typeof e.params !== 'object' || Array.isArray(e.params))) { const { params: _, ...r } = e; e = r; changed = true; }   // eslint-disable-line no-unused-vars
    if (e?.kind === 'climax') { dropped++; return []; }
    if (e?.kind === 'knotting' && e.params?.mode === 'none') {
      moved++;
      const { mode: _, ...p } = e.params;   // eslint-disable-line no-unused-vars
      return [{ ...e, kind: (p.to ?? 100) > 50 ? 'pullout' : 'insertion', params: p }];
    }
    if (!isPushFx(e) || !e.params || !['arrive', 'easeIn', 'easeOut'].some((k) => k in e.params)) return [e];
    changed = true;
    const { arrive, easeIn: _i, easeOut: _o, ...p } = e.params;   // eslint-disable-line no-unused-vars
    return [{ ...e, params: { ...p, ...(arrive != null ? { popAt: arrive } : {}) } }];
  });
  const note = [moved && `${moved} Knotting ${moved === 1 ? 'push or pull is a Push in or Pull out' : 'pushes and pulls are Push in and Pull out modifiers'} now`,
    dropped && `${dropped} Climax run-in modifier${dropped === 1 ? '' : 's'} dropped (Reshape's depth band does it)`].filter(Boolean).join('; ');
  return moved || dropped ? { fx, note: `made by an older version: ${note}` } : { fx: changed ? fx : list, note: '' };
}

/** Autosave content: the .pawproj text with ghost scripts (tracker runs survive a crash) and the doc's base. */
export function autosaveContent(d, { projectPath = null, base = '', view, playheadMs, now = Date.now(), blocks = null, blockKeys = null, lib = null } = {}) {
  const pd = projectDoc(d, { view, playheadMs, blocks, blockKeys });
  return serializeProject({ ...pd, extra: { ...(pd.extra || {}), [AUTOSAVE_OF]: base || null, ...(lib ? { [AUTOSAVE_LIB]: lib } : {}) } }, { projectPath, savedAt: new Date(now).toISOString(), ghostScripts: true });
}
/** Autosave text -> { pd (lib/io parse shape, AUTOSAVE_OF and AUTOSAVE_LIB stripped), base, lib, warnings }. Throws ProjectError. */
export function parseAutosave(text) {
  const warnings = [];
  const pd = parseProject(text, { lenient: true, warnings });
  const { [AUTOSAVE_OF]: base = null, [AUTOSAVE_LIB]: lib = null, ...extra } = pd.extra || {};
  return { pd: { ...pd, extra }, base, lib, warnings };
}

/** Snapshots normally keep ghost scripts; an emptied reference ghost is reloaded from its file, other emptied ones dropped. */
export async function rehydrateGhosts(backend, ghosts) {
  const out = [];
  for (let g of ghosts || []) {
    // paw-49la: a compare ghost from before it had its kind ('disk' ids, pinned) is one now: removable, not the reference
    if (g.source?.kind === 'reference' && !g.source.compare && /^disk\d*_*$/.test(g.id)) g = { ...g, pinned: false, source: { ...g.source, compare: true } };
    if (g.script?.length) { out.push(g); continue; }
    if (g.source?.kind !== 'reference' || !g.source.path) continue;
    try { const f = await readMaybe(backend, g.source.path); if (f) out.push({ ...g, script: parseFunscript(f.text).script }); } catch { /* reference file gone: drop the ghost */ }
  }
  return out;
}

/**
 * The autosave candidate (backend.autosaveList entry with unsaved_work) for a document, newest first:
 * a project by project_path; an untitled doc by the AUTOSAVE_OF base inside its newest snapshot.
 * -> null | { cand, pd, base }
 */
export async function findCandidate(backend, { projectPath = null, base = '' }) {
  if (typeof backend.autosaveList !== 'function') return null;
  let list;
  try { list = await backend.autosaveList(projectPath); } catch { return null; }
  for (const cand of list) {
    if (!cand.unsaved_work || !cand.snapshots?.length) continue;
    if (projectPath ? !cand.project_path || pathKey(cand.project_path) !== pathKey(projectPath) : cand.project_path) continue;
    let s;
    try { s = parseAutosave(await backend.readText(cand.snapshots[0].path)); } catch { continue; }
    if (!projectPath && (!s.base || !base || pathKey(s.base) !== pathKey(base))) continue;
    return { cand, pd: s.pd, base: s.base, lib: s.lib };
  }
  return null;
}

// ---------- save / export ----------
/**
 * What a save writes for the axes: each NON-EMPTY axis to its file (doc.files[axis].path, else the sibling of
 * `base`), keeping the loaded file's unknown keys (a file's own chapters too: never read, never written; stamp drops them from a file Pawscript wrote before); bookmarks go into the
 * stroke file's metadata. doc: {axes, bookmarks, files, prov?}. prov = {project, how: {axis: how}, log?: {axis: {sections, runs}}, version?, now?}: every file written carries
 * metadata.pawscript (lib/provenance.js stamp). -> { items: [{axis, path, text, raw, script, unchanged}], empty: [paths left alone], skipped: [axis] }
 */
export function saveItems(doc, base) {
  const items = [], empty = [], skipped = [];
  for (const [axis, script] of Object.entries(doc.axes || {})) {
    const f = doc.files?.[axis];
    if (!script?.length) { if (f) empty.push(f.path); continue; }
    const path = f?.path || (base && axisName(axis) ? axisPath(base, axis) : null);
    if (!path) { skipped.push(axis); continue; }
    const stroke = axisName(axis) === 'stroke';
    const unchanged = !!f && f.script === script && !f.meta?.embedded?.length && (!stroke || f.bookmarks === doc.bookmarks);
    const raw = fileRaw(doc, axis, script);
    items.push({ axis, path, text: JSON.stringify(raw), raw, script, unchanged });
  }
  return { items, empty, skipped };
}

/** The funscript object written for an axis: the loaded file's keys kept, provenance stamped. paw-5vp4: the positions are on the
 *  editor's 0-100 scale (a loaded file's `range` is never applied), so a foreign `range` (e.g. 90) is written as 100. */
function fileRaw(doc, axis, script) {
  const f = doc.files?.[axis], stroke = axisName(axis) === 'stroke';
  const raw = serializeFunscript({ script, meta: f?.meta, raw: f?.raw }, stroke ? { bookmarks: doc.bookmarks || [] } : {});
  if ('range' in raw && raw.range !== 100) raw.range = 100;
  if (doc.prov?.details || doc.prov?.creator) raw.metadata = withDetails(raw.metadata, doc.prov.details, doc.prov.creator);   // paw-4onkx: the project's details
  return stampOf(doc.prov, axis, raw);
}
// a Publish stamp names its axis: another axis's vN exported over this one's file is not this axis's vN (pack.js publishedScripts)
const stampOf = (prov, axis, raw) => (prov ? stamp(raw, { ...prov, how: prov.how?.[axis] ?? null, log: prov.log?.[axis] ?? null, publish: prov.publish ? { ...prov.publish, axis } : null }) : raw);

/** The published version a file on disk says it is (metadata.pawscript.publish.version), 0 when none. cur: a readCurrent()
 *  entry; raw: an item's, 0 too when the file's actions are not its (another axis's vN exported over it). */
export function publishedOf(cur, raw = null) {
  try {
    const f = JSON.parse(cur.text);
    return raw && JSON.stringify(f.actions) !== JSON.stringify(raw.actions) ? 0 : readProvenance(f).publish?.version || 0;
  } catch { return 0; }
}
/** paw-5vp4: axis files beside the video that an earlier Publish of this project wrote and this one does not (the axis was
 *  emptied or removed). found: discover().found; items: this publish's; commits: Set of the project's publish entry ids.
 *  Only a file still as Pawscript wrote it (someone else's edit is never touched). -> [found entry] */
export function staleAxisFiles(found, items, commits) {
  const now = new Set(items.map((it) => pathKey(it.path)));
  return Object.values(found || {}).filter((f) => {
    const p = readProvenance(f.parsed?.raw);
    return !now.has(pathKey(f.path)) && p.kind === 'pawscript' && commits.has(p.publish?.commit);
  });
}

/** Export items: the chosen axes through an export preset, into `dir` (else next to base). Written unless identical.
 *  alt: the `.pawscript` names (axisPath); path: a single axis goes to exactly this file (the name the save dialog took);
 *  bare: without what Pawscript writes about itself (provenance.js unstamped). */
export function exportItems(doc, { axes, base, dir = null, preset, alt = false, path = null, bare = false }) {
  const pick = Object.fromEntries(axes.filter((a) => doc.axes[a]?.length && axisName(a)).map((a) => [a, doc.axes[a]]));
  const scripts = buildExports(pick, preset);
  const at = dir ? joinPath(dir, fileName(base || 'untitled.mp4')) : base;
  return Object.entries(scripts).map(([axis, script]) => {
    const full = fileRaw(doc, axis, script), raw = bare ? unstamped(full) : full;
    return { axis, path: path && Object.keys(scripts).length === 1 ? path : axisPath(at, axis, { alt }), text: JSON.stringify(raw), raw, script, unchanged: false };
  });
}

/** Current disk state per target: {pathKey: {text, sha256} | null (absent/empty) | {error}}. */
export async function readCurrent(backend, paths) {
  const out = {};
  for (const p of paths) {
    try { out[pathKey(p)] = await readMaybe(backend, p); } catch (e) { out[pathKey(p)] = { error: e?.message || String(e) }; }
  }
  return out;
}

/**
 * Per item, what writing it takes (plus `expected`, the expectedSha256 to pass):
 *   create (nothing there) | skip (unchanged by us, or identical) | write (holds what we last read/wrote)
 *   conflict (not what we last saw there, or unreadable: confirm first)
 */
export function planWrites(items, current, shas) {
  return items.map((it) => {
    const k = pathKey(it.path), cur = current[k] ?? null;
    if (cur === null) return { ...it, action: 'create', expected: undefined };
    if (cur.error) return { ...it, action: 'conflict', expected: null, error: cur.error };
    if (it.unchanged || cur.text === it.text) return { ...it, action: 'skip' };
    return shas[k] && shas[k] === cur.sha256 ? { ...it, action: 'write', expected: cur.sha256 } : { ...it, action: 'conflict', expected: cur.sha256 };
  });
}

/** parseAxisFile, with a free name ('clip.pawscript (2).funscript', freeAxisPath) read as clip's .pawscript name, not as an
 *  axis file of a video called 'clip.pawscript (2)'. axis 'stroke': it is known to hold the stroke, so an axis word at its end is
 *  the video's own ('Solo.Twist.mp4'). */
function axisFileOf(path, axis = null, video = axis === 'stroke' ? path.replace(/(\.pawscript)?\.funscript$/i, '.x') : null) {
  const a = parseAxisFile(path, video), m = a && !a.alt && /^(.*)\.pawscript \(\d+\)$/i.exec(a.base);
  return m ? { ...a, base: m[1], alt: true } : a;
}
/** Is this script file named after the video and beside it, where a player looks for it (a .pawscript or free name too)? */
export function besideVideo(path, video) {
  const a = axisFileOf(path, null, video);
  return !!a && pathKey(a.base) === pathKey(stem(video));
}
/** The `.pawscript` name for an axis file ('clip.roll.funscript' -> 'clip.pawscript.roll.funscript'); null if it already is one
 *  (a free name 'clip.pawscript (2).funscript' too). axis: the axis it holds, when known. */
export function altPathOf(path, axis = null) {
  const a = axisFileOf(path, axis);
  if (!a || a.alt) return null;
  return joinPath(dirName(path), fileName(axisPath(a.base + '.x', a.axis, { alt: true })));
}

/** The conflict dialog's "Save as": each conflicting axis file -> its .pawscript name, or the next free one when that is held
 *  as a reference (paw-hci9m; freeFor). held: pathKeys. -> Map(plan item -> path) */
export function altTargets(conflicts, held = new Set()) {
  const out = new Map();
  for (const p of conflicts) {
    const alt = p.action === 'conflict' && p.axis && altPathOf(p.path, p.axis);
    if (alt) out.set(p, held.has(pathKey(alt)) ? freeFor(p.path, new Set([...held, pathKey(p.path)]), p.axis) : alt);
  }
  return out;
}

/**
 * Write a plan in order through backend.writeWithBackup. Stops at the first failure; updates `shas` for every
 * file written. Unresolved conflicts are refused.
 * -> { written: [item + {result}], backups: [first_backup paths], failed: null | {path, code, error} }
 */
export async function commitWrites(backend, plan, { shas, keep }) {
  const written = [], backups = [];
  for (const it of plan) {
    if (it.action === 'skip') continue;
    try {
      if (it.action === 'conflict') throw Object.assign(new Error('replacing it was not confirmed'), { code: 'conflict' });
      const result = await backend.writeWithBackup(it.path, it.text, { keep, expectedSha256: it.expected });
      shas[pathKey(it.path)] = result.sha256;
      if (result.first_backup) backups.push(result.first_backup);
      written.push({ ...it, result });
    } catch (e) {
      return { written, backups, failed: { path: it.path, code: e?.code || 'io', error: e?.message || String(e) } };
    }
  }
  return { written, backups, failed: null };
}

/**
 * The whole write pipeline for a save or an export.
 * ask(conflicts) -> 'replace' | 'alt' (axis files go to their .pawscript name) | 'cancel'.
 * -> { canceled } | { written, backups, failed, plan }
 */
export async function writeFiles({ backend, items, shas, ask, keep = 10 }) {
  let plan = planWrites(items, await readCurrent(backend, items.map((i) => i.path)), shas);
  const conflicts = plan.filter((p) => p.action === 'conflict');
  if (conflicts.length) {
    const choice = await ask(conflicts);
    if (choice !== 'replace' && choice !== 'alt') return { canceled: true };
    if (choice === 'alt') {
      const to = altTargets(plan, backend.held?.());
      const moved = plan.map((p) => (to.has(p) ? { ...p, path: to.get(p), unchanged: false } : p));
      const cur = await readCurrent(backend, moved.filter((p, i) => p !== plan[i]).map((p) => p.path));
      plan = moved.map((p, i) => (p !== plan[i] ? planWrites([p], cur, shas)[0] : p));
    }
    // confirmed: replace what the user was shown (writeWithBackup still refuses if it changes again; .bak first)
    plan = plan.map((p) => (p.action === 'conflict' ? { ...p, action: 'write', confirmed: true } : p));
  }
  return { ...(await commitWrites(backend, plan, { shas, keep })), plan };
}

/** The system's own words for showing a file in its folder. */
export const revealLabel = (ua = globalThis.navigator?.userAgent || '') => (/Macintosh/.test(ua) ? 'Reveal in Finder' : /Windows/.test(ua) ? 'Show in Explorer' : 'Show in folder');
