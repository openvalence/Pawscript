// The dataset painter's two keys: hold Space shows one character kind and side from the mouse's travel (groups.js peelAt), Tab smooths an edge one notch
// (grow.js smoothEdge). Pure functions only; GroupsOverlay.svelte wires them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARTS, INNER, RING, PEEL_STEP_PX, peelAt, encodeMask, decodeMask } from '../src/features/tracking/groups.js';
import { smoothEdge } from '../src/features/tracking/grow.js';

test('ring table: every part has a ring, torso is ring 1, a secondary rides with its owner', () => {
  for (const p of PARTS) assert.ok(Number.isInteger(RING[p]) && RING[p] >= 1 && RING[p] <= 5, `${p} has a ring`);
  assert.equal(RING.torso, 1);
  assert.equal(RING.breast, 1);
  for (const [owner, sec] of Object.entries(INNER)) assert.equal(RING[sec], RING[owner], `${sec} follows ${owner}`);
});

const PEEL_PARTS = ['torso', 'breast_l', 'neck', 'shoulder_l', 'thigh_r', 'tail', 'penis', 'knot', 'head', 'forearm_l', 'calf_r', 'hand_l', 'foot_r', 'body', 'other', 'thighs_l', 'paws_r'];
const peelGroups = ['c1', 'c2'].flatMap((w) => PEEL_PARTS.map((p) => ({ name: `${w}_${p}` }))).concat(['y1_hand_l', 'y1_penis', 'e1_tentacle_r', 'unassigned_1', 'ignore'].map((name) => ({ name })));
const S = PEEL_STEP_PX, pAt = (dx, dy) => peelAt(dx, dy, peelGroups);
const only = (w, parts) => PEEL_PARTS.filter((p) => parts.includes(p)).map((p) => `${w}_${p}`);
const R1 = ['torso', 'breast_l'], R2 = [...R1, 'neck', 'shoulder_l', 'thigh_r', 'tail', 'penis', 'knot', 'thighs_l'], R3 = [...R2, 'head', 'forearm_l', 'calf_r'], R4 = [...R3, 'hand_l', 'foot_r', 'paws_r'];

test('peelAt: vertical is staged core out, one ring per step, Top up and Bottom down', () => {
  const stages = [[S, 1, R1], [2 * S, 2, R2], [3 * S, 3, R3], [4 * S, 4, R4], [5 * S, 5, PEEL_PARTS], [1e6, 5, PEEL_PARTS]];
  for (const [px, ring, parts] of stages) {
    for (const [sign, kind, who] of [[-1, 'top', 'c2'], [1, 'bottom', 'c1']]) {
      assert.deepEqual(pAt(0, sign * px), { kind, side: null, ring, names: only(who, parts) }, `${kind} at ${px}`);
      if (px < 5 * S) assert.equal(pAt(0, sign * (px + S - 1)).ring, ring, 'ring holds until the next step');
    }
  }
});

test('peelAt: dead zone, side-only unchanged, vertical + side filters within the ring, toys only on side-only', () => {
  assert.deepEqual(pAt(0, 0), { kind: null, side: null, ring: 0, names: [] });
  assert.deepEqual(pAt(S - 1, -(S - 1)).names, [], 'inside both dead zones: the bare picture');
  assert.deepEqual(pAt(-S, 0).names, ['c1_breast_l', 'c1_shoulder_l', 'c1_forearm_l', 'c1_hand_l', 'c1_thighs_l', 'c2_breast_l', 'c2_shoulder_l', 'c2_forearm_l', 'c2_hand_l', 'c2_thighs_l', 'y1_hand_l'], 'left: every L part, all rings, no unsided ones');
  assert.equal(pAt(-S, 0).ring, 0);
  assert.deepEqual(pAt(S, 0).names, ['c1_thigh_r', 'c1_calf_r', 'c1_foot_r', 'c1_paws_r', 'c2_thigh_r', 'c2_calf_r', 'c2_foot_r', 'c2_paws_r', 'e1_tentacle_r']);
  assert.deepEqual(pAt(-S, -S), { kind: 'top', side: 'L', ring: 1, names: ['c2_breast_l'] });
  assert.deepEqual(pAt(-S, -2 * S).names, ['c2_breast_l', 'c2_shoulder_l', 'c2_thighs_l']);
  assert.deepEqual(pAt(S, 3 * S).names, ['c1_thigh_r', 'c1_calf_r']);
  assert.deepEqual(pAt(S, 5 * S).names, ['c1_thigh_r', 'c1_calf_r', 'c1_foot_r', 'c1_paws_r']);
  for (const [dx, dy] of [[0, -S], [0, 5 * S], [-S, -3 * S], [S, S]]) assert.ok(!pAt(dx, dy).names.some((n) => n.startsWith('y1_') || n.startsWith('e1_')), 'toys and tentacles never on a vertical pick');
  for (const [dx, dy] of [[0, -1e6], [0, 1e6], [-1e6, 0], [1e6, 0], [-S, -S], [S, S]]) { const n = pAt(dx, dy).names; assert.ok(!n.includes('unassigned_1') && !n.includes('ignore'), 'no character: never revealed'); }
  assert.deepEqual(pAt(undefined, undefined).names, []);
});
const W = 160, H = 96;
/** A wobbly disc (deterministic): radius r + amp * sin(k theta) + a hash jitter, binary coverage. */
function wobbly(cx, cy, r, amp = 2, k = 9) {
  const a = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, th = Math.atan2(dy, dx), j = (((x * 73856093) ^ (y * 19349663)) >>> 0) % 3 - 1;
    a[y * W + x] = Math.hypot(dx, dy) <= r + amp * Math.sin(k * th) + 0.7 * j ? 1 : 0;
  }
  return a;
}
const area = (a) => a.reduce((n, v) => n + (v >= 0.5 ? 1 : 0), 0);
const edge = (a) => { let n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (a[i] >= 0.5 && (a[i - 1] < 0.5 || a[i + 1] < 0.5 || a[i - W] < 0.5 || a[i + W] < 0.5)) n++; } return n; };
const store = (a) => decodeMask(encodeMask({ w: W, h: H, a })).a;   // what one press leaves in the document (16 levels)
const diff = (a, b) => a.reduce((n, v, i) => n + ((v >= 0.5) !== (b[i] >= 0.5) ? 1 : 0), 0);

test('smoothEdge: one notch keeps the area, rounds the wobble, never takes a px another region owns', () => {
  const a = wobbly(60, 48, 24), other = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 80; x < W; x++) other[y * W + x] = 1;   // a neighbor right where the disc's wobble reaches
  for (let i = 0; i < W * H; i++) if (other[i]) a[i] = 0;
  const out = smoothEdge(a, W, H, { others: [other] });
  assert.ok(Math.abs(area(out) - area(a)) <= 0.03 * area(a), `area ${area(a)} -> ${area(out)}`);
  assert.ok(edge(out) < edge(a), `edge px ${edge(a)} -> ${edge(out)}`);
  for (let i = 0; i < W * H; i++) if (other[i] && a[i] < 0.5) assert.equal(out[i], 0, 'never onto the neighbor');
  assert.equal(area(smoothEdge(new Float32Array(W * H), W, H)), 0, 'an empty mask stays empty');
});

test('smoothEdge: repeated passes converge, a clipped secondary stays inside its owner', () => {
  const owner = wobbly(70, 48, 20, 1.5, 7), inside = owner;
  let sec = wobbly(84, 48, 12, 2, 11);
  for (let i = 0; i < W * H; i++) if (owner[i] < 0.5) sec[i] = 0;
  const a0 = area(sec), steps = [];
  for (let n = 0; n < 30; n++) {
    const next = store(smoothEdge(sec, W, H, { inside }));
    for (let i = 0; i < W * H; i++) if (owner[i] < 0.5) assert.equal(next[i], 0, `pass ${n}: inside the owner`);
    steps.push(diff(sec, next));
    sec = next;
  }
  assert.ok(area(sec) >= 0.85 * a0, `area held over 30 passes: ${a0} -> ${area(sec)}`);
  assert.ok(steps.at(-1) <= 2 && steps.at(-1) <= steps[0], `converges: px changed per pass ${steps.join(',')}`);
});

test('the painter keys are wired: Tab smooths in the dataset painter, R in the video tool, Space peels in the painter only', () => {
  const src = readFileSync(new URL('../src/features/tracking/GroupsOverlay.svelte', import.meta.url), 'utf8');
  const tab = src.slice(src.indexOf('const tab = (e) =>'), src.indexOf("window.addEventListener('keydown', pk, true)"));
  assert.match(tab, /G\.labelMode && e\.key === 'Tab'/, 'Tab smooths in the dataset painter only');
  assert.match(tab, /!G\.labelMode && G\.on && eventChord\(e\) === 'R'/, 'R smooths in the video tool\'s paint mode');
  assert.match(tab, /keys\.uiNavigation/, 'keyboard navigation keeps its Tab');
  assert.match(tab, /\.gpick/, 'the part picker keeps its Tab');
  assert.match(tab, /G\.smoothActive\(\)/);
  assert.match(src, /if \(G\.labelMode\) \{ if \(!peel/, 'Space peels in the painter, peeks elsewhere');
  assert.match(src, /if \(G\.peek \|\| peel\) return true;/, 'no stroke starts while peeling');
});
