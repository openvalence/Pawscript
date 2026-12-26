// stash-pickup.js -- paw-tghb8: after Publish writes a library project's .paw into the Paw folder, Stash is asked to scan
// that folder as it sees it (paw.viewPath, pawview's mount), the job is polled, and the view's file is found by path
// (pawview shows X.paw as X.<video ext>). Identical video bytes join the original's Stash scene; Stash making a new one
// means the bytes differ (so the oshash differs too: never look it up by the source's), which stops
// Publish before the remove offer. A video Stash didn't have before publishing is expected to make a new Stash scene.
import { stashClient, pawViewRoot } from '../lib/stash.js';
import { fileName, stem } from './project-logic.js';

export const JOB_POLL_MS = 1000, SCAN_TRIES = 3, SCAN_GAP_MS = 6000;
const DONE = new Set(['FINISHED', 'FAILED', 'CANCELLED']);   // us-spelling:keep (Stash's JobStatus enum)

const errText = (e) => e?.message || String(e);
const fail = (code, message) => Object.assign(new Error(message), { code });
const trim = (p) => String(p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
const inside = (p, root) => !!root && (p === root || p.startsWith(root + '/'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Does this publish concern Stash: a server is set and the video came from it, or the Paw folder as Stash sees it is
 *  inside one of Stash's library roots (roots: config().roots). */
export function stashInvolved(app, source, roots = []) {
  if (!trim(app.settings.get('stash.url'))) return false;
  const view = trim(app.settings.get('paw.viewPath'));
  return source?.video?.kind === 'stash' || (!!view && roots.some((r) => inside(view, trim(r))));
}

/** The Stash scene of a file with this oshash outside the view (the original), or null when Stash doesn't have it. */
export async function expectedScene(client, oshash, viewRoot) {
  const root = trim(viewRoot);
  return (await client.filesByOshash(oshash)).find((f) => !inside(f.path, root) && f.sceneIds.length)?.sceneIds[0] ?? null;
}

/** Before the write: {client, viewRoot, defaults, expectScene}, or null when Stash isn't involved (no request without a
 *  server). Rejects with the client's codes (offline, unauthorized ...). */
export async function stashBefore(app, source) {
  const url = trim(app.settings.get('stash.url'));
  if (!url) return null;
  const client = stashClient(app.backend, url), cfg = await client.config();
  // the Paw folder in Stash left empty: Stash's library under /pawview (pawview's mount), kept so every reader has it
  if (!trim(app.settings.get('paw.viewPath')) && pawViewRoot(cfg.roots)) app.settings.set('paw.viewPath', pawViewRoot(cfg.roots));
  if (!stashInvolved(app, source, cfg.roots)) return null;
  const viewRoot = trim(app.settings.get('paw.viewPath'));
  return { client, viewRoot, defaults: cfg.defaults, expectScene: viewRoot ? await expectedScene(client, source.oshash, viewRoot) : null };
}

/** Scan scanPath, wait for the job, find the file under viewRoot named `name`; up to SCAN_TRIES scans SCAN_GAP_MS
 *  apart, as pawview may not show the new .paw yet. -> {fileId, sceneId, joined, newScene}; rejects not_picked_up, or
 *  canceled when he stops the wait. */
export async function awaitPickup(app, { client, scanPath, viewRoot, name, expectScene = null, defaults = {}, sleep = wait }) {
  let stop;
  const stopped = new Promise((_, no) => { stop = () => no(fail('canceled', 'Stopped waiting for Stash')); });
  stopped.catch(() => {});
  const step = (p) => Promise.race([p, stopped]);
  const task = app.task?.('Waiting for Stash', { cancel: () => stop() }), root = trim(viewRoot);
  try {
    for (let n = 1; n <= SCAN_TRIES; n++) {
      if (n > 1) await step(sleep(SCAN_GAP_MS));
      const id = await step(client.scan([scanPath], defaults));
      // null: Stash has forgotten the job (aged out of its finished list), so it's done
      for (let j = await step(client.job(id)); j && !DONE.has(j.status); j = await step(client.job(id))) await step(sleep(JOB_POLL_MS));
      // ponytail: lists the whole Paw view each try; a path-exact findFiles if that folder gets huge
      const f = (await step(client.filesUnder(root, -1))).find((x) => x.basename === name);
      if (!f) continue;
      const joined = !!expectScene && f.sceneIds.includes(expectScene);
      return { fileId: f.id, sceneId: joined ? expectScene : f.sceneIds[0] ?? null, joined, newScene: !joined };
    }
    throw fail('not_picked_up', `no ${name} under ${root} after ${SCAN_TRIES} scans`);
  } finally { task?.end(); }
}

/** After the write: wait for Stash to add the .paw at pawPath (pre: stashBefore's) and say what went wrong. -> the
 *  pickup ({..., expectScene}) when the remove offer may follow, else null. */
export async function stashPickup(app, { pre, video, pawPath, sleep }) {
  // the video's extension as pawview shows it (clip.MP4 stays .MP4: extOf lowercases)
  const name = fileName(pawPath), viewName = stem(name) + String(video).slice(stem(video).length);
  if (!pre.viewRoot) {
    app.toast(`Stash wasn't asked to add ${name}: set the Paw folder in Stash in Settings`, 'warn', { timeout: 12000 });
    return null;
  }
  try {
    // ponytail: the .paw always sits at the Paw folder's top (pawDest), so the scan is the whole view; join its subfolder if that changes
    const r = await awaitPickup(app, { client: pre.client, scanPath: pre.viewRoot, viewRoot: pre.viewRoot, name: viewName, expectScene: pre.expectScene, defaults: pre.defaults, sleep });
    if (r.newScene && pre.expectScene) {
      app.toast(`Stash put ${name} in a new Stash scene instead of the original's, so its video bytes differ. Nothing else was changed`, 'error', { timeout: 0 });
      return null;
    }
    return { ...r, expectScene: pre.expectScene };
  } catch (e) {
    if (e?.code === 'canceled') app.toast(`Stopped waiting for Stash. ${name} is in the Paw folder`, 'quiet');
    else if (e?.code === 'not_picked_up') app.toast(`Stash didn't add ${name} after ${SCAN_TRIES} scans. The .paw is in the Paw folder, so check pawview and scan it in Stash`, 'error', { timeout: 0 });
    else app.toast(`Couldn't check that Stash added ${name} (${errText(e)}). The .paw is in the Paw folder`, 'error', { timeout: 0 });
    return null;
  }
}
