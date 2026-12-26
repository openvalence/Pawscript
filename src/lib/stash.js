// stash.js -- library mode's Stash client (paw-tghb8): GraphQL through the shell (be.stashGraphql, which adds the key
// from Credential Manager and maps errors to codes), the scene cards of the Projects page, the "Stash path -> path on
// this PC" pairs and the guess of them on connect. Queries follow Stash v0.32.1's schema.

export const SCENES_PER_PAGE = 40;

// The "Sort by" choices: [key, label, Stash's sort field, direction]. Fields are those of SceneStore.getSceneSort
// (pkg/sqlite/scene.go, v0.32.1): created_at and rating are the scenes table's columns, duration the video file's, path
// folder + file name; random takes a seed (random_<n>, sql.go) so every page of one listing follows one order.
export const SORTS = [['added', 'Newest added', 'created_at', 'DESC'], ['title', 'Title', 'title', 'ASC'], ['duration', 'Duration', 'duration', 'DESC'], ['rating', 'Rating', 'rating', 'DESC'], ['path', 'Path', 'path', 'ASC'], ['random', 'Random', 'random', 'ASC']];
/** FindFilterType's sort and direction for a sort key (an unknown key is Newest added); seed: the number a Random order follows. */
export function sortArgs(key, seed = 1) {
  const [, , sort, direction] = SORTS.find((s) => s[0] === key) || SORTS[0];
  return { sort: sort === 'random' ? `random_${seed}` : sort, direction };
}
/** The breadcrumb after opening folder f (or clicking its crumb): f is added, or when it is in the trail already the trail ends at it; null: the top. */
export const trailTo = (trail, f) => (!f ? [] : trail.some((x) => x.id === f.id) ? trail.slice(0, trail.findIndex((x) => x.id === f.id) + 1) : [...trail, f]);

/** The Stash view's list: first(args) starts a listing from page 1 (a newer one replaces any still on its way); args (the search,
 *  filters, sort and folder as they were when the listing started) go to every load of it, so later pages never follow a change
 *  made since. more() loads the next page when the end of the list is in view: never while a page is on its way, never past the
 *  last or after an empty page. load(page, args) -> {cards, count}; set(state) gets {cards, count, page, ...what page 1 brought
 *  besides} or {error}; an error on a later page keeps the cards (+ error), and more() tries that page again. more() -> whether
 *  a page was asked for. */
export function scenePager(load, set) {
  let seq = 0, st = null, busy = false, ended = false, args = null;
  const run = async (page) => {
    const mine = ++seq, { error: _, ...base } = page > 1 ? st : {};
    busy = true;
    let out, empty = false;
    try { const r = await load(page, args); empty = !r.cards.length; out = { ...base, ...r, cards: [...(base.cards || []), ...r.cards], page }; } catch (e) { out = page > 1 ? { ...st, error: e?.message || String(e) } : { error: e?.message || String(e) }; }
    if (mine !== seq) return;   // a stale page sets nothing, not even `ended` (an empty answer to an old search stopped the new one's paging)
    busy = false; ended = empty;
    set(st = out);
  };
  return { first: (a) => { args = a; ended = false; return run(1); }, more: () => !busy && !ended && !!st?.cards && st.cards.length < st.count && (run(st.page + 1), true) };
}

const FILE = 'id path basename size fingerprints { type value } ... on VideoFile { duration scenes { id } }';
const SCAN = 'rescan scanGenerateCovers scanGeneratePreviews scanGenerateImagePreviews scanGenerateSprites scanGeneratePhashes scanGenerateImagePhashes scanGenerateThumbnails scanGenerateClipPreviews';

const slash = (p) => p.replace(/\\/g, '/');
const trim = (p) => slash(p).replace(/\/+$/, '');
/** `p` is `root` or inside it; ci: compare case-insensitively (this PC's side). */
const inside = (p, root, ci = false) => {
  const [a, b] = ci ? [p.toLowerCase(), root.toLowerCase()] : [p, root];
  return a === b || a.startsWith(b + '/');
};
// paw-4onkx: the fields of a scene the project page's details edit, and how a missing tag, performer or studio is found by name
// and created (Stash's tagger does the same)
const SCENE = 'id title details date rating100 studio { id name } performers { id name } tags { id name }';
// kind -> [find query, its list, create mutation, its input, the aliases field]
const NAMED = { tag: ['findTags', 'tags', 'tagCreate', 'TagCreateInput', 'aliases'], performer: ['findPerformers', 'performers', 'performerCreate', 'PerformerCreateInput', 'alias_list'], studio: ['findStudios', 'studios', 'studioCreate', 'StudioCreateInput', 'aliases'] };
const low = (x) => String(x ?? '').trim().toLowerCase();
const sameSet = (a, b) => { const x = new Set((a || []).map(low)), y = new Set((b || []).map(low)); return x.size === y.size && [...x].every((v) => y.has(v)); };
/** A library root without its trailing separator, but a drive root (C:\\) or the root of the disk (/) keeps its one. */
const rootPath = (p) => { const t = p.replace(/[\\/]+$/, ''); return !t || /^[A-Za-z]:$/.test(t) ? t + (p.match(/[\\/]/)?.[0] ?? '') : t; };
const winPath = (p) => /^[A-Za-z]:|\\/.test(p);   // a Windows path: its case does not matter
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// what is inside a Stash folder: a Stash on Windows writes its paths with backslashes, in any case
const rootRegex = (p) => (winPath(p) ? `^(?i:${trim(p).split('/').map(reEscape).join('[\\\\/]')})[\\\\/]` : `^${reEscape(trim(p))}/`);
const oshashOf = (f) => f?.fingerprints?.find((x) => x.type === 'oshash')?.value ?? null;
const fileOut = (f) => ({ id: f.id, path: f.path, basename: f.basename, size: Number(f.size), oshash: oshashOf(f), sceneIds: (f.scenes ?? []).map((s) => s.id) });

/** A scene as the Projects page shows it; its primary file is files[0]. */
export function sceneCard(scene, viewRoot) {
  const f = scene.files?.[0] ?? {}, root = viewRoot ? trim(viewRoot) : null;
  return {
    id: scene.id,
    title: scene.title || f.basename || `Scene ${scene.id}`,   // Stash keeps a scene whose file is gone
    basename: f.basename,
    size: f.size == null ? null : Number(f.size),
    durationMs: f.duration ? Math.round(f.duration * 1000) : null,
    oshash: oshashOf(f),
    fileId: f.id ?? null,
    stashPath: f.path ?? null,
    interactive: !!scene.interactive,
    hasPaw: !!root && (scene.files ?? []).some((x) => inside(slash(x.path), root)),
    thumbT: /[?&]t=(\d+)/.exec(scene.paths?.screenshot ?? '')?.[1] ?? '0',
    tags: scene.tags ?? [],
  };
}

export function stashClient(be, url) {
  const gql = (query, variables) => be.stashGraphql(url, query, variables);
  /** Files under a Stash folder (its path as Stash writes it); perPage -1 is all. */
  const filesUnder = async (root, perPage) => {
    const d = await gql(`query($file_filter: FileFilterType, $filter: FindFilterType) { findFiles(file_filter: $file_filter, filter: $filter) { files { ${FILE} } } }`,
      { file_filter: { path: { value: rootRegex(root), modifier: 'MATCHES_REGEX' } }, filter: { per_page: perPage } });
    return d.findFiles.files.map(fileOut);
  };
  /** The id of the tag, performer or studio of this name or alias (case ignored), created when Stash has none yet. */
  const idOf = async (kind, name) => {
    const [find, key, create, input, aliases] = NAMED[kind], n = low(name);
    const d = await gql(`query($filter: FindFilterType) { ${find}(filter: $filter) { ${key} { id name ${aliases} } } }`, { filter: { q: name, per_page: -1 } });
    const list = d[find][key], hit = list.find((x) => low(x.name) === n) || list.find((x) => (x[aliases] || []).some((a) => low(a) === n));
    return hit ? hit.id : (await gql(`mutation($input: ${input}!) { ${create}(input: $input) { id } }`, { input: { name } }))[create].id;
  };
  return {
    filesUnder,
    async version() { return (await gql('query { version { version } }')).version.version; },
    async config() {
      const c = (await gql(`query { configuration { general { stashes { path } deleteTrashPath } defaults { scan { ${SCAN} } } } }`)).configuration;
      return { roots: c.general.stashes.map((s) => s.path), trash: c.general.deleteTrashPath ?? '', defaults: c.defaults?.scan ?? {} };
    },
    /** One page of scenes, in the order of sortArgs(sort, seed). folderId: only scenes with a file directly in that Stash folder
     *  (FileFilterType.parent_folder, depth 0 is the folder alone). noPaw leaves out scenes holding a file under viewRoot (pawview's mount). */
    async scenes({ q = '', tagIds = [], interactive = false, noPaw = false, viewRoot = '', page = 1, sort = 'added', seed = 1, folderId = null } = {}) {
      const sf = {};
      if (folderId) sf.files_filter = { parent_folder: { value: [folderId], modifier: 'INCLUDES' } };
      if (tagIds.length) sf.tags = { value: tagIds, modifier: 'INCLUDES' };
      if (interactive) sf.interactive = true;
      if (noPaw && viewRoot) {
        // A path criterion can't say "no file under the view": a scene's original still matches a negated path. So the
        // scenes holding a Paw file are collected and left out by id. SceneFilterType.id is a single-value
        // IntCriterionInput, so it's an AND chain of NOT_EQUALS.
        // ponytail: one nesting level per Paw scene (SQLite's expression depth caps it near 1000); id ranges if it grows
        const ids = [...new Set((await filesUnder(viewRoot, -1)).flatMap((f) => f.sceneIds))];
        const chain = ids.reduceRight((and, id) => ({ id: { value: Number(id), modifier: 'NOT_EQUALS' }, ...(and && { AND: and }) }), null);
        if (chain) sf.AND = chain;
      }
      const d = await gql(`query($filter: FindFilterType, $scene_filter: SceneFilterType) { findScenes(filter: $filter, scene_filter: $scene_filter) { count scenes { id title interactive paths { screenshot } tags { id name } files { ${FILE} } } } }`,
        { filter: { ...(q && { q }), page, per_page: SCENES_PER_PAGE, ...sortArgs(sort, seed) }, scene_filter: sf });
      return { count: d.findScenes.count, scenes: d.findScenes.scenes.map((s) => sceneCard(s, viewRoot)) };
    },
    /** Folders as tiles [{id, name, path}]: parentId null is the library roots (config order, named by their path), else the
     *  folders directly inside that one (Query.findFolders, FolderFilterType.parent_folder / path; by path). */
    async folders(parentId = null) {
      const roots = parentId ? null : (await this.config()).roots.map(rootPath);
      if (roots && !roots.length) return [];
      // a root is matched whole by a regex (EQUALS is a LIKE: its _ and % are wildcards), without regard to case on a Windows-style path
      const ff = roots ? { path: { value: '^(?:' + roots.map((r) => (winPath(r) ? `(?i:${reEscape(r)})` : reEscape(r))).join('|') + ')$', modifier: 'MATCHES_REGEX' } } : { parent_folder: { value: [parentId], modifier: 'INCLUDES' } };
      const d = await gql('query($folder_filter: FolderFilterType, $filter: FindFilterType) { findFolders(folder_filter: $folder_filter, filter: $filter) { folders { id path basename } } }',
        { folder_filter: ff, filter: { per_page: -1, sort: 'path', direction: 'ASC' } });
      const out = d.findFolders.folders.map((f) => ({ id: f.id, path: f.path, name: roots ? f.path : f.basename }));
      const at = (p) => roots.findIndex((r) => (winPath(r) ? r.toLowerCase() === rootPath(p).toLowerCase() : r === rootPath(p)));
      return roots ? out.sort((a, b) => at(a.path) - at(b.path)) : out;
    },
    /** Tags by name; perPage -1 is all of them. */
    async tags(q = '', perPage = 50) {
      const d = await gql('query($filter: FindFilterType) { findTags(filter: $filter) { tags { id name } } }', { filter: { ...(q && { q }), per_page: perPage, sort: 'name', direction: 'ASC' } });
      return d.findTags.tags;
    },
    /** Every file with this oshash: {id, path, basename, size, oshash, sceneIds}. */
    async filesByOshash(oshash) {
      const d = await gql(`query($file_filter: FileFilterType, $filter: FindFilterType) { findFiles(file_filter: $file_filter, filter: $filter) { files { ${FILE} } } }`,
        { file_filter: { hashes: [{ type: 'oshash', value: oshash }] }, filter: { per_page: -1 } });
      return d.findFiles.files.map(fileOut);
    },
    /** Starts a scan of these Stash paths with the owner's scan defaults -> the job id. */
    async scan(paths, defaults = {}) {
      return (await gql('mutation($input: ScanMetadataInput!) { metadataScan(input: $input) }', { input: { ...defaults, paths } })).metadataScan;
    },
    /** {id, status, progress, error}, or null once Stash has forgotten the job. */
    async job(id) { return (await gql('query($input: FindJobInput!) { findJob(input: $input) { id status progress error } }', { input: { id } })).findJob; },
    /** A scene's details: {id, title, details, date, rating100, studio (a name, '' for none), performers, tags (names), refs
     *  (kind -> its {id, name} pairs: saveScene reuses them)}, null if gone. */
    async scene(id) {
      const s = (await gql(`query($id: ID) { findScene(id: $id) { ${SCENE} } }`, { id: String(id) })).findScene;
      return s && { id: s.id, title: s.title ?? '', details: s.details ?? '', date: s.date ?? '', rating100: s.rating100 ?? null, studio: s.studio?.name ?? '',
        performers: (s.performers ?? []).map((x) => x.name), tags: (s.tags ?? []).map((x) => x.name),
        refs: { studio: s.studio ? [s.studio] : [], performer: s.performers ?? [], tag: s.tags ?? [] } };
    },
    /** Save a scene's details: f in scene()'s shape, against the scene as scene() read it. Only the fields that differ from it
     *  go into the update (a field f leaves undefined is not touched); a name the scene has keeps its id, a new one is looked up
     *  (name or alias) and created only when Stash has none. Every name is resolved before the one sceneUpdate, so a failed
     *  lookup or create leaves the scene as it was. -> the update sent, null when nothing differed. */
    async saveScene(scene, f) {
      const has = (k) => f[k] !== undefined, idFor = async (kind, name) => scene.refs?.[kind]?.find((x) => low(x.name) === low(name))?.id ?? (await idOf(kind, name));
      const input = {};
      for (const [k, out] of [['title', 'title'], ['details', 'details'], ['date', 'date']]) if (has(k) && String(f[k] ?? '').trim() !== String(scene[k] ?? '').trim()) input[out] = String(f[k] ?? '').trim() || null;
      if (has('rating100') && (f.rating100 ?? null) !== (scene.rating100 ?? null)) input.rating100 = f.rating100 ?? null;
      if (has('studio') && low(f.studio) !== low(scene.studio)) input.studio_id = String(f.studio ?? '').trim() ? await idFor('studio', String(f.studio).trim()) : null;
      for (const [k, kind, out] of [['performers', 'performer', 'performer_ids'], ['tags', 'tag', 'tag_ids']]) {
        if (!has(k) || sameSet(f[k], scene[k])) continue;
        input[out] = [];
        for (const n of f[k] || []) input[out].push(await idFor(kind, n));
      }
      if (!Object.keys(input).length) return null;
      await gql('mutation($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }', { input: { id: String(scene.id), ...input } });
      return { id: String(scene.id), ...input };
    },
    async setPrimary(sceneId, fileId) { await gql('mutation($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }', { input: { id: sceneId, primary_file_id: fileId } }); },
    async deleteFiles(ids) { await gql('mutation($ids: [ID!]!) { deleteFiles(ids: $ids) }', { ids }); },
    /** Stash's delete trash path; only that field, never `stashes` (it would replace the library list). */
    async setTrash(path) { await gql('mutation($input: ConfigGeneralInput!) { configureGeneral(input: $input) { deleteTrashPath } }', { input: { deleteTrashPath: path } }); },
  };
}

/** Both sides filled in; a row he added and hasn't filled yet maps nothing (an empty side would hold every path). */
export const fullPair = (p) => !!(p.stash.trim() && p.local.trim());
/** The Stash library that is pawview's mount (a root under /pawview, e.g. /pawview/Paw), or '' when Stash has none. */
export const pawViewRoot = (roots = []) => roots.find((r) => /^\/pawview(\/|$)/i.test(String(r).trim()))?.trim() ?? '';

/** Longest pair whose `from` side holds `p`, with that prefix swapped for its `to` side. */
function swap(pairs, p, from, to, ci) {
  if (!p) return null;   // a scene without a file
  const path = slash(p);
  let best = null;
  for (const pair of pairs) {
    if (!fullPair(pair)) continue;
    const root = trim(pair[from]);
    if (inside(path, root, ci || winPath(pair[from])) && (!best || root.length > trim(best[from]).length)) best = pair;
  }
  return best && trim(best[to]) + path.slice(trim(best[from]).length);
}

/** A Stash path on this PC through the pairs, or null. */
export const mapPath = (pairs, stashPath) => swap(pairs, stashPath, 'stash', 'local', false);
/** A path on this PC as Stash sees it, or null. */
export const toStashPath = (pairs, localPath) => swap(pairs, localPath, 'local', 'stash', true);

/** Pairs guessed from Stash's library roots: one file of each root is looked for on every drive, its leading folders
 *  swapped for the drive; the first place with Stash's size for it makes the pair. A root with no hit gets none. */
export async function guessMappings(be, client) {
  const { roots } = await client.config();
  const drives = [];
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (await be.exists(`${c}:/`).catch(() => false)) drives.push(`${c}:`);
  const out = [];
  for (const root of roots) {
    const [f] = await client.filesUnder(root, 1);
    if (!f) continue;
    const segs = slash(f.path).split('/').filter(Boolean), rootSegs = trim(root).split('/').filter(Boolean);
    found: for (const d of drives) {
      for (let k = 0; k <= rootSegs.length; k++) {
        const s = await be.stat([d, ...segs.slice(k)].join('/')).catch(() => null);
        if (s?.is_file && s.size === f.size) { out.push({ stash: root, local: k < rootSegs.length ? [d, ...rootSegs.slice(k)].join('/') : `${d}/` }); break found; }
      }
    }
  }
  return out;
}
