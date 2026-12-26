// remove-original.js -- paw-tghb8: after Publish put a library project's .paw out, the original video and the funscripts
// beside it get three choices: Remove permanently, Remove with backup, Leave it. Nothing happens until he picks one, and
// only the files the dialog listed are touched (never another video). A Stash original goes through Stash's API: the
// Paw file is made the Stash scene's primary file first, then deleteFiles (which Stash turns into a move to its trash
// folder when one is set). A local original goes through the shell (remove, or removeRecoverably for the Recycle Bin).
// The funscripts beside it go through the unguarded app.backend, as the project's guard (P.be) holds his references.
// Offered only while the original exists, so a republish after a removal doesn't ask again.
import { stashClient, mapPath, toStashPath } from '../lib/stash.js';
import { writeSource, isLibraryPath, readSource, SOURCE_FILE } from './library-store.js';
import { isScriptOf } from './sources.js';
import { dirName, fileName, joinPath, pathKey, stem } from './project-logic.js';
import { onLinux, theBin } from '../lib/system.js';

const errText = (e) => e?.message || String(e);
const trim = (p) => String(p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
const inside = (p, root) => !!root && (p === root || p.startsWith(root + '/'));
const exists = (be, p) => Promise.resolve(be.exists(p)).catch(() => false);

/** The funscripts of video beside it, plus the paths in more, that exist; each once. A script that also fits another
 *  file beside it with a longer stem (Clip.Part2.funscript beside Clip.Part2.wmv, for Clip.mp4) is that file's. */
async function scriptsOf(be, video, more) {
  const list = (await Promise.resolve(be.listDir(dirName(video))).catch(() => [])).filter((e) => !e.is_dir), mine = fileName(video);
  // any other file counts as that video, whatever its extension: this only ever leaves a script out
  const longer = list.filter((e) => !/\.funscript$/i.test(e.name) && stem(e.name).toLowerCase().startsWith(stem(mine).toLowerCase() + '.'));
  const beside = list.filter((e) => isScriptOf(e.name, mine) && !longer.some((v) => isScriptOf(e.name, v.name))).map((e) => e.path);
  const out = [], seen = new Set();
  for (const p of [...beside, ...more]) if (!seen.has(pathKey(p)) && (await exists(be, p))) { seen.add(pathKey(p)); out.push(p); }
  return out;
}

/** Is the pack's video entry the video with this oshash? Throws when it isn't, or can't be read. whole: its bytes are read
 *  too, against their checksum (the oshash sees only the size and both ends), which takes minutes for a large one: progress
 *  and Cancel in the status bar, and the oshash once more after it, as the pack may have gone meanwhile. */
async function packIs(app, pack, entry, oshash, whole = false) {
  const same = async () => { if ((await app.backend.fileOshash(pack, { entry })) !== oshash) throw new Error(`${fileName(pack)} holds another video`); };
  await same();
  if (!whole) return;
  let job = null;
  const task = app.task?.(`Checking ${fileName(pack)}`, { cancel: () => job?.cancel() });
  try {
    job = app.backend.packVerify(pack, entry, { onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
    await job.promise;
  } finally { task?.end(); }
  await same();
}

/** Does the .paw read back as this video? Said when not. A half-written or mixed .paw must never be the reason an original
 *  goes. -> bool */
async function packHolds(app, source, entry, whole = false) {
  const pack = source.pack?.path || '';
  try { await packIs(app, pack, entry, source.oshash, whole); return true; } catch (e) {
    if (e?.code === 'canceled') app.toast('Canceled. Nothing was removed', 'quiet');
    else app.toast(`The original stays: ${fileName(pack)} didn't read back as the same video (${errText(e)})`, 'error', { timeout: 0 });
    return false;
  }
}

/** Another copy of the library's video file e, opened now: the original on this PC, what Stash serves for its Stash scene, or
 *  the .paw (read whole, unless the caller just did). Throws when none of them is the same video. */
async function otherCopy(app, source, e, checked) {
  const be = app.backend, v = source.video, pack = source.pack?.path, own = await be.fileOshash(e.path), why = [];
  if (!source.removed) {
    try {
      // two files here: the fingerprint sees the middle too
      if (v.kind === 'local' ? (await be.fileFingerprint(v.path)).fingerprint === (await be.fileFingerprint(e.path)).fingerprint : (await be.stashOshash(trim(app.settings.get('stash.url')), v.sceneId)) === own) return;
      why.push(`${v.kind === 'local' ? v.path : 'Stash'} has another video now`);
    } catch (err) { why.push(errText(err)); }
  }
  if (pack) {
    try { return await packIs(app, pack, e.name, own, !checked); } catch (err) { if (err?.code === 'canceled') throw err; why.push(errText(err)); }
  }
  throw new Error(`${e.name} may be the only copy (${why.join('; ') || 'the original was removed'})`);
}

/** Removes every file in the library folder's media\ (a download, or a video unpacked from the .paw). -> the names. A video
 *  goes only once another copy of it was opened and checked (else throws; canceled: nothing goes); the funscript Stash gave
 *  with it and a download that stopped halfway go along. checked: the .paw was read whole just now. */
export async function freeMedia(app, folder, { checked = false } = {}) {
  const be = app.backend, out = [], list = (await Promise.resolve(be.listDir(joinPath(folder, 'media'))).catch(() => [])).filter((e) => !e.is_dir);
  const along = (e) => /\.(funscript|part)$|^\.unpack\./i.test(e.name), videos = list.filter((e) => !along(e));
  if (videos.length) {
    const source = readSource(await Promise.resolve(be.readText(joinPath(folder, SOURCE_FILE))).catch(() => null));
    if (!source) throw new Error(`${SOURCE_FILE} can't be read, so ${videos[0].name} may be the only copy`);
    for (const e of videos) {
      try { await otherCopy(app, source, e, checked); } catch (err) {
        if (err?.code !== 'canceled') throw err;
        app.toast(`Canceled. ${e.name} stays`, 'quiet');
        return out;
      }
      await be.remove(e.path); out.push(e.name);
    }
  }
  for (const e of list.filter(along)) { await be.remove(e.path); out.push(e.name); }
  return out;
}

/**
 * What the remove offer is about, or null when there is nothing to offer (the original is gone, or Stash has it and the
 * .paw didn't join its scene). source: the project's source.json with pack; pick: stash-pickup.js stashPickup's result
 * (null when Stash wasn't involved); folder: the library folder. Stash routes when the .paw joined the original's scene.
 * A local original is the video the open project plays (app.doc.media), and only when its oshash is the library's: the
 * path source.json recorded may be stale (a relink, another copy) or hold another file by now. The .paw must hold it too.
 * -> {kind: 'stash' | 'local', video, name, paw, scriptPaths, share, trash, roots, sceneId, oldFileId, pawFileId, source, folder}
 */
export async function removeCtx(app, { source, pick = null, folder }) {
  const be = app.backend, earlier = (app.doc?.project?.extra?.publishedEarlier || []).map((f) => f.path).filter(Boolean);
  const playing = app.doc?.media?.path || '', entry = fileName(playing);
  const base = { paw: fileName(source.pack?.path || ''), source, folder, entry };
  if (pick?.joined) {
    const url = trim(app.settings.get('stash.url')), view = trim(app.settings.get('paw.viewPath'));
    if (!url) return null;
    const client = stashClient(be, url);
    const old = (await client.filesByOshash(source.oshash)).find((f) => f.id !== pick.fileId && !inside(f.path, view) && f.sceneIds.includes(pick.sceneId));
    if (!old) return null;
    const local = mapPath(app.settings.get('stash.paths') || [], old.path), share = !!local && (await exists(be, local));
    const { trash, roots } = await client.config();
    if (!(await packHolds(app, source, entry))) return null;
    return { ...base, kind: 'stash', video: share ? local : old.path, name: old.basename, share, scriptPaths: share ? await scriptsOf(be, local, earlier) : [], trash, roots, sceneId: pick.sceneId, oldFileId: old.id, pawFileId: pick.fileId };
  }
  if (source.video?.kind !== 'local' || source.removed) return null;
  const video = playing;   // a copy in the library folder (unpacked, downloaded) is Pawscript's own, never an original
  if (!video || isLibraryPath(video, folder) || !(await exists(be, video))) return null;
  let osh = null, why = 'its oshash differs';
  try { osh = await be.fileOshash(video); } catch (e) { why = errText(e); }
  if (osh !== source.oshash) { app.toast(`Nothing offered for removal: ${video} isn't the video this project was made from (${why})`, 'warn', { timeout: 0 }); return null; }
  if (!(await packHolds(app, source, entry))) return null;
  return { ...base, source: { ...source, video: { ...source.video, path: video } }, kind: 'local', video, name: fileName(video), share: true, scriptPaths: await scriptsOf(be, video, earlier), trash: '', roots: [], sceneId: null, oldFileId: null, pawFileId: null };
}

/** The one dialog; -> 'delete' | 'backup' | 'leave', or null when dismissed. */
export async function offerRemove(app, ctx) {
  const scripts = ctx.scriptPaths.map(fileName).join(', ');
  const detail = ctx.kind === 'stash' ? [
    'Any choice makes the Paw file the Stash scene\'s primary file.',
    ctx.trash ? `Stash moves removed files to its trash folder, ${ctx.trash}, in both cases.` : `Remove permanently deletes ${ctx.name} through Stash. Remove with backup needs a Stash trash folder, and none is set.`,
    !ctx.share ? 'The funscripts beside it stay, because Stash\'s delete only removes the video file.' : scripts ? `The funscripts beside it get the same choice: ${scripts}. With backup they go to ${theBin()}, or from a network drive to Pawscript's backups folder.` : '',
  ] : [
    `Remove permanently deletes ${[ctx.name, scripts].filter(Boolean).join(', ')}.`,
    `Remove with backup sends them to ${theBin()}${onLinux() ? '' : ', and Windows asks first about one too large for it'}. From a network drive they are copied to Pawscript's backups folder instead.`,
  ];
  return app.choose({
    title: 'Remove the original video?',
    message: ctx.kind === 'stash' ? `Stash added ${ctx.paw} to the Stash scene of ${ctx.video}, and its video is byte for byte the same.` : `${ctx.paw} holds the same video as ${ctx.video}, and re-editing unpacks it from there.`,
    detail: [...detail, `Before anything goes, the whole video in ${ctx.paw} is checked, which can take a few minutes.`].filter(Boolean).join('\n'),
    // the dialog opens on its own after publishing: Enter or Space must never delete, so the safe choice holds the focus
    choices: [{ id: 'delete', label: 'Remove permanently', kind: 'danger' }, { id: 'backup', label: 'Remove with backup' }, { id: 'leave', label: 'Leave it', kind: 'primary' }],
  });
}

/** Remove with backup on a Stash with no trash folder: he picks one outside every Stash library, or nothing happens. -> bool */
async function askTrash(app, client, ctx) {
  const pick = await app.choose({
    title: 'Stash has no trash folder',
    message: `Remove with backup moves ${ctx.name} into Stash's trash folder, and Stash has none set.`,
    detail: 'Pick a folder outside every Stash library. This changes a Stash setting.', help: 'messages#s/stash-has-no-trash-folder-trash-folder-not-set-',
    choices: [{ id: 'set', label: 'Set one…', kind: 'primary' }, { id: 'cancel', label: 'Cancel' }],
  });
  const dir = pick === 'set' ? await app.backend.openDialog({ title: 'Stash trash folder', directory: true, multiple: false }) : null;
  if (!dir) { app.toast(`Nothing was removed. ${ctx.paw} is the Stash scene's primary file now`, 'quiet'); return false; }
  const sp = toStashPath(app.settings.get('stash.paths') || [], dir);
  let why = !sp ? `no Stash path pair in Settings maps ${dir}, so Stash can't reach it`
    : ctx.roots.some((r) => inside(trim(sp), trim(r))) ? `${sp} is inside a Stash library, so Stash would scan the removed files back in` : null;
  if (!why) { try { await client.setTrash(trim(sp)); ctx.trash = trim(sp); } catch (e) { why = errText(e); } }
  if (why) { app.toast(`Trash folder not set: ${why}. Nothing was removed`, 'error', { timeout: 0 }); return false; }
  return true;
}

/** Does what he picked. -> {done: [names], failed: ['name (reason)']}; source.json records the removal. */
export async function removeOriginal(app, ctx, choice) {
  const be = app.backend, done = [], failed = [];
  if (!choice) return { done, failed };
  // the dialog may have stood open for hours (a share gone, a file moved or replaced). Read whole for a backup too: Windows can
  // delete a file too large for the Recycle Bin for good
  if (choice !== 'leave' && !(await packHolds(app, ctx.source, ctx.entry, true))) return { done, failed: [ctx.name] };
  const client = ctx.kind === 'stash' ? stashClient(be, trim(app.settings.get('stash.url'))) : null;
  // the last look, right before it goes: the original is still that video, and the .paw still holds it
  const ready = async () => {
    let same = false, why = 'it is another video now';
    try { same = ctx.share ? (await be.fileOshash(ctx.video)) === ctx.source.oshash : (await client.filesByOshash(ctx.source.oshash)).some((f) => f.id === ctx.oldFileId); } catch (e) { why = errText(e); }
    if (!same) app.toast(`Nothing was removed: ${ctx.video} isn't the video ${ctx.paw} holds (${why})`, 'error', { timeout: 0 });
    return same && packHolds(app, ctx.source, ctx.entry);
  };
  let gone = false, binned = false;
  if (client) {
    try { await client.setPrimary(ctx.sceneId, ctx.pawFileId); }
    catch (e) { app.toast(`Nothing was removed: Stash didn't make ${ctx.paw} the primary file (${errText(e)})`, 'error', { timeout: 0 }); return { done, failed: [ctx.name] }; }
    if (choice === 'leave') { app.toast(`${ctx.name} stays in the Stash scene, with ${ctx.paw} as its primary file`, 'ok'); return { done, failed }; }
    ctx.trash = await client.config().then((c) => c.trash, () => ctx.trash);   // unset meanwhile: Stash would delete for good
    if (choice === 'backup' && !ctx.trash && !(await askTrash(app, client, ctx))) return { done, failed };
  }
  if (choice !== 'leave' && !(await ready())) return { done, failed: [ctx.name] };
  if (client) {
    try { await client.deleteFiles([ctx.oldFileId]); done.push(ctx.name + (ctx.trash ? ` (Stash's trash folder, ${ctx.trash})` : '')); gone = true; } catch (e) { failed.push(`${ctx.name} (${errText(e)})`); }
  }
  if (choice === 'leave') return { done, failed };
  // the funscripts follow the original only once it is gone (a local one first, here; a Stash one through Stash, above)
  for (const p of ctx.kind === 'local' ? [ctx.video, ...ctx.scriptPaths] : gone ? ctx.scriptPaths : []) {
    try {
      const where = await (choice === 'delete' ? be.remove(p) : be.removeRecoverably(p));
      // off a fixed drive there is no Recycle Bin: the shell moved it into its backups folder, said with where it went
      done.push(fileName(p) + (choice !== 'backup' ? '' : where === 'recycle-bin' ? (onLinux() ? ' (trash)' : ' (Recycle Bin)') : where ? ` (moved to ${where})` : ''));
      if (where === 'recycle-bin') binned = true;
      if (p === ctx.video) gone = true;
    } catch (e) {
      failed.push(`${fileName(p)} (${errText(e)})`);
      if (p === ctx.video) { failed.push(...ctx.scriptPaths.map((q) => `${fileName(q)} (kept with the video)`)); break; }
    }
  }
  if (gone) {
    const source = { ...ctx.source, removed: true };
    try { await writeSource(be, ctx.folder, source); } catch (e) { failed.push(`the record of the removal (${errText(e)})`); }
    // a downloaded video is a cache: once Stash has the .paw and this PC can read it, re-editing unpacks from there. Not while
    // the open project plays it (Free space on the Projects page takes it then, as it does for a closed project)
    const media = pathKey(joinPath(ctx.folder, 'media')) + '/', playing = pathKey(app.doc?.media?.path || '').startsWith(media);
    if (!playing && source.video?.downloaded && source.pack?.path && (await exists(be, source.pack.path))) {
      try { if ((await freeMedia(app, ctx.folder, { checked: true })).length) done.push('the download in the library'); } catch (e) { failed.push(`the download in the library (${errText(e)})`); }
    }
  }
  // Windows asks before deleting a file too large for the Recycle Bin for good; a yes there can't be seen from here
  const nuke = binned && !onLinux() ? 'If Windows asked to delete one for good and you said yes, that one is not in the Recycle Bin' : '';
  app.toast([done.length ? `Removed: ${done.join(', ')}` : '', nuke, failed.length ? `Not removed: ${failed.join(', ')}` : ''].filter(Boolean).join('\n'), failed.length ? 'error' : 'ok', failed.length ? { timeout: 0 } : {});
  return { done, failed };
}
