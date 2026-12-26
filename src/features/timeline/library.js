// library.js -- a look's drag (paw-1292.2): a tile (LookTile.svelte) starts it, the timeline previews and drops it
// (looks.svelte.js lookDrop). HTML5 drag carries no data a dragover can read, so the look rides in this module.
import { FX_KINDS } from '../../lib/fx.js';
import { applyLook, fxKindOf } from '../../lib/fx-looks.js';
import { fillSpan } from './fx-edit.js';
import { cutsOf } from '../../lib/join.js';
import { runOf } from './read.js';
import { timelineOf } from './state.svelte.js';

/** The look being dragged, or null. */
export const libDrag = { entry: null };

/** Where a drop at t lands: inside the looped range: the range; Alt: 2 s around t; Shift: the scene (the shot's action run,
 *  read.js runOf); else the shot under t; no shots: 10 s around t. {t0, t1, at} (at: t, for a one-instant kind). */
export function dropSpanAt(app, t, { scene = false, here = false } = {}) {
  const dur = app.player?.duration > 0 ? app.player.duration * 1000 : Infinity, at = Math.max(0, Math.round(t)), loop = app.player?.loop;
  if (here) return { t0: Math.max(0, at - 1000), t1: Math.min(dur, at + 1000), at };
  if (loop && loop.t1 > loop.t0 && t >= loop.t0 && t <= loop.t1) return { t0: Math.round(loop.t0), t1: Math.round(loop.t1), at };
  const T = timelineOf(app), S = T.shots, i = S.findIndex((s) => t >= s.start_ms && t < s.end_ms);
  if (i >= 0) { const [lo, hi] = scene ? runOf(T, i) : [i, i]; return { t0: S[lo].start_ms, t1: S[hi].end_ms, at }; }
  const g = fillSpan(t, { cuts: cutsOf(S), dur: Number.isFinite(dur) ? dur : at + 10000 });
  return g ? { ...g, at } : null;
}

/** The effect a look drops as when no mark makes its kind (looks.svelte.js planAdd): {id, kind, t0, t1, params, look, ...}; null for an
 *  event kind or a moment, which the Actions row makes. ctx {minGapMs}: the ceiling's (paw-68kqx: fx-kinds.js freshParams). */
export function entryFx(look, id, span, ctx = {}) {
  const kind = fxKindOf(look?.kind), K = FX_KINDS[kind];
  if (!K || K.system || K.event || K.point || !span) return null;
  const at = Math.round(span.at), [t0, t1] = kind === 'nudge' ? [at - 1000, at + 1000] : [Math.round(span.t0), Math.round(span.t1)];   // a nudge: the turn at the drop
  return applyLook({ id, kind, t0, t1, params: kind === 'nudge' ? { at } : {} }, look, ctx);
}

/** The Joins turned on (they are off in a project from 0.2.1: doc.finish.joins.off). -> true if it did. */
export function joinsOn(app) {
  const J = app.doc.finish?.joins;
  if (!J?.off) return false;
  const { off: _, ...rest } = J;   // eslint-disable-line no-unused-vars
  app.transact('Joins: on', () => { app.doc.finish = { ...(app.doc.finish || {}), joins: rest }; });
  app.toast('Joins on: one on every cut. Click a diamond under a cut to shape it', 'quiet');
  return true;
}
