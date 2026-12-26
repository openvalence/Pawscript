// American names (lib/us-spelling.js, app/us-migrate.js): the word map, and saved data from an older build renamed once on
// load: settings keys and the ids in them, graph node types in a project. Lines holding the British originals carry the
// us-spelling:keep marker (dev/rename-us and the spelling guard leave them alone).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import { usName, isBritish } from '../src/lib/us-spelling.js';
import { migrateSettings } from '../src/app/us-migrate.js';
import { parseGraph } from '../src/lib/graph/serialize.js';
import { createRegistry, defineNode } from '../src/lib/graph/model.js';
import { testRegistry } from './graph-nodes-fixtures.mjs';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && url.endsWith('.svelte.js')) {
      const file = fileURLToPath(url);
      return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(file, 'utf8'), { filename: file, generate: 'server' }).js.code };
    }
    return next(url, ctx);
  },
});
const { Settings } = await import('../src/app/settings.svelte.js');

test('usName: each word part of a name, its case kept; American names, look-alikes and aria-labelledby unchanged', () => {
  const cases = { 'labelling.nextUnlabelled': 'labeling.nextUnlabeled', CENTRE_MAX: 'CENTER_MAX', toyCentreline: 'toyCenterline', colour_hist: 'color_hist', // us-spelling:keep
    'graph.centreH': 'graph.centerH', equaliseSpacing: 'equalizeSpacing', normaliser: 'normalizer', uncancellable: 'uncancelable', licenceUrl: 'licenseUrl' }; // us-spelling:keep
  for (const [a, b] of Object.entries(cases)) assert.equal(usName(a), b, a);
  for (const s of ['labeling.nextUnlabeled', 'recentRemove', 'cancelLabel', 'modelLines', 'aria-labelledby', 'promise', 'noise', 'analyses', 'dialogue', 'clockwise']) assert.equal(usName(s), s, s);
  assert.equal(isBritish('track.stabilise'), true); // us-spelling:keep
  assert.equal(isBritish('track.stabilize'), false);
});

const OLD = { 'labelling.folder': 'C:\\pics\\labelling set', 'labelling.shuffle': false, 'palette.recent': ['labelling.leave', 'tool.humanise.apply', 'edit.undo'], // us-spelling:keep
  'keys.overrides': { 'graph.maximise': ['Ctrl+M'], 'track.stabilise': [] }, // us-spelling:keep
  'graph.palette.recent': ['sig.normalise', 'sig.add'], 'inspector.params': { humanise: { amount: 2 } }, 'inspector.favorites': ['equaliseSpacing'], // us-spelling:keep
  'inspector.quick': [{ id: 'humanise', label: 'Humanise', opId: 'humanise', params: {} }, { id: 'q1', label: 'My normalise', opId: 'normalise', params: {} }], // us-spelling:keep
  'inspector.last': { opId: 'humanise', label: 'Humanise', params: {} }, 'machine.toys': [{ id: 't1', name: 'Centre toy', centre: [[0, 1]] }], 'ui.theme': 'dark' }; // us-spelling:keep
const NEW = { 'labeling.folder': 'C:\\pics\\labelling set', 'labeling.shuffle': false, 'palette.recent': ['labeling.leave', 'tool.humanize.apply', 'edit.undo'], // us-spelling:keep
  'keys.overrides': { 'graph.maximize': ['Ctrl+M'], 'track.stabilize': [] },
  'graph.palette.recent': ['sig.normalize', 'sig.add'], 'inspector.params': { humanize: { amount: 2 } }, 'inspector.favorites': ['equalizeSpacing'],
  'inspector.quick': [{ id: 'humanize', label: 'Humanize', opId: 'humanize', params: {} }, { id: 'q1', label: 'My normalise', opId: 'normalize', params: {} }], // us-spelling:keep
  'inspector.last': { opId: 'humanize', label: 'Humanize', params: {} }, 'machine.toys': [{ id: 't1', name: 'Centre toy', center: [[0, 1]] }], 'ui.theme': 'dark' }; // us-spelling:keep

test('settings from an older build: keys, command / op / node ids and toy fields renamed; folders and typed text kept', () => {
  assert.deepEqual(migrateSettings(OLD), NEW);
  assert.deepEqual(migrateSettings(NEW), NEW);
});

test('Settings loads an older file with the new names and writes them back once; an imported file too', async () => {
  const mem = { 'pawscript.settings': JSON.stringify(OLD) }, store = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const s = new Settings(store);
  assert.deepEqual(s.values, NEW);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(JSON.parse(mem['pawscript.settings']), NEW);
  const t = new Settings(null);
  t.setMany({ 'labelling.duos': true }); // us-spelling:keep
  assert.equal(t.values['labeling.duos'], true);
});

test('a graph saved with British node types loads with the American ones; unknown types stay as saved', () => {
  const raw = { v: 1, id: 'g', name: 'G', rate: 50, nodes: [{ id: 'a', type: 'sig.normalise', x: 0, y: 0 }, { id: 'c', type: 'my.colour', x: 0, y: 0 }], links: [] }; // us-spelling:keep
  const { graph } = parseGraph(raw, createRegistry([defineNode({ type: 'sig.normalize', title: 'N', group: 'T', ins: [], outs: [], params: [], eval: () => ({}) })]));
  assert.deepEqual(graph.nodes.map((n) => n.type), ['sig.normalize', 'my.colour']); // us-spelling:keep
});

test('a project shot whose strokes overrides an older build saved keeps its stroke-center window', async () => {
  const { deriveClean } = await import('../src/lib/rederive.js');
  assert.equal(deriveClean({ strokes: { centreMs: 20000, amount: 0.5 } }).strokes.centerMs, 20000); // us-spelling:keep
});

test("the owner's toy file with the British rest-curve field loads it as center", async () => {
  const { ownerList } = await import('../src/features/machine/owner.js');
  const size = { value: 'one', length_mm: 150, profile: [[0, 10], [150, 20]], centre: [[0, 0], [0, 12]] }; // us-spelling:keep
  assert.deepEqual(ownerList({ f: { toys: [{ id: 't', name: 'T', sizes: [size] }] } })[0].sizes[0].center, [[0, 0], [0, 12]]);
});

test('a hosted models manifest with the British field names reads as license / licenseUrl; one with both spellings too', async () => {
  const { parseManifest } = await import('../src/features/models/logic.js');
  const model = (extra) => ({ id: 'm', files: [{ path: 'm.bin', bytes: 1, sha256: 'a'.repeat(64), url: 'https://x/m.bin' }], ...extra });
  const old = parseManifest({ kind: 'pawscript.models/1', models: [model({ licence: 'MIT', licenceUrl: 'https://x/L' })] }).models[0]; // us-spelling:keep
  assert.deepEqual([old.license, old.licenseUrl], ['MIT', 'https://x/L']);
  const both = parseManifest({ kind: 'pawscript.models/1', models: [model({ license: 'MIT', licence: 'MIT', licenseUrl: 'https://x/L', licenceUrl: 'https://x/L' })] }).models[0]; // us-spelling:keep
  assert.deepEqual([both.license, both.licenseUrl], ['MIT', 'https://x/L']);
  assert.throws(() => parseManifest({ kind: 'pawscript.models/1', models: [model({ licenceUrl: 'http://x/L' })] }), /licenseUrl is not https/); // us-spelling:keep
});

test('gray: the saved heatmap scale and a graph node series color load as gray', () => {
  assert.equal(migrateSettings({ 'review.heatmapScale': 'grey' })['review.heatmapScale'], 'gray'); // us-spelling:keep
  const raw = { v: 1, id: 'g', name: 'G', rate: 50, nodes: [{ id: 'a', type: 'sig.add', x: 0, y: 0, color: 'grey' }], links: [] }; // us-spelling:keep
  assert.equal(parseGraph(raw, testRegistry()).graph.nodes[0].color, 'gray');
});
