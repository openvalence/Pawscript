// The painter's seed skeleton (tracking/skeleton.js): a fixed armature fitted to the painted regions at one frame. Synthetic
// rectangle and capsule masks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../src/features/tracking/skeleton.js');
const GJ = await import('../src/features/tracking/groups.js');

const W = 320, H = 180;
const rect = (who, part, side, x0, y0, x1, y1, dx = 0) => {
  const a = new Float32Array(W * H);
  for (let y = y0; y < y1; y++) for (let x = x0 + dx; x < x1 + dx; x++) a[y * W + x] = 1;
  return { who, part, side, mask: { w: W, h: H, a } };
};
// a stick figure of rectangles: arms out to the sides, legs down
const stick = (who, dx = 0) => [
  rect(who, 'torso', null, 140, 40, 180, 110, dx), rect(who, 'neck', null, 154, 24, 166, 40, dx), rect(who, 'head', null, 150, 0, 170, 24, dx),
  rect(who, 'shoulder', 'l', 110, 44, 140, 54, dx), rect(who, 'forearm', 'l', 80, 44, 110, 54, dx), rect(who, 'hand', 'l', 62, 45, 80, 53, dx),
  rect(who, 'shoulder', 'r', 180, 44, 210, 54, dx), rect(who, 'forearm', 'r', 210, 44, 240, 54, dx), rect(who, 'hand', 'r', 240, 45, 258, 53, dx),
  rect(who, 'thigh', 'l', 142, 110, 158, 140, dx), rect(who, 'calf', 'l', 142, 140, 158, 165, dx), rect(who, 'foot', 'l', 132, 165, 158, 175, dx),
  rect(who, 'thigh', 'r', 162, 110, 178, 140, dx), rect(who, 'calf', 'r', 162, 140, 178, 165, dx), rect(who, 'foot', 'r', 162, 165, 188, 175, dx),
];
const jointOf = (f, id) => f.joints.find((j) => j.id === id);
const near = (j, x, y, tol = 2) => assert.ok(j && Math.abs(j.x * W - x) <= tol && Math.abs(j.y * H - y) <= tol, `${j?.id} at ${j && [j.x * W, j.y * H]}, want ${[x, y]}`);
const allParts = (fits) => fits.flatMap((f) => f.bones.map((b) => b.part));

test('a stick figure: joints where the rectangles meet, bones in the chain topology, nothing inferred', () => {
  const [f] = S.fitSkeleton(stick('c1'));
  assert.equal(f.who, 'c1');
  near(jointOf(f, 'c1_shoulder_l>c1_forearm_l'), 110, 49);
  near(jointOf(f, 'c1_forearm_l>c1_hand_l'), 80, 49);
  near(jointOf(f, 'c1_shoulder_r>c1_forearm_r'), 210, 49);
  near(jointOf(f, 'c1_thigh_l>c1_calf_l'), 150, 140);
  near(jointOf(f, 'c1_neck>c1_head'), 160, 24);
  for (const id of ['c1_torso.pelvic>c1_torso.thoracic', 'c1_torso.thoracic>c1_neck', 'c1_torso.thoracic>c1_shoulder_l', 'c1_torso.thoracic>c1_shoulder_r',
    'c1_torso.pelvic>c1_thigh_l', 'c1_torso.pelvic>c1_thigh_r', 'c1_calf_l>c1_foot_l', 'c1_calf_r>c1_foot_r']) assert.ok(jointOf(f, id), id);
  assert.equal(f.joints.filter((j) => j.inferred).length, 0);
  assert.equal(f.bones.filter((b) => b.inferred).length, 0);
  // every bone end is a listed point; a limb's bone runs joint to joint
  const ids = new Set(f.joints.map((j) => j.id));
  for (const b of f.bones) assert.ok(ids.has(b.a) && ids.has(b.b), `${b.a} - ${b.b}`);
  assert.ok(f.bones.some((b) => b.part === 'forearm' && b.a === 'c1_shoulder_l>c1_forearm_l' && b.b === 'c1_forearm_l>c1_hand_l'));
  assert.equal(f.bones.filter((b) => b.part === 'torso').length, 2);
});

test('a forearm painted away from its upper arm: each ends on its own paint, a link between them; too long a link is not drawn', () => {
  const regs = [rect('c1', 'torso', null, 140, 40, 180, 110), rect('c1', 'shoulder', 'l', 145, 20, 155, 40),
    rect('c1', 'forearm', 'l', 180, 85, 215, 95), rect('c1', 'hand', 'l', 215, 83, 228, 97)];
  const [f] = S.fitSkeleton(regs), el = jointOf(f, 'c1_shoulder_l>c1_forearm_l'), up = f.bones.find((b) => b.id === 'c1_shoulder_l');
  const fa = f.bones.find((b) => b.part === 'forearm' && !b.link), link = f.bones.find((b) => b.id === 'c1_shoulder_l>c1_forearm_l~');
  assert.notEqual(up.b, el.id, 'the upper arm ends on its own paint');
  assert.equal(fa.a, el.id, 'the forearm starts on its own paint');
  assert.ok(el.x * W > 178 && el.x * W < 186 && Math.abs(el.y * H - 90) < 2, `the forearm's head at its near end, ${[el.x * W, el.y * H]}`);
  assert.ok(link && link.a === up.b && link.b === el.id, 'a link from the upper arm\'s tail to the forearm\'s head');
  assert.ok(!fa.off && !fa.inferred, 'the forearm is its own painted part');
  assert.ok(!f.bones.find((b) => b.part === 'hand').off);
});

test('a forearm hidden entirely: an inferred forearm bridges the shoulder\'s tail to the hand\'s head', () => {
  const regs = stick('c1').filter((r) => !(r.part === 'forearm' && r.side === 'l'));
  const [f] = S.fitSkeleton(regs), elbow = jointOf(f, 'c1_shoulder_l>c1_forearm_l'), wrist = jointOf(f, 'c1_forearm_l>c1_hand_l');
  assert.ok(elbow?.inferred && wrist?.inferred);
  const fa = f.bones.find((b) => b.part === 'forearm' && b.id === 'c1_forearm_l');
  assert.ok(fa?.bridge && fa.inferred && fa.a === elbow.id && fa.b === wrist.id);
  assert.equal(f.bones.find((b) => b.id === 'c1_shoulder_l').b, elbow.id);
  assert.equal(f.bones.find((b) => b.id === 'c1_hand_l').a, wrist.id);
  near(elbow, 110, 49); assert.ok(Math.abs(wrist.x * W - 80) <= 1.5, `wrist at ${wrist.x * W}`);
});

test('two entities stay separate', () => {
  const fits = S.fitSkeleton([...stick('c1', -60), ...stick('c2', 60)]);
  assert.deepEqual(fits.map((f) => f.who).sort(), ['c1', 'c2']);
  for (const f of fits) {
    const other = f.who === 'c1' ? 'c2_' : 'c1_';
    for (const j of f.joints) assert.ok(!j.id.includes(other), j.id);
    assert.equal(f.bones.length, S.fitSkeleton(stick(f.who)).flatMap((g) => g.bones).length);
  }
});

test('missing parts: a limb part between two painted ones is bridged by an inferred bone; no throw', () => {
  const regs = [rect('c1', 'torso', null, 140, 40, 180, 110), rect('c1', 'thigh', 'l', 142, 110, 158, 140), rect('c1', 'foot', 'l', 132, 165, 158, 175)];
  const [f] = S.fitSkeleton(regs), calf = f.bones.filter((b) => b.part === 'calf');
  assert.equal(calf.length, 1);
  assert.ok(calf[0].bridge && calf[0].inferred && calf[0].parent === 'c1_thigh_l');
  assert.equal(calf[0].a, f.bones.find((b) => b.id === 'c1_thigh_l').b, 'the bridge starts on the thigh\'s tail');
  assert.equal(calf[0].b, f.bones.find((b) => b.id === 'c1_foot_l').a, 'the foot\'s head is the bridge\'s tail');
  assert.equal(f.bones.find((b) => b.id === 'c1_foot_l').parent, 'c1_calf_l');
  assert.ok(jointOf(f, 'c1_thigh_l>c1_calf_l')?.inferred && jointOf(f, 'c1_calf_l>c1_foot_l')?.inferred);
  near(jointOf(f, 'c1_thigh_l>c1_calf_l'), 150, 140);
  assert.deepEqual(S.fitSkeleton([]), []);
  assert.deepEqual(S.fitSkeleton(null), []);
  const lone = S.fitSkeleton([rect('c1', 'hand', 'r', 10, 10, 20, 30)]);
  assert.equal(lone[0].bones.length, 1); assert.equal(lone[0].bones[0].part, 'hand');
  assert.deepEqual(S.fitSkeleton([{ who: 'c1', part: 'torso', side: null, mask: { w: W, h: H, a: new Float32Array(W * H) } }]), []);
  assert.doesNotThrow(() => S.fitSkeleton([rect('c1', 'neck', null, 5, 5, 6, 6), rect(null, 'torso', null, 0, 0, 9, 9), rect('c1', 'other', null, 0, 0, 9, 9)]));
});

test('every bone names a part of PARTS; the chain table never runs inward on the peel rings', () => {
  const fits = [stick('c1'), [rect('y1', 'penis', null, 10, 10, 60, 20), rect('y1', 'balls', null, 0, 5, 10, 25)], [rect('e1', 'tentacle', null, 10, 10, 200, 20)]].flatMap((r) => S.fitSkeleton(r));
  for (const p of allParts(fits)) assert.ok(GJ.PARTS.includes(p), p);
  for (const [child, [parent]] of Object.entries(S.LINKS)) {
    assert.ok(GJ.PARTS.includes(child) && GJ.PARTS.includes(parent), child);
    assert.ok(GJ.RING[child] >= GJ.RING[parent], `${child} on ${parent}`);
  }
  const want = { neck: 'torso', shoulder: 'torso', thigh: 'torso', tail: 'torso', head: 'neck', forearm: 'shoulder', hand: 'forearm', calf: 'thigh', foot: 'calf' };
  for (const [c, p] of Object.entries(want)) assert.equal(S.LINKS[c][0], p, c);
});

// ---- joint to joint, one continuous rig, rest lengths and tilt ----
const deg = (r) => (r * 180) / Math.PI;
const dirDeg = (f, b) => { const p = jointOf(f, b.a), q = jointOf(f, b.b); return deg(Math.atan2((q.y - p.y) * H, (q.x - p.x) * W)); };

// ---- the armature: bars across the spine, one stroke per bone, nothing long and invented ----
const cap = (who, part, side, x0, y0, x1, y1, w) => {
  const a = new Float32Array(W * H), dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5, t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L2));
    if (Math.hypot(x0 + t * dx - px, y0 + t * dy - py) <= w / 2) a[y * W + x] = 1;
  }
  return { who, part, side, mask: { w: W, h: H, a } };
};
// each open line drawn: [first point, last point] (markers are closed, dots are arcs)
const strokes = (fits) => {
  const segs = [];
  let cur = null;
  const ctx = { save() {}, restore() {}, setLineDash() {}, beginPath: () => { cur = { ps: [], closed: false }; segs.push(cur); }, moveTo: (x, y) => cur.ps.push([x, y]), lineTo: (x, y) => cur.ps.push([x, y]), stroke() {}, arc() {}, fill() {}, closePath: () => { cur.closed = true; } };
  S.drawSkeleton(ctx, { map: (x, y) => [x * W, y * H] }, fits, () => 'white', 'black');
  return segs.filter((g) => !g.closed && g.ps.length >= 2).map((g) => [g.ps[0], g.ps[g.ps.length - 1]]);
};
const vec = (f, id) => { const b = f.bones.find((x) => x.id === id), p = jointOf(f, b.a), q = jointOf(f, b.b); return [(q.x - p.x) * W, (q.y - p.y) * H]; };
const cosAng = (u, v) => (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1);

test('from behind, bent over: one root, each thigh reached from it by a link to where its paint begins, each bone drawn once', () => {
  // two big thighs that meet the torso only near its bottom center, calves splayed at the bottom corners, genitals down the middle
  const regs = [rect('c1', 'torso', null, 130, 30, 190, 88), cap('c1', 'thigh', 'l', 150, 92, 112, 150, 34), cap('c1', 'thigh', 'r', 170, 92, 208, 150, 34),
    cap('c1', 'calf', 'l', 104, 160, 40, 172, 14), cap('c1', 'calf', 'r', 216, 160, 280, 172, 14), cap('c1', 'taint', null, 160, 90, 160, 98, 6),
    cap('c1', 'balls', null, 160, 100, 160, 110, 12), cap('c1', 'penis', null, 160, 112, 160, 150, 9), cap('c1', 'tail', null, 160, 28, 150, 4, 8)];
  const [f] = S.fitSkeleton(regs), root = f.bones.find((b) => b.id === 'c1_torso.pelvic').a, R0 = jointOf(f, root);
  const heads = ['l', 'r'].map((side) => {
    const link = f.bones.find((b) => b.id === `c1_torso.pelvic>c1_thigh_${side}~`), th = f.bones.find((b) => b.id === `c1_thigh_${side}`);
    assert.ok(link && link.a === root && th.a === link.b, `the ${side} thigh is reached from the root`);
    return jointOf(f, th.a);
  });
  assert.ok(heads[0].x < R0.x && R0.x < heads[1].x, 'the root between the thighs\' heads');
  assert.ok(!f.bones.some((b) => ['taint', 'balls'].includes(b.part)), 'no bone for the genitals');
  assert.equal(f.joints.filter((j) => j.marker).length, 1, 'one marker: the balls on the penis root');
  const len = (b) => Math.hypot((jointOf(f, b.a).x - jointOf(f, b.b).x) * W, (jointOf(f, b.a).y - jointOf(f, b.b).y) * H);
  const drawn = f.bones.filter((b) => !b.off && !(b.link && len(b) < 1)), split = drawn.filter((b) => !b.link && !b.inferred && b.on0 > 0).length;
  const segs = strokes([f]);
  assert.equal(segs.length, drawn.length + split, 'one stroke per drawn bone (a bone partly off its paint: its dashed stretch apart)');
  const key = (g) => g.map((q) => q.map((v) => v.toFixed(1)).join(',')).sort().join('|');
  assert.equal(new Set(segs.map(key)).size, segs.length, 'no bone drawn twice');
});

test('the fan: detached parts far from the torso and a second character never draw long bones to one joint', () => {
  const regs = [cap('c1', 'torso', null, 160, 70, 160, 120, 34), cap('c1', 'hand', 'l', 28, 20, 34, 20, 8), cap('c1', 'hand', 'r', 288, 18, 294, 18, 8),
    cap('c1', 'foot', 'l', 56, 12, 64, 12, 7), cap('c1', 'head', null, 196, 10, 204, 10, 16), cap('c1', 'tail', null, 244, 30, 256, 30, 7),
    cap('c1', 'penis', null, 160, 124, 160, 140, 8), cap('c1', 'balls', null, 160, 120, 160, 124, 12),
    cap('c2', 'torso', null, 60, 120, 60, 170, 30), cap('c2', 'hand', 'r', 146, 15, 154, 15, 8), cap('c2', 'calf', 'l', 120, 24, 120, 36, 9)];
  const fits = S.fitSkeleton(regs);
  assert.deepEqual(fits.map((f) => f.who).sort(), ['c1', 'c2']);
  for (const f of fits) {
    const torso = f.bones.filter((b) => b.part === 'torso').reduce((t, b) => t + b.rest, 0) * H;
    for (const g of strokes([f])) {
      const L = Math.hypot(g[1][0] - g[0][0], g[1][1] - g[0][1]);
      assert.ok(L <= 1.2 * torso, `${f.who}: a drawn stroke ${L.toFixed(1)} px, the torso ${torso.toFixed(1)} px`);
    }
    const ends = new Map();
    for (const g of strokes([f])) for (const q of g) { const k = q.map((v) => v.toFixed(1)).join(','); ends.set(k, (ends.get(k) || 0) + 1); }
    assert.ok(Math.max(...ends.values()) <= 4, `${f.who}: no hub where many bones converge (${Math.max(...ends.values())})`);
  }
});

test('thighs not tracked and the calves far away: no thigh bridged across the frame, the calves end alone', () => {
  const regs = [rect('c1', 'torso', null, 135, 30, 185, 75), cap('c1', 'calf', 'l', 60, 160, 22, 170, 16), cap('c1', 'calf', 'r', 260, 160, 298, 170, 16)];
  const [f] = S.fitSkeleton(regs);
  const thighs = f.bones.filter((b) => b.part === 'thigh' && !b.link);
  assert.equal(thighs.length, 2, 'the bridges exist');
  assert.ok(thighs.every((b) => b.off), 'and are too long for the thighs\' rest: not drawn');
  assert.ok(f.bones.filter((b) => b.link && b.chain).every((b) => b.off), 'nor their half of the hip bar');
  assert.ok(f.bones.filter((b) => b.part === 'calf').every((b) => !b.off), 'the calves draw on their own');
});

// ---- the pelvis is the root, solved first from the parts around it ----
const rootOf = (f) => jointOf(f, f.bones.find((b) => b.key === 'torso_pelvic').a);
const px2 = (j) => [j.x * W, j.y * H];
// a chest seen alone (wider than tall), the neck and head above it, two thighs below with a gap, calves under them
const chestOnly = (who = 'c1', thighs = ['l', 'r']) => [rect(who, 'torso', null, 130, 30, 190, 58), rect(who, 'neck', null, 154, 18, 166, 30), rect(who, 'head', null, 150, 2, 170, 18),
  ...(thighs.includes('l') ? [cap(who, 'thigh', 'l', 146, 104, 132, 148, 16), cap(who, 'calf', 'l', 131, 152, 128, 176, 11)] : []),
  ...(thighs.includes('r') ? [cap(who, 'thigh', 'r', 174, 104, 188, 148, 16), cap(who, 'calf', 'r', 189, 152, 192, 176, 11)] : [])];

test('full torso and two thighs: the pelvis at the torso\'s bottom, between the thighs; the hips symmetric about it', () => {
  const [f] = S.fitSkeleton(stick('c1')), r = px2(rootOf(f));
  assert.ok(Math.abs(r[0] - 160) < 2 && r[1] > 100 && r[1] < 113, `pelvis at ${r}`);
  const hl = px2(jointOf(f, 'c1_torso.pelvic>c1_thigh_l')), hr = px2(jointOf(f, 'c1_torso.pelvic>c1_thigh_r'));
  assert.ok(Math.abs((hl[0] + hr[0]) / 2 - r[0]) < 0.5 && Math.abs(hl[1] - hr[1]) < 0.5 && hl[0] < r[0] && hr[0] > r[0], `hips ${hl} ${hr}`);
});

test('a chest alone and two thighs: the pelvis between the thighs\' proximal ends, past the chest, the hidden spine inferred', () => {
  const [f] = S.fitSkeleton(chestOnly()), r = px2(rootOf(f));
  assert.ok(Math.abs(r[0] - 160) < 4 && r[1] > 90 && r[1] < 112, `pelvis at ${r}, not at the chest's edge (y 58)`);
  const spine = f.bones.find((b) => b.key === 'torso_pelvic'), top = px2(jointOf(f, f.bones.find((b) => b.key === 'torso_thoracic').b));
  assert.ok(Math.abs(top[0] - 160) < 2 && top[1] < 34, `the chest end on the neck at ${top}`);
  assert.ok(spine.inferred, 'the stretch the paint does not show is inferred');
  for (const sd of ['l', 'r']) assert.ok(!f.bones.find((b) => b.id === `c1_thigh_${sd}`).off);
});

test('one thigh only: the pelvis at that thigh\'s proximal end', () => {
  const [f] = S.fitSkeleton(chestOnly('c1', ['l'])), r = px2(rootOf(f));
  assert.ok(Math.hypot(r[0] - 146, r[1] - 104) < 12, `pelvis at ${r}, the thigh's top near (146, 104)`);
});

test('a pair: the partner\'s entry pulls the pelvis toward it; never off the paint', () => {
  const alone = px2(rootOf(S.fitSkeleton(chestOnly())[0]));
  const partner = [cap('c2', 'torso', null, 60, 120, 60, 170, 30), cap('c2', 'balls', null, 80, 160, 86, 160, 10), cap('c2', 'penis', null, 90, 158, 160, 124, 8)];
  const fits = S.fitSkeleton([...chestOnly(), ...partner]), withEntry = px2(rootOf(fits.find((f) => f.who === 'c1')));
  const tip = [160, 124];
  assert.ok(Math.hypot(withEntry[0] - tip[0], withEntry[1] - tip[1]) < Math.hypot(alone[0] - tip[0], alone[1] - tip[1]) - 1, `${alone} -> ${withEntry}`);
});

test('an unassigned part hanging past the pelvis, pointing at it, is taken as the tail under its own name; one pointing away is not', () => {
  const tail = { ...cap(null, 'unassigned_', null, 160, 150, 154, 178, 9), name: 'unassigned_4' };
  const [f] = S.fitSkeleton([...chestOnly(), tail]), b = f.bones.find((x) => x.id === 'unassigned_4');
  assert.ok(b && b.part === 'tail' && b.key === 'tail', 'the tail, named as painted');
  assert.ok(f.bones.some((x) => x.link && x.b === b.a && x.a === rootOf(f).id), 'reached from the root');
  const across = { ...cap(null, 'unassigned_', null, 200, 120, 260, 122, 9), name: 'unassigned_5' };
  assert.ok(!S.fitSkeleton([...chestOnly(), across])[0].bones.some((x) => x.id === 'unassigned_5'), 'a part lying across is left alone');
});

// ---- occlusion: what lies over an inferred stretch decides it ----
// the owner's still: a Bottom on its back, its L calf and foot far up-left of the L thigh's knee end, a big unpainted cover over the gap
const gx = (x, y) => [23.7 + x * 0.1714, y * 0.1714];
const oc = (who, part, side, x0, y0, x1, y1, w) => cap(who, part, side, ...gx(x0, y0), ...gx(x1, y1), w * 0.1714);
const bottom = () => [oc('c1', 'torso', null, 770, 460, 950, 670, 150), oc('c1', 'neck', null, 1010, 740, 950, 690, 70), oc('c1', 'slit', null, 750, 435, 752, 437, 36),
  oc('c1', 'tail', null, 560, 690, 470, 640, 45), oc('c1', 'thigh', 'l', 590, 690, 665, 358, 120), oc('c1', 'calf', 'l', 300, 320, 310, 405, 60), oc('c1', 'foot', 'l', 180, 95, 300, 300, 55),
  oc('c1', 'thigh', 'r', 900, 505, 960, 230, 110), oc('c1', 'calf', 'r', 1010, 230, 1050, 15, 80)];
const coverLeg = () => oc('c2', 'thigh', 'r', 720, 230, 230, 560, 250);
const groundFrom = (mask, inside) => ({ w: W, h: H, a: Uint8Array.from(mask.a, (v) => (v ? inside : 2)) });

test('hierarchy is never skipped: a calf far from its thigh joins the thigh\'s knee end, never the root', () => {
  for (const regs of [bottom(), [...bottom(), coverLeg()]]) {
    const [f] = S.fitSkeleton(regs), calf = f.bones.find((b) => b.id === 'c1_calf_l');
    const into = f.bones.filter((b) => b.b === calf.a || b.a === calf.a).filter((b) => b !== calf);
    const root = f.bones.find((b) => b.key === 'torso_pelvic').a;
    assert.ok(into.length, 'the calf is joined');
    for (const b of into) assert.ok(b.a !== root && b.b !== root, `${b.id}: never to the root`);
    assert.equal(calf.parent === 'c1_thigh_l' || into.some((b) => b.id.startsWith('c1_thigh_l')), true, 'through the L thigh');
  }
});

test('under another character\'s paint the knee is hidden: the thigh runs on past its paint to it, the calf comes in from it, both dashed there', () => {
  const [f] = S.fitSkeleton([...bottom(), coverLeg()]), th = f.bones.find((b) => b.id === 'c1_thigh_l'), calf = f.bones.find((b) => b.id === 'c1_calf_l');
  const knee = jointOf(f, th.b);
  assert.equal(calf.a, th.b, 'one joint between them');
  assert.ok(knee.inferred, 'the knee is a hollow (inferred) joint');
  assert.ok(th.on1 > 0 && th.on1 < 1 && calf.in, 'dashed past the thigh\'s paint and up to the calf\'s');
  assert.ok(!th.off && !calf.off && !th.inferred && !calf.inferred, 'both drawn, solid on their paint');
});

test('the same cover known only as not background: hidden as well; over known background: the chain ends; nothing known: the length rule', () => {
  const leg = coverLeg().mask;
  const [hid] = S.fitSkeleton(bottom(), null, groundFrom(leg, 1));
  assert.equal(hid.bones.find((b) => b.id === 'c1_calf_l').a, hid.bones.find((b) => b.id === 'c1_thigh_l').b, 'not background: the hidden knee');
  const [open] = S.fitSkeleton(bottom(), null, groundFrom(leg, 2)), calfO = open.bones.find((b) => b.id === 'c1_calf_l');
  const linkO = open.bones.find((b) => b.link && b.b === calfO.a);
  assert.ok(!linkO || linkO.off, 'background between them: no link drawn, the chain ends');
  const [none] = S.fitSkeleton(bottom()), calfN = none.bones.find((b) => b.id === 'c1_calf_l'), linkN = none.bones.find((b) => b.link && b.b === calfN.a);
  assert.ok(linkN && linkN.a === none.bones.find((b) => b.id === 'c1_thigh_l').b, 'unknown: a link from the knee end, kept or dropped by length');
});

test('the ground from the picture: background-range colors 2, others 1, ignore 0; no ranges: nothing known', async () => {
  const { groundOf } = await import('../src/features/tracking/cards.js');
  const img = { w: 4, h: 2, data: new Uint8ClampedArray(32) };
  for (let i = 0; i < 8; i++) img.data.set(i % 4 < 2 ? [255, 255, 255, 255] : [200, 40, 40, 255], i * 4);
  const white = { c: [1, 0, 0], spread: [0.01, 0.01, 0.01] }, ign = { w: 2, h: 1, a: Float32Array.of(0, 0) };
  assert.deepEqual([...groundOf(img, [white], { w: 2, h: 1 }, [ign]).a], [2, 1]);
  assert.deepEqual([...groundOf(img, [white], { w: 2, h: 1 }, [{ w: 2, h: 1, a: Float32Array.of(1, 0) }]).a], [0, 1]);
  assert.equal(groundOf(img, [], { w: 2, h: 1 }), null);
});

test('a forearm with a hand: its proximal end is the one away from the hand; a shoulder painted in two pieces is one bone', () => {
  const regs = [cap('c2', 'hand', 'l', 200, 30, 206, 30, 12), cap('c2', 'forearm', 'l', 206, 40, 205, 76, 10), cap('c2', 'shoulder', 'l', 160, 48, 162, 52, 9), cap('c2', 'shoulder', 'l', 166, 14, 168, 20, 9)];
  const [f] = S.fitSkeleton(regs), fa = f.bones.find((b) => b.id === 'c2_forearm_l'), head = jointOf(f, fa.a);
  assert.ok(head.y * H > 65, `the forearm starts at its elbow end, away from the hand (${[head.x * W, head.y * H]})`);
  assert.equal(f.bones.filter((b) => b.part === 'shoulder' && !b.link).length, 1, 'one shoulder bone from two pieces');
});

test('the balls go to the penis root: the shaft\'s base is its end at the balls, the marker on that joint; the penis alone, no marker', () => {
  const pen = cap('c1', 'penis', null, 160, 116, 160, 150, 8), balls = cap('c1', 'balls', null, 154, 152, 166, 152, 12);
  const [f] = S.fitSkeleton([...stick('c1'), pen, balls]), b = f.bones.find((x) => x.part === 'penis' && !x.link), base = px2(jointOf(f, b.a));
  assert.ok(base[1] > 145, `the base at the balls' end (${base}), not the end nearer the torso`);
  const mk = f.joints.find((j) => j.marker);
  assert.ok(mk && Math.hypot(mk.x * W - base[0], mk.y * H - base[1]) < 0.5, 'the balls marker on the penis root');
  assert.ok(!S.fitSkeleton([...stick('c1'), pen])[0].joints.some((j) => j.marker), 'the penis alone: no balls marker');
});

test('a full painted body is one continuous rig: every bone\'s head is a point its parent ends on or links from', () => {
  const regs = [...stick('c1'), rect('c1', 'tail', null, 180, 100, 220, 106), rect('c1', 'penis', null, 157, 104, 163, 128), rect('c1', 'balls', null, 154, 100, 166, 106)];
  const [f] = S.fitSkeleton(regs), byId = new Map(f.bones.filter((b) => !b.link).map((b) => [b.id, b])), links = f.bones.filter((b) => b.link);
  let checked = 0;
  for (const b of byId.values()) {
    if (!b.parent) { assert.match(b.id, /torso\.pelvic$/); continue; }
    const p = byId.get(b.parent);
    assert.ok(p, `${b.id}: parent ${b.parent}`);
    const ok = p.b === b.a || links.some((l) => l.b === b.a && (l.a === p.a || l.a === p.b));
    assert.ok(ok, `${b.id} (head ${b.a}) is not on ${p.id} (${p.a} - ${p.b})`);
    checked++;
  }
  assert.ok(checked >= 17, `${checked} bones checked`);
  for (const id of ['c1_thigh_l', 'c1_calf_l', 'c1_forearm_r', 'c1_neck', 'c1_head']) assert.ok(!byId.get(id).inferred, id);
  // the chain parts share the point itself, no second point on top of it
  assert.equal(byId.get('c1_calf_l').a, byId.get('c1_thigh_l').b);
  assert.equal(byId.get('c1_neck').a, byId.get('c1_torso.thoracic').b);
  assert.equal(byId.get('c1_torso.thoracic').a, byId.get('c1_torso.pelvic').b);
  for (const b of f.bones) if (!b.link) assert.ok(b.rest > 0 && Number.isFinite(b.tilt) && b.tilt >= 0, b.id);
});

test('a still: rest lengths from the prior at the character\'s scale, one rest per paired bone, tilt from the shortfall', () => {
  // the right forearm painted at half length: foreshortened
  const regs = stick('c1').map((r) => (r.part === 'forearm' && r.side === 'r' ? rect('c1', 'forearm', 'r', 210, 44, 225, 54) : r.part === 'hand' && r.side === 'r' ? rect('c1', 'hand', 'r', 225, 45, 243, 53) : r));
  const [f] = S.fitSkeleton(regs), b = (id) => f.bones.find((x) => x.id === id);
  assert.equal(b('c1_forearm_l').rest, b('c1_forearm_r').rest, 'both sides share one rest');
  assert.ok(Math.abs(b('c1_forearm_l').proj - 30 / H) < 0.5 / H && Math.abs(b('c1_forearm_r').proj - 15 / H) < 0.5 / H);
  assert.ok(b('c1_forearm_l').rest >= 30 / H - 1e-9);
  const want = Math.acos(b('c1_forearm_r').proj / b('c1_forearm_r').rest);
  assert.ok(Math.abs(b('c1_forearm_r').tilt - want) < 1e-9 && deg(b('c1_forearm_r').tilt) > 55, `tilt ${deg(b('c1_forearm_r').tilt)}`);
  // a supplied template for the character replaces the prior
  const tpl = { c1: S.poolTemplates([{ bones: { forearm: { len: 30 / 70, n: 1e6 }, torso_pelvic: { len: 0.38, n: 1e6 }, torso_thoracic: { len: 0.62, n: 1e6 } } }]) };
  const [g] = S.fitSkeleton(regs, tpl), fl = g.bones.find((x) => x.id === 'c1_forearm_l');
  assert.ok(Math.abs(fl.rest - 30 / H) < 0.002 && fl.tilt < 0.1, `rest ${fl.rest * H} px`);
});

test('the penis: full length at its rest, the hidden share flagged; the knot section marked; on the shaft the bone ends at the entry and is the shaft overlay\'s', () => {
  const knot = new Float32Array(W * H); for (let y = 114; y < 118; y++) for (let x = 157; x < 163; x++) knot[y * W + x] = 1;
  const pen = { ...rect('c1', 'penis', null, 157, 104, 163, 122), knot };
  const [f] = S.fitSkeleton([...stick('c1'), pen]), b = f.bones.find((x) => x.part === 'penis' && !x.link);
  const p = jointOf(f, b.a), q = jointOf(f, b.b), full = Math.hypot((q.x - p.x) * W, (q.y - p.y) * H) / H;
  assert.ok(Math.abs(full - b.rest) < 1e-9, `full ${full} vs rest ${b.rest}`);
  assert.ok(b.seen < 1 && Math.abs(b.seen - b.proj / b.rest) < 1e-9, `seen ${b.seen}`);
  assert.ok(b.knot && Math.abs(b.knot[0] * b.rest * H - (114 - b.proj * 0 - p.y * H)) < 1.5 && Math.abs(b.knot[1] * b.rest * H - (118 - p.y * H)) < 1.5, `knot ${b.knot.map((t) => (t * b.rest * H).toFixed(1))} px from the base at ${p.y * H}`);
  const aspect = W / H, sh = { name: 'c1_penis', base: [0.5, 0.6], entry: [0.55, 0.7], w: 0.02 };
  assert.equal(S.penisRest([f], sh), b.rest, 'the rest length: the shaft preview\'s full length');
  assert.ok(Number.isNaN(S.penisRest([f], { ...sh, name: 'c2_penis' })));
  const g = S.onShaft([f], sh)[0], c = g.bones.find((x) => x.part === 'penis' && !x.link), a = jointOf(g, c.a), e = jointOf(g, c.b);
  assert.deepEqual([a.x, a.y], sh.base);
  assert.deepEqual([e.x, e.y], sh.entry, 'the bone ends on the entry: the inside is the shaft preview\'s');
  assert.equal(c.seen, 1, 'no hidden share');
  assert.equal(c.shaft, undefined, 'no hidden continuation');
  assert.equal(c.knot, undefined);
  assert.equal(S.onShaft([f], { ...sh, name: 'c2_penis' })[0], f, 'another character\'s shaft leaves it');
  assert.equal(S.onShaft([f], { ...sh, name: 'c1_forearm_r' })[0], f, 'a depth part is not the penis');
  // on the shaft the penis and its link are the shaft overlay's: the same strokes with or without them; alone (a still) it is drawn
  const nop = (x) => ({ ...x, bones: x.bones.filter((y) => y.part !== 'penis') });
  assert.equal(strokes([g]).length, strokes([nop(g)]).length);
  assert.ok(strokes([f]).length > strokes([nop(f)]).length);
});

test('tilt past TILT_RING draws a ring at the head', () => {
  const draw = (tilt) => { let arcs = 0; const ctx = { save() {}, restore() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc: () => arcs++, fill() {}, closePath() {} };
    S.drawSkeleton(ctx, { map: (x, y) => [x * 100, y * 100] }, [{ who: 'c1', joints: [{ id: 'a', x: 0, y: 0, conf: 1, dot: false }, { id: 'b', x: 0.1, y: 0, conf: 1, dot: false }], bones: [{ a: 'a', b: 'b', part: 'calf', rest: 0.3, tilt }] }], () => 'white', 'black');
    return arcs; };
  assert.equal(draw(0.5), 0); assert.equal(draw(1.2), 1);
});

test('rest pooling: the prior blends into measured evidence bone by bone', () => {
  const P = S.PRIOR;
  assert.deepEqual(S.poolTemplates([]).len, { ...P }, 'no evidence: the prior');
  const few = S.poolTemplates([{ bones: { forearm: { len: 0.8, n: 3 } } }]).len.forearm, lots = S.poolTemplates([{ bones: { forearm: { len: 0.8, n: 3000 } } }]).len.forearm;
  assert.ok(Math.abs(few - (3 / (3 + S.PRIOR_N)) * 0.8 - (S.PRIOR_N / (3 + S.PRIOR_N)) * P.forearm) < 1e-12, `few ${few}`);
  assert.ok(Math.abs(lots - 0.8) < 0.01 && few < lots, `lots ${lots}`);
  assert.equal(S.poolTemplates([{ bones: { forearm: { len: 0.8, n: 3000 } } }]).len.calf, P.calf, 'a bone never measured keeps the prior');
  assert.equal(S.poolTemplates([{ bones: { breast: { len: 0.3, n: 1 } } }]).len.breast, 0.3, 'a bone with no prior takes its evidence');
});

test('rest pooling over shots at different zoom: one template; a bone seen long only in shot B gives the right tilt in shot A', () => {
  const truth = { torso_pelvic: 0.38, torso_thoracic: 0.62, thigh: 0.62, forearm: 0.7 }, N = 400;
  const shot = (zoom, short) => Object.fromEntries(Object.entries(truth).map(([k, v]) => [k, Array.from({ length: N }, (_, i) => zoom * v * (k === short ? 0.5 : 0.75 + 0.25 * Math.cos(i / 9) ** 2))]));
  const A = shot(0.4, 'forearm'), B = shot(0.9, null);
  const mA = S.measureShot(A), mB = S.measureShot(B);
  assert.ok(Math.abs(mA.unit / mB.unit - 0.4 / 0.9) < 0.01, 'each shot solves its own scale');
  const pool = S.poolTemplates([mA, mB]);
  assert.ok(Math.abs(pool.len.thigh - 0.62) < 0.02, `thigh ${pool.len.thigh}`);
  const rA = S.restsFor(A, pool.len), rB = S.restsFor(B, pool.len);
  assert.ok(Math.abs(rA.thigh / rB.thigh - 0.4 / 0.9) < 0.01, 'one proportion, two zooms');
  const tilt = deg(Math.acos(Math.min(1, A.forearm[0] / rA.forearm)));
  assert.ok(Math.abs(tilt - 60) < 6, `forearm tilt in A ${tilt.toFixed(1)} deg, want ~60`);
  const alone = deg(Math.acos(Math.min(1, A.forearm[0] / S.restsFor(A, S.poolTemplates([mA]).len).forearm)));
  assert.ok(alone < tilt - 10, `shot A alone cannot see it (${alone.toFixed(1)} deg)`);
});
