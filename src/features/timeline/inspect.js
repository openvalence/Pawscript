// inspect.js -- what the Inspector panel (InspectorPanel.svelte) shows: the timeline selection the user touched last,
// else the first set one in priority order. Selections are sticky across lanes (a scene stays selected while an
// effect is clicked), so priority alone would pin the panel on whatever ranks highest.
// paw-igadz: an action (tl.mark), a cut (tl.cut) and a run piece (the run strip's selected range) are kinds too.
export const ORDER = ['fx', 'mark', 'loop', 'cut', 'scene', 'run', 'range'];   // range: paw-z1b9, the Range page
/** The lane (tl.focus) a press landed in -> the kind it selects. */
export const LANE_KIND = { fx: 'fx', loops: 'loop', scenes: 'scene', actions: 'mark' };

const key = (sel, k) => (k === 'scene' ? sel?.scene ?? -1 : sel?.[k] ?? null);
const isSet = (sel, k) => (k === 'scene' ? sel.scene >= 0 : sel[k] != null);

/** sel: {fx, mark, loop, cut, scene: index | -1, run, range (a key that changes when the Range page is asked for)} -> the set kinds, by priority. */
export const setKinds = (sel) => ORDER.filter((k) => isSet(sel, k));
/** The kinds that changed from prev to next and are set in next, by priority (prev null = all set ones). */
export const touched = (prev, next) => ORDER.filter((k) => isSet(next, k) && (!prev || key(prev, k) !== key(next, k)));
/** -> the kind to show (ORDER) or null (the project overview): `last` while it is still set. */
export function inspectKind(sel, last) { const on = setKinds(sel); return on.includes(last) ? last : on[0] ?? null; }
