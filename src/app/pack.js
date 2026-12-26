// pack.js -- File > Pack project (paw-2k9s, .paw paw-qno0.2): one .paw a friend opens in Pawscript or a paw player (or
// unpacks with any zip tool): the video byte for byte, the project's bean (then the beans linked to it, the file as opened
// and each kept reference: lib/paw/ref-beans.js), every axis as a
// standard .funscript named the way players expect beside the video, the .pawproj and its .pawruns, and the manifest.
// Format: OpenValence/Paw spec/paw.md (docs/formats/paw.md); a .pawpack 1.x (docs/formats/pawpack.md) still opens. The
// bytes are streamed by the shell (src-tauri/src/pack.rs, backend.packWrite / packManifest / packUnpack), never through
// this heap except the runs (the same encode a save does). Everything above `packProject` is pure (test/pack.test.mjs).

import { fileName, dirName, stem, joinPath, pathKey, projectDoc, exportItems } from './project-logic.js';
import { serialize as serializeProject, BUILTIN_PRESETS, axisPath } from '../lib/io/index.js';
import { APP_VERSION, APP_BUILD, readProvenance, authorOf, actionsOf } from '../lib/provenance.js';
import { finalAxes, provOf, detailsOf } from '../lib/finish.js';
import { encodeRunsAsync } from '../lib/runs-file.js';
import { PACK, packManifest, checkPackFiles, checkPackManifest as checkPaw, safeName, parseBean, fromFunscript, VERSION } from '../lib/paw/vendor/paw.js';
import { pawOfApp, fingerprintOf, beanText, pawMeta } from '../lib/paw/export.js';
import { referenceBeans } from '../lib/paw/ref-beans.js';
import { withShots, noShotsLine } from '../lib/paw/shots.js';
import { publishState } from '../features/history/publish-state.js';
import { publishKey, contentKey } from './project-history.js';
import { playheadFrameStart } from '../lib/lane.js';

export const PACK_FORMAT = PACK.format, PACK_MAJOR = PACK.major, MANIFEST = PACK.manifest;
export const isPackPath = (p) => /\.paw(?:pack)?$/i.test(String(p || ''));
const errText = (e) => e?.message || String(e);

export function fmtBytes(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, x = Math.max(0, +n || 0);
  while (x >= 1000 && i < u.length - 1) { x /= 1024; i++; }
  return `${i ? (x < 10 ? x.toFixed(1) : Math.round(x)) : Math.round(x)} ${u[i]}`;
}

// ---------- paths and privacy ----------
// a whole string that is an absolute path: C:\..., C:/..., \\server\..., /Users/... (and the other usual unix homes)
const ABS = /^(?:[A-Za-z]:[\\/]|\\\\[^\\/]|\/\/[^/]|\/(?:Users|home|mnt|media|Volumes|private|tmp|var|opt|srv|root)\/)/i;
// an absolute path inside a longer string (a note, a message): up to the next space or quote, past the ones in the user
// folder's own name (C:\Users\Ann Lee\..., C:\Users\O'Neil\...)
const EMBED = /(?:(?<![\p{L}\p{N}])[A-Za-z]:[\\/](?:Users[\\/][^\\/"<>|?*:\n]+(?=[\\/]))?|\\\\[^\\/\s"']+[\\/])[^\s"'<>|?*]*/giu;
const isAbs = (s) => typeof s === 'string' && ABS.test(s);

/** An absolute path -> the part under the first of `roots` that holds it ('/'-separated), else its file name. */
export function relName(p, roots = []) {
  const k = pathKey(p);
  for (const r of roots) {
    if (!r) continue;
    const rr = String(r).replace(/\\/g, '/').replace(/\/+$/, '') + '/';   // cut by its own length: a key can be longer (a Turkish İ is two characters in lower case)
    if (k.startsWith(pathKey(rr))) return String(p).replace(/\\/g, '/').slice(rr.length);
  }
  return fileName(p);
}

/** A copy of a JSON-like value with every absolute path made relative (relName); unchanged parts are the same objects.
 *  skip: keys left as they are (typed arrays, frame data). */
export function scrubPaths(v, roots = [], skip = null) {
  if (typeof v === 'string') return isAbs(v) ? relName(v, roots) : v.replace(EMBED, (m) => relName(m, roots));
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) { let out = null; v.forEach((x, i) => { const y = scrubPaths(x, roots); if (y !== x) (out ??= v.slice())[i] = y; }); return out || v; }
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return v;   // Map, Set, class instances: not JSON
  let out = null;
  for (const [k, x] of Object.entries(v)) {
    if (skip?.has(k)) continue;
    const y = scrubPaths(x, roots);
    if (y !== x) (out ??= { ...v })[k] = y;
  }
  return out || v;
}

/** The user name a path under the user's home names ('C:\\Users\\Ann\\...' -> 'Ann'), else ''. */
export const userOf = (p) => /[\\/](?:Users|home)[\\/]([^\\/]+)/i.exec(String(p || ''))?.[1] || '';

/** What in `text` (JSON) must not leave this machine: absolute paths, the user's home folder. -> ['why', ...] ([] = clean).
 *  A backslash of a path is doubled in JSON: `Durée:\n`, a line break or a quote behind a colon, is no drive. */
export function privacyIssues(text, { user = '' } = {}) {
  const s = String(text), out = [];
  const m = /(?<![\p{L}\p{N}])([A-Za-z]:(?:\\\\|\/|\\(?!["bfnrtu]))+[^\s"'<>|?*\\/]*)/u.exec(s) || /(\\\\[^\\/\s"']+\\)/.exec(s);
  if (m) out.push(`an absolute path (${m[1].slice(0, 24)}…)`);
  if (user && new RegExp(`(?:Users|home)(?:\\\\\\\\|\\\\|/)+${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(s)) out.push('the user folder');
  return out;
}

/** The JSON manifest of a .pawruns file's bytes (what privacyIssues reads; the frame sections are numbers). */
export function runsManifestText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const n = new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(8, true);
  return new TextDecoder().decode(u8.subarray(12, 12 + n));
}

// ---------- names and manifest ----------
/** Inside the pack, all at the root: the video under its own name, the scripts / project / runs named after it. */
export function packNames({ video = null, project = null } = {}) {
  const base = video ? fileName(video) : stem(fileName(project || 'untitled')) + '.pawproj';
  const s = stem(base);
  return { base, video: video ? base : null, project: s + '.pawproj', runs: s + '.pawruns', bean: s + '.bean', pack: s + '.paw' };
}

/** A project title as a manifest takes it (spec/paw.md 2.1): at most 128 characters, none when empty or holding a URL. */
export const manifestTitle = (t) => { const s = [...String(t ?? '').trim()].slice(0, 128).join(''); return s && !s.includes('://') ? s : null; };
/** Project tags as a manifest takes them (spec/paw.md 2.1): each cut to 64 characters, none holding a URL, each once
 *  (case ignored), at most 64; none: null. */
export function manifestTags(tags) {
  const out = [], seen = new Set();
  for (const t of Array.isArray(tags) ? tags : []) {
    const s = [...String(t ?? '').trim()].slice(0, 64).join('');
    if (!s || s.includes('://') || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase()); out.push(s);
    if (out.length === 64) break;
  }
  return out.length ? out : null;
}

/** The manifest the shell completes (it adds `files`: name, role, size, sha256 per entry). title: the project's details
 *  title, tags and performers as characters (manifest 2.1; never in a bean). */
export function buildManifest({ now = new Date(), commit = null, media = null, names, published = null, title = null, tags = null, characters = null }) {
  const m = media || {}, num = (x) => (Number.isFinite(x) && x > 0 ? x : null);
  return packManifest({
    title: manifestTitle(title),
    tags: manifestTags(tags),
    characters: manifestTags(characters),   // the project's performers: the characters / actors in the video
    created: now.toISOString(),
    app: { name: 'Pawscript', version: APP_VERSION, commit: commit || null },
    video: names.video ? { name: names.video, durationMs: num(m.durationMs), fps: num(m.fps), width: num(m.width), height: num(m.height), size: num(m.size) } : null,
    project: names.project,
    // paw-up1r stage 2: the scripts in the pack are this published version (absent: never published, the current work)
    published: published ? { version: published.version, date: published.at ? new Date(published.at).toISOString() : null } : null,
  });
}

/** The shell's name check (pack.rs safe_name), from the paw library: relative, no '..', no drive, nothing Windows refuses. */
export const safeEntryName = safeName;

/** A manifest read from a pack (a .paw 2.x or a .pawpack 1.x) -> throws an Error with a plain message when it cannot be
 *  opened here. */
export function checkPackManifest(m) {
  const v1 = m?.format === PACK.v1.format;
  if (m?.format !== PACK_FORMAT && !v1) throw new Error('not a Pawscript pack');
  const major = Number(String(m.version ?? '').split('.')[0]);
  if (!Number.isInteger(major)) throw new Error(`pack version ${JSON.stringify(m.version)} is not a version`);
  if (major > (v1 ? PACK.v1.major : PACK_MAJOR)) throw new Error(`made by a newer Pawscript (pack format ${m.version}), update Pawscript to open it`);
  const files = Array.isArray(m.files) ? m.files : [];
  for (const f of files) {
    if (!safeEntryName(f?.name)) throw new Error(`it names a file outside its folder (${JSON.stringify(f?.name)}): refused`);
    if (!/^[0-9a-f]{64}$/i.test(String(f.sha256 || ''))) throw new Error(`${f.name} has no checksum`);
  }
  if (!files.length) throw new Error('it lists no files');
  if (!v1) try { checkPaw(m); } catch (e) { throw new Error(`its manifest breaks the .paw rules (${e.message})`); }
  return m;
}

/** Where a pack unpacks: a folder named after it, beside it; ' (2)', ' (3)' ... when that name is taken. Without the dots and
 *  spaces at its end ('so close....paw'): Windows makes the folder without them, and then finds nothing under the name with them. */
export function unpackDir(packPath, taken = () => false, parent = dirName(packPath)) {
  const s = stem(fileName(packPath)).replace(/[. ]+$/, '') || 'pack';
  for (let i = 1; ; i++) { const d = joinPath(parent, i === 1 ? s : `${s} (${i})`); if (!taken(d)) return d; }
}

/** The published funscripts beside the video (the files Publish last wrote, doc.files), read from disk, named after the
 *  pack's base: [{name, raw}] ([] when one cannot be read, or with version, is not that axis's vN as Publish wrote it: an
 *  export replaced it or it was edited elsewhere since; the caller falls back to the current work). A stamp from before
 *  Publish named the axis passes on its version. adopted: a v1 adopted at open from a project before Publish
 *  (project.svelte.js #publishedFrom): its files carry no Publish stamp and are v1 as they are; a stamped one is checked. */
export async function publishedScripts(be, files = {}, base, version = 0, adopted = false) {
  const out = [];
  for (const [axis, f] of Object.entries(files || {})) {
    if (!f?.path) continue;
    let raw = null;
    try { raw = JSON.parse(await be.readText(f.path)); } catch { return []; }
    const p = version ? readProvenance(raw) : null;
    if (p && !(adopted && !p.publish) && (p.kind !== 'pawscript' || p.publish?.version !== version || (p.publish.axis ?? axis) !== axis)) return [];
    out.push({ axis, name: axisPath(base, axis), raw });
  }
  return out;
}

/** The ghosts with each reference's author: one recorded at the open, else read from its file now (a project from before
 *  authors were kept); a file that is gone or unreadable gives none. */
export async function refsWithAuthors(be, ghosts = []) {
  return Promise.all((ghosts || []).map(async (g) => {
    if (g?.source?.kind !== 'reference' || g.source.compare || g.source.author) return g;
    let author = null;
    try { author = authorOf(JSON.parse(await be.readText(g.source.path))); } catch { /* gone or unreadable: no author */ }
    return author ? { ...g, source: { ...g.source, author } } : g;
  }));
}

// ---------- the commands ----------
const RUN_TYPED = new Set(['samples', 'channels', 'confidence', 'points', 'points0', 'points0Primary', 'frames', 'lane']);
export const packReady = (app) => typeof app?.backend?.packWrite === 'function';
export const NEEDS_SHELL = 'Needs an app restart / update: this build of the shell cannot write packs yet';
export const PACK_TIP = 'One .paw file with the video, the project and its runs\nThe script inside as a bean and a .funscript per axis\nOpens in Pawscript and paw players; any zip tool unpacks it';

/** What a pack's scripts are, one answer for the export dialog and packProject (paw-up1r stage 2): the published funscripts
 *  beside the video as read now, and pv {version, changed} (changed: publishState's, the work is no longer that version);
 *  {scripts: [], pv: null} when nothing is published or a published file is gone, unreadable or not vN: the pack holds the current final. */
export async function packSource(app, be, base) {
  const pub = app.project?.published, scripts = pub ? await publishedScripts(be, app.doc.files, base, pub.version, pub.adopted) : [];
  return { scripts, pv: scripts.length ? { version: pub.version, changed: !!publishState(app)?.changed } : null };
}
/** pv as one line when the work changed since vN: the pack's scripts are vN, its project the current work. */
export const changedLine = (pv) => (pv?.changed ? `The pack's funscripts and bean are v${pv.version}, and its project holds the changes since. Publish first to put them in the funscripts too.` : '');

const fail = (code, message) => Object.assign(new Error(message), { code });

/** The entries and manifest of the open project's pack, no dialog, no busy and no write (Pack project and the library's
 *  Publish, paw-publish.js). The runs are staged in the app cache (staged: that file, for the caller to remove). publish:
 *  {version, commit, date, build}: the scripts are the current final stamped with it, and the manifest says that version.
 *  Throws {code: 'no_fingerprint' | 'bean_off' | 'private', message} for what keeps the pack from being made.
 *  -> {entries, manifest, names, staged, left, notes, pv, noShots ('' or the quiet line: the beans went out without shots)} */
export async function buildPack(app, { be, publish = null }) {
  const P = app.project, d = app.doc;
  const video = d.media?.path || null, names = packNames({ video, project: P.path || P.base });
  const paths = await be.appPaths();
  const user = userOf(paths.data_dir) || userOf(paths.cache_dir);
  const roots = [dirName(P.path || ''), dirName(video || '')].filter(Boolean);
  const entries = [];
  if (video) entries.push({ name: names.video, role: 'video', path: video });
  // the scripts: the published version as it is beside the video (paw-up1r stage 2: never unpublished work); nothing ever
  // published, or a publish into the Paw folder: what Export writes (the final, provenance stamped). Named after the video
  const { scripts: published, pv } = publish ? { scripts: [], pv: null } : await packSource(app, be, names.base);
  if (published?.length) for (const s of published) entries.push({ name: s.name, role: 'script', text: JSON.stringify(scrubPaths(s.raw, roots)) });
  else {
    const axes = finalAxes(app), list = Object.keys(axes).filter((a) => axes[a]?.length);
    const prov = publish ? { ...provOf(app, names.project), publish, now: new Date() } : provOf(app, names.project);
    const preset = BUILTIN_PRESETS.find((x) => x.id === 'as-is') || BUILTIN_PRESETS[0];
    for (const it of exportItems({ axes, bookmarks: d.bookmarks, files: d.files, prov }, { axes: list, base: names.base, dir: null, preset })) {
      entries.push({ name: it.path, role: 'script', text: JSON.stringify(scrubPaths(it.raw, roots)) });
    }
  }
  // the beans (spec/bean.md), after the video: the project's own first (from the published scripts when those are what
  // the pack carries, so it plays what they do), then the ones linked to the video (Link beans…)
  const fp0 = fingerprintOf(d.media);
  if (!fp0) throw fail('no_fingerprint', "the video's length or frame rate is unknown, so no bean can name it");
  const { fp, why } = await withShots(app, fp0);   // spec/bean.md shots, for every bean of this video; never blocks the pack
  let own;
  if (published?.length) own = { format: 'paw', version: VERSION, meta: pawMeta(detailsOf(app)), channels: Object.fromEntries(published.filter((s) => /^[a-z][a-z0-9_]{0,31}$/.test(s.axis)).map((s) => [s.axis, fromFunscript({ ...s.raw, actions: actionsOf(s.raw) }).channels.stroke])) };
  else {
    const p = pawOfApp(app);
    if (!p.check.same) throw fail('bean_off', `the bean would play up to ${p.check.maxDiff / 10} off the final script`);
    own = p.doc;
  }
  const beans = [{ name: names.bean, role: 'bean', text: beanText(own, fp) }], left = [];
  for (const b of d.project?.extra?.beans || []) {
    const name = fileName(b.path);
    if (beans.some((x) => x.name.toLowerCase() === name.toLowerCase())) { left.push(name); continue; }
    try { const text = await be.readText(b.path); parseBean(text); beans.push({ name, role: 'bean', text }); } catch { left.push(name); }
  }
  // paw-tghb8: then the file opened for editing as it was opened, and every kept reference, each a bean of its own
  const refs = await refsWithAuthors(be, d.ghosts);
  const rb = referenceBeans({ ghosts: refs, opened: d.project?.extra?.opened, openedMeta: d.project?.extra?.openedMeta, stem: stem(names.base), fp, taken: new Set(beans.map((b) => b.name)) });
  beans.push(...rb.beans);
  entries.splice(video ? 1 : 0, 0, ...beans);
  checkPackFiles(entries, { listed: false });
  // the project, as a save writes it, its media path relative (the video sits beside it in the pack)
  const pd = projectDoc(d, { view: app.view, playheadMs: playheadFrameStart(app.player), blocks: app.saveBlocks?.(), blockKeys: [...(app.blocks?.keys() || [])] });
  if (pd.media) { const { relativePath: _, proxyOf: __, ...m } = pd.media; pd.media = { ...m, path: names.video || m.name || '' }; }
  pd.ghosts = scrubPaths(pd.ghosts, roots);
  pd.bookmarks = scrubPaths(pd.bookmarks, roots);   // a note that names a folder: the file name, as in the funscript
  // paw-qf5o: the published version the pack carries (its scripts are the published ones): the unpacked project says so
  const pubRec = publish ? { version: publish.version, commit: publish.commit, at: Date.parse(publish.date), key: publishKey(finalAxes(app), d.bookmarks, detailsOf(app)) } : published?.length && P.published?.version ? P.published : null;
  if (pubRec) pd.extra = { ...(pd.extra || {}), published: { v: 1, ...pubRec } };
  pd.extra = scrubPaths(pd.extra, roots);
  pd.settings = scrubPaths(pd.settings, roots);
  entries.push({ name: names.project, role: 'project', text: serializeProject(pd, { projectPath: names.project, ghostScripts: true }) });
  // the tracker runs, as a save writes them (current, saved or not); staged in the app cache for the shell to stream once
  // the privacy check below has passed
  const { trackingFor } = await import('../features/tracking/tracking.svelte.js');
  const runs = trackingFor(app).runsToSave?.() || [];
  const runBytes = runs.length ? (await encodeRunsAsync(runs.map((r) => scrubPaths(r, roots, RUN_TYPED)))).bytes : null;
  const runsText = runBytes ? runsManifestText(runBytes) : '';
  const manifest = buildManifest({ commit: APP_BUILD.commit, media: d.media, names, published: pubRec, title: detailsOf(app)?.title, tags: detailsOf(app)?.tags, characters: detailsOf(app)?.performers });
  // nothing that names this machine's folders leaves it (the shell checks the computer name too)
  for (const [name, text] of [[MANIFEST, JSON.stringify(manifest)], ...entries.filter((e) => e.text).map((e) => [e.name, e.text]), ...(runsText ? [[names.runs, runsText]] : [])]) {
    const why = privacyIssues(text, { user });
    if (why.length) throw fail('private', `${name} still names ${why.join(' and ')}, nothing written`);
  }
  let staged = null;
  if (runBytes) {
    const dir = joinPath(paths.cache_dir, 'pack-staging');
    await be.makeDir(dir);
    staged = joinPath(dir, names.runs);
    await be.writeBytes(staged, runBytes);
    entries.push({ name: names.runs, role: 'runs', path: staged });
  }
  return { entries, manifest, names, staged, left, notes: rb.notes, pv, noShots: noShotsLine(why) };
}

/** File > Pack project, an export with With video on (export-where.js). dest: where (none: a save dialog asks). -> bool */
export async function packProject(app, dest = null) {
  const P = app.project, be = P?.be || app.backend, d = app.doc;   // paw-hci9m: the guarded backend (project.svelte.js be)
  if (!packReady(app)) { app.toast(NEEDS_SHELL, 'warn'); return false; }
  if (P.busy) { app.toast('Busy: ' + P.busy, 'quiet'); return false; }
  const video = d.media?.path || null, names = packNames({ video, project: P.path || P.base });
  const where = dirName(video || P.path || P.base || '');
  const dest0 = dest || await be.saveDialog({ title: 'Pack project', defaultPath: where ? joinPath(where, names.pack) : names.pack, filters: [{ name: 'Paw pack', extensions: ['paw'] }] });
  if (!dest0) return false;
  dest = isPackPath(dest0) ? dest0 : dest0 + '.paw';
  P.busy = 'pack';
  let task = null, staged = null;
  try {
    const built = await buildPack(app, { be });
    staged = built.staged;
    const { entries, manifest, left, notes, pv, noShots } = built;
    let job = null;
    task = app.task?.('Pack project', { cancel: () => job?.cancel() });
    job = be.packWrite(dest, manifest, entries, { onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
    const res = await job.promise;
    app.usage?.note('project:pack', { mb: Math.round(res.size / 2 ** 20), files: entries.length + 1 });
    app.toast(`Packed ${fileName(res.path)} (${fmtBytes(res.size)})${pv ? ` with the published v${pv.version}` : ''}${pv?.changed ? `. ${changedLine(pv).slice(0, -1)}` : ''}${left.length ? `. Linked beans left out (moved, unreadable or named like another): ${left.join(', ')}` : ''}${notes.length ? `. ${notes.join('. ')}` : ''}${noShots ? `. ${noShots}` : ''}`, left.length || pv?.changed || notes.length ? 'warn' : 'ok', { timeout: 10000, action: { label: 'Show in folder', run: () => be.reveal(res.path) } });
    return true;
  } catch (e) {
    if (['no_fingerprint', 'bean_off', 'private'].includes(e?.code)) app.toast(`Not packed: ${e.message}`, 'error', { timeout: 0 });
    else if (e?.code === 'canceled') app.toast('Pack canceled, nothing written', 'quiet');
    else app.toast(`Pack failed: ${errText(e)}, nothing written`, 'error', { timeout: 0 });
    return false;
  } finally {
    task?.end();
    if (staged) be.remove(staged).catch(() => {});
    P.busy = '';
  }
}

/** What to open in the folder a pack was unpacked into before: its project, else the project its video has now (moved to the library),
 *  else (a pack without a project, not edited yet) its video and scripts; null when they are gone. */
async function unpackedIn(P, dir, m, exists) {
  const of = (role) => m.files.filter((f) => f.role === role).map((f) => joinPath(dir, f.name)), [proj] = of('project'), [video] = of('video');
  if (proj && (await exists(proj))) return [proj];
  if (!video || !(await exists(video))) return null;
  const own = await P.projectOf(video);
  return typeof own === 'string' ? [own] : proj ? null : [video, ...of('script')];
}

/** Open a .pawpack (File > Open, a drop, the project page): unpack beside it (or into a chosen folder when that is not
 *  writable), checksums checked by the shell, then open its project. The same pack again opens that project with the work done
 *  in it since (settings 'packs': the manifest's key -> its folder); again: a fresh copy is unpacked all the same. -> bool */
export async function openPack(app, path, { again = false } = {}) {
  const be = app.backend, P = app.project;
  if (typeof be.packManifest !== 'function') { app.toast(`Can't open ${fileName(path)}: opening packs needs an app restart / update`, 'warn'); return false; }
  if (P.busy) { app.toast('Busy: ' + P.busy, 'quiet'); return false; }
  let m;
  try { m = checkPackManifest(await be.packManifest(path)); }
  catch (e) { app.toast(`Can't open ${fileName(path)}: ${errText(e)}`, 'error', { timeout: 0 }); return false; }
  const exists = async (p) => { try { return !!(await be.stat(p))?.exists; } catch { return false; } };
  const key = contentKey(JSON.stringify(m)), packs = app.settings.get('packs') || {}, was = !again && packs[key] && (await unpackedIn(P, packs[key], m, exists));
  if (was) {
    const ok = await P.openPaths(was);
    if (ok) app.toast(`${fileName(path)} was unpacked before, so its project opened as you left it`, 'info', { timeout: 10000, tip: packs[key], action: { label: 'Unpack again', run: () => (app.tabs ? app.tabs.into((a) => openPack(a, path, { again: true })) : openPack(app, path, { again: true })) } });
    return ok;
  }
  const pick = async (parent) => { const taken = new Set(); let d; for (;;) { d = unpackDir(path, (x) => taken.has(x), parent); if (!(await exists(d))) return d; taken.add(d); } };
  let dir = await pick(dirName(path)), files = null, task = null, job = null;
  P.busy = 'unpack';
  try {
    for (let tries = 0; tries < 2 && !files; tries++) {
      task = app.task?.(`Unpack ${fileName(path)}`, { cancel: () => job?.cancel() });
      try {
        job = be.packUnpack(path, dir, { onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
        files = await job.promise;
      } catch (e) {
        if (tries || !['protected', 'permission_denied'].includes(e?.code)) throw e;
        task?.end(); task = null;
        let to = await be.openDialog({ title: `Unpack ${fileName(path)} to`, directory: true, multiple: false });
        if (Array.isArray(to)) to = to[0];
        if (!to) return false;
        dir = await pick(to);
      } finally { task?.end(); task = null; }
    }
  } catch (e) {
    app.toast(e?.code === 'canceled' ? 'Unpack canceled, nothing kept' : `Can't open ${fileName(path)}: ${errText(e)}, nothing kept`, e?.code === 'canceled' ? 'quiet' : 'error', { timeout: e?.code === 'canceled' ? undefined : 0 });
    return false;
  } finally { P.busy = ''; }
  app.usage?.note('project:unpack', { files: files.length });
  app.settings.set('packs', Object.fromEntries([...Object.entries(app.settings.get('packs') || {}).filter(([k]) => k !== key), [key, dir]].slice(-200)));
  const byRole = (r) => m.files.filter((f) => f.role === r).map((f) => joinPath(dir, f.name));
  app.toast(`Unpacked ${fileName(path)} into ${dir}`, 'quiet');
  const proj = byRole('project')[0];
  return P.openPaths(proj ? [proj] : [...byRole('video'), ...byRole('script')]);
}
