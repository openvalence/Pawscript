// view.js -- "Show what the tagger sees": the sidecar's hydra_view answer for one frame (trackers/pawtrack/cli.py cmd_hydra_view) + the
// shot's describe -> what the overlay draws. Pure (test/hydra-view.test.mjs). Read-only: nothing here changes the project.
//   heats    each tag's heat (patch grid 0..255), tinted by its part (null part: the tag color); faint first
//   boxes    each tag's box with "tag 0.93"
//   regions  the CAM blob each part's groups seed from (the outline Suggest / the pinned groups start with) + its peak
//   acts     the shot's act chips (acts.js tagsOf) and the describe tags that named each
// A tag "drives" when it named one of the acts or seeds a part region: drawn strong; everything else faint.
import { tagsOf, TAG, MIN_SCORE } from '../timeline/acts.js';

const hit = (pat, n) => (pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : pat.startsWith('*') ? n.endsWith(pat.slice(1)) : n === pat);   // = acts.js
export const STRONG_A = 0.55, FAINT_A = 0.14;   // heat opacity at the map's peak

/** describe + camera -> [{id, label, by: [{tag, p}]}]: each act chip the shot gets and the describe tags (>= MIN_SCORE) that named it. */
export function actsWhy(describe, camera) {
  const tags = (describe?.tags || []).filter((t) => t && t.score >= MIN_SCORE);
  return tagsOf(describe, camera).filter((id) => TAG[id].cat !== 'camera' || TAG[id].names.length).map((id) => {
    const pats = [...(TAG[id].names || []), ...(TAG[id].umbrella || [])];
    return { id, label: TAG[id].label, by: tags.filter((t) => pats.some((p) => hit(p, t.tag))).map((t) => ({ tag: t.tag, p: t.score })) };
  });
}

/** A w x h cell map (row-major, 0..255) -> the outline of its cells >= on: segments [x0, y0, x1, y1], 0..1 of the frame. */
export function cellEdges(map, w, h, on = 128) {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && map[y * w + x] >= on, out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!at(x, y)) continue;
    const [a, b, c, d] = [x / w, y / h, (x + 1) / w, (y + 1) / h];
    if (!at(x, y - 1)) out.push([a, b, c, b]);
    if (!at(x, y + 1)) out.push([a, d, c, d]);
    if (!at(x - 1, y)) out.push([a, b, a, d]);
    if (!at(x + 1, y)) out.push([c, b, c, d]);
  }
  return out;
}

/** res: hydra_view's result (null: none yet); shot: the shot at the frame ({describe, camera}) or null. */
export function hydraLayers(res, shot) {
  const acts = actsWhy(shot?.describe, shot?.camera), named = new Set(acts.flatMap((a) => a.by.map((b) => b.tag)));
  const parts = res?.parts || {}, ok = (g) => g?.w > 0 && g.h > 0 && g.map?.length === g.w * g.h;
  const tags = (res?.tags || []).map((t) => ({ ...t, drive: named.has(t.tag) || (!!t.part && t.part in parts) }));
  const heats = tags.filter((t) => ok(t.heat)).map((t) => ({ tag: t.tag, key: t.part || null, w: t.heat.w, h: t.heat.h, map: t.heat.map, alpha: t.drive ? STRONG_A : FAINT_A, drive: t.drive }))
    .sort((a, b) => a.drive - b.drive);
  const boxes = tags.filter((t) => Array.isArray(t.box) && t.box.length === 4).map((t) => ({ tag: t.tag, p: t.p, box: t.box, key: t.part || null, drive: t.drive }));
  const regions = Object.entries(parts).filter(([, r]) => ok(r)).map(([part, r]) => ({ part, key: part, edges: cellEdges(r.map, r.w, r.h), peak: r.peak || null, p: r.score }));
  return { acts, heats, boxes, regions, described: !!shot?.describe };
}
