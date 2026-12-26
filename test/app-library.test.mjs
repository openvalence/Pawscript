// paw-01iz: the Projects page's library (src/app/library.js): folders, linked disk folders and tags, kept in the
// 'library' setting. Pure model; the page is ProjectPage.svelte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropped, foldersIn } from '../src/app/sources.js';
import { revealLabel } from '../src/app/project-logic.js';
import { readLibrary, addFolder, renameFolder, linkFolder, deleteFolder, moveTo, addTag, removeTag, touchItem, moveItem, forgetItem,
  viewCards, linkedCards, filterCards, tagsOf, cleanTag, sortCards, folderTree, treeRows, addDir } from '../src/app/library.js';

const card = (path, x = {}) => ({ key: path.toLowerCase(), path, kind: 'project', name: path.split('/').pop(), video: null, openedAt: 0, ...x });

test('a missing or corrupt index reads as an empty library', () => {
  for (const raw of [undefined, null, 'garbage', 42, [], { folders: 'x', items: 7 }, { folders: [null, { id: 1 }], items: [null, { path: 3 }] }])
    assert.deepEqual(readLibrary(raw), { folders: [], items: [] });
});

test('reading keeps good folders and items, drops dangling folder ids and empty items', () => {
  const lib = readLibrary({
    folders: [{ id: 'a', name: 'Set A', dir: 'C:/clips' }, { id: 'b', name: 'B', dir: '' }],
    items: [{ path: 'C:/p/x.pawproj', folder: 'a', tags: ['solo', ' Solo ', ''] }, { path: 'C:/p/y.pawproj', folder: 'gone', tags: [] }, { path: 'C:/p/z.pawproj', folder: 'gone', tags: ['t'] }],
  });
  assert.deepEqual(lib.folders, [{ id: 'a', name: 'Set A', dir: 'C:/clips' }, { id: 'b', name: 'B' }]);
  assert.deepEqual(lib.items.map((i) => [i.path, i.folder, i.tags]), [['C:/p/x.pawproj', 'a', ['solo']], ['C:/p/z.pawproj', null, ['t']]]);
});

test('folders: add, rename, link, unlink, delete (its projects lose the folder, nothing else)', () => {
  let lib = addFolder(readLibrary(null), { id: 'f1', name: '  Favorites ' });
  lib = addFolder(lib, { id: 'f2', name: '' });
  assert.deepEqual(lib.folders.map((f) => f.name), ['Favorites', 'New folder']);
  lib = renameFolder(lib, 'f2', 'Clips');
  lib = renameFolder(lib, 'f2', '   ');   // an empty name keeps the old one
  assert.equal(lib.folders[1].name, 'Clips');
  lib = linkFolder(lib, 'f2', 'D:/clips');
  assert.equal(lib.folders[1].dir, 'D:/clips');
  lib = moveTo(lib, card('C:/p/a.pawproj'), 'f1');
  lib = addTag(moveTo(lib, card('C:/p/b.pawproj'), 'f1'), card('C:/p/b.pawproj'), 'keep');
  lib = deleteFolder(lib, 'f1');
  assert.deepEqual(lib.folders.map((f) => f.id), ['f2']);
  assert.deepEqual(lib.items.map((i) => [i.path, i.folder, i.tags]), [['C:/p/b.pawproj', null, ['keep']]]);
  lib = linkFolder(lib, 'f2', null);
  assert.equal('dir' in lib.folders[0], false);
});

test('a project sits in at most one folder; moving to none drops an untagged item', () => {
  let lib = addFolder(addFolder(readLibrary(null), { id: 'a', name: 'A' }), { id: 'b', name: 'B' });
  const c = card('C:/p/a.pawproj', { video: 'C:/v/a.mp4', thumb: 'T', summary: { points: 3 } });
  lib = moveTo(lib, c, 'a');
  lib = moveTo(lib, { ...c, path: 'c:\\P\\A.pawproj' }, 'b');   // same file, other spelling
  assert.equal(lib.items.length, 1);
  assert.equal(lib.items[0].folder, 'b');
  assert.equal(lib.items[0].video, 'C:/v/a.mp4');   // the card's facts are kept for when it leaves the recent list
  assert.equal(lib.items[0].thumb, 'T');
  assert.equal(moveTo(lib, c, 'nope').items.length, 0);   // an unknown folder = none
  assert.equal(moveTo(lib, c, null).items.length, 0);
});

test('tags: free text, trimmed, case-insensitive once, removable', () => {
  assert.equal(cleanTag('  big   knot '), 'big knot');
  assert.equal(cleanTag('   '), '');
  const c = card('C:/p/a.pawproj');
  let lib = addTag(readLibrary(null), c, 'Solo');
  lib = addTag(lib, c, 'solo');
  lib = addTag(lib, c, 'feral');
  lib = addTag(lib, c, ' ');
  assert.deepEqual(lib.items[0].tags, ['Solo', 'feral']);
  lib = removeTag(lib, c, 'SOLO');
  assert.deepEqual(lib.items[0].tags, ['feral']);
  assert.equal(removeTag(lib, c, 'feral').items.length, 0);
});

test('touchItem refreshes a filed project\'s facts and leaves others alone', () => {
  const lib = addTag(readLibrary(null), card('C:/p/a.pawproj', { openedAt: 1 }), 'x');
  assert.equal(touchItem(lib, card('C:/p/other.pawproj')), lib);
  const t = touchItem(lib, { path: 'C:/p/a.pawproj', kind: 'project', openedAt: 9, thumb: 'new.jpg' });
  assert.equal(t.items[0].openedAt, 9);
  assert.equal(t.items[0].thumb, 'new.jpg');
  assert.deepEqual(t.items[0].tags, ['x']);
});

test('views: Recent = the recent cards in their order, All = recent plus filed, a folder = its own', () => {
  let lib = addFolder(readLibrary(null), { id: 'f', name: 'F' });
  const old = card('C:/p/old.pawproj', { name: 'old.mp4', video: 'C:/v/old.mp4', openedAt: 5 });
  lib = addTag(moveTo(lib, old, 'f'), old, 'gold');                // fell off the recent list since
  const recent = [card('C:/p/b.pawproj', { openedAt: 30 }), card('C:/p/a.pawproj', { openedAt: 20 })];
  lib = moveTo(lib, recent[1], 'f');
  const r = viewCards('recent', { cards: recent, lib });
  assert.deepEqual(r.map((c) => c.path), ['C:/p/b.pawproj', 'C:/p/a.pawproj']);
  assert.equal(r[1].folder, 'f');
  const all = viewCards('all', { cards: recent, lib });
  assert.deepEqual(all.map((c) => c.name), ['a.pawproj', 'b.pawproj', 'old']);   // by name
  const f = viewCards('f', { cards: recent, lib });
  assert.deepEqual(f.map((c) => c.path), ['C:/p/a.pawproj', 'C:/p/old.pawproj']);
  assert.deepEqual(f[1].tags, ['gold']);
  assert.equal(f[0].openedAt, 20);   // the recent card's live facts win over the stored copy
});

test('a linked folder lists its videos: known projects as themselves, the rest as plain videos', () => {
  const D = 'D:/clips';
  const listing = [
    { name: 'alpha.mp4', path: `${D}/alpha.mp4`, is_dir: false },
    { name: 'alpha.pawproj', path: `${D}/alpha.pawproj`, is_dir: false },
    { name: 'bravo.MKV', path: `${D}/bravo.MKV`, is_dir: false },
    { name: 'charlie.webm', path: `${D}/charlie.webm`, is_dir: false },
    { name: 'delta.mp4', path: `${D}/delta.mp4`, is_dir: false },
    { name: 'notes.txt', path: `${D}/notes.txt`, is_dir: false },
    { name: 'sub', path: `${D}/sub`, is_dir: true },
  ];
  const known = [
    card('C:/projects/bravo.pawproj', { name: 'bravo.MKV', video: 'd:\\clips\\bravo.mkv', openedAt: 7 }),   // kept in the projects folder
    { ...card(`${D}/charlie.webm`, { kind: 'video', video: `${D}/charlie.webm` }), openedAt: 4 },        // a recent video entry
  ];
  const out = linkedCards(listing, known);
  assert.deepEqual(out.map((c) => [c.name, c.kind, c.path, !!c.plain]), [
    ['alpha', 'project', `${D}/alpha.pawproj`, false],
    ['bravo.MKV', 'project', 'C:/projects/bravo.pawproj', false],
    ['charlie.webm', 'video', `${D}/charlie.webm`, false],
    ['delta', 'video', `${D}/delta.mp4`, true],
  ]);
  assert.equal(out[1].openedAt, 7);
  assert.equal(out[0].video, `${D}/alpha.mp4`);
});

test('a project belongs to the video beside it, not to one of the same name in a subfolder', () => {
  const f = (path) => ({ name: path.split('/').pop(), path, is_dir: false });
  const out = linkedCards(['D:/v/a.mp4', 'D:/v/a.pawproj', 'D:/v/one/a.mp4'].map(f));
  assert.deepEqual(out.map((c) => [c.kind, c.path]).sort(), [['project', 'D:/v/a.pawproj'], ['video', 'D:/v/one/a.mp4']]);
});

test('a linked folder view merges its listing with what was filed into it, once each', () => {
  let lib = linkFolder(addFolder(readLibrary(null), { id: 'f', name: 'F' }), 'f', 'D:/clips');
  const p = card('C:/projects/x.pawproj', { name: 'x.mp4', video: 'E:/elsewhere/x.mp4' });
  lib = moveTo(lib, p, 'f');
  lib = moveTo(lib, card('D:/clips/a.mp4', { kind: 'video', name: 'a.mp4', video: 'D:/clips/a.mp4' }), 'f');
  const listing = [{ name: 'a.mp4', path: 'D:/clips/a.mp4', is_dir: false }];
  const v = viewCards('f', { cards: [], lib, listing });
  assert.deepEqual(v.map((c) => c.name), ['a', 'x']);
  assert.equal(v[0].folder, 'f');
});

test('filter: the search matches name and tags, every picked tag must be on the card', () => {
  const cs = [{ name: 'alpha.mp4', tags: ['solo', 'Feral'] }, { name: 'bravo.mp4', tags: ['duo'] }, { name: 'solo run.mp4', tags: [] }];
  assert.deepEqual(filterCards(cs, { q: 'SOLO' }).map((c) => c.name), ['alpha.mp4', 'solo run.mp4']);
  assert.deepEqual(filterCards([{ name: 'x', tags: [], summary: { details: { tags: ['Beach'] } } }, { name: 'y', tags: [] }], { q: 'beach' }).map((c) => c.name), ['x'], "a tag from the project's own details, shown on its card, is searched too");
  assert.deepEqual(filterCards(cs, { tags: ['feral'] }).map((c) => c.name), ['alpha.mp4']);
  assert.deepEqual(filterCards(cs, { tags: ['solo', 'duo'] }).map((c) => c.name), []);
  assert.deepEqual(filterCards(cs, { q: 'bra', tags: [] }).map((c) => c.name), ['bravo.mp4']);
  assert.deepEqual(tagsOf(cs), ['duo', 'Feral', 'solo']);
});

test('search: every word somewhere in the title, file name, tags, creator, performers, status or folder (paw-sazt9)', () => {
  const c = (name, path, x = {}) => ({ key: path, name, path, tags: [], ...x });
  const cs = [
    c('Amber Ferry', 'D:/media/Shelf/2026/Commissions/af_01.pawproj', { status: 'draft', tags: ['gift'], summary: { details: { title: 'Amber Ferry', creator: 'Oddfield', performers: ['Ada Quill'], tags: ['night'] } } }),
    c('Copper Tide', 'D:/media/Shelf/2025/ct.pawproj', { status: 'wip', folder: 'g', summary: { details: { creator: 'Oddfield', tags: ['day'] } } }),
    c('b.mp4', 'D:/media/Shelf/2025/b.mp4', { plain: true }),
  ];
  const find = (q, o = {}) => filterCards(cs, { q, base: 'D:\\media\\Shelf', folders: [{ id: 'g', name: 'Pack 3' }], ...o }).map((x) => x.name);
  assert.deepEqual(find('oddfield'), ['Amber Ferry', 'Copper Tide']);
  assert.deepEqual(find('oddfield night draft'), ['Amber Ferry']);
  for (const q of ['af_01', 'ada', 'commissions', 'GIFT  ferry']) assert.deepEqual(find(q), ['Amber Ferry'], q);
  assert.deepEqual(find('2025'), ['Copper Tide', 'b.mp4']);
  assert.deepEqual(find('pack'), ['Copper Tide']);
  assert.deepEqual(find('media'), [], 'the folders above the linked one are the same for every card: not searched');
  assert.deepEqual(find('', { status: ['new'] }), ['b.mp4']);
  assert.deepEqual(find('', { status: ['none'] }), [], 'a video without a project is not a project without a status');
});

test('sortCards by creator and by folder: names as people count, cards without one last (paw-sazt9)', () => {
  const c = (name, creator, path) => ({ name, path, summary: creator ? { details: { creator } } : null });
  const list = [c('a', 'Studio 10', 'D:/x/b/a.mp4'), c('b', 'Studio 2', 'D:/x/a/b.mp4'), c('c', null, 'D:/x/a/c.mp4')];
  assert.deepEqual(sortCards(list, 'creator').map((x) => x.name), ['b', 'a', 'c']);
  assert.deepEqual(sortCards(list, 'creator', true).map((x) => x.name), ['a', 'b', 'c']);
  assert.deepEqual(sortCards(list, 'folder').map((x) => x.name), ['b', 'c', 'a']);
});

test('a dropped folder is linked once, named after itself; the system names the folder window (paw-sazt9)', async () => {
  const one = addDir(readLibrary(null), '/media/shelf/'), two = addDir(one.lib, '/media/Shelf');
  assert.deepEqual(one.lib.folders.map((f) => [f.name, f.dir]), [['shelf', '/media/shelf/']]);
  assert.equal(addDir(readLibrary(null), 'D:\\Videos\\set').lib.folders[0].name, 'set');
  assert.ok(two.id);
  assert.deepEqual(await foldersIn({ stat: async (p) => { if (p === 'gone') throw new Error('x'); return { is_dir: !p.includes('.') }; } }, ['/a', '/b.mp4', 'gone']), ['/a']);
  assert.deepEqual(['Macintosh; Intel Mac OS X', 'Windows NT 10.0', 'X11; Linux x86_64'].map(revealLabel), ['Reveal in Finder', 'Show in Explorer', 'Show in folder']);
});

test('folderTree: the subfolders that hold videos, each with its count, for either separator (paw-sazt9)', () => {
  const f = (p) => ({ path: p, name: p.split(/[\\/]/).pop(), is_dir: false });
  for (const s of ['/', '\\']) {
    const at = (p) => p.replaceAll('/', s), t = folderTree([f(at('D:/Shelf/a.mp4')), f(at('D:/Shelf/2026/New/b.mp4')), f(at('D:/Shelf/2026/New/c.mkv')), f(at('D:/Shelf/2026/New/c.funscript')), f(at('D:/Shelf/2025/d.mp4')), { path: at('D:/Shelf/Empty'), name: 'Empty', is_dir: true }], at('D:/Shelf/'));
    const rows = (open) => treeRows(t, open).map(({ node, depth }) => [node.name, node.n, depth]);
    assert.equal(t.n, 4);
    assert.deepEqual(rows(() => false), [['2025', 1, 0], ['2026', 2, 0]]);
    assert.deepEqual(rows((k) => k === 'd:/shelf/2026'), [['2025', 1, 0], ['2026', 2, 0], ['New', 2, 1]]);
    assert.equal(t.by.get('d:/shelf/2026/new').dir, at('D:/Shelf/2026/New'));
  }
});

test('To do: unsaved work, then as last opened, then the videos nothing was made for; a subfolder lists its own videos alone (paw-sazt9)', () => {
  const lib = readLibrary({ folders: [{ id: 'g', name: 'G', dir: 'D:/s' }], items: [{ path: 'D:/p/filed.pawproj', folder: 'g', tags: [], openedAt: 5 }] });
  const cards = [card('D:/p/old.pawproj', { openedAt: 1 }), card('D:/p/new.pawproj', { openedAt: 9 }), card('D:/p/lost.pawproj', { openedAt: 2, unsaved: true })];
  const listing = ['b.mp4', 'a.mp4'].map((n) => ({ path: 'D:/s/' + n, name: n, is_dir: false }));
  assert.deepEqual(viewCards('todo', { cards, lib, listing }).map((c) => c.path.split('/').pop()), ['lost.pawproj', 'new.pawproj', 'filed.pawproj', 'old.pawproj', 'a.mp4', 'b.mp4']);
  assert.equal(viewCards('g', { cards, lib, listing }).length, 3);
  assert.equal(viewCards('g', { cards, lib, listing, branch: true }).length, 2);
});

test('duplicate folder ids keep the first (a keyed each would throw), facts are typed, tags capped', () => {
  const lib = readLibrary({
    folders: [{ id: 'a', name: 'A' }, { id: 'a', name: 'A again' }],
    items: [{ path: 'C:/p/x.pawproj', folder: 'a', tags: Array.from({ length: 80 }, (_, i) => 't' + i), video: 7, summary: 'x', thumb: 'T', openedAt: '5', kind: 'project', junk: { big: 1 } }],
  });
  assert.deepEqual(lib.folders, [{ id: 'a', name: 'A' }]);
  const it = lib.items[0];
  assert.equal(it.tags.length, 50);
  assert.deepEqual(Object.keys(it).sort(), ['folder', 'kind', 'path', 'tags', 'thumb']);
});

test('moveItem: a project saved under a new name keeps its folder and tags; forgetItem drops the entry', () => {
  let lib = addFolder(readLibrary(null), { id: 'f', name: 'F' });
  const c = card('C:/p/old.pawproj');
  lib = addTag(moveTo(lib, c, 'f'), c, 'keep');
  const m = moveItem(lib, 'c:\\p\\OLD.pawproj', 'D:/q/new.pawproj');
  assert.deepEqual(m.items.map((i) => [i.path, i.folder, i.tags]), [['D:/q/new.pawproj', 'f', ['keep']]]);
  assert.equal(moveItem(lib, 'C:/p/none.pawproj', 'D:/x.pawproj'), lib);   // not filed: the same lib
  assert.equal(moveItem(lib, 'C:/p/old.pawproj', 'c:/P/old.pawproj'), lib);   // same file
  // the new path already filed: the moved entry wins, once
  const both = addTag(lib, card('D:/q/new.pawproj'), 'other');
  assert.deepEqual(moveItem(both, 'C:/p/old.pawproj', 'D:/q/new.pawproj').items.map((i) => [i.path, i.tags]), [['D:/q/new.pawproj', ['keep']]]);
  assert.equal(forgetItem(lib, 'C:/P/OLD.pawproj').items.length, 0);
});

test('touchItem with the same facts returns the same lib (no settings write)', () => {
  const lib = addTag(readLibrary(null), card('C:/p/a.pawproj', { openedAt: 1, summary: { points: 3 } }), 'x');
  assert.equal(touchItem(lib, { path: 'C:/p/a.pawproj', kind: 'project', openedAt: 1, summary: { points: 3 } }), lib);
});

test('sortCards: by what the card shows; a card without the value goes last in both directions', () => {
  const c = (name, x = {}) => card(`C:/p/${name}.pawproj`, { name, ...x });
  const list = [c('Clip 10', { openedAt: 5, summary: { durationMs: 1000 } }), c('clip 2', { durationMs: 9000, status: 'final' }), c('Alpha', { openedAt: 9, status: 'wip' })];
  const names = (by, reverse) => sortCards(list, by, reverse).map((x) => x.name);
  assert.deepEqual(names('title'), ['Alpha', 'clip 2', 'Clip 10']);
  assert.deepEqual(names('title', true), ['Clip 10', 'clip 2', 'Alpha']);
  assert.deepEqual(names('opened'), ['Alpha', 'Clip 10', 'clip 2']);
  assert.deepEqual(names('opened', true), ['Clip 10', 'Alpha', 'clip 2']);
  assert.deepEqual(names('duration'), ['clip 2', 'Clip 10', 'Alpha']);
  assert.deepEqual(names('duration', true), ['Clip 10', 'clip 2', 'Alpha']);
  assert.deepEqual(names('status'), ['Alpha', 'clip 2', 'Clip 10']);
  assert.deepEqual(names('status', true), ['clip 2', 'Alpha', 'Clip 10']);
  assert.deepEqual(names('nonsense'), names('title'));
});

test('tagsOf: every tag of the library, past the 50 one card can have', () => {
  assert.equal(tagsOf(Array.from({ length: 80 }, (_, i) => ({ tags: ['t' + i] }))).length, 80);
});

test('a tagged project in a linked folder keeps what its recent card knows: the changes kept from a crash, the pin', () => {
  const p = 'D:/v/a.pawproj', video = 'D:/v/a.mp4', listing = [video, p].map((path) => ({ path, name: path.split('/').pop(), is_dir: false, size: 1, mtime_ms: 1 }));
  const live = { key: p.toLowerCase(), path: p, kind: 'project', name: 'a', video, openedAt: 2, pinned: true, autosave: { id: 'x' }, unsaved: false };
  let lib = addDir(readLibrary(null), 'D:/v').lib;
  const id = lib.folders[0].id;
  const [before] = viewCards(id, { cards: [live], lib, listing });
  lib = addTag(lib, live, 'night');
  const [after] = viewCards(id, { cards: [live], lib, listing });
  assert.deepEqual([before.autosave, before.pinned], [{ id: 'x' }, true]);
  assert.deepEqual([after.autosave, after.pinned, after.tags], [{ id: 'x' }, true, ['night']]);
});

test('files dropped from a network share (Linux): the desktop\'s own path for them, and one without a path is named', async () => {
  const said = [], asked = [], real = { 'smb://nas/v/a b.mp4': '/run/user/1000/kio-fuse/smb/nas/v/a b.mp4' };
  const app = { toast: (t) => said.push(t), backend: { localPaths: async (l) => { asked.push(l); return l.map((p) => real[p] || p); } } };
  assert.deepEqual(await dropped(app, ['C:\\v\\a.mp4', '\\\\nas\\v\\a.mp4', '/home/me/a.mp4']), ['C:\\v\\a.mp4', '\\\\nas\\v\\a.mp4', '/home/me/a.mp4']);
  assert.deepEqual([asked, said, await dropped(app, undefined)], [[], [], []], 'ordinary paths ask nothing');
  assert.deepEqual(await dropped(app, ['smb://nas/v/a b.mp4', '/home/me/a.mp4']), ['/run/user/1000/kio-fuse/smb/nas/v/a b.mp4', '/home/me/a.mp4']);
  assert.equal(said.length, 0);
  assert.deepEqual(await dropped(app, ['sftp://far/b.mp4']), []);
  assert.match(said[0], /b\.mp4/);
});
