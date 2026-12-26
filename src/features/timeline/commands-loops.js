// commands-loops.js -- loop commands (L / Shift+L, mark and loop playback, stay the shell's core commands).
import { tl } from './state.svelte.js';
import * as A from './loop-actions.js';
import { loopLooks, setLoopPick, seekSame, clearMatch } from './loop-look.svelte.js';
import { pickStep, passAt } from './loop-marks.js';
import { gridOf, playheadFrameStart } from '../../lib/lane.js';
import { guard } from '../../app/commands.js';

const has = guard((app) => !!A.targetLoop(app), 'Click a loop or put the playhead on one');
const NO_LOOPS = 'Mark a loop first ({loop.mark})';
// paw-llaa: the loops live on the Shots strip (and their ticks on the ruler). Keys reused from elsewhere (Delete/Backspace,
// Alt+arrows) need BOTH keyboard focus on that row or the ruler (tl.focus mirrors DOM focus) and a
// selected loop (a click on it; a click on anything else in the row clears it). Sorted before commands-scenes.js, so a selected loop wins Delete over the shot / cut keys.
const sel = (app) => ['scenes', 'filmstrip', 'ruler', 'loops'].includes(tl.focus) && !!A.getLoop(app, tl.loop);
// args.id (context menu) names the loop; else the selected one, else the one under the playhead
const pick = (app, args) => A.getLoop(app, args?.id) ?? A.targetLoop(app);
const on = (fn) => (app, args) => { const l = pick(app, args); if (l) fn(app, l.id); };
const G = { menu: 'Play', group: 'loop' };
/** The selected loop's preferred frame one frame on (wrapping in its cycle); the playhead shows it. */
function nudgePick(app, dir) {
  const o = loopLooks(app).get(tl.loop);
  if (!o) return;
  const p = pickStep(o.g, o.pick, dir);
  setLoopPick(app, o.l.id, p);
  const k = passAt(o.l, o.g, playheadFrameStart(app.player), gridOf(app.player) || 1000 / 30);
  app.player.seek(loopLooks(app).get(tl.loop)?.ticks[k]?.t ?? o.l.t0);
}

export default [
  { id: 'loops.tile', title: 'Tile loop across range', keys: ['Ctrl+L'], ...G, when: has, run: on(A.tileLoop) },
  { id: 'loops.retile', title: 'Re-tile loop (selected, else every stale loop)', keys: ['Ctrl+Shift+L'], ...G,
    when: guard((app) => app.doc.loops.length > 0, NO_LOOPS),
    run: (app, args) => { const l = A.getLoop(app, args?.id ?? tl.loop); if (l && (args?.id || A.isStale(app, l))) A.retileLoop(app, l.id); else A.retileStale(app); } },
  { id: 'loops.playback', title: 'Loop playback on this loop', ...G, when: has, run: on(A.togglePlayback) },
  { id: 'loops.remove', title: 'Delete loop', ...G, hidden: true, when: has, run: on(A.deleteLoop) },
  // paw-llaa: with a loop selected, Alt+← / → move its preferred frame a frame (every pass follows; core ←/→ step
  // frames otherwise)
  { id: 'loops.pickNext', title: 'Loop: preferred frame +1', keys: ['Alt+ArrowRight'], ...G, hidden: true, when: sel, run: (app) => nudgePick(app, 1) },
  { id: 'loops.pickPrev', title: 'Loop: preferred frame −1', keys: ['Alt+ArrowLeft'], ...G, hidden: true, when: sel, run: (app) => nudgePick(app, -1) },
  // paw-llaa: step the playhead through every place the picture under it plays (across shots, wrapping; inside a loop with
  // no repeated frames: its passes at that phase); the ruler says where ("3 of 29 in shot 21.1 · +12 in 1 other shot")
  { id: 'loops.nextSame', title: 'Next same frame (the picture under the playhead, elsewhere)', keys: ['Alt+.'], ...G, when: guard((app) => !!app.doc.media, 'Open a video first'), run: (app) => seekSame(app, 1) },
  { id: 'loops.prevSame', title: 'Previous same frame', keys: ['Alt+,'], ...G, when: guard((app) => !!app.doc.media, 'Open a video first'), run: (app) => seekSame(app, -1) },
  { id: 'loops.clearMatch', title: 'Clear the highlighted matches', keys: ['Escape'], ...G, hidden: true, when: () => !!tl.match && tl.loop == null, run: () => clearMatch() },
];
