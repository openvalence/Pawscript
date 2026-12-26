// paw-tghb8 (task 4): the old projects folder (<data_dir>/projects) folded into the library at start, and the helpers Move to
// library shares with it: moving a project's files as one step, and its key moved in recent, the Projects page and the
// resume store. A project whose video cannot be read stays where it is (#projectOf still finds it there).
import { joinPath, fileName, dirName, pathKey } from './project-logic.js';
import { isLibraryPath, libraryPlace, writeSource } from './library-store.js';
import { historyDir, lockHeld, lockOwner } from './project-history.js';
import { thumbKey } from './home.js';
import { readLibrary, moveItem } from './library.js';
import { listTree } from './sources.js';
import { REF_DIR } from '../lib/references.js';

const RESUME = 'pawscript.resume';   // project.svelte.js / tabs.svelte.js: the resume store
const errText = (e) => e?.message || String(e);
const isDir = (be, p) => Promise.resolve(be.stat(p)).then((s) => !!s?.exists).catch(() => false);   // exists: a file or a folder
const runsOf = (project) => project.replace(/\.pawproj$/i, '.pawruns');

/** bin: each one a checked copy, the old one to the Recycle Bin. Move each [from, to] in turn, then run `then`; a failure moves back what moved and throws, naming the file. -> the
 *  sources move_path moved whole but could not delete afterwards (renamed aside), to be said */
export async function moveAll(be, pairs, then = null, bin = false) {
  const done = [], left = [];
  try {
    for (const [from, to] of pairs) {
      try { const r = await be.movePath(from, to, bin); if (r?.left) left.push(r.left); } catch (e) {
        // a copy move_path could not remove again stays at `to`
        const copy = e?.code !== 'exists' && (await isDir(be, to));
        throw Object.assign(new Error(`${fileName(from)} could not be moved: ${errText(e)}${copy ? `. A copy of it was left at ${to}` : ''}`), { code: e?.code });
      }
      done.push([from, to]);
    }
    await then?.();
  } catch (e) {
    const stuck = [];
    for (const [from, to] of done.reverse()) await Promise.resolve(be.movePath(to, from)).then((r) => { if (r?.left) left.push(r.left); }, () => stuck.push(to));
    if (stuck.length) e.message += `. ${stuck.map(fileName).join(', ')} could not be moved back from ${stuck[0].replace(/[\\/][^\\/]*$/, '')}`;
    if (left.length) e.message += `. ${leftText(left)}`;
    throw e;
  }
  return left;
}
/** moveAll's leftovers, said */
export const leftText = (left) => `An old copy could not be deleted, delete it yourself: ${left.join(', ')}`;

/** A project moved from `from` to `to`: its recent entry, its Projects page folder and tags, its resume state and open tab follow. */
export function movedKey(app, from, to) {
  const s = app.settings, is = (p) => typeof p === 'string' && pathKey(p) === pathKey(from);
  const recent = s.get('recent');
  if (Array.isArray(recent) && recent.some((e) => is(e?.path))) s.set('recent', recent.filter((e) => pathKey(e?.path || '') !== pathKey(to)).map((e) => (is(e?.path) ? { ...e, path: to, name: fileName(to) } : e)));
  const lib = readLibrary(s.get('library')), next = moveItem(lib, from, to);
  if (next !== lib) s.set('library', next);
  app.tabs?.moved?.(from, to);
  const st = s.storage;
  if (!st) return;
  try {
    const r = JSON.parse(st.getItem(RESUME) || 'null');
    if (!r) return;
    const doc = r.docs?.[pathKey(from)];
    if (doc) { r.docs[pathKey(to)] = doc; delete r.docs[pathKey(from)]; }
    for (const k of ['last', 'active']) if (is(r[k])) r[k] = to;
    if (Array.isArray(r.open)) r.open = r.open.map((p) => (is(p) ? to : p));
    st.setItem(RESUME, JSON.stringify(r));
  } catch (e) { console.warn('[library] resume not moved:', e); }
}

/** A project moved from `from` to `to`: the reference records (<data_dir>/references, lib/references.js) that name its
 *  .pawproj or .pawruns name the moved ones (experiments/fusion/score.mjs skips a record whose files are gone). */
export async function movedRefs(be, dataDir, from, to) {
  const dir = joinPath(dataDir, REF_DIR), was = [pathKey(from), pathKey(runsOf(from))];
  let list;
  try { list = await be.listDir(dir, { ext: '.json' }); } catch (e) { if (e?.code !== 'not_found') console.warn('[library] references not read:', e); return; }
  for (const e of list) {
    try {
      const r = JSON.parse(await be.readText(e.path));
      if (r?.kind !== 'pawscript-reference' || (!was.includes(pathKey(r.project || '')) && !was.includes(pathKey(r.runsFile || '')))) continue;
      await be.writeText(e.path, JSON.stringify({ ...r, ...(pathKey(r.project || '') === was[0] ? { project: to } : {}), ...(pathKey(r.runsFile || '') === was[1] ? { runsFile: runsOf(to) } : {}) }, null, 1));
    } catch (err) { console.warn('[library] reference not moved:', e.path, err); }
  }
}

/** One closed project into the library folder of its video, its runs and history with it. Nothing is asked here. bin: moveAll's.
 *  -> {left} (moved; the old copies that could not be deleted) | {why, error?: true} (it stays where it is, and why) */
async function moveOne(app, { root, dataDir, unsaved, bin = false }, p) {
  const be = app.backend, no = (why, error) => ({ why, error });
  if (unsaved.has(pathKey(p))) return no('it has changes that are not written yet, open it once');   // app data holds newer work for it, found by this path: it stays until that is written
  const tab = app.tabs?.appFor?.(p), parked = tab && app.tabs.parked?.[tab.tabId];   // a parked tab holds only its path, which follows (movedKey); at a start it stays until a start where it is not open
  if (tab && !(bin && parked && !parked.loading)) return no('it is open in a tab');   // before the lock: this window's own lock is no other window
  let media, id;
  try { media = JSON.parse(await be.readText(p))?.media; } catch { return no('it could not be read'); }
  const video = media?.path;
  if (typeof video !== 'string' || !video) return no('it has no video');
  if (bin) {
    if ((await be.stat(p)).readonly) return no('it is read-only');
    const rel = typeof media.relativePath === 'string' && joinPath(dirName(p), media.relativePath);   // a copied folder: it opens the video beside it (openProject), the library would open the other one
    if (rel && pathKey(rel) !== pathKey(video) && (await be.exists(rel))) return no('its video was moved since, open it and use Move to library');
  }
  try { id = { oshash: await be.fileOshash(video), q1: (await be.fileFingerprint(video))?.fingerprint || null }; } catch { return no('its video could not be read'); }   // gone, offline, too small: stays
  let hist = null;
  for (const h of [historyDir(p), joinPath(dataDir, 'history/' + thumbKey(p))]) if (await isDir(be, h)) { hist = h; break; }
  if (hist && (await lockHeld(be, joinPath(hist, 'lock.json'), { ...(await lockOwner(be)), app: dataDir }))) return no('it is open in another Pawscript window');
  const place = await libraryPlace(be, root, id);
  if (!place.folder) return no('its video already has a project in the library');
  const to = joinPath(place.folder, fileName(p)), pairs = [[p, to]];
  if (await be.exists(runsOf(p))) pairs.push([runsOf(p), runsOf(to)]);
  if (hist) pairs.push([hist, historyDir(to)]);
  let left;
  try {
    await be.makeDir(place.folder);
    left = await moveAll(be, pairs, () => writeSource(be, place.folder, { v: 1, oshash: id.oshash, project: fileName(to), video: { kind: 'local', path: video } }), bin);
  } catch (e) { return no(errText(e), true); }
  movedKey(app, p, to);
  await movedRefs(be, dataDir, p, to);
  return { left };
}
/** The projects app data holds newer work for: L.findCandidate matches an autosave by its project_path, so a moved one would open without it. */
const unsavedOf = async (be) => new Set((typeof be.autosaveList === 'function' ? await be.autosaveList() : []).filter((c) => c.unsaved_work && c.project_path).map((c) => pathKey(c.project_path)));

/** One projects-folder project into the library -> moved (true), or left where it is (false). */
async function foldOne(app, where, p) {
  const r = await moveOne(app, where, p);
  if (r.error) app.toast(`${fileName(p)} stayed in the projects folder: ${r.why}`, 'warn');
  else if (r.left?.length) app.toast(`${fileName(p)} moved into the library. ${leftText(r.left)}`, 'warn', { timeout: 0 });
  return !r.why;
}

/** The projects the Projects page knows (Recent, filed or tagged, in a linked folder) that are not in the library. live() false stops the look.
 *  -> {list: [path], away: [{path, why}] (named by the page, on a drive or in a folder that is not there now)}. One that was deleted is neither. */
export async function besideProjects(app, live = () => true) {
  const be = app.backend, { library: root, data_dir: dataDir } = await be.appPaths();
  if (!root || !dataDir) return { list: [], away: [] };
  const lib = readLibrary(app.settings.get('library')), all = new Map(), out = { list: [], away: [] };
  const add = (p) => { if (/\.pawproj$/i.test(p) && !all.has(pathKey(p)) && !isLibraryPath(p, root) && !isLibraryPath(p, joinPath(dataDir, 'projects'))) all.set(pathKey(p), p); };
  for (const e of [...app.settings.get('recent'), ...lib.items]) if (typeof e?.path === 'string') add(e.path);
  for (const f of lib.folders) if (f.dir && live()) for (const e of await listTree(be, f.dir, live).catch(() => [])) if (!e.is_dir) add(e.path);
  const there = (p) => Promise.resolve(be.stat(p)).then((s) => !!s?.exists, () => false);
  await Promise.all([...all.values()].map(async (path) => {
    if (await there(path)) out.list.push(path);
    else if (!(await there(dirName(path)))) out.away.push({ path, why: 'its folder is not there' });
  }));
  out.list.sort((a, b) => a.localeCompare(b));
  return out;
}

/** These projects into the library, one after another; the old files go to the Recycle Bin. One that is open in this window is written, moved and
 *  opened again in its tab (moveToLibrary). onstep(n, path): before the nth; stopped():
 *  looked at between two. -> {moved, stayed: [{path, why}], left: [old copies that could not be deleted]} */
export async function moveProjects(app, list, { onstep = () => {}, stopped = () => false } = {}) {
  const be = app.backend, out = { moved: 0, stayed: [], left: [] }, paths = await be.appPaths();
  const where = { root: paths.library, dataDir: paths.data_dir, unsaved: await unsavedOf(be), bin: true };
  for (const [i, path] of list.entries()) {
    if (stopped()) break;
    onstep(i, path);
    const tab = app.tabs?.appFor?.(path), open = tab?.project?.path && pathKey(tab.project.path) === pathKey(path);
    const r = await (open ? tab.project.moveToLibrary({ batch: true }) : moveOne(app, where, path)).catch((e) => ({ why: errText(e) }));   // a drive that goes away in the middle
    if (r.why) out.stayed.push({ path, why: r.why }); else { out.moved++; out.left.push(...r.left); }
  }
  return out;
}

/** Each <data_dir>/projects/*.pawproj whose video can be read moves into the library folder of that video. Runs at every
 *  start, after the tabs are back (App.svelte): a video on an offline share waits for its timeout without holding them up.
 *  One listDir when the folder is empty or gone. -> {moved, stayed} */
export async function foldProjects(app) {
  const be = app.backend, out = { moved: 0, stayed: 0 };
  let paths, list, unsaved;
  try { paths = await be.appPaths(); } catch { return out; }
  if (!paths?.library || !paths.data_dir) return out;   // an older shell: no library
  try { list = await be.listDir(joinPath(paths.data_dir, 'projects'), { ext: '.pawproj' }); }
  catch (e) { if (e?.code !== 'not_found') app.toast(`The projects folder could not be read to move its projects into the library: ${errText(e)}`, 'warn'); return out; }
  try { unsaved = await unsavedOf(be); }
  catch (e) { console.warn('[library] fold: autosaves not read, nothing moved:', e); return out; }
  for (const e of list) {
    if (e.is_dir) continue;
    if (await foldOne(app, { root: paths.library, dataDir: paths.data_dir, unsaved }, e.path)) out.moved++; else out.stayed++;
  }
  if (out.moved) app.toast(`${out.moved} project${out.moved === 1 ? '' : 's'} moved into the library`, 'quiet');
  return out;
}
