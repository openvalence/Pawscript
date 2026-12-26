// paw-hci9m: the lane menu's References submenu is the Track panel's reference rows in menu form: one entry per reference
// of the lane, each with Diff (several at once), Color (the series colors) and Remove, acting on the same ghosts. (Its eye is in the Ghosts submenu.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
});
after(() => server?.close());

const ref = (id, name, color, axis = 'stroke') => ({ id, name, color, visible: true, source: { kind: 'reference', path: `C:/v/${name}`, axis }, script: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }] });

test('References submenu: one entry per reference of this lane; Diff, Color and Remove act on that one only', () => {
  const app = M.createMockApp({ commands: C.default, keys: false, doc: { axes: { stroke: [{ at: 0, pos: 0 }] },
    ghosts: [ref('ref', 't.OG.funscript', 'orange'), ref('ref2', 't.PS.funscript', 'yellow'), ref('ref3', 't.roll.funscript', 'green', 'roll')] } });
  const menu = () => C.contextItems(app, 'stroke').find((x) => x.label === 'References');
  assert.deepEqual(menu().items.map((x) => x.label), ['t.OG.funscript', 't.PS.funscript'], 'the roll reference is on its own lane');
  const of = (name) => Object.fromEntries(menu().items.find((x) => x.label === name).items.filter((x) => x.label).map((x) => [x.label, x]));
  assert.equal(of('t.OG.funscript').Show, undefined, 'the eye lives in Ghosts');
  C.contextItems(app, 'stroke').find((x) => x.label === 'Ghosts').items.find((x) => x.label === 't.OG.funscript').run();
  of('t.OG.funscript').Diff.run();
  of('t.PS.funscript').Diff.run();
  assert.deepEqual(app.doc.ghosts.map((g) => [g.id, g.visible, !!g.diff]), [['ref', false, true], ['ref2', true, true], ['ref3', true, false]], 'two diffed at once');
  assert.equal(C.contextItems(app, 'stroke').find((x) => x.label === 'Ghosts').items.find((x) => x.label === 't.OG.funscript').checked, false);
  const colors = of('t.PS.funscript').Color.items;
  assert.ok(colors.every((c) => c.type === 'radio') && colors.find((c) => c.checked).label === 'Yellow');
  colors.find((c) => c.label === 'Pink').run();
  assert.equal(app.doc.ghosts.find((g) => g.id === 'ref2').color, 'pink');
  of('t.OG.funscript').Remove.run();
  assert.deepEqual(app.doc.ghosts.map((g) => g.id), ['ref2', 'ref3']);
});

test('review 4: Remove says so, and its Undo puts the row back where it was, eye, diff and color kept', () => {
  const app = M.createMockApp({ commands: C.default, keys: false, doc: { axes: { stroke: [{ at: 0, pos: 0 }] },
    ghosts: [ref('ref', 't.OG.funscript', 'orange'), { ...ref('ref2', 't.PS.funscript', 'pink'), visible: false, diff: true }, ref('ref3', 't.x.funscript', 'green')] } });
  const toasts = [];
  app.toast = (msg, kind, opts = {}) => toasts.push({ msg, opts });
  const item = (name, label) => C.contextItems(app, 'stroke').find((x) => x.label === 'References').items.find((x) => x.label === name).items.find((x) => x.label === label);
  item('t.PS.funscript', 'Remove').run();
  assert.deepEqual(app.doc.ghosts.map((g) => g.id), ['ref', 'ref3']);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].msg, 'Removed t.PS.funscript');
  assert.equal(toasts[0].opts.action.label, 'Undo');
  toasts[0].opts.action.run();
  assert.deepEqual(app.doc.ghosts.map((g) => [g.id, g.visible, !!g.diff, g.color]), [['ref', true, false, 'orange'], ['ref2', false, true, 'pink'], ['ref3', true, false, 'green']]);
  toasts[0].opts.action.run();
  assert.equal(app.doc.ghosts.length, 3, 'a second Undo adds nothing');
});
