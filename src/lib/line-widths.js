// line-widths.js -- the data lines' width, app wide (Settings, Timeline & lanes): `lines.width` is the main width, each kind
// of line adds its own ± offset (`lines.<kind>`). Bound once to the shared Settings (app.svelte.js) so the pure draw code reads it at paint time;
// a lane lists lineWidthsKey() among its repaint triggers.
let S = null;
export const bindLineWidths = (settings) => { S = settings; };

export const LINE_KINDS = ['script', 'ghost', 'tracking'];
// the defaults reproduce the widths the lanes had before (main 1.25: script 1.6)
export const LINE_DEFAULTS = { width: 1.25, script: 0.35, ghost: 0, tracking: 0 };
const get = (k) => S?.get?.('lines.' + k) ?? LINE_DEFAULTS[k];

/** The width (px) of a line of this kind: main + the kind's offset + extra (a line's own step from its kind: a ghost's
 *  reference is a little thicker than a run ghost). kind null: the main width. */
export function lineW(kind, extra = 0) {
  return Math.max(0.25, get('width') + (kind ? get(kind) : 0) + extra);
}
/** Changes when any width setting does: read it in a lane's repaint effect. */
export const lineWidthsKey = () => ['width', ...LINE_KINDS].map((k) => JSON.stringify(S?.get?.('lines.' + k) ?? null)).join();
