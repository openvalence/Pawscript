// paw-hci9m: the scripts beside a video, and the references. The first open of a video with no project asks, per file, Edit /
// Reference / Ignore (one Edit per axis; Pawscript's files default to Edit, every other file to Reference; all of them
// Pawscript's: no question). A file loaded as Edit is not also a reference. References are rows of their own: a series color,
// an eye, a diff, Remove; the same file again replaces its row. A file changed outside is a compare row that keeps its eye,
// diff and color, and an unchanged file raises nothing on the next open.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const DIR = 'C:/clips', VIDEO = `${DIR}/gen.mp4`, PROJ = `${DIR}/gen.pawproj`;
const PLAIN = `${DIR}/gen.funscript`, OG = `${DIR}/gen.OG.funscript`, PS = `${DIR}/gen.PS.funscript`, ONE = `${DIR}/gen (1).funscript`;
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
// a stroke per point, 10 / 90 alternating from 10 (inv: from 90, the same script turned over)
const strokes = (n, step = 500, inv = false) => Array.from({ length: n }, (_, k) => [1000 + k * step, (k % 2 === 1) !== inv ? 90 : 10]);
const fun = (pts, md = undefined) => JSON.stringify({ version: '1.0', inverted: false, range: 100, ...(md ? { metadata: md } : {}), actions: pts.map(([at, pos]) => ({ at, pos })) });
const OURS_MD = { pawscript: { app: 'Pawscript', version: '0', hash: 'x' } };   // written by Pawscript (since edited: still its block)
const refs = (app) => app.doc.ghosts.filter((g) => g.source?.kind === 'reference');

/** A fresh app on `be`; dialogs recorded, answered by answer(opts) (default: Cancel). */
function start(be, storage = memStorage(), answer = () => null) {
  const app = M.createMockApp({ backend: be, storage, doc: {}, keys: false });
  const toasts = [], asked = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => { asked.push({ ...o, defaults: o.rows?.map((r) => r.value) }); return answer(o); };
  app.confirm = async () => false;
  app.project = P.createProject(app);
  return { app, project: app.project, toasts, asked };
}
/** Answer the open dialog: picks {file name: 'edit' | 'reference' | 'ignore'}, set as a person would, one by one. */
const pickAndOpen = (picks) => (o) => {
  if (!o.rows) return null;
  o.rows.forEach((r, i) => { if (picks[r.label]) { r.value = picks[r.label]; o.onpick(o.rows, i, picks[r.label]); } });
  return 'open';
};
function beside(files) {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v');
  for (const [p, t] of Object.entries(files)) be.files.set(p, t);
  return be;
}

test('1. first open with scripts beside the video: one dialog, one row per file (plain, .OG, .PS, (1)), Reference by default for files Pawscript did not write; the answer is followed', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)), [OG]: fun(strokes(20, 450)), [PS]: fun(strokes(20, 500, true)), [ONE]: fun(strokes(4)) });
  const { app, project, asked, toasts } = start(be, undefined, pickAndOpen({ 'gen.funscript': 'edit', 'gen (1).funscript': 'ignore' }));
  assert.equal(await project.openPaths([VIDEO]), true);
  assert.equal(asked.length, 1, 'one dialog');
  assert.deepEqual(asked[0].rows.map((r) => r.label).sort(), ['gen (1).funscript', 'gen.OG.funscript', 'gen.PS.funscript', 'gen.funscript']);
  assert.deepEqual(asked[0].defaults, ['reference', 'reference', 'reference', 'reference'], 'none of them Pawscript\'s');
  assert.deepEqual(asked[0].rows[0].options.map((o) => o.label), ['Edit', 'Reference', 'Ignore']);
  assert.ok(asked[0].rows[0].options.every((o) => o.tip.length <= 60));
  assert.equal(app.doc.axes.stroke.length, 20, 'the plain file is the script');
  const r = refs(app);
  assert.deepEqual(r.map((g) => g.source.path).sort(), [OG, PS], 'the two references, not the edited file, not the ignored one');
  const ps = r.find((g) => g.source.path === PS).script;
  assert.deepEqual([ps[0].pos, ps[1].pos, app.doc.axes.stroke[0].pos, app.doc.axes.stroke[1].pos], [90, 10, 10, 90], 'the .PS file is the script turned over');
  assert.ok(r.every((g) => g.visible === true && !g.pinned));
  assert.equal(new Set(r.map((g) => g.color)).size, 2, 'each its own color');
  assert.ok(r.every((g) => /^[a-z]+$/.test(g.color)), 'theme series keys, no literal colors');
  assert.deepEqual(app.doc.project.extra.opened.stroke.length, 20, 'the edited file as opened, for provenance');
  assert.equal(toasts.filter((t) => t.opts.action).length, 0, 'no "Show them as ghosts"');
});

test('1. defaults: Pawscript\'s file is Edit, at most one Edit per axis (picking Edit for another file makes the first a Reference); Cancel opens nothing', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6), OURS_MD), [OG]: fun(strokes(8, 450)) });
  const a = start(be, undefined, (o) => { const i = o.rows.findIndex((r) => r.label === 'gen.OG.funscript'); o.rows[i].value = 'edit'; o.onpick(o.rows, i, 'edit'); return 'open'; });
  assert.equal(await a.project.openPaths([VIDEO]), true);
  assert.deepEqual(a.asked[0].rows.map((r, i) => [r.label, a.asked[0].defaults[i]]), [['gen.funscript', 'edit'], ['gen.OG.funscript', 'reference']]);
  assert.equal(a.app.doc.axes.stroke.length, 8, 'the .OG file is the script');
  assert.deepEqual(refs(a.app).map((g) => g.source.path), [PLAIN], 'the other one became a Reference');
  const b = start(beside({ [PLAIN]: fun(strokes(6)) }));   // answered Cancel
  assert.equal(await b.project.openPaths([VIDEO]), false);
  assert.equal(b.asked.length, 1);
  assert.equal(b.project.hasDoc, false, 'nothing opened');
});

test('1. every file beside it written by Pawscript: no dialog, they load as Edit; a funscript opened directly: Edit, no question; reopening the project: no question', async () => {
  const be = beside({ [`${DIR}/gen.pawscript.funscript`]: fun(strokes(6)), [`${DIR}/gen.roll.funscript`]: fun(strokes(4), OURS_MD) });
  const a = start(be);
  assert.equal(await a.project.openPaths([VIDEO]), true);
  assert.equal(a.asked.length, 0);
  assert.deepEqual(Object.keys(a.app.doc.axes).sort(), ['roll', 'stroke']);
  assert.equal(refs(a.app).length, 0);
  assert.equal(await a.project.save(), true, JSON.stringify([a.toasts, a.asked.map((x) => x.title)]));
  await a.project.close();
  const b = start(be);
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.equal(b.asked.length, 0, 'the project is the truth');

  const c = start(beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) }));
  assert.equal(await c.project.openPaths([PLAIN]), true);
  assert.equal(c.asked.length, 0);
  assert.equal(c.app.doc.axes.stroke.length, 6);
  assert.equal(refs(c.app).length, 0, 'no hidden copy of the edited file');
});

test('3. references are rows: the same file again replaces its row (dedupe by path), names stay distinct, any of them can be removed; eye, diff and color survive a reopen', async () => {
  const OTHER = 'D:/elsewhere/gen.OG.funscript';
  const be = beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)), [PS]: fun(strokes(8, 500, true)) });
  be.files.set(OTHER, fun(strokes(5)));
  const { app, project } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  assert.equal(await project.openPaths([VIDEO]), true);
  let r = refs(app);
  assert.equal(r.length, 2);
  const og = r.find((g) => g.source.path === OG);
  app.doc.ghosts = app.doc.ghosts.map((g) => (g.id === og.id ? { ...g, diff: true, color: 'lime' } : g));
  be.files.set(OG, fun(strokes(9, 450)));
  assert.equal(await project.importFile(OG, { as: 'ghost' }), true);
  r = refs(app);
  assert.equal(r.length, 2, 'replaced, not added');
  const og2 = r.find((g) => g.source.path === OG);
  assert.deepEqual([og2.id, og2.script.length, og2.diff, og2.color], [og.id, 9, true, 'lime'], 'its row, new points, its diff and color');
  assert.equal(await project.importFile(OTHER, { as: 'ghost' }), true);
  r = refs(app);
  assert.equal(new Set(r.map((g) => g.name)).size, r.length, `distinct names: ${r.map((g) => g.name)}`);
  assert.equal(new Set(r.map((g) => g.color)).size, r.length, 'the next free color');
  // Remove: no reference is pinned (the Track panel's Remove, tr.remove)
  const tr = T.trackingFor(app), ps = r.find((g) => g.source.path === PS);
  tr.remove(ps.id);
  assert.equal(refs(app).some((g) => g.id === ps.id), false);
  // eye / diff / color through save and reopen
  app.doc.ghosts = app.doc.ghosts.map((g) => (g.id === og.id ? { ...g, visible: false } : g));
  assert.equal(await project.save(), true);
  await project.close();
  const b = start(be, memStorage());
  assert.equal(await b.project.openPaths([VIDEO]), true);
  const back = refs(b.app).find((g) => g.source.path === OG);
  assert.deepEqual([back.visible, back.diff, back.color], [false, true, 'lime']);
  assert.equal(refs(b.app).some((g) => g.source.path === PS), false, 'the removed one stays gone');
});

test('3. an old project: its hidden pinned copy of the edited file leaves the references (it becomes the as-opened copy); its other references are unpinned and get series colors', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)) });
  const ghost = (id, path, visible, color = '#E8D8A0') => ({ id, name: 'Reference ' + path.split('/').pop(), color, visible, pinned: true, source: { kind: 'reference', path, axis: 'stroke' }, script: strokes(6).map(([at, pos]) => [at, pos]) });
  be.files.set(PROJ, JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'gen.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: strokes(6) },
    ghosts: [ghost('ref', PLAIN, false), ghost('ref2', OG, true), ghost('ref3', PS, true)] }));
  const { app, project } = start(be);
  assert.equal(await project.openProject(PROJ), true);
  const r = refs(app);
  assert.deepEqual(r.map((g) => g.source.path), [OG, PS]);
  assert.ok(r.every((g) => !g.pinned && /^[a-z]+$/.test(g.color)) && r[0].color !== r[1].color, JSON.stringify(r.map((g) => [g.pinned, g.color])));
  assert.deepEqual(r.map((g) => g.name), ['gen.OG.funscript', 'gen.PS.funscript']);
  assert.equal(app.doc.project.extra.opened.stroke.length, 6);
  assert.equal(T.trackingFor(app).reference?.source.path, OG, 'the scoring target is a real reference');
});

test('4. a file changed outside: a compare row; hidden, diffed and colored, it keeps that on every reopen, and an unchanged file raises nothing; a new change updates the row, its flags kept', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.funscript': 'edit' }));
  await a.project.openPaths([VIDEO]);
  assert.equal(await a.project.save(), true);   // the funscript is Pawscript's now
  await a.project.close();
  be.files.set(PLAIN, fun(strokes(7, 400)));     // edited in another tool
  const b = start(be, storage);
  await b.project.openPaths([VIDEO]);
  const cmp = () => b.app.doc.ghosts.filter((g) => g.source?.compare);
  assert.equal(cmp().length, 1);
  assert.equal(cmp()[0].source.sha256, (await be.readFile(PLAIN)).sha256, 'the row records the file\'s sha');
  assert.equal(b.toasts.filter((t) => /changed outside/.test(t.msg)).length, 1);
  const id = cmp()[0].id;
  b.app.doc.ghosts = b.app.doc.ghosts.map((g) => (g.id === id ? { ...g, visible: false, diff: true, color: 'pink' } : g));
  b.app.history.markDirty();   // the app's ghosts watch does this (no effects under SSR)
  await b.project.flush();
  await b.project.close();
  const c = start(be, storage);
  await c.project.openPaths([VIDEO]);
  const g = c.app.doc.ghosts.filter((x) => x.source?.compare);
  assert.deepEqual(g.map((x) => [x.id, x.visible, x.diff, x.color]), [[id, false, true, 'pink']], 'held, not a fresh visible one');
  assert.equal(c.toasts.filter((t) => /changed outside/.test(t.msg)).length, 0, 'the unchanged file raises nothing');
  await c.project.close();
  be.files.set(PLAIN, fun(strokes(9, 400)));     // changed again
  const d = start(be, storage);
  await d.project.openPaths([VIDEO]);
  const h = d.app.doc.ghosts.filter((x) => x.source?.compare);
  assert.deepEqual(h.map((x) => [x.id, x.visible, x.diff, x.color, x.script.length]), [[id, false, true, 'pink', 9]]);
  assert.equal(d.toasts.filter((t) => /changed outside/.test(t.msg)).length, 1);
  // nobody touches it: the open itself records the row and the sha, so the next open is quiet too
  await d.project.flush();
  await d.project.close();
  const e = start(be, storage);
  await e.project.openPaths([VIDEO]);
  assert.equal(e.toasts.filter((t) => /changed outside/.test(t.msg)).length, 0);
  assert.equal(e.app.doc.ghosts.filter((x) => x.source?.compare).length, 1);
});

// ---------- review fixes (paw-hci9m round 2) ----------

test('review 1: a reference whose file changes on disk stays the owner\'s reference: no compare row, no "changed outside", and no save writes over it', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)) }), storage = memStorage();
  const a = start(be, storage, (o) => (o.rows ? 'open' : null));   // the defaults: the foreign file is a Reference
  await a.project.openPaths([VIDEO]);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }] }; });
  assert.equal(await a.project.save(), true);
  await a.project.close();
  const b = start(be, storage);
  await b.project.openPaths([VIDEO]);
  b.app.history.markDirty(); await b.project.flush(); await b.project.close();   // the project records the file now
  be.files.set(PLAIN, fun(strokes(30, 400)));   // a newer version from its author
  const c = start(be, storage);
  await c.project.openPaths([VIDEO]);
  const r = refs(c.app);
  assert.deepEqual(r.map((g) => [g.id, !!g.source.compare, g.source.path]), [['ref', false, PLAIN]], 'still the reference, not a compare row');
  assert.equal(c.toasts.filter((t) => /changed outside/.test(t.msg)).length, 0);
  assert.equal(T.trackingFor(c.app).reference?.id, 'ref');
  c.app.transact('pt', () => { c.app.doc.axes = { ...c.app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }, { at: 900, pos: 5 }] }; });
  await c.project.save();
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 30, 'the reference file is untouched');
});

test('review 1: addRef keeps a compare row and the owner\'s reference of the same file apart, each replacing only its own kind', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js'), s = (n) => strokes(n).map(([at, pos]) => ({ at, pos }));
  let g = L.addRef([], L.refGhost(PLAIN, s(4), true, 'stroke', 'ref', null));
  g = L.addRef(g, L.compareGhost(PLAIN, s(6), 'stroke', 'disk', { color: null, sha256: 'abc' }));
  assert.deepEqual(g.map((x) => [x.id, !!x.source.compare, x.name, x.script.length]), [['ref', false, 'gen.funscript', 4], ['disk', true, 'gen.funscript on disk', 6]]);
  g = L.addRef(g, L.refGhost(PLAIN, s(8), true, 'stroke', 'ref', null));
  assert.deepEqual(g.map((x) => [x.id, !!x.source.compare, x.script.length]), [['ref', false, 8], ['disk', true, 6]], 'the reference took the new points; the compare row stayed');
});

test('review 2: an old "reference only" project whose reference was hidden keeps it; the old hidden copy of an edited file still becomes the as-opened copy', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js'), pts = strokes(6);
  const old = (axes) => L.normRefs([{ id: 'ref', name: 'Reference gen.funscript', color: '#E8D8A0', script: pts, visible: false, pinned: true, source: { kind: 'reference', path: PLAIN, axis: 'stroke' } }], axes);
  let n = old({});
  assert.deepEqual([n.ghosts.map((g) => [g.id, g.visible, !!g.pinned]), n.opened], [[['ref', false, false]], {}], 'empty axis: it was the reference');
  n = old({ stroke: [{ at: 50, pos: 0 }, { at: 99, pos: 100 }] });
  assert.equal(n.ghosts.length, 1, 'his own points, none from the file: still the reference');
  n = old({ stroke: [...pts.slice(0, 4).map(([at, pos]) => ({ at, pos })), { at: 9000, pos: 50 }] });
  assert.deepEqual([n.ghosts.length, n.opened.stroke?.length], [0, 6], 'the axis came from it: the as-opened copy');
});

test('review 3: with only an Edit file open, runs are scored against the file as opened', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)) });
  const { app, project } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  const ref = T.trackingFor(app).reference;
  assert.equal(ref?.id, 'opened');
  assert.equal(ref.script.length, 20);
  assert.ok(Number.isFinite(ref.script[0].at) && Number.isFinite(ref.script[0].pos));
  assert.equal(T.trackingFor(app).reference, ref, 'one object per copy');
  assert.equal(refs(app).length, 0, 'still no row of its own');
});

test('review 7: Revert on a video with no project opens it the way it was answered, with no dialog', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)), [OG]: fun(strokes(8, 450)) });
  const { app, project, asked } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  app.confirm = async () => true;
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [{ at: 100, pos: 5 }] }; });
  assert.equal(await project.revert(), true);
  assert.equal(asked.length, 1, 'no second dialog');
  assert.equal(app.doc.axes.stroke.length, 20, 'the plain file is the script again');
  assert.deepEqual(refs(app).map((g) => g.source.path), [OG]);
});

test('review 8 / 9: the note never contradicts the answer; two of Pawscript\'s files on one axis ask; a variant picked as Edit is saved to the .pawscript name', async () => {
  const ALT = `${DIR}/gen.pawscript.funscript`;
  const a = start(beside({ [ALT]: fun(strokes(6)), [PLAIN]: fun(strokes(20)) }), memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  await a.project.openPaths([VIDEO]);
  assert.equal(a.app.doc.axes.stroke.length, 20);
  assert.equal(a.toasts.filter((t) => /also exists/.test(t.msg)).length, 0, JSON.stringify(a.toasts.map((t) => t.msg)));

  const b = start(beside({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8), OURS_MD) }), memStorage(), (o) => (o.rows ? 'open' : null));
  await b.project.openPaths([VIDEO]);
  assert.equal(b.asked.length, 1, 'both Pawscript\'s, one axis: only one can be Edit, so it asks');
  assert.deepEqual(b.asked[0].defaults, ['edit', 'reference']);

  const be = beside({ [OG]: fun(strokes(8, 450)), [PLAIN]: fun(strokes(20)) });
  const c = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await c.project.openPaths([VIDEO]);
  assert.equal(c.app.doc.axes.stroke.length, 8);
  assert.ok(c.toasts.some((t) => /Saving writes gen\.pawscript\.funscript; gen\.OG\.funscript is left as it is/.test(t.msg)), JSON.stringify(c.toasts.map((t) => t.msg)));
  const ogText = be.files.get(OG);
  assert.equal(await c.project.save(), true);
  assert.equal(be.files.get(OG), ogText, 'the variant is left as it is');
  assert.equal(JSON.parse(be.files.get(ALT)).actions.length, 8, 'the script went to the .pawscript name');
  assert.equal(be.files.has(`${OG}.bak`), false);
});

// ---------- review fixes (paw-hci9m round 3) ----------

const ALT = `${DIR}/gen.pawscript.funscript`;
const notWritten = (t) => t.filter((x) => /^Not (written|published)/m.test(x.msg) || /\nNot written/.test(x.msg));

test('round 3, 1A: .OG picked as Edit while gen.pawscript.funscript is a Reference: the note, Save and Publish name a free file; a reopen saves there too; the reference is never written', async () => {
  const be = beside({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await a.project.openPaths([VIDEO]);
  assert.deepEqual(a.asked[0].defaults, ['edit', 'reference']);
  assert.deepEqual(refs(a.app).map((g) => g.source.path), [ALT], 'the dialog made the .pawscript file a Reference');
  assert.ok(a.toasts.some((t) => /Saving writes gen\.funscript; gen\.OG\.funscript is left as it is/.test(t.msg)), JSON.stringify(a.toasts.map((t) => t.msg)));
  const altText = be.files.get(ALT), ogText = be.files.get(OG);
  assert.equal(await a.project.save(), true);
  assert.deepEqual(notWritten(a.toasts), []);
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 8, 'the script went to the free name');
  assert.equal(await a.project.publish(), true, JSON.stringify(a.toasts.at(-1)));
  assert.equal(JSON.parse(be.files.get(PLAIN)).metadata.pawscript.publish.version, 1);
  assert.deepEqual([be.files.get(ALT), be.files.get(OG)], [altText, ogText], 'the reference and the variant are left as they are');
  await a.project.close();

  const b = start(be, storage, () => 'replace');
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.deepEqual(refs(b.app).map((g) => g.source.path), [ALT]);
  b.app.transact('pt', () => { b.app.doc.axes = { ...b.app.doc.axes, stroke: [...b.app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  assert.equal(await b.project.save(), true);
  assert.deepEqual(notWritten(b.toasts), []);
  assert.equal(b.asked.length, 0, 'no "Replace files on disk?": the project wrote that file');
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 9);
  assert.equal(be.files.get(ALT), altText);
});

test('round 3, 1B: both files on the axis are References: Save writes the next free name and says so; Publish then writes it in one step', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6)) });
  const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'reference', 'gen.pawscript.funscript': 'reference' }));
  await a.project.openPaths([VIDEO]);
  assert.deepEqual(refs(a.app).map((g) => g.source.path).sort(), [ALT, PLAIN].sort());
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }] }; });
  const plainText = be.files.get(PLAIN), altText = be.files.get(ALT), FREE = `${DIR}/gen.pawscript (2).funscript`;
  assert.equal(await a.project.save(), true);
  assert.ok(a.toasts.some((t) => /\ngen\.funscript is this project's reference script, so the stroke axis was saved to gen\.pawscript \(2\)\.funscript/.test(t.msg)), JSON.stringify(a.toasts.map((t) => t.msg)));
  assert.equal(JSON.parse(be.files.get(FREE)).actions.length, 2);
  assert.equal(await a.project.publish(), true, JSON.stringify(a.toasts.at(-1)));
  assert.equal(JSON.parse(be.files.get(FREE)).metadata.pawscript.publish.version, 1);
  assert.deepEqual([be.files.get(PLAIN), be.files.get(ALT)], [plainText, altText], 'neither reference is written');
});

test('round 3, 1: freeAxisPath skips every taken name; editTarget never returns a taken name', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js'), k = (...p) => new Set(p.map(L.pathKey));
  assert.equal(L.freeAxisPath(VIDEO, 'stroke', k()), ALT);
  assert.equal(L.freeAxisPath(VIDEO, 'stroke', k(ALT)), PLAIN);
  assert.equal(L.freeAxisPath(VIDEO, 'roll', k(`${DIR}/gen.pawscript.roll.funscript`, `${DIR}/gen.roll.funscript`)), `${DIR}/gen.pawscript (2).roll.funscript`);
  assert.equal(L.editTarget(VIDEO, { path: OG, axis: 'stroke', ours: false }, k(ALT)), PLAIN);
  assert.equal(L.editTarget(VIDEO, { path: OG, axis: 'stroke', ours: false }), ALT);
});

test('round 3, 2a: a file changed outside, its compare row removed, the project written: the next open with the file unchanged raises nothing (the project records the file as it is now)', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.funscript': 'edit' }));
  await a.project.openPaths([VIDEO]);
  assert.equal(await a.project.save(), true);
  await a.project.close();
  be.files.set(PLAIN, fun(strokes(7, 400)));     // edited in another tool
  const b = start(be, storage);
  await b.project.openPaths([VIDEO]);
  const row = b.app.doc.ghosts.find((g) => g.source?.compare);
  assert.ok(row, 'raised');
  b.app.doc.ghosts = b.app.doc.ghosts.filter((g) => g.id !== row.id);   // the owner removes the row
  b.app.history.markDirty();   // the app's ghosts watch does this (no effects under SSR)
  await b.project.flush();     // the project is written; the funscript is not (a Save would write it over, which records it anyway)
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 7, 'the funscript is still the other tool\'s');
  await b.project.close();
  const c = start(be, storage);
  await c.project.openPaths([VIDEO]);
  assert.equal(c.toasts.filter((t) => /changed outside/.test(t.msg)).length, 0, JSON.stringify(c.toasts.map((t) => t.msg)));
  assert.equal(c.app.doc.ghosts.filter((g) => g.source?.compare).length, 0);
});

test('round 3, 2b: a project that records an older sha but already holds the file as a compare row (the same sha) raises nothing again', async () => {
  const be = beside({ [PLAIN]: fun(strokes(7, 400)) }), now = (await be.readFile(PLAIN)).sha256;
  const pts = strokes(7, 400).map(([at, pos]) => [at, pos]);
  be.files.set(PROJ, JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'gen.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: strokes(6) },
    ghosts: [{ id: 'disk', name: 'gen.funscript on disk', color: 'pink', visible: false, script: pts, source: { kind: 'reference', path: PLAIN, axis: 'stroke', compare: true, sha256: now } }],
    scriptFiles: { v: 1, files: [{ path: PLAIN, sha256: 'older' }] } }));
  const { app, project, toasts } = start(be);
  assert.equal(await project.openProject(PROJ), true);
  assert.equal(toasts.filter((t) => /changed outside/.test(t.msg)).length, 0, JSON.stringify(toasts.map((t) => t.msg)));
  assert.deepEqual(app.doc.ghosts.filter((g) => g.source?.compare).map((g) => [g.id, g.visible, g.color]), [['disk', false, 'pink']]);
});

test('round 3, 3: Remove\'s Undo puts the reference back only into the document it came from', async () => {
  const C = await server.ssrLoadModule('/src/features/lanes/commands.js');
  const be = beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  be.files.set(`${DIR}/other.mp4`, 'v');
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  const g = refs(app)[0];
  C.removeRef(app, g.id);
  const undo = toasts.at(-1).opts.action;
  assert.equal(undo.label, 'Undo');
  undo.run();
  assert.deepEqual(refs(app).map((x) => x.id), [g.id], 'back in its own document');
  C.removeRef(app, g.id);
  const undo2 = toasts.at(-1).opts.action;
  assert.equal(await project.openPaths([`${DIR}/other.mp4`]), true);
  undo2.run();
  assert.deepEqual(refs(app), [], 'not inserted into the document opened since');
});

test('round 3, 6: an old compare ghost migrates to the compare row name "<file> on disk"', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js');
  const n = L.normRefs([{ id: 'disk', name: 'Reference gen.funscript', color: '#E8D8A0', visible: true, script: strokes(4), source: { kind: 'reference', path: PLAIN, axis: 'stroke' } },
    { id: 'disk2', name: 'gen.OG.funscript on disk', color: 'pink', visible: true, script: strokes(4), source: { kind: 'reference', path: OG, axis: 'stroke', compare: true } }], {});
  assert.deepEqual(n.ghosts.map((g) => [g.id, g.name, !!g.source.compare]), [['disk', 'gen.funscript on disk', true], ['disk2', 'gen.OG.funscript on disk', true]]);
});

test('round 3, 5: the fallback lane resolves a reference\'s series key the way the lanes do', async () => {
  const F = await server.ssrLoadModule('/src/app/FallbackLane.svelte'), R = await server.ssrLoadModule('/src/features/lanes/render.js');
  const T = { series: { vermilion: '#ff5a36', orange: '#ffa040' } };
  assert.equal(F.ghostColor('vermilion', T), '#ff5a36');
  assert.equal(F.ghostColor('var(--series-orange)', T), '#ffa040');
  assert.equal(F.ghostColor('#123456', T), '#123456');
  assert.equal(typeof R.readTheme().series.vermilion, 'string');
});

// ---------- review fixes (paw-hci9m round 4): a file held as a reference is never written over, moved onto or recycled ----------
const FREE = `${DIR}/gen.pawscript (2).funscript`;

test('round 4, the guard: every write, move and removal of a held file is refused (code held); other files pass; held() is on it', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js');
  const be = beside({ [PLAIN]: fun(strokes(4)), [ALT]: fun(strokes(6)) }), held = new Set([L.pathKey(ALT)]);
  be.packWrite = (dest) => ({ promise: Promise.resolve({ path: dest }), cancel() {} });
  const g = L.guardHeld(be, () => held), text = be.files.get(ALT);
  for (const [name, call] of [['writeWithBackup', () => g.writeWithBackup(ALT, 'x', {})], ['writeText', () => g.writeText(ALT, 'x')], ['writeBytes', () => g.writeBytes(ALT, new Uint8Array(1))],
    ['copy', () => g.copy(PLAIN, ALT)], ['remove', () => g.remove(ALT)], ['removeRecoverably', () => g.removeRecoverably(ALT)], ['packWrite', async () => g.packWrite(ALT, {}, []).promise]]) {
    await assert.rejects(call, (e) => e.code === 'held' && /^gen\.pawscript\.funscript is a reference in this project/.test(e.message), name);
  }
  assert.equal(be.files.get(ALT), text);
  assert.equal((await g.writeWithBackup(PLAIN, 'y', {})).path, PLAIN, 'another file is written');
  assert.equal(await g.readText(ALT), text, 'reads pass');
  assert.equal(g.held(), held);
  assert.equal(be.files.get(PLAIN), 'y');
});

test('round 4, problem 1: Publish as the free name never recycles the held .pawscript file (the stale cleanup leaves held files out)', async () => {
  const be = beside({ [OG]: fun(strokes(8, 450)) });
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  assert.equal(await project.publish(), true, JSON.stringify(toasts.at(-1)));
  assert.equal(JSON.parse(be.files.get(ALT)).metadata.pawscript.publish.version, 1);
  assert.equal(await project.importFile(ALT, { as: 'ghost' }), true);
  const held = be.files.get(ALT);
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  assert.equal(await project.publish(), false);
  const t = toasts.at(-1);
  assert.equal(t.opts.action.label, 'Publish as gen.funscript');
  assert.equal(await t.opts.action.run(), true);
  assert.equal(toasts.at(-1).msg, 'Published v2: gen.funscript', 'nothing moved to the Recycle Bin');
  assert.equal(be.files.get(ALT), held, 'the held reference stays on disk');
  assert.equal(be.recycled.has(ALT), false);
});

test('round 4, problem 2: "Replace files on disk?" never saves over a held .pawscript file: its Save as names the free file and writes it', async () => {
  const be = beside({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  const pick = pickAndOpen({ 'gen.OG.funscript': 'edit' });
  const { app, project, toasts, asked } = start(be, memStorage(), (o) => (o.rows ? pick(o) : 'alt'));
  await project.openPaths([VIDEO]);
  assert.equal(await project.save(), true);
  const altText = be.files.get(ALT);
  be.files.set(PLAIN, fun(strokes(5, 300)));   // changed in another tool
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  assert.equal(await project.save(), true, JSON.stringify(toasts.at(-1)));
  const q = asked.find((o) => o.title === 'Replace files on disk?');
  assert.equal(q.choices.find((c) => c.id === 'alt').label, 'Save as gen.pawscript (2).funscript');
  assert.equal(be.files.get(ALT), altText, 'the held reference is not written');
  assert.equal(be.files.has(`${ALT}.bak`), false);
  assert.equal(JSON.parse(be.files.get(FREE)).actions.length, 9, 'the free name got the script');
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 5, 'the changed file is left as it is');
});

test('round 4, problem 3: a reopen whose .pawscript pick is held falls back to the file the project last wrote: the axis keeps it, the note is not the wrong way round, a change outside raises its row', async () => {
  const be = beside({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await a.project.openPaths([VIDEO]);
  assert.equal(await a.project.save(), true);
  await a.project.close();
  const b = start(be, storage);
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.equal(b.app.doc.files.stroke?.path, PLAIN, 'the axis has the file it saved to');
  assert.deepEqual(b.toasts.filter((t) => /was loaded instead/.test(t.msg)), [], 'no note that the held file was loaded');
  await b.project.close();
  be.files.set(PLAIN, fun(strokes(7, 400)));   // edited in another tool
  const c = start(be, storage);
  assert.equal(await c.project.openPaths([VIDEO]), true);
  assert.deepEqual(c.app.doc.ghosts.filter((g) => g.source?.compare).map((g) => g.source.path), [PLAIN], 'its compare row, at open');
  assert.ok(c.toasts.some((t) => /^gen\.funscript changed outside Pawscript/.test(t.msg)), JSON.stringify(c.toasts.map((t) => t.msg)));
});

test('round 4, problem 3: both names held (repro B): the reopen keeps the free file it wrote, so Publish writes it in one step; Pack carries the published file', async () => {
  const PK = await server.ssrLoadModule('/src/app/pack.js');
  const be = beside({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.funscript': 'reference', 'gen.pawscript.funscript': 'reference' }));
  await a.project.openPaths([VIDEO]);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }] }; });
  assert.equal(await a.project.save(), true);
  await a.project.close();
  const b = start(be, storage);
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.equal(b.app.doc.files.stroke?.path, FREE);
  assert.equal(await b.project.publish(), true, JSON.stringify(b.toasts.at(-1)));
  assert.equal(JSON.parse(be.files.get(FREE)).metadata.pawscript.publish.version, 2, 'the saved file was taken as v1 at open (#publishedFrom)');
  // Pack: the published file (2 points), not the work since (3)
  b.app.transact('pt', () => { b.app.doc.axes = { ...b.app.doc.axes, stroke: [...b.app.doc.axes.stroke, { at: 900, pos: 50 }] }; });
  b.app.doc.media = { ...b.app.doc.media, durationMs: 60000, fps: 30 };
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  let call = null;
  be.packWrite = (dest, manifest, entries) => { call = { dest, entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  const plainText = be.files.get(PLAIN), altText = be.files.get(ALT);
  assert.equal(await PK.packProject(b.app, `${DIR}/gen.paw`), true, JSON.stringify(b.toasts.at(-1)));
  const script = call.entries.filter((e) => e.role === 'script');
  assert.deepEqual(script.map((e) => [e.name, JSON.parse(e.text).actions.length]), [['gen.funscript', 2]]);
  assert.deepEqual([be.files.get(PLAIN), be.files.get(ALT)], [plainText, altText], 'neither reference is written');
});

test('round 4, #known keeps a stored file discover does not pick: reopen, flush only, reopen, Save asks nothing (repro A, and a project from before the axis was recorded)', async () => {
  const run = async (files, picks, strip) => {
    const be = beside(files), storage = memStorage();
    const a = start(be, storage, pickAndOpen(picks));
    await a.project.openPaths([VIDEO]);
    a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }] }; });
    assert.equal(await a.project.save(), true);
    await a.project.close();
    if (strip) { const pj = JSON.parse(be.files.get(PROJ)); for (const f of pj.scriptFiles?.files || pj.extra?.scriptFiles?.files || []) delete f.axis; be.files.set(PROJ, JSON.stringify(pj)); }
    const b = start(be, storage);
    await b.project.openPaths([VIDEO]);
    b.app.history.markDirty();
    await b.project.flush();
    await b.project.close();
    const c = start(be, storage, () => 'cancel');
    await c.project.openPaths([VIDEO]);
    c.app.transact('pt', () => { c.app.doc.axes = { ...c.app.doc.axes, stroke: [...c.app.doc.axes.stroke, { at: 900, pos: 50 }] }; });
    assert.equal(await c.project.save(), true, JSON.stringify(c.toasts.at(-1)));
    assert.deepEqual(c.asked.map((o) => o.title), [], 'no "Replace files on disk?"');
    return be;
  };
  await run({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) }, { 'gen.OG.funscript': 'edit' });
  const be = await run({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6)) }, { 'gen.funscript': 'reference', 'gen.pawscript.funscript': 'reference' }, true);
  assert.equal(JSON.parse(be.files.get(FREE)).actions.length, 3);
});

test('round 4, nits: the Remove toast is dismissed once another document loads; the fallback lane paints ghosts through ghostColor', async () => {
  const C = await server.ssrLoadModule('/src/features/lanes/commands.js');
  const be = beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  be.files.set(`${DIR}/other.mp4`, 'v');
  const { app, project } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  const gone = [];
  app.toast = () => 'T1';
  app.dismiss = (id) => gone.push(id);
  C.removeRef(app, refs(app)[0].id);
  assert.deepEqual(gone, []);
  assert.equal(await project.openPaths([`${DIR}/other.mp4`]), true);
  assert.deepEqual(gone, ['T1'], 'its Undo is gone with it');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/app/FallbackLane.svelte', import.meta.url), 'utf8');
  assert.match(src, /for \(const g of app\.doc\.ghosts\)[^\n]*color: ghostColor\(g\.color, T\)/, 'the paint resolves each ghost color through ghostColor');
});

// ---------- review fixes (paw-hci9m round 5) ----------
const RUN = { id: 'run1', name: 'Run 1', script: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }], visible: true, source: { kind: 'tracker', tracker: 'flow' } };

test('round 5, 1a: Track\'s export never writes over a held .pawscript file: the next free name, said in the toast', async () => {
  const be = beside({ [ALT]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  assert.equal(await project.save(), true);
  const held = be.files.get(ALT), plain = be.files.get(PLAIN);
  app.doc.ghosts = [...app.doc.ghosts, RUN];
  assert.equal(await T.trackingFor(app).exportGhost('run1'), FREE);
  assert.equal(toasts.at(-1).msg, "Exported Run 1 to gen.pawscript (2).funscript (gen.funscript and gen.pawscript.funscript left untouched; gen.pawscript.funscript is this project's reference script)");
  assert.deepEqual([be.files.get(ALT), be.files.get(PLAIN)], [held, plain]);
  assert.equal(be.files.has(`${ALT}.bak`), false);
  assert.deepEqual(JSON.parse(be.files.get(FREE)).actions, RUN.script);
});

test('round 5, 1b: Track\'s overwrite export never writes over a held plain file: the .pawscript name instead', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit', 'gen.funscript': 'reference' }));
  await project.openPaths([VIDEO]);
  const held = be.files.get(PLAIN);
  app.doc.ghosts = [...app.doc.ghosts, RUN];
  assert.equal(await T.trackingFor(app).exportGhost('run1', true), ALT);
  assert.equal(toasts.at(-1).msg, "Exported Run 1 to gen.pawscript.funscript (gen.funscript is this project's reference script, so it was left untouched)");
  assert.equal(be.files.get(PLAIN), held);
  assert.equal(be.files.has(`${PLAIN}.bak`), false);
});

test('paw-9muwo: a held plain file is not offered for replacing: no question names a file that would never be written; Publish names two held files in the plural', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)), [OG]: fun(strokes(8, 450)) });
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit', 'gen.funscript': 'reference' }));
  await project.openPaths([VIDEO]);
  const tr = T.trackingFor(app), held = be.files.get(PLAIN), asked = [];
  tr.origExists = true;
  assert.equal(tr.replaces, false, 'the menus leave Replace the original out');
  app.doc.ghosts = [...app.doc.ghosts, RUN];
  app.confirm = async (o) => { asked.push(o.title); return true; };
  assert.equal(await tr.exportOverwrite('run1'), ALT);
  assert.deepEqual(asked, [], 'nothing is overwritten, so nothing is asked');
  assert.equal(be.files.get(PLAIN), held);
  app.doc.ghosts = app.doc.ghosts.filter((g) => g.source?.kind !== 'reference');
  assert.equal(tr.replaces, true);
  assert.equal(await tr.exportOverwrite('run1'), PLAIN);
  assert.deepEqual(asked, ['Overwrite gen.funscript?']);
  // two axes, both files held
  const P = await server.ssrLoadModule('/src/app/project.svelte.js');
  assert.equal(P.refLine([{ path: PLAIN }]), "gen.funscript is this project's reference script");
  assert.equal(P.refLine([{ path: PLAIN }, { path: ALT }]), "gen.funscript, gen.pawscript.funscript are this project's reference scripts");
});

test('paw-9muwo: Export and the stale file cleanup of Publish write and remove through the guard (a file held only by then is refused)', async () => {
  // Export: the target becomes a reference while the question about replacing it is open
  const be = beside({ [PLAIN]: fun(strokes(6)) }), late = (path, axis) => ({ id: 'late' + axis, name: 'late', visible: true, script: strokes(4), source: { kind: 'reference', path, axis } });
  const pick = pickAndOpen({ 'gen.funscript': 'edit' });
  let app;
  const s = start(be, memStorage(), (o) => { if (o.rows) return pick(o); app.doc.ghosts = [...app.doc.ghosts, late(PLAIN, 'stroke')]; return 'replace'; });
  app = s.app;
  await s.project.openPaths([VIDEO]);
  const theirs = fun(strokes(5, 300));
  be.files.set(PLAIN, theirs);
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  await s.project.exportTo({ axes: ['stroke'], at: VIDEO });
  assert.equal(be.files.get(PLAIN), theirs, 'the export does not replace it');
  assert.match(s.toasts.at(-1).msg, /gen\.funscript is a reference in this project/);

  // Publish v2 without the roll axis: v1's roll file, made a reference while v2 is being written, stays
  const ROLL = `${DIR}/gen.roll.funscript`, b2 = beside({}), t = start(b2, memStorage(), () => 'replace');
  await t.project.openPaths([VIDEO]);
  t.app.transact('pt', () => { t.app.doc.axes = { stroke: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }], roll: [{ at: 0, pos: 40 }, { at: 500, pos: 60 }] }; });
  assert.equal(await t.project.publish(), true, JSON.stringify(t.toasts.at(-1)));
  const roll = b2.files.get(ROLL);
  assert.ok(roll);
  t.app.transact('pt', () => { t.app.doc.axes = { ...t.app.doc.axes, roll: [] }; });
  const write = b2.writeWithBackup.bind(b2);
  b2.writeWithBackup = async (...a) => { if (/gen\.funscript$/.test(a[0])) t.app.doc.ghosts = [...t.app.doc.ghosts, late(ROLL, 'roll')]; return write(...a); };
  assert.equal(await t.project.publish(), true);
  assert.equal(b2.files.get(ROLL), roll, 'the stale file is not moved');
  assert.equal(b2.recycled.has(ROLL), false);
  assert.match(t.toasts.at(-1).msg, /gen\.roll\.funscript could not be moved/);
});

test('round 5, 2: a free name is the .pawscript family: no ".pawscript" name of its own, its free names stay "gen.pawscript (n)"', async () => {
  const L = await server.ssrLoadModule('/src/app/project-logic.js');
  assert.equal(L.altPathOf(FREE), null);
  assert.equal(L.altPathOf(`${DIR}/gen.pawscript (2).roll.funscript`), null);
  const taken = new Set([ALT, PLAIN, FREE].map(L.pathKey));
  assert.equal(L.freeFor(FREE, taken), `${DIR}/gen.pawscript (3).funscript`);
  assert.equal(L.freeFor(`${DIR}/gen.pawscript (2).roll.funscript`, new Set()), `${DIR}/gen.pawscript.roll.funscript`);
});

test('round 5, 2: Publish\'s toast names the file a conflict\'s Save as wrote', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)) });
  const pick = pickAndOpen({ 'gen.funscript': 'edit' });
  const { app, project, toasts } = start(be, memStorage(), (o) => (o.rows ? pick(o) : 'alt'));
  await project.openPaths([VIDEO]);
  be.files.set(PLAIN, fun(strokes(5, 300)));   // changed in another tool
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  assert.equal(await project.publish(), true, JSON.stringify(toasts.at(-1)));
  assert.equal(toasts.at(-1).msg, 'Published v1: gen.pawscript.funscript');
  assert.equal(JSON.parse(be.files.get(ALT)).metadata.pawscript.publish.version, 1);
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 5);
});

test('round 5, 3: Publish writes through the guard: a target held by the time it is written is refused, not replaced', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6)) });
  const pick = pickAndOpen({ 'gen.funscript': 'edit' });
  let app;
  const s = start(be, memStorage(), (o) => {
    if (o.rows) return pick(o);
    app.doc.ghosts = [...app.doc.ghosts, { id: 'late', name: 'gen.funscript', visible: true, script: strokes(4), source: { kind: 'reference', path: PLAIN, axis: 'stroke' } }];
    return 'replace';
  });
  app = s.app;
  await s.project.openPaths([VIDEO]);
  const theirs = fun(strokes(5, 300));
  be.files.set(PLAIN, theirs);
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at: 9000, pos: 50 }] }; });
  assert.equal(await s.project.publish(), false);
  assert.match(s.toasts.at(-1).msg, /^Publish failed at gen\.funscript: gen\.funscript is a reference in this project/);
  assert.equal(be.files.get(PLAIN), theirs);
});

test('round 5, 3: Pack writes through the guard: a pack path held as a reference is refused', async () => {
  const PK = await server.ssrLoadModule('/src/app/pack.js');
  const be = beside({ [OG]: fun(strokes(8, 450)) }), PAW = `${DIR}/gen.paw`;
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit' }));
  await project.openPaths([VIDEO]);
  app.doc.media = { ...app.doc.media, durationMs: 60000, fps: 30 };
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  let call = null;
  be.packWrite = (dest) => { call = dest; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  app.doc.ghosts = [...app.doc.ghosts, { id: 'p', name: 'gen.paw', visible: true, script: strokes(4), source: { kind: 'reference', path: PAW, axis: 'stroke' } }];
  assert.equal(await PK.packProject(app, PAW), false);
  assert.match(toasts.at(-1).msg, /^Pack failed: gen\.paw is a reference in this project/);
  assert.equal(call, null);
});

test('round 5, 4: Export with both names held says what it wrote and where, once, as a plain ok', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6)) });
  const { app, project, toasts } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'reference', 'gen.pawscript.funscript': 'reference' }));
  await project.openPaths([VIDEO]);
  app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [{ at: 100, pos: 5 }, { at: 600, pos: 95 }] }; });
  assert.equal(await project.save(), true);
  assert.equal(await project.exportTo({ axes: ['stroke'] }), true);
  const t = toasts.at(-1);
  assert.equal(t.msg, "Exported gen.pawscript (2).funscript to clips. gen.funscript is this project's reference script, so it was left untouched");
  assert.equal(t.kind, 'ok');
});

test('reopen: the file picked as Edit stays the axis\'s file when the .pawscript file beside it was ignored or removed; the old attempt is never written', async () => {
  for (const variant of ['ignore', 'remove']) {
    const be = beside({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6, 450)) }), storage = memStorage();
    const a = start(be, storage, pickAndOpen(variant === 'ignore' ? { 'gen.funscript': 'edit', 'gen.pawscript.funscript': 'ignore' } : { 'gen.funscript': 'edit' }));
    assert.equal(await a.project.openPaths([VIDEO]), true);
    if (variant === 'remove') T.trackingFor(a.app).remove(refs(a.app).find((g) => g.source.path === ALT).id);
    const add = (app, at) => app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...app.doc.axes.stroke, { at, pos: 50 }] }; });
    add(a.app, 20000);
    assert.equal(await a.project.save(), true);
    await a.project.close();
    const altText = be.files.get(ALT);
    const b = start(be, storage);
    assert.equal(await b.project.openProject(PROJ), true);
    assert.equal(b.app.doc.files.stroke?.path, PLAIN, `${variant}: the axis keeps the file he picked`);
    assert.ok(b.toasts.some((t) => /gen\.pawscript\.funscript also exists; gen\.funscript \(the file this project saves to\) was loaded instead/.test(t.msg)), JSON.stringify(b.toasts.map((t) => t.msg)));
    add(b.app, 21000);
    assert.equal(await b.project.save(), true);
    assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 22, `${variant}: saved to the file he picked`);
    assert.equal(be.files.get(ALT), altText, `${variant}: the old attempt is left as it is`);
  }
});

test('reopen: a copied project folder saves to its own copy of the recorded file, never to the folder it came from', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20)), [ALT]: fun(strokes(6, 450)) }), storage = memStorage();
  const a = start(be, storage, pickAndOpen({ 'gen.funscript': 'edit', 'gen.pawscript.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [...a.app.doc.axes.stroke, { at: 20000, pos: 50 }] }; });
  assert.equal(await a.project.save(), true);
  await a.project.close();
  for (const p of [VIDEO, PROJ, PLAIN, ALT]) be.files.set(p.replace(DIR, 'C:/copy'), be.files.get(p));
  const before = be.files.get(PLAIN);
  const b = start(be, memStorage());
  assert.equal(await b.project.openProject('C:/copy/gen.pawproj'), true);
  assert.equal(b.app.doc.files.stroke?.path, 'C:/copy/gen.funscript');
  b.app.transact('pt', () => { b.app.doc.axes = { ...b.app.doc.axes, stroke: [...b.app.doc.axes.stroke, { at: 21000, pos: 50 }] }; });
  assert.equal(await b.project.save(), true);
  assert.equal(JSON.parse(be.files.get('C:/copy/gen.funscript')).actions.length, 22);
  assert.equal(be.files.get(PLAIN), before, 'the original folder is not written');
});

test('reopen: a file answered Ignore stays someone else\'s: Save asks before replacing it, as at the first open; the project records it as no axis\'s file', async () => {
  const be = beside({ [PLAIN]: fun(strokes(3), { creator: 'someone else' }) }), plainText = be.files.get(PLAIN);
  const add = (app, at) => app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...(app.doc.axes.stroke || []), { at, pos: 50 }] }; });
  const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  for (const at of [1000, 2000, 3000, 4000]) add(a.app, at);
  assert.equal(await a.project.save(), false, 'canceled');
  assert.deepEqual(a.asked.map((o) => o.title), ['Scripts beside gen.mp4', 'Replace files on disk?']);
  await a.project.flush();
  await a.project.close();
  assert.deepEqual(JSON.parse(be.files.get(PROJ)).scriptFiles, { v: 1, files: [] }, 'the record is written, empty');
  const b = start(be, memStorage(), () => 'cancel');
  assert.equal(await b.project.openProject(PROJ), true);
  assert.equal(b.app.doc.files.stroke, undefined, 'not the axis\'s file');
  assert.equal(await b.project.save(), false);
  assert.deepEqual(b.asked.map((o) => o.title), ['Replace files on disk?'], 'it asks again');
  assert.equal(be.files.get(PLAIN), plainText, 'left as it is');
});

test('reopen: a variant picked as Edit with the plain file ignored saves to the .pawscript name the open note promised, also when it was never saved before the reopen', async () => {
  const be = beside({ [PLAIN]: fun(strokes(3), { creator: 'someone else' }), [OG]: fun(strokes(8, 450)) }), plainText = be.files.get(PLAIN), ogText = be.files.get(OG);
  const a = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit', 'gen.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [...a.app.doc.axes.stroke, { at: 20000, pos: 50 }] }; });
  await a.project.flush();
  await a.project.close();
  const b = start(be, memStorage(), () => 'cancel');
  assert.equal(await b.project.openProject(PROJ), true);
  assert.equal(b.app.doc.files.stroke?.path, ALT);
  assert.deepEqual(b.toasts.filter((t) => /was loaded instead/.test(t.msg)), [], 'no note that the ignored file was loaded');
  assert.equal(await b.project.save(), true, JSON.stringify(b.toasts.at(-1)));
  assert.deepEqual(b.asked, []);
  assert.equal(JSON.parse(be.files.get(ALT)).actions.length, 9);
  assert.deepEqual([be.files.get(PLAIN), be.files.get(OG)], [plainText, ogText], 'neither is written');
});

test('reopen from app data: a file answered Ignore stays someone else\'s when the work comes back from a snapshot', async () => {
  const be = beside({ [PLAIN]: fun(strokes(3), { creator: 'someone else' }) }), plainText = be.files.get(PLAIN);
  const w = be.writeWithBackup.bind(be);
  be.writeWithBackup = async (p, ...x) => { if (p === PROJ) throw Object.assign(new Error('read-only'), { code: 'io' }); return w(p, ...x); };
  const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 1000, pos: 10 }, { at: 2000, pos: 90 }] }; });
  await a.project.flush();
  assert.ok(a.project.keptIn, 'kept in app data');
  assert.equal(await a.project.close({ quit: true }), true);
  be.writeWithBackup = w;
  const b = start(be, memStorage(), () => 'cancel');
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.ok(b.toasts.some((t) => /^Restored the work kept in app data/.test(t.msg)), JSON.stringify(b.toasts.map((t) => t.msg)));
  assert.equal(b.app.doc.files.stroke, undefined, 'not the axis\'s file');
  assert.equal(await b.project.save(), false);
  assert.ok(b.asked.some((o) => o.title === 'Replace files on disk?'), JSON.stringify(b.asked.map((o) => o.title)));
  assert.equal(be.files.get(PLAIN), plainText, 'left as it is');
});

test('reopen: both files on the axis answered Ignore: no note says one of them was loaded', async () => {
  const be = beside({ [PLAIN]: fun(strokes(3)), [ALT]: fun(strokes(6, 450)) });
  const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'ignore', 'gen.pawscript.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  a.app.transact('pt', () => { a.app.doc.axes = { ...a.app.doc.axes, stroke: [{ at: 1000, pos: 10 }, { at: 2000, pos: 90 }] }; });
  await a.project.flush();
  await a.project.close();
  const b = start(be, memStorage());
  assert.equal(await b.project.openProject(PROJ), true);
  assert.equal(b.app.doc.files.stroke, undefined);
  assert.deepEqual(b.toasts.filter((t) => /was loaded instead/.test(t.msg)).map((t) => t.msg), []);
});

const addPt = (app, at) => app.transact('pt', () => { app.doc.axes = { ...app.doc.axes, stroke: [...(app.doc.axes.stroke || []), { at, pos: 50 }] }; });

test('reopen: an export to another folder never makes an ignored or removed file beside the video the project\'s own', async () => {
  for (const variant of ['ignore', 'remove']) {
    const be = beside({ [PLAIN]: fun(strokes(3), { creator: 'someone else' }) }), plainText = be.files.get(PLAIN);
    const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': variant === 'ignore' ? 'ignore' : 'reference' }));
    assert.equal(await a.project.openPaths([VIDEO]), true);
    for (const at of [1000, 2000, 3000, 4000]) addPt(a.app, at);
    assert.equal(await a.project.exportTo({ axes: ['stroke'], dir: 'C:/out' }), true, JSON.stringify(a.toasts.at(-1)));
    assert.ok(be.files.has('C:/out/gen.funscript'));
    addPt(a.app, 5000);
    await a.project.flush();
    await a.project.close();
    if (variant === 'remove') {   // a later session removes the reference row
      const m = start(be, memStorage());
      assert.equal(await m.project.openProject(PROJ), true);
      T.trackingFor(m.app).remove(refs(m.app).find((g) => g.source.path === PLAIN).id);
      addPt(m.app, 5500);
      await m.project.flush();
      assert.deepEqual(refs(m.app), []);
      await m.project.close();
    }
    const b = start(be, memStorage(), () => 'cancel');
    assert.equal(await b.project.openProject(PROJ), true);
    assert.equal(b.app.doc.files.stroke, undefined, `${variant}: not the axis's file`);
    assert.deepEqual(b.toasts.filter((t) => /changed outside/.test(t.msg)), [], `${variant}: no "changed outside"`);
    addPt(b.app, 6000);
    assert.equal(await b.project.save(), false, `${variant}: canceled`);
    assert.deepEqual(b.asked.map((o) => o.title), ['Replace files on disk?'], `${variant}: it asks`);
    assert.equal(be.files.get(PLAIN), plainText, `${variant}: left as it is`);
    const rec = JSON.parse(be.files.get(PROJ)).scriptFiles.files;
    assert.ok(!rec.some((x) => x.path === PLAIN), `${variant}: the record never lists the ignored file`);
  }
});

test('reopen: his own export beside the video stays his: neither the next export nor Save asks', async () => {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v');
  const a = start(be, memStorage());
  assert.equal(await a.project.openPaths([VIDEO]), true);
  for (const at of [1000, 2000, 3000]) addPt(a.app, at);
  await a.project.flush();
  assert.equal(await a.project.exportTo({ axes: ['stroke'] }), true);
  assert.equal(a.app.doc.dirty, false, 'an export is no unsaved work');
  await a.project.close();
  const b = start(be, memStorage(), () => 'cancel');
  assert.equal(await b.project.openProject(PROJ), true);
  addPt(b.app, 4000);
  assert.equal(await b.project.exportTo({ axes: ['stroke'] }), true, JSON.stringify(b.asked.map((o) => o.title)));
  addPt(b.app, 5000);
  assert.equal(await b.project.save(), true, JSON.stringify(b.toasts.at(-1)));
  assert.deepEqual(b.asked, []);
  assert.equal(JSON.parse(be.files.get(PLAIN)).actions.length, 5);
});

test('an export from a document with no project and no edits makes no project', async () => {
  for (const dir of ['C:/out', null]) {
    const be = beside({ [PLAIN]: fun(strokes(4), OURS_MD) });
    const a = start(be, memStorage());
    assert.equal(await a.project.openPaths([VIDEO]), true);
    assert.equal(a.app.doc.dirty, false);
    assert.equal(await a.project.exportTo({ axes: ['stroke'], dir }), true, JSON.stringify(a.toasts.at(-1)));
    assert.equal(a.app.doc.dirty, false, `${dir}: an export is no unsaved work`);
    await a.project.flush();
    assert.ok(![...be.files.keys()].some((p) => /\.pawproj$|\.pawhistory\//.test(p)), `${dir}: no project, no history: ${[...be.files.keys()]}`);
    assert.ok(!a.toasts.some((t) => /^Kept as/.test(t.msg)));
  }
});

test('reopen: a variant picked as Edit keeps its title, creator and tags in the file Save writes, also when it was never saved before the reopen', async () => {
  const md = { title: 'T', creator: 'C', tags: ['x'] };
  for (const reopen of [false, true]) {
    const be = beside({ [PLAIN]: fun(strokes(3), { creator: 'someone else' }), [OG]: fun(strokes(8, 450), md) });
    const a = start(be, memStorage(), pickAndOpen({ 'gen.OG.funscript': 'edit', 'gen.funscript': 'ignore' }));
    assert.equal(await a.project.openPaths([VIDEO]), true);
    addPt(a.app, 20000);
    let p = a.project;
    if (reopen) {
      await a.project.flush();
      await a.project.close();
      const b = start(be, memStorage(), () => 'cancel');
      assert.equal(await b.project.openProject(PROJ), true);
      p = b.project;
    }
    assert.equal(await p.save(), true);
    const m = JSON.parse(be.files.get(ALT)).metadata;
    assert.deepEqual([m.title, m.creator, m.tags], ['T', 'C', ['x']], `reopen ${reopen}: his file's keys kept`);
  }
});

test('reopen from app data by the video: the save target and its keys come from the snapshot\'s record, and no note says the old attempt was loaded', async () => {
  const be = beside({ [PLAIN]: fun(strokes(20), { title: 'T', creator: 'C' }), [ALT]: fun(strokes(6, 450)) }), altText = be.files.get(ALT);
  const w = be.writeWithBackup.bind(be);
  be.writeWithBackup = async (p, ...x) => { if (p === PROJ) throw Object.assign(new Error('read-only'), { code: 'io' }); return w(p, ...x); };
  const a = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit', 'gen.pawscript.funscript': 'ignore' }));
  assert.equal(await a.project.openPaths([VIDEO]), true);
  addPt(a.app, 20000);
  await a.project.flush();
  assert.ok(a.project.keptIn, 'kept in app data');
  assert.equal(await a.project.close({ quit: true }), true);
  be.writeWithBackup = w;
  const b = start(be, memStorage(), () => 'cancel');
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.ok(b.toasts.some((t) => /^Restored the work kept in app data/.test(t.msg)), JSON.stringify(b.toasts.map((t) => t.msg)));
  assert.deepEqual(b.toasts.filter((t) => /gen\.funscript also exists/.test(t.msg)).map((t) => t.msg), []);
  assert.equal(b.app.doc.files.stroke?.path, PLAIN);
  addPt(b.app, 21000);
  assert.equal(await b.project.save(), true, JSON.stringify(b.toasts.at(-1)));
  assert.deepEqual(b.asked, []);
  const f = JSON.parse(be.files.get(PLAIN));
  assert.equal(f.actions.length, 22);
  assert.deepEqual([f.metadata.title, f.metadata.creator], ['T', 'C'], 'his file\'s keys kept');
  assert.equal(be.files.get(ALT), altText, 'the old attempt is left as it is');
});

test('paw-tghb8: an answered reference keeps its author through save and reopen; the edited file as opened keeps its name', async () => {
  const be = beside({ [PLAIN]: fun(strokes(6), { creator: 'Someone' }), [OG]: fun(strokes(8, 450), { creator: 'Scripter9' }) });
  const { app, project } = start(be, memStorage(), pickAndOpen({ 'gen.funscript': 'edit', 'gen.OG.funscript': 'reference' }));
  assert.equal(await project.openPaths([VIDEO]), true);
  assert.equal(refs(app).find((g) => g.source.path === OG).source.author, 'Scripter9');
  assert.deepEqual(app.doc.project.extra.openedMeta, { stroke: { name: 'gen.funscript', author: 'Someone' } });
  assert.equal(await project.save(), true);
  await project.close();
  const b = start(be, memStorage());
  assert.equal(await b.project.openPaths([VIDEO]), true);
  assert.equal(refs(b.app).find((g) => g.source.path === OG).source.author, 'Scripter9');
  assert.deepEqual(b.app.doc.project.extra.openedMeta, { stroke: { name: 'gen.funscript', author: 'Someone' } });
});
