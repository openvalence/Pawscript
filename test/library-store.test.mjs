// paw-tghb8: library mode's store (src/app/library-store.js): one folder per video named by its oshash, source.json,
// the lookup by oshash with the q1 check (a clash goes to <oshash>-<q1 8 hex>), and the one-level listing. The mock
// backend loads through vite's SSR transform (dev/mock-app.js imports .svelte.js modules).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SOURCE_FILE, libFolder, isLibraryPath, readSource, sourceText, writeSource, findLibraryProject, listLibrary, folderTaken } from '../src/app/library-store.js';

let server, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
});
after(() => server?.close());

const ROOT = 'D:/lib', OSH = '003f7fc000436d43';
const local = { v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'local', path: 'C:/clips/clip.mp4' } };
const stash = { v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'stash', server: 'http://127.0.0.1:9', sceneId: '7', fileId: '11', stashPath: '/data/clip.mp4', path: 'D:/lib/003f7fc000436d43/media/clip.mp4', downloaded: true }, pack: { path: 'D:/paw/clip.paw', at: 1 } };
const proj = (q1) => JSON.stringify({ media: { path: 'C:/clips/clip.mp4', ...(q1 ? { hash: { algo: 'q1', value: q1 } } : {}) } });

test('libFolder: the oshash folder, or the q1 clash folder', () => {
  assert.equal(libFolder(ROOT, OSH), 'D:/lib/003f7fc000436d43');
  assert.equal(libFolder(ROOT, OSH, 'q1-200003-0123456789abcdef'), 'D:/lib/003f7fc000436d43-01234567');
});

test('isLibraryPath: under the root, case and slashes aside', () => {
  assert.equal(isLibraryPath('D:/Lib/003f7fc000436d43/clip.pawproj', ROOT), true);
  assert.equal(isLibraryPath('D:\\lib\\003f7fc000436d43\\clip.pawproj', ROOT), true);
  assert.equal(isLibraryPath('D:/library2/x.pawproj', ROOT), false);
  assert.equal(isLibraryPath('D:/lib/x.pawproj', ''), false);
});

test('readSource: round trip; anything else reads as null', () => {
  assert.deepEqual(readSource(sourceText(local)), local);
  assert.deepEqual(readSource(sourceText(stash)), stash);
  assert.equal(readSource(JSON.stringify({ ...local, v: 2 })), null);
  assert.equal(readSource('not json {'), null);
  const { project, ...noProject } = local;
  assert.equal(readSource(JSON.stringify(noProject)), null);
  assert.equal(readSource(JSON.stringify({ ...local, project: '../elsewhere.pawproj' })), null);
  assert.equal(readSource(JSON.stringify({ ...local, video: { kind: 'ftp' } })), null);
});

test('writeSource then findLibraryProject: the project source.json names', async () => {
  const be = M.mockBackend();
  await writeSource(be, libFolder(ROOT, OSH), local);
  assert.ok(be.files.has('D:/lib/003f7fc000436d43/' + SOURCE_FILE));
  assert.equal(await findLibraryProject(be, ROOT, { oshash: OSH, q1: 'q1-1-aaaa' }), null, 'no project file: nothing found');
  be.files.set('D:/lib/003f7fc000436d43/clip.pawproj', proj(null));
  const hit = await findLibraryProject(be, ROOT, { oshash: OSH, q1: 'q1-1-aaaa' });
  assert.deepEqual(hit, { project: 'D:/lib/003f7fc000436d43/clip.pawproj', folder: 'D:/lib/003f7fc000436d43', source: local, others: [] }, 'a project with no q1 yet counts');
  assert.equal(await findLibraryProject(be, ROOT, { oshash: 'ffffffffffffffff', q1: 'q1-1-aaaa' }), null);
});

test('two projects in one folder', async () => {
  const be = M.mockBackend();
  await writeSource(be, libFolder(ROOT, OSH), local);
  be.files.set('D:/lib/003f7fc000436d43/clip.pawproj', proj('q1-1-aaaa'));
  be.files.set('D:/lib/003f7fc000436d43/clip copy.pawproj', proj('q1-1-aaaa'));
  const hit = await findLibraryProject(be, ROOT, { oshash: OSH, q1: 'q1-1-aaaa' });
  assert.ok(hit.project.endsWith('/clip.pawproj'));
  assert.deepEqual(hit.others, ['clip copy.pawproj']);
});

test('oshash clash goes to the q1 folder', async () => {
  const be = M.mockBackend(), A = 'q1-1-aaaaaaaaaaaa', B = 'q1-1-bbbbbbbbbbbb';
  await writeSource(be, libFolder(ROOT, OSH), local);
  be.files.set('D:/lib/003f7fc000436d43/clip.pawproj', proj(A));
  assert.equal(await findLibraryProject(be, ROOT, { oshash: OSH, q1: B }), null, 'the other video\'s project is never opened');
  const clash = libFolder(ROOT, OSH, B);
  assert.equal(clash, 'D:/lib/003f7fc000436d43-bbbbbbbb');
  await writeSource(be, clash, local);
  be.files.set(clash + '/clip.pawproj', proj(B));
  const hit = await findLibraryProject(be, ROOT, { oshash: OSH, q1: B });
  assert.equal(hit.folder, clash);
  assert.equal(hit.project, clash + '/clip.pawproj');
  assert.equal((await findLibraryProject(be, ROOT, { oshash: OSH, q1: A })).folder, 'D:/lib/003f7fc000436d43');
  assert.equal((await findLibraryProject(be, ROOT, { oshash: OSH, q1: null })).folder, 'D:/lib/003f7fc000436d43', 'no q1 (a Stash scene): the oshash folder counts');
});

test('listLibrary: project folders with a readable source.json, media bytes summed', async () => {
  const be = M.mockBackend();
  await writeSource(be, libFolder(ROOT, OSH), local);
  be.files.set('D:/lib/003f7fc000436d43/clip.pawproj', proj(null));
  const other = libFolder(ROOT, '00000000000000aa', 'q1-5-12345678ff');
  await writeSource(be, other, { ...stash, oshash: '00000000000000aa', project: 'b.pawproj' });
  be.files.set(other + '/media/clip.mp4', '0123456789');
  be.files.set(other + '/media/clip.funscript', '{}');
  be.files.set('D:/lib/00000000000000bb/stray.pawproj', '{}');   // no source.json
  be.files.set('D:/lib/notes.txt', 'hi');
  be.files.set('D:/lib/not-a-hash/source.json', sourceText(local));
  const list = await listLibrary(be, ROOT);
  assert.deepEqual(list.map((e) => [e.folder, e.oshash, e.project, e.mediaBytes]), [
    ['D:/lib/00000000000000aa-12345678', '00000000000000aa', 'D:/lib/00000000000000aa-12345678/b.pawproj', 12],
    ['D:/lib/003f7fc000436d43', OSH, 'D:/lib/003f7fc000436d43/clip.pawproj', 0],
  ]);
  assert.equal(list[0].source.video.kind, 'stash');  // sorted by folder name
  assert.deepEqual(await listLibrary(be, 'E:/none'), [], 'no library yet: empty');
});

test('listLibrary: one folder that cannot be read leaves the others listed; none readable says why', async () => {
  const be = M.mockBackend(), other = '00000000000000aa';
  await writeSource(be, libFolder(ROOT, OSH), local);
  await writeSource(be, libFolder(ROOT, other), { ...local, oshash: other, project: 'b.pawproj' });
  const read = be.readText, denied = (hit) => { be.readText = async (p) => { if (hit(p)) throw Object.assign(new Error('denied'), { code: 'io' }); return read(p); }; };
  denied((p) => p.includes(OSH));
  assert.deepEqual((await listLibrary(be, ROOT)).map((e) => e.project), [`${ROOT}/${other}/b.pawproj`]);
  denied(() => true);
  await assert.rejects(listLibrary(be, ROOT), /denied/);
});

test('folderTaken: a project beside a source.json that cannot be made out is not free to write over', async () => {
  const be = M.mockBackend(), dir = libFolder(ROOT, OSH);
  be.files.set(`${dir}/${SOURCE_FILE}`, '\0\0\0\0');
  assert.equal(await folderTaken(be, dir), false, 'no project in it: free');
  be.files.set(`${dir}/clip.pawproj`, proj('q1-1-aaaa'));
  assert.equal(await folderTaken(be, dir), true);
});
