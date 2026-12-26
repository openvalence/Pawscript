// dockwin.js -- a window floating inside a container that docks to one of its sides (WindowFrame.svelte draws the title bar and
// the resize handles; the owner places the window, the rest of the container and the divider from dockLayout). Pure.
// State: { dock: 'float' | 'left' | 'right' | 'top' | 'bottom', last: the last docked side, x, y, w, h (the floating rect, px
// in the container), size (the docked pane's px) }. test/kit-dockwin.test.mjs.

export const SIDES = ['left', 'right', 'top', 'bottom'];
export const DEFAULT_WIN = Object.freeze({ dock: 'float', last: 'right', x: 16, y: 16, w: 420, h: 300, size: 420 });
export const MIN_WIN = Object.freeze({ w: 200, h: 140 });
export const SNAP_PX = 28;     // the pointer this close to a container edge docks the window there
export const TITLE_H = 24;

const num = (v, d) => (Number.isFinite(v) ? v : d);
/** A stored state made safe: unknown sides float, missing numbers take the defaults. */
export function normWin(s) {
  const o = s && typeof s === 'object' ? s : {};
  return {
    dock: SIDES.includes(o.dock) ? o.dock : 'float', last: SIDES.includes(o.last) ? o.last : DEFAULT_WIN.last,
    x: num(o.x, DEFAULT_WIN.x), y: num(o.y, DEFAULT_WIN.y), w: num(o.w, DEFAULT_WIN.w), h: num(o.h, DEFAULT_WIN.h), size: num(o.size, DEFAULT_WIN.size),
  };
}

/** A rect kept whole inside W x H (at least `min`, at most the container), so the window can never be lost off screen. */
export function clampRect(r, W, H, min = MIN_WIN) {
  const w = Math.max(Math.min(min.w, W), Math.min(W, r.w)), h = Math.max(Math.min(min.h, H), Math.min(H, r.h));
  return { x: Math.min(Math.max(0, r.x), Math.max(0, W - w)), y: Math.min(Math.max(0, r.y), Math.max(0, H - h)), w, h };
}

/** A rect resized from an edge or corner ('n', 'se', ...) by dx, dy; the opposite edge stays put; never under `min`. */
export function resizeRect(r, edge, dx, dy, min = MIN_WIN) {
  let { x, y, w, h } = r;
  if (edge.includes('e')) w = Math.max(min.w, w + dx);
  if (edge.includes('s')) h = Math.max(min.h, h + dy);
  if (edge.includes('w')) { const nw = Math.max(min.w, w - dx); x += w - nw; w = nw; }
  if (edge.includes('n')) { const nh = Math.max(min.h, h - dy); y += h - nh; h = nh; }
  return { x, y, w, h };
}

/** The side whose edge the pointer (x, y in the container) is within `zone` of, the nearest; null when none. */
export function snapSide(x, y, W, H, zone = SNAP_PX) {
  const d = { left: x, right: W - x, top: y, bottom: H - y };
  let best = null;
  for (const s of SIDES) if (d[s] <= zone && (!best || d[s] < d[best])) best = s;
  return best;
}

/**
 * Where everything goes for a state in a W x H container: {win, rest, divider, side}. win: the window's rect; rest: what is left
 * for the other content (all of it while floating); divider: the 1 px line between a docked pane and the rest, {x, y, w, h,
 * orient: 'v' | 'h'} | null. A docked size is kept between min and the container less minRest.
 */
export function dockLayout(state, W, H, { min = 160, minRest = 240 } = {}) {
  const s = normWin(state), full = { x: 0, y: 0, w: W, h: H };
  if (s.dock === 'float') return { win: clampRect(s, W, H), rest: full, divider: null, side: 'float' };
  const vert = s.dock === 'left' || s.dock === 'right', total = vert ? W : H;
  const size = Math.round(Math.max(Math.min(min, total), Math.min(s.size, total - minRest - 1)));
  const other = Math.max(0, total - size - 1);
  if (s.dock === 'left') return { win: { x: 0, y: 0, w: size, h: H }, divider: { x: size, y: 0, w: 1, h: H, orient: 'v' }, rest: { x: size + 1, y: 0, w: other, h: H }, side: 'left' };
  if (s.dock === 'right') return { win: { x: W - size, y: 0, w: size, h: H }, divider: { x: W - size - 1, y: 0, w: 1, h: H, orient: 'v' }, rest: { x: 0, y: 0, w: other, h: H }, side: 'right' };
  if (s.dock === 'top') return { win: { x: 0, y: 0, w: W, h: size }, divider: { x: 0, y: size, w: W, h: 1, orient: 'h' }, rest: { x: 0, y: size + 1, w: W, h: other }, side: 'top' };
  return { win: { x: 0, y: H - size, w: W, h: size }, divider: { x: 0, y: H - size - 1, w: W, h: 1, orient: 'h' }, rest: { x: 0, y: 0, w: W, h: other }, side: 'bottom' };
}

/** Docked -> floating under the pointer (x, y): the floating size back, the title bar held where it was grabbed (gx: the share of
 *  the width, gy px from the top). -> the new state. */
export function undock(state, x, y, gx = 0.5, gy = TITLE_H / 2) {
  const s = normWin(state);
  return { ...s, dock: 'float', x: Math.round(x - gx * s.w), y: Math.round(y - Math.min(gy, TITLE_H)) };
}

/** Double-click on the title bar: floating docks to the last side, docked floats. */
export const toggleDock = (state) => { const s = normWin(state); return s.dock === 'float' ? { ...s, dock: s.last } : { ...s, dock: 'float' }; };
/** Dropped at a side: docked there (remembered as the last side); else floating, clamped. */
export function dropAt(state, side, W, H) {
  const s = normWin(state);
  return side ? { ...s, dock: side, last: side } : { ...s, dock: 'float', ...clampRect(s, W, H) };
}
