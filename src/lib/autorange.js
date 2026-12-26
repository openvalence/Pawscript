// autorange.js -- "how much of the range each shot uses", pure. rangePlan() walks the timeline's shots (T: the action line,
// the shots, read through timeline/read.js), groups them into act runs and gives every shot a depth band
// (lo = deep end, hi = out end; pos 0 = deepest, 100 = out) from a small policy table (RULES, first match wins): build-up over a run, shallower oral / handjob, the knot's reserve (by how much of
// the run is knotting), the deepest band for the orgasm, rest for structure scenes, a high rest band for exposed (dick out,
// no act: the Throb rides on it). rangePass() is the live pass of the finishing stack (lib/finish.js): every tracked
// piece of a scene (the scene minus its knotting effects; tied, from a Tie to its Untie / a Knotting / the action's end across cuts,
// held in the tied band: tiedSpans, tieBand; tiePlan holds the same with Autorange off) remapped into its
// band (sliding lo -> lo1 / hi -> hi1 over the scene), depth-aware (pieceMap: the strokes' own depth is signal),
// recomputed from the current points whenever anything changes; nothing is ever baked. Gaps (an act scene with no points and no run) get a suggestion from the act's recipe inside
// its band (gapScript), never applied by itself.
// The user's own band is the range of the action under the shot (its base mark's range {lo, hi, lo1?, hi1?}; lo1 / hi1 = at
// the shot's end): it wins. range {off: true} = flattened (Flatten wrote the final into its points): the pass leaves it alone.
// The positioning rule: the repositioning (a gap between two actions, a moving action such as look down) is left out of the
// band: its turns are not the act's (turnStats skip), no dead gap is teased there, and the depth pieces read no turn there.
import { lowerBound } from './core/script.js';
import { baseTurns, knotMode, fxParams, isPushFx } from './fx.js';
import { resolveSegment } from './gen/recipes.js';
import { clamp, median, hashSeed } from './gen/util.js';
import { TAG, actKind } from '../features/timeline/acts.js';
import { actionParts, shotBase, shotActs, shotCarried, shotFill, markEnding, restEnding, repositionsIn, shotView, tiedSpans } from '../features/timeline/read.js';
import { FILL_MODES } from './scenes-continue.js';
import { SHARE_MIN } from './shaft.js';
import { outside, modSpans } from './autorange-env.js';
import { shotAnchors, withShaftMarks } from './anchors.js';

/** The tool's knobs (app settings 'autorange.policy'). buildUp = share of an act run before it reaches full depth (0 =
 *  no build-up); knotReserve = the bottom kept for the knot in a knot-heavy run (the maximum: a run gets a share of it by
 *  its knotting density); floor = the machine's insertion limit (pos); device 'stroker' | 'machine'. */
export const POLICY = Object.freeze({ device: 'stroker', buildUp: 0.6, knotReserve: 15, floor: 20, ...CONTROLS_DEFAULT() });
/** The finer controls (the policy editor's handles; every default leaves the plan as it was): width = band amplitude
 *  scale (0.5..1.2), offset = every act band slid up (+) / down (-), ease = strokes a new run takes to ease in from the
 *  band before (0..2), orgasmLo / orgasmHi = the orgasm band, tie = the tie's out end after a single knot (null = the
 *  knot reserve), ladders = per family {lo0, hi0, lo1, hi1, at} (start band, full band, build-up share; unset = the
 *  table / buildUp), teaseShare / teasePeriod = the dead-gap tease (share of the band from its top, ms per stroke),
 *  strength = the live pass's strength (0 = the points as they are, 1 = the full remap; a scene's range.strength
 *  scales it), keep = how much of a tracked scene's own depth stays where it already sits well in its band (rangePass). */
function CONTROLS_DEFAULT() { return { width: 1, offset: 0, ease: 0, orgasmLo: 0, orgasmHi: 45, tie: null, ladders: null, teaseShare: 0.2, teasePeriod: 3000, strength: 1, keep: 0.8 }; }
/** A dead span longer than this inside a tracked scene gets a tease offered (shorter: a pause, it stays). */
export const HOLE_MS = 5000;
/** Knotting density (share of a run's time in knotting) below LOW: no reserve; above HIGH: the full reserve. */
export const KNOT_DENSITY = Object.freeze({ low: 0.1, high: 0.4 });
export const DEVICE = {
  stroker: { amp: 1, speed: 1, reach: 1 },          // full 0-100, generous amplitude
  machine: { amp: 0.85, speed: 0.8, reach: 1.5 },   // insertion-limited: floor, tighter bands, slower to the floor
};
// build-up ladders [progress, lo, hi, stage]: progress 0..1 through the run (after policy.buildUp's stretch)
export const LADDERS = {
  penetration: [[0, 65, 100, 'tip only'], [1 / 3, 40, 95, 'lower in'], [2 / 3, 10, 90, 'deep'], [1, 0, 100, 'full']],
  oral: [[0, 70, 100, 'tip'], [0.5, 55, 98, 'halfway'], [1, 40, 95, 'deep throat']],
  foreplay: [[0, 55, 95, 'hand']],
  // owner Dec 18: Teasing (families.js), the tip pressing / rubbing at the hole, never in: out near the top, never deep
  tease: [[0, 70, 100, 'tip at the hole']],
};
const ORGASM = [0, 45], REST = 100, EXPOSED = [85, 100], INSERT_TO = fxParams({ kind: 'insertion' }).to;
// gap fill: act family -> plan kind (gen/recipes.js KINDS -> its recipe)
const GAP_KIND = { penetration: 'penetration', oral: 'oral', foreplay: 'foreplay', tease: 'foreplay', knotting: 'knotting', orgasm: 'orgasm' };
const r0 = Math.round;

/** A ladder at progress p (0..1): {lo, hi, stage} (linear between its rungs). */
export function ladderAt(L, p) {
  let k = 0;
  while (k + 1 < L.length && L[k + 1][0] <= p) k++;
  const a = L[k], b = L[k + 1];
  if (!b) return { lo: a[1], hi: a[2], stage: a[3] };
  const u = (p - a[0]) / (b[0] - a[0]);
  return { lo: a[1] + (b[1] - a[1]) * u, hi: a[2] + (b[2] - a[2]) * u, stage: a[3] };
}

/** The family's ladder with the policy's handles (policy.ladders[fam] {lo0, hi0, lo1, hi1}: the start / full band):
 *  every rung moves by the blend of the start and full changes (the table's shape kept). -> ladder rungs. */
export function ladderOf(fam, P = POLICY) {
  const L = LADDERS[fam], o = P?.ladders?.[fam];
  if (!L || !o) return L;
  const a = L[0], z = L[L.length - 1], R = L.length > 1 ? L : [...L, [1, a[1], a[2], a[3]]];
  const dl0 = (o.lo0 ?? a[1]) - a[1], dl1 = (o.lo1 ?? z[1]) - z[1], dh0 = (o.hi0 ?? a[2]) - a[2], dh1 = (o.hi1 ?? z[2]) - z[2];
  return R.map(([p, lo, hi, st]) => {
    const l = clamp(lo + dl0 * (1 - p) + dl1 * p, 0, 100), h = clamp(hi + dh0 * (1 - p) + dh1 * p, 0, 100);
    return [p, Math.min(l, h), Math.max(l, h), st];
  });
}
/** The share of a run before the family reaches full depth (its ladder's own `at`, else policy.buildUp). */
export const buildUpOf = (fam, P = POLICY) => P?.ladders?.[fam]?.at ?? P?.buildUp ?? POLICY.buildUp;

/** The shot's act family from its act ids and tags: 'oral' | 'foreplay' | 'penetration' (any other act, knotting) |
 *  'exposed' (dick out, no act: in no run) | null (no act). */
function familyOf(acts, tags) {
  const k = actKind({ tags: acts });
  if (k === 'exposed') return 'exposed';
  if (k === 'oral') return 'oral';
  if (k === 'foreplay') return 'foreplay';
  return k || tags.includes('knotting') || tags.includes('orgasm') ? 'penetration' : null;
}
const hasPoints = (script, t0, t1) => { const k = lowerBound(script, t0 + 1); return k < script.length && script[k].at < t1; };

/** Turn statistics of script inside [t0, t1] (skip: spans left out): {turns, min, max, median, amp (median |Δpos| turn to turn), halfMs}. */
export function turnStats(script, t0, t1, skip = null) {
  const T = outside(baseTurns(script, t0, t1), skip), pos = T.map((x) => x.pos);
  if (!T.length) return { turns: 0 };
  const d = T.slice(1).map((x, i) => Math.abs(x.pos - T[i].pos)), h = T.slice(1).map((x, i) => x.at - T[i].at);
  return { turns: T.length, min: Math.min(...pos), max: Math.max(...pos), median: med(pos), amp: d.length ? med(d) : 0, halfMs: h.length ? med(h) : 0 };
}
const STATS = new WeakMap();
/** turnStats kept per script list and span (paw-br9e8: an edit replans every shot, but a cut or a mark leaves the points and most
 *  spans as they were). The doc's script is replaced on an edit, never changed in place. */
function statsOf(script, t0, t1, skip) {
  if (!Array.isArray(script)) return turnStats(script, t0, t1, skip);
  let m = STATS.get(script);
  if (!m) STATS.set(script, (m = new Map()));
  const k = `${t0} ${t1} ${skip ? JSON.stringify(skip) : ''}`;
  if (!m.has(k)) m.set(k, turnStats(script, t0, t1, skip));
  return m.get(k);
}
/** util.js median on numbers, by a typed sort (paw-br9e8: the comparator sort was a third of a 400-shot plan). */
const med = (v) => { const s = Float64Array.from(v).sort(), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Length of the union of [t0, t1] intervals clipped to [a, b]. */
function covered(iv, a, b) {
  const s = iv.map(([x, y]) => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
  let tot = 0, end = -Infinity;
  for (const [x, y] of s) { if (y <= end) continue; tot += y - Math.max(x, end); end = y; }
  return tot;
}
/** Knotting spans of the list: knotting effects (cycles count in full, a single knot its own span; paw-7p1h: a push / pull
 *  is no knot) and knotting tag spans holding no single knot. -> [[t0, t1]] */
function knotSpans(info, script, fx) {
  const eff = (fx || []).filter((e) => e?.kind === 'knotting' && !e.muted && e.t1 > e.t0);
  const single = eff.filter((e) => knotMode(e.params) === 'single');
  const tags = info.map((c) => c.spans.knotting?.[0]).filter((sp) => sp && !single.some((e) => e.t0 < sp.t1 && e.t1 > sp.t0));
  return [...eff.map((e) => [e.t0, e.t1]), ...tags.map((sp) => [sp.t0, sp.t1])];
}

/**
 * The policy table: the first rule whose `test` holds sets the shot's band. c = {s, range, fill, tags, fam, run, u0, u1, prev, P, dev}
 * -> band {lo, hi, lo1?, hi1?} in ladder space (0..100 before the machine's floor; final: true = already on the device's
 * scale: the user's own, the scene before's), reason text. `apply: false` = no
 * effect (the bridge / hold decides).
 */
export const RULES = [
  { id: 'manual', test: (c) => c.range?.lo != null, band: (c) => ({ ...c.range, final: true }), reason: () => 'manual (double-click resets to the policy)' },
  // an off-screen shot with points (an accepted fill or bridge) or a fill set: the act goes on unseen -- ranged, its band
  // eased from the band before to the band after (rangePlan's last pass), the depth map leaning on the band (copied depth)
  { id: 'unseen', test: (c) => c.view === 'offscreen' && (c.pts || FILL_MODES.includes(c.fill)), band: (c) => ({ ...(c.prev ?? { lo: REST, hi: REST }), final: true }),
    reason: (c) => (c.fill === 'timing' ? 'continues, timing from its own motion' : 'continues, bridged') },
  { id: 'inherit', test: (c) => c.view === 'offscreen' || c.view === 'blank', apply: false, band: (c) => ({ ...(c.prev ?? { lo: REST, hi: REST }), final: true }),
    reason: (c) => `${c.view}: inherits (the bridge / hold decides)` },
  { id: 'rest-after', test: (c) => (c.st === 'after' || c.st === 'outro') && c.fam !== 'exposed', band: (c) => (c.prev ? { lo: c.prev.lo1, hi: c.prev.hi1, lo1: REST, hi1: REST, final: true } : { lo: 60, hi: REST, lo1: REST, hi1: REST }),
    reason: (c) => `${c.st}: eases to rest (100) and holds` },
  { id: 'rest', test: (c) => (c.st === 'intro' || c.st === 'idle') && c.fam !== 'exposed', band: () => ({ lo: REST, hi: REST }), reason: (c) => `${c.st}: rest (100)` },
  { id: 'insertion', test: (c) => c.tags.includes('insertion'), apply: false, band: (c) => ({ lo: c.prev?.lo1 ?? REST, hi: c.prev?.hi1 ?? REST, lo1: INSERT_TO, hi1: INSERT_TO, final: true }),
    reason: () => 'push in: one push, no strokes to range (the push sets its depth)' },
  { id: 'pullout', test: (c) => c.tags.includes('pullout'), apply: false, band: (c) => ({ lo: c.prev?.lo1 ?? REST, hi: c.prev?.hi1 ?? REST, lo1: REST, hi1: REST, final: true }),
    reason: () => 'pull out: one pull, no strokes to range (the pull sets its depth)' },
  { id: 'orgasm', test: (c) => c.tags.includes('orgasm'), band: (c) => ({ lo: c.P.orgasmLo ?? ORGASM[0], hi: c.P.orgasmHi ?? ORGASM[1] }), reason: () => 'orgasm: the deepest band of the run (spurts ride on it untouched)' },
  { id: 'exposed', test: (c) => c.fam === 'exposed', band: () => ({ lo: EXPOSED[0], hi: EXPOSED[1] }),
    reason: () => `exposed: rest band ${EXPOSED[0]}–${EXPOSED[1]} (no strokes; the Throb sits on top)` },
  { id: 'build-up', test: (c) => !!LADDERS[c.fam], band: (c) => {
    const bu = buildUpOf(c.fam, c.P), L = ladderOf(c.fam, c.P);
    const reach = bu > 0 ? Math.min(1, bu * c.dev.reach) : 0, p = (u) => (reach > 0 ? Math.min(1, u / reach) : 1);
    const a = ladderAt(L, p(c.u0)), b = ladderAt(L, p(c.u1));
    c.stage = a.stage === b.stage ? a.stage : `${a.stage} → ${b.stage}`;
    return { lo: a.lo, hi: a.hi, lo1: b.lo, hi1: b.hi };
  }, reason: (c) => `${c.fam === 'penetration' ? (c.untagged ? 'untagged (penetration ladder)' : 'penetration') : c.fam}: ${c.stage} (scene ${c.run.n + 1} of ${c.run.k} in the run)` },
];

const ORDER = Object.fromEntries(Object.keys(TAG).map((id, k) => [id, k]));
/** A base's tease over shot s: a list of the shots teased whole [{t0, t1}] (the one holding s's middle), else any value (an older
 *  project's: the whole action). */
const teased = (v, s) => (Array.isArray(v) ? v.some((x) => x.t0 <= (s.start_ms + s.end_ms) / 2 && (s.start_ms + s.end_ms) / 2 < x.t1) : !!v);
/** Shot i's facts the plan reads, from T: the where / what ids meeting it, its tags (those and its modifiers, table order), view,
 *  ending (none on a carried shot; the marked one, then an idle effect over the whole shot (until Task 6.1 deletes the kind), then
 *  the derived one (read.js restEnding) until the shot is tracked: an intro / outro only on a shot with no view of its own, a cutaway has none), the band of the action under it
 *  (range; tease: teased), fill, repositioning. */
export function shotFacts(T, i, fx = T.fx, tracked = false) {
  const s = T.shots[i], b = shotBase(T, i), view = shotView(T, i), spans = modSpans(fx, s);
  const idle = !!spans.idle?.some((x) => x.t0 === s.start_ms && x.t1 === s.end_ms);   // a one-tag category: only over all of it
  if (!idle) delete spans.idle;
  const acts = shotActs(T, i).filter((e) => typeof e === 'string' || (e.t1 > s.start_ms && e.t0 < s.end_ms)).map((e) => (typeof e === 'string' ? e : e.id));
  const tags = [...new Set([...acts, ...Object.keys(spans)])].sort((x, y) => ORDER[x] - ORDER[y]);
  const end = tracked ? null : restEnding(T, i), derived = (end === 'intro' || end === 'outro') && view ? null : end;
  const pos = repositionsIn(T, s.start_ms, s.end_ms);
  return { s, acts, tags, spans, view, st: shotCarried(T, i) ? null : markEnding(T, i) ?? (idle ? 'idle' : derived), range: b?.mark.range, tease: teased(b?.mark.tease, s), fill: shotFill(T, i), positioning: pos.length ? pos : undefined };
}

/**
 * Per shot of T (the timeline: read.js; a shot that holds more than one action: per part of it, actionParts, with p = its place among
 * the parts): {i (the shot's index), t0, t1, lo, hi, lo1, hi1 (the band at the shot's end), reason, rule,
 * tags, family, source: 'tracked' | 'gap' | 'none', stats, run: {id, n, k, family, density, floor}, pieces: [{t0, t1, lo, hi, lo1,
 * hi1}] (the Reshape spans: the shot minus its knotting effects; a tied stretch a tie piece in tieBand)}. Deterministic.
 * opts: profile (device profile: range, maxSpeed, device?), policy (POLICY keys), fx (default T.fx: the event modifiers and the
 * knotting effects), linked(i) (shot i has a tracker run: not a gap), maxSpeed (pos/s, default the profile's, else 400), shafts
 * (shot index -> {share, conf: channel {t, v}} from the shot's run: lib/shaft.js; the app's finishEnv gives it), quiet
 * (shot index -> 0..1: its run barely moved there, so the pass moves its strokes by that share only; tracking/motion.js quietAt).
 */
export function rangePlan(T, script = [], { profile = null, policy = {}, fx = T?.fx ?? [], linked = () => false, lowMotion = () => false, maxSpeed, shafts = null, quiet = null } = {}) {
  T = actionParts(T);
  const P = { ...POLICY, ...policy }, devId = profile?.device === 'machine' || profile?.device === 'stroker' ? profile.device : P.device === 'machine' ? 'machine' : 'stroker';
  const dev = DEVICE[devId], cap = maxSpeed ?? profile?.maxSpeed ?? 400;
  const F = devId === 'machine' ? clamp(Math.max(P.floor ?? 0, profile?.range?.[0] ?? 0), 0, 90) : 0;
  const squash = (v) => F + (v * (100 - F)) / 100;   // ladder space -> the device's usable 0..100
  // ---- runs: same act family in a row; cutaways (off-screen / blank) are transparent, a structure scene or an orgasm
  // ends one, a continuing scene always rejoins
  const info = (T?.shots || []).map((_, p) => {
    const i = T.of?.[p] ?? p, f = shotFacts(T, p, fx, linked(i)), t0 = f.s.start_ms, t1 = f.s.end_ms;
    return { ...f, i, p, t0, t1, pts: hasPoints(script, t0, t1), fam: f.tease ? null : shotBase(T, p)?.mark.tag === 'teasing' ? 'tease' : familyOf(f.acts, f.tags), stats: statsOf(script, t0, t1, f.positioning) };
  });
  const runs = [];
  let cur = null;
  for (const c of info) {
    if (c.view === 'offscreen' || c.view === 'blank' || c.tease) continue;   // a teased dead gap is no act either
    if (c.st) { cur = null; continue; }
    if (c.fam === 'exposed') continue;   // dick out, no act: in no run, and transparent like a cutaway
    if (!c.fam && c.pts) { c.fam = cur?.family ?? 'penetration'; c.untagged = true; }
    if (!c.fam) continue;
    if (!cur || cur.family !== c.fam) runs.push((cur = { id: runs.length, family: c.fam, members: [] }));
    c.run = cur; cur.members.push(c);
    if (c.tags.includes('orgasm')) cur = null;
  }
  const kn = knotSpans(info, script, fx);
  for (const r of runs) {
    const k = r.members.length, span = r.members.reduce((a, c) => a + c.t1 - c.t0, 0);
    r.density = span > 0 ? r.members.reduce((a, c) => a + covered(kn, c.t0, c.t1), 0) / span : 0;
    const f = clamp((r.density - KNOT_DENSITY.low) / (KNOT_DENSITY.high - KNOT_DENSITY.low), 0, 1);
    r.reserve = f * P.knotReserve;
    r.floor = f > 0 ? r.reserve + 5 * f : 0;   // the ordinary strokes stay above the reserve: each pop reads deeper
    r.amp = median(r.members.filter((c) => c.stats.turns >= 3).map((c) => c.stats.amp));
    r.members.forEach((c, n) => { c.n = n; c.u0 = n / k; c.u1 = (n + 1) / k; });
  }
  // ---- bands
  const out = [], tied = tiedSpans(T), tieIn = new Set(tied.map((x) => x.edges.in).filter(Boolean));
  let prev = null;
  for (const c of info) {
    // an orgasm span over part of the shot: the shot keeps its own rule, the span is an overlay (autorange-env envelope);
    // paw-7p1h: a push / pull over part of it too (its span is carved out as a knot span below, the rest ranged)
    const part = (id) => !!c.spans[id]?.length && covered(c.spans[id].map((x) => [x.t0, x.t1]), c.t0, c.t1) < c.t1 - c.t0 - 50;
    const drop = ['orgasm', 'insertion', 'pullout'].filter(part);
    const ctx = { ...c, tags: drop.length ? c.tags.filter((t) => !drop.includes(t)) : c.tags, run: c.run ? { ...c.run, n: c.n, k: c.run.members.length } : null, prev, P, dev };
    const rule = RULES.find((r) => r.test(ctx)) ?? null;
    const gap = !c.pts && !!c.run && !c.untagged && !linked(c.i) && rule?.id !== 'manual';
    const off = !!c.range?.off;   // flattened: its points are final
    const source = !off && rule && rule.apply !== false && (c.pts || gap) ? (c.pts ? 'tracked' : 'gap') : 'none';
    let b = rule ? rule.band(ctx) : { ...(prev ?? { lo: REST, hi: REST }), final: true };
    const final = !!b.final;
    b = { lo: b.lo, hi: b.hi, lo1: b.lo1 ?? b.lo, hi1: b.hi1 ?? b.hi };
    const notes = off ? ['left as it is: its points play unranged (flattened or cleared; double-click: back to the policy)'] : [];
    const auto = !!rule && !final;
    if (auto && c.run && c.run.floor > 0 && rule.id === 'build-up') {   // knot-heavy run: ordinary strokes above the reserve
      for (const k of ['lo', 'lo1']) b[k] = Math.max(b[k], c.run.floor);
      notes.push(`knotting ${r0(100 * c.run.density)} % of this run → floor ${r0(c.run.floor)}`);
    } else if (auto && c.run && c.run.density > 0 && rule.id === 'build-up') notes.push(`knotting ${r0(100 * c.run.density)} % of this run → no reserve`);
    if (auto && rule.id !== 'rest' && rule.id !== 'rest-after' && rule.id !== 'exposed') {
      const st = c.stats, anchor = (lo, hi, w) => [hi - w, hi];   // shrink from the deep end (the out end stays)
      let w = 1;
      if (st.turns >= 3 && c.run?.amp > 0 && st.amp < 0.6 * c.run.amp) { w = clamp(st.amp / (0.6 * c.run.amp), 0.4, 1); notes.push(`small strokes (${r0(st.amp)} vs ${r0(c.run.amp)} in the run): band ×${w.toFixed(2)}`); }
      w *= dev.amp * clamp(P.width ?? 1, 0.5, 1.2);
      for (const [lo, hi] of [['lo', 'hi'], ['lo1', 'hi1']]) {
        let width = (b[hi] - b[lo]) * w;
        if (st.turns >= 3 && st.halfMs > 0 && cap > 0) {
          const max = (cap * st.halfMs * dev.speed) / 1000;
          if (width > max) { width = max; if (lo === 'lo') notes.push(`fast (${r0(st.halfMs)} ms half-strokes): band ${r0(max)} wide for ${cap}/s`); }
        }
        [b[lo], b[hi]] = anchor(b[lo], b[hi], width);
      }
      // slide the band (each value clamped to 0..100 on its own: a scene still ends where the next begins)
      if (P.offset) for (const k of ['lo', 'hi', 'lo1', 'hi1']) b[k] = clamp(b[k] + P.offset, 0, 100);
    }
    // paw-8i5g: the owner's marks (lib/anchors.js: anchors, and the shaft's hilted / fully out marks off a licking-only shot) set the
    // fused scale of the whole shot (fusion.js marksTeach), so the band reaches 0 / 100 at a marked end over the whole shot (the
    // machine's floor still applies) and the depth map keeps the marked end where the stroke already has it (autorange-env.js
    // pieceMap). A hand-set band (manual) still wins
    const an = !final ? withShaftMarks(shotAnchors(c.s), c.s.derive?.shaft, c.tags)
      .filter((a) => !a.turn && a.ms >= c.t0 && a.ms < c.t1) : [];
    const marked = { in: an.some((a) => a.pos === 0), out: an.some((a) => a.pos === 100) };
    if (marked.in) { b.lo = b.lo1 = 0; notes.push('fully in from the marks'); }
    if (marked.out) { b.hi = b.hi1 = 100; notes.push('fully out from the marks'); }
    if (!final) for (const k of ['lo', 'hi', 'lo1', 'hi1']) b[k] = squash(b[k]);
    for (const k of ['lo', 'hi', 'lo1', 'hi1']) b[k] = clamp(r0(b[k]), r0(F), 100);   // a machine's floor holds even for a dragged band
    // pieces: the scene minus its knotting effects (the tied stretches are cut in below, across cuts: tieCut)
    const pieces = [];
    const last = out[out.length - 1];
    if (source === 'tracked' && c.tease) notes.push('teased (a dead gap filled): no reshape');
    if (source === 'tracked' && !c.tease) {
      const bandAt = (t) => { const u = (t - c.t0) / Math.max(1, c.t1 - c.t0); return [r0(b.lo + (b.lo1 - b.lo) * u), r0(b.hi + (b.hi1 - b.hi) * u)]; };
      const knots = (fx || []).filter((e) => (e?.kind === 'knotting' || isPushFx(e)) && !e.muted && e.t0 < c.t1 && e.t1 > c.t0).sort((x, y) => x.t0 - y.t0);
      let t = c.t0;
      // a new run eases in from the band before over policy.ease strokes (its first piece split)
      let easeMs = P.ease > 0 && c.n === 0 && rule?.id === 'build-up' && last?.source === 'tracked' && last.t1 >= c.t0 - 1 && last.run?.id !== c.run?.id
        ? Math.min(P.ease * 2 * (c.stats.halfMs || 500), (c.t1 - c.t0) / 2) : 0;
      if (easeMs >= 2) notes.push(`eases in from S${last.i + 1} over ${+P.ease.toFixed(1)} stroke${P.ease === 1 ? '' : 's'}`);
      const push = (a, z) => {
        if (z - a < 2) return;
        if (easeMs >= 2 && a === c.t0 && z - a > easeMs + 2) {
          const e = r0(a + easeMs), [lo1, hi1] = bandAt(e);
          pieces.push({ t0: a, t1: e, lo: last.lo1, hi: last.hi1, lo1, hi1, ease: true });
          a = e + 1;
        }
        easeMs = 0;
        const [lo, hi] = bandAt(a), [lo1, hi1] = bandAt(z);
        pieces.push({ t0: a, t1: z, lo, hi, lo1, hi1 });
      };
      for (const e of knots) { push(t, Math.min(c.t1, e.t0)); t = Math.max(t, tieIn.has(e.id) ? e.t1 : e.t1 + 1); }   // a Tie's end point held too: it pulls out onto the level there
      push(t, c.t1 - 1);
      if (knots.length) notes.push(`knot span${knots.length > 1 ? 's' : ''} left to the Knotting modifier`);
    }
    const calm = c.range?.lo != null ? 1 : quiet?.[c.i] ?? 1;   // his own band on the shot is his word
    const row = { i: c.i, ...(T.of && { p: c.p }), t0: c.t0, t1: c.t1, ...b, rule: rule?.id ?? null, reason: [rule ? rule.reason(ctx) : 'nothing to range', ...notes].join('; '),
      tags: c.tags, family: c.fam, source, stats: c.stats, manual: c.range?.lo != null, off, pieces, ...(marked.in || marked.out ? { marked } : {}),
      // the pass: a filled scene's depth is not tracked (lean on the band); the scene's own strength scales the policy's
      shaft: shaftOfShot(c.s, shafts?.[c.i]),
      trust: c.fill || c.view === 'offscreen' ? 0 : clamp(P.keep ?? 0.8, 0, 1), strength: clamp((P.strength ?? 1) * (c.range?.strength ?? 1), 0, 1) * calm,
      policyStrength: clamp(P.strength ?? 1, 0, 1), sceneStrength: clamp(c.range?.strength ?? 1, 0, 1) * calm, ...(calm < 1 && { calm }), cap,
      // the envelope's overlays: the orgasm band (squashed), the deepest the device goes, a knot-heavy run's reserve
      orgasm: [r0(squash(P.orgasmLo ?? ORGASM[0])), r0(squash(P.orgasmHi ?? ORGASM[1]))], deep: r0(F), knotFloor: !!(c.run && c.run.floor > 0),
      run: c.run ? { id: c.run.id, n: c.n, k: c.run.members.length, family: c.run.family, density: c.run.density, floor: r0(squash(c.run.floor)) } : null,
      ...(c.positioning ? { skip: c.positioning } : {}) };   // paw-2lp7.1: the depth pieces read no turn there (autorange-env.js envOf)
    if (source === 'gap') { row.kind = c.tags.includes('orgasm') ? 'orgasm' : c.tags.includes('knotting') ? 'knotting' : GAP_KIND[c.fam]; row.recipe = resolveSegment({ kind: row.kind }).recipeId; }
    // dead gaps -> a tease at the top of the band: a scene with no act and no points, a run with almost no motion,
    // and long spans of a tracked scene with no points (act gaps keep their act recipe)
    row.tease = [];
    if (!c.tease && c.view !== 'offscreen' && c.view !== 'blank' && source !== 'gap' && rule?.id !== 'insertion') {   // a slow push has long point gaps: no tease
      const why = lowMotion(c.i) ? 'almost no motion' : !c.pts && !c.run && !c.fam && !linked(c.i) ? 'no act' : null;
      if (why) row.tease.push({ t0: c.t0, t1: c.t1, why, whole: true });
      // paw-2lp7.1: a hole over a positioning range is no dead gap (the ease goes there)
      else if (c.pts) row.tease.push(...holesOf(script, c.t0, c.t1).filter((h) => !c.positioning?.some(([a, b]) => a < h.t1 && b > h.t0)));
    }
    if (row.tease.length) {
      const wide = row.source !== 'none' && Math.max(row.hi, row.hi1) - Math.min(row.lo, row.lo1) >= 20;
      const hi = wide ? (row.hi + row.hi1) / 2 : 100, lo = wide ? (row.lo + row.lo1) / 2 : r0(F);
      row.teaseHi = r0(hi); row.teaseLo = r0(hi - clamp(P.teaseShare ?? 0.2, 0.05, 0.6) * (hi - lo));
      row.teaseRate = 2000 / clamp(P.teasePeriod || 3000, 1000, 8000);
    }
    out.push(row);
    if (rule && rule.id !== 'inherit' && rule.id !== 'unseen') prev = b;
  }
  // unseen shots (off-screen, filled / bridged): the band eases from the ranged shot before to the one after, so the
  // fill is continuous with both; a fill from one side holds that side's band and eases to the other near the far end
  const ranged = (r) => r.source !== 'none' && r.rule !== 'unseen' && r.rule !== 'inherit';
  for (let k = 0; k < out.length; k++) {
    const r = out[k];
    if (r.rule !== 'unseen') continue;
    const before = out.slice(0, k).reverse().find(ranged), after = out.slice(k + 1).find(ranged), mode = info[k].fill ?? 'both';
    const A = before ? [before.lo1, before.hi1] : after ? [after.lo, after.hi] : [REST - 2, REST], Z = after ? [after.lo, after.hi] : A;
    const t0 = r.t0, t1 = r.t1 - 1, e = Math.min(1500, (t1 - t0) / 4);
    r.lo = A[0]; r.hi = A[1]; r.lo1 = Z[0]; r.hi1 = Z[1];
    const piece = (a, z, L0, L1) => ({ t0: a, t1: z, lo: L0[0], hi: L0[1], lo1: L1[0], hi1: L1[1] });
    r.pieces = r.source !== 'tracked' ? [] : mode === 'before' && after ? [piece(t0, t1 - e - 1, A, A), piece(t1 - e, t1, A, Z)]
      : mode === 'after' && before ? [piece(t0, t0 + e, A, Z), piece(t0 + e + 1, t1, Z, Z)] : [piece(t0, t1, A, Z)];
    const nm = (x) => (x ? `S${x.i + 1}` : '');
    r.reason = `${r.reason}: band ${mode === 'before' ? `held from ${nm(before)}, eased to ${nm(after)}` : mode === 'after' ? `eased from ${nm(before)}, held at ${nm(after)}` : `eased ${nm(before) || '?'} → ${nm(after) || '?'}`}`;
  }
  // tied (read.js tiedSpans: from a Tie to its Untie / a Knotting / the action's end, across cuts): held in the tied band
  const holds = tied.flatMap((x) => x.holds);
  if (holds.length) {
    const [lo, hi] = tieBand(P, squash);
    for (const r of out) {
      if (r.source !== 'tracked' || !r.pieces.length) continue;
      const n = r.pieces.length;
      r.pieces = tieCut(r.pieces, holds, lo, hi);
      if (r.pieces.length !== n || r.pieces.some((p) => p.tie)) r.reason += `; tied: held at ${lo}–${hi}`;
    }
  }
  return out;
}

/** The tied band [lo, hi] (pos, 0 = deepest): the deep end to the tie (policy.tie, else the knot reserve), through squash (Autorange:
 *  the machine's floor; off: none, the device's own 0..100). One rule for both: rangePlan's tie pieces, tiePlan. */
export const tieBand = (P, squash = (v) => v) => [r0(squash(0)), r0(squash(P.tie ?? P.knotReserve))];

/** pieces with every part inside a hold ([[a, b]], sorted) a tie piece {lo, hi, tie: true}; the parts outside keep their band
 *  (its values at the new ends). */
function tieCut(pieces, holds, lo, hi) {
  const out = [];
  for (const p of pieces) {
    const at = (t) => { const u = (t - p.t0) / Math.max(1, p.t1 - p.t0); return [r0(p.lo + (p.lo1 - p.lo) * u), r0(p.hi + (p.hi1 - p.hi) * u)]; };
    const part = (a, z) => { if (a === p.t0 && z === p.t1) return p; const [l0, h0] = at(a), [l1, h1] = at(z); return { ...p, t0: a, t1: z, lo: l0, hi: h0, lo1: l1, hi1: h1 }; };
    let t = p.t0;
    for (const [a, b] of holds) {
      if (b < t || a > p.t1) continue;
      const x = Math.max(t, a), z = Math.min(p.t1, b);
      if (x - 1 - t >= 2) out.push(part(t, x - 1));
      if (z - x >= 2) out.push({ t0: x, t1: z, lo, hi, lo1: lo, hi1: hi, tie: true });
      t = z + 1;
    }
    if (p.t1 - t >= 2) out.push(part(t, p.t1));
  }
  return out;
}

/** The tied hold with Autorange off (finish.js): one row per hold, its one tie piece in tieBand (no floor), for rangePass, the
 *  pass Autorange runs, so both hold the same way. opts: policy, maxSpeed / profile (the pass's speed cap). */
export function tiePlan(T, script = [], { policy = {}, profile = null, maxSpeed } = {}) {
  const P = { ...POLICY, ...policy }, [lo, hi] = tieBand(P), cap = maxSpeed ?? profile?.maxSpeed ?? 400;
  return tiedSpans(T).flatMap((x) => x.holds).filter(([a, b]) => b - a >= 2).map(([a, b], k) => ({
    i: -1 - k, t0: a, t1: b, rule: 'tie', source: 'tracked', stats: statsOf(script, a, b), pieces: [{ t0: a, t1: b, lo, hi, lo1: lo, hi1: hi, tie: true }],
    trust: clamp(P.keep ?? 0.8, 0, 1), policyStrength: clamp(P.strength ?? 1, 0, 1), sceneStrength: 1, cap, deep: 0 }));
}

/** Did the shot's depth come from the shaft (paw-azd: lib/strokes.js range 'shaft', its strokes pinned to the measured
 *  inserted fraction)? The shot's own choice (derive.strokes.range) wins; unset = the default, which is 'shaft' where the
 *  run's SAM shaft is confident over most of the shot (share >= SHARE_MIN). -> {conf (the run's confidence channel
 *  {t, v} | null = confident throughout)} | null. */
function shaftOfShot(s, sh) {
  const r = s?.derive?.strokes?.range;
  if (r === 'shaft') return { conf: sh?.conf ?? null };
  return r == null && sh && sh.share >= SHARE_MIN ? { conf: sh.conf ?? null } : null;
}

/** Spans of [t0, t1] with no point for over HOLE_MS (a margin kept at both ends for the join). -> [{t0, t1, why}] */
function holesOf(script, t0, t1) {
  const ats = [t0];
  for (let k = lowerBound(script, t0 + 1); k < script.length && script[k].at < t1; k++) ats.push(script[k].at);
  ats.push(t1);
  const out = [];
  for (let k = 1; k < ats.length; k++) {
    const a = ats[k - 1], z = ats[k], m = Math.min(800, (z - a) / 6);
    if (z - a > HOLE_MS) out.push({ t0: r0(a + m), t1: r0(z - m), why: `${((z - a) / 1000).toFixed(1)} s without points` });
  }
  return out;
}

/** The gap list of a plan: act gaps (source 'gap': their act's recipe) and the dead-gap teases as rows of their own
 *  ({...scene row, t0, t1 = the span, kind 'tease', recipe 'tease-top', lo / hi = the tease band, rate, why, whole}). */
export const gapRows = (plan) => plan.flatMap((r) => [
  ...(r.source === 'gap' ? [r] : []),
  ...(r.tease || []).map((s) => ({ ...r, ...s, source: 'gap', kind: 'tease', recipe: 'tease-top', lo: r.teaseLo, hi: r.teaseHi, lo1: r.teaseLo, hi1: r.teaseHi, rate: r.teaseRate })),
]);

/** The scene's band moved by hand: scene.range {lo, hi, lo1, hi1, strength?} ({off: true} = left as it is; {strength}
 *  alone = the policy's band at that strength; null clears it = back to the policy). -> new list. */
export function setSceneRange(scenes, i, range) {
  return scenes.map((s, k) => {
    if (k !== i) return s;
    const { range: _, ...rest } = s;   // eslint-disable-line no-unused-vars
    if (!range) return rest;
    if (range.off) return { ...rest, range: { off: true } };
    const q = (v) => clamp(r0(v), 0, 100), r = {};
    if (range.lo != null) Object.assign(r, { lo: q(range.lo), hi: q(range.hi), lo1: q(range.lo1 ?? range.lo), hi1: q(range.hi1 ?? range.hi) });
    if (Number.isFinite(range.strength) && range.strength < 1) r.strength = Math.round(clamp(range.strength, 0, 1) * 100) / 100;
    return Object.keys(r).length ? { ...rest, range: r } : rest;
  });
}

/**
 * A gap's suggestion: the act's recipe (row.kind -> gen/recipes.js) inside the scene's band, timed by the neighbors'
 * turns (follow carries their cadence like the bridge). -> Script strictly inside (t0, t1), [] when the recipe gives none.
 */
export function gapScript(row, script = [], { maxSpeed = 400, minGapMs = 20, contextMs = 10000, seed = 0 } = {}) {
  if (row?.source !== 'gap' || !(row.t1 > row.t0)) return [];
  const lo = r0((row.lo + row.lo1) / 2), hi = r0((row.hi + row.hi1) / 2);
  const turns = [...baseTurns(script, row.t0 - contextMs, row.t0), ...baseTurns(script, row.t1, row.t1 + contextMs)];
  try {
    const r = row.kind === 'tease' ? resolveSegment({ recipe: 'tease-top', params: { lo, hi, ...(row.rate > 0 && { rate: row.rate }) } })
      : resolveSegment({ kind: row.kind, params: { lo, hi, carry: true, gapFactor: 1.5, gapMinMs: 800 } });
    const s = r.gen(row.t0, row.t1, r.params, { turns, maxSpeed, minGapMs, seed: hashSeed(seed, row.t0) });
    return s.filter((p) => p.at > row.t0 && p.at < row.t1).map((p) => ({ at: r0(p.at), pos: clamp(r0(p.pos), 0, 100) }))
      .filter((p, k, a) => !k || p.at > a[k - 1].at);
  } catch { return []; }
}

/** "gap: S7 oral — fill with oral recipe at 55–95" | "gap: S12 (no act) — tease at 80–100". */
export const gapText = (row) => (row.kind === 'tease' ? `gap: S${row.i + 1} (${row.why}) — tease at ${row.lo}–${row.hi}`
  : `gap: S${row.i + 1} ${row.kind} — fill with ${row.recipe} recipe at ${Math.min(row.lo, row.lo1)}–${Math.max(row.hi, row.hi1)}`);

// the live pass and the band envelope (per-piece corners, keys, modifier overlays): lib/autorange-env.js
export { rangePass, pieceMaps, pieceMap, envelope, EASE_MS } from './autorange-env.js';
