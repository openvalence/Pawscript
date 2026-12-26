// paw-tghb8: the Projects page's Library view and the badges of an added folder's videos (src/app/sources.js). The
// mock backend loads through vite's SSR transform (dev/mock-app.js imports .svelte.js modules).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { scriptBeside, badgesOf, libraryCards, viewOk, listTree, folderBadges, stashCard } from '../src/app/sources.js';
import { listLibrary, writeSource, libFolder } from '../src/app/library-store.js';

let server, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
});
after(() => server?.close());

const ROOT = 'D:/lib', OSH = '003f7fc000436d43';
const video = () => { const b = new Uint8Array(200003); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + 7) & 0xff; return b; };
// the mock's q1 hashes text only: a byte video gets a stand-in fingerprint, as test/library-placement.test.mjs does
const bytesBackend = () => { const be = M.mockBackend(); be.fileFingerprint = async (p) => ({ size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }); return be; };
const src = (path, extra = {}) => ({ v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'local', path }, ...extra });

test('scriptBeside: <stem>.funscript or <stem>.<anything>.funscript', () => {
  assert.equal(scriptBeside(['clip.mp4', 'clip.OG.funscript'], 'clip.mp4'), true);
  assert.equal(scriptBeside(['clip.mp4', 'clipper.funscript'], 'clip.mp4'), false);
  assert.equal(scriptBeside(['clip.mp4', 'Clip.funscript'], 'clip.mp4'), true);
  assert.equal(scriptBeside(['clip.mp4'], 'clip.mp4'), false);
});

test('badgesOf: has a script, in the library, published, in that order', () => {
  assert.deepEqual(badgesOf({ script: true, inLibrary: true, published: true }), [
    { text: 'has a script', tone: 'info' }, { text: 'in the library', tone: 'accent' }, { text: 'published', tone: 'ok' }]);
  assert.deepEqual(badgesOf({}), []);
});

test('libraryCards: one project card per library folder, published when it has a pack', async () => {
  const be = M.mockBackend();
  await writeSource(be, libFolder(ROOT, OSH), src('C:/clips/clip.mp4', { pack: { path: 'D:/paw/clip.paw', at: 1 } }));
  be.files.set(libFolder(ROOT, OSH) + '/clip.pawproj', '{}');
  const other = 'aaaaaaaaaaaaaaaa';
  await writeSource(be, libFolder(ROOT, other), { ...src('C:/clips/other.mp4'), oshash: other, project: 'other.pawproj' });
  be.files.set(libFolder(ROOT, other) + '/other.pawproj', '{}');
  const cards = libraryCards(await listLibrary(be, ROOT));
  assert.equal(cards.length, 2);
  const clip = cards.find((c) => c.path.endsWith('clip.pawproj')), oth = cards.find((c) => c.path.endsWith('other.pawproj'));
  assert.equal(clip.path, 'D:/lib/003f7fc000436d43/clip.pawproj');
  assert.equal(clip.kind, 'project');
  assert.equal(clip.video, 'C:/clips/clip.mp4');
  assert.equal(clip.name, 'clip');
  assert.ok(clip.badges.some((b) => b.text === 'published'));
  assert.ok(!oth.badges.some((b) => b.text === 'published'));
});

test('the Library view stays picked', () => {
  const lib = { folders: [{ id: 'f1', name: 'Mine' }], items: [] };
  for (const v of ['recent', 'all', 'lib', 'f1']) assert.equal(viewOk(v, lib), true, v);
  assert.equal(viewOk('f2', lib), false, 'a deleted folder');
  assert.equal(viewOk('stash', lib, true), true);
  assert.equal(viewOk('stash', lib), false, 'Stash not set up (any more)');
});

test('stashCard: a scene as a card with no path, its badges from Stash', () => {
  const scene = { id: '7', title: 'clip', basename: 'clip.mp4', interactive: true, hasPaw: true };
  const c = stashCard(scene);
  assert.deepEqual({ key: c.key, name: c.name, path: c.path, scene: c.scene, tags: c.tags }, { key: 'stash:7', name: 'clip', path: null, scene, tags: [] });
  assert.deepEqual(c.badges.map((b) => b.text), ['has a script', 'published']);
  assert.deepEqual(stashCard({ ...scene, interactive: false, hasPaw: false }).badges, []);
});

test('added folder badges: script beside, in the library, published', async () => {
  const be = bytesBackend();
  be.files.set('C:/clips/clip.mp4', video());
  be.files.set('C:/clips/clip.OG.funscript', '{"actions":[]}');
  be.files.set('C:/clips/other.mp4', video().map((x, i) => (i * 17 + 3) & 0xff));
  await writeSource(be, libFolder(ROOT, OSH), src('C:/clips/clip.mp4', { pack: { path: 'D:/paw/clip.paw', at: 1 } }));
  be.files.set(libFolder(ROOT, OSH) + '/clip.pawproj', '{}');
  const entries = await be.listDir('C:/clips');
  const hashes = new Map();
  // q1 reads up to 3 MiB a file: only a video whose oshash folder holds a source.json is fingerprinted
  const q1Of = [];
  const fileFingerprint = be.fileFingerprint;
  be.fileFingerprint = (p) => { q1Of.push(p); return fileFingerprint(p); };
  const out = await folderBadges(be, ROOT, entries, hashes);
  assert.deepEqual(q1Of, ['C:/clips/clip.mp4']);
  assert.deepEqual(out['C:/clips/clip.mp4'].map((b) => b.text), ['has a script', 'in the library', 'published']);
  assert.deepEqual(out['C:/clips/other.mp4'], []);
  assert.equal(out['C:/clips/clip.OG.funscript'], undefined, 'only videos get badges');
  // the oshash is taken once per path, size and time
  let n = 0;
  const fileOshash = be.fileOshash.bind(be);
  be.fileOshash = (...a) => { n++; return fileOshash(...a); };
  // every focus asks again: only a video with a library folder costs a lookup, never one per video (3,000 took 2.4 s)
  const looked = [], exists = be.exists.bind(be);
  be.exists = (p) => { looked.push(p); return exists(p); };
  await folderBadges(be, ROOT, entries, hashes);
  assert.equal(n, 0);
  assert.ok(looked.length && looked.every((p) => p.startsWith(libFolder(ROOT, OSH))), JSON.stringify(looked));
  // no library root: the script badge alone
  assert.deepEqual((await folderBadges(be, null, entries))['C:/clips/clip.mp4'].map((b) => b.text), ['has a script']);
});

test("viewCards 'lib': the recent card stands in for its library card, badges kept", async () => {
  const { viewCards, itemCard } = await import('../src/app/library.js');
  const P = 'D:/lib/003f7fc000436d43/clip.pawproj';
  const library = [{ ...itemCard({ path: P, kind: 'project', video: 'C:/clips/clip.mp4' }), badges: [{ text: 'published', tone: 'ok' }] }];
  const recent = { ...itemCard({ path: P, kind: 'project', video: 'C:/clips/clip.mp4', thumb: 'D:/t.jpg', openedAt: 5 }) };
  const [c] = viewCards('lib', { cards: [recent], lib: { folders: [], items: [] }, library });
  assert.equal(c.thumb, 'D:/t.jpg');
  assert.deepEqual(c.badges.map((b) => b.text), ['published']);
  assert.deepEqual(viewCards('lib', { cards: [recent], lib: { folders: [], items: [] } }), [], 'the recent list alone is not the library');
});

test('a linked folder is read with its subfolders (paw-guflw): version folders skipped, an unreadable one left out, badges per folder', async () => {
  const f = (path) => ({ name: path.split('/').pop(), path, is_dir: false, size: 1, mtime_ms: 1 }), d = (path) => ({ ...f(path), is_dir: true });
  const tree = {
    'D:/v': [f('D:/v/a.mp4'), f('D:/v/a.funscript'), d('D:/v/one'), d('D:/v/a.pawhistory'), d('D:/v/locked')],
    'D:/v/one': [f('D:/v/one/a.mp4'), d('D:/v/one/two')],
    'D:/v/one/two': [f('D:/v/one/two/c.mp4')],
    'D:/v/a.pawhistory': [f('D:/v/a.pawhistory/old.mp4')],
  };
  const be = { listDir: async (p) => { if (!tree[p]) throw new Error('denied'); return tree[p]; } };
  const all = await listTree(be, 'D:/v');
  assert.deepEqual(all.filter((e) => !e.is_dir).map((e) => e.path), ['D:/v/a.mp4', 'D:/v/a.funscript', 'D:/v/one/a.mp4', 'D:/v/one/two/c.mp4']);
  await assert.rejects(listTree(be, 'D:/gone'));   // the folder itself: the page says it is missing
  assert.equal((await listTree(be, 'D:/v', () => false)).length, 5);   // another folder was picked: stops
  const b = await folderBadges(be, null, all);
  assert.deepEqual(b['D:/v/a.mp4'].map((x) => x.text), ['has a script']);
  assert.deepEqual(b['D:/v/one/a.mp4'], []);   // the same name in another folder has none
});
