/**
 * tokens.js -- the token facts JavaScript needs (canvas drawing, pickers, the theme switch). The values live
 * in theme.css; read them at draw time with cssVar() and re-read on a theme change (onThemeChange).
 */

export const THEMES = Object.freeze([
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'contrast', label: 'High contrast' },
]);
export const DENSITIES = Object.freeze(['compact', 'default', 'comfortable']);

/**
 * The series / overlay palette, in the order to hand out. The first eight stay distinguishable for
 * protan, deutan and tritan vision; past eight, colors repeat-ish, so draw those with `dash`
 * (canvas setLineDash). Store the `key` in documents, never a hex: the color follows the theme.
 */
export const SERIES = Object.freeze([
  { key: 'sky', label: 'Sky', dash: null },
  { key: 'orange', label: 'Orange', dash: null },
  { key: 'green', label: 'Green', dash: null },
  { key: 'yellow', label: 'Yellow', dash: null },
  { key: 'blue', label: 'Blue', dash: null },
  { key: 'vermilion', label: 'Vermilion', dash: null },
  { key: 'pink', label: 'Pink', dash: null },
  { key: 'gray', label: 'Gray', dash: null },
  { key: 'violet', label: 'Violet', dash: [6, 3] },
  { key: 'lime', label: 'Lime', dash: [2, 3] },
].map(Object.freeze));

/** CSS value for a series key: 'var(--series-sky)'. */
export const seriesVar = (key) => `var(--series-${key})`;

/** Set the theme on <html> (or el). */
export function setTheme(id, el = document.documentElement) {
  if (id === 'dark') el.removeAttribute('data-theme'); else el.setAttribute('data-theme', id);
}
/** Set the density on <html> (or el). */
export function setDensity(d, el = document.documentElement) {
  if (d === 'default') el.removeAttribute('data-density'); else el.setAttribute('data-density', d);
}
/** Dither fills on or off on <html>: on is no attribute; off, the kit's fills are flat (dither-fx.js ditherOn). */
export function setDither(on) {
  if (on) document.documentElement.removeAttribute('data-dither'); else document.documentElement.setAttribute('data-dither', 'off');
}
/** Call fn whenever data-theme / data-density changes on <html> (re-read tokens for canvas). -> off() */
export function onThemeChange(fn, el = document.documentElement) {
  const mo = new MutationObserver(() => fn());
  mo.observe(el, { attributes: true, attributeFilter: ['data-theme', 'data-density'] });
  return () => mo.disconnect();
}
/** paw-xlaxt: the graphics driver restarted: the browser empties every 2D canvas and gives each one back blank ("contextrestored").
 *  Whatever redraws a canvas on a theme change redraws it now: data-theme is written again as it is, which the observers see. */
export function redrawRestored(win = window) {
  win.addEventListener('contextrestored', () => {
    const el = document.documentElement, id = el.getAttribute('data-theme');
    el.setAttribute('data-theme', id ?? 'dark'); if (id == null) el.removeAttribute('data-theme');
  }, true);   // it does not bubble
}
