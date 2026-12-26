// The skeleton carried through a tracked shot (tracking/skeleton-motion.js), its layer lookup and memo, the painter's
// skeleton without the Layers switch, and the shared key. Synthetic rectangles and points only.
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
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(src(), { filename: file, generate: 'server' }).js.code.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(') };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: src().replace(/import\.meta\.glob\(/g, '((..._) => ({}))(') };
    return next(url, ctx);
  },
});

const M = await import('../src/features/tracking/skeleton-motion.js');
const S = await import('../src/features/tracking/skeleton.js');

const W = 320, H = 180;
const rectMask = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return { w: W, h: H, a }; };
const rot = (p, c, a) => { const dx = p[0] - c[0], dy = p[1] - c[1], s = Math.sin(a), k = Math.cos(a); return [c[0] + k * dx - s * dy, c[1] + s * dx + k * dy]; };
// a two-bone arm: the upper arm (shoulder part) turns about its root, the forearm about the elbow; the upper arm is painted
// 4 px short and the forearm 6 px off the elbow, so the joint the paint gives (the upper arm's tail) is wrong and only the
// motion finds the elbow; a hand rides on the forearm
const ROOT = [100, 100], ELBOW = [160, 100], F = 120, SEED = 30;
const regions = [{ who: 'c1', part: 'shoulder', side: 'l', mask: rectMask(100, 95, 156, 105) }, { who: 'c1', part: 'forearm', side: 'l', mask: rectMask(166, 95, 226, 105) }];
const handRegion = { who: 'c1', part: 'hand', side: 'l', mask: rectMask(226, 93, 246, 107) };
const NAMES = ['c1_shoulder_l', 'c1_forearm_l', 'c1_hand_l'];
const upper = [], fore = [], hand = [];
for (let x = 105; x <= 155; x += 10) for (const y of [97, 103]) upper.push([x, y]);
for (let x = 170; x <= 220; x += 10) for (const y of [97, 103]) fore.push([x, y]);
for (let x = 229; x <= 243; x += 7) for (const y of [95, 100, 105]) hand.push([x, y]);
const alpha = (f) => 0.3 * Math.sin((2 * Math.PI * (f - SEED)) / 60), beta = (f) => 0.8 * Math.sin((2 * Math.PI * (f - SEED)) / 45);
const elbowAt = (f) => rot(ELBOW, ROOT, alpha(f));
function shot({ lost = [], ids = true, withHand = false } = {}) {
  const t = [], ov = [];
  for (let f = 0; f < F; f++) {
    const a = alpha(f), e = elbowAt(f), pts = [];
    for (const p of upper) { const q = rot(p, ROOT, a); pts.push([q[0] / W, q[1] / H, 1, 0, 0, ...(ids ? [1] : [])]); }
    for (const p of fore) { const q = rot(rot(p, ELBOW, beta(f)), ROOT, a), seen = f >= lost[0] && f < lost[1] ? 0 : 1; pts.push([q[0] / W, q[1] / H, seen, 0, 0, ...(ids ? [2] : [])]); void e; }
    if (withHand) for (const p of hand) { const q = rot(rot(p, ELBOW, beta(f)), ROOT, a); pts.push([q[0] / W, q[1] / H, 1, 0, 0, ...(ids ? [3] : [])]); }
    t.push(Math.round((f * 1000) / 30)); ov.push({ pts });
  }
  return { t, ov };
}
const nameOf = (id) => NAMES[id - 1] || '';
const JOINT = 'c1_shoulder_l>c1_forearm_l';
const px = (p) => [p.x * W, p.y * H];
const off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('a two-bone arm: the carried elbow stays on the true elbow in every frame, the forearm\'s base on it too', () => {
  const s = M.fitShot({ regions, fr: shot(), from: 0, to: F, seed: SEED, nameOf });
  const seedJ = s.seed[0].joints.find((j) => j.id === JOINT);
  assert.ok(off(px(seedJ), ELBOW) > 2, `the painted meeting point is off the elbow (${off(px(seedJ), ELBOW).toFixed(2)} px)`);
  let worst = 0, worstBase = 0;
  for (let f = 0; f < F; f++) {
    if (f === SEED) continue;
    const fit = s.frames[f]?.[0];
    assert.ok(fit, `frame ${f} has a skeleton`);
    const j = fit.joints.find((x) => x.id === JOINT), fa = fit.bones.find((b) => b.part === 'forearm' && !b.link), base = fit.joints.find((x) => x.id === fa?.a);
    assert.ok(j && !j.inferred && base && fa.a === JOINT, `frame ${f}: the forearm's head is the elbow`);
    assert.equal(fit.bones.find((b) => b.part === 'shoulder' && !b.link).b, JOINT, `frame ${f}: the upper arm's tail is the elbow`);
    worst = Math.max(worst, off(px(j), elbowAt(f))); worstBase = Math.max(worstBase, off(px(base), elbowAt(f)));
    assert.ok(fit.bones.filter((b) => b.part === 'forearm' || b.part === 'shoulder').every((b) => !b.inferred), `frame ${f}: nothing dashed`);
  }
  assert.ok(worst < 1, `elbow within 1 px of truth (worst ${worst.toFixed(3)})`);
  assert.ok(worstBase < 1, `forearm head on the refined elbow (worst ${worstBase.toFixed(3)})`);
  assert.equal(M.shotFrame(s, SEED), s.seed, 'the painted frame draws the seed fit');
});

test('a forearm losing its points with nothing tracked past it: the chain ends at the elbow, then recovers', () => {
  const s = M.fitShot({ regions, fr: shot({ lost: [60, 80] }), from: 0, to: F, seed: SEED, nameOf });
  const fa = (f) => s.frames[f]?.[0]?.bones.find((b) => b.part === 'forearm' && !b.link);
  for (let f = 60; f < 80; f++) assert.equal(fa(f), undefined, `frame ${f}: no forearm drawn from one end`);
  for (const f of [55, 59, 80, 90]) assert.ok(fa(f) && !fa(f).inferred, `frame ${f}: measured`);
});

test('a leaf losing its points under another character\'s group: carried hidden for the carry window; over open ground it drops', () => {
  const base = shot({ lost: [60, 100] }), cover = [];
  for (let x = 150; x <= 240; x += 10) for (let y = 40; y <= 160; y += 10) cover.push([x, y]);
  const fr = { t: base.t, ov: base.ov.map((o, f) => ({ pts: [...o.pts, ...cover.map((q) => [q[0] / W, q[1] / H, f >= 55 && f < 105 ? 1 : 0, 0, 0, 9])] })) };
  const s = M.fitShot({ regions, fr, from: 0, to: F, seed: SEED, nameOf: (id) => (id === 9 ? 'c2_torso' : nameOf(id)) });
  const fa = (f) => s.frames[f]?.[0]?.bones.find((b) => b.part === 'forearm' && !b.link);
  for (let f = 60; f < 68; f++) assert.ok(fa(f)?.inferred, `frame ${f}: the forearm carried, hidden under the Top`);
  assert.equal(fa(98), undefined, 'past the carry window: gone');
});

test('a forearm losing its points with the hand tracked: carried between the elbow and the wrist, dashed, then recovers', () => {
  const s = M.fitShot({ regions: [...regions, handRegion], fr: shot({ lost: [60, 80], withHand: true }), from: 0, to: F, seed: SEED, nameOf });
  const fa = (f) => s.frames[f]?.[0]?.bones.find((b) => b.part === 'forearm' && !b.link);
  const jt = (f) => s.frames[f]?.[0]?.joints.find((x) => x.id === JOINT);
  for (let f = 60; f < 80; f++) {
    assert.ok(fa(f)?.inferred, `frame ${f}: the forearm is inferred`);
    assert.ok(jt(f)?.inferred, `frame ${f}: the elbow is inferred`);
    assert.ok(off(px(jt(f)), elbowAt(f)) < 1, `frame ${f}: the elbow stays on the upper arm's carry`);
  }
  for (const f of [55, 59, 80, 90]) assert.ok(fa(f) && !fa(f).inferred && !jt(f).inferred, `frame ${f}: measured`);
  // drawn dashed: the canvas sees a dash for the carried forearm, none on a measured frame
  const dashes = (fits) => { const out = []; const ctx = { save() {}, restore() {}, setLineDash: (d) => out.push(d.length), beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, closePath() {} };
    S.drawSkeleton(ctx, { map: (x, y) => [x, y] }, fits, () => '#fff', '#000'); return out.filter(Boolean).length; };
  assert.ok(dashes(s.frames[70]) > 0);
  assert.equal(dashes(s.frames[90]), 0);
});

test('the layer: seed fit on the painted frame, the shot fit memoized on the run and the groups, idle-run once', () => {
  const fr = shot(), size = { w: W, h: H }, box = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
  const paint = [{ name: 'c1_shoulder_l', poly: box(100, 95, 160, 105), t_ms: fr.t[SEED] }, { name: 'c1_forearm_l', poly: box(166, 95, 226, 105), t_ms: fr.t[SEED] }];
  const at = (i, p = paint) => M.skeletonLayer({ paint: p, t: fr.t[i], slack: 25, size, pick: { run: { id: 'r' }, fr, i, tMin: 0, tMax: Infinity }, take: [0, 1e9], names: NAMES });
  const seed = at(SEED);
  assert.ok(seed.fits?.length && !seed.later, 'the painted frame: the seed fit, no shot fit needed');
  const first = at(50);
  assert.ok(first.later && !first.fits, 'not fitted yet: handed back to run off the draw path');
  first.later();
  const hit = at(50);
  assert.ok(hit.fits?.length && !hit.later);
  assert.equal(at(50).fits, hit.fits, 'same frame, same object');
  assert.equal(at(50, [...paint]).fits, hit.fits, 'a new list of the same groups: no recompute');
  assert.ok(at(70).fits, 'every frame of the shot comes from the one fit');
  const moved = [paint[0], { ...paint[1], poly: box(166, 94, 226, 106) }];
  assert.ok(at(50, moved).later, 'a changed group: fitted again');
  assert.equal(M.skeletonLayer({ paint: [], t: 0, slack: 25, size }), null);
});

test('an old run without per-part ids: the seed skeleton on the painted frame, nothing elsewhere, no error', () => {
  const fr = shot({ ids: false }), size = { w: W, h: H }, box = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
  const paint = [{ name: 'c1_shoulder_l', poly: box(100, 95, 160, 105), t_ms: fr.t[SEED] }, { name: 'c1_forearm_l', poly: box(166, 95, 226, 105), t_ms: fr.t[SEED] }];
  const at = (i) => M.skeletonLayer({ paint, t: fr.t[i], slack: 25, size, pick: { run: { id: 'old' }, fr, i, tMin: 0, tMax: Infinity }, take: null, names: null });
  assert.ok(at(SEED).fits.length);
  const l = at(50);
  assert.doesNotThrow(() => l.later());
  assert.equal(at(50).fits, null);
  assert.ok(M.fitShot({ regions, fr, from: 0, to: F, seed: SEED, nameOf: () => '' }).frames.every((x) => x === null));
});

test('a two-character 600-frame shot fits in budget (logged)', () => {
  const N = 600, t = [], ov = [], regs = [], names = [];
  const parts = [['torso', null, 120, 60, 160, 120], ['thigh', 'l', 122, 120, 138, 150], ['calf', 'l', 122, 150, 138, 175], ['thigh', 'r', 142, 120, 158, 150], ['calf', 'r', 142, 150, 158, 175],
    ['shoulder', 'l', 90, 64, 120, 74], ['forearm', 'l', 60, 64, 90, 74], ['shoulder', 'r', 160, 64, 190, 74], ['forearm', 'r', 190, 64, 220, 74], ['neck', null, 134, 48, 146, 60], ['head', null, 130, 30, 150, 48]];
  for (const [who, dx] of [['c1', -60], ['c2', 60]]) for (const [part, side, x0, y0, x1, y1] of parts) {
    regs.push({ who, part, side, mask: rectMask(x0 + dx, y0, x1 + dx, y1) });
    names.push(`${who}_${part}${side ? '_' + side : ''}`);
  }
  const seedPts = [];
  regs.forEach((r, k) => { const m = r.mask; for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) if (m.a[y * W + x]) seedPts.push([x, y, k + 1]); });
  for (let f = 0; f < N; f++) {
    const a = 0.2 * Math.sin(f / 20);
    t.push(Math.round((f * 1000) / 30));
    ov.push({ pts: seedPts.map(([x, y, id]) => { const q = rot([x, y], [160, 90], a * (id % 3)); return [q[0] / W, q[1] / H, 1, 0, 0, id]; }) });
  }
  const s = M.fitShot({ regions: regs, fr: { t, ov }, from: 0, to: N, seed: 0, nameOf: (id) => names[id - 1] || '' });
  console.log(`# skeleton fitShot: ${N} frames, 2 characters, ${parts.length} parts each, ${seedPts.length} points: ${s.ms.toFixed(0)} ms`);
  assert.equal(s.frames.filter(Boolean).length, N - 1);
  const t0 = performance.now();
  for (let k = 0; k < 10000; k++) M.shotFrame(s, k % N);
  assert.ok(performance.now() - t0 < 200, 'a frame lookup is a table read');
});

// ---- rest lengths and tilt over a shot ----
const ptsIn = (x0, y0, x1, y1, step = 5) => { const out = []; for (let x = x0 + 2; x < x1; x += step) for (let y = y0 + 2; y < y1; y += step) out.push([x, y]); return out; };
const deg = (r) => (r * 180) / Math.PI;

test('foreshortening: a forearm shrinking to half reads ~60 deg of tilt there and ~0 at its longest; rest is constant over the shot', () => {
  const J = [163, 100], k = (f) => 0.75 + 0.25 * Math.cos((2 * Math.PI * (f - SEED)) / 60), t = [], ov = [];
  for (let f = 0; f < F; f++) {
    const pts = [];
    for (const p of upper) pts.push([p[0] / W, p[1] / H, 1, 0, 0, 1]);
    for (const p of fore) pts.push([(J[0] + k(f) * (p[0] - J[0])) / W, (J[1] + k(f) * (p[1] - J[1])) / H, 1, 0, 0, 2]);
    t.push(Math.round((f * 1000) / 30)); ov.push({ pts });
  }
  const s = M.fitShot({ regions, fr: { t, ov }, from: 0, to: F, seed: SEED, nameOf });
  const fa = (f) => (f === SEED ? s.seed : s.frames[f])[0].bones.find((b) => b.part === 'forearm' && !b.link);
  const rests = new Set();
  for (let f = 0; f < F; f++) rests.add(fa(f).rest);
  assert.equal(rests.size, 1, 'one rest over the shot (the painted frame included)');
  const half = SEED + 30, long = SEED + 60;
  assert.ok(Math.abs(fa(half).proj / fa(long).proj - 0.5) < 0.03, `projected ${fa(half).proj / fa(long).proj}`);
  assert.ok(Math.abs(deg(fa(half).tilt) - 60) < 3, `tilt at the half frame ${deg(fa(half).tilt).toFixed(1)}`);
  assert.ok(deg(fa(long).tilt) < 3, `tilt at the longest frame ${deg(fa(long).tilt).toFixed(1)}`);
  assert.ok(s.lens.c1.forearm.length > F / 2 && s.rests.c1.forearm === fa(0).rest);
});

test('symmetry: a side seen foreshortened in every frame takes the other side\'s rest length and a nonzero tilt', () => {
  const regs = [{ who: 'c1', part: 'shoulder', side: 'l', mask: rectMask(20, 40, 80, 50) }, { who: 'c1', part: 'forearm', side: 'l', mask: rectMask(80, 40, 140, 50) },
    { who: 'c1', part: 'shoulder', side: 'r', mask: rectMask(180, 40, 240, 50) }, { who: 'c1', part: 'forearm', side: 'r', mask: rectMask(240, 40, 270, 50) }];
  const names = ['c1_shoulder_l', 'c1_forearm_l', 'c1_shoulder_r', 'c1_forearm_r'], N = 40, t = [], ov = [];
  const groups = [ptsIn(20, 40, 80, 50), ptsIn(80, 40, 140, 50), ptsIn(180, 40, 240, 50), ptsIn(240, 40, 270, 50)];
  for (let f = 0; f < N; f++) {
    const a = 0.05 * Math.sin(f / 5), pts = [];
    groups.forEach((g, gi) => g.forEach((p) => { const q = rot(p, [160, 45], a); pts.push([q[0] / W, q[1] / H, 1, 0, 0, gi + 1]); }));
    t.push(Math.round((f * 1000) / 30)); ov.push({ pts });
  }
  const s = M.fitShot({ regions: regs, fr: { t, ov }, from: 0, to: N, seed: 0, nameOf: (id) => names[id - 1] || '' });
  for (const f of [0, 10, 25]) {
    const fit = (f === 0 ? s.seed : s.frames[f])[0], b = (id) => fit.bones.find((x) => x.id === id);
    assert.equal(b('c1_forearm_l').rest, b('c1_forearm_r').rest, `frame ${f}: one rest for both sides`);
    assert.ok(Math.abs(b('c1_forearm_r').rest * H - 60 * (1 - S.INSET)) < 2, `frame ${f}: rest ${b('c1_forearm_r').rest * H} px (the bone stops INSET inside its far end)`);
    assert.ok(Math.abs(deg(b('c1_forearm_r').tilt) - 60) < 4 && deg(b('c1_forearm_l').tilt) < 5, `frame ${f}: tilts ${deg(b('c1_forearm_l').tilt).toFixed(1)} / ${deg(b('c1_forearm_r').tilt).toFixed(1)}`);
  }
});

test('the layer pools rest lengths over the run\'s fitted shots', () => {
  // shot 1: the arm as painted; shot 2 (later on the same run frames): the forearm at half length all through
  const N = 60, t = [], ov = [];
  for (let f = 0; f < 2 * N; f++) {
    const pts = [], kk = f < N ? 1 : 0.5, J = [163, 100];
    for (const p of upper) pts.push([p[0] / W, p[1] / H, 1, 0, 0, 1]);
    for (const p of fore) pts.push([(J[0] + kk * (p[0] - J[0])) / W, (J[1] + kk * (p[1] - J[1])) / H, 1, 0, 0, 2]);
    t.push(f * 33); ov.push({ pts });
  }
  const fr = { t, ov }, size = { w: W, h: H }, box = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
  const paint1 = [{ name: 'c1_shoulder_l', poly: box(100, 95, 160, 105), t_ms: t[5] }, { name: 'c1_forearm_l', poly: box(166, 95, 226, 105), t_ms: t[5] }];
  const paint2 = [{ name: 'c1_shoulder_l', poly: box(100, 95, 160, 105), t_ms: t[N + 5] }, { name: 'c1_forearm_l', poly: box(166, 95, 196, 105), t_ms: t[N + 5] }];
  const at = (i, paint, take) => M.skeletonLayer({ paint, t: t[i], slack: 10, size, pick: { run: { id: 'r' }, fr, i, tMin: 0, tMax: Infinity }, take, names: NAMES });
  const fa = (L) => L.fits[0].bones.find((b) => b.part === 'forearm' && !b.link);
  at(N + 20, paint2, [t[N], 1e9]).later();
  const alone = fa(at(N + 20, paint2, [t[N], 1e9]));
  assert.ok(alone.tilt > 0, 'shot 2 alone: the prior already says the forearm is short');
  at(20, paint1, [0, t[N]]).later();
  const pooled = fa(at(N + 20, paint2, [t[N], 1e9]));
  assert.ok(deg(pooled.tilt) > 45 && deg(pooled.tilt) > deg(alone.tilt) + 10, `pooled with shot 1: ${deg(pooled.tilt).toFixed(1)} deg, alone ${deg(alone.tilt).toFixed(1)}`);
  assert.equal(fa(at(N + 20, paint2, [t[N], 1e9])), pooled, 'one dressed object per frame per pool');
});

test('the painter: its skeleton shows with Layers off, and the shared key toggles it there', async () => {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');
  const { default: labelingCommands } = await import('../src/features/labeling/commands.js');
  const root = mkdtempSync(join(tmpdir(), 'skel-ws-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  writeFileSync(join(imgs, 'a.png'), 'not decoded: the bitmap is stubbed');
  const be = {
    async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), st = statSync(p); return { name, path: p, is_dir: st.isDirectory(), size: st.size, mtime_ms: Math.round(st.mtimeMs) }; }); },
    async readText(p) { return readFileSync(p, 'utf8'); },
    async writeText(p, x) { if (!existsSync(join(p, '..'))) { const e = new Error('not_found'); e.code = 'not_found'; throw e; } writeFileSync(p, x); },
    async makeDir(p) { mkdirSync(p, { recursive: true }); }, async remove(p) { rmSync(p); },
    async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p,
  };
  const vals = { 'labeling.shuffle': false };
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { media: null, scenes: [], axes: {} }, labeling: null,
    commands: { keysFor: () => [], setGate() {} }, toast() {}, player: { pause() {}, timeMs: 0 } };
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  const G = ws.G;
  G.pickPart('shoulder'); G.begin(0.2, 0.5, false); G.move(0.4, 0.5); G.end();
  G.pickPart('forearm'); G.begin(0.42, 0.5, false); G.move(0.6, 0.5); G.end();
  ws.partsIdle = { key: ws.current.key, parts: ws.groups, ignore: [] };
  assert.equal(ws.layersOn, false);
  const cmd = labelingCommands.find((c) => c.id === 'labeling.skeleton');
  assert.deepEqual(cmd.keys, ['Shift+Y']);
  assert.equal(ws.skeletonOn, false); assert.equal(ws.skeleton, null);
  real.labeling = ws;
  cmd.run(real);
  assert.ok(ws.skeletonOn && vals['labeling.skeleton'] === true);
  assert.ok(ws.skeleton?.length, 'the skeleton shows with Layers off');
  cmd.run(real);
  assert.equal(ws.skeleton, null);
  await ws.leave();
});

test('the skeleton key: Shift+Y in both tools, guarded, no conflict', async () => {
  const { Registry } = await import('../src/app/commands.js');
  const { default: tracking } = await import('../src/features/tracking/commands.js');
  const { default: labeling } = await import('../src/features/labeling/commands.js');
  const reg = new Registry({ app: { settings: { get: (k, d) => d } }, onError: () => {} });
  reg.register(tracking, 'tracking'); reg.register(labeling, 'labeling');
  const ids = [...tracking, ...labeling].filter((c) => c.keys?.includes('Shift+Y')).map((c) => c.id).sort();
  assert.deepEqual(ids, ['labeling.skeleton', 'tracking.skeleton']);
  assert.ok(!reg.conflicts().some((c) => c.ids.includes('tracking.skeleton') || c.ids.includes('labeling.skeleton')));
  const t = tracking.find((c) => c.id === 'tracking.skeleton'), vals = {};
  const app = { mode: 'track', labeling: null, settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } } };
  assert.ok(t.when(app) && !t.when({ ...app, labeling: { on: true } }) && !t.when({ ...app, mode: 'edit' }));
  t.run(app); assert.equal(vals['tracking.skeleton'], true); assert.ok(t.checked(app));
  t.run(app); assert.equal(vals['tracking.skeleton'], false);
});
