// The train pool: a part's mask chain result on a picture staged for review ("this is balls and correct"), then committed as a
// PARTIAL label: one group per island merged into the picture's label (seeder.py's partial-label rule: its patches are positives of
// the part, the rest of the picture stays unknown, never `complete`). Staged items train nothing. A scratch picture's item is
// committed by first copying the picture into the dataset folder (planAdds, commitItems). Pure but for the injected file API and
// label store (test/painter-pool.test.mjs); the workspace stores the pool in settings 'labeling.pool'.

import { groupName, splitName, fitPoly, clipSection, encodeMask, maskOf, proposalName, partWord, PAIRED, INNER } from '../tracking/groups.js';
import { proposalsOf } from '../../lib/graph/mask.js';
import { makeLabel, imageKey, parseLabel } from './labels.js';

export const POOL_KEY = 'labeling.pool';
export const POOL_FROM = 'chain';   // a committed group's `from` (as 'suggest' marks an accepted suggestion): findable as a set

/** A stored pool made safe: [{id, dataset, key, image, part, name, island?, scratch?, mask {w, h, rle}, section?, recipe, features, at}]. */
export function normPool(list) {
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x.key === 'string' && typeof x.part === 'string' && Array.isArray(x.mask?.rle) && x.mask.w > 0 && x.mask.h > 0);
}
export const poolId = (dataset, key, part, island = 0) => `${dataset}|${key}|${part}${island ? `|${island}` : ''}`;
const samePic = (x, it) => x.dataset === it.dataset && x.key === it.key && x.part === it.part;
/** The items staged (one, or a result's islands): the items staged before for the same picture and part are replaced. */
export function stage(list, items) {
  const its = (Array.isArray(items) ? items : [items]).map((it) => ({ ...it, id: poolId(it.dataset, it.key, it.part, it.island) }));
  return [...normPool(list).filter((x) => !its.some((it) => samePic(x, it))), ...its];
}
export const unstage = (list, ids) => { const s = new Set(ids); return normPool(list).filter((x) => !s.has(x.id)); };
export const staged = (list, dataset, key, part) => normPool(list).some((x) => samePic(x, { dataset, key, part }));
/** The ids of a picture's staged items of a part. */
export const stagedIds = (list, dataset, key, part) => normPool(list).filter((x) => samePic(x, { dataset, key, part })).map((x) => x.id);
export const PAINTED_SHARE = 0.2;   // an island with this share of its cells in a painted group of its part is already painted there
const share = (a, b) => { let n = 0, k = 0; for (let i = 0; i < a.length; i++) if (a[i] >= 0.5) { n++; if (b[i] >= 0.5) k++; } return n ? k / n : 0; };
/**
 * A chain result's islands as items to stage (proposalsOf: best first, each with its piece of the nested section), each named as the
 * painter names a proposal (proposalName: Bottom's, a paired part's side, a repeat numbered) among the picture's painted groups. An
 * island lying in a painted group of its part (PAINTED_SHARE) is refused, by that group's name. base: the item's fields but mask;
 * out: {mask, score?, inner?}; painted: [{name, part, w, h, a}] at the mask's size. -> {items, refused: [name]}.
 */
export function islandItems(base, out, painted = []) {
  const mine = (painted || []).filter((g) => g.part === base.part), used = mine.map((g) => ({ name: g.name })), items = [], refused = [];
  proposalsOf(out).forEach((p, k) => {
    const hit = mine.find((g) => g.a?.length === p.a.length && share(p.a, g.a) >= PAINTED_SHARE);
    if (hit) { refused.push(hit.name); return; }
    const name = proposalName(used, groupName({ who: 'c1', part: base.part, side: PAIRED.includes(base.part) ? 'l' : null }));
    used.push({ name });
    items.push({ ...base, island: k, name, mask: encodeMask(p), ...(p.section ? { section: { id: p.section.id, ...encodeMask({ w: p.w, h: p.h, a: p.section.a }) } } : {}) });
  });
  return { items, refused };
}
/** The group an item becomes: Bottom's (the side l for a paired part), its section nested as the Alt brush stores it (clipSection),
 *  provenance on it. */
export function poolGroup(item) {
  const name = item.name || groupName({ who: 'c1', part: item.part, side: PAIRED.includes(item.part) ? 'l' : null }), q = splitName(name);
  const poly = fitPoly({ w: item.mask.w, h: item.mask.h, a: decode(item.mask) }).poly;
  const sec = item.section && INNER[item.part] === item.section.id ? { [item.section.id]: { w: item.section.w, h: item.section.h, rle: item.section.rle } } : {};
  return clipSection({ name, ...(q.who ? { who: q.who } : {}), part: item.part, ...(q.side ? { side: q.side } : {}), ...(poly ? { poly } : {}), mask: { w: item.mask.w, h: item.mask.h, rle: item.mask.rle }, ...sec,
    from: POOL_FROM, chain: { recipe: item.recipe || '', features: item.features || null, at: item.at || 0 } });
}
function decode(m) {
  const a = new Float32Array(m.w * m.h);
  let i = 0;
  for (let k = 0; k + 1 < m.rle.length && i < a.length; k += 2) { a.fill(m.rle[k] / 15, i, Math.min(a.length, i + m.rle[k + 1])); i += m.rle[k + 1]; }
  return a;
}
/**
 * The picture's label with the item merged in: every group it has kept, the item's group added under a free name (proposalName);
 * refused when the island lies in a group of that part the label has (PAINTED_SHARE), whatever its name. label: the stored label |
 * null; pic: {image, key, w, h}. Never sets complete (a partial label: the rest of the picture says nothing). -> {label, reason}.
 */
export function mergeIntoLabel(label, item, pic) {
  const groups = label?.groups || [], size = { w: item.mask.w, h: item.mask.h }, a = decode(item.mask);
  const same = groups.find((x) => (x.part || splitName(x.name).part) === item.part && (x.mask?.rle || x.poly?.length >= 3) && share(a, maskOf(x, size).a) >= PAINTED_SHARE);
  if (same) return { label, reason: `${same.name} is already painted there` };
  const g = poolGroup({ ...item, name: proposalName(groups, item.name || groupName({ who: 'c1', part: item.part, side: PAIRED.includes(item.part) ? 'l' : null })) });
  const base = label || { image: pic.image, key: pic.key, w: pic.w, h: pic.h };
  return {
    label: makeLabel({ image: base.image, key: base.key, w: base.w, h: base.h, groups: [...groups, g], ignore: base.ignore || [], none: false, complete: !!base.complete, copied: base.copied, taxonomy: base.taxonomy, roster: base.roster }),
    reason: '',
  };
}

// ---- a scratch picture joins the open dataset at commit: the dataset folder's files are its pictures (labels.js listImages, imageKey) ----
const hex = async (bytes) => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
/**
 * The copies the scratch items need in the dataset folder: per source file, a name from its content (scratch_<sha-256, 16 hex><ext>:
 * the same picture is never copied twice) and whether the folder holds it already. Reads only. be: {readBytes, exists}.
 * -> Map(source -> {dest, name, bytes, have} | {error}).
 */
export async function planAdds(be, folder, items) {
  const plan = new Map(), sep = folder.includes('\\') ? '\\' : '/';
  for (const it of items) {
    if (!it.scratch || plan.has(it.image)) continue;
    try {
      const bytes = await be.readBytes(it.image), ext = (/\.[a-z0-9]+$/i.exec(it.image)?.[0] || '.png').toLowerCase();
      const name = `scratch_${(await hex(bytes)).slice(0, 16)}${ext}`, dest = folder.replace(/[\\/]+$/, '') + sep + name;
      plan.set(it.image, { dest, name, bytes, have: !!(await be.exists(dest)) });
    } catch (e) { plan.set(it.image, { error: String(e?.message || e) }); }
  }
  return plan;
}
/**
 * Commit items as partial labels (mergeIntoLabel), in order: a scratch item's picture copied into the folder first (once per source,
 * planAdds' plan; one already there is used, never written). deps: {be: {writeBytes, stat}, store: {read, write}, plan, imageOf(key) ->
 * a dataset picture | null, sizeOf(img) -> Promise<{w, h} | null>, labeled: Set of keys}. -> {entries: [{key, before, after}], added: [path
 * written], listed: [the written copies as listing entries], done: [id], refused: [text], labeled: Set}.
 */
export async function commitItems(items, { be, store, plan = new Map(), imageOf, sizeOf, labeled = new Set() }) {
  const out = { entries: [], added: [], listed: [], done: [], refused: [], labeled: new Set(labeled) }, copies = new Map();
  for (const it of items) {
    let img = it.scratch ? null : imageOf(it.key);
    if (it.scratch) {
      const p = plan.get(it.image);
      if (!p || p.error) { out.refused.push(`${partWord(it.part)}: picture unreadable`); continue; }
      if (!copies.has(it.image)) {
        try {
          if (!p.have) await be.writeBytes(p.dest, p.bytes);
          const st = await be.stat(p.dest), e = { path: p.dest, name: p.name, size: st.size ?? 0, mtime_ms: st.mtime_ms ?? 0 };
          if (!p.have) { out.added.push(p.dest); out.listed.push(e); }
          copies.set(it.image, { path: e.path, name: e.name, key: imageKey(e) });
        } catch (e) { out.refused.push(`${partWord(it.part)}: not copied (${e?.message || e})`); continue; }
      }
      img = copies.get(it.image);
    }
    if (!img) { out.refused.push(`${partWord(it.part)}: picture not in this folder`); continue; }
    const before = out.labeled.has(img.key) ? await store.read(img.key) : null, size = before ? { w: before.w, h: before.h } : await sizeOf(img);
    if (!size) { out.refused.push(`${partWord(it.part)}: picture unreadable`); continue; }
    const r = mergeIntoLabel(before, it, { image: img.path, key: img.key, ...size });
    if (r.reason) { out.refused.push(r.reason); continue; }
    await store.write(r.label);
    out.entries.push({ key: img.key, before, after: r.label }); out.done.push(it.id); out.labeled.add(img.key);
  }
  return out;
}
const sameLabel = (a, b) => JSON.stringify(a && parseLabel(JSON.stringify(a))) === JSON.stringify(b && parseLabel(JSON.stringify(b)));
/** Undo a commit: every label it wrote back as it was (removed where there was none), then the pictures it copied in, only those. A
 *  label saved since the commit (the owner edited it) stays as it is, and so does its copied picture.
 *  batch: commitItems' {entries, added}; deps: {be: {remove}, store: {read, write, remove}}. -> {gone: keys left without a label,
 *  kept: keys edited since, removed: the copied pictures removed}. */
export async function undoItems(batch, { be, store }) {
  const gone = [], kept = [];
  for (const e of [...batch.entries].reverse()) {
    if (!sameLabel(await store.read(e.key), e.after)) { kept.push(e.key); continue; }
    if (e.before) await store.write(e.before); else { await store.remove(e.key); gone.push(e.key); }
  }
  const mine = new Set(batch.entries.filter((e) => kept.includes(e.key)).map((e) => e.after?.image)), removed = (batch.added || []).filter((p) => !mine.has(p));
  for (const p of removed) { try { await be.remove(p); } catch { /* already gone */ } }
  return { gone, kept: [...new Set(kept)], removed };
}
