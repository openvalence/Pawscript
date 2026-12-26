// repeat-offers.svelte.js -- the repeated frames acting on the timeline (paw-ef73.4; the rules: repeat-scenes.js).
//   (paw-168y.2: the one-press offers on the boundaries -- join? / snap? / same? pills -- are gone; owner: "dragging a scene
//   out to match is as easy as clicking". The repeat diamonds on the Time ruler still light where the pictures play.
//   Task 2.2: the join of camera moves inside one loop after Detect went with the scene structure.)
//   markAutoLoops(app)    every loop the repeats show back to back, marked on its shot (the Shots row) as an automatic loop
//                         ({id, t0, t1, auto: {key, t0, t1, end, n}}): never over a loop already there, never one the owner
//                         removed (doc.repeats.off); moved / resized / tiled = the owner's (isAutoLoop false).
import { repeatsOf } from './repeats.svelte.js';
import { autoLoops } from './repeat-scenes.js';
import { newId } from './state.svelte.js';
import { gridOf } from '../../lib/lane.js';

const fmOf = (app) => app.player?.frameMs || 1000 / 30;
const repeatsDoc = (app) => app.doc.repeats || {};

// ---- loops ----
/** Is loop l an automatic one still as it was marked (the owner's once moved, resized or tiled)? */
export const isAutoLoop = (l) => !!l?.auto && l.t0 === l.auto.t0 && l.t1 === l.auto.t1 && !(l.tiledTo > l.t1);
/** Would candidate c (autoLoops) go over a loop already there? The owner's (or one they moved): not anywhere over its
 *  cycle or tiles; another automatic one: not over its cycle (neighboring passes may touch, autoLoops settled that). */
const taken = (loops, c) => loops.some((l) => (isAutoLoop(l) ? l.t0 < c.t1 && c.t0 < l.t1 : l.t0 < c.end && c.t0 < Math.max(l.t1, l.tiledTo || 0)));
// paw-llaa (paw-xclk item 4): marked once per OPENED DOCUMENT (its media object: a new one on every open / new / recover),
// not once per video path per session. Keyed by path, a video reopened (a project of it, the same file again) after its
// loops were undone found the path already marked and showed none until a restart. Within a document an undo of the marking
// is still not redone at once; the owner's removals stay out (doc.repeats.off), loops already there are never doubled.
const markedFor = new WeakMap();   // doc.media -> the repeats index it was marked from
/** Mark the current video's back-to-back loops (one undo step, a toast with Remove). -> how many were marked. Not while he
 *  can redo: the step would drop what he undid (paw-zu4h); the Ruler marks them once he redoes or edits. */
export function markAutoLoops(app) {
  const ix = repeatsOf(app), media = app.doc.media;
  if (!ix || !media?.path || markedFor.has(media) || app.history?.canRedo) return 0;
  markedFor.set(media, ix);
  const loops = app.doc.loops || [], off = new Set(repeatsDoc(app).off || []), have = new Set(loops.map((l) => l.auto?.key).filter(Boolean));
  const add = [];
  for (const c of autoLoops(ix, fmOf(app), gridOf(app.player))) {
    if (off.has(c.key) || have.has(c.key) || taken([...loops, ...add], c)) continue;
    add.push({ id: newId('lp'), t0: c.t0, t1: c.t1, auto: { key: c.key, t0: c.t0, t1: c.t1, end: c.end, n: c.n } });
  }
  if (!add.length) return 0;
  app.transact('Loops from repeated frames', () => { app.doc.loops = [...loops, ...add].sort((a, b) => a.t0 - b.t0); }, { apart: true });   // apart: lands after the repeats come in, never inside a drag he holds open
  app.usage?.note?.('repeats:autoLoops', { n: add.length });
  app.toast(`${add.length} loop${add.length > 1 ? 's' : ''} marked from the repeated frames (on their shots)`, 'quiet', { timeout: 6000, action: { label: 'Remove', run: () => removeAutoLoops(app, add.map((l) => l.id)) } });
  return add.length;
}
/** Remove automatic loops by id (one undo step; the owner's own, or one they moved, stay); they are not marked again
 *  for this project. */
export function removeAutoLoops(app, ids) {
  const gone = (app.doc.loops || []).filter((l) => ids.includes(l.id) && isAutoLoop(l));
  if (!gone.length) return;
  app.transact(gone.length > 1 ? 'Remove automatic loops' : 'Remove automatic loop', () => {
    app.doc.loops = app.doc.loops.filter((l) => !gone.includes(l));
    app.doc.repeats = { ...repeatsDoc(app), off: [...(repeatsDoc(app).off || []), ...gone.map((l) => l.auto.key)] };
  });
}
