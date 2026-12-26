// rescene.js -- paw-h7tw7 / paw-yoy51, pure (test/rescene.test.mjs): a finished run follows the document's cuts. A run is composed
// per run scene (direction, size, source, fusion, flow's timing), and those were the cuts it was tracked on, for good.
//   run.cuts0   the document's cuts in its range when it was tracked (an older run: when it was first looked at)
//   run.takes   its scene starts as tracked, once they changed. Points were seeded per take: a deleted cut stays a boundary
//               there. A run with its flow kept (run.field, trackers/pawtrack/flow_cache.py) can be made again on any cuts.
//   scene.made  [t0, t1] its signal was made on, where that is not the scene itself (its piece is on the way)
//   run.was     a points run: the scenes the cuts took away, as they were ({a, b, scene, notes, flow?}): their cuts back, they are too
//   run.flipAt / run.dirAt   run.flips / run.dirs as time [[t0, t1]], where whole scenes do not say it: what he turned over
//               stays on the time he did it on.
import { lowerBound } from './lane.js';
import { flipsClean, flipsIn } from './polarity.js';

const NEAR_MS = 500;   // a tracked cut gone and a new one this close: he moved it
const len = (l) => l.reduce((n, [a, b]) => n + b - a, 0);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The cuts of document shots strictly inside (t0, t1). */
export const cutsIn = (shots, t0, t1) => (shots || []).slice(1).map((s) => Math.round(s.start_ms)).filter((t) => t > t0 && t < t1);
/** Run scene k's time [t0, t1). */
export const sceneSpanOf = (run, k) => { const sc = run.scenes || [], s = sc[k]; return s ? [s.start_ms, sc[k + 1]?.start_ms ?? s.end_ms] : [run.range?.start ?? 0, run.range?.end ?? 0]; };

/** The scene starts `run` has on the document's cuts `now`. A cut starts a scene at the run's first frame at or after it, as in
 *  the sidecar. */
export function wantedStarts(run, now) {
  const tracked = run.takes ?? run.scenes.map((s) => s.start_ms), T = run.samples?.t;
  const snap = (l) => [...new Set((l || []).map((c) => (T?.length ? T[lowerBound(T, c)] : c)))].filter((c) => c > tracked[0] && c < run.scenes.at(-1).end_ms);
  const was = snap(run.cuts0), is = snap(now);
  if (same(was, is)) return tracked;
  const added = is.filter((c) => !was.includes(c) && !tracked.includes(c)), gone = was.filter((c) => !is.includes(c));
  const moved = (c) => added.some((x) => Math.abs(x - c) <= NEAR_MS);
  return [...tracked.filter((c, i) => !i || !gone.includes(c) || !(run.field || moved(c))), ...added].sort((a, b) => a - b);
}

/** run's flips ('flips') or the scenes he set ('dirs') as time. */
export const dirSpans = (run, f) => run[f === 'flips' ? 'flipAt' : 'dirAt'] ?? flipsClean((run[f] || []).map((k) => sceneSpanOf(run, k)));
const union = (a, b) => flipsClean([...a, ...b]);
/** run's flips / dirs (f) with `was` in their place inside the document's span {t0, t1, last: it ends the video}. A run's scene starts on
 *  its first frame at or after the cut, so the span is taken from scene start to scene start: no few ms of the next shot. */
export function spansWithin(run, f, was, { t0, t1, last }) {
  const FRAME_MS = 100, at = (e) => (run.scenes || []).map((s) => s.start_ms).find((s) => s >= e && s - e < FRAME_MS) ?? e, a = at(t0), b = last ? Infinity : at(t1), now = dirSpans(run, f);
  return flipsClean([...flipsIn(now, -Infinity, a), ...flipsIn(was, a, b), ...flipsIn(now, b, Infinity)]);
}
const put = (list, [a, b], on) => { const out = flipsIn(list, -Infinity, a).concat(flipsIn(list, b, Infinity)); return flipsClean(on ? [...out, [a, b]] : out); };
/** The patch that gives run these spans: flips / dirs on its scenes (a scene is flipped where most of the time he set in it is),
 *  the spans kept where the scenes do not say them. */
export function withDir(run, { flipAt = dirSpans(run, 'flips'), dirAt = dirSpans(run, 'dirs') } = {}) {
  const ks = Array.from({ length: run.scenes?.length || 1 }, (_, k) => k), his = union(flipAt, dirAt), on = (l, k) => len(flipsIn(l, ...sceneSpanOf(run, k)));
  const flips = ks.filter((k) => on(flipAt, k) > on(his, k) / 2), dirs = ks.filter((k) => on(dirAt, k) > 0);
  const bare = { ...run, flips, dirs, flipAt: undefined, dirAt: undefined };
  return { flips, dirs: dirs.length ? dirs : undefined, flipAt: same(dirSpans(bare, 'flips'), flipAt) ? undefined : flipAt, dirAt: same(dirSpans(bare, 'dirs'), dirAt) ? undefined : dirAt };
}
/** A patch of run.flips / run.dirs with the spans that follow it (a run that keeps them only). */
export function dirPatch(run, patch) {
  if (!(run.flipAt || run.dirAt) || !(patch.flips || patch.dirs) || 'flipAt' in patch || 'dirAt' in patch) return patch;
  const at = (f) => (run.scenes || []).reduce((l, _, k) => (!patch[f] || patch[f].includes(k) === !!run[f]?.includes(k) ? l : put(l, sceneSpanOf(run, k), patch[f].includes(k))), dirSpans(run, f));
  const spans = { flipAt: at('flips'), dirAt: at('dirs') }, d = withDir(run, spans);
  return { ...patch, ...d };
}

const notesOf = (run, k) => (run.notes || []).filter((n) => n.scene_index === k);
/** run on the scene starts `starts` -> the patch. A new scene takes the record of the old one it lies on most; `made` says where
 *  its signal still is the old scene's. keep (a points run: only its record and flow's timing go with the cuts): a scene that was
 *  there before comes back as it was (run.was), in the file too: Ctrl+Z after a reopen has it; with the names of the parts tracked in it since. */
export function rescene(run, starts, keep = false) {
  const old = run.scenes, end = old.at(-1).end_ms, from = [], notes = [], on = (l, [a, b]) => l.find((p) => p.a === a && p.b === b);
  const now = !keep ? [] : old.flatMap((s, j) => { const [a, b] = sceneSpanOf(run, j); return s.made ? [] : [{ a, b, scene: s, notes: notesOf(run, j), ...(run.flow ? { flow: run.flow.filter(([t]) => t >= a && t < b) } : {}) }]; });
  const was = keep ? [...(run.was || []).filter((p) => !on(now, [p.a, p.b])), ...now] : [], back = starts.map((a, k) => on(was, [a, starts[k + 1] ?? end]));
  const scenes = starts.map((a, k) => {
    const b = starts[k + 1] ?? end, over = (j) => { const [u, v] = sceneSpanOf(run, j); return Math.min(b, v) - Math.max(a, u); };
    const j = old.reduce((m, _, i) => (over(i) > over(m) ? i : m), 0), { made, ...s } = old[j], m = made ?? sceneSpanOf(run, j);
    from.push(j);
    if (back[k]) {
      const s0 = back[k].scene, has = (g) => { const c = run.channels?.[g + '_x'], i = c?.t ? lowerBound(c.t, a) : 0, e = c?.t ? lowerBound(c.t, b) : 0; return !!c && c.v.slice(i, e).some((x) => x === x); };
      const late = old.flatMap((o, i) => (over(i) > 0 ? Object.entries(o.groups || {}) : [])).filter(([g, r]) => r?.added && !s0.groups?.[g] && has(g));
      return { ...s0, start_ms: a, end_ms: b, ...(late.length ? { groups: { ...s0.groups, ...Object.fromEntries(late) } } : {}) };
    }
    return { ...s, start_ms: a, end_ms: b, ...(m[0] === a && m[1] === b ? {} : { made: m }) };
  });
  for (const n of run.notes || []) if (n.scene_index == null) notes.push(n);
  from.forEach((j, k) => { for (const n of back[k]?.notes ?? notesOf(run, j)) notes.push({ ...n, scene_index: k }); });
  const patch = { scenes, notes, takes: run.takes ?? old.map((s) => s.start_ms), ...(keep ? { was: was.filter((p) => !back.includes(p)) } : {}) };
  if (back.some((p) => p?.flow)) patch.flow = back.reduce((F, p) => (p?.flow ? [...F.filter(([t]) => t < p.a), ...p.flow, ...F.filter(([t]) => t >= p.b)] : F), run.flow);
  return { ...patch, ...withDir({ ...run, scenes }, { flipAt: dirSpans(run, 'flips'), dirAt: dirSpans(run, 'dirs') }) };
}

const cut = (x, t, vs, a, b) => { const i = lowerBound(x[t], a), j = lowerBound(x[t], b); return Object.fromEntries([t, ...vs].map((k) => [k, x[k].slice(i, j)])); };
const cat = (x, y, t, vs, a, b) => { const i = lowerBound(x[t], a), j = lowerBound(x[t], b); return Object.fromEntries([t, ...vs].map((k) => { const C = x[k].constructor, l = x[k]; const out = new C(i + y[k].length + l.length - j); out.set(l.slice(0, i)); out.set(y[k], i); out.set(l.slice(j), i + y[k].length); return [k, out]; })); };
/** What run's scene k was made of: its piece. A flow run's: its signal; a points run's: flow's timing there. */
export function pieceOf(run, k, whole) {
  const [a, b] = sceneSpanOf(run, k), flow = run.flow ? { flow: run.flow.filter(([t]) => t >= a && t < b) } : {};
  if (!whole) return { a, b, ...flow, ...(run.scenes[k].levels ? { levels: run.scenes[k].levels } : {}) };   // (whose flow it is: flow-timing.js trueLevels)
  const { start_ms: _a, end_ms: _b, made: _m, ...scene } = run.scenes[k];   // eslint-disable-line no-unused-vars
  return { a, b, ...flow, scene, samples: cut(run.samples, 't', ['v'], a, b), points: cut(run.points0Primary || run.points0, 'at', ['pos'], a, b), confidence: run.confidence && cut(run.confidence, 't', ['v'], a, b),
    events: (run.events || []).filter((e) => e.t_ms >= a && e.t_ms < b), notes: (run.notes || []).filter((n) => (n.scene_index ?? (run.scenes.length > 1 ? -1 : 0)) === k) };
}
/** A piece the other way up. */
const mirrored = (p) => ({ ...p, scene: { ...p.scene, sign: -(p.scene.sign ?? 1) }, samples: { ...p.samples, v: p.samples.v.map((x) => 1 - x) }, points: { ...p.points, pos: p.points.pos.map((x) => 100 - x) }, ...(p.flow ? { flow: p.flow.map(([t, y]) => [t, 100 - y]) } : {}) });
/** Does piece p run against the run's signal over the time he set a direction on (`his`)? */
function against(run, p, his) {
  const X = run.samples, Y = p.samples; let n = 0, sx = 0, sy = 0, xy = 0;
  for (let j = 0; j < Y.t.length; j++) {
    const t = Y.t[j], i = lowerBound(X.t, t);
    if (X.t[i] !== t || !his.some(([u, v]) => t >= u && t < v) || !(X.v[i] === X.v[i]) || !(Y.v[j] === Y.v[j])) continue;
    n++; sx += X.v[i]; sy += Y.v[j]; xy += X.v[i] * Y.v[j];
  }
  return n > 1 && xy - (sx * sy) / n < 0;
}
/** Scene k of run made of piece p -> the patch. his: the time he set the direction of [[t0, t1]] (his flips, his stretches): the
 *  script keeps the way it played there; elsewhere it plays as the new measurement comes, as a new track does. turned: known already
 *  (a state of the document gone back to): the way up it had there. */
export function withPiece(run, k, p, his, turned = p.scene && against(run, p, flipsIn(his, p.a, p.b))) {
  const { made: _, ...scene } = run.scenes[k], { a, b } = p, scenes = (s) => run.scenes.map((x, i) => (i === k ? s : x));   // eslint-disable-line no-unused-vars
  if (p.scene && turned) p = mirrored(p);
  const flow = p.flow && run.flow ? { flow: [...run.flow.filter(([t]) => t < a), ...p.flow, ...run.flow.filter(([t]) => t >= b)] } : {};
  if (!p.scene) delete scene.levels;
  if (!p.scene) return { ...flow, scenes: scenes({ ...scene, ...(p.levels ? { levels: p.levels } : {}), ...(scene.flowTurn != null ? { flowTurn: null } : {}) }) };   // flow measured again, Track not: flow follows it
  return { ...flow, scenes: scenes({ ...p.scene, start_ms: scene.start_ms, end_ms: scene.end_ms }), samples: cat(run.samples, p.samples, 't', ['v'], a, b),
    points0Primary: cat(run.points0Primary || run.points0, p.points, 'at', ['pos'], a, b), confidence: run.confidence && p.confidence ? cat(run.confidence, p.confidence, 't', ['v'], a, b) : run.confidence,
    events: [...(run.events || []).filter((e) => e.t_ms < a || e.t_ms >= b), ...p.events].sort((x, y) => x.t_ms - y.t_ms),
    notes: [...(run.notes || []).filter((n) => n.scene_index !== k && (n.scene_index != null || run.scenes.length > 1)), ...p.notes.map((n) => ({ ...n, scene_index: k }))].sort((x, y) => (x.scene_index ?? -1) - (y.scene_index ?? -1)) };
}
/** The time he set run's direction on: his flips, the scenes he set, his stretches. */
export const hisTime = (run, stretches) => union(union(dirSpans(run, 'flips'), dirSpans(run, 'dirs')), stretches || []);
