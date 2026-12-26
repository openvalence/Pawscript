// paw-ucbp (paw-vumj.6): a project never writes over its own reference script. A video opened with the same-stem funscript as
// its reference (the paint queue's mode 'reference', or the hidden reference of an edit open): Publish refuses with the
// .pawscript name as its action, Export next to the video writes the free name (paw-hci9m), the reference stays byte for byte.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/gold/clip.mp4', FUN = 'C:/gold/clip.funscript', ALT = 'C:/gold/clip.pawscript.funscript';
const REF = JSON.stringify({ version: '1.0', actions: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }, { at: 1000, pos: 0 }] });
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
function start() {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v'); be.files.set(FUN, REF);
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async () => null;
  app.confirm = async () => false;
  app.project = P.createProject(app);
  return { app, be, project: app.project, toasts };
}
const add = (app, at, pos) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos }].sort((a, b) => a.at - b.at));

test('reference open: Publish refuses the reference file and offers the .pawscript name; that publishes v1 there; Export beside writes the free name', async () => {
  const { app, be, project, toasts } = start();
  assert.equal(await project.openVideo(VIDEO, { mode: 'reference' }), true);
  assert.deepEqual(app.doc.axes.stroke || [], [], 'the reference is a ghost, not the axis');
  assert.equal(app.doc.ghosts.find((g) => g.source?.kind === 'reference')?.source.path, FUN);
  add(app, 200, 30); add(app, 700, 80);
  assert.equal(await project.publish(), false);
  assert.equal(be.files.get(FUN), REF, 'the reference is untouched');
  assert.equal(be.files.has(FUN + '.bak'), false);
  const t = toasts.at(-1);
  assert.equal(t.msg, "Not published: clip.funscript is this project's reference script");
  assert.equal(t.opts.action.label, 'Publish as clip.pawscript.funscript');
  assert.equal(await t.opts.action.run(), true);
  assert.equal(JSON.parse(be.files.get(ALT)).metadata.pawscript.publish.version, 1);
  assert.equal(be.files.get(FUN), REF);
  add(app, 800, 10);
  assert.equal(await project.publish(), true, 'the next publish goes to the .pawscript name by itself');
  assert.equal(JSON.parse(be.files.get(ALT)).metadata.pawscript.publish.version, 2);
  // paw-hci9m: Export beside picks the free name (the .pawscript one, published: asked first), never the reference
  add(app, 900, 40);
  const asked = [];
  app.choose = async (o) => { asked.push(o.title); return o.title === 'Replace the published file?' ? 'replace' : null; };
  assert.equal(await project.exportTo({ axes: ['stroke'] }), true);
  assert.deepEqual(asked, ['Replace the published file?']);
  assert.equal(toasts.at(-1).msg, "Exported clip.pawscript.funscript to gold. clip.funscript is this project's reference script, so it was left untouched");
  assert.equal(JSON.parse(be.files.get(ALT)).actions.length, 4);
  assert.equal(be.files.get(FUN), REF);
});

test('paw-hci9m: a file picked as Edit in the open dialog is the script, not also a reference: Publish writes it, the original kept as .bak', async () => {
  const { app, be, project } = start();
  app.choose = async (o) => { o.rows[0].value = 'edit'; return 'open'; };
  assert.equal(await project.openVideo(VIDEO), true);
  assert.equal(app.doc.axes.stroke.length, 3);
  assert.equal(app.doc.ghosts.filter((g) => g.source?.kind === 'reference').length, 0, 'no hidden copy');
  add(app, 1500, 50);
  assert.equal(await project.publish(), true);
  assert.equal(JSON.parse(be.files.get(FUN)).actions.length, 4);
  assert.equal(be.files.get(FUN + '.bak'), REF);
});

test('Export funscripts: with clip.funscript held by a reference, the dialog names the file the export writes (clip.pawscript.funscript) and says why', async () => {
  const { app, be, project } = start();
  assert.equal(await project.openVideo(VIDEO, { mode: 'reference' }), true);
  add(app, 200, 30); add(app, 700, 80);
  const asked = [];
  app.choose = async (o) => { asked.push(o); return 'next'; };
  assert.equal(await project.exportDialog(), true);
  assert.equal(asked.length, 1, 'one dialog');
  assert.deepEqual(asked[0].rows[0].options.map((c) => c.label), ['As is', 'Device safe'], 'the row says what the export is');
  const msg = typeof asked[0].message === 'function' ? asked[0].message(false) : asked[0].message, det = typeof asked[0].detail === 'function' ? asked[0].detail(false) : asked[0].detail;
  assert.equal(msg, 'Writes clip.pawscript.funscript.');
  assert.match(det, /clip\.funscript is a reference, so this writes clip\.pawscript\.funscript\./);
  assert.equal(JSON.parse(be.files.get(ALT)).actions.length, 2, 'written where the dialog said');
  assert.equal(be.files.get(FUN), REF);
});

test('a reference stays protected when the project folder is moved; one that did not move with the video keeps its path', async () => {
  const { app, be, project, toasts } = start();
  assert.equal(await project.openVideo(VIDEO, { mode: 'reference' }), true);
  add(app, 200, 30); add(app, 700, 80);
  assert.equal(await project.flush(), true);
  await project.close();
  for (const f of [...be.files.keys()]) if (f.startsWith('C:/gold/')) { be.files.set('F:/new/' + f.slice(8), be.files.get(f)); be.files.delete(f); }
  assert.equal(await project.openProject('F:/new/clip.pawproj'), true);
  assert.equal(app.doc.media.path, 'F:/new/clip.mp4');
  assert.equal(await project.publish(), false);
  assert.equal(toasts.at(-1).msg, "Not published: clip.funscript is this project's reference script");
  assert.equal(be.files.get('F:/new/clip.funscript'), REF);
  app.history.markDirty(); await project.flush(); await project.close();
  be.files.set('G:/alone/clip.mp4', 'v'); be.files.delete('F:/new/clip.mp4');
  be.files.set('G:/alone/clip.pawproj', be.files.get('F:/new/clip.pawproj'));
  assert.equal(await project.openProject('G:/alone/clip.pawproj'), true);
  assert.equal(app.doc.ghosts.find((g) => g.source?.kind === 'reference').source.path, 'F:/new/clip.funscript');
});

for (const scriptToo of [false, true]) test(`after the video is renamed, Publish writes the script under its new name${scriptToo ? ' (the script renamed too: no question)' : ''}`, async () => {
  const { app, be, project, toasts } = start(), asked = [], NEW = 'C:/gold/new name.mp4', OUT = 'C:/gold/new name.funscript';
  be.files.delete(FUN);
  assert.equal(await project.openVideo(VIDEO), true);
  add(app, 200, 30); add(app, 700, 80);
  assert.equal(await project.publish(), true);
  const v1 = be.files.get(FUN);
  await project.close();
  be.files.set(NEW, be.files.get(VIDEO)); be.files.delete(VIDEO);
  if (scriptToo) { be.files.set(OUT, v1); be.files.delete(FUN); }
  assert.equal(await project.openProject('C:/gold/clip.pawproj'), true);
  if (app.doc.media.path !== NEW) app.doc.media = { ...app.doc.media, path: NEW };   // Locate video…
  app.choose = async (o) => { asked.push(o.title); return null; };
  assert.equal(await project.publish(), true);
  assert.ok(be.files.has(OUT), toasts.at(-1).msg);
  add(app, 900, 10);
  assert.equal(await project.publish(), true);
  assert.match(toasts.at(-1).msg, /^Published v2: new name\.funscript/);
  assert.equal(JSON.parse(be.files.get(OUT)).actions.length, 3);
  assert.equal(be.files.get(FUN), scriptToo ? undefined : v1, 'the old one stays as it is');
  assert.deepEqual(asked, []);
});

test('a video whose own name ends in an axis word: its .pawscript files are beside it', async () => {
  const { besideVideo } = await server.ssrLoadModule('/src/app/project-logic.js'), V = 'C:/v/Solo.Twist.mp4';
  for (const f of ['Solo.Twist.funscript', 'Solo.Twist.pawscript.funscript', 'Solo.Twist.pawscript (2).funscript', 'Solo.Twist.roll.funscript']) assert.equal(besideVideo('C:/v/' + f, V), true, f);
  for (const f of ['C:/v/Solo.funscript', 'C:/w/Solo.Twist.funscript']) assert.equal(besideVideo(f, V), false, f);
});
