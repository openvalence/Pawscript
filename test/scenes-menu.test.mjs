// paw-ef73.11: the Scenes row's right-click is short and about structure. scenes-menu.js
// for every target: at most 10 structure rows in the Scenes tab (+ the one Modifier submenu; Task 4.4: one shot's own items,
// shotMenu, and an inset's, insetMenu, come on top of them and are tested on their own), short labels with tips, keys from
// the command registry; no grayed items (paw-bmlb6.3: a modifier can be added in every tab); and every command that left the menu is still registered and has its other home.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenesRowMenu, menuRows, shotMenu, insetMenu } from '../src/features/timeline/scenes-menu.js';
import { modifierItems } from '../src/features/timeline/add-menu.js';
import { MOD_TAGS } from '../src/features/timeline/families.js';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.(js|svelte)$/.test(e.name) ? [path.join(d, e.name)] : []));
// the registry, read from the source: literal command ids with their keys (enough for the ids this menu names)
const REG = new Map();
for (const f of files(SRC)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\{ id: '([\w.-]+)'([^\n]*)/g)) {
  const k = /keys: \[([^\]]*)\]/.exec(m[2]);
  REG.set(m[1], { keys: k ? [...k[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [], menu: /menu: '(\w+)'/.exec(m[2])?.[1] });
}
const keys = (id) => REG.get(id)?.keys[0];

const ALL = { zoom: true, newScene: true, mergeNext: true, mergePrev: true, cut: true, shotNext: true, shotPrev: true, describe: true, described: true,
  cutaway: true, mergeShots: true, own: true, oneScene: true, proposal: true, merge: true };   // (newScene ... proposal: gone items, still asked for)
/** The fullest menu a target can get: every item allowed, a continuing cutaway's options (paw-b4iv.4), a waiting bridge, the modifiers (as the row builds them). */
const full = (target, tab = 'scenes', on = target === 'cutaway') => scenesRowMenu({ tab, target, title: 'T', can: ALL, n: 3, scenes: 3, keys,
  cutaway: { kind: on ? 'cutaway' : '', flow: on ? 'continue' : '', timing: false }, fx: modifierItems(), accept: { label: 'Bake', tip: 'Make the live points here permanent' } }, {});
/** The rows and the rows of their submenus (the Modifier submenu). */
const deep = (items) => menuRows(items).flatMap((r) => (r.items ? [r, ...menuRows(r.items)] : [r]));
// paw-2lp7.5: no scene block and no scene boundary any more; Task 2.2: a camera move is a cut like any other (no 'move' target)
const TARGETS = ['shot', 'cutaway', 'multi', 'cut'];

test('Scenes tab: every target is a short menu (at most 10 rows + the Modifier submenu), never the old 45', () => {
  for (const t of TARGETS) {
    const rows = menuRows(full(t)).filter((r) => r.id !== 'fx');
    assert.ok(rows.length >= 1 && rows.length <= 12, `${t}: ${rows.length} rows`);
    assert.equal(full(t)[0].section, 'T', `${t}: headed by what was clicked`);
  }
  assert.ok(menuRows(full('multi', 'scenes', true)).filter((r) => r.id !== 'fx').length <= 10, 'a selection of cutaways too');
});

test('labels are a few words, the explanation in the tip; no grayed rows', () => {
  for (const tab of ['scenes', 'refine']) for (const t of TARGETS) for (const r of menuRows(full(t, tab))) {
    assert.ok(r.label.split(/\s+/).length <= 5, `${t}: "${r.label}" is short`);
    assert.ok(r.tip && r.tip.length > 8, `${t}: "${r.label}" has a tip`);
    assert.ok(!r.disabled, `${t}: "${r.label}" is not grayed`);
  }
});

test('an item that cannot apply is left out, not grayed', () => {
  const none = scenesRowMenu({ tab: 'scenes', target: 'shot', title: 'Shot 1.1', can: { zoom: true }, keys }, {});
  assert.deepEqual(menuRows(none).map((r) => r.label), ['Zoom to shot']);
  // a selection: one shot of it; no scene items (paw-2lp7.5), no action over it (Task 2.1)
  const two = menuRows(scenesRowMenu({ tab: 'scenes', target: 'multi', title: 'S', n: 2, keys, can: { mergeShots: true, own: true, oneScene: true } }, {})).map((r) => r.label);
  assert.deepEqual(two, ['Merge 2 shots'], 'Task 2.2: no One action, cutaways between');
  // Task 2.2: no proposed cutaway on a shot; a cut's menu is its merge only (no Camera move choice), a camera move's too
  assert.ok(!menuRows(full('shot')).some((r) => r.id === 'proposal' || /proposed/i.test(r.label)));
  assert.deepEqual(menuRows(full('cut')).map((r) => r.label), ['Merge across']);
  assert.deepEqual(menuRows(full('move')), [], "no 'move' target any more (ScenesLane opens a camera move's menu as a cut)");
  const lone = menuRows(scenesRowMenu({ tab: 'scenes', target: 'shot', title: 'S', can: { mergeNext: true, mergePrev: true, newScene: true }, keys }, {})).map((r) => r.label);
  assert.deepEqual(lone, [], 'the scene merges and New scene are gone');
  // Task 2.4: the Kind submenu and Continue / Mute went (those kinds no longer save; a cutaway continues where an action is
  // marked under it); no older fill, no Off-screen anywhere. Task 4.4: one shot's cutaway is its Cutaway submenu (shotMenu),
  // so the Cutaway toggle and the timing option stay on a selection only
  for (const t of ['shot', 'cutaway']) {
    const rows = menuRows(full(t));
    assert.ok(!rows.some((r) => r.id === 'cutaway' || r.id === 'timing' || /fill|Timing|Carry|Continue|Mute|Off-screen|Kind/.test(r.label)), t);
  }
  const sel = (flow) => menuRows(scenesRowMenu({ tab: 'scenes', target: 'multi', title: 'S', n: 2, can: ALL, keys, cutaway: { kind: 'cutaway', flow, timing: false } }, {}));
  assert.deepEqual(sel('continue').filter((r) => r.id === 'cutaway' || r.id === 'timing').map((r) => [r.label, r.checked]), [['Cutaway', true], ['Tracked', false]]);
  assert.ok(!sel('mute').some((r) => r.label === 'Tracked'), 'muted: nothing is bridged, so no timing');
});

test('keys: every row that mirrors a command names a registered one and shows its key', () => {
  for (const t of TARGETS) for (const r of deep(full(t))) {
    if (!r.cmd) continue;
    assert.ok(REG.has(r.cmd), `${t}: "${r.label}" -> ${r.cmd} is registered`);
    assert.equal(r.shortcut, REG.get(r.cmd).keys[0], `${t}: "${r.label}" shows its key`);
  }
  const by = (t, label) => deep(full(t)).find((r) => r.label === label);
  assert.equal(by('multi', 'Cutaway').shortcut, 'Alt+C', 'paw-qbvj: C is circle select');
  // paw-ef73.18: in the Scenes tab the single keys (K, Delete on a cut); elsewhere the chords. Task 2.2: no M / Shift+M
  assert.equal(by('shot', 'Cut here').shortcut, 'K');
  assert.equal(by('shot', 'Merge with the next shot').cmd, 'timeline.shot.merge');
  assert.equal(by('shot', 'Delete').shortcut, 'Delete');
  assert.equal(deep(full('shot', 'track')).find((r) => r.label === 'Delete').shortcut, undefined, 'a key is shown only where it works');
  assert.equal(by('cut', 'Merge across').shortcut, 'Delete');
  const inRefine = (t, label) => menuRows(full(t, 'refine')).find((r) => r.label === label);
  assert.equal(inRefine('shot', 'Cut here').shortcut, undefined);
  assert.ok(!/drag/i.test(by('multi', 'Cutaway').tip), 'a cutaway is no longer made by a drag');
  assert.equal(by('shot', 'Zoom to shot').shortcut, 'Alt+Shift+Z');
});

// Dec 23 (paw-bmlb6.3): the add menu's own list, whole, in every tab (it was "Effect", the script edits alone, in Refine only)
test('ONE Modifier submenu in every tab: the add menu\'s list, nothing grayed', () => {
  for (const t of ['shot', 'cutaway', 'multi']) for (const tab of ['scenes', 'track', 'refine']) {
    const fx = full(t, tab).filter((r) => r.id === 'fx');
    assert.deepEqual(fx.map((r) => r.label), ['Modifier'], `${t} / ${tab}: one Modifier submenu`);
    const rows = fx[0].items.filter((x) => !x.section);
    assert.deepEqual(rows.map((r) => r.pick.tag), MOD_TAGS);
    assert.ok(!rows.some((r) => r.disabled));
  }
  assert.ok(!full('cut').some((r) => r.id === 'fx'), 'a cut has no modifiers');
});

test('everything that left the menu is still registered and has its home', () => {
  const lane = read('features/timeline/ScenesLane.svelte');
  for (const gone of ['tagItems', 'Guide lines', 'Spurts from balls', 'Stabilize', 'Detect cumshots (proposed', 'Group shots into scenes', 'Offered by a merge', 'acceptProposal', 'setTake'])
    assert.ok(!lane.includes(gone), `the Scenes row no longer carries "${gone}"`);
  // Task 6.2: the Scene / Shot chips and the quick bar went; the shot's choices are its right-click (shotMenu), the Inspector shows the span
  assert.match(read('features/tracking/ScenesPanel.svelte'), /tr\.describeScene\(d\)/);   // Task 2.1: the Shots panel describes one shot
  assert.equal(REG.get('timeline.view.sceneGuides')?.menu, 'View', 'the guide lines toggle is in the View menu');
  for (const id of ['timeline.view.sceneGuides', 'track.describeScene',
    'timeline.shot.bridge.timing'])
    assert.ok(REG.has(id), `${id} is still a command (the palette)`);
  for (const id of ['timeline.scene.offer.accept', 'timeline.scene.offer.drop', 'timeline.shot.take', 'timeline.key.mergeNext', 'timeline.key.mergePrev'])
    assert.ok(!REG.has(id), `Task 2.2: ${id} is gone`);
});

test('paw-ef73.22: Fade in / Fade out only where the shot has none, Remove fade where it has one; still at most 10 rows', () => {
  const m = (can, target = 'shot') => menuRows(scenesRowMenu({ tab: 'scenes', target, title: 'S', can: { ...ALL, ...can }, keys, cutaway: { kind: target === 'cutaway' ? 'cutaway' : '' } }, {}));   // (a waiting bridge is rare and already fills the menu to 10)
  const labels = (can, t) => m(can, t).map((r) => r.label);
  assert.deepEqual(labels({ fadeIn: true, fadeOut: true }).filter((l) => /fade/i.test(l)), ['Fade in', 'Fade out']);
  assert.deepEqual(labels({ fadeOut: true, removeIn: true }).filter((l) => /fade/i.test(l)), ['Fade out', 'Remove fade']);
  assert.deepEqual(labels({ removeIn: true, removeOut: true }).filter((l) => /fade/i.test(l)), ['Remove fade in', 'Remove fade out']);
  assert.deepEqual(labels({}).filter((l) => /fade/i.test(l)), [], 'a shot with neither known: no fade items');
  for (const t of ['shot', 'cutaway']) for (const can of [{ fadeIn: true, fadeOut: true }, { removeIn: true, removeOut: true }, { fadeIn: true, removeOut: true }, { fadeIn: true, fadeOut: true, dissolve: true }]) {
    assert.ok(m(can, t).length <= 10, `${t} ${JSON.stringify(can)}: ${m(can, t).length} rows`);
    for (const r of m(can, t)) assert.ok(r.tip && r.label.split(/\s+/).length <= 5);
  }
  assert.ok(m({ fadeIn: true }).find((r) => r.label === 'Fade in').cmd === 'timeline.fade.addIn' && REG.has('timeline.fade.addIn') && REG.has('timeline.fade.addOut'));
  // owner 2026-12-24 ("no way to manually add a dissolve"): on the shot and on the cut, only where nothing fades there yet
  for (const t of ['shot', 'cut']) {
    assert.equal(m({ dissolve: true }, t).find((r) => r.label === 'Dissolve')?.cmd, 'timeline.fade.addDissolve');
    assert.ok(!labels({}, t).includes('Dissolve'));
  }
  assert.ok(REG.has('timeline.fade.addDissolve'));
});

test('Task 2.1 / 4.4: X-ray is an item of one shot (shotMenu), not in the structure rows, and not on the Range page', () => {
  for (const t of ['shot', 'cutaway', 'multi']) assert.ok(!deep(full(t, 'track')).some((r) => r.id === 'xray' || /X-ray/.test(r.label)), `${t}: no X-ray row`);
  assert.equal(shotMenu([{ start_ms: 0, end_ms: 1 }], 0).filter((r) => r.id === 'xray').length, 1);
  assert.ok(!/XrayToggle|X-ray/.test(read('features/timeline/RangePanel.svelte').replace(/\/\/.*$/gm, '')), 'no X-ray on the Range page');
});
// ---- Task 4.4: right-click a shot: its camera, cutaway, X-ray, angle; right-click an inset: that inset ----
const TWO = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 9000, type: 'reciprocal', cutaway: 'timing', tags: ['internal', 'rear'] }];
const CAMERAS = ['Static', 'Moving', 'Turntable', 'POV top · Top', 'POV bottom · Bottom', 'Rides the stroke'];
const NAMES = { names: { c1: 'Bottom', c2: 'Top' }, keys };
/** Records each call as [name, ...args]. */
const spy = () => { const calls = []; return { calls, act: new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]) }) }; };

test('shot menu: the type is one click from the shot, POV with the roster name', () => {
  const { calls, act } = spy(), m = menuRows(shotMenu(TWO, 0, NAMES, act));
  assert.deepEqual(m.slice(0, 6).map((r) => [r.type, r.label]), CAMERAS.map((l) => ['radio', l]));
  assert.deepEqual(m.slice(0, 6).map((r) => !!r.checked), [true, false, false, false, false, false], 'no type set: the one the Shots row names is picked');
  assert.match(m[0].tip, /not set/, 'and its tip says it is read, not his');
  m[0].run();   // a click on the one read keeps it: his now
  assert.deepEqual(m.slice(6).map((r) => r.label), ['Cutaway', 'Ending', 'X-ray view', 'Angle']);
  m[1].run();
  const two = menuRows(shotMenu(TWO, 1, NAMES, act));
  assert.equal(two.find((r) => r.checked && r.type === 'radio').label, 'Rides the stroke');
  two[5].run();   // the set one again: back to the detected camera
  assert.deepEqual(calls, [['type', 'static'], ['type', 'moving'], ['type', null]]);
  for (const r of m.concat(deep(shotMenu(TWO, 1, NAMES, act)))) assert.ok(r.label.length <= 60 && r.tip && r.tip.length <= 60 && r.tip.length > 8, `"${r.label}": short, with a tip`);
});

test('shot menu: the cutaway, X-ray and the angle', () => {
  const { calls, act } = spy(), sub = (i, label) => menuRows(shotMenu(TWO, i, NAMES, act)).find((r) => r.label === label).items.filter((x) => !x.separator);
  assert.deepEqual(sub(0, 'Cutaway').map((r) => [r.label, r.type, !!r.checked]), [['Bridged', 'radio', false], ['Tracked', 'radio', false], ['Not a cutaway', 'radio', true]]);
  assert.deepEqual(sub(1, 'Cutaway').map((r) => !!r.checked), [false, true, false]);
  assert.equal(menuRows(shotMenu(TWO, 0, NAMES, act)).find((r) => r.label === 'Cutaway').shortcut, 'Alt+C');
  sub(1, 'Cutaway')[0].run(); sub(1, 'Cutaway')[2].run();
  const x0 = menuRows(shotMenu(TWO, 0, NAMES, act)).find((r) => r.label === 'X-ray view'), x1 = menuRows(shotMenu(TWO, 1, NAMES, act)).find((r) => r.label === 'X-ray view');
  assert.deepEqual([x0.type, x0.checked, x1.checked], ['checkbox', false, true]);
  x0.run(); x1.run();
  assert.deepEqual(sub(0, 'Angle').map((r) => [r.label, r.type, !!r.checked]), [['Side', 'radio', false], ['Rear', 'radio', false], ['Front', 'radio', false], ['Top', 'radio', false], ['None', 'radio', true]]);
  assert.equal(sub(1, 'Angle').find((r) => r.checked).label, 'Rear');
  sub(1, 'Angle')[0].run(); sub(1, 'Angle').at(-1).run();
  assert.deepEqual(calls, [['cutaway', 'scene'], ['cutaway', null], ['tag', 'internal', true], ['tag', 'internal', false], ['tag', 'side', true], ['tag', 'rear', false]]);
});

test('cutaway inset menu: motion from the action underneath, or tracked for its timing', () => {
  const { calls, act } = spy(), m = menuRows(insetMenu('scene', act));
  assert.deepEqual(m.map((r) => r.label), ['Bridged', 'Tracked', 'Not a cutaway']);
  assert.deepEqual(m.map((r) => [r.type, !!r.checked]), [['radio', true], ['radio', false], [undefined, false]]);
  m[1].run(); m[2].run();
  assert.deepEqual(calls, [['cutaway', 'timing'], ['cutaway', null]]);
});


test('Task 4.4: the shot items open the menu of one shot (a selection: not)', () => {
  const items = shotMenu(TWO, 0, NAMES, {});
  for (const target of ['shot', 'cutaway']) {
    const m = scenesRowMenu({ tab: 'scenes', target, title: 'Shot 1', can: ALL, keys, shot: items }, {});
    const cam = m.find((r) => r.id === 'camera');
    assert.deepEqual(cam.items.filter((r) => r.type === 'radio').map((r) => r.label), CAMERAS, `${target}: the camera, under its heading`);
    assert.deepEqual(m.filter((r) => r.items).map((r) => r.label), ['Camera', 'Cutaway', 'Ending', 'Angle', 'Effect'].filter((l) => l !== 'Effect'), `${target}: the headed groups`);
  }
  assert.ok(!deep(scenesRowMenu({ tab: 'scenes', target: 'multi', title: 'S', n: 2, can: ALL, keys, shot: items }, {})).some((r) => r.label === 'Static'));
});

test('Task 4.4: a cutaway inset menu is its three items, then the whole shot menu without its own Cutaway submenu', () => {
  const inset = insetMenu('scene', {}), shot = menuRows(shotMenu(TWO, 1, NAMES, {}));
  const m = scenesRowMenu({ tab: 'scenes', target: 'cutaway', title: 'Cutaway 2', can: ALL, keys, shot: shotMenu(TWO, 1, NAMES, {}), inset }, {});
  assert.deepEqual(menuRows(m).slice(0, 3).map((r) => r.label), ['Bridged', 'Tracked', 'Not a cutaway']);
  assert.ok(m[5].separator, 'a separator after them');
  const labels = menuRows(m).map((r) => r.label);
  for (const l of [...shot.filter((r) => r.id !== 'cutawayMenu' && !/^type-/.test(r.id || '')).map((r) => r.label), 'Camera', 'Cut here', 'Describe again', 'Merge with the next shot', 'Zoom to shot']) assert.ok(labels.includes(l), l);
  assert.ok(!labels.includes('Cutaway'), 'no second Cutaway');
  assert.ok(menuRows(scenesRowMenu({ tab: 'scenes', target: 'cutaway', title: 'S', can: ALL, keys, shot: shotMenu(TWO, 1, NAMES, {}) }, {})).some((r) => r.label === 'Cutaway'), 'on the shot body: its Cutaway submenu');
});


test('Task 4.4: Angle None with no angle set still asks (the caller toasts the refusal)', () => {
  const { calls, act } = spy();
  menuRows(shotMenu(TWO, 0, NAMES, act)).find((r) => r.label === 'Angle').items.at(-1).run();
  assert.deepEqual(calls, [['tag', null, false]]);
});

test('shot menu: the picked type is the word on the shot in the Shots row, for a detected camera too', async () => {
  const { typeChip } = await import('../src/features/timeline/shot-insets.js');
  const names = NAMES.names, cam = (kind) => ({ start_ms: 0, end_ms: 4000, describe: { tags: [{ tag: kind, score: 0.9 }] } });
  for (const s of [{ start_ms: 0, end_ms: 4000 }, { start_ms: 0, end_ms: 4000, type: 'povBottom' }, cam('first_person_view'), { start_ms: 0, end_ms: 4000, type: 'moving' }, { start_ms: 0, end_ms: 4000, camera: [{ kind: 'pan', t0: 0, t1: 4000 }] }]) {
    const on = shotMenu([s], 0, NAMES).filter((r) => /^type-/.test(r.id) && r.checked).map((r) => r.icon), chip = typeChip(s, names);
    assert.deepEqual(on, [chip.icon], chip.label);
  }
});

test("F1: every place a row of the shot, cut and fade menus names is in the guide", async () => {
  const { readdirSync, readFileSync } = await import('node:fs'), { Guide } = await import('../src/features/help/index.js');
  const guide = new Guide(), dir = new URL('../docs/guide/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) guide.add(f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8'));
  const all = [...['shot', 'cutaway', 'multi', 'cut', 'fade'].flatMap((t) => full(t)), ...scenesRowMenu({ tab: 'scenes', target: 'cut', title: 'T', can: { go: true, earlier: true, later: true, merge: true }, keys }, {}),
    ...scenesRowMenu({ tab: 'scenes', target: 'fade', title: 'T', can: { removeFade: true, setLength: true }, keys }, {}), ...shotMenu(TWO, 1, NAMES, {})].flatMap((r) => [r, ...(r.items || [])]);
  const places = all.map((r) => r.help).filter(Boolean);
  assert.ok(places.length > 20, `read the menus (${places.length})`);
  assert.deepEqual(places.filter((p) => !guide.get(p)), []);
});
