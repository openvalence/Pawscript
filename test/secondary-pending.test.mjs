// The secondary on an unnamed group (owner 2026-11-21: "only one secondary applies to any group; if it thinks it's a head, it's a tongue;
// and if one is present in a group, well, it can't be others"): Alt paints a pending secondary on a "?" group, its part resolves it
// (groups.js INNER), a group carrying one can only be a part that has one (assign, swaps, the namer's proposals), erasing it frees the
// group, and labels keep it (pending and resolved). Same harness as hover-keys.test.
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
const GJ = await import('../src/features/tracking/groups.js');

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});
async function workspace(prefix) {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), prefix)), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (const n of ['a.png', 'b.png']) writeFileSync(join(imgs, n), 'x');
  const be = { ...fsBackend(), async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p };
  const vals = { 'labeling.shuffle': false }, toasts = [];
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { media: { path: 'C:\\v\\x.mp4', width: 640, height: 480 }, scenes: [{ start_ms: 0, end_ms: 4000 }], dirty: false }, labeling: null,
    commands: { keysFor: () => [], setGate() {} }, toast: (m) => toasts.push(m), player: { pause() {}, timeMs: 0 } };
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  const G = ws.G;
  const blob = (x, y) => { G.begin(x, y, false); G.move(x + 0.05, y); G.move(x + 0.05, y + 0.05); G.end(); };
  const alt = (x, y, erase = false) => { G.innerHeld = true; const ok = G.begin(x, y, erase); if (ok) G.end(); G.innerHeld = false; return ok; };
  return { ws, G, blob, alt, toasts };
}
const sec = (g) => GJ.carriedSec(g);

test('Alt on an unnamed group paints its pending secondary; naming it head / penis / torso makes it the tongue / knot / stomach bulge', async () => {
  const { ws, G, blob, alt } = await workspace('sec-pend-');
  blob(0.2, 0.3); blob(0.5, 0.3); blob(0.8, 0.3);
  assert.deepEqual(ws.groups.map((g) => g.name), ['unassigned_1', 'unassigned_2', 'unassigned_3']);
  for (const x of [0.2, 0.5, 0.8]) assert.ok(alt(x + 0.02, 0.32), 'Alt paints on an unnamed group');
  assert.deepEqual(ws.groups.map(sec), ['secondary', 'secondary', 'secondary'], 'stored pending, the same {w, h, rle} shape');
  assert.ok(ws.groups.every((g) => g.secondary.w === G.size.w && Array.isArray(g.secondary.rle)));
  assert.ok(G.knotFor(ws.groups[0]), 'drawn with the secondary look');
  const pend = GJ.sectionOf(ws.groups[1], G.size).slice();
  G.assign(0, { who: 'c1', part: 'head' }); G.assign(1, { who: 'c1', part: 'penis' }); G.assign(2, { who: 'c1', part: 'torso' });
  assert.deepEqual(ws.groups.map((g) => [g.name, sec(g)]), [['c1_head', 'tongue'], ['c1_penis', 'knot'], ['c1_torso', 'stomachbulge']]);
  assert.ok(ws.groups.every((g) => !g.secondary), 'nothing left pending');
  const own = GJ.maskOf(ws.groups[1], G.size).a;
  assert.deepEqual([...GJ.sectionOf(ws.groups[1], G.size)], [...pend].map((v, i) => (own[i] < 0.5 ? 0 : v)), 'the same pixels, inside the penis (a knot never leaves it)');
});

test('a group carrying a secondary is only a part that has one: thigh refused with the reason; erase it (Alt+Shift), then any part', async () => {
  const { ws, G, blob, alt, toasts } = await workspace('sec-rule-');
  blob(0.3, 0.3); alt(0.32, 0.32);
  assert.equal(GJ.mayBePart(ws.groups[0], 'thigh'), false);
  assert.equal(GJ.mayBePart(ws.groups[0], 'hand'), true);
  assert.equal(G.assign(0, { who: 'c1', part: 'thigh', side: 'l' }), false, 'thigh is refused');
  assert.equal(ws.groups[0].name, 'unassigned_1');
  assert.match(toasts.at(-1), /has a secondary: erase it first \(Alt\+Shift\)/);
  assert.deepEqual(GJ.assignGroup(ws.groups, 0, { who: 'c1', part: 'thigh', side: 'l' }), ws.groups, 'the pure rule: every naming path');
  assert.ok(alt(0.32, 0.32, true), 'Alt+Shift erases it');
  assert.ok(alt(0.36, 0.34, true));
  assert.equal(sec(ws.groups[0]), null, 'no secondary left');
  assert.equal(G.assign(0, { who: 'c1', part: 'thigh', side: 'l' }), true);
  assert.equal(ws.groups[0].name, 'c1_thigh_l');
});

test('the namer offers only the parts that have a secondary for a group carrying one', async () => {
  const { G, blob, alt } = await workspace('sec-name-');
  G.nameJob = async (req) => ({ result: { blobs: req.masks.map(() => ({ part: [{ part: 'thigh', p: 0.9 }, { part: 'head', p: 0.4 }, { part: 'calf', p: 0.2 }, { part: 'hand', p: 0.1 }], conf: 0.9, auto: true })) } });
  blob(0.2, 0.3); blob(0.6, 0.3); alt(0.62, 0.32);
  await G.proposalsSettled();
  const [plain, carried] = G.groups.map((g) => G.proposalFor(g));
  assert.deepEqual(plain.parts.map((x) => x.part), ['thigh', 'head', 'calf', 'hand'], 'a plain group: as the namer said');
  assert.deepEqual(carried.parts.map((x) => x.part), ['head', 'hand'], 'narrowed to the parts in INNER');
  assert.equal(carried.auto, false, 'its top changed: never applied by itself');
  assert.equal(carried.conf, 0.4);
});

test('Alt with no group under the brush and none selected paints nothing; a named group behaves as before', async () => {
  const { ws, G, blob, alt } = await workspace('sec-named-');
  assert.equal(alt(0.5, 0.5), false, 'nothing there: nothing painted');
  assert.equal(ws.groups.length, 0);
  G.pickPart('head'); blob(0.4, 0.4); G.disarm();
  assert.equal(ws.groups[0].name, 'c1_head');
  G.active = -1;
  assert.ok(alt(0.42, 0.42));
  assert.equal(sec(ws.groups[0]), 'tongue', 'a named head: its tongue at once');
  G.pickPart('thigh', 'l'); blob(0.75, 0.75); G.disarm();
  G.active = -1;
  assert.equal(alt(0.77, 0.77), false, 'a thigh has no secondary');
});

test('labels keep a pending secondary and every resolved one (save, next picture, back)', async () => {
  const { ws, G, blob, alt } = await workspace('sec-save-');
  blob(0.2, 0.3); alt(0.22, 0.32);
  G.pickPart('head'); blob(0.6, 0.3); G.disarm(); G.active = -1; alt(0.62, 0.32);
  const want = ws.groups.map((g) => [g.name, sec(g), g[sec(g)].rle.join(',')]);
  assert.deepEqual(want.map((x) => x.slice(0, 2)), [['unassigned_1', 'secondary'], ['c1_head', 'tongue']]);
  await ws.next(); assert.equal(ws.groups.length, 0);
  await ws.prev();
  assert.deepEqual(ws.groups.map((g) => [g.name, sec(g), g[sec(g)]?.rle.join(',')]), want, 'read back as saved');
  G.assign(0, { who: 'c2', part: 'neck' });
  assert.equal(sec(ws.groups[0]), 'neckbulge', 'a restored pending one resolves too');
});

test('swaps follow the rule; a pending secondary moves with the name', () => {
  const size = { w: 8, h: 4 }, a = new Float32Array(32).fill(1), enc = GJ.encodeMask({ ...size, a });
  const list = [{ name: 'unassigned_1', mask: enc, secondary: enc }, { name: 'c1_thigh_l', who: 'c1', part: 'thigh', side: 'l', mask: enc }, { name: 'c1_head', who: 'c1', part: 'head', mask: enc }];
  assert.equal(GJ.swapAssign(list, 0, 1), list, 'never makes the carrier a thigh');
  const s = GJ.swapAssign(list, 0, 2);
  assert.deepEqual(s.map((g) => [g.name, GJ.carriedSec(g)]), [['c1_head', 'tongue'], ['c1_thigh_l', null], ['unassigned_1', null]]);
});
