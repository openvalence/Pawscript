// export.js -- write a ghost's actions next to the video, through the project's guarded backend (app.project.be: exists / readText / writeText / held).
// Policy (the bench's): the default target is <name>.pawscript.funscript when <name>.funscript exists (never
// replaced silently); `overwrite` writes <name>.funscript itself. A target held as a reference (be.held: project.svelte.js be,
// paw-hci9m) is never written: the next free name beside it instead (freeFor). Whatever file is replaced is first copied to
// <target>.bak (first free name: .bak, .bak2, ...), and its unknown keys are kept (lib/runs.js funscriptDoc).
import { exportTarget, funscriptDoc } from '../../lib/runs.js';
import { stamp } from '../../lib/provenance.js';
import { freeFor, pathKey, publishedOf } from '../../app/project-logic.js';

export const basename = (p) => p.split(/[\\/]/).pop();
export const stem = (p) => p.replace(/\.[^.\\/]+$/, '');

/** script: Action[]. project: the open .pawproj's file name (provenance, lib/provenance.js); log: its section log ({sections,
 *  runs}: sectionsOf) or null; to: the file picked in the save dialog (a library project, paw-tghb8), else beside the video.
 *  ask(file name, version): the file there is a published one (paw-5vp4); false = keep it, nothing is written (-> null).
 *  Returns { path, note } (note: human-readable extras for the toast). Throws on IO errors. */
export async function exportFunscript(be, video, script, overwrite = false, project = null, log = null, to = null, ask = null) {
  let { script: path, bak, alt } = to ? { script: to, bak: to + '.bak', alt: false } : exportTarget(video, await be.exists(stem(video) + '.funscript'), overwrite);
  const plain = basename(stem(video)) + '.funscript', held = be.held?.();
  let existing = null, note = alt ? ` (${plain} left untouched)` : '';
  if (held?.has(pathKey(path))) {
    const ref = `${basename(path)} is this project's reference script`;
    note = alt ? ` (${plain} and ${basename(path)} left untouched; ${ref})` : ` (${ref}, so it was left untouched)`;
    path = freeFor(path, new Set([...held, pathKey(path), ...(alt ? [pathKey(stem(video) + '.funscript')] : [])]), 'stroke');
    bak = path + '.bak';
  }
  if (await be.exists(path)) {
    const text = await be.readText(path), v = ask ? publishedOf({ text }) : 0;
    if (v && !(await ask(basename(path), v))) return null;
    let dest = bak;
    for (let i = 2; await be.exists(dest); i++) dest = bak + i;
    await be.writeText(dest, text);
    note += ` (previous file saved as ${basename(dest)})`;
    try { existing = JSON.parse(text); } catch { note += ' (it was not valid JSON, so it was replaced)'; }
  }
  const doc = funscriptDoc(existing, { at: script.map((a) => a.at), pos: script.map((a) => a.pos) });
  await be.writeText(path, JSON.stringify(stamp(doc, { project, how: { tracked: 1 }, log })));   // a run's own points, as tracked
  return { path, note };
}
