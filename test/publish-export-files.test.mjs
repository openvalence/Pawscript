// paw-5vp4: what Publish and Export write beside the video (project-logic.js; project.svelte.js publish / exportTo make these calls).
// Device safe is the active device profile's (speed cap and min interval), a published file is known on disk, an axis file an
// earlier publish wrote and this one does not is found, and a loaded file's foreign `range` is written as the 0-100 the positions are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as L from '../src/app/project-logic.js';
import { devicePreset, BUILTIN_PRESETS, parseFunscript } from '../src/lib/io/index.js';
import { activeProfile } from '../src/features/review/logic/profiles.js';

const VIDEO = 'C:/gold/clip.mp4';
const maxSpeed = (s) => Math.max(...s.slice(1).map((b, i) => (Math.abs(b.pos - s[i].pos) * 1000) / (b.at - s[i].at)));
const minGap = (s) => Math.min(...s.slice(1).map((b, i) => b.at - s[i].at));
const settings = (o) => ({ get: (k, d) => (k in o ? o[k] : d) });
// the Fleshlight Launch profile is gone (paw-fdryc): a custom profile with its old figures stands in
const SLOW = { id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 };
const exportWith = (stroke, prof) => L.exportItems({ axes: { stroke }, bookmarks: [], files: {} }, { axes: ['stroke'], base: VIDEO, preset: devicePreset(prof) })[0].script;

test('Device safe follows the active device profile: Launch holds 200 u/s and 100 ms apart, Nucleus is not flattened to 250', () => {
  const fast = Array.from({ length: 200 }, (_, i) => ({ at: i * 60, pos: i % 2 ? 95 : 5 }));   // 1500 u/s, 60 ms apart
  const launch = activeProfile(settings({ 'review.profiles': [SLOW], 'review.profile': 'slow' }));
  const s = exportWith(fast, launch);
  assert.ok(maxSpeed(s) <= 200 + 1e-9, `Launch: ${maxSpeed(s)} u/s`);
  assert.ok(minGap(s) >= 100, `Launch: ${minGap(s)} ms between points`);
  const strokes = Array.from({ length: 40 }, (_, i) => ({ at: i * 120, pos: i % 2 ? 95 : 5 }));   // 750 u/s
  const n = exportWith(strokes, activeProfile(settings({ 'review.profile': 'nucleus-capstan' })));
  assert.ok(maxSpeed(n) > 700, `Nucleus (1200 u/s) kept the strokes: ${maxSpeed(n)} u/s`);
  assert.equal(BUILTIN_PRESETS.find((p) => p.id === 'device-safe'), undefined, 'no Generic device-safe preset to pick by mistake');
});

const sha = (t) => createHash('sha256').update(t).digest('hex');
const memBackend = () => {
  const files = new Map();
  return { files,
    async exists(p) { return files.has(p); },
    async readFile(p) { const text = files.get(p); return { text, sha256: sha(text) }; },
    async writeWithBackup(p, text) { files.set(p, text); return { path: p, sha256: sha(text) }; },
    async listDir(dir) { return [...files.keys()].filter((p) => L.dirName(p) === dir).map((p) => ({ name: L.fileName(p), path: p })); } };
};
const st = Array.from({ length: 20 }, (_, i) => ({ at: i * 300, pos: i % 2 ? 90 : 10 }));
const publishDoc = (axes, files, version, commit) => ({ axes, bookmarks: [], files, prov: { project: 'clip.pawproj', how: {}, publish: { version, commit, date: 'd' } } });
const publish = async (be, doc) => { const { items } = L.saveItems(doc, VIDEO); await L.writeFiles({ backend: be, items, shas: {}, ask: async () => 'replace' }); return items; };

test('a published file is known on disk; an export over it is not', async () => {
  const be = memBackend(), [it] = await publish(be, publishDoc({ stroke: st }, {}, 1, 'c1'));
  const cur = async () => (await L.readCurrent(be, [it.path]))[L.pathKey(it.path)];
  assert.equal(L.publishedOf(await cur()), 1);
  const [ex] = L.exportItems({ axes: { stroke: st }, bookmarks: [], files: {}, prov: { project: 'clip.pawproj', how: {} } }, { axes: ['stroke'], base: VIDEO, preset: devicePreset(null) });
  assert.equal(ex.path, it.path, 'Export next to the video targets the published file');
  be.files.set(ex.path, ex.text);
  assert.equal(L.publishedOf(await cur()), 0, 'the export dropped the stamp: Publish must see the file is not v1');
  assert.equal(L.publishedOf(null), 0);
});

test('an axis file an earlier publish wrote and this one does not: found (emptied or removed); never another project\'s or an edited one', async () => {
  const be = memBackend(), v1 = await publish(be, publishDoc({ stroke: st, roll: st }, {}, 1, 'c1'));
  const files = Object.fromEntries(v1.map((it) => [it.axis, { path: it.path, script: it.script, raw: it.raw, meta: {} }]));
  const found = async () => (await L.discover(be, VIDEO)).found;
  const roll = 'C:/gold/clip.roll.funscript';
  for (const axes of [{ stroke: st, roll: [] }, { stroke: st }]) {
    const { items } = L.saveItems(publishDoc(axes, files, 2, 'c2'), VIDEO);
    assert.deepEqual(L.staleAxisFiles(await found(), items, new Set(['c1'])).map((f) => f.path), [roll]);
    assert.deepEqual(L.staleAxisFiles(await found(), items, new Set(['other'])), [], 'not this project\'s publish');
  }
  const { items } = L.saveItems(publishDoc({ stroke: st, roll: st }, files, 2, 'c2'), VIDEO);
  assert.deepEqual(L.staleAxisFiles(await found(), items, new Set(['c1'])), [], 'still published');
  const edited = JSON.parse(be.files.get(roll)); edited.actions[0].pos = 55; be.files.set(roll, JSON.stringify(edited));
  assert.deepEqual(L.staleAxisFiles(await found(), [], new Set(['c1'])).map((f) => f.path), ['C:/gold/clip.funscript'], 'the roll file was edited since: left alone');
});

test('a loaded file\'s foreign range (90) is written as 100: the positions are 0-100', () => {
  const f = parseFunscript(JSON.stringify({ version: '1.0', range: 90, actions: [{ at: 0, pos: 0 }, { at: 500, pos: 90 }] }));
  const files = { stroke: { path: 'C:/gold/clip.funscript', script: f.script, raw: f.raw, meta: f.meta } };
  const edited = [{ at: 0, pos: 0 }, { at: 500, pos: 100 }];
  const [pub] = L.saveItems(publishDoc({ stroke: edited }, files, 1, 'c1'), VIDEO).items;
  assert.equal(pub.raw.range, 100);
  assert.deepEqual(pub.raw.actions.map((a) => a.pos), [0, 100]);
  const [ex] = L.exportItems({ axes: { stroke: edited }, bookmarks: [], files }, { axes: ['stroke'], base: VIDEO, preset: BUILTIN_PRESETS[0] });
  assert.equal(ex.raw.range, 100);
  assert.equal(L.saveItems({ axes: { stroke: edited }, bookmarks: [], files: {} }, VIDEO).items[0].raw.range, 100, 'a new file');
});
