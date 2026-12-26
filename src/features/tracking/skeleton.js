// skeleton.js -- the seed skeleton of one painted still: a fixed armature per character, as a 3D model is rigged (root at the
// pelvis; spine pelvis to chest; neck; head; a shoulder bar across the chest, upper arm, forearm, hand each side; a hip bar across
// the pelvis, thigh, calf, foot each side; tail from the pelvis; the genitals a marker on the pelvis), fitted to the painted parts:
// each bone posed from its own part's long axis, joints shared parent to child, rest lengths and the tilt out of the picture plane
// (template.mjs GENERIC / templateOf / poolTemplates of the skeleton lab, trackers/experiments/motionlab/skeleton). Pure. The
// motion half over a tracked shot: skeleton-motion.js.
// Units inside: mask pixels (isotropic). Output x, y: 0..1 of the picture; lengths (proj, rest): frame heights (mask pixels /
// mask height), the unit lib/shaft.js uses for the shaft's length and width.
import { THRESHOLD, splitName } from './groups.js';

export const MIN_PTS = 3;          // a part with fewer pixels is a point part (no bone)
export const SPAN_FULL = 0.6;      // pixels spanning this share of the bone length pin both ends (conf 1)
export const SEED_SIGMA = 0.15;    // a joint farther than this share of the child's extent from both parts' paint is hidden
export const RESEAT_MIN = 0.3;     // a re-seated bone shorter than this share of its seed length keeps its seed ends
export const SKELETON_PLATE = 'rgba(8, 9, 11, .82)';   // the dark plate under the lines: GroupsOverlay's PLATE, the painter's drawing
export const DASH_CONF = 0.5;      // below this a joint or bone is drawn dashed
export const BOUNDARY_MAX = 256;   // boundary samples per part the contact search reads (strided): keeps the fit off pixel pairs
export const CONTACT_TOL = 1.5;    // mask px: boundary pairs within this of the closest pair make the contact
export const TOUCH = 3;            // mask px: parts this close touch, and their joint sits at the middle of the contact
export const INSET = 0.06;         // a bone stops this share of its part's extent inside the part's ends
export const GAP_JOIN = 0.2;       // a gap between two chain parts up to this share of the child's extent is closed at the parent's tail
export const MID_N = 3;            // points along a bone's part's centerline (the bone bends through them)
export const MID_OFF = 0.12;       // ... each at most this share of the bone's length off its chord (else the part runs across it)
export const NEAR_EV = 1;          // a part farther than this from the torso (torso lengths) does not pull the pelvis
export const TAIL_ELONG = 2;       // an unassigned part this elongated, pointing at the pelvis from past it, is taken as the tail
export const SPINE_END = 0.9;      // the torso's pelvic end at this share of its extent from its centroid, along the spine
export const CHEST_END = 0.6;      // the chest without a neck or shoulders to end on: this share, inside the torso
export const FULL = 0.7;           // a painted torso this long against the limbs' scale (torso lengths) shows its bottom end
// the pelvis solve's pulls: the thighs' proximal ends, a full torso's bottom end, the genitals, the tail root, a partner's entry
export const PULL = Object.freeze({ thigh: 3, torso: 2, genitals: 2, tail: 0.5, entry: 1 });
export const ENTRY_NEAR = 0.08;    // a partner's penis tip this close to a character's paint (share of the mask height) is an entry
export const BRIDGE_MAX = 1.25;    // an inferred bone, or a bridged chain, longer than this times its rest is not drawn
export const LINK_MAX = 0.5;       // a link longer than this share of the torso's length is not drawn (nothing known of what it crosses)
// what lies over an inferred stretch (its samples off its own two parts' paint): another painted part or known non-background (HIDDEN:
// the bone can be there, drawn up to HIDDEN_MAX of its rest), known background (OPEN: it would show, so it is not there), else unknown
export const OPEN_MAX = 0.25;      // more of the stretch than this over known background: OPEN
export const HIDDEN_MIN = 0.6;     // at least this much of it under cover: HIDDEN
export const HIDDEN_MAX = 1.5;     // a hidden bridge or link up to this times its rest (a link: LINK_MAX x this of the torso)
export const REST_Q = 0.9;         // a shot's rest evidence per bone: this quantile of its projected length over confident frames
export const SCALE_Q = 0.75;       // a character's scale without a measured torso: this quantile of measured / template over its bones
export const POOL_Q = 0.75;        // shots pooled per bone: this confident-frame-weighted quantile of their proportions (foreshortening only shortens)
export const PRIOR_N = 30;         // confident frames at which a bone's measured proportion and the prior weigh the same
export const TILT_RING = Math.PI / 3;   // a bone tilted past this draws a ring at its head (seen end on)

// child part -> [parent part, the torso end it sits on when the parent is the torso] (the lab's LINKS in v3 names; parts the
// painter stores as sections of their owner are not regions and are left out). A parent the entity lacks is skipped upward.
export const LINKS = {
  thigh: ['torso', 'pelvic'], calf: ['thigh'], foot: ['calf'],
  neck: ['torso', 'thoracic'], head: ['neck'],
  shoulder: ['torso', 'thoracic'], forearm: ['shoulder'], hand: ['forearm'],
  breast: ['torso', 'thoracic'],
  tail: ['torso', 'pelvic'], penis: ['torso', 'pelvic'], balls: ['torso', 'pelvic'], taint: ['torso', 'pelvic'],
  sheath: ['torso', 'pelvic'], slit: ['torso', 'pelvic'], anus: ['torso', 'pelvic'], clit: ['slit'],
};
const CONT = new Set(['calf', 'foot', 'forearm', 'hand', 'head', 'neck']);   // the head sits on the parent's tail (else hangs off by a link)
const TORSO_END = Object.fromEntries(Object.keys(LINKS).map((k) => { let p = k; while (LINKS[p] && LINKS[p][0] !== 'torso') p = LINKS[p][0]; return [k, LINKS[p]?.[1] || null]; }));
// the armature's parts (penis: a bone for its rest length, drawn by the shaft overlay, never as a bone); other parts have no bone
export const ARM = new Set(['torso', 'neck', 'head', 'shoulder', 'forearm', 'hand', 'thigh', 'calf', 'foot', 'tail', 'penis']);
export const GENITALS = new Set(['penis', 'sheath', 'balls', 'slit', 'clit', 'taint', 'anus']);   // a marker on the pelvis
const SKIP = new Set(['body', 'other']);
// The prior: the lab's GENERIC anthro proportions in torso lengths (pelvic + thoracic = 1); a bone's key drops its side, so a
// paired bone has one rest length for both sides. torso_a / torso_b: a torso with no child at either end, halves of unknown order.
export const PRIOR = Object.freeze({ torso_pelvic: 0.38, torso_thoracic: 0.62, torso_a: 0.5, torso_b: 0.5, thigh: 0.62, calf: 0.62, foot: 0.22,
  shoulder: 0.53, forearm: 0.53, hand: 0.19, neck: 0.22, head: 0.31, tail: 1.2, penis: 0.45, balls: 0.16, sheath: 0.16 });

const hyp = Math.hypot;
export const dist = (p, q) => hyp(p[0] - q[0], p[1] - q[1]);
export function segNear(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return [hyp(a[0] + t * dx - p[0], a[1] + t * dy - p[1]), t];
}
export function toLocal(p, a, b) {
  let dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  if (!(L2 > 1e-18)) { dx = 1; dy = 0; L2 = 1; }
  const rx = p[0] - a[0], ry = p[1] - a[1];
  return [(rx * dx + ry * dy) / L2, (-rx * dy + ry * dx) / L2];
}
export function fromLocal(u, v, a, b) {
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (!(dx * dx + dy * dy > 1e-18)) { dx = 1; dy = 0; }
  return [a[0] + u * dx - v * dy, a[1] + u * dy + v * dx];
}
const tf = (T, p) => (T ? [T.sc * p[0] - T.ss * p[1] + T.tx, T.ss * p[0] + T.sc * p[1] + T.ty] : p);
const mean = (ps) => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
const lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
function quantile(a, q) {
  const s = a.filter(Number.isFinite).sort((x, y) => x - y);
  if (!s.length) return NaN;
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

// one part's pixel centers (x, y interleaved) from its pieces' masks
function pixelsOf(masks) {
  let n = 0;
  for (const m of masks) for (let i = 0; i < m.a.length; i++) if (m.a[i] >= THRESHOLD) n++;
  const P = new Float64Array(2 * n);
  let j = 0;
  for (const m of masks) for (let i = 0; i < m.a.length; i++) if (m.a[i] >= THRESHOLD) { P[j++] = (i % m.w) + 0.5; P[j++] = Math.floor(i / m.w) + 0.5; }
  return P;
}

// a part: centroid, PCA axis and extent, boundary samples (pixels with a 4-neighbor outside the part, strided to BOUNDARY_MAX).
// grid: a zeroed W x H scratch, left zeroed
function measure(src, part, side, P, W, H, grid) {
  const n = P.length / 2;
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) { cx += P[2 * i]; cy += P[2 * i + 1]; }
  cx /= n || 1; cy /= n || 1;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = P[2 * i] - cx, dy = P[2 * i + 1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), u = [Math.cos(th), Math.sin(th)];
  const tr = (sxx + syy) / 2, disc = Math.sqrt(Math.max(0, tr * tr - (sxx * syy - sxy * sxy))), elong = Math.sqrt((tr + disc) / Math.max(tr - disc, 1e-9));
  let s0 = 0, s1 = 0;
  for (let i = 0; i < n; i++) { const t = (P[2 * i] - cx) * u[0] + (P[2 * i + 1] - cy) * u[1]; if (t < s0) s0 = t; if (t > s1) s1 = t; }
  const half = 0.5 * (Math.abs(u[0]) + Math.abs(u[1]));   // a pixel's footprint along either axis
  const idx = (i) => Math.floor(P[2 * i + 1]) * W + Math.floor(P[2 * i]);
  for (let i = 0; i < n; i++) grid[idx(i)] = 1;
  const edge = [];
  for (let i = 0; i < n; i++) {
    const x = Math.floor(P[2 * i]), y = Math.floor(P[2 * i + 1]), k = y * W + x;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !grid[k - 1] || !grid[k + 1] || !grid[k - W] || !grid[k + W]) edge.push(i);
  }
  for (let i = 0; i < n; i++) grid[idx(i)] = 0;
  const step = Math.max(1, Math.ceil(edge.length / BOUNDARY_MAX)), bnd = [];
  for (let k = 0; k < edge.length; k += step) bnd.push([P[2 * edge[k]], P[2 * edge[k] + 1]]);
  return { src, part, side, P, center: [cx, cy], u, s0: s0 - half, s1: s1 + half, ext: s1 - s0 + 2 * half, elong, bnd, kind: n < MIN_PTS ? 'point' : part === 'torso' ? 'torso' : 'stiff' };
}
const onAxis = (m, t) => [m.center[0] + t * m.u[0], m.center[1] + t * m.u[1]];

// where two parts meet: the boundary pairs within CONTACT_TOL of the closest pair -> {X (their midpoints' mean), pa, pc (each
// side's points' mean), d (the closest distance)}
function contact(mp, mc) {
  let d = Infinity;
  for (const p of mp.bnd) for (const c of mc.bnd) { const e = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (e < d) d = e; }
  d = Math.sqrt(d);
  const lim = (d + CONTACT_TOL) ** 2, A = [], C = [];
  for (const p of mp.bnd) for (const c of mc.bnd) if ((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 <= lim) { A.push(p); C.push(c); }
  const pa = mean(A), pc = mean(C);
  return { X: lerp(pa, pc, 0.5), pa, pc, d };
}
// how much of a bone the part's pixels span (the lab's conf at one frame)
function spanConf(m, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
  if (!(L2 > 1e-12) || m.kind === 'point') return 1;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < m.P.length; i += 2) { const t = ((m.P[i] - A[0]) * dx + (m.P[i + 1] - A[1]) * dy) / L2; if (t < lo) lo = t; if (t > hi) hi = t; }
  return Math.max(0, Math.min(1, (Math.min(1, hi) - Math.max(0, lo)) / SPAN_FULL));   // the share of the bone itself the paint covers
}

function pick(ms, m, part) {
  const cands = ms.filter((o) => o !== m && o.part === part);
  const pool = m.side ? (cands.some((o) => o.side === m.side) ? cands.filter((o) => o.side === m.side) : cands.filter((o) => !o.side)) : cands;
  return pool.length ? pool.reduce((b, o) => (dist(m.center, o.center) < dist(m.center, b.center) ? o : b)) : null;
}
const mkBone = (m, id, seg, key) => ({ id, m, part: m.part, side: m.side, seg, key, parent: null, s: { A: m.center, B: m.center, conf: 1 } });

// one character's armature. bones: [{id, m, part, side, seg, key, parent (bone | null), s: {A (head), B (tail), conf}, knotT?}];
// joints: [{id, kind 'cont' | 'offset' | 'bridge', parent, child, X (on the parent), Xc (on the child), inferred}], a bridge
// also {cont, idB, ids, parts, keys}: the missing parts between parent and child, drawn as inferred bones; marker: where the
// genitals' marker sits (the penis root when the balls are painted, else the pelvis when another genital part is) | null
const sub = (p, q) => [p[0] - q[0], p[1] - q[1]], dot = (p, q) => p[0] * q[0] + p[1] * q[1];
const ends2 = (m) => (m.kind === 'point' ? [m.center, m.center] : [onAxis(m, m.s0 + INSET * m.ext), onAxis(m, m.s1 - INSET * m.ext)]);
// the centerline of part m between A and B: MID_N points, each the middle of the part's pixels across the bone at that share
// (straight where the part has none)
function midline(m, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
  if (!(L > 1) || m.kind === 'point') return [];
  const n = MID_N, sum = new Float64Array(n), cnt = new Float64Array(n), half = 0.5 / (n + 1);
  for (let i = 0; i < m.P.length; i += 2) {
    const rx = m.P[i] - A[0], ry = m.P[i + 1] - A[1], t = (rx * dx + ry * dy) / L2, k = Math.round(t * (n + 1)) - 1;
    if (k < 0 || k >= n || Math.abs(t - (k + 1) / (n + 1)) > half) continue;
    sum[k] += (-rx * dy + ry * dx) / L; cnt[k]++;
  }
  const full = Math.max(...cnt);   // a band the part only grazes says nothing of its middle
  return Array.from({ length: n }, (_, k) => { const f = (k + 1) / (n + 1), v0 = cnt[k] >= 0.35 * full ? sum[k] / cnt[k] : 0, v = Math.abs(v0) <= MID_OFF * L ? v0 : 0; return [A[0] + f * dx - (v * dy) / L, A[1] + f * dy + (v * dx) / L]; });
}
const nearOf = (m, q) => { const [a, b] = ends2(m); return dist(a, q) <= dist(b, q) ? a : b; };
const farOf = (m, q) => { const [a, b] = ends2(m); return dist(a, q) <= dist(b, q) ? b : a; };
/** The convex hull of points ps ([[x, y]]), counterclockwise as inHull reads it. */
export function hull(ps) {
  const q = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of q) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of q.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** Point p inside hull h (hull()). */
export const inHull = (h, p) => h.length > 2 && h.every((a, i) => { const b = h[(i + 1) % h.length]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0; });
// P onto or between the painted parts: kept inside their hull, else the nearest point of it
function onPaint(P, parts) {
  const h = hull(parts.flatMap((m) => m.bnd));
  if (h.length < 3 || inHull(h, P)) return P;
  let best = h[0], bd = Infinity;
  h.forEach((a, i) => { const b = h[(i + 1) % h.length], [e, t] = segNear(P, a, b); if (e < bd) { bd = e; best = lerp(a, b, t); } });
  return best;
}
// a character's torso length (mask px) from its limbs against the prior proportions | NaN
function scaleOf(arm) {
  const est = arm.filter((m) => m.kind === 'stiff' && PRIOR[m.part] > 0 && !['torso', 'penis', 'tail'].includes(m.part)).map((m) => m.ext / PRIOR[m.part]);
  return quantile(est, SCALE_Q);
}
// the joint between a parent seen from Ph to Pt (a straight part: the joint lies on along its axis, never short of its paint) and a child
// reaching Cf at rest length rC: the first place along the parent's axis from Pt where the child, at its rest, reaches Cf; out of reach:
// the nearest place to Cf along that axis. Kept only if it is no farther than HIDDEN_MAX x rP from Ph and look() finds the stretch
// HIDDEN. -> the joint | null
function kneeOf(Ph, Pt, Cf, rP, rC, look) {
  const vis = dist(Ph, Pt);
  if (!(vis > 1e-6)) return null;
  const u = [(Pt[0] - Ph[0]) / vis, (Pt[1] - Ph[1]) / vis], w = sub(Cf, Ph), b = dot(u, w), disc = b * b - (dot(w, w) - rC * rC);
  const roots = disc >= 0 ? [b - Math.sqrt(disc), b + Math.sqrt(disc)].filter((t) => t >= vis) : [];
  const t = roots.length ? roots[0] : Math.max(vis, b);
  if (t > HIDDEN_MAX * Math.max(rP, vis)) return null;
  const K = [Ph[0] + t * u[0], Ph[1] + t * u[1]];
  return look(K).v === 'hidden' ? K : null;
}
const UNSEEN = () => ({ v: 'unknown', h: 0 });
function buildBody(ms, who, entry = null, spare = [], look = UNSEEN) {
  const bones = [], joints = [], lo = new Map(), hi = new Map(), arm = ms.filter((m) => ARM.has(m.part));
  for (const m of arm) if (m.kind !== 'torso') { const b = mkBone(m, m.src, '', m.part); bones.push(b); lo.set(m, b); }
  const rel = new Map();   // child part -> {m, pm, via, kind, c, end}
  for (const m of arm) {
    if (!LINKS[m.part]) continue;
    const via = []; let t = LINKS[m.part][0];
    while (t) { const pm = pick(arm, m, t); if (pm) { rel.set(m, { m, pm, via: via.length ? via : null }); break; } via.push(t); t = LINKS[t]?.[0]; }
  }
  const near = (r) => (r.via ? r.via[r.via.length - 1] : r.m.part);
  for (const r of rel.values()) {
    r.c = contact(r.pm, r.m);
    // a chain child apart from its parent by more than a paint gap hangs off it by a link (drawn dashed over the space between)
    r.kind = r.via ? 'bridge' : CONT.has(r.m.part) && (r.pm.kind === 'torso' || r.c.d <= TOUCH || r.c.d <= GAP_JOIN * r.m.ext) ? 'cont' : 'offset';
    r.end = r.pm.kind === 'torso' ? TORSO_END[r.m.part] : null;
  }
  // each part's two ends along its own long axis; the head is the end facing its parent, the tail the other; a part with a child of
  // its own has its tail at that child (a hand end is always distal)
  const ends = new Map(arm.map((m) => [m, ends2(m)]));
  const kidOf = (m) => [...rel.values()].find((q) => q.pm === m && !q.via);
  const nearEnd = (m, q) => { const [a, b] = ends.get(m); return dist(a, q) <= dist(b, q) ? a : b; };
  const farEnd = (m, q) => { const [a, b] = ends.get(m); return dist(a, q) <= dist(b, q) ? b : a; };
  // the pelvis is the root, solved first from the parts around it (each pulls, none decides): between the thighs' proximal ends
  // (the end away from the knee), the torso's bottom end when the painted torso has a full torso's proportion (a chest alone
  // gives its direction and puts the pelvis past its visible end), the balls (else the penis' near end), the other genitals, the
  // tail root, a partner's entry; kept on or between the character's painted torso, thighs and genitals. The spine runs from it to
  // the chest (the neck's contact, else between both shoulders' heads, else CHEST_END inside the torso). The penis root is the
  // shaft's end at the balls (the balls alone mark it); the balls' marker sits on it.
  const gen = ms.filter((m) => GENITALS.has(m.part)), balls = gen.find((m) => m.part === 'balls'), pen = arm.find((m) => m.part === 'penis');
  const root = pen && balls ? nearEnd(pen, balls.center) : balls ? balls.center : null, L = scaleOf(arm);
  const prox = (r, o) => { const k = kidOf(r.m); return k ? farEnd(r.m, k.c.X) : nearEnd(r.m, o); };
  const wm = (ev) => { let x = 0, y = 0, w = 0; for (const [q, k] of ev) { x += q[0] * k; y += q[1] * k; w += k; } return [x / w, y / w]; };
  const dir = (a, b) => { const v = sub(b, a), l = hyp(v[0], v[1]); return l > 1e-6 ? [v[0] / l, v[1] / l] : null; };
  const spine = new Map();
  let marker = null;
  for (const m of arm) {
    if (m.kind !== 'torso') continue;
    const mine = (part) => [...rel.values()].filter((r) => r.pm === m && !r.via && r.m.part === part);
    const neck = mine('neck')[0], sh = mine('shoulder'), th = mine('thigh'), tl = mine('tail')[0], two = (rs) => new Set(rs.map((r) => r.m.side)).size > 1;
    const C = neck ? (neck.c.d <= TOUCH ? neck.c.X : nearEnd(neck.m, m.center)) : two(sh) ? mean(sh.map((r) => nearEnd(r.m, m.center))) : null;
    const ev = [], gp = [...(balls ? [balls.center] : pen ? [nearEnd(pen, m.center)] : []), ...gen.filter((g) => g.part !== 'penis' && g.part !== 'balls').map((g) => g.center)];
    const close = (q) => m.bnd.some((b) => dist(b, q) <= NEAR_EV * (L > 0 ? L : m.ext)), thp = th.map((r) => prox(r, m.center)).filter(close), gpc = gp.filter(close), tr = tl && nearEnd(tl.m, m.center);
    if (thp.length) ev.push([mean(thp), PULL.thigh]);
    if (gpc.length) ev.push([mean(gpc), PULL.genitals]);
    if (tr && close(tr)) ev.push([tr, PULL.tail]);
    if (entry) ev.push([entry, PULL.entry]);
    const E = ev.length ? wm(ev) : null, d = (C && E && dir(C, E)) || (C && dir(C, m.center)) || (E && dir(m.center, E));   // chest -> pelvis
    let Hp, Ht, seg = ['pelvic', 'thoracic'];
    if (!d) { Hp = onAxis(m, m.s0); Ht = onAxis(m, m.s1); seg = ['a', 'b']; }
    else {
      let t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < m.P.length; i += 2) { const t = (m.P[i] - m.center[0]) * d[0] + (m.P[i + 1] - m.center[1]) * d[1]; if (t < t0) t0 = t; if (t > t1) t1 = t; }
      const on = (t) => [m.center[0] + d[0] * t, m.center[1] + d[1] * t], full = !(L > 0) || t1 - t0 >= FULL * L;
      if (full) ev.push([on(t1 * SPINE_END), PULL.torso]);
      let P = ev.length ? wm(ev) : on(t1 * SPINE_END);
      const tp = dot(sub(P, m.center), d);
      if (!full && tp < t1) P = [P[0] + d[0] * (t1 - tp), P[1] + d[1] * (t1 - tp)];
      Hp = onPaint(P, [m, ...th.map((r) => r.m), ...gen]);
      Ht = C || on(t0 * CHEST_END);
    }
    // no tail painted: an unassigned part past the pelvis, elongated, its near end pointing at the pelvis, is taken as the tail
    if (!tl && d && seg[0] === 'pelvic') {
      const t = spare.find((u) => !u.taken && u.elong >= TAIL_ELONG && (() => {
        const e = nearOf(u, Hp), v = sub(e, Hp), vl = hyp(v[0], v[1]), ax = sub(farOf(u, Hp), e), al = hyp(ax[0], ax[1]) || 1;
        return dot(v, d) > 0 && vl <= FULL * (L > 0 ? L : u.ext) && dot(ax, d) / al > 0.5;
      })());
      if (t) {
        t.taken = true; ends.set(t, ends2(t)); arm.push(t);
        const b = mkBone(t, t.src, '', 'tail'); b.part = 'tail'; bones.push(b); lo.set(t, b);
        rel.set(t, { m: t, pm: m, via: null, kind: 'offset', c: contact(m, t), end: 'pelvic' });
      }
    }
    const M = lerp(Hp, Ht, PRIOR.torso_pelvic / (PRIOR.torso_pelvic + PRIOR.torso_thoracic));
    const b0 = mkBone(m, `${m.src}.${seg[0]}`, seg[0], `torso_${seg[0]}`), b1 = mkBone(m, `${m.src}.${seg[1]}`, seg[1], `torso_${seg[1]}`);
    b0.s = { A: Hp, B: M, conf: spanConf(m, Hp, M) }; b1.s = { A: M, B: Ht, conf: spanConf(m, M, Ht) }; b1.parent = b0;
    bones.push(b0, b1); lo.set(m, b0); hi.set(m, b1);
    joints.push({ id: `${b0.id}>${b1.id}`, kind: 'cont', parent: b0, child: b1, X: M, Xc: M, inferred: false });
    const v = sub(Ht, Hp), vl = hyp(v[0], v[1]) || 1;
    spine.set(m, { Hp, Ht, n: [-v[1] / vl, v[0] / vl], L: L > 0 ? L : vl });
    if (!marker) marker = root || (gen.some((g) => g.part !== 'penis') ? Hp : null);
  }
  // joints parents first: off a torso's end, a child starts where its own paint begins (a thigh at its proximal end, away from the
  // knee; the penis at its root), reached from the pelvis or the chest by a link; a chain child at the contact when the two parts
  // touch, at the parent's tail across a paint gap, else at its own near end by a link
  const head = new Map(), tail = new Map();
  for (const m of arm) {
    if (m.kind === 'torso' || rel.has(m)) continue;
    const kid = [...rel.values()].find((r) => r.pm === m), [a, b] = ends.get(m);
    const h = kid ? farEnd(m, kid.c.X) : a;
    head.set(m, h); tail.set(m, h === a ? b : a);
  }
  const inPt = new Map();   // a child hanging off a hidden joint -> where its paint begins
  const depth = (m) => { const r = rel.get(m); return r && r.pm.kind !== 'torso' ? 1 + depth(r.pm) : 0; };
  for (const r of [...rel.values()].sort((x, y) => depth(x.m) - depth(y.m))) {
    const P = r.pm.kind === 'torso' ? (r.end === 'thoracic' ? hi : lo).get(r.pm) : lo.get(r.pm), C = lo.get(r.m);
    C.parent = P;
    let X, cover = null, hidden = false, from = null;
    if (r.pm.kind === 'torso') {
      const S = spine.get(r.pm), o = r.end === 'thoracic' ? S.Ht : S.Hp;
      X = r.kind !== 'offset' ? o : r.m.part === 'penis' && root ? root : prox(r, o);
      from = o;
    } else if (r.kind === 'offset') {
      // apart from its parent: the joint between them under cover, placed by both rest lengths (the side kept under cover), else a
      // link from the parent's tail to where the child's paint begins
      const Ph = head.get(r.pm), Pt = tail.get(r.pm), Cn = prox(r, Pt), Cf = farEnd(r.m, Cn);
      const rest = (m, a, b) => Math.max(L > 0 ? (PRIOR[m.part] || 0) * L : 0, dist(a, b));
      const K = kneeOf(Ph, Pt, Cf, rest(r.pm, Ph, Pt), rest(r.m, Cn, Cf), (k) => look([Pt, k, Cn], [r.pm, r.m]));
      if (K) { X = K; hidden = true; cover = 'hidden'; r.kind = 'cont'; inPt.set(r.m, Cn); }
      else { X = Cn; from = Pt; }
    } else X = r.c.d <= TOUCH ? r.c.X : tail.get(r.pm);
    const Xc = r.kind === 'bridge' ? nearEnd(r.m, X) : X;
    head.set(r.m, Xc); tail.set(r.m, farEnd(r.m, Xc));
    if (r.kind === 'bridge') {
      const parts = [...r.via].reverse(), side = r.m.side || '', ids = parts.map((p) => `${who}_${p}${side ? '_' + side : ''}`);
      joints.push({ id: `${P.id}>${ids[0]}`, idB: `${ids[ids.length - 1]}>${C.id}`, kind: 'bridge', cont: CONT.has(near(r)), parent: P, child: C, ids, parts, keys: parts, X, Xc, inferred: true, cover: look([X, Xc], [r.pm, r.m]).v });
    } else joints.push({ id: `${P.id}>${C.id}`, kind: r.kind, parent: P, child: C, X, Xc, inferred: hidden || (r.kind === 'cont' && r.c.d / 2 > SEED_SIGMA * Math.max(1, r.m.ext)),
      ...(hidden ? { hidden: true } : {}), cover: cover || (from && r.kind === 'offset' ? look([from, X], [r.pm, r.m]).v : null) });
  }
  for (const b of bones) {
    if (b.seg) continue;
    const m = b.m, k = joints.find((q) => q.parent === b && q.kind === 'cont');
    const A = m.kind === 'point' ? m.center : head.get(m), B = m.kind === 'point' ? m.center : k ? k.X : tail.get(m);
    b.s = { A, B, conf: spanConf(m, A, B) };
  }
  // a bone its part covers bends through the part's centerline; the spine's pelvic half is dashed up to where the torso's paint
  // begins, a bone running to or from a hidden joint dashed beyond its paint
  const span = (b) => {
    const { A, B } = b.s, dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1;
    let t0 = 1, t1 = 0;
    for (let i = 0; i < b.m.P.length; i += 2) { const t = ((b.m.P[i] - A[0]) * dx + (b.m.P[i + 1] - A[1]) * dy) / L2; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    return [Math.max(0, t0), Math.min(1, t1)];
  };
  for (const b of bones) {
    b.path = b.s.conf >= 1 ? midline(b.m, b.s.A, b.s.B) : [];
    const up = joints.find((q) => q.child === b), down = joints.find((q) => q.parent === b && q.hidden);
    if (b.seg === 'pelvic') b.on0 = span(b)[0];
    if (up?.hidden) b.in = inPt.get(b.m);
    if (down) b.on1 = span(b)[1];
    if (up?.hidden || down) { b.s.conf = Math.max(b.s.conf, DASH_CONF); b.path = []; }
  }
  return { bones, joints, marker };
}

/** After the joints moved (the motion half's refined joints, X in the parent's rest frame, Xc in the child's): bone ends back
 *  onto them, a child's head on its joint, a parent's tail on its chain child's. A bone that would turn or shrink below RESEAT_MIN
 *  of its seed keeps its seed ends. */
export function reseat({ bones, joints }) {
  const A = new Map(), B = new Map();
  for (const j of joints) {
    if (j.kind === 'bridge') continue;
    A.set(j.child, j.Xc || j.X);
    if (j.kind === 'cont') B.set(j.parent, j.X);
  }
  for (const b of bones) {
    const a = A.get(b) || b.s.A, e = B.get(b) || b.s.B, d0 = [b.s.B[0] - b.s.A[0], b.s.B[1] - b.s.A[1]], d1 = [e[0] - a[0], e[1] - a[1]];
    if ((!A.has(b) && !B.has(b)) || d0[0] * d1[0] + d0[1] * d1[1] < RESEAT_MIN * (d0[0] ** 2 + d0[1] ** 2)) continue;
    b.s.A = a; b.s.B = e;
  }
}

/** The region fit: [{who, body: {bones, joints}, W, H}], one per entity; fresh objects each call. A penis region may carry
 *  knot (its knot section, Float32Array at the mask size): its span along the bone becomes the bone's knotT. */
export function seedBodies(regions, ground = null) {
  const by = new Map(), spareBy = new Map();
  for (const r of regions || []) {
    if (r?.mask && !r.who && /^unassigned_\d+$/.test(r.name || '')) { if (!spareBy.has(r.name)) spareBy.set(r.name, []); spareBy.get(r.name).push(r.mask); continue; }
    if (!r?.who || !r.mask || SKIP.has(r.part)) continue;
    const key = `${r.who}_${r.part}${r.side ? '_' + r.side : ''}`;
    if (!by.has(key)) by.set(key, { who: r.who, part: r.part, side: r.side || '', masks: [], knots: [] });
    by.get(key).masks.push(r.mask);
    if (r.part === 'penis' && r.knot?.length === r.mask.a.length) by.get(key).knots.push({ w: r.mask.w, a: r.knot });
  }
  const W = regions?.find((r) => r?.mask)?.mask.w || 1, H = regions?.find((r) => r?.mask)?.mask.h || 1, grid = new Uint8Array(W * H);
  const whos = new Map(), knots = new Map();
  for (const [key, q] of by) {
    const P = pixelsOf(q.masks); if (!P.length) continue;
    if (!whos.has(q.who)) whos.set(q.who, []);
    whos.get(q.who).push(measure(key, q.part, q.side, P, W, H, grid));
    if (q.knots.length) knots.set(key, pixelsOf(q.knots));
  }
  // a partner's entry: the tip of another character's penis (the end away from its balls, else from its torso) on or near this
  // character's torso, thighs and genitals
  const entryOf = (who) => {
    const near = whos.get(who).filter((m) => m.part === 'torso' || m.part === 'thigh' || GENITALS.has(m.part)), h = hull(near.flatMap((m) => m.bnd));
    for (const [w2, ms2] of whos) {
      const pen = w2 !== who && ms2.find((m) => m.part === 'penis'); if (!pen) continue;
      const own = ms2.find((m) => m.part === 'balls') || ms2.find((m) => m.part === 'torso'), tip = own ? farOf(pen, own.center) : null;
      if (tip && (inHull(h, tip) || near.some((m) => m.bnd.some((q) => dist(q, tip) <= ENTRY_NEAR * H)))) return tip;
    }
    return null;
  };
  const spare = [...spareBy].map(([name, masks]) => { const P = pixelsOf(masks); return P.length ? measure(name, 'unassigned', '', P, W, H, grid) : null; }).filter(Boolean);
  // what covers a pixel: any painted region (every character, every part); else ground.a (1: known not background, 2: background)
  const cov = new Uint8Array(W * H);
  for (const r of regions || []) if (r?.mask?.w === W && r.mask.h === H) for (let i = 0; i < r.mask.a.length; i++) if (r.mask.a[i] >= THRESHOLD) cov[i] = 1;
  const own = new Map(), onOf = (m) => { let g = own.get(m); if (!g) { g = new Uint8Array(W * H); for (let i = 0; i < m.P.length; i += 2) g[Math.floor(m.P[i + 1]) * W + Math.floor(m.P[i])] = 1; own.set(m, g); } return g; };
  const gr = ground?.w === W && ground.h === H ? ground.a : null;
  /** The stretch along path (mask px) off the paint of parts excl: {v: 'hidden' | 'open' | 'unknown', h (samples under cover)}. */
  const look = (path, excl) => {
    let h = 0, o = 0, u = 0;
    const ex = excl.map(onOf);
    for (let s = 0; s + 1 < path.length; s++) {
      const a = path[s], b = path[s + 1], n = Math.max(1, Math.ceil(dist(a, b) / 1.5));
      for (let i = 0; i <= n; i++) {
        const x = Math.floor(a[0] + ((b[0] - a[0]) * i) / n), y = Math.floor(a[1] + ((b[1] - a[1]) * i) / n);
        if (x < 0 || y < 0 || x >= W || y >= H) { u++; continue; }
        const k = y * W + x;
        if (ex.some((g) => g[k])) continue;
        if (cov[k] || gr?.[k] === 1) h++; else if (gr?.[k] === 2) o++; else u++;
      }
    }
    const t = h + o + u;
    return { v: !t ? 'unknown' : o > OPEN_MAX * t ? 'open' : h >= HIDDEN_MIN * t ? 'hidden' : 'unknown', h };
  };
  return [...whos].map(([who, ms]) => {
    const body = buildBody(ms, who, entryOf(who), spare, look);
    for (const b of body.bones) {
      const K = knots.get(b.id); if (!K?.length) continue;
      const { A, B } = b.s, dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < K.length; i += 2) { const t = ((K[i] - A[0]) * dx + (K[i + 1] - A[1]) * dy) / L2; if (t < lo) lo = t; if (t > hi) hi = t; }
      b.knotT = [Math.max(0, lo), Math.min(1, hi)];
    }
    return { who, body, W, H };
  });
}

/**
 * One character's drawn rig from its body and each bone's state. stOf(bone) -> {T (similarity from the seed, null: as seeded),
 * conf, inferred} | null (not drawn). -> {joints: [{id, x, y, conf, inferred}], bones: [{id, key, parent, a, b, part, inferred,
 * link?, bridge?, chain?, knotT?}]}. A child's head is its joint with its parent (one point id), a parent's tail its chain child's
 * joint; a child hanging off a torso end (the hip and shoulder bars, the tail, the penis) is reached by a link from that end. A
 * joint is placed by its parent's state; the genitals' marker (marker: true) on the pelvis.
 */
export function layout(body, W, H, stOf) {
  const pts = new Map(), bones = [], S = new Map(body.bones.map((b) => [b, stOf(b)]));
  const put = (id, p, conf, inferred, normed = false) => { if (!pts.has(id)) pts.set(id, { id, x: normed ? p[0] : p[0] / W, y: normed ? p[1] : p[1] / H, conf, inferred }); return id; };
  const pj = new Map(), tail = new Map();
  for (const j of body.joints) { pj.set(j.child, j); if (j.kind === 'cont' || (j.kind === 'bridge' && j.cont)) tail.set(j.parent, j); }
  for (const j of body.joints) {
    const p = S.get(j.parent), c = S.get(j.child);
    if (j.kind === 'bridge') {
      if (p && j.X) put(j.id, tf(p.T, j.X), p.conf, true);
      if (c && j.Xc) put(j.idB, tf(c.T, j.Xc), c.conf, true);
    } else if (p && c) put(j.id, tf(p.T, j.X), Math.min(p.conf, c.conf), j.inferred || p.inferred || c.inferred);
  }
  const ends = new Map();
  for (const b of body.bones) {
    const o = S.get(b); if (!o) continue;
    const j = pj.get(b), k = tail.get(b), hid = j && (j.kind === 'bridge' ? j.idB : j.id);
    const a = hid && pts.has(hid) ? hid : put(`${b.id}:a`, tf(o.T, b.s.A), o.conf, o.inferred);
    if (b.m.kind === 'point') { ends.set(b, [a, a]); continue; }
    const e = k && pts.has(k.id) ? k.id : put(`${b.id}:b`, tf(o.T, b.s.B), o.conf, o.inferred);
    ends.set(b, [a, e]);
    const hid2 = (q) => q && q.kind !== 'bridge' && q.inferred && !q.hidden;
    bones.push({ id: b.id, key: b.key, parent: b.parent ? b.parent.id : null, a, b: e, part: b.part, inferred: !!(o.inferred || o.conf < DASH_CONF || hid2(j) || hid2(k)),
      ...(b.path?.length ? { path: b.path.map((q) => { const t = tf(o.T, q); return [t[0] / W, t[1] / H]; }) } : {}), ...(b.on0 > 0 ? { on0: b.on0 } : {}), ...(b.on1 < 1 ? { on1: b.on1 } : {}), ...(b.in ? { in: [tf(o.T, b.in)[0] / W, tf(o.T, b.in)[1] / H] } : {}), ...(b.knotT ? { knotT: b.knotT } : {}) });
  }
  for (const j of body.joints) {
    if (j.kind === 'cont' || (j.kind === 'bridge' && j.cont) || !pts.has(j.id) || !ends.has(j.parent)) continue;
    const P = j.parent, [pa, pb] = ends.get(P), nearA = P.seg === 'pelvic' || P.seg === 'a';   // off the pelvis from the root, off the chest or a limb from its tail
    bones.push({ id: `${j.id}~`, a: nearA ? pa : pb, b: j.id, part: j.kind === 'bridge' ? j.parts[0] : j.child.part, inferred: j.inferred, link: true, ...(j.cover ? { cover: j.cover } : {}), ...(j.kind === 'bridge' ? { chain: j.id } : {}) });   // drawn dashed: it crosses unpainted space
  }
  for (const j of body.joints) {
    if (j.kind !== 'bridge' || !pts.has(j.id) || !pts.has(j.idB)) continue;
    const p0 = pts.get(j.id), p1 = pts.get(j.idB), L = j.keys.map((k) => PRIOR[k] || 1), tot = L.reduce((s, x) => s + x, 0);
    let prev = j.id, acc = 0;
    j.ids.forEach((id, i) => {
      acc += L[i];
      const next = i === j.ids.length - 1 ? j.idB : put(`${id}>${j.ids[i + 1]}`, lerp([p0.x, p0.y], [p1.x, p1.y], acc / tot), Math.min(p0.conf, p1.conf), true, true);
      bones.push({ id, key: j.keys[i], parent: i ? j.ids[i - 1] : j.parent.id, a: prev, b: next, part: j.parts[i], inferred: true, bridge: true, chain: j.id, ...(j.cover ? { cover: j.cover } : {}) });
      prev = next;
    });
    const c = bones.find((b) => b.id === j.child.id);
    if (c) c.parent = j.ids[j.ids.length - 1];
  }
  const root = body.marker && body.bones.find((b) => b.seg === 'pelvic'), rs = root && S.get(root);
  if (rs) { const q = tf(rs.T, body.marker), id = `${root.m.src}.genitals`; pts.set(id, { id, x: q[0] / W, y: q[1] / H, conf: rs.conf, inferred: !!rs.inferred, marker: true, dot: false }); }
  return { joints: [...pts.values()], bones };
}

// ---- rest lengths: the prior, measured evidence, pooling (template.mjs templateOf / poolTemplates, scale-free in torso lengths) ----
/** A fit's confident projected lengths by bone key (frame heights; links, bridges and inferred bones say nothing): {key: [len]};
 *  into acc when given. aspect: the picture's width / height. */
export function lensOf(fit, aspect, acc = {}) {
  const at = new Map(fit.joints.map((j) => [j.id, j]));
  for (const b of fit.bones) {
    if (b.link || b.bridge || b.inferred || !b.key) continue;
    const p = at.get(b.a), q = at.get(b.b);
    const L = b.proj ?? (p && q ? hyp((q.x - p.x) * aspect, q.y - p.y) : NaN);
    if (Number.isFinite(L)) (acc[b.key] ||= []).push(L);
  }
  return acc;
}
// frame heights per template unit: the measured torso when both halves are, else SCALE_Q of measured / template over the bones
function unitOf(q, P) {
  if (q.torso_pelvic > 0 && q.torso_thoracic > 0 && P.torso_pelvic > 0 && P.torso_thoracic > 0) return (q.torso_pelvic + q.torso_thoracic) / (P.torso_pelvic + P.torso_thoracic);
  return quantile(Object.keys(q).filter((k) => P[k] > 0 && q[k] > 0).map((k) => q[k] / P[k]), SCALE_Q);
}
const evidence = (lens, rq) => Object.fromEntries(Object.entries(lens).map(([k, v]) => [k, quantile(v, rq)]));
/** One shot's measured proportions (template.mjs 'measured'): lens ({key: [len]}, lensOf over its frames) -> {source, unit (frame
 *  heights per torso length), bones: {key: {len (torso lengths), n (confident frames)}}}. rq: the rest quantile. */
export function measureShot(lens, prior = PRIOR, rq = REST_Q) {
  const q = evidence(lens || {}, rq), unit = unitOf(q, prior), bones = {};
  if (unit > 0) for (const [k, v] of Object.entries(q)) if (v > 0) bones[k] = { len: v / unit, n: lens[k].length };
  return { source: 'measured', unit, bones };
}
function wquantile(rows, q) {
  const s = rows.filter((r) => r.w > 0 && Number.isFinite(r.v)).sort((a, b) => a.v - b.v), tot = s.reduce((t, r) => t + r.w, 0);
  let acc = 0;
  for (const r of s) { acc += r.w; if (acc >= q * tot) return r.v; }
  return NaN;
}
/** Shots' measured proportions of one character pooled (template.mjs 'pooled'): per bone the confident-frame-weighted POOL_Q,
 *  blended into the prior by its evidence (weight n / (n + PRIOR_N)); a bone never measured keeps the prior.
 *  -> {source: 'pooled', len: {key: torso lengths}, n: {key: frames}}. */
export function poolTemplates(list, prior = PRIOR) {
  const rows = {};
  for (const t of list || []) for (const [k, b] of Object.entries(t?.bones || {})) (rows[k] ||= []).push({ v: b.len, w: b.n });
  const len = { ...prior }, n = {};
  for (const [k, r] of Object.entries(rows)) {
    const N = r.reduce((s, x) => s + x.w, 0), m = wquantile(r, POOL_Q), w = N / (N + PRIOR_N);
    n[k] = N;
    if (Number.isFinite(m)) len[k] = prior[k] > 0 ? w * m + (1 - w) * prior[k] : m;
  }
  return { source: 'pooled', len, n };
}
/** One shot's rest lengths (frame heights) by key: its own scale against proportions P, never below its own evidence. */
export function restsFor(lens, P, rq = REST_Q) {
  const q = evidence(lens || {}, rq), s = unitOf(q, P), out = {};
  for (const k of new Set([...Object.keys(P), ...Object.keys(q)])) {
    const r = Math.max(s > 0 && P[k] > 0 ? s * P[k] : 0, q[k] > 0 ? q[k] : 0);
    if (r > 0) out[k] = r;
  }
  return out;
}

/** A fit with each bone's proj (its drawn length), rest (rests[key], frame heights; none known: proj) and tilt (radians out of the
 *  picture plane, unsigned: acos(min(1, proj / rest))). A penis reads its shortfall as hidden, not as tilt: its tail goes out to
 *  max(rest, proj) along it, seen = the visible share, knot = knotT on that full length, tilt 0. off: an inferred bone longer
 *  than BRIDGE_MAX times its rest, or every bone of a bridged chain longer than BRIDGE_MAX times the chain's rests (not drawn: the
 *  limb ends there), and a link longer than LINK_MAX of the torso's length; over known background (cover 'open') neither is drawn, under
 *  cover ('hidden') both may run to HIDDEN_MAX (a link: twice that). Re-dressing with other rests is safe (proj
 *  is kept). Links are otherwise left as they are. */
export function dress(fit, rests, aspect) {
  const at = new Map(fit.joints.map((j) => [j.id, j])), moved = new Map();
  // the torso's length: the longest any bone's rest implies (foreshortening only shortens a bone)
  const torso = Math.max(0, ...Object.entries(rests || {}).map(([k, v]) => (PRIOR[k] > 0 && v > 0 ? v / PRIOR[k] : 0)));
  const bones = fit.bones.map((b) => {
    if (b.link) { const p = at.get(b.a), q = at.get(b.b); return p && q ? { ...b, off: b.cover === 'open' || (torso > 0 && hyp((q.x - p.x) * aspect, q.y - p.y) > LINK_MAX * (b.cover === 'hidden' ? HIDDEN_MAX * 2 : 1) * torso) } : b; }
    const p = at.get(b.a), q = at.get(b.b), cur = hyp((q.x - p.x) * aspect, q.y - p.y), proj = b.proj ?? cur, rest = rests?.[b.key] > 0 ? rests[b.key] : proj;
    if (b.part !== 'penis') return { ...b, proj, rest, tilt: rest > 0 ? Math.acos(Math.min(1, proj / rest)) : 0, off: !!b.inferred && !b.bridge && proj > BRIDGE_MAX * rest };
    const full = Math.max(rest, proj), k = cur > 0 ? full / cur : 1, seen = full > 0 ? proj / full : 1;
    moved.set(b.b, { ...q, x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    return { ...b, proj, rest, tilt: 0, seen, ...(b.knotT ? { knot: [b.knotT[0] * seen, b.knotT[1] * seen] } : {}) };
  });
  const chains = new Map();
  for (const b of bones) if (b.chain && b.bridge) { const c = chains.get(b.chain) || [0, 0]; c[0] += b.proj; c[1] += b.rest; chains.set(b.chain, c); }
  for (let i = 0; i < bones.length; i++) { const b = bones[i], c = b.chain && chains.get(b.chain); if (c) bones[i] = { ...b, off: b.cover === 'open' || c[0] > (b.cover === 'hidden' ? HIDDEN_MAX : BRIDGE_MAX) * c[1] }; }
  return { ...fit, joints: moved.size ? fit.joints.map((j) => moved.get(j.id) || j) : fit.joints, bones };
}

/**
 * The seed skeleton of a still. regions: [{who, part, side, name?, mask: {w, h, a}, knot?}] at one size (a part's pieces merge; an
 * unassigned part, name 'unassigned_N', may be taken as a character's tail, its id its name). ground: {w, h, a} at the mask size, what
 * lies under each unpainted cell (1: known not background, 2: background, 0: unknown; cards.js groundOf) | null: decides whether an
 * inferred stretch is under cover or would show.
 * template: {who: {len: {key: torso lengths}}} (poolTemplates per character) | null: the prior (PRIOR) is all a still has.
 * -> [{who, joints: [{id, x, y, conf, inferred}], bones: [{id, key, parent, a, b, part, inferred, link?, bridge?, proj, rest,
 * tilt, seen?, knot?}]}], one per entity. proj / rest: frame heights; tilt: radians; seen / knot: shares of a penis' full length.
 * inferred: a joint linking over missing parts, a bridged missing part, or one that lies on neither of its two parts' paint (a
 * hidden joint); a bone that reaches an inferred joint. conf: how much of the bone its pixels span. Links carry no rest.
 */
export function fitSkeleton(regions, template = null, ground = null) {
  return seedBodies(regions, ground).map(({ who, body, W, H }) => {
    const fit = { who, ...layout(body, W, H, (b) => ({ T: null, conf: b.s.conf, inferred: false })) };
    return dress(fit, restsFor(lensOf(fit, W / H), template?.[who]?.len || PRIOR, 1), W / H);
  });
}

const penisOf = (fits, sh) => {
  const id = sh?.name ? splitName(sh.name) : null;
  if (!id?.who || id.part !== 'penis' || !sh.base || !sh.entry || !fits) return null;
  for (const f of fits) { const b = f.who === id.who && f.bones.find((x) => x.part === 'penis' && !x.link); if (b) return { f, b }; }
  return null;
};
/** The rest length (frame heights) of sh's penis bone in fits (lib/shaft.js shaftOverlay sh) | NaN: the shaft preview's full
 *  length when the skeleton has one. */
export const penisRest = (fits, sh) => { const r = penisOf(fits, sh)?.b.rest; return r > 0 ? r : NaN; };
/** The skeleton's penis on the shaft preview (sh: {name, base, entry}, normalized): the penis bone of sh's character runs from
 *  the preview's base to its entry, all of it seen, and it and its link are flagged byShaft (drawShaft draws the shaft, never
 *  drawSkeleton).
 *  fits unchanged without a matching penis. */
export function onShaft(fits, sh) {
  const m = penisOf(fits, sh);
  if (!m) return fits;
  const { b } = m, { knot: _drop, ...keep } = b;
  return fits.map((f) => (f !== m.f ? f : {
    ...f,
    joints: f.joints.map((j) => (j.id === b.a ? { ...j, x: sh.base[0], y: sh.base[1] } : j.id === b.b ? { ...j, x: sh.entry[0], y: sh.entry[1] } : j)),
    bones: f.bones.map((x) => (x === b ? { ...keep, tilt: 0, seen: 1, byShaft: true } : x.link && x.b === b.a ? { ...x, byShaft: true } : x)),
  }));
}

/** The fit on an overlay canvas, a stick-figure armature in each entity's color (colorOf(who)) cased in the dark plate, in two line
 *  styles: solid on a painted part (a bone, bending through its part's centerline: bone.path), dashed across space no part paints
 *  (a link from the parent's end to where the child's paint begins; a bridged or carried bone; the spine's stretch before the
 *  torso's paint, bone.on0; past a part's paint to a hidden joint, bone.on1; from a hidden joint to where the part's paint begins,
 *  bone.in); a penis to its visible end only (its depth is the shaft overlay's) and its knot's shaft end as a cross tick; a ring at a bone's head past
 *  TILT_RING (seen end on); joints as dots, hollow when inferred or low in confidence, only where a drawn bone ends (dot: false:
 *  a bone end only); the genitals' marker as a small diamond. Not drawn: a bone or link flagged byShaft (onShaft: the shaft
 *  overlay draws it), or off (dress), a link of no length. env: the overlay's (map 0..1 -> stage px). */
export function drawSkeleton(ctx, env, fits, colorOf, plate) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (ps, color, w, dash) => {
    if (ps.length < 2) return;
    ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(ps[0][0], ps[0][1]); for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i][0], ps[i][1]);
    ctx.strokeStyle = plate; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
  };
  const SOLID = 3.5, DASHED = 2.25, DASH = [6, 5], mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (const f of fits || []) {
    const color = colorOf(f.who), at = new Map(f.joints.map((j) => [j.id, j])), used = new Set();
    for (const b of f.bones) {
      const p = at.get(b.a), q = at.get(b.b);
      if (!p || !q || b.off || b.byShaft) continue;
      const P0 = env.map(p.x, p.y), P1 = env.map(q.x, q.y);
      if (b.link && Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) < 1) continue;
      if (b.link || b.inferred) line([P0, P1], color, DASHED, DASH);
      else {
        const mids = (b.path || []).map(([x, y]) => env.map(x, y)), on0 = b.on0 > 0 ? Math.min(1, b.on0) : 0, seen = b.seen < 1 ? Math.max(0, b.seen) : 1;
        const on1 = b.on1 < 1 ? Math.max(on0, b.on1) : 1, S0 = b.in ? env.map(b.in[0], b.in[1]) : on0 ? mix(P0, P1, on0) : P0, V = seen < 1 ? mix(P0, P1, Math.min(seen, on1)) : on1 < 1 ? mix(P0, P1, on1) : P1;
        if (on0 || b.in) line([P0, S0], color, DASHED, DASH);
        line([S0, ...mids, V], color, SOLID, []);
        if (on1 < 1) line([V, P1], color, DASHED, DASH);
        const k = b.knot?.[1];
        if (k > 0 && k < 1) {
          const c = mix(P0, P1, k), L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) || 1, nx = -(P1[1] - P0[1]) / L * 7, ny = (P1[0] - P0[0]) / L * 7;
          line([[c[0] + nx, c[1] + ny], [c[0] - nx, c[1] - ny]], color, 2, []);
        }
        if (b.tilt > TILT_RING) { ctx.setLineDash([]); ctx.beginPath(); ctx.arc(P0[0], P0[1], 7, 0, 2 * Math.PI); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      used.add(b.a); if (!(b.seen < 1)) used.add(b.b);   // a penis drawn to its visible end only: no dot at its full length
    }
    ctx.setLineDash([]);
    for (const j of f.joints) {
      const [x, y] = env.map(j.x, j.y);
      if (j.marker) {
        ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath();
        ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = plate; ctx.lineWidth = 1.5; ctx.stroke();
        continue;
      }
      if (j.dot === false || !used.has(j.id)) continue;
      const weak = j.inferred || j.conf < DASH_CONF;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
      ctx.fillStyle = weak ? plate : color; ctx.fill();
      ctx.strokeStyle = weak ? color : plate; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  ctx.restore();
}
