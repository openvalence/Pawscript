// Label pictures reach the part's edge (owner 2026-11-21: "the SAM grow doesn't go to corners ... when making the dataset, but stay
// rounded for seeding"): the labeling workspace has its own paint margin (labeling.margin, 0) and its grow keeps SAM's corners; the
// scene tool keeps tracking.groups.margin (15 %) and its cleaning exactly as before. Generated shapes only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const load = (p) => server.ssrLoadModule(p);
const [M, GS, T, GJ, GR, SN] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/groups.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.js', '/src/features/tracking/grow.js', '/src/features/tracking/snap.js'].map(load));
test.after(() => server.close());

const W = 320, H = 180;
const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
/** A polygon's area coverage per mask px, 16 levels: SAM's ideal answer at the app's mask size (the sidecar area-averages its mask). */
const cover = (P, ss = 8) => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) if (inPoly(P, x + (i + 0.5) / ss, y + (j + 0.5) / ss)) n++; a[y * W + x] = Math.round((n / ss / ss) * 15) / 15; } return a; };
const rot = (cx, cy, w, h, deg) => { const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t); return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]); };
const taper = (x0, y0, x1, y1, w0, w1) => { const L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L, ny = (x1 - x0) / L; return [[x0 + (nx * w0) / 2, y0 + (ny * w0) / 2], [x1 + (nx * w1) / 2, y1 + (ny * w1) / 2], [x1 - (nx * w1) / 2, y1 - (ny * w1) / 2], [x0 - (nx * w0) / 2, y0 - (ny * w0) / 2]]; };
const SHAPES = { quad: rot(90, 90, 70, 44, 20), limb: taper(200, 30, 250, 150, 26, 10), thin: taper(30, 150, 140, 168, 4, 4), triangle: [[282, 20], [304, 26], [288, 46]] };
// the label grow's corner shortfall with no cleanup at all (da8eb88d): the cleanup may give up at most 0.3 px of it
const LABEL_CORNER = { quad: 0.92, limb: 0.58, thin: 0.66, triangle: 0.86 };
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** SAM-like noise: coverage +-0.2 around 0.5 in a 2 px band at the edge, and four 1 px tendrils 4 to 8 px long. */
function noisy(a, P) {
  const s = SN.signedDistance(a, W, H), b = Float32Array.from(a), [cx, cy] = ctr(P);
  for (let i = 0; i < W * H; i++) if (Math.abs(s[i]) <= 1) b[i] = Math.min(1, Math.max(0, 0.5 - s[i] * 0.3 + (rnd() - 0.5) * 0.4));
  for (let k = 0; k < 4; k++) { const t = rnd() * 2 * Math.PI, dx = Math.cos(t), dy = Math.sin(t); let x = cx, y = cy; while (s[Math.round(y) * W + Math.round(x)] < 0) { x += dx; y += dy; } const len = 4 + Math.floor(rnd() * 5); for (let n = 0; n < len; n++) { const X = Math.round(x + dx * n), Y = Math.round(y + dy * n); if (X >= 0 && Y >= 0 && X < W && Y < H) b[Y * W + X] = 1; } }
  return b.map((v) => Math.round(v * 15) / 15);
}
/** Outline roughness: turns of more than 25 degrees that reverse the previous one, per 100 px of the 0.5 contour (resampled every px). */
function reversals(a) {
  let n = 0, L = 0;
  for (const ch of SN.contours(SN.signedDistance(a, W, H), W, H)) {
    const p = [];
    for (const q of ch.p) if (!p.length || Math.hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]) >= 1) p.push(q);
    L += p.length;
    let last = 0;
    for (let i = 1; i + 1 < p.length; i++) { let t = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) - Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]); t = Math.atan2(Math.sin(t), Math.cos(t)); if (Math.abs(t) > 0.44) { if (last && Math.sign(t) !== last) n++; last = Math.sign(t); } }
  }
  return (100 * n) / Math.max(1, L);
}
const ctr = (P) => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
const bil = (s, x, y) => { const fx = Math.min(W - 1, Math.max(0, x - 0.5)), fy = Math.min(H - 1, Math.max(0, y - 0.5)), ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, X1 = Math.min(W - 1, ix + 1), Y1 = Math.min(H - 1, iy + 1); return (s[iy * W + ix] * (1 - u) + s[iy * W + X1] * u) * (1 - v) + (s[Y1 * W + ix] * (1 - u) + s[Y1 * W + X1] * u) * v; };
/** How far the mask a stops short of polygon P, mask px (> 0: inside the true edge): edge = mean along the sides (4 px off the corners), corner = mean at the corners. */
function reach(P, a) {
  const s = SN.signedDistance(a, W, H), e = [], c = [];
  for (let i = 0; i < P.length; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], L = Math.hypot(x1 - x0, y1 - y0);
    for (let t = 4; t <= L - 4; t += 0.5) e.push(bil(s, x0 + ((x1 - x0) * t) / L, y0 + ((y1 - y0) * t) / L));
    c.push(bil(s, x0, y0));
  }
  const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length;
  return { edge: mean(e), corner: mean(c) };
}

test('cleanMask: margin 0 with corners reaches the edge and the grid-limited corner; 15 % stops short as before', () => {
  for (const [name, P] of Object.entries(SHAPES)) {
    const a = cover(P), pos = [ctr(P)], grid = reach(P, a);
    const label = reach(P, GR.cleanMask(a, W, H, pos, { margin: 0, arms: true, corners: true }).a), scene = reach(P, GR.cleanMask(a, W, H, pos, { margin: 0.15, arms: true }).a);
    assert.ok(Math.abs(label.edge) <= 0.05, `${name}: label edge ${label.edge.toFixed(2)} px off`);
    assert.ok(label.corner <= LABEL_CORNER[name] + 0.3, `${name}: label corners ${label.corner.toFixed(2)} px short (the grid alone: ${grid.corner.toFixed(2)}, unsmoothed ${LABEL_CORNER[name]})`);
    assert.ok(scene.corner >= label.corner + 0.4, `${name}: the scene's 15 % still rounds (${scene.corner.toFixed(2)} vs ${label.corner.toFixed(2)})`);
    if (name === 'quad' || name === 'limb') assert.ok(scene.edge >= 0.3 && scene.corner >= 2.4, `${name}: the scene's inset ${scene.edge.toFixed(2)} / ${scene.corner.toFixed(2)}`);
  }
});

test('no spikes or teeth on a label picture: SAM-like noise and tendrils, and a seam against a neighbor, come out clean; corners keep their reach', () => {
  const lab = (a, P, others = []) => GR.cleanMask(a, W, H, [ctr(P)], { margin: 0, arms: true, corners: true, others }).a;
  for (const [name, P] of Object.entries(SHAPES)) {
    const a = noisy(cover(P), P), out = lab(a, P), r = reach(P, out), rough = reversals(out);
    assert.ok(rough <= 7, `${name}: ${rough.toFixed(1)} reversals per 100 px (unsmoothed 16 to 20)`);
    assert.ok(Math.abs(r.edge) <= 0.15 && r.corner <= LABEL_CORNER[name] + 0.45, `${name} noisy: edge ${r.edge.toFixed(2)}, corners ${r.corner.toFixed(2)}`);
  }
  const wave = []; for (let x = 150; x >= 40; x -= 2) wave.push([x, 95 + 4 * Math.sin(x / 6)]);
  const nb = cover([[40, 40], [150, 40], ...wave]).map((v) => (v >= 0.5 ? 1 : 0)), box = [[40, 85], [150, 85], [150, 140], [40, 140]];
  const sam = noisy(cover(box), box), label = lab(sam, box, [{ a: nb }]), scene = GR.cleanMask(sam, W, H, [ctr(box)], { margin: 0.15, arms: true, others: [{ a: nb }] }).a;
  assert.ok(reversals(label) <= 3 && reversals(label) < reversals(scene), `the seam: ${reversals(label).toFixed(1)} reversals per 100 px (the scene tool ${reversals(scene).toFixed(1)})`);
  assert.ok(label.every((v, i) => v < 0.5 || !nb[i]), 'never into the neighbor');
});

test('thin real parts survive the cleanup: a 4 px tail keeps its length; thinner noise goes (MIN_KEEP_W, TENDRIL_MIN)', () => {
  assert.equal(GR.MIN_KEEP_W, 3); assert.equal(GR.TENDRIL_MIN, 4);
  const tail = taper(30, 150, 140, 168, 4, 4), out = GR.cleanMask(cover(tail), W, H, [ctr(tail)], { margin: 0, corners: true }).a;
  let x1 = 0; for (let i = 0; i < out.length; i++) if (out[i] >= 0.5) x1 = Math.max(x1, i % W);
  assert.ok(x1 >= 138, `the 4 px tail reaches x ${x1} (its end at 140)`);
});

test('the scene cleaning is unchanged: the same pixels as before the label margin (digests from master 3d77ce86)', () => {
  const fnv = (a) => { let h = 2166136261; for (const v of a) { h ^= Math.round(v * 1e6); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
  const quad = [[52, 64], [118, 88], [103, 129], [37, 105]], a = cover(quad), other = { a: cover([[100, 60], [160, 60], [160, 100], [100, 100]]) };
  assert.equal(fnv(GR.cleanMask(a, W, H, [[78, 96]], { margin: 0.15, arms: true }).a), '98c41f1d');
  assert.equal(fnv(GR.cleanMask(a, W, H, [[78, 96]], { margin: 0.15, others: [other], stroke: cover([[70, 90], [80, 90], [80, 100], [70, 100]]) }).a), '8c8be6ab');
  assert.equal(fnv(GR.cleanMask(a, W, H, [[78, 96]], { margin: 0 }).a), '8fbbde9d', 'margin 0 without corners (the dial\'s own steps) as before');
});

function tool() {
  const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
  doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4' };
  const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
  const tr = (app.tracking = T.trackingFor(app));
  app.mode = 'track'; app.player.timeMs = 1000; app.toast = () => {};
  const G = GS.groupsFor(app);
  G.toggle(true);
  G.app.settings.set('tracking.groups.grow', true);
  tr.job = (label, req) => Promise.resolve({ result: { mask_wh: [W, H], masks: [{ mask: GJ.encodeMask({ w: W, h: H, a: cover(SHAPES.quad) }), score: 0.9, area: 0 }] } });
  const dab = async () => { const [x, y] = ctr(SHAPES.quad); assert.ok(G.begin(x / W, y / H, false)); G.end(); await new Promise((r) => setTimeout(r, 20)); return G.groups.at(-1); };
  return { app, G, dab };
}

test('grow on the same sharp shape: label pictures (margin 0) reach edges and corners, the scene (15 %) keeps its inset', async () => {
  const { G, dab } = tool();
  assert.equal(G.size.w, W); assert.equal(G.size.h, H);
  assert.equal(G.margin, 15, 'the scene tool keeps its default');
  const scene = reach(SHAPES.quad, G.maskFor(await dab()).a);
  G.remove(0);
  G.labelMode = true;
  assert.equal(G.margin, 0, 'label pictures: labeling.margin, default 0');
  const label = reach(SHAPES.quad, G.maskFor(await dab()).a);
  assert.ok(Math.abs(label.edge) <= 0.1 && label.corner <= LABEL_CORNER.quad + 0.3, `label: edge ${label.edge.toFixed(2)}, corners ${label.corner.toFixed(2)} px short`);
  assert.ok(scene.edge >= 0.3 && scene.corner >= 2.5, `scene: edge ${scene.edge.toFixed(2)}, corners ${scene.corner.toFixed(2)} px short`);
});

test('the margin acts on the setting of the context: labeling.margin in the workspace, tracking.groups.margin in a scene', async () => {
  const { app, G } = tool(), S = app.settings;
  const L = GS.groupsFor({ ...app, labeling: true, real: app, settings: S });
  L.labelMode = true;
  G.setMargin(G.margin + 5);
  assert.equal(S.get('tracking.groups.margin'), 20); assert.equal(G.margin, 20); assert.equal(L.margin, 0, 'the label margin did not move');
  L.setMargin(L.margin + 5); L.setMargin(L.margin + 5);
  assert.equal(S.get('labeling.margin'), 10); assert.equal(L.margin, 10); assert.equal(G.margin, 20, 'the scene margin did not move');
  L.setMargin(L.margin - 5); L.setMargin(L.margin - 5); L.setMargin(L.margin - 5);
  assert.equal(L.margin, 0, 'never below 0');
  G.setMargin(G.margin - 5);
  assert.equal(G.margin, 15);
});
