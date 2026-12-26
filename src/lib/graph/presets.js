// Mask-chain presets for the dataset painter (nodes/map.js): plain data in the graph's node/link shape with preset-local ids,
// remapped by model.js applyPreset on placement. `params` are partial (applyPreset fills defaults and fresh seeds).
// (The script graph's presets went with the script graph, 2026-12-13.)
//
// PROVENANCE: the preset-as-data idea and the id remap on placement follow OpenValence/Phosphor (same owner,
// Apache-2.0) src/model/graph-presets.js and src/plugins/graph.js applyPreset (l.696).

// Column / row pitch in canvas units (multiples of GRID = 20).
const X = 260, Y = 280;
const n = (id, type, col, row, params, extra = {}) => ({ id, type, x: col * X, y: row * Y, ...(params ? { params } : {}), ...extra });
const l = (from, out, to, inp) => ({ from, out, to, in: inp });

// ---------------------------------------------------------------- mask chains (the dataset painter, nodes/map.js)
// Islands kept per part by the seeder's Suggest (trackers/pawtrack/seeder.py MAXN; every other part keeps 2).
export const MASK_KEEP = Object.freeze({ hand: 4, paws: 4, thighs: 4, shoulder: 4, forearm: 4, shin: 4, thigh: 4, calf: 4, foot: 4, breast: 4 });
/** Today's heat -> mask rule for a part (seeder.py regions): heat blurred 3 x 3 half and half, upscaled with a soft edge, on at 0.5,
 *  8-connected islands of at least one heat cell, the best MASK_KEEP[part] (else 2) by peak x sqrt(area). Exact on Hydra's grid; the
 *  seeder works in heat cells, so on a finer grid it means smaller lengths than this chain (which keeps the same picture size). */
export function maskPreset(part = '') {
  return {
    id: 'mask-today', name: "Today's rule", tags: ['mask', 'heat', 'default'],
    description: 'Heat, a 3 × 3 blur half and half, upscaled with a soft edge, on at 0.5, the best islands by peak × √area.',
    nodes: [
      n('heat', 'src.heat', 0, 0, { layer: '' }),
      n('smooth', 'map.smooth', 1, 0, { kind: 'box', radius: 1000 / 43, mix: 0.5 }),   // lengths in px at 1000 (nodes/map.js): 1 and 0.4 heat
      n('up', 'map.upscale', 2, 0, { soft: 400 / 43 }),                                 // cells on Hydra's grid (43 on the long side)
      n('thr', 'map.threshold', 3, 0, { level: 0.5, low: 0.5 }),
      n('isl', 'map.islands', 4, 0, { keep: MASK_KEEP[part] ?? 2, measure: 'peakArea', minArea: (1000 / 43) ** 2 }),   // one heat cell
      n('out', 'map.mask', 5, 0),
    ],
    links: [
      l('heat', 'map', 'smooth', 'map'), l('smooth', 'map', 'up', 'map'), l('up', 'map', 'thr', 'map'),
      l('thr', 'map', 'isl', 'mask'), l('up', 'map', 'isl', 'heat'), l('isl', 'mask', 'out', 'mask'), l('up', 'map', 'out', 'score'),
    ],
  };
}
/** Seed and grow (SAM): the part's clean hot spots, the biggest blob that surely fits in them, grown on the picture's edges by SAM,
 *  outline smoothed. The parts before it in its flow are kept out of the seeds and given to SAM as Avoid (Claimed). */
export function seedPreset() {
  return {
    id: 'mask-seed', name: 'Seed and grow', tags: ['mask', 'heat', 'sam'],
    description: 'Hotspot, Inscribed seed, SAM grows it on the edges, Smooth edge; Claimed kept out.',
    nodes: [
      n('heat', 'src.heat', 0, 0, { layer: '' }),
      n('claimed', 'src.claimed', 0, 1),
      n('hot', 'map.hotspot', 1, 0),
      n('seed', 'map.inscribed', 2, 0),
      n('sam', 'map.sam', 3, 0, { negatives: 3 }),
      n('edge', 'map.smooth_edge', 4, 0),
      n('out', 'map.mask', 5, 0),
    ],
    links: [
      l('heat', 'map', 'hot', 'map'), l('claimed', 'map', 'hot', 'keepOut'), l('hot', 'map', 'seed', 'map'), l('claimed', 'map', 'seed', 'keepOut'),
      l('seed', 'map', 'sam', 'prompt'), l('hot', 'map', 'sam', 'expect'), l('claimed', 'map', 'sam', 'avoid'), l('sam', 'map', 'edge', 'map'), l('edge', 'map', 'out', 'mask'), l('heat', 'map', 'out', 'score'),
    ],
  };
}
/** Two-pass grow (the owner's chain): the very hottest cells, ten islands by peak, wrapped, SAM from the box on the heat grid,
 *  to the mask grid, SAM again from that answer with box and 8 points, the two best islands by peak. */
export function twoPassPreset() {
  return {
    id: 'mask-two-pass', name: 'Two-pass grow', tags: ['mask', 'heat', 'sam'],
    description: 'Trim to the hottest cells, Islands 10, Wrap, SAM box, Upscale, SAM box + 8 points, Islands 2.',
    nodes: [
      n('heat', 'src.heat', 0, 0, { layer: '' }),
      n('trim', 'map.trim', 1, 0, { inLow: 1, inHigh: 1, gamma: 1 }),
      n('isl', 'map.islands', 2, 0, { keep: 10, measure: 'peak', minArea: 0 }),
      n('wrap', 'map.wrap', 3, 0, { tightness: 0.5, holes: 'keep' }),
      n('sam1', 'map.sam', 4, 0, { mode: 'box', points: 3, negatives: 4, leash: 0, passes: 1, correct: 0, pick: 'best' }),
      n('up', 'map.upscale', 5, 0),
      n('sam2', 'map.sam', 6, 0, { mode: 'both', points: 8, negatives: 4, leash: 0, passes: 1, correct: 0, pick: 'best' }),
      n('isl2', 'map.islands', 7, 0, { keep: 2, measure: 'peak', minArea: 0 }),
      n('out', 'map.mask', 8, 0),
    ],
    links: [
      l('heat', 'map', 'trim', 'map'), l('trim', 'map', 'isl', 'mask'), l('heat', 'map', 'isl', 'heat'), l('isl', 'mask', 'wrap', 'map'), l('wrap', 'map', 'sam1', 'prompt'),
      l('sam1', 'map', 'up', 'map'), l('up', 'map', 'sam2', 'prompt'), l('sam2', 'map', 'isl2', 'mask'), l('heat', 'map', 'isl2', 'heat'), l('isl2', 'mask', 'out', 'mask'), l('heat', 'map', 'out', 'score'),
    ],
  };
}
