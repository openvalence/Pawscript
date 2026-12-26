// paw-publish.js -- paw-tghb8: Publish of a library project, one .paw into the Paw folder (setting paw.folder) built as Pack
// project builds it (pack.js buildPack), written by the shell as <name>.paw.part and renamed over <name>.paw so pawview
// never reads half a pack. The destination is kept in this file alone, so another target (an upload) goes in beside it.
import { joinPath, stem } from './project-logic.js';
import { buildPack } from './pack.js';

/** Where the .paw goes: <folder>/<packName> when it is free or holds this video (its video entry's oshash is `oshash`, that of the video about to be packed),
 *  else the first free or own "<stem> (2).paw", "<stem> (3).paw" ... A .paw that can't be read as this video's is another's. */
export async function pawDest(be, folder, packName, oshash, entry = null) {
  for (let i = 1; ; i++) {
    const dest = joinPath(folder, i === 1 ? packName : `${stem(packName)} (${i}).paw`);
    if (!(await be.exists(dest))) return dest;
    try { if (entry && (await be.fileOshash(dest, { entry })) === oshash) return dest; } catch { /* not a pack of this video */ }
  }
}

/** Build and write the open library project's .paw to dest (pawDest), stamped with publish {version, commit, date, build}.
 *  Rejects with buildPack's codes, or the shell's (canceled, changed ...). -> {path, size, notes, noShots} */
export async function publishPaw(app, { publish, dest }) {
  const P = app.project, be = P?.be || app.backend;
  let task = null, staged = null;
  try {
    const built = await buildPack(app, { be, publish });
    staged = built.staged;
    let job = null;
    task = app.task?.('Publish', { cancel: () => job?.cancel() });
    job = be.packWrite(dest, built.manifest, built.entries, { part: true, onProgress: (f) => task?.update(Math.round(f * 1000), 1000) });
    const res = await job.promise;
    const left = built.left.length ? [`Linked beans left out (moved, unreadable or named like another): ${built.left.join(', ')}`] : [];
    return { path: res.path, size: res.size, notes: [...left, ...built.notes], noShots: built.noShots };
  } finally {
    task?.end();
    if (staged) be.remove(staged).catch(() => {});
  }
}
