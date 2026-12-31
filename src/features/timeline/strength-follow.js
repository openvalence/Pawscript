// strength-follow.js -- paw-5q927, Strength follows in the app (lib/fx-follow.js plays it): what the three sources need
// from the app, the picker, and the words for why one plays flat.
//   part   partMotionOf(app): ctx.partMotion(name, t0, t1) -> {t, v}: the part's speed (its center, channels sem_<name>_x /
//          _y) from the run playing at each t (runRanges), only while a modifier follows a part (finishEnv passes it);
//          partsId changes when the runs or their ranges do, so the final is computed again after a re-track
//   mask   e.strengthMask {t0, t1, part, t, v, seed, note?}: the sidecar's `grow` job over the modifier's span (a background
//          job like Throbbing's mask, timeline/throb-mask.js: owner 'throb', so a job of his stops it and it runs again
//          after; stored on the modifier outside the undo steps, landMask; run again when its ends move). Never for a
//          modifier that does not follow a mask; no CUDA GPU, a failed or a stopped job: it plays flat and the hover says why
//   sam    owner Dec 18: 'sam:<run>:<group>[:area|:length]', a SAM run's part covering the span (sam-source.js):
//          ctx.samStretch(run, group, signal, t0, t1) from its stored masks (lib/mask-signal.js samStretch: the grow job's
//          stretch, no job). Its run gone: the part's mask job (as `mask`; flat for a part the job can't seed), said once
//   paw-bmlb6.1: any number of a modifier follows these the same way (e.drive, lib/fx.js driveOf); one that follows the masks of two parts
//          keeps the second's answer in e.driveMasks[part]
//   picker mod-menu.js driveItems(app, e, 'strength'): Flat, Thrust, the parts tracked under its span (its own runs'
//          first), the SAM run parts and their signal, the mask parts; each row's peek is what it would write (followPeek
//          previews it on hover, a click commits one undo step: setFollow)
import { fxParams, FX_KINDS, MASK_MAX_MS, driveOf, withDrive, throbEnd } from '../../lib/fx.js';
import { followSource, sourceOf, followOf, FOLLOW_LO, FOLLOW_HI } from '../../lib/fx-follow.js';
import { growRequest } from '../../lib/protocol.js';
import { samStretch } from '../../lib/mask-signal.js';
import { notePick } from './owned-fx.js';
import { samLabel, pipes, runState, sayGone, runNo } from './sam-source.js';
import { rangesIn } from '../../lib/run-ranges.js';
import { fusionGroups } from '../../lib/fusion.js';
import { fmtMs } from '../../lib/video.js';
import { partLabel, partWord } from '../tracking/groups.js';
import { trackingOf } from './deps.js';
import { seedFor, landMask, settledFx, dragging, PERMANENT, JOB_DELAY_MS } from './throb-mask.js';
import { setFxParams, editFx } from './fx-edit.js';
import { commitFx } from './commands-fx.js';

/** The parts a strength can follow the mask of (partlabel SUGGEST_VOCAB names each, for the tagger's box). */
export const MASK_PARTS = ['penis', 'balls', 'knot', 'anus', 'slit', 'stomachbulge', 'neckbulge'];
/** What e's numbers follow, its strength first: [{src, name?, ... (sourceOf), from (its string)}]. */
const sourcesOfFx = (e) => Object.values(driveOf(e)).map((d) => ({ ...sourceOf(d.src), from: d.src }));
const GAP_MS = 200;   // two samples further apart than this are a gap, not a speed

// ---- a tracked part's motion ----
const motion = new WeakMap(), raws = new WeakMap(), NONE = [];
let partsSeq = 0;
/** {partMotion, samStretch, partsId} for finishEnv while some modifier follows a part or a SAM run's part, else null.
 *  Cached per runs / ranges. */
export function partMotionOf(app) {
  const src = new Set((app.doc.fx || []).flatMap((e) => (e?.drive || e?.params?.strengthFrom ? sourcesOfFx(e).map((f) => f.src) : [])));
  if (!src.has('part') && !src.has('sam')) return null;
  const tr = trackingOf(app), rr = tr?.runRanges ?? null;
  if (typeof tr?.run !== 'function' || (!rr && !src.has('sam'))) return null;
  let c = motion.get(app);
  if (!c || c.runs !== tr.runs || c.rr !== rr) motion.set(app, (c = { rr, runs: tr.runs, id: ++partsSeq, memo: new Map() }));
  const memo = (k, f) => { if (!c.memo.has(k)) c.memo.set(k, f()); return c.memo.get(k); };
  const partMotion = (name, t0, t1) => (rr ? memo(`${name}|${t0}|${t1}`, () => speedOf(tr, rr, name, t0, t1)) : null);
  const samStretchOf = (run, group, signal, t0, t1) => memo(`sam|${run}|${group}|${signal}|${t0}|${t1}`, () => samStretch(tr.run(run), group, signal, t0, t1));
  return { partMotion, samStretch: samStretchOf, partsId: c.id };
}
/** {rawMotion(t0, t1) -> {t, v}: the signal the shots there play, as the tracker has it (baked there: of the newest run over them, so a Bake
 *  moves nothing); rawId} for finishEnv while a Match strokes times its
 *  bounces by it, else null. Which way up it is does not matter (lib/match-strokes.js). Cached per runs / ranges / shots. */
export function rawMotionOf(app) {
  if (!(app.doc.fx || []).some((e) => e?.kind === 'match' && !e.muted && e.params?.timing !== 'shape')) return null;
  const tr = trackingOf(app), rr = tr?.runRanges?.length ? tr.runRanges : NONE;
  if (!tr?.runs?.length || typeof tr.run !== 'function') return null;
  let c = raws.get(app);
  if (!c || c.runs !== tr.runs || c.rr !== rr || c.shots !== app.doc.shots) raws.set(app, (c = { rr, runs: tr.runs, shots: app.doc.shots, id: ++partsSeq, memo: new Map() }));
  return { rawId: c.id, rawMotion: (t0, t1) => {
    const k = `${t0}|${t1}`;
    if (!c.memo.has(k)) {
      const t = [], v = [];
      const live = rangesIn(rr, t0, t1), last = live.length ? null : tr.runs.filter((r) => !r.mod && r.range?.start < t1 && r.range?.end > t0).at(-1);
      for (const x of last ? [{ run: last.id, a: Math.max(t0, last.range.start), b: Math.min(t1, last.range.end) }] : live) tr.scenes.forEach((s, i) => {
        const a = Math.max(x.a, s.start_ms), b = Math.min(x.b, s.end_ms), r = b > a ? tr.run(x.run) : null, ch = r && (r.channels?.[tr.shotSource(r, i)] ?? r.samples);
        for (let j = 0; j < (ch?.t?.length ?? 0); j++) if (ch.t[j] >= a && ch.t[j] < b) { t.push(ch.t[j]); v.push(ch.v[j]); }
      });
      c.memo.set(k, t.length ? { t, v } : null);
    }
    return c.memo.get(k);
  } };
}
/** The part's speed over [t0 - 1 s, t1 + 1 s] from the run playing at each t, else (UI audit 2: a modifier's own run plays in
 *  no range) from the first modifier's own run that tracked it there -> {t, v} | null (not tracked there). ponytail: any
 *  modifier's own run of that part, not this modifier's (partMotion has no modifier); pass the id if two ever overlap. */
function speedOf(tr, rr, name, t0, t1) {
  const T = [], V = [];
  const add = (r, a, b) => {
    const X = r?.channels?.[`sem_${name}_x`], Y = r?.channels?.[`sem_${name}_y`];
    if (!X?.t || !Y?.t) return;
    let pt = NaN, px = NaN, py = NaN;
    for (let i = 0; i < X.t.length; i++) {
      const t = X.t[i], cx = X.v[i], cy = Y.v[i];
      if (t < a || t > b || !(cx === cx) || !(cy === cy)) continue;
      if (t - pt > 0 && t - pt <= GAP_MS) { T.push(t); V.push((1000 * Math.hypot(cx - px, cy - py)) / (t - pt)); }
      pt = t; px = cx; py = cy;
    }
  };
  for (const x of rangesIn(rr, t0 - 1000, t1 + 1000)) add(tr.run(x.run), x.a, x.b);
  for (const r of T.length ? [] : tr.runs || []) { if (r?.mod) add(r, t0 - 1000, t1 + 1000); if (T.length) break; }
  return T.length ? { t: T, v: V } : null;
}
const tracksIn = (r, key, a, b) => { const X = r.channels[`${key}_x`]; return !!X?.t?.some((t, i) => t >= a && t <= b && X.v[i] === X.v[i]); };
/** The parts tracked over [t0, t1]: modifier mod's own runs first ('Run #3 · Top penis'), then the runs playing there:
 *  [{name, label}], each once. */
export function partsUnder(app, t0, t1, mod = null) {
  const tr = trackingOf(app), out = new Map();
  for (const r of mod ? (tr?.runs || []).filter((x) => x?.mod === mod) : []) for (const g of fusionGroups(r)) {
    if (!out.has(g.name) && tracksIn(r, g.key, t0, t1)) out.set(g.name, { name: g.name, label: `Run #${runNo(app, r.id)} · ${partLabel(g.name)}` });
  }
  for (const x of rangesIn(tr?.runRanges, t0, t1)) {
    const r = tr.run?.(x.run);
    for (const g of r ? fusionGroups(r) : []) if (!out.has(g.name) && tracksIn(r, g.key, x.a, x.b)) out.set(g.name, { name: g.name, label: partLabel(g.name) });
  }
  return [...out.values()];
}

// ---- the picker ----
/** The source's words: 'Flat', 'Thrust', 'Stroke size', the part's label, 'the penis mask', '#3 SAM · Top penis' (its run gone: its
 *  part's mask). */
export function followLabel(from, app = null) {
  const f = followSource({ strengthFrom: from });
  if (f?.src === 'sam' && app && pipes(app, f)) return samLabel(app, f);
  return !f ? 'Flat' : PLAIN[f.src] ?? (f.src === 'part' ? partLabel(f.name) : `The ${partWord(f.name)} mask`);
}
const PLAIN = { thrust: 'Thrust', size: 'Stroke size', speed: 'Stroke speed', progress: 'Progress', random: 'Random' };
/** A Throbbing's amount off the size its pulses are read from: a pulse on the size's small end (lib/fx.js throbEnd) is strongest where it
 *  is smallest, so its from..to starts turned around (paw-mhtcu). */
const turned = (e, key, src) => e.kind === 'throbbing' && key === FX_KINDS.throbbing.strength.key && fxParams(e).beat === 'mask' && throbEnd(fxParams(e)) === 'small' && ['mask', 'sam'].includes(sourceOf(src)?.src) && sourceOf(src).name === 'penis';
/** e with number `key` following `src` (null: nothing), its from..to kept when it followed something already. */
const following = (key, src) => (e) => { const { lo, hi } = driveOf(e)[key] ?? (turned(e, key, src) ? { lo: FOLLOW_HI, hi: FOLLOW_LO } : {}); return withDrive(e, key, src == null ? null : { src, ...(lo != null && { lo, hi }), ...(src === 'random' && { seed: 1 }) }); };
/** The patch a picker's row previews (peekApply). */
export const peekSrc = (key, src) => ({ drive: { key, src } });
/** His pick for number `key` of modifier id: one undo step, into the usage log; a mask asked again (failed or stopped before). */
export function setDrive(app, id, key, from) {
  const e = (app.doc.fx || []).find((x) => x.id === id), K = FX_KINDS[e?.kind], main = K?.strength?.key === key;
  if (!K?.drive?.[key]) return;
  const f = sourceOf(from), word = f?.src === 'sam' ? followLabel(from, app) : followLabel(from).toLowerCase();
  commitFx(app, `${K.label}: ${main ? 'strength' : K.drive[key].toLowerCase()} follows ${word}`, editFx(app.doc.fx, id, following(key, f ? from : null)));
  // call 10: remembered as a kind of source (a SAM run's part as its mask), never a run id
  const kind = !f || f.src !== 'sam' ? from ?? null : MASK_PARTS.includes(f.name) ? `mask:${f.name}` : undefined;
  if (main && kind !== undefined) notePick(app, e.kind, { strengthFrom: kind });
  app.usage?.note?.('timeline:fx.strength', { kind: e.kind, from: from ?? 'flat', ...(main ? {} : { key }) });
  if (f?.src === 'mask') { const st = stateOf(app); st.errors.delete(id); st.down = null; for (const k of [...st.tried]) if (k.startsWith(`${id}|`)) st.tried.delete(k); later(app); }
}
/** The same for its strength, the number that says how much. */
export const setFollow = (app, id, from) => setDrive(app, id, FX_KINDS[(app.doc.fx || []).find((x) => x.id === id)?.kind]?.strength?.key, from);

/** A menu row's `peek` ({params?, src?, drive? {key, src}, edit? (e -> e'), list? (fx -> fx')}) written into the doc's effect id: null params and src are taken
 *  away. */
export function peekApply(fx, id, v) {
  let out = v.list ? v.list(fx) : v.drive ? editFx(fx, id, following(v.drive.key, v.drive.src)) : v.edit ? editFx(fx, id, v.edit) : v.params ? setFxParams(fx, id, Object.fromEntries(Object.entries(v.params).map(([k, x]) => [k, x ?? undefined]))) : fx;
  if ('src' in v) out = out.map((e) => { if (e.id !== id) return e; const { src: _, ...r } = e; return v.src == null ? r : { ...r, src: v.src }; });   // eslint-disable-line no-unused-vars
  return out;
}
let open = null;
/** Ends the open picker preview (a row runs it before its command commits, so the commit is not inside the preview's group). */
export const endPeek = () => open?.();
/** A picker's menu options for modifier id (paw-t992h's see and pick, UI audit 2: every slot of mod-menu.js driveItems): the
 *  row under the pointer / keys plays once it has stayed `delay` ms (a group opened, its peek written, canceled when the
 *  pointer leaves the rows or the menu closes: nothing reaches the undo steps, the usage log or a mask job); put(from)
 *  ends it and commits a strength source (setFollow). */
export function followPeek(app, id, delay = 120) {
  let g = null, t = 0, last;
  const end = () => { clearTimeout(t); last = undefined; const x = g; g = null; x?.cancel(); if (open === end) open = null; };
  open?.(); open = end;
  const onactive = (it) => {
    const v = it && !it.disabled && it.peek ? it.peek : null;
    if (v === last) return;
    last = v; clearTimeout(t);
    t = setTimeout(() => {
      if (!v) { const x = g; g = null; x?.cancel(); return; }
      if (!(app.doc.fx || []).some((e) => e.id === id)) return;
      if (g) { g.cancel(); g = null; }   // from what it was, not on top of the last peek
      if (open !== end) { open?.(); open = end; }   // one preview at a time, and the one a row's run ends
      g = app.begin('Modifier (preview)', { preview: true });
      app.doc.fx = peekApply(app.doc.fx, id, v);
    }, delay);
  };
  return { onactive, onclose: end, put: (from) => { end(); setFollow(app, id, from); } };
}

// ---- the mask job ----
const answered = (e, part) => [e.strengthMask, e.driveMasks?.[part]].some((m) => m?.t0 === e.t0 && m.t1 === e.t1 && m.part === part);
/** The parts whose mask e's numbers read: a mask's, a SAM run's part whose run is gone (piped(e, f) false) and the job can seed. */
const maskParts = (e, piped) => [...new Set(e?.muted || e?.baked ? [] : sourcesOfFx(e).filter((f) => f.src === 'mask' || (f.src === 'sam' && MASK_PARTS.includes(f.name) && !piped?.(e, f))).map((f) => f.name))];
const openParts = (e, piped) => (e?.t1 - e?.t0 <= MASK_MAX_MS && e.t1 > e.t0 ? maskParts(e, piped).filter((n) => !answered(e, n)) : []);
const keyOf = (e, part) => `${e.id}|${e.t0}|${e.t1}|${part}`;
/** The modifiers that follow a mask and have no answer for their span and part (none over MASK_MAX_MS). Pure. */
export const staleGrows = (fx, piped = null) => (fx || []).filter((e) => openParts(e, piped).length > 0);
const pipedIn = (app) => (e, f) => pipes(app, f);
// app -> {timer, video, tried: Set(key), flying: Map(id -> span), errors: Map(id -> {t0, t1, why, msg?}), down: a PERMANENT failure}
const states = new WeakMap();
function stateOf(app) {
  let s = states.get(app);
  if (!s) states.set(app, (s = { timer: 0, video: null, tried: new Set(), flying: new Map(), errors: new Map(), down: null }));
  const v = trackingOf(app)?.videoPath ?? null;
  if (s.video !== v) Object.assign(s, { video: v, tried: new Set(), errors: new Map() });
  return s;
}
/** ActionsLane calls it on each doc.fx: the stale ones run, JOB_DELAY_MS after the last change. One whose SAM run is gone
 *  says so once. */
export function syncGrows(app, delay = JOB_DELAY_MS) {
  for (const e of app.doc.fx || []) {
    for (const f of e?.muted || e?.baked ? [] : sourcesOfFx(e)) if (f.src === 'sam' && runState(app, f) === 'gone') sayGone(app, e, f, f.from, MASK_PARTS.includes(f.name) ? `its strength follows the ${partWord(f.name)} mask` : 'its strength is flat');
  }
  later(app, delay);
}
/** The next job: [modifier, part] | undefined. */
const nextGrow = (app, st) => settledFx(app).flatMap((m) => openParts(m, pipedIn(app)).map((part) => [m, part])).find(([m, part]) => !st.tried.has(keyOf(m, part)));
function later(app, delay = JOB_DELAY_MS) {
  const st = stateOf(app);
  clearTimeout(st.timer);
  if (nextGrow(app, st)) st.timer = setTimeout(() => go(app), delay);
}
function go(app) {
  const st = stateOf(app), tr = trackingOf(app);
  if (!st.video || typeof tr?.job !== 'function' || st.flying.size || st.down) return;   // one at a time: the one running asks for the next
  if (dragging(app) || tr.locked) return later(app);   // or a job of his: after it
  const [m, part] = nextGrow(app, st) ?? [];
  if (m) runGrow(app, m, st.video, part).finally(() => later(app));
}
/** The job for modifier m's span now; lands its answer (landMask, outside the undo steps). -> the answer | null. */
export async function runGrow(app, m, video = trackingOf(app)?.videoPath, part = openParts(m, pipedIn(app))[0] ?? maskParts(m, null)[0]) {
  const st = stateOf(app), tr = trackingOf(app), span = { t0: m.t0, t1: m.t1 }, key = keyOf(m, part), yields = tr?.throbYields || 0;
  st.tried.add(key);
  st.flying.set(m.id, span);
  let r;
  try { r = await tr.job('throb', growRequest(video, m.t0, m.t1, part, seedFor(m, app.doc.timeline, [part])), { title: `Measuring the ${partWord(part)} mask`, owner: 'throb', range: span }); }
  catch (e) { r = { error: String(e?.message || e) }; }
  if (st.flying.get(m.id) === span) st.flying.delete(m.id);
  if (trackingOf(app)?.videoPath !== video) return null;
  const res = r?.result?.grow, at = `${FX_KINDS[m.kind]?.label ?? m.kind} ${fmtMs(m.t0)}`;
  if (r?.canceled) {
    if ((tr?.throbYields || 0) !== yields) { st.tried.delete(key); st.errors.set(m.id, { ...span, why: 'waits' }); return null; }   // it gave way to a job of his: again when the tracker is free
    st.errors.set(m.id, { ...span, why: 'stopped' });
    return null;
  }
  if (!res) {
    const msg = String(r?.error || 'no answer');
    st.errors.set(m.id, { ...span, why: 'failed', msg });
    if (PERMANENT.test(msg)) st.down = msg;
    app.toast?.(`${at}: the ${partWord(part)} mask did not run (${msg}), so its strength is flat`, 'quiet');
    app.usage?.note?.('timeline:fx.strength.mask', { ...span, part, error: msg.slice(0, 120) });
    return null;
  }
  const ans = { ...span, part, t: (res.t || []).map((x) => Math.round(x)), v: (res.trace || []).map((x) => (Number.isFinite(x) ? x : null)), seed: res.seed ?? null, ...(res.note && { note: res.note }) };
  st.errors.delete(m.id);
  st.tried.delete(key);
  landMask(app, m.id, ans, maskParts(m, pipedIn(app)).indexOf(part) > 0 ? 'driveMasks' : 'strengthMask');
  app.usage?.note?.('timeline:fx.strength.mask', { ...span, part, frames: res.frames, lost: res.lost, seed: ans.seed, ...(res.note && { note: res.note }) });
  if (res.note) app.toast?.(`${at}: ${res.note}, so its strength may be flat`, 'quiet');
  return ans;
}

// ---- why it plays flat ----
/** '' when modifier e plays its source (or is Flat), else a sentence saying why it plays flat. base: the script under it. key: which
 *  of its numbers (driveOf's; its strength). */
export function followWhy(app, e, base, key = FX_KINDS[e?.kind]?.strength?.key) {
  const d = base?.length ? driveOf(e)[key] : null, p = d && fxParams(e), f = d && sourceOf(d.src);
  if (!f) return '';
  const t0 = Math.max(Math.round(e.t0), base[0].at), t1 = Math.min(Math.round(e.t1), base[base.length - 1].at);
  const r = t1 > t0 ? followOf(e, p, FX_KINDS[e.kind], base, t0, t1, partMotionOf(app) ?? {}, key) : { why: 'still' };
  if (r?.at) return '';
  const name = followLabel(d.src, app);
  if (f.src === 'sam' && runState(app, f) === 'wait') return `${name} is not read yet, so it plays flat until then`;
  if (f.src === 'sam' && !MASK_PARTS.includes(f.name) && !pipes(app, f)) return `Its SAM run is gone, so it plays flat`;
  if (r?.why === 'untracked') return `${name} is not tracked under this modifier, so it plays flat`;
  if (r?.why === 'still') return `${name} does not change over this modifier, so it plays flat`;
  // no mask answer for this span
  const st = states.get(app), er = st?.errors.get(e.id), mine = er && er.t0 === e.t0 && er.t1 === e.t1 ? er : null;
  if (e.t1 - e.t0 > MASK_MAX_MS) return `It is over ${MASK_MAX_MS / 1000} s, too long for the mask, so it plays flat. Split it to use the mask`;
  if (st?.flying.has(e.id)) return `${name} is being measured, so it plays flat until then`;
  if (mine?.why === 'waits') return `${name} waits for your job, so it plays flat until then`;
  if (mine?.why === 'stopped') return `${name} was stopped, so it plays flat. Pick it again to run it`;
  if (mine?.why === 'failed' || st?.down) return `${name} did not run (${mine?.msg || st.down}), so it plays flat`;
  return `It plays flat until ${name.toLowerCase()} is measured`;
}
