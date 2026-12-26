// flow-timing.js -- Track's default turn timing from the flow field (paw-2lwvl; lab: trackers/experiments/flowspine "signed").
// The Track job also reads the whole picture's flow (Farneback 160 px, field PCA: the flow_field tracker's path) on the run's
// own scenes and sends its points as result.flow (run.flow [[at, pos]]). Per run scene the stroke plays those points: their
// turns keep strokes even when the scene is dynamic, where Track's turns follow whichever parts it tracks. Which way up is one
// decision per run scene (flowAim), made when the run is first composed and kept on it: from then on flow and Track agree, so his
// flips, a split and the source chip never set one against the other. Evaluated on every compose (runs-channel.js channelPatch), nothing baked. Pure
// (test/flow-timing.test.mjs).
import { splitName, isHis } from '../features/tracking/groups.js';
import { SHAPE } from './stroke-shape.js';
import { lowerBound } from './lane.js';
import { inSpans } from './strokes.js';

export const FLOW = 'flow';
export const PARTS = new Set(['penis', 'balls', 'hips']);
const N = /^sem_([a-z0-9_]+?)_n$/;

/** The groups (names, 'penis' / 'c1_hand_r') Track keeps over [a, b) among those `which` takes ({who, part, side}, name): present on
 *  the scene's first 5 samples and under 30 % of their points there on less than 10 % of the scene's samples (feeloff
 *  health.py). */
export function keptGroups(run, a, b, which) {
  const kept = [];
  for (const [name, ch] of Object.entries(run?.channels || {})) {
    const m = N.exec(name);
    if (!m || !which(splitName(m[1]), m[1]) || !ch?.t) continue;
    const v = [];
    for (let j = 0; j < ch.t.length; j++) if (ch.t[j] >= a && ch.t[j] < b) v.push(ch.v[j] == null ? NaN : ch.v[j]);
    const head = v.slice(0, 5).filter((x) => x === x).sort((x, y) => x - y);
    if (v.length < 10 || !head.length || !(head[head.length - 1] > 0)) continue;
    const n0 = head.length % 2 ? head[head.length >> 1] : (head[head.length / 2 - 1] + head[head.length / 2]) / 2;
    if (v.filter((x) => !(x >= 0.3 * n0)).length / v.length < 0.1) kept.push(m[1]);
  }
  return kept;
}
/** Pinned parts (penis / balls / hips, any character) Track keeps over [a, b) (keptGroups). -> how many. */
export const healthyParts = (run, a, b) => keptGroups(run, a, b, (s) => PARTS.has(s.part)).length;
/** The names among a track request's groups (groups.js trackGroups) that are his (groups.js isHis, per group: never by name).
 *  prev: the run's list so far; names: the channel each group got (default its app name). -> names, prev's first. */
export function paintedOf(groups, prev = [], names = null) {
  return [...new Set([...prev, ...groups.flatMap((g, i) => (isHis(g) ? [names ? names[i] : g.name] : []))])];
}
/** The groups he painted (run.painted, paintedOf) that Track keeps over [a, b). What to follow, his strongest pin: a run scene
 *  where Smart stroke fuses them plays Track's timing there, not flow's (runs-channel.js flowOn). Suggest names its proposals with
 *  a character too ('c2_penis'), so the name says nothing; a run tracked before run.painted: a character name counts (most of
 *  his saved groups are his), the tracker's own unnamed pins ('penis') never. run.painted is taken when Track runs: proposals
 *  tracked unaccepted and accepted afterwards stay off it (accepting keeps the seed, so T adds nothing) until he Tracks again.
 *  -> their names. */
export function healthyDrawn(run, a, b) {
  const mine = Array.isArray(run?.painted) ? new Set(run.painted) : null;
  return keptGroups(run, a, b, (s, n) => (mine ? mine.has(n) : !!s.who));
}

/** Points [[at, pos]] at t (linear; held past the ends). */
function interp(P, t) {
  if (t <= P[0][0]) return P[0][1];
  let lo = 0, hi = P.length - 1;
  if (t >= P[hi][0]) return P[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] <= t) lo = m; else hi = m; }
  return P[lo][1] + ((P[hi][1] - P[lo][1]) * (t - P[lo][0])) / (P[hi][0] - P[lo][0]);
}
/** Pearson r of two point lists over [a, b) on a 20 ms grid; 0 when either is flat or has under two points. */
export function pointsR(A, B, a, b) {
  if (A.length < 2 || B.length < 2 || !(b > a)) return 0;
  const x = [], y = [];
  for (let t = a; t < b; t += 20) { x.push(interp(A, t)); y.push(interp(B, t)); }
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

/** The owner's settings on a shot (its run scene's derive, rederive.js runDerives) that act on Track's signal or its strokes
 *  step and cannot act on flow's points: the camera / axis / against re-derive, the twos / threes retime, the strokes step
 *  (Size, Where, level / knots, Strokes), the shaft marks, fusion's pins / weights / pad, the anchors. One of them set keeps
 *  Track's timing there, so it keeps acting (paw-2lwvl). Not a pin: the Detail (it dresses flow's turns too), the anchors (they hold
 *  flow's turns, anchors.js anchorPoints, paw-d9t29), the act tags, a
 *  camera tag's default. */
export const PINS = { cam: 'camera removal', axis: 'stroke axis', against: '"measured against" setting', held: 'twos / threes setting', strokes: 'stroke settings',
  shaft: 'shaft marks', fuse: 'mix settings' };
/** The first pin set on derive d (a PINS key) | null. Smart stroke turned off on purpose counts too ('smart'). */
// paw-miltm: fusion's own depth picked (fuse {depth: 'fusion'} alone) keeps the default, not a pin
const fuseOwnOnly = (f) => !!f && f.depth === 'fusion' && Object.keys(f).length === 1;
export const trackPin = (d) => (d?.smart === false ? 'smart' : Object.keys(PINS).find((k) => d?.[k] != null && !(k === 'cam' && d.cam.tag) && !(k === 'fuse' && fuseOwnOnly(d.fuse))) ?? null);
/** Did he set the Detail over run scene d (runDerives' d.detail: the document's default first, then the overrides there)?
 *  The default left as it is: no. */
export const ownDetail = (d) => !!d?.detail?.length && (d.detail.length > 1 || d.detail[0].shape !== SHAPE.shape || d.detail[0].sens !== SHAPE.sens);
/** Does a run scene with derive d play flow? A shot's own pick wins: source 'flow' yes, any other source no; else yes unless
 *  a pin keeps Track's timing (trackPin). Needs the run's flow points. */
export const flowPlays = (run, d) => !!run?.flow?.length && (d?.source ? d.source === FLOW : !trackPin(d) && (run.levels !== 'points' || trueLevels(run, true)));
/** paw-bu73p: run.levels / scenes[].levels: the tracker read true positions (0 = in, 100 = out), so they reach the script as they are: nothing the app
 *  does by itself re-ranges, re-aims, fuses or carries them; what he sets does. The run's 'points': its own points; a scene's 'flow': its flow
 *  timing. Are the points run scene i plays (flow: its flow's, else the run's own) such ones? (a Flow pass' flow is its own points) */
export const trueLevels = (run, flow = false, i = 0) => (flow && run?.tracker !== 'flow_field' ? run?.scenes?.[i]?.levels === 'flow' : run?.levels === 'points');

const mirror = (P) => P.map(([t, p]) => [t, 100 - p]);
/** Run scene s's flow points F [[at, pos]] the way up they play, and what a scene not decided yet keeps of it. s.flowTurn: flow is
 *  turned over to agree with Track; s.turn: Track is turned over to agree with flow (polarity.js directionOf reads it); flowTurn
 *  undefined: never decided, null: flow was measured again on a new cut, so it follows Track. T = Track's points as they play (before
 *  his flipped stretches, which go on flow's once, after), [a, b) = where both are; flip = his flip of the scene.
 *  Never decided: flow follows Track where Track plays, or keeps two or more healthy parts (`follow`); elsewhere flow's own direction
 *  is the better one (flowspine RESULTS), so Track is turned to it (`turns`: it may be). What is heard never changes by it.
 *  own (trueLevels): flow says which way is in itself: only his flip turns it. -> {F, aim: {flowTurn, turn?} | null} */
export function flowAim(F, T, a, b, s, { follow = false, flip = false, turns = false, own = false } = {}) {
  if (s?.flowTurn != null) return { F: s.flowTurn !== flip ? mirror(F) : F, aim: null };
  const r = !own && (follow || s?.flowTurn === null) ? pointsR(F, T, a, b) : 0, over = r ? r < 0 : flip, G = over ? mirror(F) : F;
  return { F: G, aim: { flowTurn: over !== flip, ...(turns && pointsR(G, T, a, b) < 0 ? { turn: !s?.turn } : {}) } };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/** Point j of P against its neighbors: 1 a top, -1 a bottom, 0 between. */
const kindOf = (P, j) => { const y = P[j][1], u = P[j - 1]?.[1] ?? y, w = P[j + 1]?.[1] ?? y; return y >= u && y >= w ? 1 : y <= u && y <= w ? -1 : 0; };

/** paw-2lwvl: flow's points P [[at, pos]] over the exact loops, as Track's are there (runs-channel.js: averagedRun, the strokes
 *  step's `exact`). on = the loops whose passes are averaged (loop-average.js loopStates, those on: his toggle, else an
 *  automatic loop of 3+ passes that agree): each of flow's turns is matched across the passes (the nearest one of its kind, top
 *  or bottom, in each pass, read at its phase through the picture maps Track's channels use); one matched in half or more plays
 *  in every pass at the median of their phases and the median of its own positions, so every pass turns at the same phase and
 *  keeps flow's depth; one matched in fewer (a blip of one pass) stays only in its own pass.
 *  Inside a detected exact loop (exact [[t0, t1]]) every turn sits on its nearest frame. t = the run's frames. -> [[at, pos]]. */
export function flowLoops(P, t, exact = [], on = []) {
  if (!t?.length || P.length < 2 || (!exact.length && !on.length)) return P;
  let out = P;
  for (const { plan: { passes, maps, tail } } of on) {
    const a = passes[0].t0, end = tail ? tail.t1 : passes[passes.length - 1].t1, R = passes[0].t1 - passes[0].t0;
    const cyc = (y) => ((y % R) + R) % R, dist = (y, z) => Math.min(cyc(y - z), R - cyc(y - z));
    const per = passes.map((ps, k) => P.flatMap((q, j) => (q[0] >= ps.t0 && q[0] < ps.t1 ? [[cyc(maps[k].at(q[0])), q[1], kindOf(P, j), q[0]]] : [])));
    const ref = [...per].sort((x, y) => x.length - y.length)[per.length >> 1];   // a pass with the usual number of turns
    if (!ref.length) continue;
    const turns = [], own = [];   // own: a turn of ref's matched in too few passes stays in ref, as flow has it
    for (const [y0, p0, kd, x0] of ref) {
      // in each pass the nearest turn of its kind, nearer than half the way to the next one of that kind; a turn matched in
      // at least half the passes (so both of 2 passes, with the toggle on) plays in every pass, a blip of one pass only in its own
      const lim = Math.min(R / 2, ...ref.filter((r) => r[2] === kd && r[0] !== y0).map((r) => dist(r[0], y0) / 2));
      const m = per.map((q) => q.reduce((b, x) => (x[2] === kd && (!b || dist(x[0], y0) < dist(b[0], y0)) ? x : b), null)).filter((x) => x && dist(x[0], y0) < lim);
      if (2 * m.length >= passes.length) turns.push([cyc(y0 + median(m.map(([y]) => cyc(y - y0 + R / 2) - R / 2))), median(m.map((x) => x[1]))]);
      else own.push([x0, p0]);
    }
    // each pass (and the tail) gets every turn at its phase, inside its own frames (a map may run past one cycle)
    const seg = [...passes.map((ps, k) => [ps, maps[k]]), ...(tail ? [[{ t0: passes[passes.length - 1].t1, t1: tail.t1 }, tail.map]] : [])]
      .flatMap(([ps, m]) => turns.flatMap(([y, p]) => [-R, 0, R].map((n) => [m.inv(y + n), p]).filter(([x]) => x >= ps.t0 && x < ps.t1)))
      .concat(own).sort((u, v) => u[0] - v[0]);
    out = [...out.filter(([x]) => x < a), ...seg, ...out.filter(([x]) => x >= end)];
  }
  if (!exact.length) return out;
  const snap = (x) => { const j = lowerBound(t, x); return j >= t.length || (j > 0 && x - t[j - 1] <= t[j] - x) ? t[j - 1] : t[j]; };
  const res = [];
  for (const [x, y] of out) { const z = inSpans(exact, x) ? snap(x) : x; if (!res.length || z > res[res.length - 1][0]) res.push([z, y]); }
  return res;
}
