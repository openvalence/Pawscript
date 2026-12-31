// throb-mask.js -- a Throbbing modifier's pulses from the penis mask (paw-059jm; owner 2026-12-14: "Less of a tempo and more
// accurate Sam to stroke when you tag throbbing"). When a Throbbing modifier plays the mask (its `beat`, lib/fx.js THROB_BEAT)
// and has no mask answer for its span, the sidecar's `throb` job runs over that span (a background job: SAM on the penis,
// seconds of GPU; never part of Track): seeded with his painted penis there (the modifier's own seed, else the shot's), else
// the tagger's penis box. Its answer is stored on the modifier (e.mask {t0, t1, twitches, seed, note?}) outside the undo steps
// (written, then folded into every stored state with that span: history.rebase), so an undo never takes it and never re-runs
// it, also when it lands after he moved an end (an undo to that span has it); the project is dirty, so it is saved. Moving the
// modifier's ends makes it stale, and it runs again for the new span. One job at a time and only on an idle tracker: a job of
// his (a Track, Suggest, a paint prompt) stops it (tracking.svelte.js yieldThrob), and it runs again after. lib/fx.js plays it
// (throbPulses): one pulse per twitch on its frame. No twitch, a span over 60 s, the job failed or he stopped it: the even
// beat plays (his own pulses on top), and the toast and the mark's hover say why. An answer for an older span (he moved an
// end) plays nothing: the even beat until the re-run lands. A failed job is asked again on the next change; one that can't
// run on this machine (no CUDA GPU: PERMANENT) and a stopped one only when he picks "Pulses from the penis mask" again
// (retryThrob) or the app starts again.
// His pulse edits (drag / double-click on the stroke lane, ModHandles; "Add a pulse here" / "Delete the pulse here" in the
// mark's menu) are p.edits; each goes to the usage log with the mask's proposal (timeline:throb.pulse -> fixlog fix:throb.pulse),
// each answer too (timeline:throb.mask -> auto:throb.mask), so the job's thresholds can be tuned from his edits.
// paw-dq7nt: a Winking modifier the same, on a hole clenching: its job is the sidecar's `wink`
// (his painted anus or vulva, else the tagger's), its clenches stored as e.mask.twitches, its words and usage keys its own (MASKS).
// Owner Dec 18 ("pipe existing sam into modifiers"): p.maskFrom names a SAM run's part (sam-source.js); its pulses come from
// that run's stored masks (lib/mask-signal.js samTwitches, no job), landed as e.runMask {t0, t1, from, twitches} the same way
// (syncSamMasks); no job runs for it. The run deleted: Auto again (the job), said once; e.runMask goes.
import { fxParams, throbPulses, throbEven, maskOf, MASK_MAX_MS, PULSED, MOMENT_PARENTS, parentOf } from '../../lib/fx.js';
import { samSource, samTwitches } from '../../lib/mask-signal.js';
import { runState, pipes, samLabel, sayGone } from './sam-source.js';
import { fmtMs } from '../../lib/video.js';
import { trackingOf } from './deps.js';
import { trackGroups, splitName } from '../tracking/groups.js';
import { seedsOf } from './mod-runs.js';
import { MASKS } from './mods.js';
import { shotBase } from './read.js';
import { scriptOf } from '../../lib/script-of.js';

export const JOB_DELAY_MS = 800;   // after the last change (a drag of its ends writes many)
const of = (e) => MASKS[e?.kind] ?? MASKS.throbbing;
/** The undo step names of a pulse edit on modifier e. */
export const pulseStep = (e) => ({ move: `${of(e).label}: move a pulse`, delete: `${of(e).label}: delete a pulse`, add: `${of(e).label}: add a pulse` });

/** A single throb (one beat long, a hand-placed one): no job. */
const single = (e) => fxParams(e).period >= e.t1 - e.t0;
const long = (e) => e.t1 - e.t0 > MASK_MAX_MS;
const answered = (e) => !!e.mask && e.mask.t0 === e.t0 && e.mask.t1 === e.t1;
const keyOf = (e) => `${e.id}|${e.t0}|${e.t1}`;
/** A failure no re-run fixes on this machine (the sidecar's cmd_throb: no CUDA GPU): not asked again on each change. */
export const PERMANENT = /needs (a )?CUDA|needs an NVIDIA or AMD|no (CUDA|GPU)|No module named/i;
/** The Throbbing / Winking modifiers that want the mask and have no answer for their span (one over MASK_MAX_MS too: go()
 *  says why it plays the even beat). piped(e): it reads a SAM run (no job). Pure. */
export function staleThrobs(fx, piped = null) {
  return (fx || []).filter((e) => PULSED.has(e?.kind) && !e.muted && !e.baked && !single(e) && fxParams(e).beat === 'mask' && !answered(e) && !piped?.(e) && !hasMoments(fx, e));
}
/** e has throb / wink moments under it (lib/fx MOMENT_PARENTS): it plays only those, so its mask's pulses are never used. */
export const hasMoments = (fx, e) => fx.some((m) => MOMENT_PARENTS[m?.kind]?.parent === e.kind && parentOf(fx, m) === e);
const srcOf = (e) => (PULSED.has(e?.kind) ? samSource(fxParams(e).maskFrom) : null);
const pipedIn = (app) => (e) => pipes(app, srcOf(e));

// ---- where the size is not the throb's: no mask pulse there ----
/** Detect's camera segment kinds where the camera itself moves (camera.py KINDS; handheld is a whole shot's shake, read through). */
const MOVING = ['pan', 'zoom', 'orbit', 'reciprocal'];
/** Where Detect measured the camera moving over [t0, t1] -> [[a, b]] merged, in time order (none: []). Only what was measured:
 *  never a shot's type or a move he marked. A wink's clenches are dropped there (owner Dec 18). A throb's are not (paw-mhtcu):
 *  throb.undrift takes a zoom out of the size, and only a camera pumping in and out at a stroke's rate is left (camOf). */
export function cameraMoving(shots, t0, t1, kinds = MOVING) {
  const iv = [];
  for (const s of shots || []) {
    if (!(s?.end_ms > t0 && s.start_ms < t1)) continue;
    for (const c of Array.isArray(s.camera) ? s.camera : []) if (kinds.includes(c?.kind)) iv.push([c.t0, c.t1]);
  }
  const out = [];
  for (const [a, b] of iv.map(([a, b]) => [Math.max(a, t0), Math.min(b, t1)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) {
    const p = out[out.length - 1];
    if (p && a <= p[1]) p[1] = Math.max(p[1], b); else out.push([a, b]);
  }
  return out;
}
/** Do the pulses keep time with the strokes over [a, b]: one a stroke, at the same point of it (a hand or a body covering the
 *  shaft at the stroke's rate)? at: the pulses' times, stroke: the axis' points. */
export function withStrokes(at, stroke, a, b) {
  const V = stroke.filter((q, i) => i && i < stroke.length - 1 && q.at >= a && q.at <= b && q.pos < stroke[i - 1].pos && q.pos <= stroke[i + 1].pos).map((q) => q.at);
  let n = 0, c = 0, s = 0;
  for (let i = 1; i < V.length; i++) for (const t of at) if (t >= V[i - 1] && t < V[i]) { const w = (2 * Math.PI * (t - V[i - 1])) / (V[i] - V[i - 1]); n++; c += Math.cos(w); s += Math.sin(w); }
  return n >= 4 && n >= 0.6 * (V.length - 1) && n <= 1.4 * (V.length - 1) && Math.hypot(c, s) / n >= 0.8;
}
/** Where the size is not the throb's, for the landed twitches tw -> [[a, b, why?]]: a wink's (and an old answer's, no `end`),
 *  where the camera moves; a throb's, the stretch whose pulses keep time with the strokes (why 'stroke') under an act with a
 *  partner or a camera Detect saw bob. */
function camOf(app, e, tw = []) {
  const T = app.doc.timeline, S = T?.shots || [], out = [];
  if (e.kind !== 'throbbing' || !tw.some((x) => x.end)) return cameraMoving(S, e.t0, e.t1);
  const look = (a, b) => { if (b > a && withStrokes(tw.filter((x) => x.end === 'small' && x.at >= a && x.at < b).map((x) => x.at), scriptOf(app, 'stroke'), a, b)) out.push([a, b, 'stroke']); };
  S.forEach((s, i) => {
    const a = Math.max(e.t0, s.start_ms), b = Math.min(e.t1, s.end_ms), base = b > a ? shotBase(T, i) : null, w = base?.path;
    if (w?.rw && w.gw && w.rw !== w.gw) look(Math.max(a, base.t0), Math.min(b, base.t1));
    else if (b > a) for (const [c, d] of cameraMoving([s], a, b, ['reciprocal'])) look(c, d);
  });
  return out;
}
const J = (v) => JSON.stringify(v);
/** The landed answers (e.mask, e.runMask) carry where the size is not the throb's now (lib/fx.js plays no twitch there); the
 *  twitches stay whole, so a camera edit brings them back. Outside the undo steps, as the answer itself. */
function syncCam(app) {
  for (const e of [...(app.doc.fx || [])]) {
    if (!PULSED.has(e?.kind)) continue;
    for (const f of ['mask', 'runMask']) if (e[f]?.twitches) { const cam = camOf(app, e, e[f].twitches); if (J(e[f].cam ?? []) !== J(cam)) landMask(app, e.id, { ...e[f], cam }, f); }
  }
}

// ---- a SAM run's part as the source (owner Dec 18) ----
const derived = new WeakMap();   // run -> Map(key -> samTwitches' answer)
function twitchesOf(run, src, e) {
  let m = derived.get(run);
  if (!m) derived.set(run, (m = new Map()));
  const k = `${src.group}|${src.signal}|${e.t0}|${e.t1}|${e.kind}`;
  if (!m.has(k)) m.set(k, samTwitches(run, src.group, src.signal, e.t0, e.t1, e.kind));
  return m.get(k);
}
const same = (a, b) => a?.from === b.from && a.t0 === b.t0 && a.t1 === b.t1 && JSON.stringify(a.twitches) === JSON.stringify(b.twitches) && JSON.stringify(a.cam ?? []) === JSON.stringify(b.cam);
/** e.runMask off modifier id in every state (its run is gone): outside history, as landMask. */
function dropRunMask(app, id) {
  const done = new Map();
  const put = (fx) => {
    if (!done.has(fx)) done.set(fx, Array.isArray(fx) && fx.some((e) => e.id === id && e.runMask) ? fx.map((e) => { if (e.id !== id || !e.runMask) return e; const { runMask: _, ...rest } = e; return rest; }) : fx);   // eslint-disable-line no-unused-vars
    return done.get(fx);
  };
  app.history?.rebase?.('fx', put);
  const now = put(app.doc.fx);
  if (now !== app.doc.fx) { app.doc.fx = now; app.history?.markDirty?.(); }
}
/** The modifiers reading a SAM run get its pulses for their span (e.runMask, outside the undo steps); one whose run is gone
 *  is back on Auto (said once). A drag or a preview open: after it. */
export function syncSamMasks(app) {
  const st = stateOf(app);
  clearTimeout(st.samTimer);
  if (app.history?.busy) { st.samTimer = setTimeout(() => syncSamMasks(app), 200); return; }
  for (const e of [...(app.doc.fx || [])]) {
    const src = srcOf(e) && !e.muted && !e.baked && !single(e) && fxParams(e).beat === 'mask' ? srcOf(e) : null, state = src && runState(app, src);
    if (!src || state === 'wait') continue;
    if (state === 'gone') { sayGone(app, e, src, fxParams(e).maskFrom, `its pulses are read from ${of(e).part} again`); if (e.runMask) dropRunMask(app, e.id); continue; }
    const r = twitchesOf(trackingOf(app).run(src.run), src, e), ans = { t0: e.t0, t1: e.t1, from: fxParams(e).maskFrom, twitches: r?.twitches ?? [], cam: camOf(app, e, r?.twitches) };
    if (!same(e.runMask, ans)) landMask(app, e.id, ans, 'runMask');
  }
}

/** The seed for modifier m: his painted penis (Winking: anus or vulva) in its span (its own seed first, then the shot's
 *  paintings, the one nearest its middle) -> {poly, t_ms} | null (the sidecar asks the tagger). A seed outside the span (the
 *  modifier dragged away from it) is not used: the decode stays on the span. T: the timeline (read.js). parts: which parts
 *  (default its kind's; paw-5q927: the part a strength follows). */
export function seedFor(m, T, parts = of(m).parts) {
  const painted = (g) => parts.includes(g.part || splitName(g.name).part) && g.poly?.length >= 3;
  const mid = (m.t0 + m.t1) / 2, near = (l) => l.sort((a, b) => Math.abs(a.t_ms - mid) - Math.abs(b.t_ms - mid))[0];
  const inside = (l) => l.filter((g) => g.t_ms >= m.t0 && g.t_ms <= m.t1);
  const own = near(inside(seedsOf(m).flatMap((s) => s.groups.filter(painted).map((g) => ({ poly: g.poly, t_ms: s.t_ms })))));
  const g = own ?? near(inside(trackGroups(T, m.t0, m.t1).filter(painted)));
  return g ? { poly: g.poly, t_ms: Math.round(g.t_ms) } : null;
}

/** e.mask onto modifier `id` in every state where it has the span the job ran over (outside history: rebase), also when he
 *  has moved an end since (an undo to that span has it). Landed on the document: it is dirty, so the answer is saved. One
 *  array in, one array out: a drag's open group still holding the document's fx gets the very array written, so its commit
 *  sees no fx change (no empty undo step). field: where on the modifier (paw-5q927: strengthMask; paw-bmlb6.1: driveMasks,
 *  one per part). */
export function landMask(app, id, mask, field = 'mask') {
  const done = new Map();
  const put = (fx) => {
    if (!done.has(fx)) done.set(fx, Array.isArray(fx) && fx.some((e) => e.id === id && e.t0 === mask.t0 && e.t1 === mask.t1)
      ? fx.map((e) => (e.id === id && e.t0 === mask.t0 && e.t1 === mask.t1 ? { ...e, [field]: field === 'driveMasks' ? { ...e.driveMasks, [mask.part]: mask } : mask } : e)) : fx);
    return done.get(fx);
  };
  app.history?.rebase?.('fx', put);
  const now = put(app.doc.fx);
  if (now === app.doc.fx) return false;
  app.doc.fx = now;
  app.history?.markDirty?.();
  return true;
}

/** The modifiers a job reads: the document's, without what a hover preview shows on them. */
export const settledFx = (app) => (app.history?.underPreview ?? app.doc).fx || [];
/** A drag is open: a job waits for its end. (A hover preview is not one: the pointer may rest there for minutes.) */
export const dragging = (app) => !!app.history?.busy && !app.history.underPreview;

// app -> {timer, video, tried: Set(key: asked, or said why not), failed: Set(key: asked again on the next change),
// flying: Map(id -> span), errors: Map(id -> {t0, t1, why}), down: a PERMANENT failure's message (no job until he picks the mask)}
const states = new WeakMap();
const stateOf = (app) => { let s = states.get(app); if (!s) states.set(app, (s = { timer: 0, samTimer: 0, video: null, tried: new Set(), failed: new Set(), flying: new Map(), errors: new Map(), down: null })); return s; };
/** The state, started over for another video. */
function fresh(app) {
  const st = stateOf(app), v = trackingOf(app)?.videoPath ?? null;
  if (st.video !== v) Object.assign(st, { video: v, tried: new Set(), failed: new Set(), errors: new Map() });
  return st;
}

/** Run the job for the stale Throbbing modifiers, JOB_DELAY_MS after the last call (ActionsLane calls it on each doc.fx);
 *  a span whose job failed is asked again. */
export function syncThrobs(app, delay = JOB_DELAY_MS) {
  syncSamMasks(app);
  syncCam(app);
  const st = fresh(app);
  for (const k of st.failed) st.tried.delete(k);
  st.failed.clear();
  later(app, delay);
}
/** He picked "Pulses from the penis mask" (commands-throb.js): modifier id's span is asked again, failed or stopped. */
export function retryThrob(app, id) {
  const st = fresh(app);
  for (const k of [...st.tried]) if (k.startsWith(`${id}|`)) { st.tried.delete(k); st.failed.delete(k); }
  st.errors.delete(id);
  st.down = null;
  later(app);
}
function later(app, delay = JOB_DELAY_MS) {
  const st = fresh(app);
  clearTimeout(st.timer);
  if (staleThrobs(settledFx(app), pipedIn(app)).some((m) => !st.tried.has(keyOf(m)))) st.timer = setTimeout(() => go(app), delay);
}
function go(app) {
  const st = fresh(app), tr = trackingOf(app), video = st.video;
  if (!video || typeof tr?.job !== 'function' || st.flying.size || st.down) return;   // one at a time: the one running asks for the next
  if (dragging(app) || tr.locked) return later(app);   // or a job of his: after it
  for (const m of staleThrobs(settledFx(app), pipedIn(app))) {
    if (st.tried.has(keyOf(m))) continue;
    if (long(m)) {
      st.tried.add(keyOf(m));
      app.toast?.(`${of(m).label} ${fmtMs(m.t0)} is over ${MASK_MAX_MS / 1000} s, so ${of(m).mask} can't run and it plays an even beat. Split it to use the mask`, 'quiet');
      continue;
    }
    runThrob(app, m, video).finally(() => later(app));
    return;
  }
}

/** The job for modifier m's span now; lands its answer (landMask), says when the even beat plays and why. -> the mask | null. */
export async function runThrob(app, m, video = trackingOf(app)?.videoPath) {
  const st = fresh(app), tr = trackingOf(app), span = { t0: m.t0, t1: m.t1 }, key = keyOf(m), seed = seedFor(m, app.doc.timeline), yields = tr?.throbYields || 0, M = of(m);
  st.tried.add(key);
  st.flying.set(m.id, span);
  let r;
  try { r = await tr.job('throb', M.request(video, m.t0, m.t1, seed), { title: M.title, owner: 'throb', range: span }); }   // one owner for both: a job of his stops either
  catch (e) { r = { error: String(e?.message || e) }; }
  if (st.flying.get(m.id) === span) st.flying.delete(m.id);
  if (trackingOf(app)?.videoPath !== video) return null;
  const at = `${M.label} ${fmtMs(m.t0)}`, res = r?.result?.[M.result], was = st.errors.get(m.id), mask = M.mask, events = res?.twitches ?? res?.clenches;
  if (r?.canceled) {
    if ((tr?.throbYields || 0) !== yields) { st.tried.delete(key); st.errors.set(m.id, { ...span, why: 'the mask waits for your job' }); return null; }   // it gave way to a job of his: again when the tracker is free
    st.errors.set(m.id, { ...span, why: 'the mask was stopped' });
    app.toast?.(`${at}: ${mask} was stopped, so it plays an even beat. Pick Pulses from › ${M.pick} to run it`, 'quiet');
    return null;
  }
  if (!res) {
    const msg = String(r?.error || 'no answer');
    st.errors.set(m.id, { ...span, why: 'the mask did not run', msg });
    app.usage?.note?.(`timeline:${M.usage}.mask`, { ...span, n: 0, error: msg.slice(0, 120) });
    if (PERMANENT.test(msg)) { st.down = msg; app.toast?.(`${at}: ${mask} did not run (${msg}), so it plays an even beat. Pick Pulses from › ${M.pick} to try again`, 'quiet'); return null; }
    st.failed.add(key);
    if (!(was?.msg === msg && was.t0 === span.t0 && was.t1 === span.t1)) app.toast?.(`${at}: ${mask} did not run (${msg}), so it plays an even beat`, 'quiet');   // asked again on the next change: said once
    return null;
  }
  const twitches = (events || []).map((x) => ({ at: Math.round(x.at), size: x.size, ...(x.end && { end: x.end }) }));
  const ans = { ...span, twitches, seed: res.seed ?? null, ...(res.part && { part: res.part }), ...(res.note && { note: res.note }), cam: camOf(app, m, twitches) };
  st.errors.delete(m.id);
  st.tried.delete(key);   // the answer is in the document now: a document loaded again without it (Revert) asks again
  landMask(app, m.id, ans);
  app.usage?.note?.(`timeline:${M.usage}.mask`, { ...span, n: ans.twitches.length, seed: ans.seed, frames: res.frames, lost: res.lost, ...(res.note && { note: res.note }) });
  if (!ans.twitches.length) app.toast?.(`${at}: ${res.note || `${mask} shows no ${M.events} here`}, so it plays an even beat`, 'quiet');
  return ans;
}

/** What modifier e plays, in a few words (the mark's hover, the menu's header). */
export function throbText(app, e) {
  if (!PULSED.has(e?.kind)) return '';
  const p = fxParams(e), st = states.get(app), P = throbPulses(e, p), M = of(e), src = srcOf(e), run = pipes(app, src);
  if (e.muted || e.baked) return e.muted ? 'muted' : 'baked';   // no job for these (staleThrobs)
  if (hasMoments(app.doc.fx || [], e)) return `only the ${e.kind === 'winking' ? 'winks' : 'throbs'} placed in it`;
  if (!P) return 'even beat';
  if (!throbEven(e, p)) return `${P.length} pulse${P.length === 1 ? '' : 's'} from ${run && maskOf(e, p) === e.runMask ? samLabel(app, src) : M.mask}`;
  const mine = P.length ? ` + ${P.length} of yours` : '', er = st?.errors.get(e.id);
  if (single(e)) return `even beat: one beat long, too short for the mask${mine}`;
  const m = maskOf(e, p), hid = m?.twitches?.length ? m.cam ?? [] : [];
  if (hid.length) return `even beat: ${hid.some((c) => c[2] === 'stroke') ? 'the size follows the strokes' : 'the camera moves here'}${mine}`;
  if (run) return runState(app, src) === 'wait' ? `even beat until ${samLabel(app, src)} is read${mine}` : `even beat: no ${M.events} in ${samLabel(app, src)}${mine}`;
  if (long(e)) return `even beat: over the mask's ${MASK_MAX_MS / 1000} s limit${mine}`;
  if (st?.flying.has(e.id)) return `even beat, ${M.title.toLowerCase()}…${mine}`;
  if (er && er.t0 === e.t0 && er.t1 === e.t1) return `even beat: ${er.why}${mine}`;
  if (st?.down) return `even beat: the mask did not run${mine}`;
  if (answered(e)) return `even beat: no ${M.events} in the mask${mine}`;
  return `even beat until the mask runs${mine}`;
}

/** Where in modifier e the mask's pulses are left out, and why ('' = nowhere): the card's line. */
export function leftOut(e) {
  if (!PULSED.has(e?.kind) || throbEven(e)) return '';
  const cam = maskOf(e)?.cam ?? [], at = (l) => l.map(([a, b]) => `${fmtMs(a)} to ${fmtMs(b)}`).join(', '), S = cam.filter((c) => c[2] === 'stroke'), C = cam.filter((c) => c[2] !== 'stroke');
  return [C.length && `none ${at(C)}, the camera moves`, S.length && `none ${at(S)}, the size follows the strokes`].filter(Boolean).join('; ');
}

/** Into the usage log (fixlog.js fix:throb.pulse): his edit of a pulse with what the mask had proposed there. q: the pulse
 *  (lib/fx throbPulses entry; null for an add), to: where it went (null: deleted). */
export function notePulse(app, e, q, op, to = null) {
  const tw = (e ? maskOf(e) : null)?.twitches || [], mine = q?.from != null ? tw.find((x) => Math.round(x.at) === q.from) : null;
  app.usage?.note?.(`timeline:${of(e).usage}.pulse`, { op, from: q?.at ?? null, to: op === 'delete' ? null : to, mask: mine ? { at: mine.at, size: mine.size } : null, n: tw.length, t0: e?.t0, t1: e?.t1 });
}
