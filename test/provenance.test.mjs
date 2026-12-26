// paw-xn04: funscripts say where they came from (src/lib/provenance.js) and the save / export pipeline writes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stamp, readProvenance, actionsHash, originText, originLabel, howOf, sectionsOf } from '../src/lib/provenance.js';
import { joinsOf } from '../src/lib/join.js';
import { provOf } from '../src/lib/finish.js';
import { parseFunscript, serializeFunscript, BUILTIN_PRESETS } from '../src/lib/io/index.js';
import * as L from '../src/app/project-logic.js';

const NOW = new Date('2026-11-16T12:00:00Z');
const acts = [{ at: 0, pos: 10 }, { at: 500, pos: 90 }, { at: 1000, pos: 10 }];

test('a fresh file: the block, the tool fields, a hash of the actions as written; it reads back as Pawscript from this project', () => {
  const raw = stamp(serializeFunscript({ script: acts }), { version: '0.1.0', project: 'clip.pawproj', how: { tracked: 0.5 }, now: NOW });
  const p = raw.metadata.pawscript;
  assert.equal(p.app, 'Pawscript'); assert.equal(p.version, '0.1.0'); assert.equal(p.written, NOW.toISOString());
  assert.equal(p.project, 'clip.pawproj'); assert.deepEqual(p.how, { tracked: 0.5 }); assert.equal(p.hash, actionsHash(raw.actions));
  assert.equal(raw.metadata.creator_software, 'Pawscript');
  assert.equal(p.from, undefined);
  const info = readProvenance(JSON.parse(JSON.stringify(raw)));
  assert.equal(info.kind, 'pawscript');
  assert.match(originText(info, { project: 'CLIP.pawproj' }), /^Written by Pawscript 0\.1\.0 on .+ from this project$/);
  assert.match(originText(info, { project: 'other.pawproj' }), /from clip\.pawproj$/);
  assert.equal(originLabel(info), 'Pawscript');
  // still a valid funscript, actions untouched
  const back = parseFunscript(JSON.stringify(raw));
  assert.deepEqual(back.script, acts);
  assert.deepEqual(back.notes, []);
});

test('edited outside since: the hash no longer matches (or another tool signed it)', () => {
  const raw = stamp(serializeFunscript({ script: acts }), { project: 'clip.pawproj', now: NOW });
  const moved = JSON.parse(JSON.stringify(raw));
  moved.actions[1].pos = 80;
  const info = readProvenance(moved);
  assert.equal(info.kind, 'changed');
  assert.equal(originText(info), 'Written by Pawscript, changed outside since');
  assert.equal(originLabel(info), 'Pawscript (edited elsewhere since)');
  const resigned = JSON.parse(JSON.stringify(raw));
  resigned.metadata.creator_software = 'OpenFunscripter';
  assert.equal(readProvenance(resigned).kind, 'changed');
  assert.match(originText(readProvenance(resigned)), /last saved by OpenFunscripter/);
});

test('foreign and missing metadata', () => {
  const ofs = { version: '1.0', actions: acts, metadata: { title: 't', creator: 'Someone', creator_software: 'OpenFunscripter', creator_software_version: '3.2', license: 'x' } };
  const info = readProvenance(ofs);
  assert.deepEqual(info, { kind: 'foreign', tool: 'OpenFunscripter', version: '3.2', creator: 'Someone' });
  assert.equal(originText(info), 'From OpenFunscripter 3.2, by Someone');
  assert.equal(originLabel(info), 'OpenFunscripter');
  assert.equal(originText(readProvenance({ actions: acts, metadata: { creator: 'Bob' } })), 'By Bob');
  assert.deepEqual(readProvenance({ actions: acts }), { kind: 'unknown' });
  assert.equal(originText(readProvenance({ actions: acts, metadata: {} })), 'Unknown origin');
});

test('an imported script edited and written: Pawscript wrote it, the original creator / tool kept in `from`, every other key untouched', () => {
  const ofs = { version: '1.0', inverted: false, range: 100, custom: { keep: 'me' }, actions: acts,
    metadata: { title: 'T', creator: 'Someone', creator_software: 'OpenFunscripter', creator_software_version: '3.2', tags: ['a'], chapters: [] } };
  const parsed = parseFunscript(JSON.stringify(ofs));
  const edited = [...parsed.script, { at: 1500, pos: 70 }];
  const raw = stamp(serializeFunscript({ script: edited, meta: parsed.meta, raw: parsed.raw }), { project: 'p.pawproj', now: NOW });
  assert.equal(raw.metadata.creator, 'Someone', 'the creator name is never overwritten');
  assert.equal(raw.metadata.title, 'T'); assert.deepEqual(raw.metadata.tags, ['a']); assert.deepEqual(raw.custom, { keep: 'me' });
  assert.deepEqual(raw.metadata.pawscript.from, { tool: 'OpenFunscripter', version: '3.2', creator: 'Someone' });
  assert.equal(readProvenance(raw).kind, 'pawscript');
  // written again after another edit: still `from` the original, not from Pawscript
  const again = stamp({ ...raw, actions: [...raw.actions, { at: 2000, pos: 5 }] }, { project: 'p.pawproj', now: new Date('2026-11-17T00:00:00Z') });
  assert.deepEqual(again.metadata.pawscript.from, raw.metadata.pawscript.from);
  assert.equal(again.metadata.pawscript.written, '2026-11-17T00:00:00.000Z');
});

test('same actions rewritten: the block is kept as is (same text, so the write is skipped)', () => {
  const raw = stamp(serializeFunscript({ script: acts }), { project: 'clip.pawproj', now: NOW });
  assert.equal(stamp(raw, { project: 'clip.pawproj', now: new Date() }), raw);
  assert.notEqual(stamp(raw, { project: 'other.pawproj', now: new Date() }), raw);
});

test('an inverted file: the hash is of the actions as written (flipped), and reads back as ours', () => {
  const raw = stamp(serializeFunscript({ script: acts, meta: { inverted: true } }), { now: NOW });
  assert.equal(raw.actions[0].pos, 90);
  assert.equal(readProvenance(raw).kind, 'pawscript');
});

test('howOf: tracked = equal to a run point, imported = equal to the reference copy, modifiers = live kinds; unknown shares left out', () => {
  const base = [{ at: 0, pos: 10 }, { at: 100, pos: 50 }, { at: 200, pos: 90 }, { at: 300, pos: 20 }];
  const ghosts = [
    { id: 'r1', script: [{ at: 0, pos: 10 }, { at: 100, pos: 50 }], source: { kind: 'tracker' } },
    { id: 'ref', script: [{ at: 200, pos: 90 }, { at: 100, pos: 50 }], source: { kind: 'reference' } },
    { id: 'roll', axis: 'roll', script: [{ at: 300, pos: 20 }], source: { kind: 'axes' } },
  ];
  assert.deepEqual(howOf({ base, ghosts, fx: [{ kind: 'spurt' }, { kind: 'spurt' }, { kind: 'throbbing', muted: true }] }), { tracked: 0.5, imported: 0.25, modifiers: ['spurt'] });
  assert.deepEqual(howOf({ base, ghosts: [] }), {});
  assert.deepEqual(howOf({ base, ghosts, axis: 'roll' }), { tracked: 0.25 });
});

test('saveItems / exportItems stamp every axis file when given prov; without it nothing changes', () => {
  const doc = { axes: { stroke: acts, roll: [{ at: 0, pos: 50 }, { at: 400, pos: 60 }] }, bookmarks: [], files: {} };
  const plain = L.saveItems(doc, 'C:/v/clip.mp4');
  assert.ok(plain.items.every((it) => !it.raw.metadata?.pawscript));
  const prov = { project: 'clip.pawproj', how: { stroke: { tracked: 1 } }, now: NOW, version: '9.9' };
  const s = L.saveItems({ ...doc, prov }, 'C:/v/clip.mp4');
  assert.deepEqual(s.items.map((it) => it.raw.metadata.pawscript.project), ['clip.pawproj', 'clip.pawproj']);
  assert.deepEqual(s.items[0].raw.metadata.pawscript.how, { tracked: 1 });
  assert.equal(s.items[1].raw.metadata.pawscript.how, undefined);
  assert.equal(JSON.parse(s.items[0].text).metadata.pawscript.version, '9.9');
  const e = L.exportItems({ ...doc, prov }, { axes: ['stroke', 'roll'], base: 'C:/v/clip.mp4', preset: BUILTIN_PRESETS[0] });
  assert.ok(e.every((it) => readProvenance(it.raw).kind === 'pawscript'));
});

test('chapters (owner 2026-12-14): a file Pawscript wrote before loses them on every later write (stamp, a save, a publish); another tool\'s file keeps its own', () => {
  const chapters = [{ name: 'Climax', startTime: '00:00:00.000', endTime: '00:00:01.000' }, { name: 'After', startTime: '00:00:01.000', endTime: '00:00:02.000' }];
  const doc = { axes: { stroke: acts }, bookmarks: [], files: {} };
  const ours = JSON.parse(L.saveItems({ ...doc, prov: { project: 'clip.pawproj', now: NOW } }, 'C:/v/clip.mp4').items[0].text);   // a file we wrote ...
  const old = { ...ours, metadata: { ...ours.metadata, chapters } };                                                              // ... with chapters in it
  const files = { stroke: { path: 'C:/v/clip.funscript', raw: old, meta: {}, script: acts } };
  for (const publish of [null, { version: 2, commit: 'c' }]) {
    const out = stamp(old, { project: 'clip.pawproj', now: NOW, publish }).metadata;
    assert.equal('chapters' in out, false, `stamp, publish ${publish ? 'yes' : 'no'}`);
    assert.equal(out.pawscript.app, 'Pawscript');
  }
  const saved = L.saveItems({ ...doc, files, prov: { project: 'clip.pawproj', now: NOW } }, 'C:/v/clip.mp4').items[0];
  assert.equal('chapters' in saved.raw.metadata, false, 'saveItems');
  assert.equal(JSON.parse(saved.text).metadata.chapters, undefined, 'the text written');
  // another tool's file, and a file of ours with no chapters: untouched
  const foreign = { version: '1.0', actions: acts, metadata: { creator: 'x', creator_software: 'OtherTool', chapters } };
  assert.deepEqual(stamp(foreign, { project: 'clip.pawproj', now: NOW }).metadata.chapters, chapters);
  assert.deepEqual(L.saveItems({ ...doc, files: { stroke: { path: 'C:/v/clip.funscript', raw: foreign, meta: {}, script: acts } }, prov: { project: 'clip.pawproj', now: NOW } }, 'C:/v/clip.mp4').items[0].raw.metadata.chapters, chapters, 'saveItems on a foreign file');
  // ... and keeps them on the second write too: after the first one it carries a pawscript block, whose `from` names the other tool
  const once = stamp(foreign, { project: 'clip.pawproj', now: NOW });
  assert.ok(once.metadata.pawscript.from, 'the first write records where it came from');
  assert.deepEqual(stamp({ ...once, actions: [...acts, { at: 9000, pos: 50 }] }, { project: 'clip.pawproj', now: NOW }).metadata.chapters, chapters, 'a foreign file written twice keeps its chapters');
  assert.equal(stamp(ours, { project: 'clip.pawproj', now: NOW }), ours, 'nothing to drop: the same object back, as before');
});

// paw-myi2: the per-section log
test('sectionsOf: a live tracked shot under a modifier, a baked hand shot, an imported shot, a hand shot; joins at the cuts', () => {
  // shots [0, 1000) [1000, 2000) [2000, 3000) [3000, 4000); cuts at 1000, 2000, 3000
  const scenes = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }, { start_ms: 2000, end_ms: 3000 }, { start_ms: 3000, end_ms: 4000 }];
  const runPts = [{ at: 0, pos: 10 }, { at: 300, pos: 90 }, { at: 600, pos: 10 }, { at: 900, pos: 90 }];
  const refPts = [{ at: 2000, pos: 20 }, { at: 2400, pos: 80 }, { at: 2800, pos: 20 }];
  const ghosts = [
    { id: 'run1', script: runPts, source: { kind: 'tracker', tracker: 'tapnext', runId: 'run1', range: { t0: 0, t1: 1000 }, params: { points: 1024, video: 'C:/Users/x/v.mp4', roi: [{ at: 1, pos: 2 }] }, keep: { big: [1, 2, 3] } } },
    { id: 'ref', script: refPts, source: { kind: 'reference', path: 'C:/Users/x/v.funscript', axis: 'stroke' } },
  ];
  const hand = [{ at: 1100, pos: 5 }, { at: 1500, pos: 95 }, { at: 1900, pos: 5 }];
  const genPts = [{ at: 3000, pos: 50 }, { at: 3500, pos: 0 }, { at: 3999, pos: 50 }];
  const base = [...hand, ...refPts, ...genPts];   // shot 1 is live (no baked points there)
  const live = { script: [...runPts, ...base], spans: [{ t0: 0, t1: 1000, kind: 'run', id: 'run1', name: '#1', shot: 0 }] };
  const fx = [
    { id: 'm1', kind: 'shape', t0: 100, t1: 800, params: { lo: 5, hi: 95 } },
    { id: 'm2', kind: 'spurt', t0: 1200, t1: 1200, muted: true },
    { id: 'm3', kind: 'patch', t0: 1100, t1: 1300, params: { pts: [{ at: 1200, pos: 50 }], a0: 5, a1: 40 } },
  ];
  const joins = joinsOf(scenes, { at: { 2000: { type: 'hold' } } });
  const { sections, runs } = sectionsOf({ axis: 'stroke', base, live, ghosts, scenes, fx, joins, signalOf: (id, t) => (id === 'run1' && t < 1000 ? 'fused' : null) });
  const dflt = joins.find((j) => j.at === 1000).params;
  assert.deepEqual(sections, [
    { t0: 0, t1: 1000, state: 'live', source: { kind: 'tracker', run: 'run1', signal: 'fused' }, mods: [{ kind: 'shape', id: 'm1', t0: 100, t1: 800, params: { lo: 5, hi: 95 } }] },
    { t0: 1000, t1: 2000, state: 'baked', source: { kind: 'hand' }, mods: [{ kind: 'patch', id: 'm3', t0: 1100, t1: 1300, params: { a0: 5, a1: 40 } }], join: dflt },
    { t0: 2000, t1: 3000, state: 'baked', source: { kind: 'imported' }, join: { ...dflt, type: 'hold' } },
    { t0: 3000, t1: 4000, state: 'baked', source: { kind: 'hand' }, join: dflt },
  ]);
  // the run's settings once: no paths, no point lists, nothing of its kept channels
  assert.deepEqual(runs, { run1: { tracker: 'tapnext', params: { points: 1024 } } });
  // other axes: no modifiers, no joins (they act on the stroke only)
  const roll = sectionsOf({ axis: 'roll', base: [{ at: 0, pos: 50 }, { at: 500, pos: 60 }], scenes, fx, joins });
  assert.deepEqual(roll.sections, [{ t0: 0, t1: 1000, state: 'baked', source: { kind: 'hand' } }]);   // the shot it is in
  // no shots: the points' own extent
  assert.deepEqual(sectionsOf({ axis: 'roll', base: [{ at: 40, pos: 50 }, { at: 500, pos: 60 }] }).sections, [{ t0: 40, t1: 501, state: 'baked', source: { kind: 'hand' } }]);
});

test('sectionsOf: adjacent sections that say the same are merged, never across a join; a baked run shot names its run', () => {
  const scenes = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }];
  const pts = [{ at: 0, pos: 0 }, { at: 500, pos: 100 }, { at: 1500, pos: 0 }, { at: 1999, pos: 100 }];
  const ghosts = [{ id: 'run2', script: pts, source: { kind: 'tracker', tracker: 'flow', params: {} } }];
  const off = sectionsOf({ base: pts, ghosts, scenes, joins: joinsOf(scenes, { off: true }) });
  assert.deepEqual(off.sections, [{ t0: 0, t1: 2000, state: 'baked', source: { kind: 'tracker', run: 'run2' } }]);
  assert.deepEqual(off.runs, { run2: { tracker: 'flow' } });
  const on = sectionsOf({ base: pts, ghosts, scenes, joins: joinsOf(scenes) });
  assert.equal(on.sections.length, 2);
  assert.equal(on.sections[1].join.type, 'crossfade');
});

test('the log in the file: sections + runs after the old fields; an imported section names its tool / creator; same actions keep the block', () => {
  const log = { sections: [{ t0: 0, t1: 1001, state: 'baked', source: { kind: 'imported' } }], runs: {} };
  const ofs = { version: '1.0', actions: acts, metadata: { creator: 'Someone', creator_software: 'OpenFunscripter', creator_software_version: '3.2' } };
  const raw = stamp(ofs, { project: 'p.pawproj', how: { imported: 1 }, log, now: NOW });
  const p = raw.metadata.pawscript;
  assert.deepEqual(Object.keys(p), ['app', 'version', 'written', 'project', 'how', 'hash', 'from', 'sections']);
  assert.deepEqual(p.sections[0].source, { kind: 'imported', tool: 'OpenFunscripter', version: '3.2', creator: 'Someone' });
  assert.equal(p.runs, undefined, 'no empty runs table');
  assert.ok(!JSON.stringify(raw).includes('ai-generated'));
  assert.equal(readProvenance(raw).kind, 'pawscript');
  // same actions, another log (a Bake: live -> baked): the block is kept as it was, so the write is skipped
  const later = { sections: [{ t0: 0, t1: 1001, state: 'live', source: { kind: 'tracker', run: 'run1' } }], runs: { run1: { tracker: 't' } } };
  assert.equal(stamp(raw, { project: 'p.pawproj', log: later, now: new Date() }), raw);
  // a Publish writes it anew
  assert.deepEqual(stamp(raw, { project: 'p.pawproj', log: later, publish: { version: 1 }, now: NOW }).metadata.pawscript.runs, { run1: { tracker: 't' } });
});

test('provOf (what Save / Export / Publish / pack stamp): the app\'s live spans, signal pick and joins reach the stroke file', () => {
  const scenes = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }];
  const runPts = [{ at: 0, pos: 10 }, { at: 500, pos: 90 }, { at: 999, pos: 10 }];
  const baked = [{ at: 1000, pos: 20 }, { at: 1500, pos: 80 }, { at: 1999, pos: 20 }];
  const app = {
    doc: { axes: { stroke: baked }, ghosts: [{ id: 'run1', script: runPts, source: { kind: 'tracker', tracker: 'flow', params: { size: 160 } } }], shots: scenes, fx: [], plan: [], finish: {} },
    liveOf: (a) => (a === 'stroke' ? { script: [...runPts, ...baked], spans: [{ t0: 0, t1: 1000, kind: 'run', id: 'run1', name: '#1', shot: 0 }] } : null),
    runSource: () => 'proj_cam',
  };
  const prov = provOf(app, 'clip.pawproj');
  const s = L.saveItems({ axes: { stroke: [...runPts, ...baked] }, bookmarks: [], files: {}, prov: { ...prov, now: NOW } }, 'C:/v/clip.mp4');
  const p = s.items[0].raw.metadata.pawscript;
  assert.deepEqual(p.how, { tracked: 0.5 });
  assert.deepEqual(p.sections.map((x) => [x.t0, x.t1, x.state, x.source.kind, x.source.signal ?? null, x.join?.type ?? null]), [[0, 1000, 'live', 'tracker', 'proj_cam', null], [1000, 2000, 'baked', 'hand', null, 'crossfade']]);
  assert.deepEqual(p.runs, { run1: { tracker: 'flow', params: { size: 160 } } });
  assert.ok(!s.items[0].text.includes('C:/'), 'no paths in the file');
});

test('saveItems: each axis file carries its own axis log', () => {
  const doc = { axes: { stroke: acts, roll: [{ at: 0, pos: 50 }, { at: 400, pos: 60 }] }, bookmarks: [], files: {} };
  const s1 = { sections: [{ t0: 0, t1: 1001, state: 'baked', source: { kind: 'hand' } }], runs: {} };
  const s = L.saveItems({ ...doc, prov: { project: 'clip.pawproj', how: {}, log: { stroke: s1 }, now: NOW } }, 'C:/v/clip.mp4');
  assert.deepEqual(s.items[0].raw.metadata.pawscript.sections, s1.sections);
  assert.equal(s.items[1].raw.metadata.pawscript.sections, undefined);
});
