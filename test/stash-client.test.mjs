// paw-tghb8: library mode's Stash client (src/lib/stash.js) against the Node fake Stash (test/fake-stash.mjs) over
// HTTP: browsing (search, tags, has a script, no Paw yet, paging), the scene cards, the lookup by oshash, a refused key,
// the path pairs and the guess of them from Stash's library roots.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeStash, graphqlOver } from './fake-stash.mjs';
import { SCENES_PER_PAGE, SORTS, sortArgs, trailTo, scenePager, stashClient, sceneCard, mapPath, toStashPath, guessMappings } from '../src/lib/stash.js';

const fakes = [];
after(() => Promise.all(fakes.map((f) => f.close())));
const start = async (opts) => { const f = await startFakeStash({ key: 'k1', ...opts }); fakes.push(f); return f; };
const be = (key = 'k1') => ({ stashGraphql: graphqlOver(key) });

// 45 synthetic scenes: scene n holds /data/clip-n.mp4; scene 1 has no title; every third has a script, every fifth tag 3;
// scene 2 also holds its Paw file under the view.
const oshash = (n) => n.toString(16).padStart(16, '0');
function library() {
  const scenes = [], files = [];
  for (let n = 1; n <= 45; n++) {
    scenes.push({ id: String(n), title: n === 1 ? null : `clip-${n}`, interactive: n % 3 === 0, tags: n % 5 === 0 ? [{ id: '3', name: 'tag-3' }] : [], t: 1700000000 + n });
    files.push({ id: String(100 + n), path: `/data/clip-${n}.mp4`, size: 1000 + n, oshash: oshash(n), sceneId: String(n), duration: 60 + n });
  }
  files.push({ id: '200', path: '/pawview/clip-2/clip-2.mp4', size: 1002, oshash: oshash(2), sceneId: '2' });
  return { scenes, files, roots: ['/data'] };
}

test('version and config', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  assert.equal(await c.version(), 'v0.32.1');
  const cfg = await c.config();
  assert.deepEqual(cfg.roots, ['/data']);
  assert.equal(cfg.trash, '');
  assert.equal(cfg.defaults.scanGenerateCovers, true);
});

test('scenes: search, tag, has a script, paging', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  const p1 = await c.scenes({});
  assert.equal(SCENES_PER_PAGE, 40);
  assert.equal(p1.count, 45);
  assert.equal(p1.scenes.length, 40);
  const p2 = await c.scenes({ page: 2 });
  assert.equal(p2.scenes.length, 5);
  assert.equal(new Set([...p1.scenes, ...p2.scenes].map((s) => s.id)).size, 45);
  const q = await c.scenes({ q: 'clip-4' });
  assert.deepEqual(q.scenes.map((s) => s.title).sort(), ['clip-4', 'clip-40', 'clip-41', 'clip-42', 'clip-43', 'clip-44', 'clip-45']);
  const i = await c.scenes({ interactive: true });
  assert.equal(i.count, 15);
  assert.ok(i.scenes.every((s) => s.interactive));
  const t = await c.scenes({ tagIds: ['3'] });
  assert.equal(t.count, 9);
  const sent = f.seen.filter((r) => /findScenes/.test(r.query)).at(-1).variables;
  assert.deepEqual(sent.scene_filter.tags, { value: ['3'], modifier: 'INCLUDES' });
  assert.deepEqual({ sort: sent.filter.sort, direction: sent.filter.direction, per_page: sent.filter.per_page }, { sort: 'created_at', direction: 'DESC', per_page: 40 });
});

test('no Paw yet', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  const r = await c.scenes({ noPaw: true, viewRoot: '/pawview', page: 1 });
  assert.equal(r.count, 44);
  const all = [...r.scenes, ...(await c.scenes({ noPaw: true, viewRoot: '/pawview', page: 2 })).scenes];
  assert.equal(all.length, 44);
  assert.ok(!all.some((s) => s.id === '2'));
});

test('sceneCard', async () => {
  const f = await start(library());
  const { scenes } = await stashClient(be(), f.url).scenes({ viewRoot: '/pawview', sort: 'title' });
  const one = scenes.find((s) => s.id === '1'), two = scenes.find((s) => s.id === '2');
  assert.deepEqual(two, { id: '2', title: 'clip-2', basename: 'clip-2.mp4', size: 1002, durationMs: 62000, oshash: oshash(2), fileId: '102', stashPath: '/data/clip-2.mp4', interactive: false, hasPaw: true, thumbT: '1700000002', tags: [] });
  assert.equal(one.title, 'clip-1.mp4');
  assert.equal(one.hasPaw, false);
  assert.equal(sceneCard({ id: '9', files: [{ id: '1', path: '/a/x.mp4', basename: 'x.mp4', size: 9, duration: 12.3456, fingerprints: [] }] }).durationMs, 12346);
  // a view root that only shares a prefix is not the view
  assert.equal(sceneCard({ id: '9', files: [{ id: '1', path: '/pawviewer/x.mp4', basename: 'x.mp4', size: 9, fingerprints: [] }] }, '/pawview').hasPaw, false);
});

test('filesByOshash', async () => {
  const f = await start(library());
  const got = await stashClient(be(), f.url).filesByOshash(oshash(2));
  assert.deepEqual(got.map((x) => [x.id, x.path, x.sceneIds]).sort(), [['102', '/data/clip-2.mp4', ['2']], ['200', '/pawview/clip-2/clip-2.mp4', ['2']]]);
});

test('wrong key', async () => {
  const f = await start(library());
  await assert.rejects(stashClient(be('k2'), f.url).version(), { code: 'unauthorized' });
});

test('scan, job, primary, delete, trash', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  const { defaults } = await c.config();
  const id = await c.scan(['/pawview'], defaults);
  assert.equal((await c.job(id)).status, 'FINISHED');
  assert.equal(await c.job('999'), null);
  const sent = f.seen.find((r) => /metadataScan/.test(r.query)).variables.input;
  assert.deepEqual(sent.paths, ['/pawview']);
  assert.equal(sent.scanGenerateCovers, true);
  await assert.rejects(c.deleteFiles(['102']), { code: 'stash', message: /cannot delete primary file/ });
  await c.setPrimary('2', '200');
  await c.deleteFiles(['102']);
  assert.deepEqual(f.state.files.filter((x) => x.sceneId === '2').map((x) => x.id), ['200']);
  await c.setTrash('/trash');
  assert.equal(f.state.trash, '/trash');
  assert.deepEqual(f.seen.find((r) => /configureGeneral/.test(r.query)).variables.input, { deleteTrashPath: '/trash' });
});

test('mapPath', () => {
  const pairs = [{ stash: '/data', local: 'D:/share/data' }, { stash: '/data/paw', local: 'P:/paw' }];
  assert.equal(mapPath(pairs, '/data/a/clip.mp4'), 'D:/share/data/a/clip.mp4');
  assert.equal(mapPath(pairs, '/data/paw/x.paw'), 'P:/paw/x.paw');
  assert.equal(mapPath(pairs, '/other/clip.mp4'), null);
  assert.equal(mapPath(pairs, '/database/clip.mp4'), null);
  assert.equal(mapPath(pairs, '/DATA/clip.mp4'), null); // the Stash side is case-sensitive
  assert.equal(toStashPath(pairs, 'P:\\paw\\x.paw'), '/data/paw/x.paw');
  assert.equal(toStashPath(pairs, 'd:\\share\\data\\a\\clip.mp4'), '/data/a/clip.mp4');
  assert.equal(toStashPath(pairs, 'C:/clips/clip.mp4'), null);
  // a row he added and hasn't filled (or half filled) maps nothing, either way
  const blanks = [...pairs, { stash: '', local: '' }, { stash: '/other', local: '' }, { stash: '', local: 'C:/clips' }];
  assert.equal(mapPath(blanks, '/other/clip.mp4'), null);
  assert.equal(mapPath(blanks, '/data/a/clip.mp4'), 'D:/share/data/a/clip.mp4');
  assert.equal(toStashPath(blanks, 'C:/clips/clip.mp4'), null);
});

test('guessMappings', async () => {
  const f = await start({ roots: ['/data/media'], scenes: [{ id: '1', title: 'clip-1' }], files: [{ id: '11', path: '/data/media/a/clip-1.mp4', size: 200003, oshash: oshash(1), sceneId: '1' }] });
  const c = stashClient(be(), f.url);
  const fs = (size) => ({
    stashGraphql: graphqlOver('k1'),
    // an empty card reader or optical drive rejects (ERROR_NOT_READY), it is not NotFound
    async exists(p) { if (p === 'E:/') throw new Error('The device is not ready. (os error 21)'); return p === 'C:/' || p === 'S:/'; },
    async stat(p) { return p === 'S:/media/a/clip-1.mp4' ? { exists: true, is_file: true, size } : { exists: false, is_file: false, size: 0 }; },
  });
  assert.deepEqual(await guessMappings(fs(200003), c), [{ stash: '/data/media', local: 'S:/media' }]);
  assert.deepEqual(await guessMappings(fs(200004), c), []);
});

test('sort by: the sort field and direction asked, and the order Stash answers', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  const sent = () => f.seen.filter((r) => /findScenes/.test(r.query)).at(-1).variables.filter;
  const ids = async (sort, extra) => (await c.scenes({ sort, ...extra })).scenes.map((s) => s.id);
  assert.deepEqual(SORTS.map((s) => s[0]), ['added', 'title', 'duration', 'rating', 'path', 'random']);
  assert.deepEqual((await ids('added')).slice(0, 2), ['45', '44']);
  assert.deepEqual([sent().sort, sent().direction], ['created_at', 'DESC']);
  assert.equal((await ids('title'))[0], '1');   // clip-1.mp4 has no title: sorted by title it is first as '' is
  assert.deepEqual([sent().sort, sent().direction], ['title', 'ASC']);
  assert.deepEqual((await ids('duration')).slice(0, 2), ['45', '44']);
  assert.deepEqual([sent().sort, sent().direction], ['duration', 'DESC']);
  await ids('rating'); assert.deepEqual([sent().sort, sent().direction], ['rating', 'DESC']);
  assert.deepEqual((await ids('path')).slice(0, 3), ['1', '10', '11']);
  assert.deepEqual([sent().sort, sent().direction], ['path', 'ASC']);
  // random: one seed is one order across pages (no scene twice, none missed); another seed another order
  const seen = [...(await ids('random', { seed: 7, page: 1 })), ...(await ids('random', { seed: 7, page: 2 }))];
  assert.equal(sent().sort, 'random_7');
  assert.equal(new Set(seen).size, 45);
  assert.deepEqual(seen.slice(0, 40), await ids('random', { seed: 7 }));
  assert.notDeepEqual(await ids('random', { seed: 8 }), await ids('random', { seed: 7 }));
  assert.deepEqual(sortArgs('nonsense'), { sort: 'created_at', direction: 'DESC' });
});

// /data/a/{x1,x2}.mp4, /data/a/deep/y.mp4, /data/b/z.mp4, /data/top.mp4, and a second root /more/m.mp4
function tree() {
  const paths = ['/data/a/x1.mp4', '/data/a/x2.mp4', '/data/a/deep/y.mp4', '/data/b/z.mp4', '/data/top.mp4', '/more/m.mp4'];
  return {
    roots: ['/data/', '/more'],
    scenes: paths.map((p, i) => ({ id: String(i + 1), title: p.split('/').pop(), interactive: i === 1, tags: [] })),
    files: paths.map((path, i) => ({ id: String(10 + i), path, size: 10 + i, oshash: oshash(i + 1), sceneId: String(i + 1) })),
  };
}

test('by folder: roots first, then the folders inside one, and the scenes directly in it', async () => {
  const f = await start(tree());
  const c = stashClient(be(), f.url);
  const roots = await c.folders();
  assert.deepEqual(roots.map((r) => [r.id, r.name]), [['/data', '/data'], ['/more', '/more']]);   // config order, a trailing slash trimmed
  assert.deepEqual(f.seen.filter((r) => /findFolders/.test(r.query)).at(-1).variables.folder_filter,
    { path: { value: '^(?:/data|/more)$', modifier: 'MATCHES_REGEX' } });
  assert.deepEqual((await c.folders('/data')).map((x) => x.name), ['a', 'b']);
  assert.deepEqual(f.seen.filter((r) => /findFolders/.test(r.query)).at(-1).variables.folder_filter, { parent_folder: { value: ['/data'], modifier: 'INCLUDES' } });
  assert.deepEqual((await c.folders('/data/a')).map((x) => x.name), ['deep']);
  assert.deepEqual(await c.folders('/data/b'), []);
  // scenes directly in a folder, not the ones in its subfolders; the other filters still apply
  const titles = async (a) => (await c.scenes({ folderId: '/data/a', sort: 'title', ...a })).scenes.map((s) => s.title);
  assert.deepEqual(await titles(), ['x1.mp4', 'x2.mp4']);
  assert.deepEqual(f.seen.filter((r) => /findScenes/.test(r.query)).at(-1).variables.scene_filter.files_filter, { parent_folder: { value: ['/data/a'], modifier: 'INCLUDES' } });
  assert.deepEqual(await titles({ interactive: true }), ['x2.mp4']);
  assert.deepEqual(await titles({ q: 'x1' }), ['x1.mp4']);
  assert.deepEqual((await c.scenes({ folderId: '/data' })).scenes.map((s) => s.title), ['top.mp4']);
  assert.equal((await c.scenes({})).count, 6);   // no folder: all of them
});

test('by folder: roots that are a drive or the disk root keep their separator, Windows paths match without regard to case', async () => {
  const asked = [];
  const stub = { stashGraphql: async (url, query, v) => {
    if (/configuration/.test(query)) return { configuration: { general: { stashes: [{ path: '/' }, { path: 'C:\\' }, { path: 'D:\\Media\\' }, { path: '/mnt/a_b/' }], deleteTrashPath: '' }, defaults: { scan: {} } } };
    asked.push(v.folder_filter);
    return { findFolders: { folders: [{ id: '4', path: '/mnt/a_b', basename: 'a_b' }, { id: '3', path: 'd:\\media', basename: 'media' }, { id: '2', path: 'C:\\', basename: '' }, { id: '1', path: '/', basename: '' }] } };
  } };
  const roots = await stashClient(stub, 'http://x').folders();
  assert.deepEqual(roots.map((r) => r.id), ['1', '2', '3', '4']);   // the config's order, d:\media found as D:\Media
  assert.equal(asked[0].path.value, '^(?:/|(?i:C:\\\\)|(?i:D:\\\\Media)|/mnt/a_b)$');
  assert.equal(asked[0].path.modifier, 'MATCHES_REGEX');
  // the pattern means what it says (JS reads (?i:..) as Go does)
  const re = new RegExp(asked[0].path.value);
  assert.ok(re.test('d:\\MEDIA') && re.test('C:\\') && re.test('/') && !re.test('/mnt/aXb') && !re.test('/data'));
});

test('breadcrumb: opening adds, a crumb cuts back, null is the top', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
  let t = trailTo([], a);
  t = trailTo(t, b); t = trailTo(t, c);
  assert.deepEqual(t.map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(trailTo(t, b).map((x) => x.id), ['a', 'b']);
  assert.deepEqual(trailTo(t, a).map((x) => x.id), ['a']);
  assert.deepEqual(trailTo(t, c).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(trailTo(t, null), []);
});

test('endless scroll: pages follow each other, none twice, none past the end, a new listing replaces the old', async () => {
  const f = await start(library());
  const c = stashClient(be(), f.url);
  const pages = () => f.seen.filter((r) => /findScenes/.test(r.query)).map((r) => r.variables.filter.page);
  const states = [];
  const done = () => new Promise((r) => setTimeout(r, 30));
  const pager = scenePager(async (page) => { const r = await c.scenes({ page, sort: 'title' }); return { cards: r.scenes, count: r.count }; }, (s) => states.push(s));
  assert.equal(pager.more(), false);   // nothing listed yet
  const first = pager.first();
  assert.equal(pager.more(), false);   // page 1 on its way
  await first;
  // the end scrolled into view three times at once: one request
  assert.deepEqual([pager.more(), pager.more(), pager.more()], [true, false, false]);
  await done();
  assert.deepEqual(pages(), [1, 2]);
  assert.equal(states.at(-1).cards.length, 45);
  assert.equal(new Set(states.at(-1).cards.map((x) => x.id)).size, 45);
  assert.equal(pager.more(), false);   // all in: no third page
  await done();
  assert.deepEqual(pages(), [1, 2]);
  // a new search while page 2 is on its way: the old page 2 is dropped, and the new listing can page on
  const seen = [];
  let term = 'old';
  const slow = scenePager(async (page) => { const t = term; await new Promise((r) => setTimeout(r, page === 2 ? 40 : 1)); return { cards: [`${t}${page}`], count: 3 }; }, (x) => seen.push(x));
  await slow.first();
  slow.more();
  term = 'new';
  await slow.first();
  await done();
  assert.deepEqual(seen.map((x) => x.cards), [['old1'], ['new1']]);
  assert.equal(slow.more(), true);
  // what page 1 brings besides its cards (the folder tiles) stays with the later pages
  const ex = [];
  const withF = scenePager(async (page) => ({ cards: [page], count: 2, ...(page === 1 && { folders: ['a'] }) }), (x) => ex.push(x));
  await withF.first(); withF.more(); await done();
  assert.deepEqual(ex.at(-1), { folders: ['a'], cards: [1, 2], count: 2, page: 2 });
  // an error on page 1 stops the list
  const bad = scenePager(async () => { throw new Error('offline'); }, (s) => seen.push(s));
  await bad.first();
  assert.deepEqual(seen.at(-1), { error: 'offline' });
  assert.equal(bad.more(), false);
  // an error on a later page keeps what is listed; the next time the end is in view asks for that page again, and the error goes
  let down = false;
  const fl = [];
  const flaky = scenePager(async (page) => { if (page === 2 && down) throw new Error('offline'); return { cards: [page], count: 3 }; }, (s) => fl.push(s));
  await flaky.first();
  down = true;
  flaky.more(); await done();
  assert.deepEqual(fl.at(-1), { cards: [1], count: 3, page: 1, error: 'offline' });
  down = false;
  assert.equal(flaky.more(), true); await done();
  assert.deepEqual(fl.at(-1), { cards: [1, 2], count: 3, page: 2 });
  // an empty page ends it, whatever the count says
  const short = scenePager(async (page) => ({ cards: page === 1 ? [1] : [], count: 9 }), () => {});
  await short.first();
  assert.equal(short.more(), true); await done();
  assert.equal(short.more(), false);
  // a listing's args are the ones it started with: later pages ignore a change made since
  const got = [];
  const filt = { q: 'a' };
  const keep = scenePager(async (page, a) => { got.push([page, a.q]); return { cards: [page], count: 3 }; }, () => {});
  await keep.first({ ...filt });
  filt.q = 'b';
  keep.more(); await done();
  assert.deepEqual(got, [[1, 'a'], [2, 'a']]);
  await keep.first({ ...filt }); assert.deepEqual(got.at(-1), [1, 'b']);
});

test('a scene without a file (its file is gone from Stash) is a card like the others, on no path of this PC', () => {
  const c = sceneCard({ id: '9', title: null, files: [], paths: {} }, '/pawview');
  assert.equal(c.title, 'Scene 9');
  assert.equal(mapPath([{ stash: '/data', local: 'D:/share/data' }], c.stashPath), null);
  assert.equal(mapPath([], c.stashPath), null);
});

test('guessMappings: a Stash on Windows, its paths written with backslashes', async () => {
  const f = await start({ roots: ['D:\\Media\\', 'E:\\'], scenes: [{ id: '1', title: 'clip-1' }, { id: '2', title: 'clip-2' }], files: [
    { id: '11', path: 'D:\\media\\a\\clip-1.mp4', size: 200003, oshash: oshash(1), sceneId: '1' }, { id: '12', path: 'E:\\clip-2.mp4', size: 200004, oshash: oshash(2), sceneId: '2' }] });
  const c = stashClient(be(), f.url), sizes = { 'D:/media/a/clip-1.mp4': 200003, 'E:/clip-2.mp4': 200004 };
  assert.deepEqual((await c.filesUnder('D:\\Media\\', -1)).map((x) => x.id), ['11']);
  const pairs = await guessMappings({ stashGraphql: graphqlOver('k1'), exists: async (p) => p === 'D:/' || p === 'E:/', stat: async (p) => ({ is_file: p in sizes, size: sizes[p] ?? 0 }) }, c);
  assert.deepEqual(pairs, [{ stash: 'D:\\Media\\', local: 'D:/Media' }, { stash: 'E:\\', local: 'E:/' }]);
  assert.equal(mapPath(pairs, 'D:\\media\\a\\clip-1.mp4'), 'D:/Media/a/clip-1.mp4');
  assert.equal(mapPath(pairs, 'E:\\clip-2.mp4'), 'E:/clip-2.mp4');
  // a folder of a Stash on Linux keeps its case
  assert.equal(mapPath([{ stash: '/data', local: 'D:/x' }], '/Data/a.mp4'), null);
});
