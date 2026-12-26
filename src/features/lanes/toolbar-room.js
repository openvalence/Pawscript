// toolbar-room.js -- what the lane toolbar (LaneToolbar.svelte) puts away as it narrows, before the Track buttons lose room:
// first the select modes and Pivot (keys 1-4 and ., the Edit menu and the lane menu keep them), then Snap and the view toggles
// (into "View options"). Groups, Fusion track and Track part always keep their place there.

/** Room (px) the Track buttons need: every one as an icon beside Fusion track, and with their words (tracking/TrackButtons.svelte). */
export const ICONS = 228, WORDS = 360;
const MORE = { compact: 0, default: 70, comfortable: 120 };   // the controls' extra width by density (setting ui.density)

/** @param {number} w  the toolbar's width, 0 = not measured yet  @param {string} density  @param {number} chipsW  the axis chips' width
 *  @returns {{fold: boolean, modes: boolean}}  fold: one "View options" menu; modes: the select modes and Pivot show */
export function toolbarRoom(w, density = 'default', chipsW = 0) {
  if (!w) return { fold: false, modes: true };
  const r = w - (MORE[density] ?? MORE.default) - Math.max(0, chipsW - 65);   // 65: one axis and its margins
  return { fold: r < 1000, modes: r >= 1400 };
}
