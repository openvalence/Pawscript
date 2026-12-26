// Every feature's real command list in one Registry, in boot.js order, and which command a key reaches in a few
// situations: the Blender keys (A, Alt+A, Ctrl+I, G, S, X, Shift+D) go to the editor that holds the keyboard and never
// take a key another feature owns there (L loop mark, digits, Insert); B / C are the timeline's box / circle select (paw-qbvj). Also: no two unguarded commands
// share a default key. The .svelte / .svelte.js modules compile for the server on load (runes become plain fields).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: noGlob(compile(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };   // Vite imports JSON without attributes
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});

const root = new URL('../src/', import.meta.url);
const { Registry } = await import(new URL('app/commands.js', root));
const { coreFor } = await import(new URL('app/core-commands.js', root));
const { default: projectCommands } = await import(new URL('app/project-commands.js', root));
const { tl, setSel } = await import(new URL('features/timeline/state.svelte.js', root));
const { runOf } = await import(new URL('features/timeline/read.js', root));
const { remover } = await import(new URL('features/timeline/delete.js', root));
const { docT } = await import('./timeline-fixtures.mjs');
const { tabsCommands } = await import(new URL('app/tabs.svelte.js', root));
const { default: editorCommands } = await import(new URL('app/editor-commands.js', root));

// boot.js FIRST: contextual features register before the broad editors, the shell's core last
const FIRST = ['palette', 'tracking', 'timeline', 'review', 'inspector', 'video', 'lanes'];
const featDir = new URL('features/', root);
const features = readdirSync(featDir).filter((f) => existsSync(new URL(`${f}/commands.js`, featDir))).sort();
const rank = (f) => { const i = FIRST.indexOf(f); return i < 0 ? FIRST.length : i; };
const lists = [];
for (const f of [...features].sort((a, b) => rank(a) - rank(b))) {
  // the timeline's commands.js gathers commands-*.js with import.meta.glob: load those directly, in file order
  const files = f === 'timeline' ? readdirSync(new URL('timeline/', featDir)).filter((n) => /^commands-.*\.js$/.test(n)).sort().map((n) => `timeline/${n}`) : [`${f}/commands.js`];
  for (const p of files) lists.push([f, (await import(new URL(p, featDir))).default]);
}

const stroke = Array.from({ length: 20 }, (_, i) => ({ at: i * 100, pos: i % 2 ? 90 : 10 }));
const app = {
  mode: 'refine', durationMs: 10000, mediaMs: 10000, view: { start: 0, span: 10000 }, follow: true, tasks: [],
  doc: { axes: { stroke }, activeAxis: 'stroke', selection: { axis: 'stroke', ats: new Set() }, media: { path: 'x.mp4', durationMs: 10000, fps: 30 },
    range: null, plan: [], fx: [], shots: [], marks: [], bookmarks: [], loops: [], ghosts: [], cuts: [],
    get timeline() { return { shots: this.shots, marks: this.marks, detail: { spans: [] }, signal: { spans: [] }, fx: this.fx, dur: this.media.durationMs }; } },
  get script() { return this.doc.axes[this.doc.activeAxis] || []; },
  settings: { get: (k, d) => d, set() {} }, player: { timeMs: 0, frameMs: 1000 / 30, playing: false, rate: 1, loop: null },
  history: { canUndo: false, canRedo: false }, toast() {}, select() {}, edit() {}, transact(l, f) { f(); },
};
const reg = new Registry({ app, onError: () => {} });
app.commands = { keysFor: (id) => reg.keysFor(id), enabled: (id) => reg.enabled(id), get: (id) => reg.get(id), list: () => reg.list(), winner: (k, skip) => reg.winner(k, skip) };
(await import(new URL('lib/shown.svelte.js', root))).shown.app = app;   // `tl` is the shown app's
const timelineSel = app.timelineSel = { has: () => false, remover: () => remover(app) };   // timeline/boot.js
reg.register(tabsCommands(app), 'app');   // createApp registers the tabs first (Ctrl+Tab)
reg.register(editorCommands, 'app');   // createApp: right after the tabs (paw-5z78)
for (const [f, l] of lists) reg.register(l, f);
reg.register(projectCommands, 'project');
reg.register(coreFor(features), 'app');

/** Keyboard focus: in an editor with role=application (a timeline row, the graph canvas) or not. */
const focusIn = (editor) => { globalThis.document = { activeElement: { closest: (sel) => (editor && /role=application|data-tl-lane/.test(sel) ? { matches: (s) => editor !== 'graph' && /data-tl-lane/.test(s) } : null), dataset: {} } }; };
const select = (ats) => { app.doc.selection = { axis: 'stroke', ats: new Set(ats) }; };
const expect = (table) => { for (const [k, id] of Object.entries(table)) assert.equal(reg.winner(k), id, k); };

test('loaded every feature\'s commands', () => {
  assert.ok(features.includes('lanes') && features.includes('timeline'));
  assert.ok(reg.get('lanes.grab') && reg.get('timeline.select.box') && reg.get('loop.mark'));
});

test('no default key is shared by two unguarded commands', () => {
  assert.deepEqual(reg.conflicts().map((c) => `${c.keys}: ${c.ids.join(', ')}`), []);
});

test("F1 explains what is under the pointer, Shift+/ lists the shortcuts, Ctrl+J is the bottom tray; F1 is no other command's, in any tab", () => {
  assert.deepEqual(reg.keysFor('palette.help'), ['Shift+/']);
  assert.deepEqual([reg.keysFor('help.this'), reg.get('help.this').anywhere, reg.get('help.this').repeat], [['F1'], true, false], 'from a dialog and a field too, and once per press');
  assert.equal(reg.get('layout.toggleBottom').title, 'Toggle bottom tray');
  assert.deepEqual(reg.keysFor('layout.toggleBottom'), ['Ctrl+J']);
  assert.deepEqual(reg.cmds.filter((c) => reg.keysFor(c.id).includes('F1')).map((c) => c.id), ['help.this']);
  assert.deepEqual(reg.cmds.filter((c) => reg.keysFor(c.id).includes('Ctrl+J')).map((c) => c.id), ['layout.toggleBottom']);
  const was = app.mode;
  try { for (const m of ['scenes', 'track', 'refine', 'review']) { app.mode = m; expect({ F1: 'help.this', 'Shift+/': 'palette.help' }); } } finally { app.mode = was; }
});

test('axis editor with a selection: the Blender keys; owned keys stay with their owners', () => {
  focusIn(false); select([100, 200]); tl.focus = null;
  expect({ G: 'lanes.grab', S: 'lanes.scale', X: 'lanes.delete', 'Shift+D': 'lanes.duplicateGrab', A: 'lanes.selectToggle', 'Alt+A': 'lanes.selectNone',
    'Ctrl+A': 'edit.selectAll', B: 'timeline.select.box', C: 'timeline.select.circle', M: 'video.sim',
    'Ctrl+I': 'lanes.invertSelection', Delete: 'lanes.delete', L: 'loop.mark', 5: null, Num5: 'lanes.point5', 1: 'lanes.mode.point', 3: 'lanes.mode.stroke', Insert: 'lanes.addPoint',
    'Shift+A': 'timeline.add', Space: 'player.toggle', ArrowLeft: 'lanes.nudgeLeft' });
});

test('axis editor without a selection: G / S / X / Shift+D do nothing, A still selects all', () => {
  focusIn(false); select([]);
  expect({ G: null, S: null, X: null, 'Shift+D': null, A: 'lanes.selectToggle', Num5: 'lanes.point5', 2: 'lanes.mode.segment' });
});

test('paw-qbvj: bookmarks are gone (no command, no key); B, C and A are the selection keys, Alt+C the cutaway; old overrides still win', () => {
  for (const id of ['bookmarks.add', 'bookmarks.delete', 'bookmarks.next', 'bookmarks.prev', 'palette.marks']) assert.equal(reg.get(id), null, id);
  assert.deepEqual(reg.bindings().filter(([id]) => /bookmark/i.test(id)), []);
  assert.deepEqual(reg.keysFor('timeline.select.box'), ['B']);
  assert.deepEqual(reg.keysFor('timeline.select.circle'), ['C']);
  assert.deepEqual(reg.keysFor('timeline.shot.cutaway'), ['Alt+C']);
  assert.deepEqual(reg.bindings().filter(([, k]) => k === 'Alt+C').map(([id]) => id), ['timeline.shot.cutaway'], 'Alt+C is no other command in any tab');
  assert.deepEqual(reg.bindings().filter(([, k]) => k === 'B').map(([id]) => id), ['timeline.select.box'], 'B is box select alone');
  assert.ok(!reg.conflicts({ all: true }).some((c) => c.ids.includes('timeline.shot.cutaway') || c.ids.includes('timeline.select.box')), 'the conflict finder: nothing');
  focusIn(false); select([]);
  for (const m of ['scenes', 'track', 'refine', 'review']) { app.mode = m; expect({ B: 'timeline.select.box', C: 'timeline.select.circle' }); }
  app.mode = 'refine';
  const getO = reg.getOverrides;
  reg.getOverrides = () => ({ 'timeline.shot.cutaway': ['C'], 'timeline.select.circle': ['Ctrl+Alt+Shift+F12'] }); reg.rebuild();
  try {
    assert.deepEqual(reg.keysFor('timeline.shot.cutaway'), ['C'], 'a stored override of the old key keeps winning');
    assert.deepEqual(reg.keysFor('timeline.select.circle'), ['Ctrl+Alt+Shift+F12']);
  } finally { reg.getOverrides = getO; reg.rebuild(); }
});

test('track mode: X deletes what is selected, else it is the stroke-axis tool', () => {
  focusIn(false); select([100]); app.mode = 'track';
  try { assert.equal(reg.winner('X'), 'lanes.delete'); select([]); assert.equal(reg.winner('X'), 'tracking.axisDraw'); } finally { app.mode = 'refine'; }
});

test('track mode: Tab is the Groups tool; G is move, always: it never opens Groups (selected points: grab)', () => {
  app.mode = 'track';
  try {
    focusIn(false); select([]);
    assert.deepEqual(reg.keysFor('tracking.groups'), ['Tab']);
    assert.equal(reg.winner('Tab'), 'tracking.groups');
    assert.notEqual(reg.winner('G'), 'tracking.groups', 'nothing selected: G does not open Groups');
    assert.ok(!reg.cmds.some((c) => c.id === 'tracking.groups' && reg.keysFor(c.id).includes('G')), 'G is no key of tracking.groups');
    select([100, 200]);
    assert.equal(reg.winner('G'), 'lanes.grab');
    assert.equal(reg.winner('Tab'), 'tracking.groups', 'selected points do not take Tab');
    // paw-iphl: a focused row keeps the key only when a command of its own applies there (none here: Groups; the test below)
  } finally { app.mode = 'refine'; select([]); }
});

test('Tab = Groups: a held Tab (auto-repeat) does not toggle it again; a user override of its keys wins', () => {
  app.mode = 'track';
  const cmd = reg.byId.get('tracking.groups'), run = cmd.run, ran = [];
  cmd.run = () => ran.push('toggle');
  const tab = (repeat) => ({ key: 'Tab', code: 'Tab', repeat, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, timeStamp: 1, preventDefault() { this.prevented = true; } });
  try {
    focusIn(false); select([]);
    assert.ok(reg.handleKey(tab(false)));
    for (let k = 0; k < 5; k++) { const e = tab(true); assert.ok(reg.handleKey(e), 'a repeat is eaten'); assert.ok(e.prevented); }
    assert.deepEqual(ran, ['toggle'], 'one press, one toggle');
    assert.ok(reg.handleKey(tab(false)));
    assert.deepEqual(ran, ['toggle', 'toggle'], 'the next press toggles again');
    const getO = reg.getOverrides;
    reg.getOverrides = () => ({ 'tracking.groups': ['Ctrl+Alt+Shift+F11'] }); reg.rebuild();
    try {
      assert.deepEqual(reg.keysFor('tracking.groups'), ['Ctrl+Alt+Shift+F11']);
      assert.equal(reg.winner('Ctrl+Alt+Shift+F11'), 'tracking.groups', 'the stored override keeps winning');
      assert.notEqual(reg.winner('Tab'), 'tracking.groups', 'and Tab is no longer its key');
    } finally { reg.getOverrides = getO; reg.rebuild(); }
  } finally { cmd.run = run; app.mode = 'refine'; }
});

test('a held key: a toggle runs once, whatever key it is on; what steps goes on (undo, frames, points, zoom)', () => {
  const key = (repeat, code, k, m = {}) => ({ key: k, code, repeat, ctrlKey: !!m.ctrl, shiftKey: !!m.shift, altKey: !!m.alt, metaKey: false, target: null, timeStamp: 1, preventDefault() {} });
  const hold = (id, ...k) => {
    const c = reg.byId.get(id), { run, when, keyWhen } = c; let n = 0;
    Object.assign(c, { run: () => { n++; }, when: () => true, keyWhen: undefined });
    const before = reg.cmds; reg.cmds = [c]; reg.rebuild();   // this command alone on its keys
    try { for (let i = 0; i < 5; i++) reg.handleKey(key(i > 0, ...k)); } finally { Object.assign(c, { run, when, keyWhen }); reg.cmds = before; reg.rebuild(); }
    return n;
  };
  for (const [id, ...k] of [['tracking.anchorIn', 'Digit0', '0', { alt: true }], ['track.flipAtPlayhead', 'KeyF', 'f'], ['lanes.record', 'KeyV', 'v'], ['lanes.toggleSnap', 'KeyN', 'n'],
    ['timeline.autorange', 'KeyR', 'r', { ctrl: true, alt: true }], ['view.follow', 'KeyF', 'F', { shift: true }], ['palette.help', 'Slash', '?', { shift: true }], ['lanes.pivotMenu', 'Period', '.'], ['settings.open', 'Comma', ',', { ctrl: true }]]) assert.equal(hold(id, ...k), 1, id);
  for (const [id, ...k] of [['player.stepFwd', 'ArrowRight', 'ArrowRight'], ['edit.undo', 'KeyZ', 'z', { ctrl: true }], ['view.zoomIn', 'Equal', '='], ['lanes.nextPoint', 'KeyW', 'w'],
    ['video.fwd10f', 'PageDown', 'PageDown'], ['tracking.groupsBigger', 'BracketRight', ']']]) assert.equal(hold(id, ...k), 5, id);
});

test('paw-rw84: T is Track (the point grid), Ctrl+T is Track ROI (the panel tracker); each runs its own command', async () => {
  const { trackingFor } = await import(new URL('features/tracking/tracking.svelte.js', root));
  const T = trackingFor(app), ran = [];
  let grid = true, roi = true;
  Object.defineProperty(T, 'canGrid', { get: () => grid, configurable: true });
  Object.defineProperty(T, 'canTrack', { get: () => roi, configurable: true });
  // paw-x8we: no part painted here; Ctrl+T tracks a box set by code (as Describe / a plan / Fix leave one)
  Object.defineProperty(T, 'trackRoi', { get: () => (roi ? { kind: 'box', x: 0.3, y: 0.3, w: 0.2, h: 0.2 } : null), configurable: true });
  T.gridFrame = () => ran.push('grid');
  T.track = () => ran.push('roi');
  app.mode = 'track';
  try {
    focusIn(false); select([]);
    expect({ T: 'track.gridFrame', 'Ctrl+T': 'track.run', 'Shift+T': 'track.plan' });
    assert.deepEqual(reg.keysFor('track.gridFrame'), ['T']);
    assert.deepEqual(reg.keysFor('track.run'), ['Ctrl+T']);
    reg.run(reg.winner('T')); reg.run(reg.winner('Ctrl+T'));
    assert.deepEqual(ran, ['grid', 'roi']);
    grid = false;   // no point tracker / busy: T says why (paw-u0ik: it was a dead key), Ctrl+T still tracks the ROI
    expect({ T: 'track.gridFrame', 'Ctrl+T': 'track.run' });
    const toast = app.toast, said = [];
    app.toast = (m) => said.push(m);
    try { reg.run('track.gridFrame'); } finally { app.toast = toast; }
    assert.deepEqual(ran, ['grid', 'roi'], 'no grid run');
    assert.equal(said.length, 1, 'one toast says why');
    roi = false;
    expect({ T: 'track.gridFrame', 'Ctrl+T': null });
    // the Track menu lists Track first, then Track ROI
    const menu = reg.list({ enabled: false }).filter((c) => c.menu === 'Track' && c.source === 'tracking').map((c) => c.id);
    assert.deepEqual(menu.slice(0, 2), ['track.gridFrame', 'track.run']);
  } finally { app.mode = 'refine'; grid = false; roi = false; }
});

test('stage tabs (paw-ef73.1): Ctrl+1..4 = Scenes, Track, Refine, Review; the Track keys stay in Track', () => {
  expect({ 'Ctrl+1': 'mode.scenes', 'Ctrl+2': 'mode.track', 'Ctrl+3': 'mode.refine', 'Ctrl+4': 'mode.review' });
  for (const mode of ['scenes', 'refine', 'review']) {
    app.mode = mode;
    try {
      focusIn(false); select([]);
      for (const k of ['T', 'Ctrl+T', 'G', 'Tab', ...(mode === 'scenes' ? ['F'] : [])]) assert.ok(!/^(track|tracking)\./.test(String(reg.winner(k))), `${mode}: ${k} -> ${reg.winner(k)}`);
      if (mode !== 'scenes') assert.equal(reg.winner('F'), 'track.flipAtPlayhead', `${mode}: F flips`);   // paw-7mj0
      select([100]);
      assert.equal(reg.winner('X'), 'lanes.delete', `${mode}: X deletes the selected points`);
    } finally { app.mode = 'refine'; }
  }
});

test('another editor holds the keyboard: the axis editor lets its Blender keys go', () => {
  focusIn(true); select([100, 200]); tl.focus = null;
  for (const k of ['G', 'S', 'Shift+D', 'A', 'Alt+A', 'Ctrl+I']) assert.ok(!String(reg.winner(k)).startsWith('lanes.'), k);
});

test('a focused timeline row takes A / Alt+A / Ctrl+I / G / X for its own selection', () => {
  focusIn(true); select([100, 200]);
  app.doc.fx = [{ id: 'f1', kind: 'patch', t0: 0, t1: 500 }];
  app.doc.shots = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }];
  try {
    tl.focus = 'fx'; tl.fx = 'f1'; tl.fxSel = [];
    expect({ A: 'timeline.fx.selectToggle', 'Ctrl+A': 'timeline.fx.selectAll', 'Alt+A': 'timeline.fx.selectNone', 'Ctrl+I': 'timeline.fx.invertSelection', G: 'timeline.fx.grab', X: 'lanes.delete' });
    reg.run('timeline.fx.invertSelection');
    assert.deepEqual([tl.fx, tl.fxSel], [null, []]);
    reg.run('timeline.fx.selectToggle');
    assert.deepEqual([tl.fx, tl.fxSel], ['f1', ['f1']], 'A with none: every modifier');
    reg.run('timeline.fx.selectToggle');
    assert.deepEqual([tl.fx, tl.fxSel], [null, []], 'A again: none');
    const fx0 = app.doc.fx, toast = app.toast, said = [];
    app.doc.fx = []; app.toast = (m) => said.push(m);
    try { reg.run('timeline.fx.selectToggle'); } finally { app.doc.fx = fx0; app.toast = toast; }
    assert.deepEqual(said, ['No hand edits to select'], 'nothing to select: it says why');
    tl.focus = 'scenes';
    // paw-k2u: the Scenes row selects shots: A / Alt+A / Ctrl+I, and X / Delete remove the cuts in the selection
    expect({ A: 'timeline.scene.selectToggle', 'Ctrl+A': 'timeline.scene.selectAll', 'Alt+A': 'timeline.scene.selectNone', 'Ctrl+I': 'timeline.scene.invertSelection', X: 'lanes.delete', G: null });
    reg.run('timeline.scene.selectAll');
    assert.deepEqual([tl.scene, tl.shots], [0, [0, 1]]);
    reg.run('timeline.scene.invertSelection');
    assert.deepEqual(tl.shots, []);
    // paw-1w0x, owner 2026-12-14: no Chapters row, so no marker selection keys
    for (const id of ['chapters.selectNone', 'chapters.delete', 'chapters.add', 'chapters.next']) assert.equal(reg.get(id), null, id);
  } finally {
    tl.focus = null; tl.fx = null; tl.scene = -1; tl.shots = [];
    Object.assign(app.doc, { fx: [], shots: [], marks: [] });
  }
});

test('the Shots tab: the select keys pick shots wherever the keyboard is, never the points of the script (Delete then took them all)', () => {
  app.mode = 'scenes'; select([]);
  try {
    for (const shots of [[{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], []]) {   // [] = a script with no video
      app.doc.shots = shots;
      for (const [editor, row] of [[false, null], [true, 'scenes'], [true, 'actions'], [true, 'ruler']]) {
        focusIn(editor); tl.focus = row;
        expect({ A: 'timeline.scene.selectToggle', 'Ctrl+A': 'timeline.scene.selectAll', 'Alt+A': 'timeline.scene.selectNone', 'Ctrl+I': 'timeline.scene.invertSelection' });
      }
      reg.run('timeline.scene.selectAll');
      assert.equal(tl.shots.length, shots.length);
    }
    const was = app.select; app.select = select; select([0, 100]);   // picked in Refine: nobody sees them here, Alt+A lets go of them too
    try { reg.run('timeline.scene.selectNone'); assert.equal(app.doc.selection.ats.size, 0); } finally { app.select = was; }
  } finally { app.mode = 'refine'; tl.focus = null; tl.scene = -1; tl.shots = []; app.doc.shots = []; app.doc.range = null; }
});

// paw-suvv9: Ctrl+Z right after a Cut reaches edit.undo wherever the keyboard is: the stroke lane, a timeline row, the focused
// Hand edits row with one selected, a panel button; in Refine and in Track. A Ctrl+X with an effect selected reaches no command.
test('Ctrl+Z is edit.undo from every focus, in Refine and Track; Ctrl+X with an effect selected and no points is nobody\'s', async () => {
  const { bindSelection, clickRange } = await import(new URL('features/timeline/selection.js', root));
  const { shown } = await import(new URL('lib/shown.svelte.js', root));
  shown.app = app; bindSelection(app);
  const hist = app.history;
  app.history = { canUndo: true, canRedo: false };
  app.doc.fx = [{ id: 'f1', kind: 'shape', t0: 0, t1: 10000, params: {} }];
  try {
    for (const mode of ['refine', 'track']) {
      app.mode = mode;
      for (const [where, editor, row] of [['the stroke lane', false, null], ['a timeline row', true, null], ['the Hand edits row', true, 'fx'], ['a panel button', false, null]]) {
        focusIn(editor); select([]); tl.focus = row; tl.fx = row ? 'f1' : null; tl.fxSel = [];
        assert.equal(reg.winner('Ctrl+Z'), 'edit.undo', `${mode}, ${where}`);
      }
      tl.fx = 'f1'; clickRange(app, 0, 10000);
      assert.equal(reg.winner('Ctrl+X'), null, `${mode}: Ctrl+X with the effect selected`);
    }
  } finally {
    app.mode = 'refine'; app.history = hist; tl.focus = null; tl.fx = null; app.timelineSel = timelineSel;
    Object.assign(app.doc, { fx: [], range: null });
  }
});

test('shiftFx moves a group of effects as one, clamped inside the video', async () => {
  const { shiftFx } = await import(new URL('features/timeline/commands-fx.js', root));
  const l = [{ id: 'a', t0: 100, t1: 300 }, { id: 'b', t0: 500, t1: 900 }, { id: 'c', t0: 0, t1: 50 }];
  assert.deepEqual(shiftFx(l, ['a', 'b'], 50, 1000).list.map((e) => [e.t0, e.t1]), [[150, 350], [550, 950], [0, 50]]);
  assert.equal(shiftFx(l, ['a', 'b'], 500, 1000).dt, 100, 'b stops at the end');
  assert.equal(shiftFx(l, ['a', 'b'], -500, 1000).dt, -100, 'a stops at 0');
  assert.equal(shiftFx(l, ['zz'], 50, 1000).list, l);
});

test('scaleFx keeps a hand edit inside the video; a scale that changes nothing is the same list (no undo step)', async () => {
  const { scaleFx } = await import(new URL('features/timeline/commands-fx.js', root));
  const l = [{ id: 'a', t0: 100, t1: 1100 }, { id: 'b', t0: 9000, t1: 9800 }];
  assert.deepEqual(scaleFx(l, ['a', 'b'], 3, 33, 10000).map((e) => [e.t0, e.t1]), [[0, 2100], [8200, 10000]]);
  assert.equal(scaleFx(l, ['a', 'b'], 1, 33, 10000), l);
});

test('paw-ef73.18: the Scenes tab single keys win there and only there; each edit is one undo step, on frame starts', () => {
  focusIn(false); select([]); tl.focus = null; tl.scene = -1; tl.shots = []; tl.cut = null;
  const fm = 1000 / 30, F = (n) => Math.round(n * fm), seek = app.player.seek, transact = app.transact;
  const three = () => [{ start_ms: 0, end_ms: F(90) }, { start_ms: F(90), end_ms: F(180), join: true }, { start_ms: F(180), end_ms: 10000 }];
  // a boundary: 'c' inside an action run, 'S' between two (read.js runOf)
  const starts = () => app.doc.shots.map((s) => s.start_ms), bounds = () => app.doc.shots.map((s, k) => (!k ? '' : runOf(app.doc.timeline, k)[0] < k ? 'c' : 'S')).join('');
  let steps = 0;
  app.player.seek = (t) => { app.player.timeMs = t; };
  app.transact = (l, f) => { steps++; f(); };
  Object.assign(app.doc, docT(three()));
  try {
    for (const m of ['track', 'refine', 'review']) {   // the letters keep their meanings outside the Scenes tab
      app.mode = m;
      for (const k of ['K', 'M', 'Shift+M', 'N', '[', ']', 'Shift+[', 'Shift+]', ',', '.', 'S', 'E', '1', '5', 'Enter']) assert.ok(!/^timeline\.(key|acts)\./.test(String(reg.winner(k))), `${m}: ${k} -> ${reg.winner(k)}`);
      assert.equal(reg.get('timeline.key.cut').when(app), false);
    }
    app.mode = 'scenes';
    expect({ K: 'timeline.key.cut', M: 'video.sim', C: 'timeline.select.circle', 'Alt+C': 'timeline.shot.cutaway', 'Shift+C': null, E: null,   // Task 2.4: no continue / mute (Shift+C)
      '[': 'timeline.key.prevCut', ']': 'timeline.key.nextCut',
      ',': 'timeline.key.nudgeEarlier', '.': 'timeline.key.nudgeLater', 'Shift+Z': 'timeline.zoom.frames', Space: 'player.toggle' });
    // Task 2.1: the action region commands went with the strip (N, 1-9, Shift+[ ], Alt+Shift+K / M / J / S, the region keys)
    assert.deepEqual(reg.cmds.filter((c) => /^timeline\.(acts|scene\.(tag|split|merge|group|select$|selectScene))|^timeline\.key\.(prev|next)Scene$/.test(c.id)).map((c) => c.id), []);
    // K: the shot cut at the playhead's frame start
    app.player.timeMs = F(40) + 7; steps = 0;
    reg.run('timeline.key.cut');
    assert.deepEqual([steps, starts()], [1, [0, F(40), F(90), F(180)]]);
    // Task 2.2: no M / Shift+M merge keys (M is the simulator everywhere); Merge with next / previous shot (the menu, the
    // Shot popover) merge the shot there (now selected: 1) with its neighbor, across a scene boundary too
    assert.deepEqual(reg.cmds.filter((c) => /^timeline\.key\.merge|^timeline\.shot\.take$|^timeline\.scene\.offer\./.test(c.id)).map((c) => c.id), []);
    reg.run('timeline.shot.merge');
    assert.deepEqual([steps, starts(), bounds()], [2, [0, F(40), F(180)], 'cS']);
    reg.run('timeline.shot.mergePrev');
    assert.deepEqual([steps, starts(), bounds()], [3, [0, F(180)], 'S']);
    // two or more selected shots: one shot, one undo step (every cut inside the hull goes, the scene boundary too)
    Object.assign(app.doc, docT(three())); setSel({ active: 0, shots: [0, 1, 2] }); steps = 0;
    reg.run('timeline.shot.mergeSelected');
    assert.deepEqual([steps, starts(), app.doc.shots[0].end_ms], [1, [0], 10000]);
    // , / .: with no cut selected, none under the pointer and none at the playhead nothing moves, and it says why
    Object.assign(app.doc, docT(three())); tl.scene = -1; tl.shots = []; app.player.timeMs = F(100); steps = 0;
    const toast0 = app.toast, said = []; app.toast = (m) => said.push(m);
    reg.run('timeline.key.nudgeLater');
    app.toast = toast0;
    assert.deepEqual([steps, starts(), app.player.timeMs], [0, [0, F(90), F(180)], F(100)], 'a cut away from the playhead stays');
    assert.match(said.join(), /Select a cut/);
    // the grip under the pointer, wherever the playhead is
    tl.hotCut = F(180); reg.run('timeline.key.nudgeLater'); tl.hotCut = null;
    assert.deepEqual([steps, starts()], [1, [0, F(90), F(181)]]);
    // the cut at the playhead a frame later / earlier, the playhead with it; a selected cut first
    Object.assign(app.doc, docT(three())); app.player.timeMs = F(90); steps = 0;
    reg.run('timeline.key.nudgeLater');
    assert.deepEqual([steps, starts(), app.player.timeMs], [1, [0, F(91), F(180)], F(91)]);
    reg.run('timeline.key.nudgeEarlier');
    assert.deepEqual(starts(), [0, F(90), F(180)]);
    tl.cut = F(180);
    reg.run('timeline.key.nudgeEarlier');
    assert.deepEqual([starts(), tl.cut], [[0, F(90), F(179)], F(179)]);
    // Delete on the selected cut (the row not focused): merge across it. Task 2.2: the marks stay as they are; the action
    // marked over the first two shots still ends at 0:06, before the merged shot's middle, so that shot is a run of its own
    assert.equal(reg.winner('Delete'), 'lanes.delete');
    reg.run('lanes.delete');
    assert.deepEqual([starts(), bounds(), tl.cut], [[0, F(90)], 'S', null]);
    // [ ] cuts
    Object.assign(app.doc, docT(three())); app.player.timeMs = F(100);
    reg.run('timeline.key.nextCut'); assert.equal(app.player.timeMs, F(180));
    reg.run('timeline.key.prevCut'); assert.equal(app.player.timeMs, F(90));
    Object.assign(app.doc, { shots: [], marks: [] });
    assert.equal(reg.get('timeline.key.cut').when(app), false, 'no scenes: the keys are free');
  } finally {
    app.mode = 'refine'; app.player.seek = seek; app.transact = transact; app.player.timeMs = 0;
    tl.scene = -1; tl.shots = []; tl.cut = null; Object.assign(app.doc, { shots: [], marks: [] });
  }
});

test('paw-pj8l: the panic stop and F1 are the only `anywhere` commands; the stop is on Shift+Esc and Pause, whatever the tab scope', () => {
  assert.deepEqual(reg.cmds.filter((c) => c.anywhere).map((c) => c.id).sort(), ['help.this', 'playback.panic']);
  assert.deepEqual(reg.keysFor('playback.panic'), ['Shift+Escape', 'Pause']);
  const was = reg.scope;
  reg.scope = () => false;   // the project page
  try { assert.equal(reg.enabled('playback.panic'), true); } finally { reg.scope = was; }
});

test('paw-rbrd: the first-run card\'s "Hide furry items" (view.furry) runs on the project page with a document open behind it', async () => {
  const { homeAllows } = await import(new URL('app/tabs.svelte.js', root));
  assert.ok(reg.get('view.furry'));
  assert.equal(homeAllows('view.furry'), true);
  const was = reg.scope;
  reg.scope = (c) => homeAllows(c.id);   // the home tab hides a document: only what homeAllows admits runs
  try { assert.equal(reg.enabled('view.furry'), true); assert.equal(reg.enabled('lanes.grab'), false); } finally { reg.scope = was; }
});
// Dec 23 (paw-bmlb6.3): Shift+Q was free since the Quick menu went: it adds the last modifier again, as Q repeats the last stroke
test('the Quick menu is gone (Dec 19): no quick.open; Shift+Q repeats the last modifier; Q stays Repeat last stroke', () => {
  assert.equal(reg.get('quick.open'), null);
  assert.deepEqual(reg.bindings().filter(([, k]) => k === 'Shift+Q' || k.startsWith('Shift+Q ')).map(([id]) => id), ['timeline.mod.repeat']);
  assert.ok(reg.keysFor('lanes.repeatStroke').includes('Q'));
  assert.ok(reg.get('quick.invert'), 'the Quick transforms keep their commands');
});

test('paw-iphl: Track tab, a focused timeline row (the shot band, the ruler): Tab opens Groups; a user who put Groups back on G: selected points keep their G and the press says why', () => {
  const was = app.mode, getO = reg.getOverrides;
  app.mode = 'track';
  try {
    focusIn(true); select([]);
    assert.equal(reg.winner('Tab'), 'tracking.groups', 'a focused row: Tab is Groups');
    reg.getOverrides = () => ({ 'tracking.groups': ['G'] }); reg.rebuild();
    assert.equal(reg.winner('G'), 'tracking.groups', 'overridden to G, a focused row that has no G: Groups');
    focusIn(false); select([100, 200]);
    assert.equal(reg.winner('G'), 'lanes.grab', 'selected points: their grab');
    assert.match(reg.whyNot('tracking.groups'), /G goes to/, 'and the press says why');
  } finally { reg.getOverrides = getO; reg.rebuild(); app.mode = was; select([]); focusIn(false); }
});
test('paw-5zpf: E extrudes, F flips in every tab; R rotates, V records, . is the pivot', () => {
  focusIn(false); select([100, 200]); tl.focus = null;
  expect({ E: 'lanes.extrude', F: 'track.flipAtPlayhead', R: 'lanes.rotate', V: 'lanes.record', '.': 'lanes.pivotMenu', W: 'lanes.nextPoint', 'Shift+W': 'lanes.prevPoint' });
  assert.equal(reg.keyOk('track.flipAtPlayhead'), true, 'F reaches the flip in Refine too');
  select([]);
});
test('Shift+K starts a new action at the playhead', () => { expect({ 'Shift+K': 'timeline.actions.startHere' }); });

test('Shift+A: the groups painter keeps it while it has focus', () => {
  const P = reg.byId.get('tracking.groupsAssignType'), pw = P.when, was = app.mode;
  try {
    focusIn(false); select([]);
    for (const m of ['scenes', 'track', 'refine', 'review']) { app.mode = m; expect({ 'Shift+A': 'timeline.add' }); }
    assert.deepEqual(reg.keysFor('timeline.add'), ['Shift+A']);
    app.mode = 'track'; P.when = () => true;   // the groups painter on, with groups to type into
    expect({ 'Shift+A': 'tracking.groupsAssignType' });
  } finally { P.when = pw; app.mode = was; focusIn(false); }
});

test('timeline.add.pick: one undo step each; a modifier or a secondary stays open until the next pick ends it', async () => {
  const { pathOfAct } = await import(new URL('features/timeline/paths.js', root));
  const T = tl, transact = app.transact, toast = app.toast, said = [];
  let steps = 0;
  app.transact = (l, f) => { steps++; f(); };
  app.toast = (m) => said.push(m);
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], marks: [], fx: [] });
  const pick = (p, t) => reg.run('timeline.add.pick', { pick: p, t });
  try {
    pick({ type: 'mod', tag: 'knotting' }, 1000);
    const k = app.doc.marks[0];
    assert.deepEqual([steps, k.kind, k.t0, k.t1, T.openMark, T.mark], [1, 'mod', 1000, 5000, { id: k.id }, k.id], 'DEFAULT_MS long, open, selected');
    assert.deepEqual(app.doc.fx.map((e) => [e.kind, e.on]), [['knotting', k.id]], 'its owned effect in the same step');
    pick({ type: 'end' }, 3000);
    assert.deepEqual([steps, app.doc.marks[0].t1, T.openMark], [2, 3000, null]);
    pick({ type: 'mod', tag: 'smooth' }, 6000);
    const sm = () => app.doc.marks.find((m) => m.tag === 'smooth');
    assert.deepEqual([steps, sm().t0, T.openMark], [3, 6000, { id: sm().id }]);
    pick({ type: 'base', tag: 'AN1', path: pathOfAct('AN1') }, 7000);
    assert.deepEqual([steps, sm().t1, app.doc.marks.find((m) => m.kind === 'base').t0, T.openMark], [4, 7000, 7000, null], 'the open modifier ends where the next pick lands');
    pick({ type: 'second', tag: 'HA1', path: pathOfAct('HA1') }, 7500);
    const hj = () => app.doc.marks.find((m) => m.kind === 'second');
    assert.deepEqual([steps, hj().path.act, hj().t1, T.openMark], [5, 'HA1', 10000, { id: hj().id }], 'a secondary keeps its path');
    pick({ type: 'mod', tag: 'tied' }, 8000);
    assert.deepEqual(app.doc.marks.filter((m) => m.kind === 'moment').map((m) => [m.tag, m.t0]), [['tie', 8000], ['untie', 10000]]);
    assert.deepEqual([steps, hj().t1, T.openMark], [6, 10000, { id: hj().id }], 'a Tied (two moments) never ends the open range');
    // owner 2026-12-14: Orgasm and Finish are modifiers; the Orgasm owns an orgasm effect that plays (2026-12-18), the Finish owns nothing
    pick({ type: 'mod', tag: 'orgasm' }, 2000);
    const og = app.doc.marks.find((m) => m.tag === 'orgasm');
    assert.deepEqual([steps, og.kind, og.t0, og.t1, T.openMark], [7, 'mod', 2000, 6000, { id: og.id }]);
    assert.deepEqual(app.doc.fx.filter((e) => e.kind === 'orgasm').map((e) => [e.on, e.t0, e.t1, e.muted]), [[og.id, 2000, 6000, undefined]]);
    pick({ type: 'mod', tag: 'finish', t1: 9000 }, 6000);
    const fin = app.doc.marks.find((m) => m.tag === 'finish');
    assert.deepEqual([steps, fin.kind, fin.t0, fin.t1, app.doc.fx.filter((e) => e.on === fin.id).length], [8, 'mod', 6000, 9000, 0], 'a signal: no effect');
    pick({ type: 'shotType', shotType: 'povTop' }, 100);
    pick({ type: 'cutaway', mode: 'timing' }, 100);
    assert.deepEqual([app.doc.shots[0].type, app.doc.shots[0].cutaway, steps], ['povTop', 'timing', 10]);
    app.doc.shots = [];
    pick({ type: 'shotType', shotType: 'sway' }, 100);
    assert.deepEqual([steps, said.at(-1)], [10, 'No shot here'], 'no shot there: refused with a toast, no step');
  } finally {
    app.transact = transact; app.toast = toast; T.openMark = null; T.mark = null;
    Object.assign(app.doc, { shots: [], marks: [], fx: [] });
  }
});

// QA walk: Shift+A › Climax at 31 s, then U at 32 s ended it (and its orgasm) at 31.99 and the next spurt fell outside (here on a 10 s
// mock: 3.1 s, 3.2 s). A moment is a point: it never ends the open range, so his U spurts sit inside the Orgasm (owner 2026-12-14).
test('timeline.add.pick: a moment (U spurt, a tie) never ends the open range; the spurts sit inside the Orgasm', async () => {
  const { pathOfAct } = await import(new URL('features/timeline/paths.js', root));
  const transact = app.transact, toast = app.toast;
  app.transact = (l, f) => f(); app.toast = () => {};
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 10000 }], marks: [], fx: [] });
  const pick = (p, t) => reg.run('timeline.add.pick', { pick: p, t });
  try {
    pick({ type: 'base', tag: 'AN1', path: pathOfAct('AN1') }, 0);
    pick({ type: 'mod', tag: 'orgasm' }, 3100);
    const og = () => app.doc.marks.find((m) => m.tag === 'orgasm'), id = og().id;
    pick({ type: 'moment', tag: 'spurt' }, 3200);
    pick({ type: 'moment', tag: 'tie' }, 3250);
    pick({ type: 'moment', tag: 'spurt' }, 3300);
    assert.deepEqual([og().t0, og().t1], [3100, 7100], 'the Orgasm keeps its length');
    assert.deepEqual(app.doc.fx.filter((e) => e.kind === 'orgasm').map((e) => [e.t0, e.t1]), [[3100, 7100]], 'its orgasm too');
    assert.deepEqual(tl.openMark, { id }, 'still open');
    assert.deepEqual(app.doc.marks.filter((m) => m.tag === 'spurt').map((m) => m.t0 >= og().t0 && m.t0 < og().t1), [true, true], 'his spurts inside it');
    pick({ type: 'end' }, 3400);
    assert.equal(og().t1, 3400, 'End here still ends it');
  } finally {
    tl.mark = null; tl.openMark = null;
    app.transact = transact; app.toast = toast;
    Object.assign(app.doc, { shots: [], marks: [], fx: [] });
  }
});

// walkthrough 'modifiers': an Orgasm picked at 22 s stretched the open Winking to 8-22 s. A pick ends the open range only inside
// it (a shortening); at or past its end it leaves it as it is and closes it. End here still ends it anywhere past its start.
test('timeline.add.pick: a pick ends the open range only inside it, never stretches it', async () => {
  const transact = app.transact, toast = app.toast, dur = app.durationMs;
  app.transact = (l, f) => f(); app.toast = () => {}; app.durationMs = 30000;
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 30000 }], marks: [], fx: [] });
  const pick = (p, t) => reg.run('timeline.add.pick', { pick: p, t });
  const span = (tag) => { const m = app.doc.marks.find((x) => x.tag === tag); return [m.t0, m.t1]; };
  try {
    pick({ type: 'mod', tag: 'throbbing' }, 7000);
    assert.deepEqual(span('throbbing'), [7000, 11000]);
    pick({ type: 'mod', tag: 'winking' }, 8000);
    assert.deepEqual([span('throbbing'), span('winking')], [[7000, 8000], [8000, 12000]], 'inside: Throbbing ends where Winking starts');
    const w = app.doc.marks.find((x) => x.tag === 'winking').id;
    pick({ type: 'base', tag: 'presenting' }, 12000);
    assert.deepEqual([span('winking'), tl.openMark], [[8000, 12000], null], 'at its end: closed, not stretched');
    tl.openMark = { id: w };
    pick({ type: 'mod', tag: 'orgasm' }, 22000);
    assert.deepEqual([span('winking'), span('orgasm')], [[8000, 12000], [22000, 26000]], 'past its end: Winking keeps 8-12 s');
    assert.equal(tl.openMark.id, app.doc.marks.find((x) => x.tag === 'orgasm').id, 'the Orgasm is the one open');
    pick({ type: 'end' }, 28000);
    assert.deepEqual(span('orgasm'), [22000, 28000], 'End here still ends it past its end');
  } finally {
    tl.mark = null; tl.openMark = null;
    app.transact = transact; app.toast = toast; app.durationMs = dur;
    Object.assign(app.doc, { shots: [], marks: [], fx: [] });
  }
});

test('range.in / range.out clear the timeline selection, so the pill no longer names an old shot', async () => {
  const { selectionSpan, bindSelection, trackSpan } = await import(new URL('features/timeline/selection.js', root));
  const { shown } = await import(new URL('lib/shown.svelte.js', root));
  shown.app = app; bindSelection(app);
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], range: null });
  try {
    for (const [id, t, want] of [['range.in', 6000, [6000, 10000]], ['range.out', 9000, [6000, 9000]]]) {
      setSel({ active: 0, shots: [0] });
      assert.equal(selectionSpan(app)?.kind, 'shots');
      app.player.timeMs = t;
      reg.run(id);
      assert.deepEqual([selectionSpan(app), [app.doc.range.t0, app.doc.range.t1]], [null, want], id);
      assert.deepEqual([trackSpan(app).t0, trackSpan(app).t1], want);
    }
  } finally {
    setSel(); app.player.timeMs = 0; app.timelineSel = timelineSel;
    Object.assign(app.doc, { shots: [], range: null });
  }
});

// the owner: a drag on a row's empty space opens its add menu for the span (interact.js regionDrag); the pick spans it exactly
test('timeline.add.pick with t1: every ranged kind spans [t, t1), none left open', async () => {
  const { pathOfAct } = await import(new URL('features/timeline/paths.js', root));
  const transact = app.transact, toast = app.toast;
  app.transact = (l, f) => f(); app.toast = () => {};
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], marks: [], fx: [] });
  const pick = (p, t, t1) => reg.run('timeline.add.pick', { pick: { ...p, t1 }, t });
  try {
    pick({ type: 'base', tag: 'presenting' }, 0);
    pick({ type: 'base', tag: 'AN1', path: pathOfAct('AN1') }, 2000, 4000);
    assert.deepEqual(app.doc.marks.filter((m) => m.kind === 'base').map((m) => [m.tag, m.t0, m.t1 ?? null]), [['presenting', 0, null], ['AN1', 2000, null], ['presenting', 4000, null]], 'an action over the span (it ends where the one it interrupted goes on)');
    pick({ type: 'second', tag: 'HA1', path: pathOfAct('HA1') }, 1000, 1800);
    pick({ type: 'mod', tag: 'knotting' }, 6000, 6400);
    pick({ type: 'mod', tag: 'tied' }, 7000, 7300);
    assert.deepEqual(app.doc.marks.filter((m) => m.kind !== 'base').map((m) => [m.tag, m.t0, m.t1 ?? null]), [['HA1', 1000, 1800], ['knotting', 6000, 6400], ['tie', 7000, null], ['untie', 7300, null]]);
    pick({ type: 'mod', tag: 'finish' }, 8000, 9500);
    assert.deepEqual(app.doc.marks.filter((m) => m.tag === 'finish').map((m) => [m.kind, m.t0, m.t1]), [['mod', 8000, 9500]]);
    assert.equal(tl.openMark, null, 'a span is whole: nothing left open');
  } finally {
    tl.mark = null; tl.openMark = null;
    app.transact = transact; app.toast = toast;
    Object.assign(app.doc, { shots: [], marks: [], fx: [] });
  }
});

// bug hunt F2 / F6: a span pick (a region drag's menu) is whole: it never ends an open Shift+A range far away
test('timeline.add.pick with t1 leaves the open range as it is', async () => {
  const transact = app.transact, toast = app.toast;
  app.transact = (l, f) => f(); app.toast = () => {};
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 10000 }], marks: [], fx: [] });
  const pick = (p, t) => reg.run('timeline.add.pick', { pick: p, t });
  try {
    pick({ type: 'mod', tag: 'knotting' }, 1000);
    const k = () => app.doc.marks.find((m) => m.tag === 'knotting'), id = k().id;
    pick({ type: 'base', tag: 'lookdown', t1: 8000 }, 7000);
    pick({ type: 'mod', tag: 'orgasm', t1: 9500 }, 9000);
    assert.deepEqual([k().t0, k().t1, tl.openMark], [1000, 5000, { id }]);
    pick({ type: 'end' }, 3000);
    assert.equal(k().t1, 3000, 'End here still ends it');
  } finally {
    tl.mark = null; tl.openMark = null;
    app.transact = transact; app.toast = toast;
    Object.assign(app.doc, { shots: [], marks: [], fx: [] });
  }
});

test('the mark an add selects is a live selection: the pill names it; after an undo it is gone and Esc goes to the I-O range', async () => {
  const { selectionSpan, hasSelection, bindSelection, describe, targetSpan, trackSpan } = await import(new URL('features/timeline/selection.js', root));
  const { shown } = await import(new URL('lib/shown.svelte.js', root));
  const transact = app.transact, toast = app.toast, said = [];
  app.transact = (l, f) => f(); app.toast = (m) => said.push(m);
  shown.app = app; bindSelection(app); focusIn(false); select([]);
  Object.assign(app.doc, { shots: [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], marks: [], fx: [], range: { t0: 1000, t1: 9000 } });
  const pick = (p, t) => reg.run('timeline.add.pick', { pick: p, t });
  try {
    pick({ type: 'mod', tag: 'knotting' }, 1000);   // Dec 23: over the I-O range he is in, whole and closed
    assert.deepEqual([selectionSpan(app), tl.openMark], [{ t0: 1000, t1: 9000, kind: 'mark', label: 'Modifier: Knotting' }, null]);
    assert.equal(describe(selectionSpan(app)).label, 'Modifier: Knotting', 'the pill');
    pick({ type: 'end' }, 5000);
    assert.deepEqual(said, ['Nothing open to end']);
    pick({ type: 'moment', tag: 'spurt' }, 2000);
    assert.deepEqual(selectionSpan(app), { t0: 2000, t1: 2000, kind: 'mark', label: 'Moment: Spurt' }, 'a moment: zero-length, like a point');
    const was = app.doc.marks;
    pick({ type: 'base', tag: 'presenting' }, 6000);
    assert.deepEqual(selectionSpan(app), { t0: 6000, t1: 10000, kind: 'mark', label: 'Action: Presenting' }, 'a base to its end');
    // a selected mark is for showing, editing and Esc: span commands and Track keep the I-O range
    assert.deepEqual([targetSpan(app), trackSpan(app)].map((x) => [x.kind, x.t0, x.t1]), [['range', 1000, 9000], ['range', 1000, 9000]]);
    app.doc.marks = was;   // the add undone: its id dangles
    assert.deepEqual([hasSelection(app), selectionSpan(app)], [false, null]);
    reg.run('edit.escape');
    assert.equal(app.doc.range, null, 'Esc clears the range at once');
    pick({ type: 'shotType', shotType: 'static' }, 100); pick({ type: 'shotType', shotType: 'static' }, 100);
    pick({ type: 'cutaway', mode: 'scene' }, 100); pick({ type: 'cutaway', mode: 'scene' }, 100);
    assert.deepEqual(said.slice(1), ['Already Static', 'Already a cutaway']);
  } finally {
    tl.mark = null; tl.openMark = null; app.timelineSel = timelineSel;
    app.transact = transact; app.toast = toast;
    Object.assign(app.doc, { shots: [], marks: [], fx: [], range: null });
  }
});
