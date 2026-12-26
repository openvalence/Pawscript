// tracker-runs.js -- which tracker run covers a span (balls, effects, loops).
// Pure; no DOM, no Svelte.

/** Tracker runs on `axis` in doc order (oldest first): visible ones, or all with `all`. */
export const trackerRuns = (ghosts = [], axis = 'stroke', all = false) =>
  ghosts.filter((g) => g?.source?.kind === 'tracker' && (all || g.visible !== false) && (g.axis ?? 'stroke') === axis && g.script?.length);
/** A run's time range: the tracked range when the run recorded one (source.range), else its first..last point. */
export function runRange(g) {
  const r = g.source?.range, t0 = r?.start ?? r?.start_ms ?? r?.t0, t1 = r?.end ?? r?.end_ms ?? r?.t1;
  return Number.isFinite(t0) && Number.isFinite(t1) ? { t0, t1 } : { t0: g.script[0].at, t1: g.script[g.script.length - 1].at };
}
const overlap = (g, s) => { const r = runRange(g); return Math.min(r.t1, s.t1) - Math.max(r.t0, s.t0); };
/**
 * The run a span follows. An explicit `source` (a ghost id) names any tracker run on the axis,
 * hidden or not (null when it is gone); 'auto' / none = the visible run with the largest overlap, newest on ties.
 */
export function chooseRun(s, runs, all = runs) {
  if (s.source && s.source !== 'auto') return all.find((g) => g.id === s.source) ?? null;
  let best = null, bo = 0;
  for (const g of runs) { const o = overlap(g, s); if (o > 0 && o >= bo) { best = g; bo = o; } }
  return best;
}
/** Short label of a run for chips and menus: its name up to the first ':' ("Run 2: flow" -> "Run 2"). */
export const runLabel = (g) => (g ? String(g.name || g.id).split(/:\s/)[0].trim() : '');   // ': ' only: run titles hold m:ss times
