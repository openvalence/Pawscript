// The labeling painter, taxonomy v3: Alt = the secondary brush of the group under it (Alt+Shift erases, Ctrl forces, the magnet as the
// brush), stand-alone secondaries named with A, a group forced over another character's part, older label sets view-only, Sort next
// 100 and the duos toggle, the mouse's back / forward buttons. Generated stand-in images only (never decoded).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, mkdtempSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.js') && readFileSync(fileURLToPath(url), 'utf8').includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: readFileSync(fileURLToPath(url), 'utf8').replace(/import\.meta\.glob\([^)]*\)/g, '({})') };
    return next(url, ctx);
  },
});
const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');
const { sectionOf } = await import('../src/features/tracking/groups.js');
const { nextWorth, scanCount, scanText, scanRunning, slotText, tagWait, SORT_AHEAD } = await import('../src/features/labeling/duos.js');
const { groupsFor } = await import('../src/features/tracking/groups.svelte.js');
const labelingCmds = (await import('../src/features/labeling/commands.js')).default;
const { MOUSE_NAV } = await import('../src/features/labeling/commands.js');

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});
async function workspace(registry = null) {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'painter-v3-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (const n of ['a.png', 'b.png', 'c.png']) writeFileSync(join(imgs, n), 'not decoded');
  if (registry) { mkdirSync(join(data, 'seeder'), { recursive: true }); writeFileSync(join(data, 'seeder', 'datasets.json'), JSON.stringify(registry)); }
  const be = { ...fsBackend(), async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p };
  const vals = { 'labeling.shuffle': false }, toasts = [], ran = [];
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { shots: [] }, labeling: null, mode: 'edit',
    commands: { keysFor: () => [], setGate() {}, run: (id) => ran.push(id) }, toast: (m) => toasts.push(m), player: { pause() {}, timeMs: 0 } };
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  return { ws, G: ws.G, data, toasts, ran, real };
}
const line = (G, x0, x1, y, erase = false, force = false) => { if (!G.begin(x0, y, erase, 1, force)) return false; for (let i = 1; i <= 12; i++) G.move(x0 + ((x1 - x0) * i) / 12, y); G.end(); return true; };
const at = (G, a, nx, ny) => a[Math.floor(ny * G.size.h) * G.size.w + Math.floor(nx * G.size.w)];

test('Alt held: the secondary of the group under the brush (torso: stomach bulge, penis: knot); Alt+Shift erases it; no owner: nothing', async () => {
  const { ws, G } = await workspace();
  G.setRadius?.(0.04);
  G.pickPart('torso'); assert.ok(line(G, 0.2, 0.5, 0.5)); G.disarm();
  G.pickPart('penis'); assert.ok(line(G, 0.6, 0.8, 0.3)); G.disarm();
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_torso', 'c1_penis']);
  G.innerHeld = true;
  assert.ok(G.innerBrush, 'Alt held in the painter is the secondary brush');
  assert.ok(line(G, 0.3, 0.4, 0.5), 'on the torso');
  assert.equal(G.draft, null);
  assert.ok(line(G, 0.65, 0.7, 0.3), 'on the penis');
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_torso', 'c1_penis'], 'never a group of its own');
  assert.ok(at(G, sectionOf(ws.groups[0], G.size), 0.35, 0.5) >= 0.5 && ws.groups[0].stomachbulge, 'the torso\'s stomach bulge');
  assert.ok(at(G, sectionOf(ws.groups[1], G.size), 0.67, 0.3) >= 0.5 && ws.groups[1].knot, 'the penis\' knot');
  assert.ok(line(G, 0.3, 0.4, 0.5, true), 'Alt+Shift');
  assert.ok(!sectionOf(ws.groups[0], G.size) || at(G, sectionOf(ws.groups[0], G.size), 0.35, 0.5) < 0.5, 'erased');
  assert.ok(at(G, G.maskFor(ws.groups[0]).a, 0.35, 0.5) >= 0.5, 'the torso itself untouched');
  G.active = -1;
  assert.equal(G.begin(0.95, 0.95, false), false, 'no group under it and none selected: nothing');
  G.innerHeld = false; assert.ok(!G.innerBrush, 'released: the brush again');
  await ws.leave();
});

test('the secondary brush has the brush\'s magnet and force: its draft snaps as the brush does, Ctrl forces it', async () => {
  const { G } = await workspace();
  G.pickPart('head'); assert.ok(line(G, 0.2, 0.4, 0.4)); G.disarm();
  G.innerHeld = true;
  assert.ok(G.begin(0.3, 0.4, false, 1, true, false));
  assert.equal(G.draft.snap, G.snap, 'the magnet setting, as the brush'); assert.equal(G.draft.over, true, 'Ctrl: force');
  G.end();
  assert.ok(G.begin(0.3, 0.4, false, 1, false, true)); assert.equal(G.draft.snap, !G.snap, 'the flip, as the brush'); G.end();
});

test('a group forced (Ctrl) over another character\'s part takes the overlap and cuts the torso back in the same undo step (one owner per pixel)', async () => {
  const { ws, G } = await workspace();
  G.pickPart('torso'); assert.ok(line(G, 0.2, 0.6, 0.5)); G.disarm();
  const torso0 = G.maskFor(ws.groups[0]).a.slice();
  G.setWho('c2'); G.pickPart('penis');
  assert.ok(line(G, 0.3, 0.5, 0.5, false, true), 'Ctrl: a new group over the torso');
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_torso', 'c2_penis']);
  const t = G.maskFor(ws.groups[0]).a, p = G.maskFor(ws.groups[1]).a;
  assert.ok(at(G, p, 0.4, 0.5) >= 0.5 && at(G, t, 0.4, 0.5) < 0.5, 'the penis owns the overlap');
  ws.undo();
  assert.deepEqual([...G.maskFor(ws.groups[0]).a], [...torso0], 'one undo: the torso whole again');
  await ws.leave();
});

test('stand-alone secondaries: A names a group knot / tongue / stomach bulge; saved and read back as they are; fusion gives a lone knot a row', async () => {
  const { ws, G, data } = await workspace();
  for (const [part, x] of [['knot', 0.2], ['tongue', 0.5], ['stomachbulge', 0.8]]) {
    assert.ok(line(G, x - 0.05, x + 0.05, 0.5));
    G.assign(ws.groups.length - 1, { who: 'c1', part });
  }
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_knot', 'c1_tongue', 'c1_stomachbulge']);
  await ws.next(); await ws.prev();
  assert.deepEqual(ws.groups.map((g) => [g.name, g.part]), [['c1_knot', 'knot'], ['c1_tongue', 'tongue'], ['c1_stomachbulge', 'stomachbulge']], 'read back as groups of their own');
  const file = readdirSync(join(data, 'seeder', 'datasets', 'v3', 'labels'))[0], saved = JSON.parse(readFileSync(join(data, 'seeder', 'datasets', 'v3', 'labels', file), 'utf8'));
  assert.equal(saved.taxonomy, 3); assert.equal(saved.groups.length, 3);
  await ws.leave();
  // fusion: a lone knot is a part like any (role measure: its own row, weight 0, present / position / area channels as tracked)
  const { fuseScene, forwardOf } = await import('../src/lib/fusion.js');
  const { channelOf } = await import('../src/lib/runs.js');
  const T = Array.from({ length: 300 }, (_, i) => Math.round((i * 1000) / 30)), ch = {}, s = (ms) => Math.sin((2 * Math.PI * ms) / 1000);
  for (const [n, y0, a] of [['c2_knot', 0.5, 0.02], ['c1_torso', 0.4, -0.02]]) { ch[`sem_${n}_x`] = channelOf(T.map((ms) => [ms, 0.5])); ch[`sem_${n}_y`] = channelOf(T.map((ms) => [ms, y0 + a * s(ms)])); }
  const run = { id: 'r', channels: ch, samples: { t: Float64Array.from(T), v: new Float64Array(T.length) }, points0: { at: Float64Array.from(T), pos: new Float64Array(T.length) }, taxonomy: 3 };
  const rows = forwardOf(fuseScene(run, T.map((_, i) => i), { aspect: 16 / 9 }))?.A.rows || [];
  const knot = rows.find((r) => r.single === 'c2_knot');
  assert.ok(knot, 'its own row'); assert.equal(knot.prior, 0, 'a measure part: no stroke say on its own');
});

const OLD = { version: 1, active: 'v2', datasets: [{ id: 'v2', name: 'v2', projects: false }] };
test('entering with an older set remembered opens v3 (made when missing), once; an older set opened later stays', async () => {
  const a = await workspace(OLD);
  assert.equal(a.ws.ds.active.id, 'v3', 'v3 made'); assert.ok(!a.ws.readOnly); assert.equal(a.ws.entryNote, 'v3 opened; older sets view-only');
  assert.deepEqual(a.ws.ds.reg.datasets.map((d) => d.id), ['v2', 'v3'], 'the older set stays in the picker');
  assert.equal(slotText({ readOnly: false, scan: null, note: a.ws.entryNote }), 'v3 opened; older sets view-only');
  assert.ok(await a.ws.switchDataset('v2'), 'the owner opens it on purpose'); assert.ok(a.ws.readOnly); assert.equal(a.ws.entryNote, '');
  await a.ws.leave();
  const b = await workspace({ version: 1, active: 'v2', datasets: [{ id: 'v2', name: 'v2', projects: false }, { id: 'v3', name: 'v3', projects: false, taxonomy: 3 }] });
  assert.equal(b.ws.ds.active.id, 'v3', 'the existing v3 is picked, none made'); assert.equal(b.ws.ds.reg.datasets.length, 2);
  await b.ws.leave();
  const c = await workspace(); assert.equal(c.ws.entryNote, '', 'already v3: no note'); await c.ws.leave();
});

test('in a view-only set every action that cannot work is off with a reason; Label in v3 is on', async () => {
  const { ws, real } = await workspace(OLD);
  await ws.switchDataset('v2'); assert.ok(ws.readOnly);
  real.labeling = ws;
  const { guard, whyOf, Registry } = await import('../src/app/commands.js');
  assert.ok(guard && whyOf);
  const off = ['labeling.sortNext', 'labeling.duos', 'labeling.doneNext', 'labeling.done', 'labeling.none', 'labeling.complete', 'labeling.train', 'labeling.sameParts', 'labeling.startFrom', 'labeling.suggest'];
  for (const id of off) {
    const c = labelingCmds.find((x) => x.id === id);
    assert.ok(!c.when(real), id + ' is off');
    assert.equal(String(c.when.why && (typeof c.when.why === 'function' ? c.when.why(real) : c.when.why)), 'Older set: label in v3', id + ' says what to do');
  }
  assert.ok(Registry, 'registry exists');
  assert.ok(labelingCmds.find((c) => c.id === 'labeling.useV3').when(real), 'Label in v3 is on');
  const toasts = real.toasts || [];
  assert.equal(toasts.length, 0); ws.viewOnly();
  assert.equal(await ws.useV3(), 'v3'); assert.ok(labelingCmds.find((c) => c.id === 'labeling.sortNext').when(real), 'and Sort is on again in v3');
  await ws.leave();
});

test('scan state counts failures apart; the slot shows a running scan before the layer text; failures toast once', async () => {
  const im = (k) => ({ key: k }), images = ['a', 'b', 'c', 'd', 'e'].map(im), g = new Map([['b', { count: 'duo', pen: false }]]);
  const s = scanCount(images, 0, 4, g, new Set(['c']));
  assert.deepEqual(s, { done: 1, failed: 1, total: 4, worth: 1 }); assert.ok(scanRunning(s));
  assert.equal(scanText(s), 'scanning 1 / 4 · 1 failed');
  assert.equal(scanText({ done: 3, failed: 1, total: 4, worth: 2 }), '2 to paint in the next 4 · 1 failed');
  assert.equal(scanText({ done: 0, failed: 0, total: 100, worth: 0 }), 'scanning 0 / 100');
  const run = { done: 3, failed: 0, total: 100, worth: 0 }, fin = { done: 100, failed: 0, total: 100, worth: 12 };
  assert.equal(slotText({ scan: run, heat: 'heat text' }), 'scanning 3 / 100', 'the scan wins over the layer text');
  assert.equal(slotText({ scan: fin, heat: 'heat text', cover: 'cover' }), 'cover', 'a finished scan gives way');
  assert.equal(slotText({ scan: fin }), '12 to paint in the next 100');
  assert.equal(slotText({ readOnly: true, name: 'v2', scan: run }), 'v2: view-only, older parts');
  const { ws, toasts } = await workspace();
  ws.tagJob = async () => ({ error: 'bad model' + String.fromCharCode(10) + 'stack' });
  ws.sortNext();
  assert.equal(scanText(ws.scanState), 'scanning 0 / 2', 'at once, before the tagger answers');
  for (let i = 0; i < 40 && scanRunning(ws.scanState); i++) await new Promise((r) => setTimeout(r, 60));
  assert.equal(scanText(ws.scanState), '0 to paint in the next 2 · 2 failed');
  assert.deepEqual(toasts.filter((m) => /Tagger failed/.test(m)), ['Tagger failed: bad model'], 'the first failure, once');
  await ws.leave();
});

test('what a stalled scan waits for: the same inputs as mayTag, one fragment, in the slot', async () => {
  const ok = { ready: true, trackerBusy: false, painting: false, listing: false, empty: false };
  assert.equal(tagWait(ok), '');
  assert.equal(tagWait({ ...ok, ready: false }), 'picture loading');
  assert.equal(tagWait({ ...ok, trackerBusy: true }), 'tracker busy');
  assert.equal(tagWait({ ...ok, painting: true }), 'painting');
  assert.equal(tagWait({ ...ok, listing: true }), '', 'listing alone does not stop tagging');
  assert.equal(tagWait({ ...ok, listing: true, empty: true }), 'listing folder');
  const run = { done: 3, failed: 0, total: 100, worth: 0 };
  assert.equal(slotText({ scan: run, wait: 'tracker busy' }), 'waiting: tracker busy');
  assert.equal(slotText({ scan: { ...run, done: 100 }, wait: 'tracker busy' }), '0 to paint in the next 100', 'a finished scan waits for nothing');
});

test('tagging gets its turn with the cards pane on: a heat request ending hands the tracker back to the tagger', async () => {
  const { ws, real } = await workspace();
  ws.heatJob = async () => ({ result: { heat: { parts: {}, tags: {} } } });
  const tr = groupsFor(real).tr; tr.busy = 'seed';
  ws.setCards(true);
  ws.tagJob = async () => { tr.busy = 'tag'; await new Promise((r) => setTimeout(r, 5)); tr.busy = ''; return { result: { scores: { duo: 0.9 } } }; };
  ws.sortNext();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(ws.tagWait, 'tracker busy', 'the slot says why nothing moves'); assert.equal(scanText(ws.scanState), 'scanning 0 / 2');
  tr.busy = '';
  ws.setLayers(true);   // a heat request, then its end schedules the tagger at once
  for (let i = 0; i < 60 && scanRunning(ws.scanState); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(scanText(ws.scanState), '2 to paint in the next 2');
  await ws.leave();
});

test('act chips: a tagger guess shows with its score, click applies, again un-applies; stored with the label; logged like a card guess', async () => {
  const { actGuesses, ACT_CHIPS, ACT_TAG_NAMES } = await import('../src/features/timeline/acts.js');
  assert.deepEqual(actGuesses({ fellatio: 0.8, handjob: 0.3, anal_fingering: 0.2, sex: 0.9, dildo_insertion: 0.1 }),
    { anal: { value: 'present', score: 0.2, by: 'picture-tag' }, oral: { value: 'present', score: 0.8, by: 'picture-tag' }, penetration: { value: 'present', score: 0.8, by: 'picture-tag' },
      fingering: { value: 'present', score: 0.2, by: 'picture-tag' }, handjob: { value: 'present', score: 0.3, by: 'picture-tag' } });
  const wh = actGuesses({ vaginal_penetration: 0.7, anal_penetration: 0.6, oral_penetration: 0.5, cloacal_penetration: 0.4, docking: 0.3, rimming: 0.9 });
  assert.deepEqual(Object.fromEntries(Object.entries(wh).map(([k, v]) => [k, v.score])), { anal: 0.9, vaginal: 0.7, oral: 0.5, slit: 0.4, sheath: 0.3, penetration: 0.7, licking: 0.9 }, 'where mapping');
  assert.ok(ACT_CHIPS.some((a) => a.id === 'penetration') && ACT_TAG_NAMES.includes('fellatio') && ACT_TAG_NAMES.includes('anal_fingering') && !ACT_TAG_NAMES.some((n) => n.includes('*')));
  const { ws, data, real } = await workspace();
  const rec = []; real.fixes = { cardRecord: (r) => rec.push(r) };
  ws.setCards(true);
  ws.heatJob = async () => ({ result: { heat: { parts: {}, tags: {}, card_scores: { fellatio: 0.8, handjob: 0.3 } } } });
  for (let i = 0; i < 40 && !ws.actGuessesNow.penetration; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(ws.actGuessesNow.penetration.score, 0.8, 'the guess is shown');
  assert.deepEqual(ws.pic.act, {}, 'and not applied');
  ws.noteGuesses();
  ws.pic.toggleAct('penetration'); assert.deepEqual(ws.pic.act.tags, ['penetration'], 'click applies');
  ws.pic.toggleAct('grinding'); ws.pic.toggleAct('grinding'); assert.deepEqual(ws.pic.act.tags, ['penetration'], 'again un-applies');
  ws.G.pickPart('torso'); assert.ok(line(ws.G, 0.2, 0.5, 0.5));   // a label is a painted picture (cards and acts ride with it)
  await ws.flush();
  const dir = join(data, 'seeder', 'datasets', 'v3', 'labels'), f = readdirSync(dir)[0];
  assert.deepEqual(JSON.parse(readFileSync(join(dir, f), 'utf8')).roster.act, { tags: ['penetration'] }, 'stored with the label');
  await ws.show(1); await ws.show(0);
  assert.deepEqual(ws.pic.act.tags, ['penetration'], 'and read back');
  const first = rec.filter((r) => r.field === 'act.penetration' || r.field === 'act.handjob');
  assert.deepEqual(first.map((r) => [r.who, r.field, r.by, r.score, r.outcome]).sort(), [['picture', 'act.handjob', 'picture-tag', 0.3, 'untouched'], ['picture', 'act.penetration', 'picture-tag', 0.8, 'accepted']]);
  await ws.leave();
});

test('a picture act carries where, what and a secondary like a region; the first version converts; toggling follows the shot rules', async () => {
  const { normRoster } = await import('../src/features/tracking/roster.svelte.js');
  const { toggleActId, ACT_WHERE } = await import('../src/features/timeline/acts.js');
  assert.deepEqual(ACT_WHERE.map((w) => w.id), ['anal', 'vaginal', 'oral', 'slit', 'sheath', 'penis']);
  assert.deepEqual(normRoster({ acts: ['penetration', 'nope', 'grinding'] }), { v: 1, act: { tags: ['penetration', 'grinding'] } }, 'the old field converts');
  assert.deepEqual(normRoster({ act: { tags: ['vaginal', 'penetration'], secondary: ['oral', 'licking'] } }).act, { tags: ['vaginal', 'penetration'], secondary: ['oral', 'licking'] });
  assert.deepEqual(toggleActId(['vaginal'], 'penetration'), ['vaginal', 'penetration']); assert.deepEqual(toggleActId(['vaginal', 'penetration'], 'vaginal'), ['penetration']);
  const { ws } = await workspace();
  ws.pic.toggleAct('anal'); ws.pic.toggleAct('licking', true); ws.pic.toggleAct('oral', true);
  assert.deepEqual(ws.pic.act, { tags: ['anal'], secondary: ['oral', 'licking'] }, 'the second action is its own list');
  ws.pic.toggleAct('oral', true); assert.deepEqual(ws.pic.act.secondary, ['licking']);
  await ws.leave();
});

test('entering reopens the folder this set used last without asking; gone or none: the picker, with a note', async () => {
  const { ws, real, data } = await workspace(); const imgs = real.settings.get('labeling.folder', '');
  assert.deepEqual(real.settings.get('labeling.folders', {}), { v3: imgs }, 'remembered per dataset');
  await ws.leave();
  let asked = 0; real.backend.openDialog = async () => { asked++; return imgs; };
  const a = new LabelWorkspace(real); real.labeling = null;
  assert.ok(await a.enter()); assert.equal(asked, 0, 'no question'); assert.equal(a.folder, imgs); await a.leave();
  assert.ok(await a.enter(undefined, { pick: true })); assert.equal(asked, 1, 'another folder: the one obvious control asks'); await a.leave();
  real.settings.set('labeling.folders', { v3: join(data, 'gone') }); real.settings.set('labeling.folder', join(data, 'gone'));
  assert.ok(await a.enter()); assert.equal(asked, 2, 'a folder that is gone: the picker'); assert.equal(a.entryNote, 'last folder gone: pick another');
  await a.leave();
  const lcmds = labelingCmds.map((c) => c.id); assert.ok(lcmds.includes('labeling.openFolder') && lcmds.includes('labeling.folder'));
});

test('cards: Top shows above Bottom; each header carries its painting key; ids and keys do not move', async () => {
  const { cardOrder, kindKey, rosterOf, whoName } = await import('../src/features/tracking/groups.js');
  const roster = rosterOf([], ['t3', 'b2', 'y1', 'e1']);
  assert.deepEqual(roster.map(whoName), ['Bottom', 'Bottom 2', 'Top', 'Top 3', 'Toy 1', 'Tentacle 1'], 'the stored roster order stays');
  assert.deepEqual(cardOrder(roster).map(whoName), ['Top', 'Top 3', 'Bottom', 'Bottom 2', 'Toy 1', 'Tentacle 1']);
  assert.deepEqual(['c1', 'c2', 'y1', 'e1'].map(kindKey), [1, 2, 3, 4]);
});

test('the workspace comes back where it was: open flag, folder and picture key; landing waits for the listing; a missing picture lands on its neighbor', async () => {
  const { landOn } = await import('../src/features/labeling/labels.js');
  const ims = ['a', 'c', 'd'].map((key) => ({ key }));
  assert.deepEqual(landOn(ims, 'c', ['a', 'b', 'c', 'd']), { index: 1, exact: true });
  assert.deepEqual(landOn(ims, 'b', ['a', 'b', 'c', 'd']), { index: 1, exact: false }, 'the one after it first');
  assert.deepEqual(landOn(ims, 'z', []), { index: 0, exact: false }); assert.deepEqual(landOn([], 'z', []), { index: -1, exact: false });
  const { ws, real } = await workspace();
  assert.equal(real.settings.get('labeling.open', false), true);
  await ws.show(2); const key = ws.current.key;
  assert.equal(real.settings.get('labeling.key', ''), key, 'the picture key is kept, not its index');
  // a reload: a new workspace over the same settings and disk, the old page gone without leaving
  const ws2 = new LabelWorkspace(real); real.labeling = null;
  const be = real.backend, files = await be.listDir(real.settings.get('labeling.folder', ''));
  be.listDirStream = async (_f, _e, onBatch) => { onBatch(files.slice(0, 1)); await new Promise((r) => setTimeout(r, 60)); onBatch(files.slice(1)); };
  assert.ok(await ws2.restore());
  assert.equal(ws2.current.key, key, 'landed on the picture once the listing had it, not on the first batch'); assert.equal(ws2.images.length, 3);
  await ws2.leave(); assert.equal(real.settings.get('labeling.open', false), false, 'leaving closes it for the next start');
  assert.equal(await ws2.restore(), false, 'closed: nothing to bring back');
  real.settings.set('labeling.open', true); real.settings.set('labeling.key', 'i-not-there'); delete be.listDirStream; real.labeling = null;
  const ws3 = new LabelWorkspace(real); assert.ok(await ws3.restore());
  assert.ok(ws3.current, 'a picture is shown'); assert.match(ws3.entryNote, /nearest/);
  await ws3.leave();
});

test('a reload writes the committed groups of the open picture first (pagehide); a draft stroke is dropped', async () => {
  const handlers = {}; globalThis.addEventListener = (n, f) => { handlers[n] = f; }; globalThis.removeEventListener = (n) => { delete handlers[n]; };
  try {
    const { ws, G, data } = await workspace();
    G.pickPart('torso'); assert.ok(line(G, 0.2, 0.5, 0.5));
    assert.ok(handlers.pagehide, 'the workspace listens');
    handlers.pagehide();   // before the 400 ms save timer
    await new Promise((r) => setTimeout(r, 60));
    const dir = join(data, 'seeder', 'datasets', 'v3', 'labels');
    assert.equal(readdirSync(dir).length, 1, 'the stroke is on disk');
    await ws.leave();
  } finally { delete globalThis.addEventListener; delete globalThis.removeEventListener; }
});

test('labeled gallery: states, newest first, filters; a click goes to the picture by key; another folder is opened first; no folder: said', async () => {
  const { galleryList, galleryState, markOfLabel } = await import('../src/features/labeling/labels.js');
  const marks = new Map([['a', { n: 2, at: 30 }], ['b', { n: 0, none: true, at: 50 }], ['c', { n: 3, complete: true, at: 40 }], ['d', { n: 1, at: 10 }]]);
  assert.deepEqual(['a', 'b', 'c', undefined].map((k) => galleryState(marks.get(k))), ['progress', 'none', 'complete', '']);
  assert.deepEqual(galleryList(new Set(['a', 'b', 'c', 'd', 'e']), marks, new Set(['a'])).map((e) => e.key + ':' + e.state), ['b:none', 'c:complete', 'a:progress', 'd:progress', 'e:'], 'newest edit first, unread last');
  assert.deepEqual(galleryList(new Set(['a', 'b', 'c', 'd']), marks, new Set(), 'progress').map((e) => e.key), ['a', 'd']);
  assert.equal(galleryList(new Set(['a']), marks, new Set(['a']))[0].skipped, true);
  assert.deepEqual(galleryList(new Set(['b']), marks, new Set(), 'complete'), []);
  assert.equal(markOfLabel({ groups: [1, 2], savedAt: 7, image: 'x' }).n, 2);
  const { ws, data, real } = await workspace();
  const imgs2 = join(data, '..', 'images2'); mkdirSync(imgs2); writeFileSync(join(imgs2, 'z.png'), 'other folder');
  await ws.leave(); assert.ok(await ws.enter(imgs2));
  ws.G.pickPart('torso'); assert.ok(line(ws.G, 0.2, 0.5, 0.5)); await ws.flush(); const zKey = ws.current.key;
  await ws.leave(); assert.ok(await ws.enter(join(data, '..', 'images')));
  await ws.loadInfo();
  const list = galleryList(ws.labeled, ws.marks, ws.skipped, 'all');
  assert.deepEqual(list.map((e) => [e.key, e.state, e.n]), [[zKey, 'progress', 1]], 'every label of the set, read lazily');
  assert.equal(await ws.goTo(ws.images[1].key), 'shown'); assert.equal(ws.index, 1);
  assert.equal(await ws.goTo(zKey), 'opened'); assert.equal(ws.current.key, zKey, 'its folder was opened first'); assert.equal(ws.folder, imgs2);
  const toasts = []; real.toast = (m) => toasts.push(m);
  ws.marks = new Map(ws.marks).set('ghost', { n: 1, at: 1, image: '' });
  assert.equal(await ws.goTo('ghost'), 'folder'); assert.deepEqual(toasts, ["That picture's folder is not open"]);
  await ws.leave();
});

test('an older label set is view-only: nothing is painted or saved; Label in v3 makes and opens v3', async () => {
  const { ws, G, data, toasts } = await workspace(OLD);
  await ws.switchDataset('v2');
  assert.ok(ws.readOnly);
  G.pickPart('torso'); line(G, 0.2, 0.5, 0.5);
  assert.equal(ws.groups.length, 0, 'the stroke never lands'); assert.ok(toasts.some((m) => /view-only/.test(m)));
  await ws.flush(); assert.equal(existsSync(join(data, 'seeder', 'datasets', 'v2', 'labels')), false);
  assert.ok(!labelingCmds.find((c) => c.id === 'labeling.done').when(ws.real), 'Done is off');
  assert.equal(await ws.useV3(), 'v3'); assert.ok(!ws.readOnly && ws.ds.active.taxonomy === 3);
  await ws.leave();
});

test('Sort next 100 and Skip solo: the scan counts the 100 ahead; Next skips solo pictures without penetration', async () => {
  const im = (k) => ({ key: k }), images = ['a', 'b', 'c', 'd', 'e'].map(im), g = new Map([['b', { count: 'solo', pen: false }], ['c', { count: 'solo', pen: false }], ['d', { count: 'duo', pen: false }]]);
  assert.equal(nextWorth(images, 0, g), 3); assert.equal(nextWorth(images, 3, g), 4, 'not looked at: not skipped');
  assert.deepEqual(scanCount(images, 0, SORT_AHEAD, g, new Set(['e'])), { done: 3, failed: 1, total: 4, worth: 1 });
  assert.equal(scanText({ done: 3, total: 4, worth: 1 }), 'scanning 3 / 4'); assert.equal(scanText({ done: 4, total: 4, worth: 1 }), '1 to paint in the next 4');
  assert.equal(SORT_AHEAD, 100);
  const { ws } = await workspace();
  ws.tagJob = async () => ({ result: { scores: { duo: 0.9 } } });
  ws.sortNext();
  assert.ok(ws.duos && ws.scan, 'duos on, the scan running'); assert.equal(ws.scanState.total, 2);
  ws.setDuos(false); assert.equal(ws.scan, null, 'duos off: plain order, the scan stops');
  await ws.leave();
});

test('mouse back / forward run the previous / next commands', async () => {
  assert.deepEqual(MOUSE_NAV, { 3: 'labeling.prev', 4: 'labeling.next' });
  for (const id of Object.values(MOUSE_NAV)) assert.ok(labelingCmds.some((c) => c.id === id));
});

test('accepting a proposed secondary that touches its painted owner makes it that owner\'s secondary; a painted stand-alone one is left alone', async () => {
  const { ws, G } = await workspace();
  G.pickPart('penis'); assert.ok(line(G, 0.3, 0.6, 0.5)); G.disarm();
  const { encodeMask, rasterPoly } = await import('../src/features/tracking/groups.js');
  const poly = [[0.32, 0.45], [0.4, 0.45], [0.4, 0.55], [0.32, 0.55]];
  const sug = { name: 'c1_knot', who: 'c1', part: 'knot', poly, pinned: true, t_ms: 0, source: 'seeder', score: 0.9, mask: encodeMask(rasterPoly(poly, G.size)) };
  ws.app.transact('test: a suggestion', () => { ws.doc.shots = [{ ...ws.doc.shots[0], groups: [...ws.groups, sug] }]; });
  G.accept();
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_penis'], 'the knot arrived on the penis');
  assert.ok(at(G, sectionOf(ws.groups[0], G.size), 0.36, 0.5) >= 0.5 && ws.groups[0].source === 'user');
  await ws.leave();
});
