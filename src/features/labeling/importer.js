// importer.js -- "Import from v2": an older set's labels copied into the v3 set, converted with the projects' own v3 conversion
// (groups.js xToEntity + toTaxonomy3). The older set is only read. Each imported label carries `imported: true` until the owner edits
// and saves it (workspace flush writes it without the mark); the sidecar's seeder.image_labels skips a marked label, so an imported
// picture trains nothing and feeds no seeder until reviewed. Pure: the workspace (workspace.svelte.js) reads and writes. test/import-v2.test.mjs.
import { xToEntity, toTaxonomy3, isUnassigned, isIgnore, isWho, partsFor, splitName, freeUnassigned, carriedSec, PENDING, maskOf, fitPoly, encodeMask, noPoints, clipSection, THRESHOLD } from '../tracking/groups.js';
import { makeLabel } from './labels.js';
import { isCurrent } from './datasets.js';

/** The set "Import from v2" reads: the dataset with id v2 when the active set is a v3 one; else null. */
export const importSourceOf = (reg) => (reg && isCurrent(reg.datasets.find((d) => d.id === reg.active)) ? reg.datasets.find((d) => d.id === 'v2' && !isCurrent(d)) || null : null);

const meaningful = (g) => { const s = splitName(g.name), who = g.who || s.who, part = g.part || s.part; return isWho(who) && partsFor(who).includes(part); };
/** A group with no v3 meaning as an unassigned region (its paint kept; a secondary it carries waits under PENDING). */
function unassigned(g, groups) {
  const { who: _w, part: _p, side: _s, ...r } = g;   // eslint-disable-line no-unused-vars
  const sec = carriedSec(r);
  if (sec && sec !== PENDING) { r[PENDING] = r[sec]; delete r[sec]; }
  return { ...r, name: freeUnassigned(groups) };
}

/** No two regions overlap: where they do, the smaller region keeps the pixels (the larger one is cut and its outline refitted; one cut
 *  to nothing goes, its paint lives on in the smaller ones). */
export function noOverlap(list) {
  const m = list.find((g) => g.mask?.w > 0)?.mask;
  if (!m) return list;
  const size = { w: m.w, h: m.h }, masks = list.map((g) => maskOf(g, size).a.slice());
  const area = masks.map((a) => a.reduce((n, v) => n + (v >= THRESHOLD ? 1 : 0), 0));
  const taken = new Uint8Array(size.w * size.h), out = [...list];
  for (const i of list.map((_, i) => i).sort((p, q) => area[p] - area[q])) {
    const a = masks[i];
    let cut = false;
    for (let k = 0; k < a.length; k++) if (taken[k] && a[k] > 0) { a[k] = 0; cut = true; }
    for (let k = 0; k < a.length; k++) if (a[k] >= THRESHOLD) taken[k] = 1;
    if (!cut) continue;
    const poly = fitPoly({ ...size, a }).poly;
    out[i] = poly ? { ...noPoints(list[i]), poly, mask: encodeMask({ ...size, a }) } : null;
  }
  return out.filter(Boolean);
}

/** An older label -> {label: the v3 label (imported, unreviewed; `copied` names the source set), unassigned: regions with no v3 meaning}.
 *  Retired parts take their v3 names (groups.js RETIRED; a merging one joins its torso), the retired 'x' becomes Toy 1 or the next Top, a knot / bulge / tongue on its
 *  owner becomes its section; a group with no v3 meaning stays as an unassigned region; then no overlaps. `complete` is dropped (v3 asks
 *  for full coverage: the owner marks it again). */
export function fromV2(label, from = 'v2', now = Date.now()) {
  let list = (label.groups || []).filter((g) => !isIgnore(g)).map((g) => ({ ...g, t_ms: 0, source: 'user' }));
  const x = xToEntity([{ groups: list }]);
  if (x) list = x.shots[0].groups;
  list = toTaxonomy3(list)?.list || list;
  const out = [];
  for (const g of list) out.push(isUnassigned(g) || meaningful(g) ? g : unassigned(g, [...list, ...out]));
  const groups = noOverlap(out).map(clipSection);
  let roster = label.roster;
  if (x && roster) roster = { ...roster, ...(roster.added ? { added: roster.added.map((w) => (w === 'x' ? x.to : w)) } : {}), ...(roster.cards ? { cards: Object.fromEntries(Object.entries(roster.cards).map(([w, c]) => [w === 'x' ? x.to : w, c])) } : {}) };
  return {
    label: makeLabel({ image: label.image, key: label.key, w: label.w, h: label.h, groups, ignore: label.ignore || [], none: !!label.none && !groups.length, copied: from, imported: true, roster, now }),
    unassigned: groups.filter(isUnassigned).length,
  };
}

// ---- the browse view's selection: keys; `present` (pictures v3 already has) are never selectable ----
export function toggleSel(sel, key, present) {
  if (present.has(key)) return sel;
  const s = new Set(sel);
  if (!s.delete(key)) s.add(key);
  return s;
}
/** Shift+click: every selectable key from `anchor` to `key` in the shown order is added (no anchor shown: a toggle). */
export function rangeSel(sel, shown, anchor, key, present) {
  const a = shown.indexOf(anchor), b = shown.indexOf(key);
  if (a < 0 || b < 0) return toggleSel(sel, key, present);
  const s = new Set(sel);
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (!present.has(shown[i])) s.add(shown[i]);
  return s;
}
/** Every selectable shown key selected; when all already are, they are cleared. */
export function allShown(sel, shown, present) {
  const can = shown.filter((k) => !present.has(k)), on = can.length > 0 && can.every((k) => sel.has(k)), s = new Set(sel);
  for (const k of can) if (on) s.delete(k); else s.add(k);
  return s;
}
const n = (k, one, many = one + 's') => `${k.toLocaleString('en-US')} ${k === 1 ? one : many}`;
/** '12 added · 3 already in v3 · 4 regions unassigned' */
export const importText = ({ added, skipped, unassigned }, to = 'v3') => `${added.toLocaleString('en-US')} added · ${skipped.toLocaleString('en-US')} already in ${to} · ${n(unassigned, 'region')} unassigned`;
