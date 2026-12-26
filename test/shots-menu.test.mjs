// UI audit 2, batch E: the Shots row and the filmstrip share their clicks (shotClick) and their right-click menus (shot-acts.js):
// the Shift / Ctrl / Alt table, a right-click that leaves the I/O range alone, Delete with nothing selected, the cut and fade menus,
// the dropped-facts words of a merge, and no Effect submenu outside Refine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, ST, SEL, SH, SC, SA;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [MA, ST, SEL, SH, SC, SA] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/selection.js', '/src/lib/shown.svelte.js',
    '/src/features/timeline/commands-scenes.js', '/src/features/timeline/shot-acts.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const S = (a, b, x = {}) => ({ start_ms: a, end_ms: b, ...x });
const mk = (shots = [S(0, 4000), S(4000, 8000), S(8000, 12000), S(12000, 16000)], mode = 'scenes') => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [{ at: 1000, pos: 10 }, { at: 6000, pos: 90 }] }, shots, marks: [] }, keys: false });
  app.doc.media = { durationMs: 16000 };
  app.mode = mode;
  const said = [];
  app.toast = (t) => said.push(t);
  app.said = said;
  ST.bindApp(app); SEL.bindSelection(app);
  SH.shown.app = app;
  ST.setSel();
  return app;
};
const click = (app, i, mods = {}) => SC.shotClick(app, { altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, ...mods }, ST.timelineOf(app).shots, i);
const picked = () => [...ST.tl.shots];
const labels = (items) => items.filter((x) => x.label).map((x) => x.label);

test('shotClick: a plain click picks the shot, Shift adds or removes one, Ctrl extends from the active shot, Alt picks the action run', () => {
  const app = mk();
  click(app, 1);
  assert.deepEqual(picked(), [1]);
  click(app, 3, { shiftKey: true });
  assert.deepEqual(picked(), [1, 3], 'Shift: one shot in');
  click(app, 1, { shiftKey: true });
  assert.deepEqual(picked(), [3], 'Shift: the same shot out');
  click(app, 0);
  click(app, 2, { ctrlKey: true });
  assert.deepEqual(picked(), [0, 1, 2], 'Ctrl: every shot from the active one to the click');
  click(app, 3, { metaKey: true });
  assert.deepEqual(picked(), [0, 1, 2, 3], 'Cmd is Ctrl');
  click(app, 2, { altKey: true });
  assert.deepEqual(picked(), ST.selRun(ST.timelineOf(app), 2).shots, 'Alt: the shot\'s action run');
  assert.ok(picked().includes(2));
});

test('a click makes the shot the I/O range; Shift and Ctrl make the hull the range, and a right-click leaves a range alone', () => {
  const app = mk();
  click(app, 1);
  assert.deepEqual([app.doc.range.t0, app.doc.range.t1], [4000, 8000]);
  app.doc.range = { t0: 100, t1: 900 };
  const items = SA.shotMenuItems(app, { i: 2, t: 9000 });
  assert.deepEqual(picked(), [2], 'the right-click selected the shot it is on');
  assert.deepEqual(app.doc.range, { t0: 100, t1: 900 }, 'the I/O range stays: a right-click is not a Track selection');
  assert.ok(items.length > 3);
  SA.shotMenuItems(app, { i: 2, t: 9000 });
  assert.deepEqual(picked(), [2], 'a selected shot keeps the selection');
});

test('the single-shot menu: title, headed groups, Bake last before the merges, Delete last', () => {
  const app = mk();
  const m = SA.shotMenuItems(app, { i: 1, t: 5000 });
  assert.match(m[0].section, /^Shot 2 · 0:04\.0 to 0:08\.0 · /);
  const names = labels(m);
  for (const l of ['Camera', 'Cutaway', 'Zoom to shot']) assert.ok(names.includes(l), l);
  assert.ok(names.indexOf('Camera') < names.indexOf('Cutaway') && names.indexOf('Cutaway') < names.indexOf('Zoom to shot'));
  assert.equal(names.at(-1), 'Delete', 'Delete is last');
  assert.equal(names.at(-2), 'Merge with the next shot');
  assert.ok(names.includes('Modifier') && !names.includes('Effect'), 'the Modifier submenu, in every tab (paw-bmlb6.3)');
  assert.ok(!names.includes('Merge with previous shot'));
  assert.equal(labels(SA.shotMenuItems(mk(undefined, 'refine'), { i: 1, t: 5000 })).includes('Modifier'), true, 'Refine too');
  assert.ok(!labels(SA.shotMenuItems(app, { i: 0, t: 500 })).includes('Delete'), 'the first shot has no cut before it');
  assert.equal(m.find((x) => x.label === 'Delete').cmd, 'lanes.delete', 'its key is looked up in the Shots tab');
  assert.equal(SA.shotMenuItems(mk(undefined, 'track'), { i: 1, t: 5000 }).find((x) => x.label === 'Delete').cmd, undefined, 'and not where it does not work');
});

test('a selection of shots: the same facts in the title, Merge N shots, Bake where they play live', () => {
  const app = mk();
  click(app, 0);
  click(app, 2, { ctrlKey: true });
  const m = SA.shotMenuItems(app, { i: 1, t: 5000 });
  assert.match(m[0].section, /^Shots 1 to 3 · 0:00\.0 to 0:12\.0 · /);
  assert.ok(labels(m).includes('Merge 3 shots'));
  click(app, 0); click(app, 2, { shiftKey: true });
  assert.match(SA.shotMenuItems(app, { i: 2, t: 9000 })[0].section, /^2 shots · /, 'a gap: counted, not a range');
  assert.ok(labels(SA.shotMenuItems(app, { i: 2, t: 9000 })).includes('Merge shots 1 to 3'), 'and the merge says what it takes');
});

test('a cut\'s menu: Cut at, Go to the cut, a frame earlier / later, Merge across; a fade\'s: Remove the fade, Set the length…', () => {
  const app = mk();
  const m = SA.cutMenuItems(app, 2);
  assert.equal(m[0].section, 'Cut at 0:08.0');
  assert.deepEqual(labels(m), ['Go to the cut', 'Move a frame earlier', 'Move a frame later', 'Dissolve', 'Merge across']);
  assert.equal(ST.tl.cut, 8000, 'the clicked cut is the selected one');
  m.find((x) => x.label === 'Go to the cut').run();
  assert.equal(app.player.timeMs, 8000);
  const f = SA.fadeMenuItems(app, { kind: 'fade-in', ts: 4000, t1: 4300 }, () => {});
  assert.deepEqual(labels(f), ['Remove the fade', 'Set the length…']);
  assert.deepEqual(labels(SA.fadeMenuItems(app, { kind: 'fade-in', ts: 4000, t1: 4300 }, null)), ['Remove the fade'], 'no dialog: no length');
  const shown = (x) => { let d; SA.fadeMenuItems(app, x, (spec) => { d = spec; }).find((r) => r.label === 'Set the length…').run(); return SA.parseFadeLength(d.fields[0].value, app.player.frameMs); };
  assert.ok(Math.abs(shown({ kind: 'fade-in', ts: 4000, t1: 4300 }) - 300) <= app.player.frameMs / 2);
  assert.ok(Math.abs(shown({ kind: 'fade-out', ts: ST.durOf(app) - 1000, t1: null }) - 1000) <= app.player.frameMs / 2, 'the fade that ends the video: its length, not one frame');
  assert.equal(SA.parseFadeLength('f9', 40), 360);
  assert.equal(SA.parseFadeLength('0.3s', 40), 300);
  assert.equal(SA.parseFadeLength('250ms', 40), 250);
  assert.equal(SA.parseFadeLength('6', 40), 240);
  assert.ok(Number.isNaN(SA.parseFadeLength('soon', 40)));
});

test('Delete with nothing selected does nothing, and says so; a selected shot merges into the one before', () => {
  const app = mk();
  const before = app.doc.shots;
  app.player.seek(9000);   // the playhead is on shot 3: it is no selection
  SC.structure.removeCuts(app);
  assert.equal(app.doc.shots, before, 'nothing merged');
  assert.deepEqual(app.said.at(-1), 'Select a shot first');
  click(app, 2);
  SC.structure.removeCuts(app);
  assert.equal(app.doc.shots.length, 3);
});

test('paw-69n87: Delete on shots that are not side by side takes only their own cuts, in one undo step', () => {
  const app = mk([S(0, 2000), S(2000, 4000), S(4000, 6000), S(6000, 8000), S(8000, 10000), S(10000, 12000)]);
  const cuts = () => app.doc.shots.map((s) => s.start_ms), n = app._history.entries.length;
  SC.applySel(app, { active: 1, shots: [1, 2, 4] }, 'shift');
  SC.structure.removeCuts(app);
  assert.deepEqual(cuts(), [0, 2000, 6000, 10000], 'shots 2 and 3 are one, shot 5 joined shot 4');
  assert.equal(app._history.entries.length, n + 1);
  app.undo();
  SC.applySel(app, { active: 0, shots: [0, 5] }, 'shift');
  SC.structure.removeCuts(app);
  assert.deepEqual(cuts(), [0, 2000, 4000, 6000, 8000], 'the first shot has no cut before it');
});

test('a merge names what it dropped', () => {
  assert.deepEqual(SC.droppedFacts(S(0, 1), S(1, 2, { cutaway: 'scene', type: 'povTop' })), ['type', 'cutaway']);
  assert.deepEqual(SC.droppedFacts(S(0, 1, { type: 'static' }), S(1, 2, { type: 'static' })), [], 'the same fact is no loss');
  const app = mk([S(0, 4000), S(4000, 8000, { cutaway: 'scene', type: 'povTop' }), S(8000, 12000)]);
  SC.structure.removeCut(app, 1);
  assert.deepEqual(app.said.at(-1), 'Merged shots 1 and 2; shot 2\'s type and cutaway were dropped');
  const quiet = mk();
  SC.structure.removeCut(quiet, 1);
  assert.deepEqual(quiet.said, [], 'nothing lost: nothing said');
  const cover = mk([S(0, 4000, { cutaway: 'scene' }), S(4000, 8000)]);
  SC.structure.removeCut(cover, 1);
  assert.match(cover.said.at(-1), /the cutaway now covers both/);
});

test('the Bridged / Tracked words are the same everywhere (the stored modes stay scene / timing)', async () => {
  const { shotInsets } = await server.ssrLoadModule('/src/features/timeline/shot-insets.js');
  const { shotMenu } = await server.ssrLoadModule('/src/features/timeline/scenes-menu.js');
  const view = { start: 0, span: 1000 };
  assert.deepEqual(shotInsets([S(0, 1, { cutaway: 'scene' }), S(1, 2, { cutaway: 'timing' })], { view, w: 100, h: 40 }).map((q) => q.label), ['Bridged', 'Tracked']);
  const sub = shotMenu([S(0, 1)], 0).find((x) => x.id === 'cutawayMenu').items;
  assert.deepEqual(sub.filter((x) => x.type === 'radio').map((x) => x.label), ['Bridged', 'Tracked', 'Not a cutaway']);
  assert.deepEqual(sub.slice(0, 2).map((x) => x.tip), ['Motion carried from the action underneath', 'Turn times from this shot, depth from around it']);
  const app = mk([S(0, 4000), S(4000, 8000, { cutaway: 'scene' })]);
  SC.structure.timing(app, [1], true);
  assert.equal(app._history.entries.at(-1).label, 'Cutaway: tracked');
  assert.equal(app.doc.shots[1].cutaway, 'timing');
  SC.structure.timing(app, [1], false);
  assert.equal(app._history.entries.at(-1).label, 'Cutaway: bridged');
});

test('paw-d0cd8: the Camera radios: Moving set in one undo step, one type per shot, the set one again back to the guess', () => {
  const app = mk(), items = () => SA.shotItems(app, 0).filter((x) => /^type-/.test(x.id || '')), item = (id) => items().find((x) => x.id === `type-${id}`);
  assert.deepEqual(items().map((x) => x.id), ['static', 'moving', 'turntable', 'povTop', 'povBottom', 'reciprocal'].map((t) => `type-${t}`));
  item('moving').run();
  assert.deepEqual([app.doc.shots[0].type, items().filter((x) => x.checked).map((x) => x.label)], ['moving', ['Moving']]);
  item('turntable').run();
  assert.deepEqual([app.doc.shots[0].type, items().filter((x) => x.checked).map((x) => x.label)], ['turntable', ['Turntable']]);
  app.undo();
  assert.equal(app.doc.shots[0].type, 'moving');
  item('moving').run();
  assert.equal(app.doc.shots[0].type, undefined);
});
