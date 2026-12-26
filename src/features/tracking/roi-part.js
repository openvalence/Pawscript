// roi-part.js -- Track ROI = track ONE painted part (paw-x8we, pure). The part is said with the Groups tool (Tab), never with a
// box or clicks on the video: the painted group seeds the run (sam2_mask takes its mask, sidecar v4.39 `groups`), and the
// trackers that need a box get its bounds.
//   paintedParts(T, t0, t1)             the parts painted in [t0, t1) on timeline T (read.js): one per name, its earliest painting the seed
//   partBox(poly, margin)               the painting's bounds as a box ROI, `margin` of its size added each side, inside 0..1
//   partRange(scenes, t, span)          what a part's run covers: the shot its seed is on, inside the span
//   pickOrder(parts, {first, last})     the pick menu's order: the part under the pointer, the last pick, then the rest
//   roiTracker(trackers, panelId, off)  the tracker a part's run takes
//   rivalsOf(groups, own, t, ignore)    what else is painted, which a SAM run takes along so it does not take it for its own
import { trackGroups } from './groups.js';

export const SAM = 'sam2_mask';
export const GRID = new Set(['tapnext_points', 'cotracker_points']);

/** -> [{name, group}] in time order of the seeds (group = trackGroups' entry: name, poly, t_ms, who, part ...). */
export function paintedParts(T, t0, t1) {
  const by = new Map();
  for (const g of trackGroups(T, t0, t1)) if (!by.has(g.name) || g.t_ms < by.get(g.name).t_ms) by.set(g.name, g);
  return [...by.values()].sort((a, b) => a.t_ms - b.t_ms).map((group) => ({ name: group.name, group }));
}

/** paw-q8we2: SAM on one part loses it for the balls when it goes into a mouth,
 *  unless it knows what is not the part. The other parts painted in the run's range (groups: trackGroups' entries), each its painting nearest
 *  the seed frame t, and the ignore regions there (groups.js ignoreRegions) -> request entries flagged `rival`: the sidecar keeps
 *  those that count (sam2_mask.py apart), gives each pixel to one of them or to the part, and measures none of them. own: the run's parts. */
export function rivalsOf(groups, own, t, ignore = []) {
  const by = new Map(), far = (g) => Math.abs(g.t_ms - t);
  for (const g of groups || []) if (g.pinned !== false && !own.some((o) => o.name === g.name) && !(by.has(g.name) && far(by.get(g.name)) <= far(g))) by.set(g.name, g);
  return [...by.values(), ...ignore].map(({ name, poly, t_ms, who, part, side }) => ({ name, poly, pinned: true, t_ms, ...(who ? { who } : {}), ...(part ? { part } : {}), ...(side ? { side } : {}), rival: true }));
}

// ponytail: 10 % of the part's size each side (the old drag box had none: it was what the owner drew); a knob if a tracker wants more context
export function partBox(poly, margin = 0.1) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const [x, y] of poly || []) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!(x1 > x0 && y1 > y0)) return null;
  const mx = (x1 - x0) * margin, my = (y1 - y0) * margin, c = (v) => Math.min(1, Math.max(0, v));
  const x = c(x0 - mx), y = c(y0 - my);
  return { kind: 'box', x, y, w: c(x1 + mx) - x, h: c(y1 + my) - y };
}

// ponytail: one seed, so one take (the seed's shot: a hard cut loses SAM's mask); a multi-take part run (a seed per take, as the
// grid's splitSeeds) when the owner asks for it.
// A range the owner selected (picked) is tracked as selected: his range outranks the cuts.
export function partRange(scenes, t, span, picked = false) {
  const list = scenes || [], i = picked ? -1 : list.findIndex((x) => t >= x.start_ms && t < x.end_ms);
  if (i < 0) return { start: span.t0, end: span.t1 };
  return { start: Math.max(list[i].start_ms, span.t0), end: Math.min(list[i].end_ms, span.t1) };
}

export function pickOrder(parts, { first = '', last = '' } = {}) {
  const rank = (p) => (p.name === first ? 0 : p.name === last ? 1 : 2);
  return parts.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
}

/** The panel's tracker when the owner picked one that takes a box (not the grid's, which T selects), else SAM (a single part's
 *  size: its mask's area against the seed's), else any other box tracker (a CPU install: optical flow), else a grid tracker. */
export function roiTracker(trackers = [], panelId = '', off = () => false) {
  const ok = (t) => !!t && !off(t) && (t.roi === 'box' || t.roi === 'box_or_points');
  const panel = trackers.find((t) => t.id === panelId);
  if (ok(panel) && !GRID.has(panel.id)) return panel;
  return trackers.find((t) => t.id === SAM && ok(t)) || trackers.find((t) => ok(t) && !GRID.has(t.id)) || trackers.find(ok) || null;
}
