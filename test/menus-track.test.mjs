// paw-u6s5: the Track menu regrouped (66 entries at its top level before) and the source menu in user words. Every command
// the Track menu listed before is still reachable (in a menu of a production build, else the palette), on the real registry
// (every feature's commands, in boot.js order, as test/guide-keys.test.mjs loads them).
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
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});

const root = new URL('../src/', import.meta.url);
const { Registry } = await import(new URL('app/commands.js', root));
const { coreFor } = await import(new URL('app/core-commands.js', root));
const { default: projectCommands } = await import(new URL('app/project-commands.js', root));
const { tabsCommands } = await import(new URL('app/tabs.svelte.js', root));
const { default: editorCommands } = await import(new URL('app/editor-commands.js', root));
const { menuModel } = await import(new URL('app/menus.js', root));
const { channelWord, channelHasData, labelOf } = await import(new URL('lib/runs-channel.js', root));
const { bindSettings } = await import(new URL('lib/content.js', root));
const FIRST = ['palette', 'tracking', 'timeline', 'review', 'inspector', 'video', 'lanes'];
const featDir = new URL('features/', root);
const features = readdirSync(featDir).filter((f) => existsSync(new URL(`${f}/commands.js`, featDir))).sort();
const rank = (f) => { const i = FIRST.indexOf(f); return i < 0 ? FIRST.length : i; };
const app = { mode: 'track', doc: { axes: {}, media: null, scenes: [] }, settings: { get: (k, d) => d, set() {} } };
const reg = new Registry({ app, onError: () => {} });
reg.register(tabsCommands(app), 'app');
reg.register(editorCommands, 'app');
for (const f of [...features].sort((a, b) => rank(a) - rank(b))) {
  const files = f === 'timeline' ? readdirSync(new URL('timeline/', featDir)).filter((n) => /^commands-.*\.js$/.test(n)).sort().map((n) => `timeline/${n}`) : [`${f}/commands.js`];
  for (const p of files) reg.register((await import(new URL(p, featDir))).default, f);
}
reg.register(projectCommands, 'project');
reg.register(coreFor(features), 'app');
const list = reg.list({ enabled: false });
const menus = (dev) => menuModel(list, (c, label) => ({ id: c.id, label }), { dev });
const track = (dev) => menus(dev).find((m) => m.label === 'Track').items;
const ids = (items) => items.flatMap((it) => (it.items ? ids(it.items) : it.id ? [it.id] : []));

// the Track menu's commands at 8991d13, before the regrouping
const BEFORE = ['track.gridFrame', 'track.run',
  'track.plan', 'track.cancel', 'tracking.axisDraw', 'tracking.groups', 'tracking.groupsSuggest', 'tracking.groupsCopyFrom', 'tracking.groupsSwap',
  'tracking.groupsCircle', 'tracking.groupsGrow', 'tracking.groupsKnot', 'tracking.groupsGrowFill', 'tracking.groupsAutoFill', 'tracking.groupsRetrain',
  'tracking.axisClear', 'tracking.checkCamera', 'track.flipAtPlayhead',
  'tracking.followPlayhead', 'track.simplifyDetail', 'track.simplifyAccept',
  'tracking.anchorIn', 'tracking.anchorOut', 'tracking.anchorMid', 'tracking.shaftOut', 'tracking.shaftHilt',
  'tracking.shaftData',
  'tracking.retrack', 'tracking.bake', 'tracking.unbake', 'track.export', 'track.detectScenes', 'track.describeAll',
  'track.rangeToScene', 'tracking.deriveAxes',
  'tracking.addAxisLanes', 'tracking.fillFromLink', 'tracking.fillDismiss', 'tracking.fillDetach', 'tracking.flipAxis'];

test('every command the Track menu had is still reachable: a menu of a production build, else the palette', () => {
  const inMenu = new Set(menus(false).flatMap((m) => ids(m.items)));
  const palette = new Set(list.filter((c) => !c.hidden).map((c) => c.id));
  assert.deepEqual(BEFORE.filter((id) => !inMenu.has(id) && !palette.has(id)), [], 'unreachable');
  assert.deepEqual(BEFORE.filter((id) => !inMenu.has(id)), ['tracking.retrack'], 'only Re-track leaves the menus (it stays in the palette)');
  const dev = new Set(ids(track(true))), view = new Set(ids(menus(true).find((m) => m.label === 'View').items));
  const MOVED = ['tracking.followPlayhead', 'tracking.shaftData'];   // A24: the preview toggles moved to View
  assert.deepEqual(BEFORE.filter((id) => !dev.has(id)), [...MOVED, 'tracking.retrack'], 'a dev build lists every other one of them under Track');
  assert.deepEqual(MOVED.filter((id) => !view.has(id)), [], 'the preview toggles are under View');
});

test('Track: the D4 order at the top, then a submenu per job; the rest under Advanced', () => {
  const top = track(false);
  const rows = top.filter((it) => !it.separator && !it.items);
  // Groups (Tab), Track (T), Track part (Ctrl+T), Track every action (Shift+T), Stop tracking (Esc) | Flip, Bake (Split: its submenu, K)
  assert.deepEqual(rows.map((it) => [it.id, it.label]), [['tracking.groups', 'Groups'], ['track.gridFrame', 'Fusion track'], ['track.run', 'Track part'], ['track.plan', 'Track every action'],
    ['track.cancel', 'Stop tracking'], ['track.flipAtPlayhead', 'Flip at the playhead'], ['tracking.bake', 'Bake']]);
  assert.equal(top.findIndex((it) => it.separator) , 5, 'a separator after Stop tracking');
  const subs = top.filter((it) => it.items);
  assert.deepEqual(subs.map((it) => it.label), ['In the Groups tool', 'Direction, splits and anchors', 'Runs, ranges and shots', 'Bake and export', 'Advanced']);
  assert.ok(top.filter((it) => !it.separator).length <= 12, 'at most 12 rows at the top level (dev/menus-check.mjs)');
  const dir = ids(subs.find((it) => it.label === 'Direction, splits and anchors').items);
  assert.ok(dir.includes('track.splitRun') && dir.includes('track.renormHere'), 'split and re-normalize are in the direction submenu');
  assert.ok(ids(subs.find((it) => it.label === 'Runs, ranges and shots').items).includes('tracking.checkCamera'));
  assert.ok(!ids(top).includes('tracking.retrack'), 'Re-track has no menu row');
  const groups = subs.find((it) => it.label === 'In the Groups tool').items;
  assert.equal(groups[0].label, 'Suggest (learned suggestions + tagger)');
  assert.ok(groups.every((it) => !it.label?.startsWith('Groups: ')), 'the Groups prefix dropped inside its submenu');
  const names = top.filter((it) => !it.separator).map((it) => it.label);
  assert.equal(new Set(names).size, names.length, 'no two entries with one name');
});

test('palette and Edit menu: the Apply twins have no row, Transform tools nest by the catalog groups, the dead commands are gone', () => {
  const twins = list.filter((c) => /^tool\..+\.apply$/.test(c.id));
  assert.ok(twins.length > 40 && twins.every((c) => c.hidden), 'every Apply twin is hidden (bindable, no row)');
  assert.ok(!list.some((c) => c.id === 'quick.run' || c.id === 'quick.open' || c.id === 'help.hintsShow' || c.id === 'help.hintsHide'));
  const edit = menus(true).find((m) => m.label === 'Edit').items.find((it) => it.label === 'Transform tools');
  assert.ok(edit?.items.some((it) => it.items && /^(Amplitude|Time|Points)$/.test(it.label)), 'groups by name: ' + edit?.items.map((i) => i.label));
});

test('Edit menu: its submenus have readable names, not the code\'s group ids', () => {
  const edit = menus(false).find((m) => m.label === 'Edit').items, labels = (items) => items.flatMap((it) => (it.items ? [it.label, ...labels(it.items)] : []));
  const names = labels(edit);
  assert.deepEqual(names.filter((l) => ['Selmode', 'Xform', 'Effects'].includes(l)), []);
  for (const l of ['Select mode', 'Grab, scale, rotate', 'Modifiers and hand edits', 'Modifier settings']) assert.ok(names.includes(l), l + ': ' + names);
  assert.deepEqual(edit.find((it) => it.label === 'Timeline').items.find((it) => it.label === 'Modifier settings').items.map((it) => it.id.split('.')[0]), ['timeline', 'timeline', 'timeline']);
});

test('help menu: What is this? first, hints one checkbox row, diagnostics under Developer in a dev build only', () => {
  const dev = menus(true).find((m) => m.label === 'Help').items, rel = menus(false).find((m) => m.label === 'Help').items;
  assert.equal(dev.find((it) => it.id)?.id, 'help.this');
  assert.ok(ids(dev).includes('help.hints') && !list.some((c) => c.id === 'help.hintsHide'));
  assert.ok(dev.some((it) => it.label === 'Developer' && ids(it.items).includes('feedback.copyPath')));
  assert.ok(!rel.some((it) => it.label === 'Developer') && !ids(rel).includes('feedback.copyPath'));
});

test('source menu words: no channel id in a label; a channel without data in the shot is known', () => {
  const words = ['primary', 'proj_cam', 'proj', 'cam_x', 'cam_y', 'who_c1_proj', 'who_pair_proj', 'p0_y', 'centroid_auto'].map(channelWord);
  for (const w of words) assert.doesNotMatch(w, /_|\bg\d|\bproj\b|\bcam [xy]\b|sidecar|\brel\b/, w);
  assert.deepEqual(words.slice(0, 5), ["Tracker's choice", 'All points, camera removed', 'All points', 'Camera left / right', 'Camera up / down']);
  const run = { channels: { g1_proj: { t: [0, 100, 200, 300], v: [NaN, NaN, 0.4, 0.6] }, sem_c1_hips_x: { t: [0, 100], v: [0.1, 0.2] }, sem_c2_penis_x: { t: [0, 100], v: [NaN, NaN] } } };
  assert.equal(channelHasData(run, 'g1_proj', 0, 200), false, 'only NaN in the shot');
  assert.equal(channelHasData(run, 'g1_proj', 0, 400), true);
  assert.equal(channelHasData(run, 'g4_proj'), false, 'not in the run');
  assert.equal(channelHasData(run, 'primary'), true);
  assert.equal(channelHasData(run, 'rel:sem_c2_penis:sem_c1_hips'), false, 'a pair needs both groups');
});

test('Furry items off still renames what it renames in a source label (content.js)', () => {
  const groups = { sem_c1_paws: { label: 'c1_paws', source: 'user' } };
  bindSettings({ get: (k) => (k === 'content.furry' ? false : undefined) });
  try { assert.equal(labelOf(groups, 'sem_c1_paws_proj'), 'Bottom foot (drawn)'); } finally { bindSettings(null); }
  assert.equal(labelOf(groups, 'sem_c1_paws_proj'), 'Bottom foot (drawn)', 'a retired paws reads foot');
});
