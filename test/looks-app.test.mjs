// Looks in the app (paw-bmlb6.2, features/timeline/looks.svelte.js through vite's SSR transform): trying one writes nothing, a click is one
// undo step on the right modifier, his own looks and their file. No real project.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let server, MA, LK, ST, FX, FIN, CA, CF, CL, keys;
before(async () => {
  keys = new Set();
  globalThis.addEventListener ??= (k, f) => k === 'keydown' && keys.add(f);
  globalThis.removeEventListener ??= (k, f) => keys.delete(f);
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  MA = await L('/dev/mock-app.js'); FX = await L('/src/lib/fx-looks.js'); FIN = await L('/src/lib/finish.js');
  LK = await L('/src/features/timeline/looks.svelte.js'); ST = await L('/src/features/timeline/state.svelte.js');
  CA = await L('/src/features/timeline/commands-add.js'); CF = await L('/src/features/timeline/commands-fx.js'); CL = await L('/src/features/timeline/commands-looks.js');
});
after(() => server?.close());
beforeEach(() => LK.endPeek());

const stroke = []; for (let t = 0, k = 0; t <= 20000; t += 400, k++) stroke.push({ at: t, pos: k % 2 ? 90 : 10 });
function mk({ range = { t0: 4000, t1: 8000 } } = {}) {
  const app = MA.createMockApp({ doc: { axes: { stroke }, ...docT([{ start_ms: 0, end_ms: 20000 }]), fx: [] }, commands: [...CA.default, ...CF.default, ...CL.default], keys: false }), toasts = [];
  app.toast = (m, k, o) => toasts.push({ m, ...o });
  app.doc.range = range;
  ST.bindApp(app);
  return { app, toasts };
}
const look = (id) => FX.findLook(id), state = (app) => JSON.stringify([app.doc.fx, app.doc.marks]);

test('held on a tile, a look plays in the final script and leaves nothing behind; a key that edits ends it first', async () => {
  const { app } = mk(), was = state(app), plays = () => JSON.stringify(FIN.finalOf(app, 'stroke')), before = plays(), n = app.history.entries.length;
  LK.peekLook(app, look('slap/soft'), { delay: 5 });
  assert.equal(plays(), before, 'not at once: a pointer passing over plays nothing');
  await wait(20);
  assert.notEqual(plays(), before, 'the played script has it');
  LK.peekLook(app, look('wriggle/climb'), { delay: 5 });
  assert.equal(state(app), was, 'the next tile: from what it was');
  await wait(20);
  for (const f of [...keys]) f({ key: ' ' });
  assert.notEqual(plays(), before, 'Space plays on');
  for (const f of [...keys]) f({ key: 'u' });
  assert.deepEqual([state(app), plays() === before, app.history.entries.length, app.history.busy], [was, true, n, false]);
});

test('a save while a look plays: the document is unsaved again after it, so the file gets what it was', async () => {
  const { app } = mk();
  app.history.markDirty();
  LK.peekLook(app, look('slap/soft'), { delay: 1 });
  await wait(15);
  app.history.markSaved();
  LK.endPeek();
  assert.equal(app.doc.dirty, true);
});

test('a click adds it over the range on the Actions row, one step, selected; the same kind selected: changed in place', () => {
  const { app } = mk(), n = app.history.entries.length;
  assert.equal(LK.pickLook(app, look('wriggle/steady')), true);
  const e = app.doc.fx[0], m = app.doc.marks.find((x) => x.id === e.on);
  assert.deepEqual([e.kind, e.look, e.t0, e.t1, m?.tag, ST.tl.mark, app.history.entries.length], ['wriggle', 'wriggle/steady', 4000, 8000, 'wiggle', m?.id, n + 1]);
  LK.pickLook(app, look('wriggle/catch'));
  assert.deepEqual([app.doc.fx.length, app.doc.fx[0].id, app.doc.fx[0].look, app.doc.fx[0].params.dir, app.history.entries.length], [1, e.id, 'wriggle/catch', 'down', n + 2]);
  app.undo();
  assert.equal(app.doc.fx[0].look, 'wriggle/steady');
  LK.pickLook(app, look('slap/hips'));
  assert.equal(app.doc.fx.length, 2, 'another kind: added on top');
  app.doc.range = { t0: 12000, t1: 15000 };
  ST.tl.fx = null; ST.tl.mark = m.id;
  LK.pickLook(app, look('wriggle/tongue'));
  assert.deepEqual(app.doc.fx.filter((x) => x.kind === 'wriggle').map((x) => x.t0), [4000, 12000], 'a range elsewhere: a new one there');
});

// paw-bmlb6.3: every kind is a mark on the Actions row, whatever adds it, and there is one memory of the last one
test('every look of every span kind lands on the Actions row; Shift+Q adds a tile\'s look again, over a range he set wherever the playhead is', async () => {
  for (const l of FX.LOOKS) {
    const { app } = mk(), p = LK.planAdd(app, l, { t0: 4000, t1: 8000, at: 5000 });
    assert.equal(!!p.mark, l.kind !== 'nudge', l.id);
    if (p.mark) assert.equal(p.fx.find((e) => e.id === p.id).on ?? p.mark, p.mark, l.id);
  }
  const CM = await server.ssrLoadModule('/src/features/timeline/commands-mods.js'), { app } = mk();
  LK.pickLook(app, look('amplitude/alternate'));
  app.doc.range = { t0: 12000, t1: 15000 };
  CM.default.find((c) => c.id === 'timeline.mod.repeat').run(app);
  assert.deepEqual(app.doc.fx.map((e) => [e.kind, e.look, e.t0, e.t1, !!e.on]), [['amplitude', 'amplitude/alternate', 4000, 8000, true], ['amplitude', 'amplitude/alternate', 12000, 15000, true]]);
});

test('linked ones change together; a baked one refuses; a spurt\'s look is its Orgasm\'s', () => {
  const { app, toasts } = mk();
  app.doc.fx = [{ id: 'a', kind: 'amplitude', t0: 0, t1: 2000, params: {}, link: 'g' }, { id: 'b', kind: 'amplitude', t0: 3000, t1: 5000, params: {}, link: 'g' }, { id: 'c', kind: 'smooth', t0: 0, t1: 5000, params: {}, baked: true }];
  LK.pickLook(app, look('amplitude/alternate'), { e: app.doc.fx[0] });
  assert.deepEqual(app.doc.fx.slice(0, 2).map((x) => x.params.pivot), ['top', 'top']);
  assert.equal(LK.pickLook(app, look('smooth/heavy'), { e: app.doc.fx[2] }), false);
  assert.match(toasts.at(-1).m, /baked/);
  const o = mk().app;
  o.doc.fx = [{ id: 'o', kind: 'orgasm', t0: 0, t1: 9000, params: {} }];
  o.player.seek(5000);
  LK.pickLook(o, look('spurt/dribble'));
  const s = o.doc.fx.find((x) => x.kind === 'spurt');
  assert.equal(o.doc.fx.find((x) => x.id === 'o').params.count, look('spurt/dribble').params.count);
  assert.equal(LK.stateOf(o, s).text, look('spurt/dribble').name);
});

test('his own: save, change, overwrite, default for new ones, delete with its way back', () => {
  const { app, toasts } = mk();
  LK.pickLook(app, look('wriggle/steady'));
  app.doc.fx = app.doc.fx.map((e) => ({ ...e, params: { ...e.params, slip: 9 } }));
  assert.equal(LK.stateOf(app, app.doc.fx[0]).text, 'Steady, changed');
  app.commands.run('timeline.look.save');
  const own = LK.ownLooks(app)[0];
  assert.deepEqual([own.name, own.params.slip, app.doc.fx[0].look, LK.naming.id], ['Wriggle 1', 9, own.id, own.id]);
  LK.renameLook(app, own.id, 'Rimming');
  assert.equal(LK.stateOf(app, app.doc.fx[0]).text, 'Rimming');
  app.doc.fx = app.doc.fx.map((e) => ({ ...e, params: { ...e.params, slip: 4 } }));
  app.commands.run('timeline.look.overwrite');
  assert.deepEqual([LK.ownLooks(app)[0].params.slip, LK.ownLooks(app)[0].name], [4, 'Rimming']);
  app.commands.run('timeline.look.default');
  app.player.seek(15000);
  CA.applyPick(app, { type: 'mod', tag: 'wiggle' }, 15000);
  assert.deepEqual([app.doc.fx.at(-1).look, app.doc.fx.at(-1).params.slip], [own.id, 4], 'Shift+A starts from it');
  LK.deleteLook(app, own.id);
  assert.deepEqual([LK.ownLooks(app), app.settings.get('fx.defaultLook'), app.doc.fx.at(-1).params.slip], [[], {}, 4]);
  toasts.at(-1).action.run();
  assert.deepEqual([LK.ownLooks(app).length, app.settings.get('fx.defaultLook').wriggle], [1, own.id]);
});

test('export and import: a file of looks; the ones he has are left out, a look under a taken id gets its own', async () => {
  const { app, toasts } = mk(), files = {};
  app.backend = { ...app.backend, saveDialog: async () => 'a.json', openDialog: async () => 'a.json', writeText: async (p, t) => { files[p] = t; }, readText: async (p) => files[p] };
  assert.match(app.commands.whyNot('timeline.look.export'), /no looks yet/);
  LK.pickLook(app, look('slap/soft'));
  LK.saveLook(app, app.doc.fx[0]);
  assert.equal(await LK.exportLooks(app), true);
  await LK.importLooks(app);
  assert.equal(LK.ownLooks(app).length, 1);
  assert.match(toasts.at(-1).m, /0 looks imported, 1 you already have/);
  files['a.json'] = files['a.json'].replace('Slap 1', 'Other');
  await LK.importLooks(app);
  assert.deepEqual([LK.ownLooks(app).map((l) => l.name), new Set(LK.ownLooks(app).map((l) => l.id)).size], [['Slap 1', 'Other'], 2]);
  files['a.json'] = 'x';
  assert.equal(await LK.importLooks(app), false);
  assert.match(toasts.at(-1).m, /not imported/);
});
