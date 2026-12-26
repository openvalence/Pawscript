// Heatmap: speed over time binned for a strip W pixels wide, plus color scales.

// ---- color scales: speed -> [r,g,b] (0..255 ints) ----
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ramp = (stops) => stops.map(hex);

/** Named scales, each an array of evenly spaced [r,g,b] stops from slowest to fastest. */
export const SCALES = {
  // The familiar funscript heatmap look (blue -> cyan -> green -> yellow -> red). Approximation from memory of
  // OpenFunscripter/ScriptPlayer style heat colors; exact stops differ between tools (unverified).
  heat: ramp(['#1b2a6b', '#2a6fdb', '#2fc4d6', '#35c759', '#e8e03a', '#f0902a', '#e23b2e']),
  // Perceptual and color-blind friendly: viridis (stops recalled from the matplotlib colormap; 10-stop approximation).
  viridis: ramp(['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725']),
  // Safe for red-green deficiencies: cividis-like blue -> gray -> yellow (approximate stops).
  cividis: ramp(['#00204d', '#31446b', '#666970', '#958f78', '#cbba69', '#ffea46']),
  // Grayscale for print / high contrast.
  gray: ramp(['#0a0a0a', '#ffffff']),
};

/** Color at v in 0..1 (clamped; NaN -> first stop) on a named scale or an explicit stop array. */
export function colorAt(scale, v) {
  const s = typeof scale === 'string' ? SCALES[scale] || SCALES.heat : scale;
  const x = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) * (s.length - 1) : 0;
  const i = Math.min(s.length - 2, Math.floor(x)), f = x - i, a = s[i], b = s[i + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}

/** 256-entry lookup table of colors for a scale (index = round(v01 * 255)); build once, index per bin. */
export const colorLut = (scale = 'heat') => Array.from({ length: 256 }, (_, i) => colorAt(scale, i / 255));
