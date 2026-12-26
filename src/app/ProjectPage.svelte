<script module>
  // card key -> the panel's unsaved details (LibraryPanel): the module's, so a card opened and the page shown again brings
  // them back; gone when the window closes
  const drafts = new Map();
  // paw-j5tlo: what the page held when it was last left (a tab switch unmounts it): the row, the search, the chips, the selected
  // card, the place in the list and the Stash filters come back as they were, and what was read of the disk is shown at once
  const kept = {};
  // a folder dropped on the window (App.svelte): it is linked, and the page shows it
  let asked = $state(null);
  export function linkDirs(app, dirs) {
    let lib = readLibrary(app.settings.get('library')), id = null;
    for (const dir of dirs) ({ lib, id } = addDir(lib, dir));
    app.settings.set('library', lib);
    asked = id;
  }
</script>

<script>
  // The project page (paw-xn04, paw-01iz): folders on the left (Recent, All projects, the owner's own folders, some linked
  // to a folder on disk), the picked one's projects on the right as cards (a still, the video, its folder, duration, last
  // opened, how far along it is, its tags, the funscript beside it and who wrote it), unsaved autosaves included as their
  // own cards until saved or discarded. paw-tghb8: a Library row (library mode's projects, sources.js) and Add folder…
  // (a folder linked to disk in one step), whose videos carry badges: has a script, in the library, published. A Stash row
  // once Stash is set up: its scenes searched and filtered by Stash, opened through stash-open.js. Self-contained: props {app, dropping}, opens only through
  // app.tabs.open (app.project.openPaths; the open document's card only switches to its tab, paw-shgb). Models: home.js
  // (cards), library.js (folders, tags, the 'library' setting). paw-4onkx: a row can be pinned as the start page (setting
  // 'projects.start', sources.js startView); each card shows its status (the commit dialog's WIP / Draft / Final), with chips
  // filtering by it; a click selects a card (a double-click or Enter opens it) and LibraryPanel.svelte shows it on the right.
  import { untrack, tick } from 'svelte';
  import { tooltip } from '../ui/kit/tooltip.js';
  import { showContextMenu } from '../ui/kit/contextmenu.js';
  import Button from '../ui/kit/Button.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import glyph from '../assets/brand/pawscript-glyph.svg?raw';
  import Chip from '../ui/kit/Chip.svelte';
  import ComboBox from '../ui/kit/ComboBox.svelte';
  import Select from '../ui/kit/Select.svelte';
  import VirtualList from '../ui/kit/VirtualList.svelte';
  import Dither from '../ui/kit/Dither.svelte';
  import Popover from '../ui/kit/Popover.svelte';
  import SegmentedControl from '../ui/kit/SegmentedControl.svelte';
  import Slider from '../ui/kit/Slider.svelte';
  import TextField from '../ui/kit/TextField.svelte';
  import { fmtKeys } from './keymap.js';
  import { homeCards, ago, summarize, pathKey, cardEvent, cardName, slimDetails } from './home.js';
  import { fmtDuration } from '../lib/time-format.js';
  import { libraryFacts } from './library-facts.js';
  import { readLibrary, addFolder, addDir, renameFolder, linkFolder, deleteFolder, moveTo, addTag, typedTags, removeTag, moveItem, forgetItem, viewCards, filterCards, cardTags, statusKey, folderTree, treeRows, tagsOf, CARD_SORTS, sortCards, sortDir } from './library.js';
  import { parseAutosave, appDocFrom, revealLabel, VIDEO_EXT } from './project-logic.js';
  import { fmtBytes } from './pack.js';
  import { freeMedia } from './remove-original.js';
  import { DISK_JOBS, libraryCards, listTree, stashCard, startView } from './sources.js';
  import { STATUSES } from './project-history.js';
  import LibraryCard from './LibraryCard.svelte';
  import LibraryPanel from './LibraryPanel.svelte';
  import LibraryMany from './LibraryMany.svelte';
  import { changeStatus, eachCard, editable, projects, report, shared, videos } from './library-bulk.js';
  import { selectRows } from '../ui/kit/data.js';
  import { listLibrary, isLibraryPath } from './library-store.js';
  import { stashClient, scenePager, trailTo, SORTS } from '../lib/stash.js';
  import { openStashScene, sceneOpen } from './stash-open.js';
  import { openSettingsAt } from '../features/settings/commands.js';
  import FirstSteps from '../features/onboard/FirstSteps.svelte';

  let { app, dropping = false } = $props();
  const be = $derived(app.backend);
  const k = (id) => fmtKeys(app.commands.keysFor(id)[0] || '');
  const stem = (p) => String(p).replace(/\.[^.\\/]+$/, '');
  const fileName = (p) => String(p).split(/[\\/]/).pop();
  const yes = (p) => Promise.resolve(p).catch(() => null);

  // ---- unsaved autosaves: each snapshot read once per (id, time) for its video and summary ----
  const memo = new Map();
  let autosaves = $state([]);
  async function loadAutosaves() {
    if (typeof be.autosaveList !== 'function') return;
    const list = ((await yes(be.autosaveList())) || []).filter((c) => c.unsaved_work && c.snapshots?.length);
    const out = [];
    for (const c of list) {
      const key = c.id + ':' + c.updated_ms;
      let m = memo.get(key);
      if (!m) {
        try {
          const s = parseAutosave(await be.readText(c.snapshots[0].path)), d = appDocFrom(s.pd, { path: c.project_path || null, base: s.base });
          m = { base: s.base || null, video: d.media?.path || null, summary: summarize(d) };
        } catch { m = { base: null, video: null, summary: null }; }
        memo.set(key, m);
      }
      out.push({ ...c, ...m });
    }
    autosaves = out;
  }

  const recent = $derived(app.project?.recent || []);
  const cards = $derived(homeCards(recent, autosaves));
  $effect(() => { void recent; loadAutosaves(); });

  // ---- the library: folders, linked folders, tags (library.js, the 'library' setting) ----
  const lib = $derived(readLibrary(app.settings.get('library')));
  const setLib = (next) => app.settings.set('library', next);
  // 'todo' | 'recent' | 'all' | 'lib' | 'stash' | a folder id: the pinned row first (paw-4onkx), Recent when it is gone (the effect below)
  const pin = $derived(app.settings.get('projects.start') || '');
  let view = $state(untrack(() => kept.view ?? pin) || 'recent');
  const folder = $derived(lib.folders.find((f) => f.id === view) || null);
  // its folder was deleted, Stash was cleared: Recent (once the library folder is known: the Library and Stash rows need it)
  $effect(() => { if (rootRead && view !== startView(view, lib, { root: libRoot, stash: !!(stashUrl && libRoot) })) view = 'recent'; });
  const pinItem = (id) => ({ label: pin === id ? 'Unpin as start page' : 'Pin as start page', icon: 'pin', tip: pin === id ? 'Stop opening the page on this row' : 'Open the page on this row', run: () => app.settings.set('projects.start', pin === id ? '' : id) });
  // the linked folders on the disk, each read when it is picked (and when the window comes back), never watched. To do reads them all, one after the other
  let trees = $state.raw(kept.trees ?? {}), listSeq = 0;   // a folder's dir -> {dir, entries} | {dir, missing: true}
  const listing = $derived((folder?.dir && trees[folder.dir]) || null);
  const dirs = $derived(view === 'todo' ? [...new Set(lib.folders.map((f) => f.dir).filter(Boolean))] : folder?.dir ? [folder.dir] : []);
  async function readTree(dir, live = () => true) {
    let out;
    try { out = { dir, entries: await listTree(be, dir, live) }; } catch { out = { dir, missing: true }; }
    // the same listing again (a focus, a second click): kept as it is, so the cards are not rebuilt
    const sig = (l) => l && (l.missing ? 'missing' : l.entries.map((e) => `${e.path}|${e.size}|${e.mtime_ms}`).join('|'));
    if (live() && sig(out) !== sig(trees[dir])) trees = { ...trees, [dir]: out };
  }
  async function readListing() {
    const seq = ++listSeq, live = () => seq === listSeq;
    for (const dir of dirs) if (live()) await readTree(dir, live);
  }
  $effect(() => { void dirs.join('|'); untrack(readListing); });
  // its subfolders with videos: the open rows under it, the one that is picked (branch, a pathKey)
  const made = new WeakMap();   // a listing -> its tree
  const treeOf = (l) => { if (!l?.entries) return null; if (!made.has(l)) made.set(l, folderTree(l.entries, l.dir)); return made.get(l); };
  let branch = $state(kept.branch ?? ''), openDirs = $state.raw(kept.openDirs ?? new Set());   // openDirs: folder ids and 'id|branch'
  const node = $derived((branch && treeOf(listing)?.by.get(branch)) || null);
  const inBranch = (entries) => (node ? entries.filter((e) => pathKey(e.path).startsWith(node.key + '/')) : entries);
  const above = (x) => (x.up?.up ? [...above(x.up), x.up] : []);   // the folders between the linked one and x
  function fold(f, key = '') {
    const id = key ? f.id + '|' + key : f.id, next = new Set(openDirs);
    if (!next.delete(id)) next.add(id);
    openDirs = next;
    if (!trees[f.dir]) readTree(f.dir);
  }
  // reading a view again: a second click on its row, or Refresh in its menu
  function refresh() { readListing().then(tick).then(() => { facts.look(); resort++; }); readLib(); seed = roll(); readStash(); }
  const top = () => { list?.setScroll(0); kept.y = 0; };
  // one rule: a row change clears every filter (a search or a chip set in one view must not quietly narrow the next)
  function pick(id, sub = '') {
    if (id === view && sub === branch) refresh(); else { picked = []; pickedStatus = []; q = ''; top(); }
    if (id !== view && lib.folders.find((f) => f.id === id)?.dir) openDirs = new Set([...openDirs, id]);   // a linked folder shows its subfolders
    view = id; branch = sub; one(null);
  }

  $effect(() => { if (asked && lib.folders.some((f) => f.id === asked)) untrack(() => { const id = asked; asked = null; if (id !== view) pick(id); }); });

  // ---- library mode (paw-tghb8): the library root from the shell (none: an older shell, no Library row), its projects
  // read when the Library or Stash view is picked, and the badges of a linked folder's videos ----
  let libRoot = $state(null), rootRead = $state(false);
  let pathsAsked = null;
  const appPaths = () => (pathsAsked ??= yes(be.appPaths?.()));   // the shell's folders, asked once
  $effect(() => { appPaths().then((p) => { libRoot = p?.library || null; rootRead = true; }); });
  let library = $state.raw(kept.library ?? null), libSeq = 0;   // {cards} | {error} | null
  async function readLib() {
    const seq = ++libSeq;
    if (!['lib', 'stash', 'todo'].includes(view) || !libRoot) return;   // the Stash view marks the scenes already in it
    let out;
    try { out = { cards: libraryCards(await listLibrary(be, libRoot)) }; } catch (e) { out = { error: e?.message || String(e) }; }
    if (seq === libSeq) library = out;
  }
  $effect(() => { void view; void libRoot; untrack(readLib); });
  const sourceBadges = (c) => (c.badges || (folder?.dir || view === 'todo' ? c.o?.badges : null) || []).map((b) => ({ ...b, tip: badgeTip(b.text, c) }));

  // ---- Stash (paw-tghb8): its scenes, searched, filtered and sorted by Stash itself (lib/stash.js), a page at a time as the end of
  // the list scrolls into view (scenePager); a card opens through stash-open.js and never goes through the disk pass below.
  // By folder: Stash's folders as tiles, then the scenes directly in the open one ----
  const stashUrl = $derived(app.settings.get('stash.url') || '');
  const viewRoot = $derived(app.settings.get('paw.viewPath') || '');
  const client = $derived(stashUrl ? stashClient(be, stashUrl) : null);
  let stash = $state(null);   // {cards, count, page, folders} | {error} | null
  let stashTag = $state(kept.stashTag ?? ''), hasScript = $state(kept.hasScript ?? false), noPaw = $state(kept.noPaw ?? false), stashTags = $state([]);
  const stashSort = $derived(app.settings.get('stash.sort') || 'added');
  let byFolder = $state(kept.byFolder ?? false), trail = $state(kept.trail ?? []);   // trail: the open folders, outermost first (stash.js trailTo)
  const here = $derived(byFolder ? trail.at(-1) || null : null);
  const roll = () => 1 + Math.floor(Math.random() * 1e9);
  let seed = roll();   // a Random order's seed: one listing, one order across its pages
  // everything a listing asks Stash, read when the search, a filter, the sort or the folder changes: the pages that follow ask the same
  const stashArgs = () => ({ q: q.trim(), tagIds: stashTag ? [stashTag] : [], interactive: hasScript, noPaw: noPaw && !!viewRoot, viewRoot, sort: stashSort, seed, byFolder, folderId: here?.id ?? null });
  const pager = scenePager(async (page, a) => {
    // by folder, the top is the folders alone
    const r = a.byFolder && !a.folderId ? { count: 0, scenes: [] } : await client.scenes({ ...a, page });
    return { cards: r.scenes.map(stashCard), count: r.count, ...(page === 1 && { folders: a.byFolder ? await client.folders(a.folderId) : [] }) };
  }, (x) => { stash = x; });
  const readStash = (a = stashArgs()) => { if (view === 'stash' && client) pager.first(a); };
  // a new search, filter, sort or folder asks Stash again from page 1, once typing has paused for 300 ms
  $effect(() => {
    void [view, client];
    const a = stashArgs();
    const t = setTimeout(() => untrack(() => readStash(a)), 300);
    return () => clearTimeout(t);
  });
  // the end of the list coming into view loads the next page: at a scroll (after an error too), and once more after each page
  const nearEnd = () => view === 'stash' && range[1] >= rows.length - 1;
  $effect(() => { if (stash && !stash.error && nearEnd()) untrack(() => pager.more()); });
  const openFolder = (f) => { trail = trailTo(trail, f); one(null); };
  $effect(() => { const c = client; if (view === 'stash' && c) c.tags('', -1).then((t) => { stashTags = t; }, () => { stashTags = []; }); });
  // screenshots through the shell's cache (be.stashThumb), at most 8 at a time, each asked for once per page life
  let sthumbs = $state({});   // card key + its screenshot's t -> the cached file
  const thumbsAsked = new Set();
  const thumbKeyOf = (c) => c.key + '|' + c.scene.thumbT;
  $effect(() => {
    const todo = (stash?.cards || []).filter((c) => !thumbsAsked.has(thumbKeyOf(c))), url = stashUrl;
    for (const c of todo) thumbsAsked.add(thumbKeyOf(c));
    let next = 0;
    const work = async () => { while (next < todo.length) { const c = todo[next++], p = await yes(be.stashThumb(url, c.scene.id, c.scene.thumbT)); if (p) sthumbs = { ...sthumbs, [thumbKeyOf(c)]: p }; } };
    for (let i = 0; i < Math.min(DISK_JOBS, todo.length); i++) work();
  });

  $effect(() => () => Object.assign(kept, { view, trees, branch, openDirs, todoN, library, q, picked, pickedStatus, sel, picks, stashTag, hasScript, noPaw, byFolder, trail: $state.snapshot(trail) }));
  const entries = $derived(view === 'todo' ? dirs.flatMap((d) => trees[d]?.entries || []) : listing?.entries ? inBranch(listing.entries) : null);
  const listed = $derived(view === 'stash' ? stash?.cards || [] : viewCards(view, { cards, lib, listing: entries, library: library?.cards || [], branch: !!node }));

  // ---- what is on disk now, per card (library-facts.js): read behind the page, the cards in view first, told as it comes in. Kept with the
  // window, so a visit shows what the last one knew and checks it again ----
  const facts = (kept.facts ??= untrack(() => libraryFacts({ be: app.backend })));   // no function made here goes in: it would hold this page, and the closed document it showed, for good
  let told = $state(0), telling = 0;   // told: counts what came in, at most every 150 ms (thousands of cards are made again each time)
  const tell = () => { telling = 0; told++; };
  facts.onchange = (settled) => {
    if (settled) { clearTimeout(telling); tell(); unknown = false; if (!sel && !(kept.y > 0)) resort++; } else telling ||= setTimeout(tell, 150);
  };
  $effect(() => { facts.start(); return () => { clearTimeout(telling); facts.onchange = null; facts.stop(); }; });
  $effect(() => { if (view !== 'stash') facts.show(listed, entries); });
  const factsOf = (c) => (c.scene ? {} : facts.get(c.key) || {});
  /** Details saved in the panel, [[a project's path, its details]]: their cards say them at once, wherever they read them from (a recent entry,
   *  a library item, or the file as read above). */
  function noteDetails(saved) {
    const now = new Map(saved.map(([p, d]) => [pathKey(p), slimDetails(d) ?? undefined])), hit = (e) => e.summary && now.has(pathKey(e.path));
    const said = (l) => l.map((e) => (hit(e) ? { ...e, summary: { ...e.summary, details: now.get(pathKey(e.path)) } } : e));
    app.settings.set('recent', said(app.settings.get('recent') || []));
    if (lib.items.some(hit)) setLib({ ...lib, items: said(lib.items) });
    for (const c of listed) {
      const o = c.path && now.has(pathKey(c.path)) && facts.get(c.key), details = o && now.get(pathKey(c.path));
      if (o) facts.patch(c.key, { details: details || null, ...(o.summary && { summary: { ...o.summary, details } }) });
    }
    tell();
  }
  const committed = (cs) => facts.again(cs.map((c) => c.key));
  /** The page's own tags on many cards: one added or taken off. -> takes it back */
  function pageTags(cs, { add: more, drop: less }) {
    const was = new Map(cs.map((c) => [pathKey(c.path), lib.items.find((i) => pathKey(i.path) === pathKey(c.path))?.tags || []]));
    const names = more ? typedTags(more) : [less], each = (l, has) => cs.reduce((l, c) => names.reduce((l, t) => (has(c, t) ? addTag : removeTag)(l, c, t), l), l);
    setLib(each(lib, () => !!more));
    return async () => setLib(each(readLibrary(app.settings.get('library')), (c, t) => was.get(pathKey(c.path)).some((x) => x.toLowerCase() === t.toLowerCase())));
  }
  function dress(c) {   // a card with what was read of it
    if (c.scene) return c;
    const o = facts.get(c.key) || {}, s = c.summary || o.summary || (o.details ? { details: o.details } : null);
    return { ...c, o, status: o.status ?? null, summary: s, name: c.summary ? c.name : cardName(s, c.video || c.path || c.name), durationMs: o.durationMs };
  }
  const viewed = $derived.by(() => {
    void told;
    if (view !== 'todo') return listed.map(dress);
    // not Final, and a project only once that is known
    return listed.filter((c) => c.plain || c.unsaved || facts.get(c.key)).map(dress).filter((c) => c.status !== 'final' || c.unsaved);
  });
  let todoN = $state(kept.todoN ?? 0);
  $effect(() => { if (view === 'todo') todoN = viewed.length; });
  const countIn = $derived({ todo: todoN, recent: cards.length, all: viewCards('all', { cards, lib }).length, lib: library?.cards?.length });
  const allTags = $derived(tagsOf(lib.items));
  // what the panel for several cards suggests: every tag and performer the listed cards have
  const known = $derived(chosen.length > 1 ? { tags: tagsOf([...lib.items, ...viewed.map((c) => ({ tags: cardTags(c) }))]), performers: shared(viewed, (c) => c.summary?.details?.performers).map((x) => x.name) } : {});
  const srcOf = (c) => { const p = c.scene ? sthumbs[thumbKeyOf(c)] : c.o.thumb; return p ? be.mediaUrl(p) : null; };
  let picked = $state(kept.picked ?? []);   // tag chips switched on: a card must carry every one
  let pickedStatus = $state(kept.pickedStatus ?? []);   // status chips switched on (library.js statusKey): a card has one of them
  const toggleStatus = (k) => { pickedStatus = pickedStatus.includes(k) ? pickedStatus.filter((x) => x !== k) : [...pickedStatus, k]; };

  let lastLook = 0;
  /** The window came back: files may have moved or changed on the disk meanwhile. At most every 2 s (focus can fire twice). */
  async function lookAgain() {
    if (Date.now() - lastLook < 2000) return;
    lastLook = Date.now();
    loadAutosaves();
    readLib();
    await readListing();   // first: the scan reads the scripts it lists
    await tick();
    facts.look();
  }

  // ---- filter + keyboard ----
  let q = $state(kept.q ?? ''), filterEl = $state(), gridEl = $state(), rootEl = $state();
  const place = $derived({ base: folder?.dir || '', folders: lib.folders });
  const matched = $derived(view === 'stash' ? viewed : filterCards(viewed, { q, tags: picked, ...place }));   // Stash searched already, and its scenes have no status
  const found = $derived(view === 'stash' ? matched : filterCards(matched, { status: pickedStatus }));
  const counts = $derived(matched.reduce((n, c) => { const k = statusKey(c); n[k] = (n[k] || 0) + 1; return n; }, {}));
  const moreTags = $derived(view === 'stash' ? [] : shared(found, cardTags).filter((t) => !picked.some((x) => x.toLowerCase() === t.name.toLowerCase())).map((t) => ({ value: t.name, label: t.name })));
  let tagPick = $state('');
  const total = $derived.by(() => { const known = found.map((c) => c.summary?.durationMs ?? c.durationMs).filter(Boolean); return { n: known.length, ms: known.reduce((a, b) => a + b, 0) }; });
  // nothing here has these words: how many the other places have, from what is known of them now
  const elsewhere = $derived.by(() => {
    if (!q.trim() || view === 'stash' || shown.length || unknown) return [];
    const hits = (id, cs, base = '') => ({ id, name: nameOf(id), n: filterCards(cs.map(dress), { q, base, folders: lib.folders }).length });
    return [['recent', cards], ['all', viewCards('all', { cards, lib })], ...(library?.cards ? [['lib', viewCards('lib', { cards, lib, library: library.cards })]] : []),
      ...lib.folders.map((f) => [f.id, viewCards(f.id, { cards, lib, listing: trees[f.dir]?.entries })])].filter(([id]) => id !== view).map(([id, cs]) => hits(id, cs)).filter((x) => x.n);
  });
  /** The same search in another place. */
  function searchIn(id) { const was = q; pick(id); q = was; }

  // ---- the order: All projects, Library and folders by the header's sort control; Recent as opened, Stash as Stash sorts ----
  const sortable = $derived(view !== 'recent' && view !== 'stash' && view !== 'todo');
  const sortBy = $derived(app.settings.get('projects.sort') || 'title');
  const sortReverse = $derived(!!app.settings.get('projects.sortReverse'));
  // the order is made when the view, the sort or the cards change, never while they are read: a title read a moment later does not move
  // its card under the pointer. Once all is read it is made again, if the page is still at its top with nothing selected
  let resort = $state(0), unknown = $state(false);
  const rank = $derived.by(() => { void [listed, resort]; const by = sortBy, rev = sortReverse; return sortable ? new Map(untrack(() => sortCards(viewed, by, rev)).map((c, i) => [c.key, i])) : null; });
  // cards never read before: 400 ms for their titles, then by their file names
  $effect(() => {
    if ((!sortable && view !== 'todo') || !listed.some((c) => c.kind === 'project' && !c.summary && !facts.get(c.key))) { unknown = false; return; }
    unknown = true;
    const t = setTimeout(() => { unknown = false; resort++; }, 400);
    return () => clearTimeout(t);
  });
  const shown = $derived(unknown ? [] : rank ? found.sort((a, b) => rank.get(a.key) - rank.get(b.key)) : found);
  const shownBy = $derived(sortable ? sortBy : 'opened');
  const dir = $derived(sortDir(shownBy, sortable && sortReverse));
  const ORDER = { creator: ['A to Z', 'Z to A'], folder: ['A to Z', 'Z to A'], title: ['A to Z', 'Z to A'], opened: ['Oldest first', 'Newest first'], duration: ['Shortest first', 'Longest first'], status: ['WIP first', 'Final first'] };
  const orderName = $derived((ORDER[shownBy] || ORDER.title)[dir > 0 ? 0 : 1]);
  const fixedOrder = $derived(sortable ? '' : view === 'todo' ? 'Unsaved first, then last opened, then not started' : 'Recent is in the order opened, pinned first');
  function setSort(by, reverse) {
    app.settings.set('projects.sort', by);
    app.settings.set('projects.sortReverse', reverse);
    top();
  }

  // ---- the selection (paw-4onkx): a click selects, the arrows move it, a double-click or Enter opens. Several (paw-sazt9): Ctrl or Cmd adds one,
  // Shift takes the range, Ctrl+A all. Only cards that show are ever acted on: one a filter hides is not selected ----
  let sel = $state(kept.sel ?? null);   // the card the arrows are on
  let picks = $state.raw(new Set(kept.picks ?? [])), anchor = null;   // the selected cards' keys; anchor: where a range starts
  function one(key) { sel = anchor = key; picks = new Set(key ? [key] : []); }
  const chosen = $derived(picks.size ? shown.filter((c) => picks.has(c.key)) : []);
  function choose(i, { toggle = false, range = false } = {}) {
    const keys = shown.map((c) => c.key), r = selectRows(picks, keys, i, keys.indexOf(anchor), { toggle, range });
    picks = r.selected; anchor = keys[r.anchor]; sel = keys[i];
  }
  const at = $derived(sel ? shown.findIndex((c) => c.key === sel) : -1), selected = $derived(chosen.length === 1 ? chosen[0] : null);
  // a double-click is the card's its first click was on: in a narrow window that click opens the panel, the cards move, and the second
  // one lands on another card or on a button of the panel
  let pressed = null;
  function eachClick(e) { if (e.detail < 2) pressed = null; else if (pressed) { e.preventDefault(); e.stopPropagation(); } }
  function twice() { const c = pressed && shown.find((x) => x.key === pressed); pressed = null; if (c && !dragged) { one(c.key); open(c); } }
  const cardDo = (e, c) => { if (dragged || !cardEvent(e)) return; pressed = c.key; choose(shown.findIndex((x) => x.key === c.key), { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }); };

  // ---- the grid: rows of as many cards as fit, only the rows in view in the page (kit VirtualList). A card's height is its picture's (16:9)
  // and five lines, whatever is known of it ----
  const GAP = 10, ROW_H = 36;
  const asList = $derived(app.settings.get('projects.layout') === 'list'), cardW = $derived(app.settings.get('projects.cardSize') || 180);
  // the list's columns: [its width, what it sorts by, its name]; the ones that do not fit go, the last to come first
  const COLUMNS = [['56px'], ['minmax(140px, 2fr)', 'title', 'Title'], ['minmax(130px, 225px)', 'status', 'Status'], ['minmax(80px, 1fr)', 'creator', 'Creator', 760], ['minmax(80px, 1fr)', 'folder', 'Folder', 900], ['64px', 'duration', 'Duration'], ['120px', null, 'Script'], ['90px', 'opened', 'Last opened', 620], ['minmax(80px, 1fr)', null, 'Tags', 1050]];
  const wide = (col) => !(gridW < col[3]);
  let list = $state(), gridW = $state(0), bodyH = $state(0), range = $state.raw([0, 0]);   // range: the rows in view
  const cols = $derived(asList ? 1 : Math.max(1, Math.round((gridW + GAP) / (cardW + GAP))));
  const rowH = $derived(asList ? ROW_H : Math.round(((gridW - 2 - (cols - 1) * GAP) / cols) * 9 / 16) + bodyH + GAP + 2);
  const rows = $derived(Array.from({ length: Math.ceil(shown.length / cols) }, (_, i) => shown.slice(i * cols, (i + 1) * cols)));
  const cardId = (i) => 'project-card-' + i;
  $effect(() => {
    const v = gridEl?.querySelector('.k-scroll-viewport');
    if (!v) return;
    const ro = new ResizeObserver(() => { gridW = v.clientWidth; });
    ro.observe(v);
    return () => ro.disconnect();
  });
  function onrange(a, b) { range = [a, b]; if (nearEnd()) pager.more(); }
  $effect(() => { if (view !== 'stash') facts.see(shown.slice(range[0] * cols, range[1] * cols).map((c) => c.key)); });
  // back on the page (a tab was open over it): the place it was left at, once the rows are in again
  let back = kept.y || 0;
  $effect(() => { if (back && list && gridW && rows.length * rowH > back) { list.setScroll(back); back = 0; } });
  // other words, another filter, the Stash view's sort or folder: a new list, from its top (the page shown again keeps its place)
  const question = $derived(JSON.stringify([q, picked, pickedStatus, stashTag, hasScript, noPaw, stashSort, here?.id ?? (byFolder && 'top')]));
  let answered = untrack(() => question);
  $effect(() => { if (question !== answered) { answered = question; untrack(top); } });
  // the selected card stays in view: moved to by a key, or its row moved by the panel's column (a narrow window)
  let was = untrack(() => sel);
  $effect(() => { void cols; if (sel && sel !== was && at >= 0) list?.scrollToIndex(Math.floor(untrack(() => at) / cols)); was = sel; });
  $effect(() => { if (rootEl) rootEl.focus({ preventScroll: true }); });   // shown = the home tab picked: the page has the keys

  function onKey(e) {
    // the image labeling workspace opened over the page (no document open: home shows) has the keys, though the page kept
    // the focus: E (grow), A, digits went into the hidden filter until something was clicked (paw-mawd, groups-loosen)
    if (e.defaultPrevented || e.altKey || app.labeling?.on) return;
    if (e.target?.closest?.('.folders input, .k-popover, .panel')) return;   // renaming a folder, typing a tag or in the panel's fields
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() !== 'a' || !shown.length || e.target?.closest?.('input, textarea')) return;
      e.preventDefault();
      picks = new Set(shown.map((c) => c.key)); sel ??= shown[0].key;
      return;
    }
    if (e.key === 'Escape' && picks.size) { one(null); return; }
    if (e.key === ' ' && selected && !e.target?.closest?.('input, textarea, select, button, a')) {   // plays the preview, or pauses it
      const v = rootEl.querySelector('[data-testid="panel-video"]');
      if (v) { e.preventDefault(); if (v.paused) v.play().catch(() => {}); else v.pause(); }
      return;
    }
    const field = e.target?.closest?.('input, textarea, select'), n = shown.length, page = cols * Math.max(1, range[1] - range[0] - 1);
    if (e.key === 'Enter' && chosen.length && !field && !e.target?.closest?.('button, a')) { e.preventDefault(); openAll(chosen); return; }
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols, PageDown: page, PageUp: -page, Home: -n, End: n }[e.key];
    if (move && n) {
      if (field && !(e.target === filterEl && e.key === 'ArrowDown')) return;
      e.preventDefault();
      if (field) gridEl?.querySelector('.k-scroll-viewport')?.focus({ preventScroll: true });
      choose(at < 0 ? 0 : Math.max(0, Math.min(n - 1, at + move)), { range: e.shiftKey });
      return;
    }
    // type to filter: a printable key anywhere on the page but a text field goes to the filter (never Space)
    if (e.key.length === 1 && e.key !== ' ' && e.target !== filterEl && !e.target?.closest?.('input, textarea')) {
      e.preventDefault();
      q += e.key;
      filterEl?.focus();
    }
  }

  // ---- folders: new, rename (in place), link, delete ----
  let editing = $state(null), editName = $state('');   // a folder id being renamed, or 'new'
  function startEdit(id) { editing = id; editName = id === 'new' ? '' : lib.folders.find((f) => f.id === id)?.name || ''; }
  function endEdit(save) {
    const id = editing;
    editing = null;
    if (!save || !id) return;
    if (id === 'new' && !editName.trim()) return;   // left empty: no folder
    if (id === 'new') { const next = addFolder(lib, { name: editName }); setLib(next); view = next.folders.at(-1).id; }
    else setLib(renameFolder(lib, id, editName));
  }
  const focusIn = (node) => { node.querySelector('input')?.focus(); };
  async function link(f) {
    const p = await be.openDialog({ title: `Link ${f.name} to a folder`, directory: true, multiple: false });
    const dir = Array.isArray(p) ? p[0] : p;
    if (!dir) return;
    setLib(linkFolder(lib, f.id, dir));
    view = f.id;
  }
  /** Add folder…: a new folder named after a folder on disk and linked to it, in one step. */
  async function addDiskFolder() {
    const p = await be.openDialog({ title: 'Add a folder', directory: true, multiple: false });
    const dir = Array.isArray(p) ? p[0] : p;
    if (!dir) return;
    linkDirs(app, [dir]);
  }
  async function removeFolder(f) {
    const n = lib.items.filter((i) => i.folder === f.id).length;
    // a linked folder always asks: its link goes too
    const msg = [n ? `Its ${n === 1 ? 'project goes' : n + ' projects go'} back to no folder.` : '', f.dir ? `Its link to ${f.dir} goes.` : '', 'No file is deleted.'].filter(Boolean).join(' ');
    if ((n || f.dir) && !(await app.confirm({ title: `Delete ${f.name}?`, message: msg, ok: 'Delete folder', danger: true, help: 'library#link-a-folder-of-videos/delete-folder' }))) return;
    setLib(deleteFolder(lib, f.id));
  }
  const folderMenu = (f) => [
    { label: 'Rename', icon: 'pen', run: () => startEdit(f.id) },
    { label: f.dir ? 'Link to another folder…' : 'Link to a folder on disk…', icon: 'link', run: () => link(f) },
    ...(f.dir ? [{ label: revealLabel(), icon: 'folder', run: () => be.reveal?.(f.dir) },
      { label: 'Refresh', icon: 'refresh', run: () => { readTree(f.dir); } },
      { label: 'Unlink', icon: 'unlink', tip: 'Keeps the folder and projects, drops the disk link', run: () => setLib(linkFolder(lib, f.id, null)) }] : []),
    { separator: true },
    pinItem(f.id),
    { separator: true },
    { label: 'Delete folder…', icon: 'trash', run: () => removeFolder(f) },
  ];
  // the four fixed rows: reading the view again, and where each one lives
  const rowMenu = (id) => [
    ...(id === 'recent' ? [] : [{ label: 'Refresh', icon: 'refresh', run: () => (id === view ? refresh() : pick(id)) }]),
    ...(id === 'lib' && libRoot ? [{ label: revealLabel(), icon: 'folder', run: () => be.reveal?.(libRoot) }] : []),
    ...(id === 'stash' ? [{ label: 'Open in Stash', icon: 'external', run: () => be.openUrl?.(stashUrl) }] : []),
    ...(id === 'recent' ? [] : [{ separator: true }]),
    pinItem(id),
  ];

  // ---- moving a card into a folder by dragging it onto one (pointer events: the window takes file drops) ----
  let drag = $state(null), dragged = false, endDrag = null;   // {c, x, y, over} while dragging; endDrag: ends the one in progress
  const dragging = (c) => (picks.has(c.key) ? chosen.filter((x) => x.path) : [c]);   // a selected card takes the whole selection along
  function dragStart(e, c) {
    if (e.button !== 0 || !c.path || e.target.closest?.('.more')) return;
    endDrag?.();
    const x0 = e.clientX, y0 = e.clientY;
    const over = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-folder-drop]')?.dataset.folderDrop ?? null;
    // one way out, whatever ends it: the release, a cancel, a button let go outside the window, Escape, the page closing
    const end = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true);
      drag = null; endDrag = null;
    };
    const move = (ev) => {
      if (!(ev.buttons & 1)) return end();
      if (!drag && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      drag = { c, x: ev.clientX, y: ev.clientY, over: over(ev) };
    };
    const up = (ev) => {
      const to = drag ? over(ev) : null, was = !!drag;
      end();
      if (!was) return;
      dragged = true;
      setTimeout(() => { dragged = false; });   // the click that ends the drag does not open the card
      if (to) moveAll(dragging(c), to);
    };
    const esc = (ev) => { if (ev.key === 'Escape' && drag) { ev.preventDefault(); ev.stopPropagation(); end(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
    endDrag = end;
  }
  $effect(() => () => endDrag?.());

  // ---- tags: added from the card's menu, in a popover with the tags already used ----
  let tagging = $state(null), tagOpen = $state(false), tagText = $state('');   // {c, anchor}
  function startTag(c, anchor) { tagging = { c, anchor }; tagText = ''; tagOpen = true; }
  // tagging is set once per popover: a new object would re-run the popover's focus (it went to a chip's x)
  const tagTags = $derived(tagging ? lib.items.find((i) => pathKey(i.path) === pathKey(tagging.c.path))?.tags || [] : []);
  function commitTag(v) {
    if (!tagging || !v) return;
    setLib(typedTags(v).reduce((l, t) => addTag(l, tagging.c, t), lib));
    tagText = '';
  }

  // ---- actions ----
  const ADD = 'library#card-menu/add-to', FILE = 'library#card-menu/move-to-folder';   // F1 on an entry named like one of his folders
  const P = () => app.project;
  const isOpen = (c) => (c.scene ? sceneOpen(app, c.scene, libRoot) : !!app.tabs?.isOpen(c.path));
  // through the tabs (tabs.svelte.js): the open document's own card only switches to its tab, anything else opens a tab
  const openPaths = (paths, opts) => (app.tabs ? app.tabs.open(paths, opts) : P().openPaths(paths, opts));
  const into = (fn) => (app.tabs ? app.tabs.into(fn) : fn(app));
  function open(c) {
    if (c.scene) return openStashScene(app, c.scene);
    const o = factsOf(c);
    if (isOpen(c)) return app.tabs.showPath(c.path);
    if (c.autosave && (!c.path || o.missing)) return into((a) => a.project.restoreAutosave(c.autosave.id));
    // paw-pjlg: said, with Locate… (the open dialog never appears by itself on a click)
    if (o.missing) { app.toast(`${c.name} is no longer at ${c.path}`, 'warn', { timeout: 10000, action: { label: 'Locate…', run: () => locate(c) } }); return false; }
    return openPaths([c.path], { recover: !!c.autosave });
  }
  // Add to > Library / a folder: the scene's library project without a tab (stash-open.js add), its card showing the download; a
  // scene that is in the library already is only filed
  const adding = $state({});   // Stash scene id -> the download so far (0..1; null: not started) while it is being added
  const inLibrary = $derived(new Map((library?.cards || []).map((c) => [c.lib?.source?.oshash, c])));
  async function addScene(c, folderId = null) {
    const s = c.scene;
    if (adding[s.id] !== undefined) return;
    let path = inLibrary.get(s.oshash)?.path, added = false;
    if (!path) {
      adding[s.id] = null;
      try {
        path = await openStashScene(app, s, { add: true, onProgress: (f) => { adding[s.id] = f; } });   // its project's path, wherever it is
        added = !!path && isLibraryPath(path, libRoot);
      } catch (e) { app.toast(`Couldn't add ${c.name} to the library: ${e?.message || e}`, 'error', { timeout: 0 }); } finally { delete adding[s.id]; }
      if (!path) return;
      readLib();
    }
    const f = folderId && lib.folders.find((x) => x.id === folderId);
    // a project the video has already outside the library (beside it, in Recent, the projects folder) is never made twice: filed where it is, or said
    if (!added && !isLibraryPath(path, libRoot) && !f) { app.toast(`${c.name} already has a project at ${path}, so nothing was added to the library`, 'warn', { timeout: 10000 }); return; }
    if (f) setLib(moveTo(readLibrary(app.settings.get('library')), { path, kind: 'project' }, f.id));
    app.toast(added ? `Added ${c.name} to the library${f ? `, in ${f.name}` : ''}` : f ? `Moved ${c.name} to ${f.name}` : `${c.name} is in the library`, 'ok');
  }
  // a new empty script in a tab of its own (one-document harnesses: it replaces the open one, written and closed, no question)
  function emptyScript() {
    return into(async (a) => {
      if (a.project?.hasDoc && !(await a.project.close())) return false;
      a.load({ axes: { stroke: [] } });
      return true;
    });
  }
  async function locate(c) {
    const proj = c.kind === 'project';
    const p = await be.openDialog({ title: `Locate ${fileName(c.path)}`, multiple: false, filters: [proj ? { name: 'Pawscript project', extensions: ['pawproj'] } : c.kind === 'funscript' ? { name: 'Funscript', extensions: ['funscript'] } : { name: 'Video', extensions: VIDEO_EXT }] });
    const picked = Array.isArray(p) ? p[0] : p;
    if (!picked) return;
    P().removeRecent(c.path);
    setLib(moveItem(lib, c.path, picked));   // its folder and tags follow it
    openPaths([picked]);
  }
  const ownerOf = (c) => (app.tabs?.appFor(c.path) || app).project;   // the open card's own tab's project
  const canMove = (p, c) => !!p?.path && pathKey(p.path) === pathKey(c.path) && !p.isLibrary && !!p.app.doc.media?.path && !p.busy;
  // paw-tghb8: a library card's video copy (a download, or the video unpacked from its .paw) is removed after a confirm
  // that says how re-editing gets the video back
  async function freeSpace(c) {
    const { folder, source, mediaBytes } = c.lib, pack = source.pack?.path, readable = !!pack && !!(await yes(be.exists(pack)));
    const how = readable ? `Re-editing unpacks the video from ${fileName(pack)} again.` : source.video?.kind === 'stash' ? 'Re-editing downloads the video from Stash again.' : 'Re-editing needs the original video, found with Locate video.';
    if (!(await app.confirm({ title: 'Free space?', message: `Removes the ${fmtBytes(mediaBytes)} video copy in the library folder of ${c.name}.`, detail: how, ok: 'Free space', danger: true, help: 'messages#f/free-space' }))) return;
    try { await freeMedia(app, folder); } catch (e) { app.toast(`Couldn't free space in ${folder}: ${e?.message || e}`, 'error', { timeout: 0 }); }
    readLib();
  }
  async function discard(c) { if (await P().discardAutosave(c.autosave.id, c.name, c.unsaved)) { memo.clear(); loadAutosaves(); } }
  const inRecent = (c) => recent.some((e) => pathKey(e.path) === pathKey(c.path || ''));
  // no separator first, last or twice in a row (a group left empty takes its separator with it)
  const tidy = (list) => list.filter((x, i, a) => !x.separator || (i > 0 && !a[i - 1].separator && i < a.length - 1));
  const menuItems = (c, el) => (chosen.length > 1 && picks.has(c.key) ? tidy(menuOfMany(chosen)) : tidy(menuItemsOf(c, el)));
  // several selected: what makes sense for all of them, each item for those it fits
  async function openAll(cs) {
    if (cs.length > 10 && !(await app.confirm({ title: `Open ${cs.length} tabs?`, message: 'Each one opens in a tab of its own.', ok: `Open ${cs.length}`, help: 'messages#o/open-12-tabs' }))) return;
    for (const c of cs) await open(c);
  }
  const moveAll = (cs, to) => setLib(cs.reduce((l, c) => moveTo(l, c, to), lib));
  function menuOfMany(cs) {
    const n = cs.length, filed = cs.filter((c) => c.path && !c.o?.missing), jobs = filed.filter(editable), paths = cs.map((c) => c.path || c.video).filter(Boolean), lately = cs.filter((c) => c.path && !c.unsaved && inRecent(c)), scenes = cs.filter((c) => c.scene);
    const addAll = async (id) => { for (const c of scenes) await addScene(c, id); };
    return [
      { label: `Open ${n}`, icon: 'folder-open', help: 'library#card-menu/open-5', tip: 'Each in a tab of its own', run: () => openAll(cs) },
      { separator: true },
      ...(scenes.length && libRoot ? [{ label: 'Add to', icon: 'import', items: [{ label: 'Library', icon: 'layers', help: ADD, run: () => addAll() }, ...(lib.folders.length ? [{ separator: true }] : []), ...lib.folders.map((f) => ({ label: f.name, icon: f.dir ? 'link' : 'folder', help: ADD, run: () => addAll(f.id) }))] }] : []),
      ...(filed.length ? [{ label: 'Move to folder', icon: 'folder', items: [
        ...lib.folders.map((f) => ({ label: f.name, icon: f.dir ? 'link' : 'folder', help: FILE, checked: filed.every((c) => c.folder === f.id), run: () => moveAll(filed, f.id) })),
        ...(lib.folders.length ? [] : [{ label: 'No folders yet: New folder on the left', help: FILE, disabled: true }]),
        ...(filed.some((c) => c.folder) ? [{ separator: true }, { label: 'Out of their folders', icon: 'close', tip: 'Take them out of their folders; the files stay', run: () => moveAll(filed, null) }] : []),
      ] }] : []),
      ...(jobs.length ? [{ label: 'Set status', icon: 'check', items: STATUSES.map(([status, name]) => ({ label: name, help: 'library#card-menu/set-status', checked: jobs.every((c) => c.status === status), run: async () => { const r = await eachCard(jobs, (c) => changeStatus(app, c.path, { status })); committed(jobs); report(app, r, (k) => `Committed ${projects(k)} as ${name}`, () => committed(jobs)); } })) }] : []),
      { separator: true },
      ...(paths.length ? [{ label: 'Copy paths', icon: 'copy', tip: 'One path on each line', run: () => navigator.clipboard?.writeText(paths.join('\n')).then(() => app.toast(`${paths.length} paths copied`, 'quiet'), () => app.toast('The clipboard is not available', 'warn')) }] : []),
      ...(lately.length ? [{ label: 'Remove from Recent', icon: 'close', tip: 'Take them off this list; the projects stay on disk', run: () => { for (const c of lately) P().removeRecent(c.path); } }] : []),
    ];
  }
  function menuItemsOf(c, el) {
    if (c.scene) {
      const hit = inLibrary.get(c.scene.oshash), busy = adding[c.scene.id] !== undefined, url = stashUrl && `${stashUrl.replace(/\/+$/, '')}/scenes/${c.scene.id}`;
      return [{ label: 'Open', icon: 'folder-open', tip: 'Play it from Stash, or from its project when it has one', run: () => open(c) },
        ...(libRoot ? [{ label: 'Add to', icon: 'import', disabled: busy, items: [
          hit ? { label: 'In the library', icon: 'check', disabled: true } : { label: 'Library', icon: 'layers', help: ADD, run: () => addScene(c) },
          ...(lib.folders.length ? [{ separator: true }, ...lib.folders.map((f) => ({ label: f.name, icon: f.dir ? 'link' : 'folder', help: ADD, checked: !!hit && lib.items.some((i) => i.folder === f.id && pathKey(i.path) === pathKey(hit.path)), run: () => addScene(c, f.id) }))] : []),
        ] }] : []),
        ...(url ? [{ separator: true }, { label: 'Open in Stash', icon: 'external', tip: 'Open the scene in your browser', run: () => be.openUrl?.(url) }] : [])];
    }
    const o = factsOf(c), where = c.path && !o.missing ? c.path : c.video && !o.videoMissing ? c.video : null;
    const filable = !!c.path && !o.missing;
    const orphan = !!c.path && o.missing && !c.autosave && (c.folder || c.tags?.length);   // gone from disk, still filed: it can be cleaned up
    const copyPath = c.path || c.video;
    return [
      { label: isOpen(c) ? 'Switch to tab' : c.plain ? 'Start a project' : 'Open', icon: 'folder-open', disabled: !!o.missing && !c.autosave, tip: o.missing && !c.autosave ? 'The file is gone; use Locate' : undefined, run: () => open(c) },
      ...(o.missing && !c.autosave ? [{ label: 'Locate…', icon: 'search', tip: 'Point it at the file at its new place', run: () => locate(c) }] : []),
      ...(where ? [{ label: revealLabel(), reveal: true, icon: 'folder', tip: 'Show the file in its folder', run: () => be.reveal?.(where) }] : []),
      ...(copyPath ? [{ label: 'Copy path', icon: 'copy', tip: c.path ? 'Copy the project’s path' : 'Copy the video’s path', run: () => navigator.clipboard?.writeText(copyPath).then(() => app.toast('Path copied', 'quiet'), () => app.toast('The clipboard is not available', 'warn')) }] : []),
      ...(filable ? [{ separator: true },
        { label: 'Tags…', icon: 'hash', tip: 'Add or remove tags', run: () => startTag(c, el || gridEl?.querySelector(`[data-key="${CSS.escape(c.key)}"]`)) },
        { label: 'Move to folder', icon: 'folder', items: [
          ...lib.folders.map((f) => ({ label: f.name, icon: f.dir ? 'link' : 'folder', help: FILE, checked: c.folder === f.id, run: () => setLib(moveTo(lib, c, f.id)) })),
          ...(lib.folders.length ? [] : [{ label: 'No folders yet: New folder on the left', help: FILE, disabled: true }]),
          ...(c.folder ? [{ separator: true }, { label: 'Out of its folder', icon: 'close', tip: 'Take it out of this folder; the file stays', run: () => setLib(moveTo(lib, c, null)) }] : []),
        ] },
        { label: 'Edit details…', icon: 'pen', tip: 'Title, description, performers and tags in the panel', run: () => one(c.key) }] : []),
      ...(!c.unsaved && c.path && !c.key.startsWith('autosave:') && inRecent(c) ? [{ label: c.pinned ? 'Unpin from Recent' : 'Pin to top of Recent', icon: 'pin', tip: 'Keeps it first in Recent', run: () => P().pinRecent(c.path, !c.pinned) }] : []),
      { separator: true },
      // paw-up1r: the open project's automatic checkpoints (after a track, before a discard, on close): back to one (the state left is one too)
      // stage 2: commits / publishes by their note or version; "Project history" opens the full list beside the editor (the
      // card's own tab: paw-shgb)
      ...(isOpen(c) && ownerOf(c).checkpoints?.length ? [{ label: 'Go back to…', icon: 'history', items: ownerOf(c).checkpoints.slice(0, 40).map((x) => ({ label: `${x.kind === 'publish' ? `v${x.version} ` : x.kind === 'commit' ? 'Commit ' : ''}${x.note ? '“' + x.note + '”' : x.kind === 'commit' || x.kind === 'publish' ? '' : x.label} · ${ago(x.at)}`.replace(/\s+·/, ' ·'), help: 'library#card-menu/go-back-to-project-history', run: async () => { if (await ownerOf(c).restoreCheckpoint(x.id)) app.tabs.showPath(c.path); } })) },
        { label: 'Project history', icon: 'history', run: () => { app.tabs.showPath(c.path); (app.tabs.appFor(c.path) || app).showPanel?.('history.entries'); } }] : []),
      ...(isOpen(c) && canMove(ownerOf(c), c) ? [{ label: 'Move to library', icon: 'import', tip: 'Move the project into the library folder', run: () => ownerOf(c).moveToLibrary() }] : []),
      { separator: true },
      ...(c.autosave && !isOpen(c) ? [{ label: c.unsaved ? 'Discard unsaved work…' : 'Discard recovered changes…', icon: 'trash', tip: 'Delete the autosaved copy of your unsaved work', run: () => discard(c) }] : []),
      ...(!c.unsaved && c.path && !c.key.startsWith('autosave:') && inRecent(c) ? [{ label: 'Remove from Recent', icon: 'close', tip: 'Take it off this list; the project stays on disk', run: () => P().removeRecent(c.path) }] : []),
      ...(c.lib?.mediaBytes && !isOpen(c) ? [{ label: 'Free space…', icon: 'trash', tip: 'Delete the library’s copy of the video', run: () => freeSpace(c) }] : []),
      ...(orphan ? [{ label: 'Forget', icon: 'close', tip: 'Drop its folder and tags; the file is gone anyway', run: () => setLib(forgetItem(lib, c.path)) }] : []),
    ];
  }
  // what a badge from sources.js means (a .paw published for the project, or for the Stash scene)
  const badgeTip = (text, c) => ({ 'has a script': "A funscript with this video's name is beside it", 'in the library': 'This video has a project in the library',
    published: c.scene ? 'A .paw of this scene is in the Paw folder' : 'A .paw of this project was published' })[text] || '';
  const tipFor = (c, o = c.o || {}) => [c.summary?.details?.performers?.length ? c.summary.details.performers.join(', ') : '', c.path, c.scene?.stashPath, c.video && c.video !== c.path ? 'Video: ' + c.video : '', o.script ? `${o.script.file}: ${o.script.text}` : '', c.plain ? 'No project yet: opening it starts one' : ''].filter(Boolean).join('\n');
  const countOf = (f) => (f.dir ? treeOf(trees[f.dir])?.n : lib.items.filter((i) => i.folder === f.id).length);
  // nothing to filter or to select yet: the first-run page shows the first steps alone
  const first = $derived(view === 'recent' && !cards.length && !lib.folders.length);
  // what is still being read, in words ('' when it is all there): never "No projects" about a list that is not in yet
  const reading = $derived(view === 'lib' && !library ? 'Reading the library…' : folder?.dir && !listing ? `Reading ${folder.dir}…` : view === 'todo' && dirs.some((d) => !trees[d]) ? `Reading ${dirs.find((d) => !trees[d])}…` : '');
  const nameOf = (id) => ({ todo: 'To do', recent: 'Recent', all: 'All projects', lib: 'Library', stash: 'Stash' })[id] || lib.folders.find((f) => f.id === id)?.name || '';
  const viewName = $derived(nameOf(view));
</script>

<!-- files moved or edited on the disk meanwhile: look again when the window comes back -->
<!-- a message's button that went with it: nothing has the focus, so the page has the keys, before the app's keymap (its Ctrl+A) -->
<svelte:window onfocus={lookAgain} onkeydowncapture={(e) => { if (e.target === document.body && !document.querySelector('dialog[open], [role="menu"]')) onKey(e); }} />

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (the page takes focus so arrows and type-to-filter work at once) -->
<div class="home" class:dropping class:dragging={!!drag} bind:this={rootEl} tabindex="-1" role="region" aria-label="Projects" onkeydown={onKey} onclickcapture={eachClick} ondblclick={twice} data-arrow-nav>
  <header class="head">
    <div class="brand">
      <span class="mark" aria-hidden="true">{@html glyph}</span>
      <h1>Projects</h1>
    </div>
    <TextField bind:value={q} bind:inputEl={filterEl} icon="search" clearable size="sm" placeholder={view === 'stash' ? 'Search Stash' : 'Title, tag, creator, status, folder'} label="Search" class="filter" />
    <!-- in Stash it keeps its room, unseen: Stash's own sort is with its filters below -->
    <div class="sort" class:off={view === 'stash' || first} data-testid="project-sort">
      <Select size="sm" label="Sort by" options={CARD_SORTS.map(([value, label]) => ({ value, label }))} value={shownBy} disabled={!sortable}
        tip={fixedOrder || 'Sort the cards by'} onchange={(v) => setSort(v, false)} />
      <IconButton variant="default" size="sm" icon={dir > 0 ? 'arrow-up' : 'arrow-down'} label="Reverse the order" disabled={!sortable}
        tip={fixedOrder || `${orderName}: reverse the order`} onclick={() => setSort(sortBy, !sortReverse)} />
    </div>
    <div class="sort" class:off={first} data-testid="project-layout">
      <SegmentedControl size="sm" iconOnly label="Layout" options={[{ value: 'cards', label: 'Cards', icon: 'grid' }, { value: 'list', label: 'List', icon: 'list' }]} value={asList ? 'list' : 'cards'} onchange={(v) => app.settings.set('projects.layout', v)} />
      <span class="size"><Slider size="sm" full min={140} max={400} step={10} default={180} label="Card size" disabled={asList} value={cardW} onchange={(v) => app.settings.set('projects.cardSize', v)} /></span>
    </div>
    <div class="acts">
      <Button variant="primary" icon="folder-open" shortcut={k('file.open')} data-command="file.open" onclick={() => app.commands.run('file.open')}>Open video or project…</Button>
      <Button icon="import" shortcut={k('file.import')} data-command="file.import" onclick={() => app.commands.run('file.import')}>Import funscript…</Button>
      <Button icon="add" onclick={emptyScript} tip="A new project with one empty stroke axis, no video">Empty script</Button>
    </div>
  </header>

  <div class="lib" class:open={chosen.length > 0} class:first>
    <nav class="folders" aria-label="Folders" data-testid="project-folders">
      {#snippet pinBtn(id)}
        <IconButton icon="pin" size="sm" class="pin" pressed={pin === id} data-pin={id} onclick={() => pinItem(id).run()}
          label={pin === id ? 'Stop opening the page on this row' : 'Open the page on this row'} />
      {/snippet}
      {#snippet fixed(id, icon, name, tip)}
        <div class="row" class:pinned={pin === id}>
          <Button variant="ghost" {icon} pressed={view === id} class="fold" data-folder={id} tip={tip} onclick={() => pick(id)} oncontextmenu={(e) => showContextMenu(e, rowMenu(id))}>
            <span class="fname">{name}</span>{#if countIn[id]}<span class="count k-num">{countIn[id]}</span>{/if}
          </Button>
          {@render pinBtn(id)}
        </div>
      {/snippet}
      {@render fixed('todo', 'check', 'To do', 'Everything that is not Final, newest work first')}
      {@render fixed('recent', 'clock', 'Recent', 'Projects you opened lately, newest first')}
      {@render fixed('all', 'layers', 'All projects', 'Recent projects and everything filed in a folder')}
      {#if libRoot}{@render fixed('lib', 'grid', 'Library', 'Projects stored in the library folder')}{/if}
      {#if libRoot && stashUrl}{@render fixed('stash', 'film', 'Stash', 'Scenes from your Stash server')}{/if}
      {#if lib.folders.length}<div class="sep"></div>{/if}
      {#each lib.folders as f (f.id)}
        {#if editing === f.id}
          <div class="edit" {@attach focusIn} onfocusout={() => endEdit(true)}><TextField bind:value={editName} size="sm" label="Folder name" onenter={() => endEdit(true)} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); endEdit(false); } }} /></div>
        {:else}
          <div class="row tree" class:pinned={pin === f.id}>
            {#if f.dir}<IconButton size="sm" class="twist" icon={openDirs.has(f.id) ? 'chevron-down' : 'chevron-right'} label={openDirs.has(f.id) ? 'Hide its subfolders' : 'Show its subfolders'} aria-expanded={openDirs.has(f.id)} onclick={() => fold(f)} />{/if}
            <Button variant="ghost" icon={f.dir ? 'link' : 'folder'} pressed={view === f.id && !node} class="fold" data-folder={f.id} data-folder-drop={f.id} onclick={() => pick(f.id)} ondblclick={() => startEdit(f.id)} oncontextmenu={(e) => showContextMenu(e, folderMenu(f))}>
              <span class="fname">{f.name}</span>{#if countOf(f)}<span class="count k-num">{countOf(f)}</span>{/if}
            </Button>
            {@render pinBtn(f.id)}
          </div>
          {#if f.dir && openDirs.has(f.id) && treeOf(trees[f.dir])}
            {#each treeRows(treeOf(trees[f.dir]), (k) => openDirs.has(f.id + '|' + k)) as r (r.node.key)}
              {@const open = openDirs.has(f.id + '|' + r.node.key)}
              <div class="row tree sub" style:--depth={r.depth + 1}>
                {#if r.node.kids.length}<IconButton size="sm" class="twist" icon={open ? 'chevron-down' : 'chevron-right'} label={open ? 'Hide its subfolders' : 'Show its subfolders'} aria-expanded={open} onclick={() => fold(f, r.node.key)} />{/if}
                <Button variant="ghost" pressed={view === f.id && node?.key === r.node.key} class="fold" data-branch={r.node.key} tip={r.node.dir} onclick={() => pick(f.id, r.node.key)}
                  oncontextmenu={(e) => showContextMenu(e, [{ label: revealLabel(), icon: 'folder', run: () => be.reveal?.(r.node.dir) }, { label: 'Refresh', icon: 'refresh', run: () => { readTree(f.dir); } }])}>
                  <span class="fname">{r.node.name}</span><span class="count k-num">{r.node.n}</span>
                </Button>
              </div>
            {/each}
          {/if}
        {/if}
      {/each}
      {#if editing === 'new'}
        <div class="edit" {@attach focusIn} onfocusout={() => endEdit(true)}><TextField bind:value={editName} size="sm" placeholder="Folder name" label="New folder name" onenter={() => endEdit(true)} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); endEdit(false); } }} /></div>
      {:else}
        <Button variant="ghost" icon="add" class="fold new" data-testid="folder-new" onclick={() => startEdit('new')}>New folder</Button>
      {/if}
      <Button variant="ghost" icon="link" class="fold new" data-testid="folder-add" onclick={addDiskFolder} tip="Link a folder on disk and list its videos">Add folder…</Button>
    </nav>

    <section class="content" aria-label={viewName}>
      <div class="vhead">
        <div class="vname">
        {#if node}
          <div class="crumbs" data-testid="folder-crumbs">
            <Button size="sm" variant="ghost" onclick={() => pick(folder.id)}>{folder.name}</Button><Icon name="chevron-right" size={12} />
            {#each above(node) as x (x.key)}<Button size="sm" variant="ghost" onclick={() => pick(folder.id, x.key)}>{x.name}</Button><Icon name="chevron-right" size={12} />{/each}
          </div>
        {/if}
        <h2 data-testid="view-name">{node?.name || viewName}</h2>
        {#if view !== 'stash' && viewed.length}<span class="k-hint" data-testid="view-count" {@attach tooltip(total.n < found.length ? `The length of ${total.n} of them is known` : 'How many, and their length together')}>{found.length < viewed.length ? `${found.length} of ` : ''}{videos(viewed.length)}{total.ms >= 60000 ? `, ${fmtDuration(total.ms)}` : ''}</span>{/if}
        {#if view === 'lib' && libRoot}<span class="dir k-hint" data-testid="library-dir">{libRoot}</span>{/if}
        {#if view === 'stash' && stash?.cards && !(byFolder && !here)}<span class="dir k-hint" data-testid="stash-count">{stash.cards.length} of {stash.count}</span>{/if}
        {#if folder}
          {#if folder.dir}<span class="dir k-hint" data-testid="folder-dir">{node?.dir || folder.dir}</span>{/if}
          <IconButton icon="more" size="sm" label="Folder options" onclick={(e) => showContextMenu(e.currentTarget, folderMenu(folder))} />
        {/if}
        </div>
        {#if view !== 'stash' && !first}
          <div class="tags filters">
            <div class="tags" data-testid="status-filter">
              {#each [...STATUSES, ['none', 'No status'], ['new', 'Not started']] as [k, label] (k)}<Chip selected={pickedStatus.includes(k)} onchange={() => toggleStatus(k)} {@attach tooltip(k === 'none' ? 'Projects with no status set' : k === 'new' ? 'Videos without a project' : `Only projects committed as ${label}`)}>{label} <span class="n" class:zero={!counts[k]} aria-hidden="true">{counts[k] || 0}</span></Chip>{/each}
            </div>
            <div class="tags" data-testid="tag-filter">
              {#each picked as t (t)}<Chip removable label={t} removeLabel="Show videos without {t} too" onremove={() => { picked = picked.filter((x) => x !== t); }}>{t}</Chip>{/each}
              <ComboBox size="sm" options={moreTags} bind:value={tagPick} disabled={!moreTags.length} label="Filter by tag" placeholder="Tag" onchange={(t) => { if (t) picked = [...picked, t]; tagPick = ''; }} />
            </div>
          </div>
        {/if}
      </div>

      {#if folder?.dir && listing?.missing && listing.dir === folder.dir}
        <p class="note" data-testid="folder-missing"><Icon name="warning" size={14} /> {folder.dir} is not there any more. The link is kept; link it again if the folder moved.
          <Button size="sm" icon="link" onclick={() => link(folder)}>Link to another folder…</Button></p>
      {/if}

      {#if view === 'stash'}
        <div class="tags" data-testid="stash-filter">
          <ComboBox size="sm" options={[{ value: '', label: 'Any tag' }, ...stashTags.map((t) => ({ value: t.id, label: t.name }))]} bind:value={stashTag} label="Stash tag" placeholder="Any tag" />
          <Chip bind:selected={hasScript} {@attach tooltip('Scenes that already have a funscript')}>Has a script</Chip>
          {#if viewRoot}<Chip bind:selected={noPaw} {@attach tooltip('Scenes with no published .paw file')}>Not published</Chip>{/if}
          <Chip bind:selected={byFolder} onchange={() => { trail = []; }} {@attach tooltip('Browse Stash folders instead of a flat list')}>By folder</Chip>
          <Select size="sm" label="Sort by" tip="Sort the scenes by" options={SORTS.map(([value, label]) => ({ value, label }))} value={stashSort} onchange={(v) => { seed = roll(); app.settings.set('stash.sort', v); }} />
        </div>
        {#if byFolder}
          <nav class="crumbs" aria-label="Stash folders" data-testid="stash-crumbs">
            <Button size="sm" variant="ghost" onclick={() => openFolder(null)}>All folders</Button>
            {#each trail as f (f.id)}<Icon name="chevron-right" size={12} /><Button size="sm" variant="ghost" onclick={() => openFolder(f)}>{f.name}</Button>{/each}
          </nav>
        {/if}
        {#if stash?.error}<p class="note" data-testid="stash-error"><Icon name="warning" size={14} /> Couldn't read the Stash scenes from {stashUrl}: {stash.error} <Button size="sm" icon="refresh" onclick={refresh}>Retry</Button></p>{/if}
      {/if}

      {#if view === 'lib' && library?.error}
        <p class="note" data-testid="library-error"><Icon name="warning" size={14} /> Couldn't read the library at {libRoot}: {library.error} <Button size="sm" icon="refresh" onclick={refresh}>Retry</Button></p>
      {/if}

      {#if first}
        <div class="empty">
          <Icon name="film" size={28} />
          <p>Add the folder your videos are in, or open one video. Both can also be dropped anywhere in this window.</p>
          <div class="starts" data-testid="first-choices">
            <Button variant="primary" icon="link" onclick={addDiskFolder} tip="Lists its videos; the files stay where they are">Add a folder of videos…</Button>
            <Button icon="folder-open" onclick={() => app.commands.run('file.open')}>Open a video…</Button>
            {#if libRoot && !stashUrl}<Button icon="film" onclick={() => openSettingsAt(app, 'Projects & tabs')} tip="Lists the scenes of your Stash server">Connect Stash…</Button>{/if}
          </div>
          <!-- paw-kxwz / paw-a0eg: the five steps with their keys and the quick start (F1, docs/guide/quick-start.md) -->
          <FirstSteps {app} />
        </div>
      {:else}
        {#if view === 'stash' && byFolder && stash?.folders?.length}
          <div class="tiles" class:alone={!shown.length}>
            {#each stash.folders as f (f.id)}<Button class="ftile" icon="folder" data-testid="stash-folder" tip={f.path} onclick={() => openFolder(f)}>{f.name}</Button>{/each}
          </div>
        {/if}
        {#if !shown.length && !(view === 'stash' && stash?.folders?.length)}
            <p class="k-hint nomatch">
              {#if unknown}{reading || 'Reading the projects…'}
              {:else if q.trim() || picked.length || (pickedStatus.length && view !== 'stash')}Nothing here matches{q.trim() ? ` “${q.trim()}”` : ''}{picked.length ? ` with ${picked.join(', ')}` : ''}{view !== 'stash' && pickedStatus.length ? ` as ${pickedStatus.map((k) => (k === 'none' ? 'no status' : STATUSES.find(([x]) => x === k)?.[1])).join(' or ')}` : ''}.
              {:else if reading}{reading}
              {:else if folder?.dir}{listing?.missing ? '' : `No videos in ${folder.dir}.`}
              {:else if folder}Nothing in {folder.name} yet. Drag a card here, or use Move to folder in its menu.
              {:else if view === 'todo'}No open work. Every project is Final, and no linked folder has a video without a project.
              {:else if view === 'lib'}{library.error ? '' : 'No projects in the library yet. File > Move to library puts the open project here.'}
              {:else if view === 'stash'}{stash?.cards ? (byFolder ? 'No folders or scenes here.' : 'No Stash scenes match.') : stash?.error ? '' : 'Asking Stash…'}
              {:else}No projects yet. Open a video to start one.{/if}
            </p>
            {#if elsewhere.length || (q.trim() && view !== 'stash' && !unknown && client && libRoot)}
              <div class="tags elsewhere" data-testid="search-elsewhere">
                {#each elsewhere as x (x.id)}<Button size="sm" icon="search" onclick={() => searchIn(x.id)}>{x.n} in {x.name}</Button>{/each}
                {#if client && libRoot}<Button size="sm" icon="search" onclick={() => searchIn('stash')}>Search Stash</Button>{/if}
              </div>
            {/if}
        {/if}
        <div class="grid" class:list={asList} class:none={!shown.length} bind:this={gridEl} data-testid="project-cards" style:--cols={cols} style:--gap="{GAP}px" style:--columns={COLUMNS.map((x) => (wide(x) ? x[0] : '0')).join(' ')}>
          <i class="line" bind:clientHeight={bodyH}></i>
          {#if asList}
            <div class="cols" data-testid="list-head" style:width="{gridW}px">
              {#each COLUMNS as col, i (i)}
                {@const [, by, name] = col}
                {#if !wide(col)}<span></span>
                {:else if by && view !== 'stash'}<Button size="sm" variant="ghost" disabled={!sortable} iconRight={shownBy === by ? (dir > 0 ? 'arrow-up' : 'arrow-down') : undefined} onclick={() => setSort(by, sortBy === by && !sortReverse)}>{name}</Button>
                {:else}<span>{name || ''}</span>{/if}
              {/each}
            </div>
          {/if}
          <VirtualList bind:this={list} items={rows} rowHeight={rowH} overscan={2} bare shadows={false} {onrange}
            viewport={{ role: 'listbox', tabindex: 0, 'aria-label': viewName, 'aria-activedescendant': at >= 0 ? cardId(at) : undefined, 'data-has-active': at >= 0 || undefined, onscroll: (e) => { kept.y = e.currentTarget.scrollTop; } }}>
            {#snippet row(cs, r)}
              <div class="cards" class:list={asList}>
                {#each cs || [] as c, i (c.key)}
                  <LibraryCard card={c} list={asList} id={cardId(r * cols + i)} src={srcOf(c)} tip={tipFor(c)} open={isOpen(c)} inLib={!!c.lib || isLibraryPath(c.path, libRoot)} badges={sourceBadges(c)} adding={c.scene && adding[c.scene.id]}
                    selected={picks.has(c.key)} active={sel === c.key} onclick={(e) => cardDo(e, c)} onpointerdown={(e) => dragStart(e, c)}
                    onmenu={(e, at) => showContextMenu(at || e, menuItems(c, (at || e.currentTarget).closest('.card')))} />
                {/each}
              </div>
            {/snippet}
          </VirtualList>
        </div>
        {#if view === 'stash' && stash?.cards && stash.cards.length < stash.count}<p class="k-hint more" data-testid="stash-more">Loading more…</p>{/if}
      {/if}
    </section>
    {#if selected}
      <LibraryPanel {app} card={selected} still={selected.scene ? sthumbs[thumbKeyOf(selected)] : selected.o.thumb} items={menuItems(selected, null)}
        {client} {libRoot} {stashUrl} {drafts} onsaved={noteDetails} oncommitted={committed} onclose={() => one(null)} />
    {:else if chosen.length}
      <LibraryMany {app} cards={chosen} src={srcOf} menu={tidy(menuOfMany(chosen))} known={known} onsaved={noteDetails} onpagetags={pageTags} oncommitted={committed} onclose={() => one(null)} />
    {:else if !first}
      <aside class="panel empty-panel k-hint" data-testid="library-panel-empty">Click a card to see it here: its preview, actions, status and details. Shift or Ctrl and a click selects several. Double-click or Enter opens.</aside>
    {/if}
  </div>
  <p class="k-hint foot" data-testid="project-footer">Explicit content, legal age only · Free software under the GPL · No telemetry</p>
  {#if drag}{@const n = dragging(drag.c).length}<div class="ghost" style="left: {drag.x + 12}px; top: {drag.y + 8}px">{drag.over ? `Move ${n > 1 ? n + ' ' : ''}to ${lib.folders.find((f) => f.id === drag.over)?.name || ''}` : n > 1 ? `${n} videos` : drag.c.name}</div>{/if}
</div>

{#if tagging}
  <Popover bind:open={tagOpen} anchor={tagging.anchor} label="Add tag" title={`Tags of ${tagging.c.name}`} onclose={() => { tagging = null; }}>
    <div class="tagpop">
      {#if tagTags.length}<div class="ctags">{#each tagTags as t (t)}<Chip removable label={t} onremove={() => setLib(removeTag(lib, tagging.c, t))}>{t}</Chip>{/each}</div>{/if}
      <ComboBox options={allTags.filter((t) => !tagTags.some((x) => x.toLowerCase() === t.toLowerCase())).map((t) => ({ value: t, label: t }))} bind:value={tagText} allowCustom placeholder="Type a tag, Enter adds it" label="New tag" full onchange={commitTag} />
    </div>
  </Popover>
{/if}

<style>
  .home { position: relative; height: 100%; overflow: hidden; display: flex; flex-direction: column; gap: var(--space-5); padding: var(--space-6) var(--space-7) var(--space-4); background: radial-gradient(ellipse at 50% 0%, rgba(var(--reality-rgb), .05), transparent 55%), var(--bg); outline: none; }
  .home.dropping { outline: 2px dashed var(--reality); outline-offset: -10px; }
  .home.dragging { cursor: grabbing; user-select: none; }
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4) var(--space-6); }
  .brand { display: flex; align-items: center; gap: var(--space-4); color: var(--highlight); }
  .brand .mark :global(svg) { display: block; width: 24px; height: 24px; filter: drop-shadow(0 0 8px rgba(var(--highlight-rgb), .35)); }
  h1 { font: 500 var(--fs-6) var(--font-head, var(--font)); letter-spacing: .02em; color: var(--tx-hi); }
  .head :global(.filter) { width: 240px; }
  .sort { display: flex; gap: var(--space-2); margin-left: calc(var(--space-3) - var(--space-6)); }
  .sort.off { visibility: hidden; }
  .foot { text-align: center; }
  .acts { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-left: auto; }
  /* the search and the footer stay put; the folders, the cards and the panel each scroll on their own */
  .lib { display: grid; grid-template: minmax(0, 1fr) / 220px minmax(0, 1fr) 360px; gap: var(--space-6); flex: 1; min-height: 0; }
  .lib.first { grid-template-columns: 220px minmax(0, 1fr); }
  .folders { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; }
  .folders > :global(*) { flex: none; }
  .folders :global(.fold) { justify-content: flex-start; width: 100%; }
  .folders :global(.fold .k-button-label) { display: flex; flex: 1; min-width: 0; gap: var(--space-3); }
  .folders :global(.new) { color: var(--tx-mut); }
  .row { position: relative; display: flex; }
  .row :global(.pin) { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); opacity: 0; }
  .row:hover :global(.pin), .row.pinned :global(.pin), .row :global(.pin:focus-visible) { opacity: 1; }
  .row.pinned :global(.fold .k-button-label) { padding-right: 24px; }
  /* a folder's row: room for the arrow that opens its subfolders, one step in for each level */
  .tree :global(.fold) { padding-left: calc(24px + var(--depth, 0) * 14px); }
  .tree :global(.twist) { position: absolute; z-index: 1; left: calc(var(--depth, 0) * 14px); top: 50%; transform: translateY(-50%); }
  .sub:hover .count { visibility: visible; }
  .empty-panel { align-self: start; padding: var(--space-5); border: 1px dashed var(--line-1); border-radius: var(--radius); text-align: center; }
  /* a narrow window: no empty panel; a selected card's panel opens as a narrower column that pushes the cards aside */
  @media (max-width: 1100px) {
    .lib, .lib.first { grid-template-columns: 180px minmax(0, 1fr); gap: var(--space-5); }
    .lib.open { grid-template-columns: 180px minmax(0, 1fr) min(320px, 40vw); }
    .empty-panel { display: none; }
  }
  .home.dragging .folders :global([data-folder-drop]:hover) { outline: 2px dashed var(--reality); outline-offset: -2px; }
  .fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  .count { color: var(--tx-mut); font-size: var(--fs-1); }
  .row:hover .count { visibility: hidden; }   /* the pin's place */
  .sep { height: 1px; margin: var(--space-3) 0; background: var(--line-1); }
  .edit { padding: 2px 0; }
  /* 2 px inside: a selected card's outline is not cut by the scroll box */
  .content { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; padding: 2px 0 0 2px; }
  .content > :global(:not(.grid)) { flex: none; }
  .vhead { display: flex; align-items: center; gap: var(--space-4); min-width: 0; }
  .vhead h2 { font-size: var(--fs-4); color: var(--tx-hi); font-weight: 500; }
  .vname { flex: 1 1 260px; display: flex; align-items: center; gap: var(--space-4); min-width: 0; white-space: nowrap; }
  .vname > :global(*) { flex: none; }
  .vname > h2 { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .vname > .dir { flex: 0 1 auto; }
  .vhead .dir { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tags { display: flex; flex-wrap: wrap; gap: var(--space-2, 4px); }
  .vhead { flex-wrap: wrap; }
  .filters { flex: 0 1 auto; margin-left: auto; align-items: center; gap: var(--space-2, 4px); }
  .filters > .tags { display: contents; }
  .filters :global(.k-combobox) { width: 110px; }
  .n { color: var(--tx-mut); font-variant-numeric: tabular-nums; }
  .n.zero { opacity: .5; }
  .elsewhere { justify-content: center; }
  .note { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); color: var(--warn-ink, var(--warn)); }
  .grid { position: relative; flex: 1 1 0; min-height: 0; display: grid; --card-body: calc(6.4 * var(--fs-1) * 1.35 + 2 * var(--space-3)); }
  .grid.none { visibility: hidden; }
  .grid :global(.k-scroll-viewport) { scrollbar-gutter: stable; }
  .line { position: absolute; visibility: hidden; width: 0; height: var(--card-body); }
  .grid.list { grid-template-rows: auto minmax(0, 1fr); }
  .cols { display: grid; grid-template-columns: var(--columns); gap: 0 var(--space-4); align-items: center; box-sizing: border-box; padding-right: 32px; border-bottom: 1px solid var(--line-2, var(--line-1)); color: var(--tx-mut); font-size: var(--fs-1); }
  .cols > :global(*) { min-width: 0; overflow: hidden; }
  .cols :global(.k-button) { justify-content: flex-start; padding-inline: 0; }
  .cards.list { padding: 0; gap: 0; }
  .size { display: flex; align-items: center; width: 90px; }
  .cards { height: 100%; box-sizing: border-box; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: var(--gap); padding: 1px 1px calc(var(--gap) + 1px); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-3); max-height: 35%; overflow-y: auto; }
  .tiles.alone { max-height: none; }
  .content > .empty { flex: 1 1 0; min-height: 0; overflow-y: auto; }
  .empty { display: grid; place-content: center; justify-items: center; gap: var(--space-4); color: var(--tx-mut); text-align: center; }
  .starts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-3); }
  .empty p { max-width: 460px; }
  .more { text-align: center; }
  .crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 4px); color: var(--tx-mut); }
  .tiles :global(.ftile) { justify-content: flex-start; min-width: 0; padding-block: var(--space-5); }
  .ghost { position: fixed; z-index: 50; pointer-events: none; padding: 2px 8px; border-radius: var(--radius); background: var(--bg-raised); border: 1px solid var(--line-3); color: var(--tx-hi); font-size: var(--fs-1); }
  .tagpop { display: grid; gap: var(--space-4); width: 260px; }
</style>
