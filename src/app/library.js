// library.js -- the Projects page's library (paw-01iz): folders, folders linked to a folder on disk, and tags. Pure, so
// node can test it (test/app-library.test.mjs); ProjectPage.svelte shows it.
//
// Kept in the 'library' setting (settings.json in the app data folder, beside 'recent'), never in a .pawproj: it is how
// the owner sorts their library, not part of a script. {folders: [{id, name, dir?}], items: [{path, folder, tags, ...card
// facts}]}. An item is a project (or a video, a funscript) that is in a folder or has a tag; it keeps the card's facts
// (video, thumbnail, summary, last opened) so it still shows after it falls off the recent list. A missing or corrupt
// value reads as an empty library.

import { pathKey, cardName } from './home.js';
import { VIDEO_EXT } from './project-logic.js';

const stemKey = (name) => name.replace(/\.[^.]+$/, '').toLowerCase();
const VIDEO_RE = new RegExp(`\\.(${VIDEO_EXT.join('|')})$`, 'i');
// the card facts an item keeps, each with its type: anything else in a stored item is dropped on read
const FACTS = { path: 'string', kind: 'string', video: 'string', summary: 'object', thumb: 'string', thumbKey: 'string', openedAt: 'number' };
const MAX_TAGS = 50;
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byName = (a, b) => names.compare(a.name, b.name);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** A tag as stored: trimmed, inner spaces collapsed, at most 40 characters ('' = none). */
export const cleanTag = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
/** What was typed as tags: commas separate them, as in the panel's Tags field. */
export const typedTags = (s) => String(s ?? '').split(',').map(cleanTag).filter(Boolean);
const uniqueTags = (tags) => (Array.isArray(tags) ? tags : []).map(cleanTag).filter((t, i, a) => t && a.findIndex((x) => same(x, t)) === i);
const cleanTags = (tags) => uniqueTags(tags).slice(0, MAX_TAGS);

/** The library from the stored value; anything that does not fit is dropped, never thrown. */
export function readLibrary(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const fids = new Set();   // a duplicate id (a hand edit, a merge) would break the page's keyed folder list: the first one stays
  const folders = (Array.isArray(r.folders) ? r.folders : []).filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string' && !fids.has(f.id) && fids.add(f.id))
    .map((f) => ({ id: f.id, name: f.name, ...(typeof f.dir === 'string' && f.dir ? { dir: f.dir } : {}) }));
  const ids = new Set(folders.map((f) => f.id)), seen = new Set(), items = [];
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!it || typeof it.path !== 'string' || seen.has(pathKey(it.path))) continue;
    const folder = ids.has(it.folder) ? it.folder : null, tags = cleanTags(it.tags);
    if (!folder && !tags.length) continue;
    seen.add(pathKey(it.path));
    items.push({ ...facts(it), folder, tags });
  }
  return { folders, items };
}

const newId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const addFolder = (lib, { id = newId(), name = '', dir = null } = {}) =>
  ({ ...lib, folders: [...lib.folders, { id, name: String(name).trim() || 'New folder', ...(dir ? { dir } : {}) }] });
/** A folder on the disk as a linked one, named after it: {lib, id}; the one that links it already when there is one. */
export function addDir(lib, dir) {
  const has = lib.folders.find((f) => f.dir && pathKey(f.dir) === pathKey(dir));
  if (has) return { lib, id: has.id };
  const next = addFolder(lib, { name: dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dir, dir });
  return { lib: next, id: next.folders.at(-1).id };
}
export const renameFolder = (lib, id, name) => (String(name ?? '').trim() ? { ...lib, folders: lib.folders.map((f) => (f.id === id ? { ...f, name: String(name).trim() } : f)) } : lib);
/** Link a folder to a folder on disk (dir), or unlink it (null). */
export const linkFolder = (lib, id, dir) => ({ ...lib, folders: lib.folders.map((f) => { if (f.id !== id) return f; const { dir: _, ...rest } = f; return dir ? { ...rest, dir } : rest; }) });
/** Delete a folder: its projects go back to no folder (never a file touched). */
export const deleteFolder = (lib, id) => ({
  folders: lib.folders.filter((f) => f.id !== id),
  items: lib.items.map((i) => (i.folder === id ? { ...i, folder: null } : i)).filter((i) => i.folder || i.tags.length),
});

const itemOf = (lib, path) => lib.items.find((i) => pathKey(i.path) === pathKey(path));
const facts = (c) => Object.fromEntries(Object.entries(FACTS).filter(([k, t]) => c[k] != null && typeof c[k] === t).map(([k]) => [k, c[k]]));
/** Set a card's item (patch: prev item -> its changes), its facts copied from the card; an item with no folder and no tag is dropped. */
function upsert(lib, c, patch) {
  const prev = itemOf(lib, c.path), base = prev || { folder: null, tags: [] };
  const next = { ...base, ...facts(c), ...patch(base) };
  const items = lib.items.filter((i) => i !== prev);
  if (next.folder || next.tags.length) items.push(next);
  return { ...lib, items };
}
/** Move a card into a folder (one folder at most; null or an unknown id = none). */
export const moveTo = (lib, c, folder) => upsert(lib, c, () => ({ folder: lib.folders.some((f) => f.id === folder) ? folder : null }));
export function addTag(lib, c, tag) {
  const t = cleanTag(tag);
  return t ? upsert(lib, c, (p) => ({ tags: p.tags.some((x) => same(x, t)) ? p.tags : [...p.tags, t] })) : lib;
}
export const removeTag = (lib, c, tag) => upsert(lib, c, (p) => ({ tags: p.tags.filter((x) => !same(x, tag)) }));
/** A recent entry was written (open, save, a new still): refresh its item's facts. Not in the library, or nothing changed: the same lib back. */
export function touchItem(lib, entry) {
  const prev = entry?.path ? itemOf(lib, entry.path) : null, f = prev ? facts(entry) : null;
  if (!prev || Object.keys(f).every((k) => JSON.stringify(prev[k]) === JSON.stringify(f[k]))) return lib;
  return upsert(lib, entry, () => ({}));
}
/** The project moved (Save As, a video's project placed beside it): its folder and tags follow it to `to`. Not filed: the same lib. */
export function moveItem(lib, from, to) {
  const prev = from ? itemOf(lib, from) : null;
  if (!prev || !to || pathKey(from) === pathKey(to)) return lib;
  return { ...lib, items: [...lib.items.filter((i) => i !== prev && pathKey(i.path) !== pathKey(to)), { ...prev, path: to }] };
}
/** Drop an item (a card whose file is gone): its folder and tags are forgotten, no file is touched. */
export const forgetItem = (lib, path) => ({ ...lib, items: lib.items.filter((i) => pathKey(i.path) !== pathKey(path)) });

/** A stored item as a card (home.js homeCards' shape). */
export const itemCard = (i) => ({ key: pathKey(i.path), path: i.path, kind: i.kind || 'project', name: cardName(i.summary, i.video || i.path), video: i.video || null,
  openedAt: i.openedAt || 0, pinned: false, missing: false, summary: i.summary || null, thumb: i.thumb || null, thumbKey: i.thumbKey || null, autosave: null, unsaved: false });

/**
 * A linked folder's videos, its subfolders' too (listing: sources.js listTree). A video with a project shows that project: one the app
 * knows (known: cards, matched by their video) or the .pawproj of the same name beside it; a video the app opened before
 * shows its recent card; any other is a plain video (opening it starts a project, as opening a video does). By name.
 */
export function linkedCards(listing, known = []) {
  const files = (listing || []).filter((e) => e && !e.is_dir && typeof e.path === 'string');
  known = [...known].reverse();   // of two cards for one video or path the first one counts (a recent card before its stored item): a Map keeps the last
  const byVideo = new Map(known.filter((c) => c.kind === 'project' && c.video).map((c) => [pathKey(c.video), c]));
  const byPath = new Map(known.filter((c) => c.path).map((c) => [pathKey(c.path), c]));
  const projByStem = new Map(files.filter((e) => /\.pawproj$/i.test(e.name)).map((e) => [stemKey(pathKey(e.path)), e.path]));
  return files.filter((e) => VIDEO_RE.test(e.name)).map((e) => {
    const k = pathKey(e.path), pp = projByStem.get(stemKey(k));
    const hit = byVideo.get(k) || (pp && byPath.get(pathKey(pp))) || byPath.get(k);
    if (hit) return hit;
    if (pp) return { ...itemCard({ path: pp, kind: 'project', video: e.path }) };
    return { ...itemCard({ path: e.path, kind: 'video', video: e.path }), plain: true };
  }).sort(byName);
}

/**
 * The cards of a view, each with its {folder, tags}: 'recent' (the recent cards, their order), 'all' (recent + every item,
 * by name), 'todo' (all of these and the linked folders' videos, by what to go on with), 'lib' (library: sources.js libraryCards, a recent card standing in for its own, by name) or a folder id (its
 * items, plus its disk folder's videos when linked: listing). cards: home.js homeCards().
 */
export function viewCards(view, { cards = [], lib, listing = null, library = [], branch = false }) {
  const filed = new Map(lib.items.map((i) => [pathKey(i.path), i]));
  const deco = (c) => { const i = c.path ? filed.get(pathKey(c.path)) : null; return { ...c, folder: i?.folder ?? null, tags: i?.tags ?? [] }; };
  if (view === 'recent') return cards.map(deco);
  const live = new Map(cards.filter((c) => c.path).map((c) => [pathKey(c.path), c]));
  if (view === 'lib') return library.map((c) => ({ ...(live.get(c.key) || c), badges: c.badges, lib: c.lib })).map(deco).sort(byName);
  const all = view === 'all' || view === 'todo';
  const items = (all ? lib.items : branch ? [] : lib.items.filter((i) => i.folder === view)).map((i) => live.get(pathKey(i.path)) || itemCard(i));
  const extra = [...(all ? cards : []), ...(listing ? linkedCards(listing, [...cards, ...lib.items.map(itemCard)]) : [])];
  const out = new Map();
  for (const c of [...extra, ...items, ...(view === 'todo' ? library : [])]) if (!out.has(c.key)) out.set(c.key, c);
  return [...out.values()].map(deco).sort(view === 'todo' ? byNext : byName);
}
/** To do's order: unsaved work, then as last opened, then the videos nothing was made for yet. */
const byNext = (a, b) => !!b.unsaved - !!a.unsaved || !!a.plain - !!b.plain || (b.openedAt || 0) - (a.openedAt || 0) || byName(a, b);

/** The subfolders of a linked folder that hold videos (listing: sources.js listTree of dir): the root node, with by: pathKey -> node. A node is
 *  {key, dir, name, n, kids, up}; n counts the videos in it and in the folders below. */
export function folderTree(listing, dir) {
  const root = { key: pathKey(dir).replace(/\/+$/, ''), dir, name: '', n: 0, kids: [], up: null, by: new Map() }, per = new Map();
  for (const e of listing || []) if (!e.is_dir && VIDEO_RE.test(e.name)) { const d = e.path.slice(0, -(e.name.length + 1)); per.set(d, (per.get(d) || 0) + 1); }
  const node = (d) => {
    const key = pathKey(d);
    if (!key.startsWith(root.key + '/')) return root;
    if (!root.by.has(key)) {
      const at = d.search(/[\\/][^\\/]*$/), up = node(d.slice(0, at)), x = { key, dir: d, name: d.slice(at + 1), n: 0, kids: [], up };
      up.kids.push(x);
      root.by.set(key, x);
    }
    return root.by.get(key);
  };
  for (const [d, n] of per) for (let x = node(d); x; x = x.up) x.n += n;
  for (const x of [root, ...root.by.values()]) x.kids.sort(byName);
  return root;
}
/** The rows of a tree whose folders are open(key): [{node, depth}]. */
export const treeRows = (node, open, depth = 0) => node.kids.flatMap((x) => [{ node: x, depth }, ...(open(x.key) ? treeRows(x, open, depth + 1) : [])]);

/** The sort control's "Sort by" choices: [key, label]. */
export const CARD_SORTS = [['title', 'Title'], ['opened', 'Last opened'], ['duration', 'Duration'], ['status', 'Status'], ['creator', 'Creator'], ['folder', 'Folder']];
const RANK = { wip: 0, draft: 1, final: 2 };
// key -> [a card's value (null = it has none), its own direction: 1 low first, -1 high first]; title sorts by the name
const SORT_BY = { opened: [(c) => c.openedAt || null, -1], duration: [(c) => c.summary?.durationMs ?? c.durationMs ?? null, -1], status: [(c) => RANK[c.status] ?? null, 1],
  creator: [(c) => c.summary?.details?.creator || null, 1], folder: [(c) => (c.video || c.path || '').replace(/[\\/][^\\/]*$/, '') || null, 1] };
/** +1 when this order runs low to high (A to Z, oldest, shortest, WIP first), -1 the other way. */
export const sortDir = (by, reverse) => (SORT_BY[by]?.[1] ?? 1) * (reverse ? -1 : 1);
/** The cards by what they show: the title (name), last opened (newest first), duration (longest first), status (WIP, Draft,
 *  Final), creator or folder; reverse turns it around. A card without the value goes last either way; ties go by title. */
export function sortCards(cards, by = 'title', reverse = false) {
  const value = SORT_BY[by]?.[0], d = sortDir(by, reverse);
  if (!value) return [...cards].sort((a, b) => d * byName(a, b));
  return [...cards].sort((a, b) => {
    const x = value(a), y = value(b);
    return x == null || y == null ? (x == null) - (y == null) || byName(a, b) : d * (typeof x === 'string' ? names.compare(x, y) : x - y) || byName(a, b);
  });
}

/** Every tag of a card: the page's own and its project's. */
export const cardTags = (c) => [...(c.tags || []), ...(c.summary?.details?.tags || [])];
/** What a status chip picks a card by: its status, 'new' for a video without a project, 'none' for a project without a status. */
export const statusKey = (c) => (c.plain ? 'new' : c.status || 'none');
const words = new WeakMap();   // card -> everything it is found by. A card is a new object whenever what is known of it changes
function wordsOf(c, { base = '', folders = [] }) {
  let w = words.get(c);
  if (w == null) {
    // its folder below the linked one (base), else the last two: the whole path would find every card by the disk's own folders
    const path = pathKey(c.video || c.path || ''), cut = path.lastIndexOf('/') + 1, dir = path.slice(0, cut), top = base ? pathKey(base) : '', d = c.summary?.details || {};
    w = [c.name, path.slice(cut), top && dir.startsWith(top) ? dir.slice(top.length) : dir.split('/').slice(-3).join('/'), folders.find((f) => f.id === c.folder)?.name, d.title, d.creator, ...(d.performers || []), ...cardTags(c), c.status]
      .filter(Boolean).join('\n').toLowerCase();
    words.set(c, w);
  }
  return w;
}
/** Cards matching the search, carrying every picked tag and (paw-4onkx) one of the picked statuses (statusKey). Each word of the search has to be somewhere in the
 *  title, file name, tags, creator, performers, status or folder (paw-sazt9). base: the linked folder that is listed; folders: the page's own. */
export function filterCards(cards, { q = '', tags = [], status = [], base = '', folders = [] } = {}) {
  const need = q.toLowerCase().split(/\s+/).filter(Boolean), at = { base, folders };
  return cards.filter((c) => tags.every((t) => cardTags(c).some((x) => same(x, t))) && (!status.length || status.includes(statusKey(c)))
    && (!need.length || need.every((s) => wordsOf(c, at).includes(s))));
}
/** The tags on these cards, once each, by name. */
export const tagsOf = (cards) => uniqueTags(cards.flatMap((c) => c.tags || [])).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
