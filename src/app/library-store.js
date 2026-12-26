// paw-tghb8: library mode's store. One folder per video under the library root, named by the video's oshash (Stash's
// 16-hex hash), holding <stem>.pawproj, .pawruns, .pawhistory\, source.json and, for a download, media\. No index: a
// lookup is an exists of <folder>/source.json, and a different video with the same oshash (q1 differs) goes into
// <oshash>-<first 8 hex of its q1>. Pure apart from the backend calls passed in.
import { joinPath, pathKey, fileName } from './project-logic.js';

export const SOURCE_FILE = 'source.json';
const FOLDER = /^([0-9a-f]{16})(-[0-9a-f]{8})?$/;

/** <root>/<oshash>, or <root>/<oshash>-<first 8 hex of the q1 hash part> for a clash. */
export const libFolder = (root, oshash, q1 = null) => joinPath(root, q1 ? `${oshash}-${String(q1).split('-')[2].slice(0, 8)}` : oshash);

export function isLibraryPath(path, root) {
  const r = root ? pathKey(root).replace(/\/+$/, '') : '';
  return !!r && pathKey(path).startsWith(r + '/');
}

const str = (s) => typeof s === 'string' && s !== '';

/** source.json's text to {v: 1, oshash, project, video, removed?, pack?}; null for anything else. */
export function readSource(text) {
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (s?.v !== 1 || !str(s.oshash) || !str(s.project) || fileName(s.project) !== s.project) return null;
  const v = s.video;
  if (!(v?.kind === 'local' && str(v.path)) && !(v?.kind === 'stash' && str(v.server) && v.sceneId != null)) return null;
  return s;
}

export const sourceText = (source) => JSON.stringify(source, null, 2) + '\n';

export async function writeSource(be, folder, source) {
  await be.makeDir(folder);
  await be.writeText(joinPath(folder, SOURCE_FILE), sourceText(source));
}

async function sourceIn(be, folder) {
  const f = joinPath(folder, SOURCE_FILE);
  return (await be.exists(f)) ? readSource(await be.readText(f)) : null;
}

/** A folder whose source.json names a project that is there. One that can't be made out (a power cut leaves zeros) can stand for
 *  any project in the folder: with one there it is taken, so nothing is written over it. */
export async function folderTaken(be, folder) {
  const s = await sourceIn(be, folder);
  if (s) return !!(await be.exists(joinPath(folder, s.project)));
  return !!(await be.exists(joinPath(folder, SOURCE_FILE))) && (await be.listDir(folder, { ext: '.pawproj' })).some((e) => !e.is_dir);
}

/** Where a project of the video {oshash, q1} goes: {taken: its library project} when it has one, else {folder}: the plain
 *  folder, or the clash folder when the plain one holds another video's project; {} when both hold other videos' projects. */
export async function libraryPlace(be, root, { oshash, q1 }) {
  const hit = await findLibraryProject(be, root, { oshash, q1 });
  if (hit) return { taken: hit.project };
  for (const folder of [libFolder(root, oshash), ...(q1 ? [libFolder(root, oshash, q1)] : [])]) if (!(await folderTaken(be, folder))) return { folder };
  return {};
}

/** Is this project the video with fingerprint q1? Yes when that cannot be told (no q1 either side, unreadable project). */
async function sameVideo(be, project, q1) {
  if (!q1) return true;
  let hash;
  try { hash = JSON.parse(await be.readText(project))?.media?.hash; } catch { return true; }
  return hash?.algo !== 'q1' || !hash.value || hash.value === q1;
}

/** The library project of the video {oshash, q1}: the plain folder, then the clash folder; null when neither holds it. */
export async function findLibraryProject(be, root, { oshash, q1 }) {
  for (const folder of q1 ? [libFolder(root, oshash), libFolder(root, oshash, q1)] : [libFolder(root, oshash)]) {
    const source = await sourceIn(be, folder);
    if (!source) continue;
    const project = joinPath(folder, source.project);
    if (!(await be.exists(project)) || !(await sameVideo(be, project, q1))) continue;
    const others = (await be.listDir(folder, { ext: '.pawproj' })).filter((e) => !e.is_dir && pathKey(e.name) !== pathKey(source.project)).map((e) => e.name);
    return { project, folder, source, others };
  }
  return null;
}

const listOrNone = (be, dir, opts) => be.listDir(dir, opts).catch((e) => { if (e?.code === 'not_found') return []; throw e; });

/** One level of the root: [{folder, oshash, project, source, mediaBytes}] for each oshash folder with a readable source.json. A folder
 *  that can't be read is left out, never the whole list; throws when that leaves nothing. */
export async function listLibrary(be, root) {
  const out = [];
  let err = null;
  for (const e of await listOrNone(be, root)) {
    const m = e.is_dir && FOLDER.exec(e.name);
    if (!m) continue;
    const source = await sourceIn(be, e.path).catch((x) => { err = x; return null; });
    if (!source) continue;
    const mediaBytes = (await listOrNone(be, joinPath(e.path, 'media')).catch(() => [])).reduce((n, f) => n + (f.is_dir ? 0 : f.size || 0), 0);
    out.push({ folder: e.path, oshash: m[1], project: joinPath(e.path, source.project), source, mediaBytes });
  }
  if (err && !out.length) throw err;
  return out;
}
