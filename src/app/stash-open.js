// paw-tghb8: opening a Stash scene from the Projects page. Its file in place when a "Stash path -> path on this PC" pair
// reaches it with Stash's size, into the project that file already has (beside it first, as opening the file itself does);
// else its library project (found by the oshash Stash lists); else a download
// into the library folder's media\, with Stash's <stem>.funscript beside it, so the open question sees it as it sees the
// files beside a local video. A new project for a Stash scene always goes into the library, whatever project.newIn says. A
// scene open already, or still opening, only shows its tab.
// test/stash-open.test.mjs tests it against the fake Stash.
import { findLibraryProject, libFolder } from './library-store.js';
import { mapPath, stashClient } from '../lib/stash.js';
import { fileName, joinPath } from './project-logic.js';

const errText = (e) => e?.message || String(e);
const downloading = new Set();   // oshashes being downloaded: a second click must not write the same .part
const mapped = (app, card) => mapPath(app.settings.get('stash.paths') || [], card.stashPath);
// a Stash on Linux takes names Windows refuses (with a ':' the file would even vanish behind a shorter name)
const mediaOf = (root, card) => joinPath(joinPath(libFolder(root, card.oshash), 'media'), card.basename.replace(/[\\/:<>"|?*\x00-\x1f]/g, '_'));

/** Is the scene open in a tab (its file in place or its download)? root: the library folder. The Projects page's 'open'. */
export const sceneOpen = (app, card, root) => [mapped(app, card), root && card.basename && card.oshash && mediaOf(root, card)].some((p) => p && app.tabs?.isOpen(p));

const adds = new Map();   // oshash -> the Add to running for it
const opens = new Map();   // oshash -> the open of it still running (its tab turns)

/** -> Promise<boolean>: opened. app: the page's app; the document opens in a tab of its own when there are tabs. A scene being
 *  added (below) is waited for first, and then opens as its library project ("Still adding").
 *  add: Add to: the same way to the project, but no tab shows (it is written and closed again, and nothing beside the video
 *  is loaded or asked about: the first open asks as usual), a project the scene has already is left alone, and the same scene
 *  added twice is one job, one open (or still opening) in a tab is that tab's project (paw-but9u: never two apps on one);
 *  onProgress(0..1) follows the download. -> the project's path (it may be outside the library: one the file
 *  has beside it, in Recent, in the projects folder), or false. */
export async function openStashScene(app, card, opts = {}) {
  const job = card.oshash && adds.get(card.oshash);
  if (job && opts.add) return job;
  if (job) { app.toast(`Still adding ${card.basename}`, 'quiet'); await job; }
  const open = opts.add && opens.get(card.oshash), run = open ? open.catch(() => false).then(() => openScene(app, card, opts)) : openScene(app, card, opts);
  if (!card.oshash) return run;
  const m = opts.add ? adds : opens, done = () => { if (m.get(card.oshash) === run) m.delete(card.oshash); };
  m.set(card.oshash, run);
  run.then(done, done);
  return run;
}

async function openScene(app, card, { add = false, onProgress } = {}) {
  const be = app.backend, url = app.settings.get('stash.url'), name = card.basename;
  const into = (key, fn) => (!app.tabs ? fn(app) : add ? app.tabs.background(fn) : app.tabs.openAs(key, fn));
  const root = (await Promise.resolve(be.appPaths?.()).catch(() => null))?.library;
  if (!root) { app.toast(`Can't open ${name}: this Pawscript has no library folder for Stash scenes`, 'error'); return false; }
  if (!card.basename) { app.toast(`Can't open ${card.title}: Stash has no file for this scene`, 'error'); return false; }
  if (!card.oshash) { app.toast(`Can't open ${name}: Stash has no oshash for it yet, so run a scan in Stash first`, 'error'); return false; }

  const local = mapped(app, card);
  const st = local && (await Promise.resolve(be.stat(local)).catch(() => null)), inPlace = st?.is_file && st.size === card.size;
  // in place: the file's own project (beside, library, recent, projects folder: project.svelte.js projectOf)
  const own = inPlace ? await app.project.projectOf(local) : (await findLibraryProject(be, root, { oshash: card.oshash }))?.project;
  if (own?.failed) return false;
  if (own) return add ? own : app.tabs ? app.tabs.open([own]) : app.project.openPaths([own]);

  if (add) {   // open in a tab, with no project written yet: written now, and that is it
    const t = [local, mediaOf(root, card)].map((p) => app.tabs?.appFor(p)).find(Boolean);
    if (t) { await t.project.flush(); return t.project.path || false; }
  }

  const source = { kind: 'stash', server: url, sceneId: card.id, fileId: card.fileId, stashPath: card.stashPath };
  const made = async (ok) => (!add ? ok : ok && ((await findLibraryProject(be, root, { oshash: card.oshash }))?.project || false));
  if (inPlace) return made(await into(local, (a) => a.project.openVideo(local, { library: true, hidden: add, source: { ...source, path: local, downloaded: false } })));

  const media = mediaOf(root, card);
  if (!(await fetchScene(app, card, media, onProgress))) return false;
  return made(await into(media, (a) => a.project.openVideo(media, { library: true, hidden: add, source: { ...source, path: media, downloaded: true } })));
}

/** The scene's primary file downloaded to media (kept when it is there already at Stash's size), with Stash's
 *  <stem>.funscript beside it. Says what went wrong. -> Promise<boolean> */
async function fetchScene(app, card, media, onProgress) {
  const be = app.backend, url = app.settings.get('stash.url'), name = card.basename;
  const fun = media.replace(/\.[^.\\/]+$/, '') + '.funscript';
  // a download that was never saved into a project is still there: used again (the shell never downloads over a file)
  const have = await Promise.resolve(be.stat(media)).catch(() => null), fresh = !(have?.is_file && have.size === card.size);
  if (fresh && downloading.has(card.oshash)) { app.toast(`Already downloading ${name}`, 'quiet'); return false; }
  if (fresh) downloading.add(card.oshash);
  let job = null, task = null;
  try {
    if (fresh) {
      task = app.task?.(`Download ${name} from Stash`, { cancel: () => job?.cancel() });
      job = be.stashDownload(url, card.id, media, { size: card.size, basename: name, oshash: card.oshash, onProgress: (f) => { task?.update(Math.round(f * 1000), 1000); onProgress?.(f); } });
      await job.promise;
    }
    // Stash serves <stem>.funscript only; it goes beside the download (null: Stash has none)
    if (!(await be.exists(fun))) { const text = await be.stashFunscript(url, card.id); if (text != null) await be.writeText(fun, text); }
    return true;
  } catch (e) {
    if (e?.code === 'canceled') app.toast(`Stopped downloading ${name}; opening it again picks up where it stopped`, 'quiet');
    else if (e?.code === 'transcode') app.toast(`Stash served a converted copy of ${name}, not the original, so nothing was opened`, 'error', { timeout: 0 });
    else app.toast(`Couldn't download ${name} from Stash, so nothing was opened: ${errText(e)}`, 'error', { timeout: 0 });
    return false;
  } finally {
    task?.end();
    if (fresh) downloading.delete(card.oshash);
  }
}

/** A library project's freed download fetched again into media, from the Stash scene its source.json records. -> bool */
export async function downloadScene(app, source, media) {
  const v = source.video;
  let f;
  // the recorded file, or after a removal the Paw file that is the Stash scene's primary now (same bytes, same oshash)
  try { const list = await stashClient(app.backend, app.settings.get('stash.url')).filesByOshash(source.oshash); f = list.find((x) => x.id === v.fileId) || list.find((x) => x.sceneIds?.includes(v.sceneId)); }
  catch (e) { app.toast(`Couldn't ask Stash for ${fileName(media)}: ${errText(e)}`, 'error', { timeout: 0 }); return false; }
  if (!f) { app.toast(`Stash no longer has ${fileName(media)} in its Stash scene, so there is nothing to download`, 'error', { timeout: 0 }); return false; }
  return fetchScene(app, { id: v.sceneId, basename: f.basename, size: f.size, oshash: f.oshash }, media);
}
