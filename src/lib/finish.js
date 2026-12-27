// finish.js -- what plays and exports, as a small stack evaluated in a fixed order; nothing in it is ever baked:
//   1. base       the stroke as lib/script-of.js scriptOf gives it (paw-x7w7): the baked points (doc.axes.stroke: what Bake,
//                 Smart stroke, insertion pushes and hand edits write; a lane drag edits it) with the live runs, fills and
//                 bridges in where nothing is baked
//   2. autorange  a live depth pass over the whole stroke (lib/autorange rangePass), from the timeline (doc.timeline: the
//                 action line's bands, the shots) and doc.finish {autorange: on, policy (strength, keep, ...)};
//                 recomputed from the current base, timeline, effects. Off: only the tied stretches (after a Tie, read.js
//                 tiedSpans) held in the tied band by the same pass (lib/autorange tiePlan), so a Tie holds either way
//   3. joins      paw-1292.9: a Join on every cut (lib/join.js joinsOf: doc.finish.joins {all, at, off}; none in a tied stretch: actingJoins), applied first in
//                 the modifier pass: the stub before a cut and the warm-up after it tidied, the depth matched across it; paw-o3o6t:
//                 Make loop (doc.finish.loop) joins the end to the start the same way (lib/join.js loopSeam: the end bends to the start)
//   4. modifiers  doc.fx, live (lib/fx applyFx) on top of the ranged trace: a spurt rings around it, a knot keeps the
//                 reserve the pass left below its strokes (the pass leaves knot spans to the Knotting modifier)
//   then        paw-v45s, "points always win": a point the owner placed (Nudge / Patch, lib/hand.js) is put back where he
//                 dropped it, whatever 2-4 made of it
//   last        paw-actp: every cut held to the realistic ceiling (CEILING; lib/join.js capSeams), his placed points never moved
//                 (a cut they hold over it is reported: seamsHeld)
// No layer reads the device profile (owner Dec 18: "the script is for a realistic ceiling, not for a device, the player handles
// that"): the device's speed and interval shape only what goes to the device (packages/device/config.js configFor, the device
// lines, the device preview) and the explicit Device safe export.
// The plan and the envelope read the timeline with the doc's effects (orgasm / knotting bands). A doc with no timeline has nothing
// to range. finalScript(doc, axis, env) is memoized on its inputs' identities (the timeline's: its shots apart from their painted
// groups, paw-o60v.6, its marks); save / export, playback, the device preview and the
// Machine read it (finalOf(app)). Other axes have no layers: their points are final. Flatten (timeline.flatten) is the
// one explicit write of the final into the base.
import { applyFx, liveFx } from './fx.js';
import { joinsOf, cutsOf, capSeams, loopSeam } from './join.js';
import { isHanded, notHand, pinHand, pinnedAt, handEdit, handScript } from './hand.js';   // paw-1292.4: the hand kinds already play in scriptOf
import { rangePlan, rangePass, tiePlan, tieBand, POLICY } from './autorange.js';
import { unbaked, aroundBaked, weave, apart } from './autorange-env.js';
import { groupsAside } from '../features/timeline/shots.js';
import { tiedSpans } from '../features/timeline/read.js';
import { CEILING } from './ceiling.js';
import { frameLen } from './lane.js';
import { scriptOf, rawScriptOf } from './script-of.js';
import { howOf, sectionsOf } from './provenance.js';

/** doc.finish defaults: the pass off, the project's policy (null = env / defaults; its strength / keep drive the pass),
 *  the owner's hand pieces and keys on the band envelope, and the stretches Bake wrote (baked: both lib/autorange-env.js). */
export const FINISH = Object.freeze({ autorange: false, policy: null, bands: [], keys: [] });
export const finishOf = (doc) => ({ ...FINISH, ...(doc?.finish || {}) });
const NO_TIMELINE = Object.freeze({ shots: [], marks: [], detail: { spans: [] }, dur: 0 });
/** The timeline the plan and the envelope read (doc.svelte.js Doc.timeline; docOf carries it) with the doc's effects (a caller may
 *  pass edited ones). */
const timelineFor = (doc) => ({ ...(doc?.timeline ?? NO_TIMELINE), fx: doc?.fx || [] });

const memo = new WeakMap(), held = new WeakMap();
/** paw-actp: the cuts a final (finalScript's result) plays over the ceiling because the owner's placed points hold them
 *  there: [{at (the cut), speed (u/s)}]. */
export const seamsHeld = (fin) => held.get(fin) || [];
const envKey = (e) => `${frameLen(e.grid)}|${e.policy ? JSON.stringify(e.policy) : ''}|${e.shaftsId ?? 0}|${e.fades?.length ? JSON.stringify(e.fades) : ''}|${e.partsId ?? ''}|${e.rawId ?? ''}`;
export { CEILING };
/** paw-r9nh: the modifiers under the ceiling, their events on the player's frames. The device profile is never read here. */
export const fxCtxOf = (env = {}) => ({ maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs, grid: env.grid || undefined,
  ...(env.partMotion ? { partMotion: env.partMotion, samStretch: env.samStretch, partsId: env.partsId } : {}),   // paw-5q927: a strength that follows a tracked part or a SAM run (timeline/strength-follow.js)
  ...(env.rawMotion ? { rawMotion: env.rawMotion, rawId: env.rawId } : {}) });   // paw-ew28f: Match strokes times a bounce by the tracked motion

/** The pass's overrides (lib/autorange-env.js): the timeline (shots, action runs, modifiers) and the owner's hand pieces / keys. */
export const overridesOf = (doc, f = finishOf(doc)) => ({ T: timelineFor(doc), bands: f.bands || [], keys: f.keys || [] });

/** The autorange plan the pass uses (lib/autorange rangePlan) for doc as it is, under the ceiling. env: {policy (under the
 *  project's own), shafts (shot -> the run's shaft: measured depth, lib/autorange shaftOfShot), quiet (shot -> 0..1, a shot whose run barely moved), shaftsId (of both)}. */
export function finishPlan(doc, env = {}, f = finishOf(doc)) {
  return rangePlan(timelineFor(doc), unbaked(doc?.axes?.stroke || [], f.baked), { policy: { ...(env.policy || {}), ...(f.policy || {}) },
    maxSpeed: CEILING.maxSpeed, shafts: env.shafts ?? null, quiet: env.quiet ?? null });
}

/** What the Joins and modifiers are given (finalScript): the stroke, through Autorange when it is on, else through the Tie's hold
 *  (paw-b7rl9: the tied stretches only, by the same pass; the base itself when there is none). paw-l2we5: Remove this stroke
 *  measures a Join's fill on this, as joinFx sees it. */
export function joinInput(doc, env = {}, f = finishOf(doc)) {
  const base = doc?.axes?.stroke || [];
  if (f.autorange) return aroundBaked(base, f.baked, (b) => rangePass(b, finishPlan(doc, env, f), { ...overridesOf(doc, f), fades: env.fades || [] }));   // env.fades: paw-ef73.9 soft starts
  const tp = tiePlan(timelineFor(doc), base, { policy: { ...(env.policy || {}), ...(f.policy || {}) }, maxSpeed: CEILING.maxSpeed });
  return tp.length ? rangePass(base, tp) : base;
}

/** The script that plays and exports for an axis: base -> autorange (when on) -> live modifiers. Same array back while
 *  nothing changes it (the base itself when no layer acts). env.mods = {of, list}: the modifiers as they act when `of`
 *  is doc.fx (timeline/mods-tracked.js: a tracked one with its fitted timing). */
export function finalScript(doc, axis = 'stroke', env = {}) {
  const base = doc?.axes?.[axis] || [];
  if (axis !== 'stroke' || base.length < 2) return base;
  const fx0 = env.mods && env.mods.of === doc.fx ? env.mods.list : doc.fx || [], fx = isHanded(base) ? notHand(fx0) : fx0, fin = doc.finish || null, k = envKey(env), c = memo.get(base);
  const shots = doc.timeline?.shots || [], sc = groupsAside(shots), marks = doc.timeline?.marks, dur = doc.timeline?.dur;
  if (c && c.fx === fx && c.shots === sc && c.marks === marks && c.dur === dur && c.fin === fin && c.k === k) return c.out;
  const f = finishOf(doc);
  // Autorange, or with it off the tied stretches only (read.js tiedSpans, held the same way: lib/autorange tiePlan): joinInput
  // paw-vz02u: with a stretch baked, the rest is worked out as if it were not (free: every layer reads the points from before the bake,
  // its modifiers live) and the stretch plays its baked points
  const src = unbaked(base, f.baked), free = src === base ? null : joinInput({ axes: { stroke: src }, fx: doc.fx, timeline: doc.timeline }, env, { ...f, baked: null });
  // paw-1292.9: before the user's modifiers (liveFx sorts by t0: the joins go first); none on a cut in a tied stretch (actingJoins)
  const tied = tiedSpans(timelineFor(doc)), joins = calmJoins(actingJoins(doc, shots), shots, env.quiet), modsIn = (live) => { const ids = new Set(live.flatMap((x) => x.fx || [])); return heldEdges(ids.size ? fx.map((e) => (e?.baked && ids.has(e.id) ? { ...e, baked: false } : e)) : fx, tied); };
  const layers = (s, joins, mods = modsIn([])) => {
    if (f.loop) s = loopSeam(s, dur, f.joins, { holds: tied.flatMap((x) => x.holds), shots });   // paw-o3o6t: Make loop, a Join too (before the modifiers)
    if (joins.length || liveFx(mods).length) s = applyFx(s, joins, { ...fxCtxOf(env), ...tiedCtx(tied, { ...POLICY, ...(env.policy || {}), ...(f.policy || {}) }) }, mods);   // paw-r9nh: under the ceiling (CEILING)
    return pinHand(s, base, fx);   // paw-v45s: the owner's Nudge / Patch points pass through every layer unchanged
  };
  let out;
  if (!free) out = layers(joinInput(doc, env, f), joins);
  else {
    const J = f.joins || {}, within = (k) => f.baked.some((x) => k > x.t0 && k < x.t1);
    out = layers(free, calmJoins(actingJoins({ fx: doc.fx, timeline: doc.timeline, finish: { ...f, joins: { ...J, baked: (J.baked || []).filter((k) => !within(k)) } } }, shots), shots, env.quiet), modsIn(f.baked));
    for (const g of apart(f.baked)) out = weave(out, layers(weave(free, base, g), joins, modsIn(f.baked.filter((x) => !g.includes(x)))), g);
  }
  const cap = capSeams(out, cutsOf(shots), fxCtxOf(env), pinnedAt(base, fx));   // paw-actp: the ceiling at every cut, his points never moved
  out = cap.out;
  if (cap.held.length) held.set(out, cap.held);
  memo.set(base, { fx, shots: sc, marks, dur, fin, k, out });
  return out;
}

/** joins with the depth matching at a still shot's cut taken down by that shot's share (quiet: finishPlan's): its noise is not drawn out to
 *  the strokes beside it, nor they down to it. */
const calmJoins = (joins, shots, quiet) => (!quiet || !Object.keys(quiet).length ? joins : joins.map((j) => {
  if (j.key != null) return j;   // his own Join there
  const c = Math.min(1, ...shots.flatMap((s, i) => (quiet[i] != null && (Math.abs(s.start_ms - j.at) <= 1 || Math.abs(s.end_ms - j.at) <= 1) ? [quiet[i]] : [])));
  return c < 1 ? { ...j, params: { ...j.params, match: (j.params?.match ?? 1) * c } } : j;
}));

/** The Joins as they act (lib/join.js joinsOf): none on a cut within a tied stretch, its edges included (both sides held in the
 *  one tied band, or the first stroke after it free: a join would match the tugs to the strokes and open or close the range).
 *  The cut lines, the join handles and "who moved this stroke" read these. */
export function actingJoins(doc, shots = doc?.timeline?.shots ?? doc?.shots ?? []) {
  const holds = tiedSpans(timelineFor(doc)).flatMap((x) => x.holds), all = joinsOf(shots, finishOf(doc).joins);
  return holds.length ? all.filter((j) => !holds.some(([a, b]) => j.at >= a && j.at <= b)) : all;
}

/** The tied stretches as the modifiers over them see them (lib/fx.js tiedOver): per hold its span [a, b], and where a knot borders it the
 *  knot's id and its pop, up to where the line is still tied once that knot has played. hi: the tie, the least the band reaches out to. */
const tiedCtx = (tied, P) => {
  const list = tied.flatMap((x) => x.holds.map(([a, b], i) => ({ a, b, ...(x.edges.in && !i ? { in: x.edges.in, popIn: x.t0 } : {}), ...(x.edges.out && i === x.holds.length - 1 ? { out: x.edges.out, popOut: x.t1 } : {}) })));
  return list.length ? { tied: list, tieHi: tieBand(P)[1] } : null;
};

/** fx with the knots that border a tied stretch (tiedSpans edges: a Tie at its end, the Untie / Knotting at its start) and the
 *  orgasms that start in one as copies flagged `held`: the knots read the held trace there (lib/fx.js knotInFx / unknotFx), so
 *  neither jumps; an orgasm keeps to the trace's own band (orgasmFx: still tied, it never opens it); everything else as it is.
 *  The same copy per effect (applyFx's cluster memo compares them by identity). */
const heldCopy = new WeakMap();
function heldEdges(fx, tied) {
  const ids = new Set(tied.flatMap((x) => [x.edges.in, x.edges.out]).filter(Boolean)), holds = tied.flatMap((x) => x.holds);
  const flag = (e) => (e?.kind === 'knotting' && ids.has(e.id)) || (e?.kind === 'orgasm' && holds.some(([a, b]) => e.t0 >= a && e.t0 < b));
  if (!fx.some(flag)) return fx;
  return fx.map((e) => {
    if (!flag(e)) return e;
    let h = heldCopy.get(e);
    if (!h) heldCopy.set(e, (h = { ...e, held: true }));
    return h;
  });
}

/** The document as the layers read it: its axis = scriptOf (baked + live, paw-x7w7); the timeline the plan reads. */
export const docOf = (app, axis = 'stroke') => { const d = app.doc; return { axes: { ...d.axes, [axis]: scriptOf(app, axis) }, fx: d.fx, timeline: d.timeline, finish: d.finish }; };
/** The app's final script: env from app.finishEnv() (the timeline feature registers it: the app's last-used policy, the
 *  shafts, the fades, the player's frames). Over scriptOf: the live runs play and export like points. */
export const finalOf = (app, axis = 'stroke') => finalScript(docOf(app, axis), axis, app.finishEnv?.() ?? {});
/** What would play if the stroke were edited to `next`: a drag on the lane shows it before anything is written. app.edit's own steps
 *  (inside a live piece a Nudge / Patch, else the points), nothing stored; the memos of the document's script are left alone (its own arrays). */
export function finalIf(app, next) {
  const d = app.doc, raw = rawScriptOf(app, 'stroke'), hand = scriptOf(app, 'stroke'), spans = app.liveOf?.('stroke')?.spans || [], env = app.finishEnv?.() ?? {};
  let fx = d.fx || [], n = 0;
  if (hand !== raw || spans.length) ({ next, fx } = handEdit({ raw, hand, spans, next, fx, base: d.axes.stroke, on: app.settings?.get('edit.asModifiers') !== false, newId: () => 'shown' + n++ }));
  // the tracked modifiers keep their fitted timing (env.mods holds it for doc.fx only)
  const fitted = env.mods?.of === d.fx && fx !== d.fx ? new Map(env.mods.list.map((e) => [e.id, e])) : null;
  return finalScript({ axes: { ...d.axes, stroke: handScript(next, fx) }, fx, timeline: d.timeline, finish: d.finish }, 'stroke', fitted ? { ...env, mods: { of: fx, list: fx.map((e) => fitted.get(e.id) ?? e) } } : env);
}
/** Every axis's final (what a save / export / pack writes): the document's axes, plus the stroke when only live points
 *  make it (a tracked video never baked). write false: a look only (the published chip), a drag's preview stays. */
export function finalAxes(app, write = true) {
  if (write) app.beforeWrite?.();   // paw-cfaz: the tracking store drops any drag preview first (what is written never reads one)
  const ids = new Set(Object.keys(app.doc.axes || {}));
  if (scriptOf(app, 'stroke').length) ids.add('stroke');
  return Object.fromEntries([...ids].map((a) => [a, finalOf(app, a)]));
}

/** The project's details as exports write them: its own, with the creator the settings name (details.creator) filled in when it has none. */
export const defaultCreator = (app) => String(app.settings?.get?.('details.creator') ?? '').trim();
export const detailsOf = (app) => {
  const d = app.doc.project?.extra?.details ?? null, def = defaultCreator(app);
  return def && !d?.creator ? { ...d, creator: def } : d;
};

/** What a written funscript says of where it came from (lib/provenance.js stamp): {project (file name), how: {axis: howOf},
 *  log: {axis: sectionsOf}} for every axis finalAxes writes. app.runSource(runId, t): the signal a live run plays there. */
export function provOf(app, project = null) {
  // paw-hci9m: the points of the files this project opened for editing, as loaded (project-logic.js buildOpenDoc)
  const opened = (a) => { const o = app.doc.project?.extra?.opened?.[a]; return Array.isArray(o) ? o.filter((p) => Array.isArray(p)) : []; };
  const d = app.doc, joins = actingJoins(d, d.shots || []), per = (fn) => Object.fromEntries([...new Set(['stroke', ...Object.keys(d.axes || {})])].map((a) => [a, fn(a)]));
  return {
    project,
    details: d.project?.extra?.details ?? null, creator: defaultCreator(app),   // paw-4onkx: the project page's details, into each funscript's metadata (project-logic.js)
    how: per((a) => howOf({ base: scriptOf(app, a), ghosts: d.ghosts, axis: a, fx: d.fx, opened: opened(a) })),
    log: per((a) => sectionsOf({ axis: a, base: d.axes?.[a] || [], live: app.liveOf?.(a) ?? null, ghosts: d.ghosts, scenes: d.shots, fx: d.fx, joins, signalOf: app.runSource, opened: opened(a) })),
  };
}

/** What the layers do to the stroke right now: {autorange: bool, effects: n live modifiers}. */
export function layersOf(doc) {
  const f = finishOf(doc);
  return { autorange: !!f.autorange, effects: liveFx(doc?.fx).length };
}
