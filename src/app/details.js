// details.js -- paw-4onkx: a project's details as the project page's panel edits them: title, description, performers, tags
// and creator (who scripted it). Kept in the project (.pawproj block `details`, doc.project.extra.details, undoable:
// doc.svelte.js) and carried by the exports: the funscript's metadata gets all five (withDetails), the paw document's meta
// title and creator, a bean's meta creator only (lib/paw/export.js pawMeta). A closed project is changed in its file
// (writeDetails); an open one through its document (project.svelte.js setDetails). Pure apart from the backend passed in.
import { setBlockText, ProjectError } from '../lib/io/project.js';
import { historyDir, lockHeld, lockOwner, contentKey, kindOf, statusOf } from './project-history.js';
import { thumbKey } from './home.js';
import { joinPath, fileName, pathKey, readMaybe } from './project-logic.js';

const str = (v) => String(v ?? '').trim();
/** A list as stored: a list or text (tags: separated by commas; performers: one per line, as "Doe, Jane" holds a comma),
 *  trimmed, each name once (case ignored). */
export const cleanList = (v, sep = ',') => (Array.isArray(v) ? v : String(v ?? '').split(sep)).map(str).filter((x, i, a) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);

/** Details as stored: only the fields that hold something; null when none does. */
export function cleanDetails(d) {
  const out = {};
  for (const k of ['title', 'description', 'creator']) if (str(d?.[k])) out[k] = str(d[k]);
  for (const [k, sep] of [['performers', '\n'], ['tags', ',']]) { const l = cleanList(d?.[k], sep); if (l.length) out[k] = l; }
  return Object.keys(out).length ? out : null;
}

/** The project page panel's form (LibraryPanel): each field the project's details' (d), else the Stash scene's (s,
 *  stash.js scene()): one empty in the project never hides the scene's. Performers one per line, tags by commas. */
export function formOf(d, s) {
  d ||= {}; s ||= {};
  return { title: d.title || s.title || '', description: d.description || s.details || '', performers: (d.performers || s.performers || []).join('\n'),
    tags: (d.tags || s.tags || []).join(', '), creator: d.creator || '', studio: s.studio || '', date: s.date || '', rating: String(s.rating100 ?? '') };
}

/** The form as stash.js saveScene takes it (scene()'s shape), only the fields edited since it was loaded (loaded: the form
 *  then): one he never touched is left out, so Stash keeps its own (tags its tagger added since the project copied them).
 *  A rating that isn't a number keeps the scene's. */
export function sceneEdits(f, scene, loaded) {
  const det = cleanDetails(f) || {}, r = String(f.rating ?? '').trim(), n = r === '' ? null : Math.max(0, Math.min(100, Math.round(Number(r))));
  const all = { title: ['title', det.title || ''], details: ['description', det.description || ''], performers: ['performers', det.performers || []], tags: ['tags', det.tags || []],
    studio: ['studio', f.studio], date: ['date', f.date], rating100: ['rating', Number.isFinite(n) || n === null ? n : scene.rating100] };
  return Object.fromEntries(Object.entries(all).filter(([, [k]]) => String(f[k] ?? '') !== String(loaded?.[k] ?? '')).map(([k, [, v]]) => [k, v]));
}

/** A funscript's metadata with the project's details in: each of the five keys the details hold set from them; a key they
 *  leave empty keeps what the file has (a foreign script's own title is never dropped). A file with no creator of its own gets
 *  the settings' (creator, details.creator). No details and no creator: the metadata as it was. */
export function withDetails(md, details, creator = '') {
  if (!details && !creator) return md;
  const out = { ...(md && typeof md === 'object' && !Array.isArray(md) ? md : {}) };
  for (const k of ['title', 'description', 'creator', 'performers', 'tags']) if (details?.[k]?.length) out[k] = details[k];
  if (creator && !out.creator) out.creator = creator;
  return out;
}

/** The folders a project's history can be in (beside it, in app data), once nothing else holds the project: another window's lock, newer
 *  work kept in app data: refused. */
async function freeDirs(be, path, dataDir) {
  const dirs = [historyDir(path), ...(dataDir ? [joinPath(dataDir, 'history/' + thumbKey(path))] : [])];
  const me = { ...(await lockOwner(be)), app: dataDir };
  for (const d of dirs) if (await lockHeld(be, joinPath(d, 'lock.json'), me)) throw new Error(`${fileName(path)} is open in another Pawscript window`);
  const auto = await Promise.resolve(be.autosaveList?.(path)).catch(() => []);
  if ((auto || []).some((c) => c.unsaved_work && c.project_path && pathKey(c.project_path) === pathKey(path))) throw new Error(`${fileName(path)} has unsaved work kept in app data. Open it to change it`);
  return dirs;
}

/**
 * A closed project's details written into its file: the file read, its `details` block set (nothing else touched, lib/io
 * project.js setBlockText), written back only if it is still what was read. Refused while another window holds its lock or
 * app data holds newer work for it. Its undo history stays paired with the file (undo.json's projectSha follows). dataDir:
 * the app data folder (the history may be kept there). -> the new sha256
 */
export async function writeDetails(be, path, details, { dataDir = null, keep } = {}) {
  const dirs = await freeDirs(be, path, dataDir);
  const f = await readMaybe(be, path);
  if (!f) throw new Error(`${fileName(path)} is empty or gone`);
  let text;
  try { text = setBlockText(f.text, 'details', cleanDetails(details) ?? undefined); }
  catch (e) { throw new Error(`${fileName(path)} could not be read: ${e instanceof ProjectError ? e.errors?.[0]?.message || e.message : e.message}`); }
  if (text === f.text) return f.sha256;
  const res = await be.writeWithBackup(path, text, { keep, expectedSha256: f.sha256 });
  const was = `"projectSha":${JSON.stringify(f.sha256)}`;
  for (const d of dirs) {
    const u = joinPath(d, 'undo.json');
    const t = await Promise.resolve(be.readText(u)).catch(() => null);
    if (t?.includes(was)) await be.writeText(u, t.replace(was, `"projectSha":${JSON.stringify(res.sha256)}`));
  }
  return res.sha256;
}

/**
 * A commit in a closed project's history (paw-sazt9), as project.svelte.js commit() makes one: the project as it is on the disk, a status, a
 * note. Same refusals as writeDetails. The history that is there is kept: one that can't be read is never written over.
 * -> {entry, undo()} | null when neither the project nor its status is new
 */
export async function commitFile(be, path, { status = null, note = '' } = {}, { dataDir = null } = {}) {
  const dirs = await freeDirs(be, path, dataDir), f = await readMaybe(be, path);
  if (!f) throw new Error(`${fileName(path)} is empty or gone`);
  let dir = null;
  for (const d of dirs) if (!dir && ((await be.exists(joinPath(d, 'index.json'))) || (await be.exists(joinPath(d, 'undo.json'))))) dir = d;
  if (!dir) { dir = dirs[0]; try { await be.makeDir(dir); } catch (e) { if (!dirs[1]) throw e; dir = dirs[1]; await be.makeDir(dir); } }
  // only a read that says there is none starts a new history: a share that stumbles throws, and nothing is written over
  const file = joinPath(dir, 'index.json'), was = await be.readText(file).catch((e) => { if (e?.code !== 'not_found') throw e; return null; });
  let list = [];
  if (was != null) { try { list = JSON.parse(was).checkpoints; } catch { list = null; } if (!Array.isArray(list)) throw new Error(`the history of ${fileName(path)} could not be read`); }
  const last = list.at(-1), key = contentKey(f.text), same = last?.key === key, words = str(note);
  if (same && kindOf(last) !== 'auto' && (!status || status === statusOf(list))) return null;
  const says = { label: 'Commit', auto: false, kind: 'commit', ...(words ? { note: words } : {}), ...(status ? { status } : {}) };
  let entry, made = null;
  if (same && kindOf(last) === 'auto' && !last.keep) { const { scope: _, ...rest } = last; entry = { ...rest, ...says }; list = [...list.slice(0, -1), entry]; }
  else {
    const at = Math.max(Date.now(), (last?.at || 0) + 1);
    entry = { id: String(at), at, ...says, key, changes: [], ...(same && last.sum ? { sum: last.sum } : {}), ...(last?.runRefs ? { runRefs: last.runRefs } : {}) };
    made = joinPath(dir, entry.id + '.pawproj');
    await be.writeText(made, f.text);
    list = [...list, entry];
  }
  const text = JSON.stringify({ v: 1, checkpoints: list }, null, 1);
  await be.writeText(file, text);
  return { entry, undo: async () => {
    await freeDirs(be, path, dataDir);
    if ((await be.readText(file)) !== text) throw new Error(`${fileName(path)} was committed again since`);
    await be.writeText(file, was ?? JSON.stringify({ v: 1, checkpoints: [] }));
    if (made) await be.remove(made);
  } };
}
