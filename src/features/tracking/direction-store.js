// direction-store.js -- the tracking store's part that turns strokes round: a shot, a run or a stretch flipped (lib/polarity.js), and the
// direction a new run takes over from what played there before or from the repeats of its loop.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { playheadFrameStart } from '../../lib/lane.js';
import { sceneAt, flipPatch } from '../../lib/runs.js';
import { deriveClean, deriveOf, withDerive, arrivalShots } from '../../lib/rederive.js';
import { canFuse } from '../../lib/fusion.js';
import { canSource } from '../../lib/signal-source.js';
import { scriptOf } from '../../lib/script-of.js';
import { rangesIn, rangeAt, SLIVER_MS } from '../../lib/run-ranges.js';
import { flipsClean, carryDirection } from '../../lib/polarity.js';
import { anchorsIn } from '../../lib/anchors.js';
import { repeatsOf } from '../timeline/repeats.svelte.js';
import { directionFromRepeats, impliedSign, valueAt } from '../../lib/repeat-direction.js';
import { finalOf } from '../../lib/finish.js';
import { shapersAt } from '../../lib/plays.js';
import { shotLabel, spanText } from '../timeline/shots.js';
import { runStep, goneIds } from './runs-store.js';
import { recompose } from './signal-store.js';

/** Shots sc with run id's flipped stretches = list (clean): each stretch on the shot under its middle (shot.polarity =
 *  {[runId]: [[t0, t1]]}). The same array when nothing changes. */
function polarityShots(sc, id, list) {
  const by = sc.map(() => []);
  for (const s of list) by[Math.max(0, sceneAt(sc, (s[0] + s[1]) / 2))].push(s);
  const shots = sc.map((s, k) => {
    const { [id]: _, ...rest } = s.polarity || {}, pol = by[k].length ? { ...rest, [id]: by[k] } : rest;   // eslint-disable-line no-unused-vars
    if (JSON.stringify(pol) === JSON.stringify(s.polarity || {})) return s;
    const { polarity: _p, ...base } = s;   // eslint-disable-line no-unused-vars
    return Object.keys(pol).length ? { ...base, polarity: pol } : base;
  });
  return shots.some((s, k) => s !== sc[k]) ? shots : sc;
}

// ---- direction: flip a scene (its signal, at the next compose: paw-vtec), no re-track ----
// One undo step each (runStep); flipping again restores the points too, and the toast says so. A flip that turns nothing over says why.
const NONE = 'No run plays here: nothing to flip';
export function flipScene(tr, i, r = tr.selected) {
  if (!r || i < 0 || i >= r.scenes.length) return void tr.app.toast(NONE, 'quiet');
  const was = r.points, played = line(finalOf(tr.app, 'stroke'));
  runStep(tr, `Flip ${tr.runShotText(r, i)} of ${tr.titleOf(r)}`, () => tr.applyRunPatch(r, { ...flipPatch(r, i), dirs: [...new Set([...(r.dirs || []), i])] }));
  tr.app.usage?.note('tracking:flip', { run: r.id, scene: i, t0: Math.round(r.scenes[i].start_ms), t1: Math.round(r.scenes[i].end_ms), ...(r.scenes[i].upside_down ? { doubt: r.scenes[i].upside_down } : {}) });   // the fix log (not an undo step)
  const s = r.scenes[i], what = `${tr.runShotText(r, i)} of ${tr.titleOf(r)}`;
  // a baked shot plays its own points: the flip only shows once it is unbaked (every tracked shot of a 0.2.1 project opens baked)
  if (tr.scenes.some((x, k) => x.start_ms < s.end_ms && x.end_ms > s.start_ms && tr.bakeState(k).pieces.some((p) => p.run === r.id && p.state === 'baked' && p.t0 < s.end_ms && p.t1 > s.start_ms))) {
    tr.app.toast(`Flipped ${what}. The shot is baked, so the script stays the same until you unbake it`, 'info', { action: { label: 'Unbake', run: () => tr.unbake({ range: { t0: s.start_ms, t1: s.end_ms } }) } });
    return;
  }
  // paw-cam28: in Fused an in / out anchor says which way up its shot plays (lib/anchors.js), so F changes nothing there
  const cut = tr.cutOf(r.id), say = (why) => tr.app.toast(`Flipped ${what}. ${why}`, 'info');
  if (!turned(was, tr.run(r.id).points, Math.max(s.start_ms, cut?.t0 ?? -Infinity), Math.min(s.end_ms, cut?.t1 ?? Infinity))) {
    return say(anchorsIn(tr.scenes, s.start_ms, s.end_ms).length ? 'Its anchors decide which way up it plays, so the flip waits until you remove them' : 'The line is flat here, so nothing changes');
  }
  // the run turned over and it is set to play here, but something else is what plays: a hold, his own points, a modifier
  const on = rangesIn(tr.runRanges, s.start_ms, s.end_ms).filter((x) => x.run === r.id), now = line(finalOf(tr.app, 'stroke'));
  if (on.length && !on.some((x) => turned(played, now, x.a, x.b))) {
    const over = shapersAt(tr.app.doc, on[0].a, on[0].b)[0];
    return say(`The script stays the same. ${tr.silentIn(r.id, s)?.why?.[0] ?? (over ? `${over.label} plays over it here` : 'Your own points play here')}`);
  }
  tr.app.toast(`Flipped ${what}: flip again to undo (${tr.app.commands.keysFor?.('track.flipAtPlayhead')?.[0] || 'F'})`, 'quiet');
}
/** paw-7v261: a doubtful shot's "?" (way-doubt.js) checked: it is the right way up, so its direction is his now (run.dirs, as after F twice): a
 *  re-track keeps it and the "?" goes. One undo step. */
export function wayChecked(tr, q) {
  const r = tr.run(q.run);
  if (!r) return;
  runStep(tr, `Checked: ${tr.runShotText(r, q.scene)} is the right way up`, () => tr.applyRunPatch(r, { dirs: [...new Set([...(r.dirs || []), q.scene])] }));
  tr.app.usage?.note('tracking:wayChecked', { run: r.id, scene: q.scene, chance: q.chance, t0: Math.round(q.t0), t1: Math.round(q.t1) });
}
/** Is line b line a turned over, over [t0, t1)? Read at 200 even times: two lines need not share a point. */
function turned(a, b, t0, t1) {
  const on = (p) => new Map(Array.from({ length: 200 }, (_, k) => [k, valueAt(p.at, p.pos, t0 + ((k + 0.5) * (t1 - t0)) / 200, Infinity)]).filter(([, v]) => v === v));
  return impliedSign(on(a), on(b)).sign < 0;
}
const line = (script) => ({ at: script.map((p) => p.at), pos: script.map((p) => p.pos) });
/** Run r's scene i in the document's shots: 'shot 11', 'shots 3 to 11' (shots.js spanText), the shots it covers more than
 *  half of; never the run's own scene index (Dec 17: "Flipped shot 1 of #18" on shot 11). */
export function runShotText(tr, r, i) {
  const s = r?.scenes?.[i], L = tr.scenes;
  if (!s) return '';
  const on = L.flatMap((x, k) => (Math.min(s.end_ms, x.end_ms) - Math.max(s.start_ms, x.start_ms) > (x.end_ms - x.start_ms) / 2 ? [k] : []));
  if (!on.length) { const k = sceneAt(L, (s.start_ms + s.end_ms) / 2); return k >= 0 ? `shot ${shotLabel(L, k)}` : 'its shot'; }
  return spanText(L, L[on[0]].start_ms, L[on[on.length - 1]].end_ms);
}
/** paw-3cbm: F flips the scene of the run that PLAYS at the playhead (its run range), whatever is selected. -> done */
export function flipAtPlayhead(tr) {
  const t = playheadFrameStart(tr.app.player), at = rangeAt(tr.runRanges, t), r = at && tr.run(at.run), i = r ? sceneAt(r.scenes, t) : -1;
  if (i < 0) { tr.app.toast(NONE, 'quiet'); return false; }
  tr.flipScene(i, r);
  return true;
}
/** Run r's stretches (a drag's preview wins), clean, split at its scene cuts. */
export function flipsOf(tr, r) {
  if (!r) return [];
  if (tr.flipPreview?.run === r.id) return tr.flipPreview.list;
  return flipsClean(tr.scenes.flatMap((s) => s.polarity?.[r.id] || []), (r.scenes || []).slice(1).map((s) => s.start_ms));
}
/** Run id's stretches = list. commit false: a drag's live step (preview only); true: one undo step. -> false = nowhere to keep them. */
export function setRunFlips(tr, id, list, { commit = true, label = 'Flip a stretch' } = {}) {
  const r = tr.run(id), sc = tr.scenes;
  if (!r) return false;
  const next = flipsClean(list, (r.scenes || []).slice(1).map((s) => s.start_ms));
  if (!commit) { tr.flipPreview = { run: id, list: next }; return true; }
  tr.flipPreview = null;
  if (!sc.length) { if (next.length) tr.app.toast('A flipped stretch is kept on its shot: Detect shots first', 'warn'); return false; }
  const shots = polarityShots(sc, id, next);
  if (shots !== sc) tr.app.transact(label, () => { tr.app.doc.shots = shots; });
  tr.app.usage?.note('tracking:flipStretch', { run: id, n: next.length, ms: next.reduce((a, [u, v]) => a + v - u, 0) });
  return true;
}
/** paw-mwzp.3: the runs a new run's direction may come from (lib/polarity.js carryDirection), first wins: what plays over its range
 *  now, then his other runs over it, then those he removed before he tracked again (newest first; they wait on the shelf).
 *  By range, not by what is heard (lib/plays.js): a hold or a slow move over a run does not unset the direction he gave it. */
export function playedOver(tr, run) {
  const own = (r) => r && r.id !== run.id && !r.tag && !r.mod && !r.ref && !r.derived, gone = goneIds(tr);
  const from = (r, t0, t1, plays) => { const c = tr.cutOf(r.id); return { run: r, stretches: tr.flipsOf(r), t0: Math.max(t0, c?.t0 ?? t0), t1: Math.min(t1, c?.t1 ?? t1), of: c?.of, plays }; };
  const newest = (l) => l.filter(own).sort((a, b) => b.n - a.n).map((r) => from(r, r.range.start, r.range.end, false));
  return [...rangesIn(tr.runRanges, run.range.start, run.range.end).filter((x) => own(tr.run(x.run))).map((x) => from(tr.run(x.run), x.a, x.b, true)),
    ...newest(tr.runs), ...newest([...tr._shelf].filter(([id]) => gone.has(id)).map(([, x]) => x.run))];
}
/** Run id (as it plays) turned to the direction he set where the runs of `was` (playedOver) say: a re-track, a part added. Not an undo
 *  step (a track never is one): the carried stretches are folded into every state the history holds, like arrive's settings.
 *  -> the run scenes it decided ([] = none) */
export function keepDirection(tr, id, was) {
  const r = tr.run(id), cut = tr.cutOf(id), sc = r.scenes || [], old = tr.flipsOf(r);
  const c = carryDirection({ ...r, range: { start: Math.max(r.range.start, cut?.t0 ?? -Infinity), end: Math.min(r.range.end, cut?.t1 ?? Infinity) } }, () => was);
  if (!c.decided.length) return [];
  const next = flipsClean([...old.filter(([u, v]) => !c.decided.includes(sceneAt(sc, (u + v) / 2))), ...c.stretches], sc.slice(1).map((s) => s.start_ms)), moved = JSON.stringify(next) !== JSON.stringify(old);
  if (moved && tr.scenes.length) {
    tr.app.doc.shots = polarityShots(tr.scenes, id, next);
    tr.app.history?.rebase?.('shots', (v) => (Array.isArray(v) && v.length ? polarityShots(v, id, next) : v));
  }
  const flips = sc.flatMap((_, k) => (r.flips.includes(k) !== c.flips.includes(k) ? [k] : []));
  tr.applyRunPatch(r, { dirs: [...new Set([...(r.dirs || []), ...c.decided])], ...(c.flips.length || moved ? { flips } : {}) });
  tr.app.usage?.note('tracking:carryDirection', { run: id, flips: c.flips, stretches: next.length });
  return c.decided;
}
/** A re-track over a run he split, whose halves play there set differently (a source, Adjust, a flip on one side): split again at the
 *  same place, each side with its half's settings. Part of the re-track's undo step. -> the new halves' run ids */
export function splitAgain(tr, id, was, group = `retrack ${id}`) {
  const plays = was.filter((p) => p.plays), out = [], opts = { apart: true, group };
  const set = (p, i) => { const { unflip: _u, match: _m, ...d } = deriveClean(deriveOf(tr.scenes[i], p.run.id)) || {}; return JSON.stringify(d); };   // eslint-disable-line no-unused-vars
  plays.slice(1).forEach((q, n) => {
    const p = plays[n], i = sceneAt(tr.scenes, q.t0), k = sceneAt(q.run.scenes || [], q.t0), s = tr.scenes[i];
    if (p.of == null || p.of !== q.of || p.run.id === q.run.id || q.t0 - p.t1 > SLIVER_MS || !s || (set(p, i) === set(q, i) && p.run.flips.includes(k) === q.run.flips.includes(k))) return;
    const a = out[out.length - 1] ?? id, b = tr.splitRun(a, q.t0, opts)?.id;
    if (!b) return;
    const take = (l, x, from) => { const r = tr.run(x); return arrivalShots(l.map((y, j) => (j === i ? withDerive(y, x, null) : y)), { id: x, range: { start: s.start_ms, end: s.end_ms } }, { prev: () => from.run.id, fuse: false, source: (c) => canSource(r, c, canFuse) }); };
    tr.app.transact('Re-track keeps the split', () => { tr.app.doc.shots = take(take(tr.scenes, a, p), b, q); }, opts);
    out.push(b);
  });
  for (const x of out.length ? [id, ...out] : []) recompose(tr, x);
  return out;
}
/** paw-zl3n (part 1): a scene of a new run that shows >= 3 of the same pictures as a decided span (the editor's script
 *  outside the run: accepted or scripted; or a scene the owner flipped in another run) takes that span's direction:
 *  flipped here where the shared pictures disagree (lib/repeat-direction.js, experiments/repeat-consistency). Only ever
 *  at the run's arrival: a flip by the owner always wins (F flips it back), and an automatic flip is never a source.
 *  Logged for the fix log. -> the toast's addition ('' = nothing decided). */
export function repeatDirection(tr, run, skip = []) {
  const ix = repeatsOf(tr.app), a = run.range.start, b = run.range.end, outside = (s) => s.end_ms <= a || s.start_ms >= b;
  if (!ix?.occ?.length || !run.scenes?.length) return '';
  const doc = scriptOf(tr.app);
  const at = Float64Array.from(doc, (p) => p.at), pos = Float64Array.from(doc, (p) => p.pos), src = [];
  tr.scenes.forEach((s, k) => { if (outside(s)) src.push({ label: `S${k + 1}`, at, pos, spans: [{ t0: s.start_ms, t1: s.end_ms }] }); });
  for (const r of tr.runs) {
    if (r.id === run.id) continue;
    for (const k of r.flips || []) { const s = r.scenes[k]; if (s && outside(s)) src.push({ label: `${tr.titleOf(r)} (flipped)`, at: r.points.at, pos: r.points.pos, spans: [{ t0: s.start_ms, t1: s.end_ms }] }); }
  }
  const dec = directionFromRepeats(ix, run.scenes, run.points, src).filter((d) => d.sign < 0 && !skip.includes(d.scene));   // paw-mwzp.3: a carried direction is the owner's
  if (!dec.length) return '';
  tr.applyRunPatch(run, { flips: [...new Set([...(run.flips || []), ...dec.map((d) => d.scene)])] });
  for (const d of dec) tr.app.usage?.note('tracking:repeatDirection', { run: run.id, scene: d.scene, t0: Math.round(run.scenes[d.scene].start_ms), t1: Math.round(run.scenes[d.scene].end_ms), from: d.from, n: d.n, r: d.r });
  const key = tr.app.commands?.keysFor?.('track.flipAtPlayhead')?.[0] || 'F', d = dec[0];
  return ` · ${run.scenes.length > 1 ? `scene ${d.scene + 1}${dec.length > 1 ? ` +${dec.length - 1}` : ''}: ` : ''}direction from ${d.from} · same frames (${d.n}), ${key} flips it back`;
}
