// paw-tghb8: the mock backend's library-mode shell commands agree with the shell (src-tauri/src/ident.rs, files.rs):
// fileOshash is Stash's oshash (the same vector as the Rust test), movePath moves a file or a whole folder, and listDir
// lists implicit folders once. dev/mock-app.js imports .svelte.js modules, so it loads through vite's SSR transform.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
});
after(() => server?.close());

test('fileOshash matches the shell', async () => {
  const be = M.mockBackend();
  be.files.set('C:/clips/clip.mp4', Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff));
  assert.equal(await be.fileOshash('C:/clips/clip.mp4'), '003f7fc000436d43');
  be.files.set('C:/clips/tiny.mp4', '12345678');
  await assert.rejects(be.fileOshash('C:/clips/tiny.mp4'), { code: 'too_small' });
  await assert.rejects(be.fileOshash('C:/clips/clip.mp4', { entry: 'clip.mp4' }), { code: 'no_entry' });
  await assert.rejects(be.fileOshash('C:/clips/gone.mp4'), { code: 'not_found' });
});

test('movePath moves a folder, refuses a taken target', async () => {
  const be = M.mockBackend();
  be.files.set('C:/a/x.pawproj', '{}');
  be.files.set('C:/a/h/index.json', '[]');
  be.files.set('C:/ab.txt', 'not under C:/a');
  assert.deepEqual(await be.movePath('C:/a', 'D:/b'), { path: 'D:/b', copied: false });
  assert.deepEqual([...be.files.keys()].sort(), ['C:/ab.txt', 'D:/b/h/index.json', 'D:/b/x.pawproj']);
  be.files.set('E:/c', 'x');
  await assert.rejects(be.movePath('D:/b', 'E:/c'), { code: 'exists' });
  assert.ok(be.files.has('D:/b/x.pawproj'));
});

test('listDir lists an implicit folder once, and only without a filter', async () => {
  const be = M.mockBackend();
  for (const p of ['C:/a/x.pawproj', 'C:/a/h/index.json', 'C:/a/h/n/1.json']) be.files.set(p, '{}');
  assert.deepEqual((await be.listDir('C:/a')).map((e) => [e.name, e.is_dir, e.path]), [['h', true, 'C:/a/h'], ['x.pawproj', false, 'C:/a/x.pawproj']]);
  assert.deepEqual((await be.listDir('C:/a', { ext: '.pawproj' })).map((e) => e.name), ['x.pawproj']);
  const st = await be.stat('C:/a/h');
  assert.equal(st.exists && st.is_dir && !st.is_file, true);
});
