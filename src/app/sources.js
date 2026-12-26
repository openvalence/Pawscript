// paw-tghb8: the Projects page's sources. The Library view's cards (one per library folder, from library-store.js
// listLibrary) and the badges of an added folder's videos: "has a script" (a <stem>*.funscript beside it), "in the
// library" (a library project for its oshash) and "published" (that project's source.json records a .paw). Pure apart
// from the backend calls passed in; ProjectPage.svelte shows them, test/library-sources.test.mjs tests them.
import { itemCard } from './library.js';
import { SOURCE_FILE, findLibraryProject, libFolder } from './library-store.js';
import { VIDEO_EXT, fileName, joinPath, pathKey } from './project-logic.js';

export const DISK_JOBS = 8;
const VIDEO_RE = new RegExp(`\\.(${VIDEO_EXT.join('|')})$`, 'i');
const stemOf = (name) => name.replace(/\.[^.]+$/, '').toLowerCase();

/** Is name <stem>.funscript or <stem>.<anything>.funscript of the video (files.rs matches_stem's rule, case ignored)? */
export function isScriptOf(name, videoName) {
  const s = stemOf(videoName), l = String(name).toLowerCase();
  if (!l.endsWith('.funscript')) return false;
  const b = l.slice(0, -10);
  return b === s || b.startsWith(s + '.');
}

/** Any of names is a funscript of the video (isScriptOf). */
export const scriptBeside = (names, videoName) => names.some((n) => isScriptOf(n, videoName));

export const badgesOf = ({ script, inLibrary, published }) => [
  ...(script ? [{ text: 'has a script', tone: 'info' }] : []),
  ...(inLibrary ? [{ text: 'in the library', tone: 'accent' }] : []),
  ...(published ? [{ text: 'published', tone: 'ok' }] : []),
];

/** listLibrary entries as project cards; every card here is in the library, so only "published" is worth a badge. lib:
 *  {folder, source, mediaBytes} for the video copy's size and Free space. */
export const libraryCards = (list) => list.map((e) => ({ ...itemCard({ path: e.project, kind: 'project', video: e.source.video?.path || null }), badges: badgesOf({ published: !!e.source.pack }), lib: { folder: e.folder, source: e.source, mediaBytes: e.mediaBytes } }));

/** The page's view still exists: To do, Recent, All projects, Library, Stash while it is set up (stash), or a folder that is still there. */
export const viewOk = (view, lib, stash = false) => view === 'todo' || view === 'recent' || view === 'all' || view === 'lib' || (view === 'stash' && stash) || lib.folders.some((f) => f.id === view);

/** paw-4onkx: the view the page opens on: the pinned row (settings 'projects.start') while it is there (viewOk; the Library
 *  row needs the library folder), else Recent. */
export const startView = (pin, lib, { root = null, stash = false } = {}) => (pin && viewOk(pin, lib, stash) && (pin !== 'lib' || !!root) ? pin : 'recent');

/** A Stash scene (lib/stash.js sceneCard) as a page card: no path, so no disk pass, no drag, no tags; opened through
 *  stash-open.js. Its badges: "has a script" (Stash's interactive flag) and "published" (a file under the Paw view). */
export const stashCard = (scene) => ({ key: 'stash:' + scene.id, name: scene.title, path: null, video: null, kind: 'stash', scene, tags: [], badges: badgesOf({ script: scene.interactive, published: scene.hasPaw }) });

/** Which of these paths are folders (dropped on the window: each is linked, the rest opens). */
export async function foldersIn(be, paths) {
  const is = await Promise.all(paths.map((p) => Promise.resolve(be.stat(p)).then((s) => !!s?.is_dir, () => false)));
  return paths.filter((_, i) => is[i]);
}

const isAddress = (p) => /^[a-z][a-z0-9+.-]+:\/\//i.test(p);
/** What was dropped, as paths Pawscript can open: on Linux a file on a network share arrives as an address (smb://nas/...), and the
 *  desktop knows its real path. One it has no path for is named and left out. */
export async function dropped(app, paths) {
  if (!paths?.some(isAddress)) return paths || [];
  const got = await app.backend.localPaths(paths), bad = got.filter(isAddress);
  if (bad.length) app.toast(`Can't open ${bad.length > 1 ? `${bad.length} files` : fileName(bad[0])} from there: mount the share as a folder, or copy to this computer first`, 'error', { timeout: 0 });
  return got.filter((p) => !isAddress(p));
}

/** A linked folder's entries with every subfolder's (paw-guflw). Dot folders, version folders (.pawhistory) and the recycle bin
 *  are left out, as is a subfolder that can't be read; the folder itself failing throws. live() false stops the walk. */
export async function listTree(be, dir, live = () => true) {
  const out = [], take = (list) => { for (const e of list || []) { out.push(e); if (e.is_dir && !/^[.$]|\.pawhistory$/i.test(e.name)) todo.push(e.path); } };
  const todo = [];
  take(await be.listDir(dir));
  while (todo.length && live()) await Promise.all(todo.splice(0, DISK_JOBS).map((d) => be.listDir(d).then(take, () => {})));
  return out;
}

/**
 * The badges of each video in a folder listing (listDir or listTree entries), by its path. The video's oshash (128 KiB) is
 * taken at most DISK_JOBS at a time; its q1 (up to 3 MiB) only when its oshash folder holds a source.json, to tell a
 * clash apart. Both are kept in hashes (path + size + mtime -> promise) for the page's life; the library's folders are
 * listed every time (one call, not one per video), so a project moved in since shows. A video that can't be hashed (too small, offline) gets no library
 * badge. root null (no library): the script badge alone. listed: the library's folders, when the caller has them.
 */
export async function folderBadges(be, root, entries, hashes = new Map(), listed = null) {
  const files = (entries || []).filter((e) => e && !e.is_dir);
  const videos = files.filter((e) => VIDEO_RE.test(e.name)), beside = new Map();   // folder -> its file names
  const dirOf = (e) => pathKey(e.path.slice(0, -e.name.length));
  for (const e of files) { const d = dirOf(e); if (!beside.has(d)) beside.set(d, []); beside.get(d).push(e.name); }
  const inLib = new Set((listed ?? (root && videos.length ? await Promise.resolve(be.listDir(root)).catch(() => []) : [])).map((e) => e.name.toLowerCase()));
  const out = {};
  let next = 0;
  const once = (k, f) => { if (!hashes.has(k)) hashes.set(k, f().catch(() => null)); return hashes.get(k); };
  const findIn = async (e) => {
    const k = pathKey(e.path) + '|' + e.size + '|' + e.mtime_ms;
    const oshash = await once(k, () => be.fileOshash(e.path));
    if (!oshash || !inLib.has(fileName(libFolder(root, oshash)).toLowerCase()) || !(await be.exists(joinPath(libFolder(root, oshash), SOURCE_FILE)))) return null;
    const q1 = await once(k + '|q1', async () => (await be.fileFingerprint?.(e.path))?.fingerprint || null);
    return findLibraryProject(be, root, { oshash, q1 });
  };
  const work = async () => {
    while (next < videos.length) {
      const e = videos[next++];
      const hit = root ? await findIn(e).catch(() => null) : null;
      out[e.path] = badgesOf({ script: scriptBeside(beside.get(dirOf(e)), fileName(e.path)), inLibrary: !!hit, published: !!hit?.source.pack });
    }
  };
  await Promise.all(Array.from({ length: Math.min(DISK_JOBS, videos.length) }, work));
  return out;
}
