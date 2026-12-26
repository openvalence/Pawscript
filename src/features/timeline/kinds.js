// kinds.js -- how the act kinds LOOK: color and icon. The kind ids, labels and default recipes are
// src/lib/gen/recipes.js KINDS (gen-lib); this adds the visual language on top. An unknown kind still draws (as custom).
//
// Color language (kit series tokens, so dark / light / contrast all work): the story reads as temperature.
// Cool at the start (fade-in blue, foreplay lime), green for oral, yellow for penetration, orange for knotting,
// vermilion for the climax (fast run-in), pink for the orgasm, cooling to violet for the afterglow. Off-story kinds:
// off-screen sky (dashed: motion continues unseen), idle, outro and custom gray. Icons are 16x16 SVG path strings (stroke only), for <svg> and Path2D, drawn
// the way the lanes draw motion: up = out (pos 100), down = deep (pos 0).
import { KINDS as GEN_KINDS } from '../../lib/gen/recipes.js';

// [id, series token (kit palette, so every theme works), dark-theme hex (node / no-DOM fallback), span, icon, dash]
const LOOK = [
  ['fade-in', 'blue', '#6E84F0', 'active', 'M1 8L3 7L5 9L7 6L9 10L11 4L13 12L15 2'],
  ['foreplay', 'lime', '#8CE05A', 'active', 'M1 6Q3.5 3 6 6T11 6T16 6'],
  ['oral', 'green', '#3CEBC0', 'active', 'M1 7Q3.5 0 6 7T11 7T16 7'],
  ['penetration', 'yellow', '#D9E82E', 'active', 'M1 8Q3.5 -1 6 8T11 8T16 8M1 8Q3.5 17 6 8'],
  ['knotting', 'orange', '#F5A733', 'active', 'M1 3L5 12L6.5 10L8 12L9.5 10L11 12L15 3'],
  ['climax', 'vermilion', '#EE5340', 'climax', 'M1 3L2.5 13L4 3L5.5 13L7 3L8.5 13L10 3L11.5 13L13 3L14.5 13'],
  ['orgasm', 'pink', '#CC5CBC', 'orgasm', 'M1 13L2 9L3 13L4 9L5 13L6 9L7 13L8 9L9 13L10 9L11 13L12 9L13 13L14 9L15 13M8 2V5M5.5 3L6.5 5M10.5 3L9.5 5'],
  ['afterglow', 'violet', '#A98BFF', 'active', 'M1 2L3 12L5 4L7 10L9 6L11 9L13 7L15 8'],
  ['offscreen', 'sky', '#1FC3FA', 'carry', 'M1 8Q3.5 1 6 8T11 8T16 8', true],
  ['idle', 'gray', '#A0A3A8', 'idle', 'M5 3V13M11 3V13'],
  ['outro', 'gray', '#A0A3A8', 'idle', 'M1 8H11M8 5L11 8L8 11M14 3V13'],
  ['custom', 'gray', '#A0A3A8', 'active', 'M1 12L4 4L7 12L10 4L13 12L15 6'],
];
// Tag-only looks: scene tags (acts.js) with a color of their own but no plan kind. In KIND / kindOf, never in KINDS
// (no recipe of their own). exposed = muted vermilion (dick out, no act).
// anal = penetration's wave in amber orange, between penetration's yellow and knotting's orange, so an anal act's edge to a
// vaginal one reads (its kind stays penetration).
const TAG_LOOKS = [['exposed', 'exposed', '#B8695C', 'active', 'M8 2V11M5.5 8.5L8 11L10.5 8.5M4 14H12'],
  ['anal', 'anal', '#F08A3C', 'active', 'M1 8Q3.5 -1 6 8T11 8T16 8M1 8Q3.5 17 6 8']];

// Theme-resolved colors, re-read when <html data-theme> changes. `color` is the resolved hex (canvas, rgba());
// `css` is the token itself for DOM styles (follows a theme switch without a re-render).
let resolved = null;
const hasDom = typeof document !== 'undefined' && typeof getComputedStyle === 'function';
if (hasDom && typeof MutationObserver === 'function') new MutationObserver(() => { resolved = null; }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
function colorOf(id, series, hex) {
  if (!hasDom) return hex;
  if (!resolved) { const cs = getComputedStyle(document.documentElement); resolved = Object.fromEntries([...LOOK, ...TAG_LOOKS].map(([k, s]) => [k, cs.getPropertyValue('--series-' + s).trim()])); }
  return /^#[0-9a-f]{6}$/i.test(resolved[id]) ? resolved[id] : hex;
}

/** [{id, label, color, css, series, span, icon, dash}] in story order. */
const look = ([id, series, hex, span, icon, dash]) => ({
  id, series, hex, css: `var(--series-${series}, ${hex})`, span, icon, dash: !!dash,
  label: GEN_KINDS[id]?.label ?? id,
  get color() { return colorOf(id, series, hex); },
});
export const KINDS = LOOK.map(look);
export const KIND = Object.fromEntries([...KINDS, ...TAG_LOOKS.map(look)].map((k) => [k.id, k]));
export const kindOf = (id) => KIND[id] || Object.create(KIND.custom, { id: { value: id || 'custom' }, label: { value: id || 'Custom' } });

/** '#rrggbb' + alpha -> 'rgba(...)'. */
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
