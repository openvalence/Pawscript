// ceiling.js -- the one speed limit of the editor. A leaf, so the transforms' catalog (lib/edit) reads it without finish.js.
/** The fastest a body / hand really moves, the one speed limit the script is held to (modifiers, joins, cuts, Autorange's
 *  fast-stroke band, fills, Fix, loops; the Inspector's "too fast"). maxSpeed: the 99.5th percentile of point-to-point speeds
 *  in five trusted hand-made scripts (4458 moves; a move lasting one frame of its video or less dropped as a spike): 800 pos/s
 *  (99.9th: 959, max 964). minGapMs: the modifiers' sample step (lib/gen DEFAULTS, 50 points a second), not a device's
 *  interval. */
export const CEILING = Object.freeze({ maxSpeed: 800, minGapMs: 20 });
