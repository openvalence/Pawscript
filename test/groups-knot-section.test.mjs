// paw-njnf: the knot is a section of the penis group, not a group of its own. The owner's "you paint the penis, then the knot
// within that group, it won't need assigned, and it's not required, an absence means no knot". The knot brush (K) paints it
// inside the penis only; Track sends it on the penis entry (v4.54; paw-h09vt: again, after taxonomy v3 split it off); old projects' knot groups on a penis are folded into it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldSections, sectionOf, withSection, trackGroups, splitSection, encodeMask, decodeMask, inPoly, polyArea, PICK_PARTS, PARTS } from '../src/features/tracking/groups.js';
import { GENITALS, TARGETS } from '../src/features/tracking/figure.js';
import { proposalOf } from '../src/features/tracking/autoname.js';
import { ARM } from '../src/features/timeline/mod-runs.js';
import { fromScenes } from './timeline-fixtures.mjs';
import { fusionGroups } from '../src/lib/fusion.js';
import { channelOf } from '../src/lib/runs.js';

const W = 80, H = 45, size = { w: W, h: H };
const rect = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return a; };
const sq = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
const grp = (name, who, part, r, t = 1000) => ({ name, who, part, poly: sq(...r), pinned: true, t_ms: t, source: 'user', mask: encodeMask({ w: W, h: H, a: rect(...r) }) });

test('a knot is a secondary of the penis that A can also name stand-alone (the shaft inside): the picker offers it on the penis, the modifiers do not', () => {
  assert.ok(PARTS.includes('knot') && PICK_PARTS.includes('knot') && TARGETS.some((t) => t.part === 'knot'));
  assert.ok(!GENITALS.includes('knot'), 'a secondary drawn on the penis, not a genital of its own');
  assert.deepEqual(proposalOf({ part: [{ part: 'knot', p: 0.9 }, { part: 'penis', p: 0.1 }], conf: 0.9, auto: true }).parts.map((x) => x.part), ['knot', 'penis']);
  assert.ok(!ARM.knotting.some(([, p]) => p === 'knot'));
});

test('foldSections: a knot group on a penis of the same character and frame becomes its section; others stay as they are', () => {
  const pen = grp('c2_penis', 'c2', 'penis', [20, 10, 60, 20]), knot = grp('c2_knot', 'c2', 'knot', [22, 8, 30, 22]);   // a bulge a bit wider than the shaft
  const r = foldSections([pen, knot]);
  assert.deepEqual(r.folded, ['c2_knot']); assert.equal(r.list.length, 1);
  const p = r.list[0], sec = sectionOf(p, size), m = decodeMask(p.mask).a;
  assert.equal(p.name, 'c2_penis'); assert.ok(sec[15 * W + 25] >= 0.5 && sec[15 * W + 45] < 0.5, 'the section is the knot');
  assert.ok(m[9 * W + 25] < 0.5 && sec[9 * W + 25] >= 0.5, "a secondary may reach outside its owner: the penis' own mask is left as it was");
  assert.equal(foldSections([pen, grp('c1_knot', 'c1', 'knot', [22, 8, 30, 22])]), null, "another character's knot: left alone");
  assert.equal(foldSections([pen, grp('c2_knot', 'c2', 'knot', [70, 30, 78, 40])]), null, 'far from the penis: left alone');
  assert.equal(foldSections([pen, { ...knot, t_ms: 5000 }]), null, 'another frame: left alone');
  assert.equal(foldSections([pen]), null);
  const touching = foldSections([pen, grp('c2_knot', 'c2', 'knot', [61, 10, 66, 20])]);
  assert.ok(touching, 'abutting (within 2 px) folds too');
});

test('trackGroups: a penis keeps its knot (paw-h09vt, v4.54): the whole outline and the section as `knot`, no knot group; none: as before', () => {
  const pen = grp('c2_penis', 'c2', 'penis', [20, 10, 60, 20]), scenes = (gs) => [{ start_ms: 0, end_ms: 10000, groups: gs }];
  const plain = trackGroups(fromScenes(scenes([pen])), 0, 10000);
  assert.deepEqual(plain.map((g) => g.name), ['c2_penis']); assert.equal(plain[0].knot, undefined, 'no knot painted: no knot sent');
  const withSec = withSection(pen, rect(20, 10, 30, 20), size), sent = trackGroups(fromScenes(scenes([withSec])), 0, 10000);
  assert.deepEqual(sent.map((g) => g.name), ['c2_penis'], 'no knot group: SAM and the points get the whole shaft');
  assert.deepEqual(sent[0].poly, pen.poly, 'the full outline');
  assert.ok(sent[0].knot.length === 1 && inPoly(sent[0].knot[0], 25 / W, 15 / H) && !inPoly(sent[0].knot[0], 45 / W, 15 / H), 'the section as v4.54 outlines');
  assert.ok(sent[0].knot[0].every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1));
  const toy = withSection(grp('y1_penis', 'y1', 'penis', [20, 10, 60, 20]), rect(20, 10, 30, 20), size), ty = trackGroups(fromScenes(scenes([toy])), 0, 10000);
  assert.deepEqual(ty.map((g) => g.name), ['y1_penis'], "a toy's shaft likewise"); assert.ok(ty[0].knot?.length);
  assert.equal(trackGroups(fromScenes(scenes([{ ...withSec, pinned: false }])), 0, 10000)[0].knot, undefined, 'unpinned: no section');
  const old = trackGroups(fromScenes(scenes([pen, grp('c2_knot', 'c2', 'knot', [22, 10, 30, 20])])), 0, 10000);
  assert.deepEqual(old.map((g) => g.name), ['c2_penis', 'c2_knot'], 'a stand-alone knot group (a knot with the shaft inside) is tracked as the group it is');
  const knot2 = fusionGroups({ channels: Object.fromEntries(['sem_c2_knot2_x', 'sem_c2_knot2_y'].map((k) => [k, channelOf([[0, 0.5]])])) });
  assert.deepEqual(knot2.map((g) => [g.who, g.part]), [['c2', 'knot']], "a repeat penis' section (sidecar c2_knot2) is fusion's knot part like c2_knot (act-chips reads names the same way: splitName)");
  const apart = trackGroups(fromScenes(scenes([pen, grp('c2_knot', 'c2', 'knot', [70, 30, 78, 40])])), 0, 10000);
  assert.deepEqual(apart.map((g) => g.name), ['c2_penis', 'c2_knot'], 'a knot group not on a penis keeps working as before');
  // every other secondary splits (taxonomy v3): a long tongue never drags its head; a hand's fingers keep the hand's side and repeat
  const head = withSection(grp('c1_head', 'c1', 'head', [10, 5, 30, 25]), rect(25, 15, 30, 25), size);
  const hd = trackGroups(fromScenes(scenes([head])), 0, 10000);
  assert.deepEqual(hd.map((g) => g.name), ['c1_head', 'c1_tongue']); assert.ok(!inPoly(hd[0].poly, 27.5 / W, 20 / H));
  const hand = withSection({ ...grp('c2_hand_r2', 'c2', 'hand', [40, 30, 60, 40]), side: 'r' }, rect(55, 30, 60, 40), size);
  assert.equal(splitSection(hand).section.name, 'c2_fingers_r2'); assert.equal(splitSection(hand).section.side, 'r');
  assert.equal(splitSection(pen), null);
});

test('a zone painted over nearly all of its part: the part is tracked whole, never as the sliver around it', () => {
  const sent = (r) => trackGroups(fromScenes([{ start_ms: 0, end_ms: 10000, groups: [withSection(grp('c1_torso', 'c1', 'torso', [20, 10, 60, 40]), rect(...r), size)] }]), 0, 10000);
  const area = (g) => polyArea(g.poly), full = polyArea(sq(20, 10, 60, 40));
  for (const r of [[20, 10, 60, 39], [21, 11, 59, 39], [20, 10, 60, 40]]) {
    const [torso, zone] = sent(r);
    assert.deepEqual([torso.name, zone.name], ['c1_torso', 'c1_stomachbulge']);
    assert.ok(area(torso) > 0.9 * full, `${r}: the torso sent is ${(area(torso) / full).toFixed(3)} of the painted one`);
    assert.ok(area(zone) > 0.8 * full);
  }
  const [torso] = sent([20, 10, 40, 40]);   // half of it: split, as before
  assert.ok(area(torso) < 0.6 * full && !inPoly(torso.poly, 30 / W, 25 / H));
});

// ---- the store
async function tool() {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
    const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), GJ = await server.ssrLoadModule('/src/features/tracking/groups.js');
    const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
    doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4' };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
    app.tracking = T.trackingFor(app); app.mode = 'track';
    app.player.timeMs = 1000;
    const G = GS.groupsFor(app), toasts = [];
    app.toast = (m) => toasts.push(m);
    G.toggle(true);
    return { server, app, G, GJ, toasts };
  } catch (e) { server.close(); throw e; }   // paw-us5qj: a load that throws leaves no server behind; not awaited: with a module that never finishes loading, close() never returns
}
const line = (G, x0, x1, y, erase = false) => { if (!G.begin(x0, y, erase)) return false; for (let i = 1; i <= 20; i++) G.move(x0 + ((x1 - x0) * i) / 20, y); G.end(); return true; };

test('the secondary brush paints the knot on the penis: no new group, never outside it, Shift erases it, undo takes it back', async () => {
  const t = await tool();
  try {
    const { G, app, GJ } = t, { w, h } = G.size, at = (a, nx, ny) => a[Math.floor(ny * h) * w + Math.floor(nx * w)];
    assert.ok(line(G, 0.3, 0.6, 0.5));   // a stroke: a group
    const k0 = G.groups.length - 1;
    G.assign(k0, { who: 'c2', part: 'penis' });
    assert.equal(G.groups[k0].name, 'c2_penis');
    const n = G.groups.length, steps = app._history.entries.length;
    G.toggleKnot(true);
    assert.ok(line(G, 0.25, 0.4, 0.5));   // starts off the penis' end, runs onto it
    assert.equal(G.groups.length, n, 'no new group'); assert.equal(app._history.entries.length, steps + 1, 'one undo step');
    const p = G.groups[k0], sec = GJ.sectionOf(p, G.size), pen = G.maskFor(p).a;
    assert.ok(at(sec, 0.35, 0.5) >= 0.5, 'the knot is painted'); assert.ok(at(sec, 0.55, 0.5) < 0.5, 'only where the brush went');
    assert.ok(at(sec, 0.26, 0.5) < 0.5 && at(pen, 0.26, 0.5) < 0.5, 'a knot never reaches outside its penis (owner ruling 2026-11-21: only the tongue escapes)');
    assert.equal(p.name, 'c2_penis'); assert.ok(!G.groups.some((g) => /knot/.test(g.name)), 'never a knot group');
    const sent = GJ.trackGroups(app.doc.timeline, 0, 30000);
    assert.ok(!sent.some((x) => x.part === 'knot') && sent.find((x) => x.name === 'c2_penis').knot?.length, 'Track gets the section on the penis (v4.54)');
    assert.ok(line(G, 0.3, 0.38, 0.5, true), 'Shift erases the knot');
    assert.ok(at(GJ.sectionOf(G.groups[k0], G.size) || new Float32Array(w * h), 0.34, 0.5) < 0.5);
    assert.ok(G.maskFor(G.groups[k0]).a[Math.floor(0.5 * h) * w + Math.floor(0.34 * w)] >= 0.5, 'the penis itself untouched');
    app.undo();
    assert.ok(at(GJ.sectionOf(G.groups[k0], G.size), 0.34, 0.5) >= 0.5, 'undo: back');
    // with another part active (one without a secondary), a secondary stroke off any owner: nothing (the cursor says why); an unnamed
    // group would take a pending one (test/secondary-pending.test.mjs)
    G.toggleKnot(false);
    assert.ok(line(G, 0.8, 0.9, 0.15));   // another group, active now
    G.assign(G.groups.length - 1, { who: 'c2', part: 'thigh', side: 'l' });
    const n2 = G.groups.length;
    G.toggleKnot(true);
    assert.equal(G.begin(0.85, 0.15, false), false, 'not on a penis: no stroke'); assert.equal(G.groups.length, n2);
    G.pick(k0);
    // the plain brush erasing the penis takes the section with it there
    G.toggleKnot(false);
    assert.ok(line(G, 0.3, 0.38, 0.5, true));
    const sec2 = GJ.sectionOf(G.groups[k0], G.size);
    assert.ok(!(sec2 && at(sec2, 0.36, 0.5) >= 0.5), 'erasing the owner there takes the knot there with it (re-clipped)');
  } finally { await t.server.close(); }
});

test('the tool leaves a knot group on the penis as it is (a stand-alone secondary is the owner\'s choice; old projects fold on load)', async () => {
  const t = await tool();
  try {
    const { G, app, GJ, toasts } = t, { w, h } = G.size;
    const r = (x0, y0, x1, y1) => { const a = new Float32Array(w * h); for (let y = Math.round(y0 * h); y < Math.round(y1 * h); y++) for (let x = Math.round(x0 * w); x < Math.round(x1 * w); x++) a[y * w + x] = 1; return a; };
    const mk = (name, part, box) => ({ name, who: 'c2', part, poly: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], pinned: true, t_ms: 1000, source: 'user', mask: GJ.encodeMask({ w, h, a: r(...box) }) });
    G.toggle(false);
    app.doc.shots = [{ start_ms: 0, end_ms: 30000, groups: [mk('c2_penis', 'penis', [0.3, 0.45, 0.6, 0.55]), mk('c2_knot', 'knot', [0.32, 0.43, 0.38, 0.57])] }];
    G.toggle(true);
    assert.deepEqual(G.groups.map((g) => g.name), ['c2_penis', 'c2_knot']);
    assert.ok(!GJ.sectionOf(G.groups[0], G.size) && !toasts.some((m) => /section of the penis/.test(m)));
  } finally { await t.server.close(); }
});
