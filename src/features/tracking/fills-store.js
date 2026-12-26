// fills-store.js -- the tracking store's part that lets linked shots fill each other (lib/link-fill.js, paw-ef73.33): a tracked shot's
// strokes carried onto the untracked shots of the same loop, kept in step while the source changes.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { gridOf, frameLen } from '../../lib/lane.js';
import { PALETTE, sceneAt, nextColor } from '../../lib/runs.js';
import { channelPatch } from '../../lib/runs-channel.js';
import { autoLoops } from '../timeline/repeat-scenes.js';
import { runDerives } from '../../lib/rederive.js';
import { picturesOf, repeatsOf } from '../timeline/repeats.svelte.js';
import { rangesIn } from '../../lib/run-ranges.js';
import { xorFlips } from '../../lib/polarity.js';
import { fillTargets, deriveFill, carryLevel, fillWords, fillId, inheritShots } from '../../lib/link-fill.js';
import { shotLabel } from '../timeline/shots.js';
import { sameScript } from './runs-store.js';
import { derivesT, spansOf, maskOf, renormOf, putLink } from './signal-store.js';

function stamp(tr, o) { if (!o || typeof o !== 'object') return 0; let n = tr._fillStamp.get(o); if (!n) tr._fillStamp.set(o, (n = ++tr._fillN)); return n; }
export function queueFills(tr) { clearTimeout(tr.timers.fills); if (!tr.fuseLive) tr.timers.fills = setTimeout(() => tr.syncFills(), 30); }   // paw-o60v.2: not while a fusion drag moves (its rest re-queues)
/** The timeline as derived run r composes it (link-fill.js inheritShots: its shot's own Adjust / Detail, else the source
 *  shot's while it follows). */
function fillT(tr, r) {
  const T = derivesT(tr), S = tr.run(r.derived.from);
  return S && tr.isLiveFill(r) ? inheritShots(T, tr.fillShot(r), sceneAt(T.shots, (S.range.start + S.range.end) / 2), S.id, r.id) : T;
}
/** channelPatch's ctx for a derived run: its shot settings (or the source's), the source's direction xor its own flips,
 *  never averaged again (its passes are one cycle already). */
export function fillCtx(tr, r, pv = tr.derivePreview) {
  let flips = tr.flipsOf(r);
  for (const [a, b] of r.derived.dirMap || []) flips = xorFlips(flips, a, b);
  return { aspect: tr.aspect, derives: runDerives(r, fillT(tr, r), pv), spans: spansOf(tr, r), picAt: picturesOf(tr.app), loopAvg: null, exactLoops: tr.app.doc.loops || [], flips, ...maskOf(tr, r), ...renormOf(tr, r) };
}
/** Compose derived run r into the store (its ghost patched only when its points change: a project opens clean). */
function composeFill(tr, r) {
  const p = channelPatch(r, r.channel, tr.channelFit, tr.links, fillCtx(tr, r)), points = carryLevel(p.points0, r.derived.levelRef);
  const next = { ...r, ...p, points0: points, points, stitches: null };
  tr.runs = tr.runs.some((x) => x.id === r.id) ? tr.runs.map((x) => (x.id === r.id ? next : x)) : [...tr.runs, next];
  const g = tr.ghost(r.id), ghost = tr.ghostOf(next, g ? g.visible !== false : true);
  const same = g && g.source?.derived?.from === r.derived.from && sameScript(g.script, ghost.script);
  if (!g) tr.app.doc.ghosts = [...tr.ghosts, ghost];
  else if (!same) tr.patchGhost(r.id, { script: ghost.script, source: ghost.source, name: ghost.name });
  return next;
}
/** paw-uzlr, on load: a fill saved while a linked shot's fill took no range (it played nothing) takes its shot, when it has
 *  no range anywhere and nothing else plays there (a detached one too: syncFills skips it). Ranges only: no point changes. */
export function repairFillRanges(tr) {
  for (const g of tr.ghosts) {
    const s = g.source?.derived && tr.scenes[tr.fillShot(g.id)], rr = tr.app.doc.runRanges;
    if (s && rr && !rr.some((x) => x.run === g.id) && !rangesIn(rr, s.start_ms, s.end_ms).length) tr.takeRange(g.id, s.start_ms, s.end_ms);
  }
}
/** A derived run, its ghost and its link gone (not an undo step: the flag that caused it is). */
function dropFill(tr, id) {
  if (tr.run(id)) tr._fillWas.set(id, { run: tr.run(id), ghost: tr.ghost(id), links: tr.links.filter((l) => l.run === id) });   // Ctrl+Z of what took it: his flip, a detached copy
  if (tr.ghost(id)) tr.app.doc.ghosts = tr.ghosts.filter((g) => g.id !== id);
  if (tr.run(id)) tr.runs = tr.runs.filter((r) => r.id !== id);
  tr.fileRuns = tr.fileRuns.filter((r) => r.id !== id);
  if (tr.links.some((l) => l.run === id)) tr.links = tr.links.filter((l) => l.run !== id);
  if (tr.selectedId === id) tr.selectedId = '';
  tr._fillKeys.delete(id);
}
/** Every linked shot without a run of its own gets / keeps / loses its derived run; one toast per batch of new ones. */
export function syncFills(tr) {
  if (tr._runsPending) return;   // paw-3xif: not before the project's runs are read (loadRunsFile queues one after)
  const app = tr.app, shots = tr.scenes, ix = repeatsOf(app), loops = app.doc.loops || [], grid = gridOf(app.player) || 1000 / 30;
  const crops = tr.shotLinks?.links || [];
  const autos = crops.length && ix ? autoLoops(ix, app.player?.frameMs || 1000 / 30, gridOf(app.player)) : [];
  const want = fillTargets({ shots, ix, loops, grid, crops, autos, runs: tr.runs, linkOf: (i) => tr.sceneLink(i)?.runId || '' });
  const byId = new Map(want.map((w) => [fillId(shots[w.i]), w])), offers = [], fresh = [];
  // derived runs no longer wanted: dismissed ('off'), their shot gone, or (following) no source any more
  for (const r of tr.runs) {
    if (!r.derived) continue;
    const i = tr.fillShot(r), flag = shots[i]?.linkfill;
    if (i < 0 || flag === 'off' || (flag !== 'detached' && !byId.has(r.id))) dropFill(tr, r.id);
    // the cut before its shot moved: the fill has a new id, his flip goes along
    const m = i < 0 && (r.range.start + r.range.end) / 2, to = i < 0 && want.find((w) => shots[w.i].start_ms <= m && shots[w.i].end_ms > m);
    if (to) tr._fillWas.set(fillId(shots[to.i]), { run: r });
  }
  // a detached copy whose shot went and came back (a merge undone): the copy itself, its source may be gone
  for (const s of shots) {
    const id = fillId(s), was = s.linkfill === 'detached' && !tr.runs.some((r) => r.derived && shots[tr.fillShot(r)] === s) && tr._fillWas.get(id);
    if (!was?.ghost) continue;
    tr.runs = [...tr.runs, was.run]; tr.runsDirty = true;
    if (!tr.ghost(id)) tr.app.doc.ghosts = [...tr.ghosts, was.ghost];
    if (!tr.links.some((l) => l.run === id)) tr.links = [...tr.links, ...was.links];
  }
  // a saved fill whose link went, once what links it is in: the repeats index, and for a crop fill the crop-shot scan too
  const inputs = (g) => !!ix && (g.source.derived.kind !== 'crop' || !!tr.shotLinks?.scanned);
  for (const g of tr.ghosts) if (g.source?.derived && !tr.run(g.id) && !byId.has(g.id) && inputs(g)) dropFill(tr, g.id);
  for (const w of want) {
    const T = shots[w.i], id = fillId(T), cur = tr.run(id), flag = T.linkfill, known = !!cur || !!tr.ghost(id);
    if (cur && flag === 'detached') continue;
    const dataKey = [stamp(tr, w.src), stamp(tr, ix), stamp(tr, loops), stamp(tr, crops), T.start_ms, T.end_ms, flag || '', w.plan.kind, w.plan.loop?.id, frameLen(grid)].join('|');
    let r = cur;
    if (!cur || tr._fillKeys.get(id)?.data !== dataKey) {
      const f = deriveFill(w.src, w, { shots, ix, loops, grid, flips: tr.flipsOf(w.src) });
      if (!f || (!f.info.ok && flag !== 'on')) { if (f) offers.push({ i: w.i, j: w.j, why: f.info.why }); if (cur || tr.ghost(id)) dropFill(tr, id); continue; }
      const words = fillWords(f.info, shotLabel(shots, w.j)), had = !!tr.ghost(id);
      r = { id, n: 0, color: cur?.color ?? tr.ghost(id)?.color ?? nextColor([{ color: PALETTE[0] }, ...tr.ghosts]), visible: true, ref: false, tracker: w.src.tracker, name: words.name, params: { ...(w.src.params || {}) },
        range: f.range, ...(w.src.levels ? { levels: w.src.levels } : {}), roi: null, samples: f.samples, scenes: f.scenes, flips: (cur ?? tr._fillWas.get(id)?.run)?.flips || [], channels: f.channels, channel: tr.channelFor(w.src, w.j),
        points0Primary: f.points0Primary, points: f.points0Primary, points0: f.points0Primary, confidence: null, events: [], notes: f.notes, frames: null,
        derived: { from: w.src.id, j: w.j, what: words.what, dirMap: f.dirMap, levelRef: f.levelRef, ...f.info } };
      if (!had && !tr._fillSeen.has(id)) fresh.push(w);
      tr._fillSeen.add(id);
      tr._fillKeys.set(id, { data: dataKey, comp: '' });
    }
    const cx = fillCtx(tr, r), compKey = JSON.stringify([cx.derives, cx.flips, cx.spans.map(({ ch: _, ...s }) => s), tr.channelFit, stamp(tr, tr.links.find((l) => l.run === id)), ...(cx.mask ? [cx.mask] : []), ...(cx.open ? [cx.open] : []), ...(cx.renorm ? [cx.renorm] : [])]);
    if (r !== cur || tr._fillKeys.get(id).comp !== compKey) { r = composeFill(tr, r); tr._fillKeys.get(id).comp = compKey; tr.runsDirty = true; }
    if (tr.sceneLink(w.i)?.runId !== id) { putLink(tr, w.i, id, r.channel); tr._fillKeys.get(id).comp = ''; queueFills(tr); }
    // paw-1ysd: a linked shot's fill plays there: with run ranges, it takes the shot (no undo step: the fill is automatic, as its link)
    // (paw-uzlr: a shot with no range at all is taken too; takeRange writes only when the fill does not play all of it)
    // paw-qvg8: a fill that was there already never re-takes a shot that has ranges: the owner's range edits stay (and stay undoable)
    const sh = tr.scenes[w.i], rr = tr.app.doc.runRanges;
    if (rr && sh && (!known || !rangesIn(rr, sh.start_ms, sh.end_ms).length)) tr.takeRange(id, sh.start_ms, sh.end_ms);
  }
  if (JSON.stringify(offers) !== JSON.stringify(tr.fillOffers)) tr.fillOffers = offers;
  if (fresh.length) {
    const by = new Map();
    for (const w of fresh) by.set(w.j, [...(by.get(w.j) || []), w.i]);
    app.toast([...by].map(([j, is]) => `${is.length === 1 ? `Shot ${shotLabel(shots, is[0])}` : `${is.length} shots`} filled from shot ${shotLabel(shots, j)}`).join(' · ') + ': same loop footage', 'ok');
    app.usage?.note('tracking:linkFill', { n: fresh.length, from: [...by.keys()].map((j) => j + 1).join(','), to: fresh.map((w) => w.i + 1).join(',') });
  }
}
/** Shot i's flag (one undo step): 'off' dismiss, 'on' fill (past the guard), 'detached', null automatic. */
export function setFillFlag(tr, i, flag, label) {
  const s = tr.scenes[i];
  if (!s || (s.linkfill ?? null) === (flag ?? null)) return false;
  const { linkfill: _, ...rest } = s;   // eslint-disable-line no-unused-vars
  tr.app.transact(label, () => { tr.app.doc.shots = tr.scenes.map((x, k) => (k === i ? (flag ? { ...rest, linkfill: flag } : rest) : x)); });
  tr.app.usage?.note('tracking:linkFillFlag', { shot: i + 1, flag: flag || 'auto' });
  queueFills(tr);
  return true;
}
/** Detach: the derived run becomes an independent copy (stored in the .pawruns, no longer follows its source). */
export function detachFill(tr, id) {
  const i = tr.fillShot(id);
  if (i < 0 || !tr.run(id)?.derived) return false;
  tr.runsDirty = true;
  return setFillFlag(tr, i, 'detached', 'Detach the looped run');
}
/** The shot shot i fills (or could fill) from, else -1: the hook for the chain's menu ("Fill from shot 42") and, for the
 *  action regions' later stages, "extend the action from shot 42" (nothing here creates regions). */
export function fillSourceOf(tr, i) { const r = tr.run(fillId(tr.scenes[i] || { start_ms: NaN })); return r?.derived ? r.derived.j : tr.fillOffers.find((o) => o.i === i)?.j ?? -1; }
