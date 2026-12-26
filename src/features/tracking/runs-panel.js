// runs-panel.js -- paw-mwzp.2 (D12): the Runs section of the tracker panel, its pure parts: the groups (by shot or by tracker),
// the mini bar of who plays where, a run's "plays" words, the score in words. No DOM, no store.
import { runsForScene } from '../../lib/runs.js';
import { rangesIn, playsAll, snapUse } from '../../lib/run-ranges.js';

/** The ghosts the panel lists as runs: a run's secondary axes are on their lanes (paw-2pcf). */
export const panelGhosts = (ghosts) => (ghosts || []).filter((g) => g.source?.kind !== 'axes');
const isRef = (g) => g.source?.kind === 'reference';

/**
 * The groups, in panel order. A group = {key, kind: 'shot' | 'tracker' | 'ref' | 'all', title, shot (index or -1), runs: [ghost]}.
 *   ghosts    the panel's ghosts (panelGhosts), in store order
 *   scenes    the document's shots (none: one plain group)
 *   by        'shot' | 'tracker'
 *   every     true: every group; false: the current shot's plus the selected run's
 *   cur       the current shot (-1 = none), selectedId the selected run
 *   trackerOf (ghost) -> the tracker's name ('' for a ghost with no run)
 * -> {groups, hidden}: hidden = runs of other groups "every shot" would list (0 when every).
 * The reference is its own last group, always listed (read-only).
 */
export function groupRuns({ ghosts, scenes = [], by = 'shot', every = false, cur = -1, selectedId = '', trackerOf = () => '' }) {
  const ref = ghosts.filter(isRef), runs = ghosts.filter((g) => !isRef(g));
  const tail = ref.length ? [{ key: 'ref', kind: 'ref', title: ref.length === 1 ? 'Reference' : 'References', shot: -1, runs: ref }] : [];
  if (!scenes.length) return { groups: [...(runs.length ? [{ key: 'all', kind: 'all', title: '', shot: -1, runs }] : []), ...tail], hidden: 0 };
  let all;
  if (by === 'tracker') {
    const names = [...new Set(runs.map((g) => trackerOf(g) || g.name))];
    all = names.map((n) => ({ key: 'tracker:' + n, kind: 'tracker', title: n, shot: -1, runs: runs.filter((g) => (trackerOf(g) || g.name) === n) }));
    if (every) return { groups: [...all, ...tail], hidden: 0 };
    // by tracker the filter is per run, as the flat list was: the current shot's runs and the selected one
    const on = new Set(runsForScene(runs, scenes[cur]).map((g) => g.id));
    all = all.map((grp) => ({ ...grp, runs: grp.runs.filter((g) => on.has(g.id) || g.id === selectedId) })).filter((g) => g.runs.length);
    return { groups: [...all, ...tail], hidden: runs.length - all.reduce((n, g) => n + g.runs.length, 0) };
  }
  all = scenes.map((s, i) => ({ key: 'shot:' + i, kind: 'shot', title: `Shot ${i + 1}`, shot: i, runs: runsForScene(runs, s) })).filter((g) => g.runs.length);
  if (every) return { groups: [...all, ...tail], hidden: 0 };
  const keep = all.filter((g) => g.shot === cur);
  // the selected run's group stays: the first group it is in, when the current shot does not hold it
  const sel = selectedId && !keep.some((g) => g.runs.some((r) => r.id === selectedId)) ? all.find((g) => g.runs.some((r) => r.id === selectedId)) : null;
  const shown = all.filter((g) => keep.includes(g) || g === sel);
  const ids = new Set(all.flatMap((g) => g.runs.map((r) => r.id))), seen = new Set(shown.flatMap((g) => g.runs.map((r) => r.id)));
  return { groups: [...shown, ...tail], hidden: [...ids].filter((id) => !seen.has(id)).length };
}

/** The shot a run row speaks about: its group's shot; by tracker, the current shot when the run overlaps it, else the first
 *  shot it overlaps; -1 = none (no shots). */
export function rowShot(grp, ghost, scenes, cur) {
  if (grp.shot >= 0) return grp.shot;
  if (!scenes.length || isRef(ghost)) return -1;
  if (cur >= 0 && runsForScene([ghost], scenes[cur]).length) return cur;
  return scenes.findIndex((s) => runsForScene([ghost], s).length);
}

/** The mini bar of shot s: who plays where, as [{id, left, width}] in percent of the shot (colors: the caller's, by id). */
export function shotBar(ranges, s) {
  const w = s.end_ms - s.start_ms;
  return w > 0 ? rangesIn(ranges, s.start_ms, s.end_ms).map((r) => ({ id: r.run, left: ((r.a - s.start_ms) / w) * 100, width: ((r.b - r.a) / w) * 100 })) : [];
}

/**
 * Whether run `id` plays in shot s, in words. ext = what it tracked {t0, t1} (runExtent), fmt = ms -> text; empty: the run has no
 * script points (paw-m477k: it plays nowhere, whatever its ranges say). ranges: the pieces that are heard (tracking playing); set:
 * the stretch of the shot where the run is set to play but is not heard ({t0, t1, why, can}: tracking silentIn), whose reason it says.
 * -> {state: 'all' | 'part' | 'none', text, use: {t0, t1} | null}: use = what "Use here" takes (the tracked extent clipped to the
 * shot, an end within a sliver of the shot's taken to it: run-ranges.js snapUse).
 */
export function playsText(ranges, id, s, ext, fmt, empty = false, set = null) {
  if (empty) return { state: 'none', text: 'plays nowhere (no script points)', use: null };
  const mine = rangesIn(ranges, s.start_ms, s.end_ms).filter((r) => r.run === id);
  if (mine.length) {
    if (playsAll(ranges, id, s.start_ms, s.end_ms)) return { state: 'all', text: '▶ plays all of it', use: null };
    const text = mine.length <= 2 ? mine.map((r) => `${fmt(r.a)}–${fmt(r.b)}`).join(', ') : `${mine.length} stretches`;
    return { state: 'part', text: `▶ plays ${text}`, use: null };
  }
  const a = ext ? Math.max(ext.t0, s.start_ms) : 0, b = ext ? Math.min(ext.t1, s.end_ms) : 0;
  if (set) return { state: 'none', text: `not playing: ${set.why[0]}`, use: set.can ? { t0: set.t0, t1: set.t1 } : null };
  return b > a ? { state: 'none', text: `not playing · tracked ${fmt(a)}–${fmt(b)}`, use: snapUse(a, b, s.start_ms, s.end_ms) } : { state: 'none', text: 'not playing', use: null };
}

/** paw-m477k: the shots run `id` plays, by tracker (every shot, not one): '▶ plays S1–S2, S4' | 'not playing'. */
export function playsShots(ranges, id, scenes) {
  const on = scenes.flatMap((s, i) => (rangesIn(ranges, s.start_ms, s.end_ms).some((r) => r.run === id) ? [i + 1] : []));
  if (!on.length) return 'not playing';
  const runs = [];
  for (const k of on) { const r = runs[runs.length - 1]; if (r && r[1] === k - 1) r[1] = k; else runs.push([k, k]); }
  return '▶ plays ' + runs.map(([a, b]) => (a === b ? `S${a}` : `S${a}–S${b}`)).join(', ');
}

/** The score in words: a 5-step meter (steps lit) and close / fair / poor against the reference. null = no score to show. */
export function scoreWord(f1) {
  if (!Number.isFinite(f1)) return null;
  const word = f1 >= 0.8 ? 'close' : f1 >= 0.6 ? 'fair' : 'poor';
  return { steps: Math.max(0, Math.min(5, Math.round(f1 * 5))), word, tone: word === 'close' ? 'ok' : word === 'fair' ? 'warn' : 'bad',
    tip: `Matches the reference's turns ${Math.round(f1 * 100)} % of the time (F1 ${f1.toFixed(2)})` };
}

/** Direction words of a run row: 'flipped' (its run scene is flipped here), 'N flipped sections' (stretches overlapping the shot). */
export const dirWords = (flipped, sections) => [flipped ? 'flipped' : '', sections ? `${sections} flipped section${sections === 1 ? '' : 's'}` : ''].filter(Boolean);
/** 'mix auto' / 'mix edited' for a fused shot signal (fuse = the shot's derive.fuse), '' when it is not fused. */
export const fusionWord = (fused, fuse) => (!fused ? '' : fuse && Object.keys(fuse).length ? 'mix edited' : 'mix auto');
/** paw-m477k: the run chip's tooltip, one line (<= 60 characters for a run name up to ~15): name, whether it plays in the shot
 *  (state 'plays' | 'not'), and with several runs there what a click does. */
export const runChipTip = (name, state, many) => `${name} ${state === 'plays' ? 'plays here' : 'does not play here'}${many ? '; click selects the next' : ''}`;
