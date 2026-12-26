// Ready-made mask flows (the dataset painter's mask chain, nodes/map.js): a flow per region or one for the whole body, a labeled frame
// per part, each part wired the same way: Heat -> Hotspot -> seed (Inscribed, or Core for a long part) -> SAM from points, refined
// with its own answer (Passes 2; sam.layout 'two': a second SAM on box and points instead) -> Check -> Smooth edge -> Mask (Trust from
// the Check, a Floor). Claimed keeps every earlier part out of the seeds and SAM.
// Built from the FAMILIES table, never placed by hand. Pure: test/mask-templates.test.mjs, dev/mask-tune.mjs.

import { applyPreset, emptyGraph, newId } from './model.js';
import { INNER, partWord } from '../../features/tracking/groups.js';

/** The parts in priority (who claims first); a section right after its owner. Parts the head never outputs (slit, anus) are left out. */
export const PRIORITY = Object.freeze(['penis', 'knot', 'balls', 'sheath', 'clit', 'taint', 'head', 'tongue', 'hand', 'fingers', 'foot', 'toes',
  'tail', 'tentacle', 'neck', 'neckbulge', 'forearm', 'calf', 'shoulder', 'thigh', 'breast', 'nipple', 'torso', 'stomachbulge']);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const SECTION_OF = Object.fromEntries(Object.entries(INNER).map(([owner, sec]) => [sec, owner]));

// Tuned on 56 pictures 2026-11-24 (dev/mask-tune.mjs, TUNE split; 28 held out): a starting point, retune by eye.
// hot: Hotspot; seed: Inscribed {shape, size} or Core {depth}; sam: the SAM node (both with layout 'two'); reach: Check; floor: Mask; edge: Smooth edge radius.
export const FAMILIES = Object.freeze({
  genitals: { parts: ['penis', 'balls', 'sheath', 'clit', 'taint'],
    hot: { level: 0.65, joinDown: 0.4, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'inscribed', shape: 'circle', size: 0.8 },
    sam: { points: 1, negatives: 3, leash: 8 }, reach: 8, floor: 0.3, edge: 6.25 },
  headneck: { parts: ['head', 'neck'],
    hot: { level: 0.5, joinDown: 0.25, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'inscribed', shape: 'circle', size: 0.8 },
    sam: { points: 3, negatives: 3, leash: 10 }, reach: 10, floor: 0.3, edge: 6.25 },
  handsfeet: { parts: ['hand', 'foot'],
    hot: { level: 0.65, joinDown: 0.4, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'inscribed', shape: 'circle', size: 0.8 },
    sam: { points: 1, negatives: 3, leash: 8 }, reach: 8, floor: 0.3, edge: 6.25 },
  limbs: { parts: ['shoulder', 'forearm', 'thigh', 'calf'],
    hot: { level: 0.5, joinDown: 0.25, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'inscribed', shape: 'capsule', size: 0.8 },
    sam: { points: 3, negatives: 3, leash: 13 }, reach: 13, floor: 0.3, edge: 6.25 },
  torso: { parts: ['torso', 'breast'],
    hot: { level: 0.5, joinDown: 0.25, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'inscribed', shape: 'circle', size: 1 },
    sam: { points: 1, negatives: 3, leash: 19 }, reach: 19, floor: 0.3, edge: 6.25 },
  tail: { parts: ['tail', 'tentacle'],
    hot: { level: 0.65, joinDown: 0.4, rival: 0.5, keep: -1, minSize: 100 }, seed: { type: 'core', depth: 0.5 },
    sam: { points: 3, negatives: 3, leash: 10 }, reach: 10, floor: 0.3, edge: 6.25 },
  sections: { parts: ['knot', 'tongue', 'fingers', 'toes', 'neckbulge', 'nipple', 'stomachbulge'],
    hot: { level: 0.5, joinDown: 0.4, rival: 0.5, keep: -1, minSize: 50 }, seed: { type: 'inscribed', shape: 'circle', size: 0.8 },
    sam: { points: 1, negatives: 3, leash: 5 }, reach: 5, floor: 0.3, edge: 4 },
});
/** The family a part's settings come from. */
export const familyOf = (part, families = FAMILIES) => Object.keys(families).find((f) => families[f].parts.includes(part)) || null;

/** The templates New flow offers: the whole body, or one region (lighter: claims only inside the region). */
export const TEMPLATES = Object.freeze([
  { name: 'Full body', parts: PRIORITY },
  { name: 'Genitals', parts: ['penis', 'knot', 'balls', 'sheath', 'clit', 'taint'] },
  { name: 'Head and neck', parts: ['head', 'tongue', 'neck', 'neckbulge'] },
  { name: 'Arms', parts: ['hand', 'fingers', 'forearm', 'shoulder'] },
  { name: 'Legs', parts: ['foot', 'toes', 'calf', 'thigh'] },
  { name: 'Torso', parts: ['breast', 'nipple', 'torso', 'stomachbulge'] },
  { name: 'Tail', parts: ['tail', 'tentacle'] },
]);

// canvas pitch (presets.js: cards 224 wide; a SAM card with its inline params is about 450 tall)
export const COL = 260, ROW = 520, INDENT = 130;

/** One part's nodes and links at row r (ids prefixed by the part). */
function partRow(part, r, fam, slot) {
  const x0 = SECTION_OF[part] ? INDENT : 0, y = r * ROW, id = (k) => `${part}.${k}`;
  const at = (col, dy = 0) => ({ x: x0 + col * COL, y: y + dy });
  const s = fam.sam, seedCore = fam.seed.type === 'core', two = s.layout === 'two', c = two ? 4 : 3;
  const sam = { points: s.points, negatives: s.negatives, pick: s.pick || 'match', cap: s.cap || 3, leash: s.leash, correct: s.correct ?? 1 };
  const nodes = [
    { id: id('heat'), type: 'src.heat', ...at(0), params: { layer: 'p:' + part } },
    { id: id('claimed'), type: 'src.claimed', ...at(0, ROW / 2) },
    { id: id('hot'), type: 'map.hotspot', ...at(1), params: { ...fam.hot } },
    seedCore ? { id: id('seed'), type: 'map.core', ...at(2), params: { depth: fam.seed.depth } }
      : { id: id('seed'), type: 'map.inscribed', ...at(2), params: { shape: fam.seed.shape, size: fam.seed.size } },
    ...(two ? [
      { id: id('sam1'), type: 'map.sam', ...at(3), label: 'SAM points', params: { ...sam, mode: 'points', passes: 1, correct: 0, slot } },
      { id: id('sam'), type: 'map.sam', ...at(4), label: 'SAM box', params: { ...sam, mode: 'both', passes: 1, slot: slot + 1 } }]
      : [{ id: id('sam'), type: 'map.sam', ...at(3), params: { ...sam, mode: 'points', passes: 2, slot } }]),
    { id: id('check'), type: 'map.check', ...at(c + 1), params: { reach: fam.reach } },
    { id: id('edge'), type: 'map.smooth_edge', ...at(c + 2), params: { radius: fam.edge } },
    { id: id('out'), type: 'map.mask', ...at(c + 3), params: { part, floor: fam.floor } },
  ];
  const l = (from, out, to, inp) => ({ from: id(from), out, to: id(to), in: inp });
  const links = [
    l('heat', 'map', 'hot', 'map'), l('claimed', 'map', 'hot', 'keepOut'), l('hot', 'map', 'seed', 'map'),
    ...(seedCore ? [] : [l('claimed', 'map', 'seed', 'keepOut')]),
    ...(two ? [l('seed', 'map', 'sam1', 'prompt'), l('hot', 'map', 'sam1', 'expect'), l('claimed', 'map', 'sam1', 'avoid'), l('sam1', 'map', 'sam', 'prompt'), l('sam1', 'map', 'sam', 'box')]
      : [l('seed', 'map', 'sam', 'prompt')]),
    l('hot', 'map', 'sam', 'expect'), l('claimed', 'map', 'sam', 'avoid'),
    l('sam', 'map', 'check', 'result'), l('heat', 'map', 'check', 'heat'),
    l('sam', 'map', 'edge', 'map'), l('edge', 'map', 'out', 'mask'), l('heat', 'map', 'out', 'score'), l('check', 'verdict', 'out', 'trust'),
  ];
  const frame = { id: id('frame'), title: cap(partWord(part)), x: x0 - 20, y: y - 40, w: (c + 4) * COL, h: ROW, color: null };
  return { nodes, links, frame };
}

/**
 * A template flow owning `parts` (in PRIORITY order; unknown parts dropped): a frame per part titled with its name, rows top to bottom
 * by priority, a section under its owner and indented. -> the graph (fixed priority, claims on), or null with no part left.
 */
export function templateFlow(reg, name, parts, { families = FAMILIES } = {}) {
  const want = new Set(parts), list = PRIORITY.filter((p) => want.has(p) && familyOf(p, families));
  if (!list.length) return null;
  const pre = { nodes: [], links: [], frames: [] };
  list.forEach((part, r) => {
    const row = partRow(part, r, families[familyOf(part, families)], 1000 + 2 * r);
    pre.nodes.push(...row.nodes); pre.links.push(...row.links); pre.frames.push(row.frame);
  });
  const g = { ...emptyGraph({ name }), id: newId('flow'), parts: list, priority: [...list], order: 'fixed', claimMargin: 3.125 };
  return { ...applyPreset(g, reg, pre, { x: 0, y: 0 }).graph, parts: list };
}
