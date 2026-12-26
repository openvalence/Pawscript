// The interface says the glossary's words (docs/copy.md), never the code's: a channel id, a setting's value, a parameter key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SCHEMA } from '../src/app/settings.svelte.js';
import { anchorsText, anchorLine, sectionText } from '../src/lib/anchors.js';
import { SHAPE_NAMES } from '../src/lib/stroke-shape.js';

const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const code = (f) => src(f).split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*|<!--)/.test(l)).map((l) => l.replace(/<!--.*?-->/g, '').replace(/(?<![:'"`])\/\/ .*$/, '')).join('\n');

test('a shot is never a take, a setting never "params", no parameter key in a title', () => {
  const bad = [];
  for (const f of execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' }).split('\n').filter((x) => /\.(js|svelte)$/.test(x) && !/\/_|lib\/(graph|valence)|fixlog/.test(x)))
    for (const m of code(f.slice(4)).matchAll(/\b(this|other|empty|an? empty|Fill) takes?\b|covers \$\{[^}]*\} take|(one set of|its|the) params\b(?=[^\n]{0,30}['"`)])|loop_fold auto/g)) bad.push(`${f}: ${m[0]}`);
  assert.deepEqual(bad, []);
});

test('the cog menu names the cuts as Settings does', () => {
  const names = SCHEMA['tracking.scenes'].choices.map((c) => c[1]);
  assert.deepEqual(names, ['Timeline', 'Detect', 'None']);
  const menu = src('features/tracking/TrackMenu.svelte');
  assert.deepEqual([...menu.slice(menu.indexOf('CUTS_OPTIONS = ['), menu.indexOf('];')).matchAll(/label: '([^']*)'/g)].map((m) => m[1]), names);
});

test('paw-x9ge4: no setting calls a modifier or a hand edit an effect, and the guide names the one for hand edits as Settings does', () => {
  const bad = Object.entries(SCHEMA).filter(([, d]) => !d.internal && /\beffects?\b/i.test(`${d.label} ${d.doc} ${(d.choices || []).flat().join(' ')}`)).map(([k, d]) => `${k}: ${d.label}. ${d.doc}`);
  assert.deepEqual(bad, []);
  const name = SCHEMA['edit.asModifiers'].label;
  for (const f of ['editing', 'settings']) assert.ok(readFileSync(new URL(`../docs/guide/${f}.md`, import.meta.url), 'utf8').includes(`**${name}**`), f);
});

test('Adjust says what an anchor did in plain words', () => {
  const a = { rms: { after: 3, before: 21 }, sections: [{ t0: 0, t1: 4000, n: 2, use: ['Penis ↔ hand'], shift: 2, flipped: true }, { t0: 4000, t1: 9000, n: 1, unchanged: true }], list: [] };
  a.list = [{ ms: 100, pos: 0, reads: 4, before: 31, moved: 2, section: 0 }];
  assert.equal(anchorsText(a), '1 of 2 sections changed. The stroke misses your anchors by 3 on average, 21 without them');
  assert.equal(anchorsText({ ...a, rms: { after: 5, before: 5 }, sections: [a.sections[1]], marks: { why: 'Depth scale: unchanged, the anchors fit it' } }), 'No section changed. The stroke misses your anchors by 5 on average. Depth scale: unchanged, the anchors fit it');
  assert.equal(anchorLine(a.list[0]), 'fully in: the stroke is at 4 here, 31 without anchors; its turn moved 2 frames earlier');
  assert.equal(sectionText(a.sections[0]), '0.0 s–4.0 s (2 anchors): follows Penis ↔ hand, turned over, because the automatic mix missed these frames; shifted 2 frames earlier');
  assert.equal(sectionText(a.sections[1]), '4.0 s–9.0 s (1 anchor): unchanged, the automatic mix already fits');
  assert.equal(SHAPE_NAMES.render, 'Device curve');
  const panel = code('features/tracking/FusionPanel.svelte');
  assert.doesNotMatch(panel, /· conf \{/);
});

describeApp();
function describeApp() {
  let server;
  before(async () => { server = await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); });
  after(() => server?.close());
  test('What it plays lists a run\'s signals in words, never channel ids', async () => {
    const P = await server.ssrLoadModule('/src/features/tracking/run-pickers.js');
    const ch = { t: [0, 1000, 2000], v: [0.1, 0.2, 0.3] };
    const run = { id: 'r', range: { start: 0, end: 2000 }, scenes: [{ start_ms: 0, end_ms: 2000 }], notes: [], channels: { primary: ch, proj_cam: ch, sem_c1_penis_proj: ch, sem_c1_penis_rel: ch, sem_c1_penis_n: ch } };
    const tr = { scenes: [{ start_ms: 0, end_ms: 2000 }] };
    const rows = P.signalRows(tr, run, 0, 'sem_c1_penis_rel');
    assert.ok(rows.length >= 3 && rows.some((r) => r.c === 'sem_c1_penis_rel'), 'the one that plays is always listed');
    for (const r of rows) assert.doesNotMatch(r.label, /_|\bproj\b|\bsem\b|^primary/, r.label);
  });
}

test('the words on the modifier card\'s curves and numbers and on the lane\'s handles are ones a new user knows', async () => {
  const { curveModel, markerModel } = await import('../src/features/timeline/fx-edit.js');
  const { FX_KINDS, FX_KIND_IDS, fxParams, fxSchema } = await import('../src/lib/fx.js');
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  const { default: LOOKS } = await import('../src/lib/fx-looks-table.js');
  const NOT = /\b(dub|lub-dub|dwell|velocity|half-swing|the trace|decays?|jitter|period|ease|prominence)\b/i, said = [];
  const base = Array.from({ length: 21 }, (_, k) => ({ at: k * 500, pos: k % 2 ? 90 : 10 }));
  for (const kind of FX_KIND_IDS) for (const params of [{}, { mode: 'single' }, { mode: 'unknot' }, { double: 0.5, from: 20, to: 60, dwellTop: 0.2 }]) {
    if (params.mode && kind !== 'knotting') continue;
    const e = { id: 'e', kind, t0: 1000, t1: FX_KINDS[kind].point ? 1000 : 9000, params }, p = fxParams(e);
    said.push(...curveModel(kind, p).handles.flatMap((h) => [h.label, h.text]), ...handlesOf(e, p, { base }).map((h) => h.label));
    said.push(FX_KINDS[kind].label, FX_KINDS[kind].tip, ...fxSchema(kind).map((s) => s.label), ...Object.values(FX_KINDS[kind].drive ?? {}));
  }
  said.push(...markerModel(fxParams({ kind: 'orgasm' }), 0.8).handles.flatMap((h) => [h.label, h.text]), ...LOOKS.flatMap((l) => [l.name, l.tip]));
  assert.deepEqual([...new Set(said.filter((x) => NOT.test(x ?? '')))], []);
});
