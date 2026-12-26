// Secondaries stay inside their owner (owner ruling 2026-11-21: "only the tongue should be able to escape; if Alt is painted anywhere
// before the head it can bleed, but is trimmed once assigned"): the Alt brush is clipped live, a pending secondary bleeds until its
// group is named, the owner changing re-clips, old data is clipped on load, Track reads the clipped mask. Same harness as hover-keys.test.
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
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { media: { path: 'C:\\v\\x.mp4', width: 640, height: 480 }, shots: [{ start_ms: 0, end_ms: 4000 }], dirty: false }, labeling: null,
    commands: { keysFor: () => [], setGate() {} }, toast: (m) => toasts.push(m), player: { pause() {}, timeMs: 0 } };
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  const G = ws.G;
  const blob = (x, y) => { G.begin(x, y, false); G.move(x + 0.05, y); G.move(x + 0.05, y + 0.05); G.end(); };
  const alt = (x, y, erase = false) => { G.innerHeld = true; const ok = G.begin(x, y, erase); if (ok) G.end(); G.innerHeld = false; return ok; };
  return { ws, G, blob, alt, toasts };
}
const sec = (g) => GJ.carriedSec(g);

const inside = (g, size) => { const s = GJ.sectionOf(g, size), own = GJ.maskOf(g, size).a; let out = 0, n = 0; if (s) for (let i = 0; i < s.length; i++) if (s[i] >= 0.5) { n++; if (own[i] < 0.5) out++; } return { n, out }; };
const altStroke = (G, x, y, steps = 12) => { G.innerHeld = true; const ok = G.begin(x, y, false); if (ok) { for (let k = 1; k <= steps; k++) G.move(x + k * 0.02, y); G.end(); } G.innerHeld = false; return ok; };
/** A named part painted as a small blob, then an Alt stroke from its middle well out past its edge. */
async function partWithSecondary(prefix, part, side) {
  const t = await workspace(prefix), { G, blob } = t;
  G.pickPart(part, side); blob(0.4, 0.4); G.disarm(); G.active = 0;
  assert.ok(altStroke(G, 0.42, 0.42));
  return t;
}
const sizeS = { w: 40, h: 30 }, rect = (x0, y0, x1, y1) => { const a = new Float32Array(sizeS.w * sizeS.h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * sizeS.w + x] = 1; return GJ.encodeMask({ ...sizeS, a }); };

test('toes, fingers, knot, nipple and the bulge zones never leave their owner; the tongue may', async () => {
  for (const [part, side, key] of [['foot', 'l', 'toes'], ['hand', 'l', 'fingers'], ['penis', null, 'knot'], ['breast', 'l', 'nipple'], ['torso', null, 'stomachbulge'], ['neck', null, 'neckbulge'], ['head', null, 'tongue']]) {
    const { ws, G } = await partWithSecondary('sec-clip-' + part + '-', part, side), g = ws.groups[0];
    assert.equal(sec(g), key, part);
    const r = inside(g, G.size);
    assert.ok(r.n > 0, `${key} painted`);
    if (key === 'tongue') assert.ok(r.out > 20, `the tongue reaches outside the head (${r.out} px)`);
    else assert.equal(r.out, 0, `${key}: nothing outside the ${part}`);
  }
});

test('the live stroke is clipped too: what the brush shows outside the owner is never there', async () => {
  const { G, blob } = await workspace('sec-live-');
  G.pickPart('foot', 'l'); blob(0.4, 0.4); G.disarm(); G.active = 0;
  G.innerHeld = true; G.begin(0.42, 0.42, false); for (let k = 1; k <= 12; k++) G.move(0.42 + k * 0.02, 0.42);
  const d = G.draft, own = G.maskFor(G.groups[0]).a;
  assert.ok(d.mask.a.some((v) => v >= 0.5), 'the stroke shows paint');
  assert.ok(d.mask.a.every((v, i) => v < 0.5 || own[i] >= 0.5), 'only inside the foot');
  G.end(); G.innerHeld = false;
});

test('a pending secondary bleeds while unnamed; naming it foot trims it in the same undo step, naming it head keeps all of it', async () => {
  for (const [part, kept] of [['foot', false], ['head', true]]) {
    const { ws, G, blob } = await workspace('sec-trim-' + part + '-');
    blob(0.4, 0.4); G.active = 0;
    altStroke(G, 0.42, 0.42);
    const before = inside(ws.groups[0], G.size);
    assert.ok(before.out > 20, `pending: it bleeds (${before.out} px outside)`);
    G.assign(0, { who: 'c1', part, side: part === 'foot' ? 'l' : null });
    const after = inside(ws.groups[0], G.size);
    if (kept) assert.equal(after.n, before.n, 'the tongue keeps everything');
    else { assert.equal(after.out, 0, 'toes trimmed to the foot'); assert.equal(after.n, before.n - before.out); }
    ws.undo();
    assert.equal(ws.groups[0].name, 'unassigned_1'); assert.equal(inside(ws.groups[0], G.size).out, before.out, 'one undo step: naming and trim together');
  }
});

test('a pending secondary entirely outside its group is dropped on naming, and the status says so', async () => {
  const { ws, G, blob, toasts } = await workspace('sec-drop-');
  blob(0.2, 0.2); G.active = 0;
  altStroke(G, 0.22, 0.22, 0);
  const a = GJ.decodeMask(ws.groups[0].secondary).a.fill(0);
  for (let y = 120; y < 140; y++) for (let x = 250; x < 280; x++) a[y * G.size.w + x] = 1;   // far from the group
  const lone = { ...ws.groups[0], secondary: GJ.encodeMask({ ...G.size, a }) };
  assert.equal(sec(GJ.assignGroup([lone], 0, { who: 'c1', part: 'hand', side: 'l' })[0]), null, 'the pure rule: nothing inside, dropped');
  ws.doc.shots = [{ ...ws.doc.shots[0], groups: [lone] }];
  G.assign(0, { who: 'c1', part: 'hand', side: 'l' });
  assert.equal(sec(ws.groups[0]), null);
  assert.match(toasts.at(-1), /fingers: none of it inside the hand, dropped/);
});

test('the owner changing re-clips: erasing the foot under its toes takes those toes with it', async () => {
  const { ws, G } = await partWithSecondary('sec-reclip-', 'foot', 'l');
  const n0 = inside(ws.groups[0], G.size).n;
  G.begin(0.43, 0.42, true); G.move(0.44, 0.42); G.end();   // the plain brush, Shift: erase the foot there
  const r = inside(ws.groups[0], G.size);
  assert.equal(r.out, 0, 'still inside'); assert.ok(r.n < n0, `the toes under the erase went (${n0} -> ${r.n})`);
});

test('old data: a toes section outside its foot is clipped on load (labels and projects); a tongue and a stand-alone secondary are untouched', async () => {
  const L = await import('../src/features/labeling/labels.js'), P = await import('../src/app/project-logic.js');
  const foot = { name: 'c1_foot_l', who: 'c1', part: 'foot', side: 'l', mask: rect(5, 5, 15, 15), toes: rect(10, 10, 25, 20), t_ms: 0, source: 'user' };
  const head = { name: 'c1_head', who: 'c1', part: 'head', mask: rect(20, 2, 30, 10), tongue: rect(25, 5, 38, 12), t_ms: 0, source: 'user' };
  const lone = { name: 'c1_toes', who: 'c1', part: 'toes', mask: rect(30, 20, 39, 29), t_ms: 0, source: 'user' };
  const back = L.restoreGroups({ groups: [foot, head, lone] });
  const f = back.find((g) => g.name === 'c1_foot_l'), h = back.find((g) => g.name === 'c1_head');
  assert.equal(inside(f, sizeS).out, 0, 'label: toes clipped'); assert.ok(inside(f, sizeS).n > 0);
  assert.equal(h.tongue, head.tongue, 'the tongue untouched'); assert.ok(back.some((g) => g.name === 'c1_toes' && g.mask === lone.mask), 'stand-alone toes untouched');
  const c = P.clippedSections([{ start_ms: 0, end_ms: 1000, groups: [foot, head, lone] }]);
  assert.equal(inside(c.scenes[0].groups[0], sizeS).out, 0, 'project: toes clipped');
  assert.equal(c.scenes[0].groups[1], head); assert.equal(c.scenes[0].groups[2], lone);
  assert.equal(c.note, '1 secondary trimmed to its part');
  assert.equal(P.clippedSections(c.scenes).note, '', 'once: nothing left to clip');
});

test('Track reads the clipped secondary: the toes outline lies inside the foot', () => {
  const foot = GJ.clipSection({ name: 'c1_foot_l', who: 'c1', part: 'foot', side: 'l', poly: [[0.1, 0.1], [0.4, 0.1], [0.4, 0.5], [0.1, 0.5]], mask: rect(4, 3, 16, 15), toes: rect(10, 10, 30, 20), t_ms: 0 });
  const s = GJ.splitSection(foot);
  assert.ok(s.section.poly.every(([x, y]) => x <= 16.5 / 40 && y <= 15.5 / 30), 'inside the foot');
  assert.ok(s.poly.length >= 3, 'the foot measured outside it');
});
