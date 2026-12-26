// runs-store.js -- the tracking store's part that keeps the runs: the .pawruns file beside the project (read, write, autosave, compact,
// copy), the shelf of replaced runs an undo brings back (syncShelf), split and remove, and the run edits as undo steps (runStep).
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { SERIES } from '../../ui/kit/tokens.js';
import { playsText } from './runs-panel.js';
import { playheadFrameStart } from '../../lib/lane.js';
import { PALETTE, nextColor, colorKey } from '../../lib/runs.js';
import { dirSpans, spansWithin, withDir } from '../../lib/rescene.js';
import { channelPatch, runFromGhost } from '../../lib/runs-channel.js';
import { normalize } from '../../lib/core/script.js';
import { hasIn, emptyIn } from '../../lib/script-of.js';
import { splitRanges } from '../../lib/run-ranges.js';
import { basename } from './export.js';
import { pathKey } from '../../app/project-logic.js';
import { encodeRunsAsync, decodeRunsAsync, drive, runsPath, runsFileKey, lazyFrames, runsFileState, verifyRuns, decodeRecords, lightenFrames } from '../../lib/runs-file.js';
import { cowShell, writeRunsCow, withoutBad, readInParts } from '../../lib/runs-cow.js';
import { startWrite } from '../../app/writing.svelte.js';
import { deriveAxes, dropAxes, isAxesGhost } from './axes-derive.js';
import { SECONDARY } from '../../lib/six-axis.js';
import { fmtTime } from '../../lib/funscript.js';
import { rangesToEdit, shotsOrWhole, emptyOn } from './plays-store.js';
import { ctx, linksWithin, rederive, recompose } from './signal-store.js';
import { queueFills } from './fills-store.js';

const RUN_FIELDS = ['flips', 'dirs', 'channel', 'color'];   // what an edit of a run record changes (runStep): its scene flips, the scenes whose direction he set, its default channel, its color
/** paw-m477k: the part of its tracked range a split half plays (cut: its doc.runCuts entry {t0, t1}, null = open; none: the whole
 *  range), its ghost's source.range. */
export const halfRange = (run, cut) => ({ t0: Math.max(run.range.start, cut?.t0 ?? -Infinity), t1: Math.min(run.range.end, cut?.t1 ?? Infinity) });
/** paw-m477k: a split half's points: script inside its cut (both ends kept: the halves share the point at the cut). */
export const halfOf = (script, cut) => (cut ? script.filter((p) => (cut.t0 == null || p.at >= cut.t0) && (cut.t1 == null || p.at <= cut.t1)) : script);
export const sameScript = (a, b) => a?.length === b.length && a.every((p, k) => p.at === b[k].at && p.pos === b[k].pos);
const sameRange = (a, b) => (a?.t0 ?? null) === (b?.t0 ?? null) && (a?.t1 ?? null) === (b?.t1 ?? null);

/** Runs with no record yet: the project's .pawruns runs (fileRuns; they replace ghost-rebuilt ones), then runs rebuilt
 *  from ghosts that kept a channel pick (ghost.source.keep). A file run whose ghost is missing gets it back. */
export function restoreRuns(tr) {
  const fileIds = new Set(tr.fileRuns.map((r) => r.id));
  let runs = tr.runs.filter((r) => !(r.restored && fileIds.has(r.id) && !tr.fileRuns.includes(r)));
  const have = new Set(runs.map((r) => r.id)), fromFile = tr.fileRuns.filter((r) => !have.has(r.id));
  runs = [...runs, ...fromFile];
  const ids = new Set(runs.map((r) => r.id));
  runs = [...runs, ...tr.ghosts.filter((g) => !ids.has(g.id)).map((g) => fromGhost(tr, g)).filter(Boolean)];
  if (runs.length !== tr.runs.length || runs.some((r, i) => r !== tr.runs[i])) tr.runs = runs;
  const lost = fromFile.filter((r) => !r.ref && !tr.ghost(r.id));
  if (lost.length) tr.app.doc.ghosts = [...tr.ghosts, ...lost.map((r) => tr.ghostOf(r, r.visible !== false))];
}
/** paw-m477k: run rebuilt from ghost g (no .pawruns). A split half's ghost holds only its cut's points, so it is rebuilt from
 *  every half of its run (doc.runCuts: the same `of`): their lines and ranges joined, the whole run again, so an undo back
 *  over the split plays all of it; a half after the first (not run<of>) only exists while its cut does (cutFrom). */
function fromGhost(tr, g) {
  const c = tr.cutOf(g.id);
  if (!c || !g.source?.range) return runFromGhost(g, tr.links, (r) => ctx(tr, r));
  const cuts = tr.app.doc.runCuts, all = tr.ghosts.filter((x) => cuts[x.id]?.of === c.of && x.source?.range);
  const range = { t0: Math.min(...all.map((x) => x.source.range.t0)), t1: Math.max(...all.map((x) => x.source.range.t1)) };
  const r = runFromGhost({ ...g, script: normalize(all.flatMap((x) => x.script || [])), source: { ...g.source, range } }, tr.links, (q) => ctx(tr, q));
  const first = all.some((x) => x.id === 'run' + c.of) ? 'run' + c.of : [...all].sort((x, y) => (cuts[x.id].t0 ?? -Infinity) - (cuts[y.id].t0 ?? -Infinity))[0].id;
  return r && first !== g.id ? { ...r, cutFrom: first } : r;
}
/** Read the open project's <stem>.pawruns (project block 'runs' load: every open / restore / close). Restored from an
 *  autosave (autosaveDir): its runs.pawruns wins when it is at least as new as the project's file. */
export function loadRunsFile(tr, autosaveDir = null) {
  const proj = tr.app.doc.project?.path, be = tr.app.backend, seq = ++tr.runsSeq;
  tr.fileRuns = [];
  tr.runsFile = proj ? { path: runsPath(proj), ok: false } : null;
  tr.runsLoad = null;
  tr.runsDirty = false;
  tr._runsPending = false;
  tr._gone = new Map(); tr._dropped = new Set();
  tr._replaced = new Map(); tr._shelf = new Map();   // paw-p07s: another document
  tr._adds = new Map(); tr._addsOn = new Set();   // paw-oqwb3
  tr._edits = new Map(); tr._editsOn = new Set();   // the run edits (runStep)
  tr._fillWas = new Map(); tr._fillSeen = new Set();   // another document: its fills are announced as new (a fill id is only its shot's start)
  if ((!proj && !autosaveDir) || typeof be.readBytes !== 'function') return;
  tr._runsPending = true;   // paw-3xif: the linked shots' fills wait for the source runs (syncFills)
  // (paw-o60v.5: read in byte ranges, decoded and composed a run per slice: the document is up meanwhile, the runs land
  // together, no step holds the main thread for long)
  // paw-9h1: a missing file is not fetched (the asset protocol's 404 is a console error on every open of a project with no runs yet)
  const gone = async (path) => { try { return typeof be.exists === 'function' && !(await be.exists(path)); } catch { return false; } };
  const file = tr.runsFile, read = async (path) => { if (await gone(path)) return { error: { code: 'not_found' } }; try { return { runs: await decodeRunsAsync(await readInParts(be, path)) }; } catch (e) { return { error: e }; } };
  const mtime = async (path) => { try { return (await be.stat(path))?.mtime_ms ?? 0; } catch { return 0; } };
  // (the picture first: the range reads share the asset protocol with the video's own, so they start once it has its
  // metadata, or after 5 s)
  const ranged = /^(https?|asset):/.test(be.mediaUrl?.(file?.path || autosaveDir) || ''), pl = tr.app.player;
  tr.runsLoad = (async () => { try {
    for (const t0 = performance.now(); ranged && pl && tr.app.doc.media && !pl.ready && !pl.error && seq === tr.runsSeq && performance.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 30));
    let runs = null;
    if (file) {
      const at = await mtime(file.path), r = await read(file.path), key = r.runs && runsFileKey(r.runs);
      // paw-v9qp: the file as read is what this session last wrote there (the first write skips runs that encode to it)
      if (key && at && seq === tr.runsSeq) tr._written.set(pathKey(file.path), { key, mtime: at });
      // paw-ee14: a copy-on-write file's blocks checked against their names; a damaged run is said, never the file
      if (r.runs) r.runs = await checkRuns(tr, file.path, r.runs, seq);
      if (r.runs || r.error?.code === 'not_found') { file.ok = true; runs = r.runs || null; }
      // kept: the next save copies it aside before writing (saveRunsFile)
      else if (seq === tr.runsSeq) tr.app.toast(`${basename(file.path)}: ${r.error?.message || r.error}. The file is kept; the next save copies it aside first.`, 'warn', { timeout: 0 });
    }
    if (autosaveDir) {
      const p = autosaveDir + '/runs.pawruns', a = await read(p);
      // unsaved runs: runsDirty, so the next autosave (maybe into a new folder) keeps them
      if (a.runs && (!runs || (await mtime(p)) >= (await mtime(file.path)))) { runs = a.runs; tr.runsDirty = true; }
    }
    if (seq !== tr.runsSeq || !runs) return;
    // (composed a run per slice, paw-o60v.5; another document loaded meanwhile: dropped)
    const patched = await drive((function* (T) { const out = []; for (const r of runs) { out.push(T.withSway(fileRun(T, r))); yield; } return out; })(tr));   // paw-wc45: a run from before sway gets it
    if (seq !== tr.runsSeq) return;
    for (const r of patched) if (tr._dropped.has(r.id) && !r.ref) {   // discarded while read: as a discard after it
      tr._gone.set(r.id, r);
      const s = tr._shelf.get(r.id), at = (was) => [[was?.[0]?.[0] ?? Infinity, r]];   // Ctrl+Z on it brings back what the file has
      if (s) Object.assign(s, { run: r, file: r, at: { ...s.at, runs: at(s.at.runs), files: at(s.at.files) } });
    }
    tr.fileRuns = patched.filter((r) => !tr._dropped.has(r.id));
    tr.restoreRuns();
    rederive(tr);   // paw-otoh: composed now as the document says (its Detail, overrides), not only at the first edit
    // the secondary axes are not saved and play live on their lanes: made again, or such a lane is empty now and in what is published (not in a
    // released version's file, which had none: bakeLive)
    const T = tr.app.doc;
    if (!T.project?.meta?.migratedFrom && SECONDARY.some((x) => x in T.axes)) await drive((function* () { for (const id of new Set(tr.runRanges.map((r) => r.run))) { if (seq !== tr.runsSeq) return; deriveAxes(tr.app, tr, [id]); yield; } })());
  } finally { if (seq === tr.runsSeq && tr._runsPending) { tr._runsPending = false; queueFills(tr); } } })();
}
/** A run read from the runs file, composed: lane (and rel: channels) derived, not stored; paw-vtec: a run with a
 *  direction takes points0 as composed (a file from before kept it unflipped, the flips applied after), its points as saved. */
function fileRun(tr, r) {
  const p = channelPatch(r, r.channel, tr.channelFit, tr.links, ctx(tr, r)), d = r.flips?.length;
  return { ...r, ...(p.scenes ? { scenes: p.scenes } : {}), lane: p.lane, dir: p.dir, flipSpans: p.flipSpans, ...(d ? { points0: p.points0, points0Primary: p.points0Primary } : {}), ...(p.channels ? { channels: p.channels } : {}) };
}
/** After an autosave snapshot (block 'runs' autosaved): every run -> <autosave dir>/runs.pawruns, only when the runs
 *  changed since the last runs write (runsDirty). A fixed name: the snapshot pruning (13-digit names) never touches it,
 *  and the newest runs are the whole state. autosave_clear removes it with the folder. */
export async function autosaveRuns(tr, dir) {
  const be = tr.app.backend, seq = tr.runsSeq;
  await tr.runsLoad;
  if (typeof be.writeBytes !== 'function') return;
  return queueRuns(tr, async () => {
    if (!tr.runsDirty || seq !== tr.runsSeq) return;   // another document loaded meanwhile: never its runs into this folder
    tr.runsDirty = false;
    try { await writeRuns(tr, dir + '/runs.pawruns', runsToWrite(tr)); }
    catch (e) { if (seq === tr.runsSeq) tr.runsDirty = true; throw e; }
  });
}
// ponytail: held in memory for the session (an undo may want it back); a cap or a drop at history reset if memory ever matters
/** Shelve each replaced run that plays nowhere while its replacer plays; bring back a shelved one a range names again (an undo
 *  of the re-track; a redo shelves it again) or whose replacer is gone. Runs on every change of the ranges (the effect above).
 *  paw-xwnl: a modifier's own run plays where a modifier's src names it (its re-track: retire). */
export function syncShelf(tr) {
  const doc = tr.app.doc, shelved = [...tr._shelf.keys()], gone = goneIds(tr);
  const ranged = new Set((doc.runRanges || []).map((r) => r.run)), named = new Set((doc.fx || []).map((m) => m?.src?.run).filter(Boolean));
  const plays = (id) => ((tr.run(id) || tr._shelf.get(id)?.run)?.mod ? named : ranged).has(id);
  // paw-m477k: a split's second half exists while the document names its cut (doc.runCuts, undoable): an undo / jump back over
  // the split shelves it, a redo brings it back. Read from the document as it is, so any walk through the history lands the same.
  const cutGone = (r) => !!r?.cutFrom && !tr.cutOf(r.id);
  // what replaced it plays, or what replaced that since (a split shot tracked again and again: only the last one plays)
  const taken = (id) => { const by = tr._replaced.get(id); return !!by && (plays(by) || taken(by)); };
  for (const [id, s] of [...tr._shelf]) {
    if (gone.has(id) || cutGone(s.run)) continue;
    const by = tr._replaced.get(id), byGone = by && (gone.has(by) || (!tr.run(by) && !tr._shelf.has(by)));
    // a replaced run: a range names it again, or its replacer is gone; a run whose Remove was undone, a half whose split is
    // back: unless its replacer plays in its place
    if (!by || plays(id) || byGone || ((s.removed || s.run?.cutFrom) && !taken(id))) unshelve(tr, id, s);
  }
  // paw-m477k: an unshelved run kept the points composed when it was shelved, and the rederive effect ran before this one
  // (with it still on the shelf): compose them again now, with the shot settings the document has (a redo / jump forward)
  if (shelved.some((id) => !tr._shelf.has(id))) rederive(tr);
  // the run edits between the two: a run just back takes the ones the document has for it, a run about to go takes them along (its
  // links wait on the shelf as the edits left them); the adds likewise, after the edits (an add keeps a link picked since)
  syncEdits(tr);
  tr.syncAdds();
  for (const [id, by] of tr._replaced) {
    if (tr._shelf.has(id)) continue;
    if (!tr.run(id)) tr._replaced.delete(id);   // discarded by hand
    else if (!plays(id) && plays(by)) shelve(tr, id);
  }
  for (const r of tr.runs) if (cutGone(r)) shelve(tr, r.id);
  // a Remove in effect (runStep): the run (or a ghost with no record) stays shelved while the document has that step
  for (const id of gone) if (!tr._shelf.has(id) && (tr.run(id) || tr.ghost(id))) shelve(tr, id, true);
  // a run that went took its measure with it (a modifier's own signal in the runs under it: spansOf): they compose without it
  if ([...tr._shelf.keys()].some((id) => !shelved.includes(id))) rederive(tr);
  // paw-m477k: a run just back whose color went to another run meanwhile takes a free one (two runs never share one): asked once
  // the runs that go are gone (a jump back over a Remove and a split whose half took the color keeps it)
  for (const id of shelved) {
    const r = tr.run(id);
    if (r && tr.ghosts.some((g) => g.id !== id && g.source?.runId !== id && colorKey(g.color) === colorKey(r.color))) paint(tr, id, nextColor(takenColors(tr, id)));
  }
  // each run's line drawn over its own cut, named by it (the ghost: not undoable, so it follows the document's cut here; an
  // unshelved half's ghost too). Compared with what its cut draws now, never with a marker: written only when it differs
  // ponytail: every run's points normalized per range / cut change; skip by points identity if a long project ever feels it
  for (const r of tr.runs) {
    const g = tr.ghost(r.id);
    if (!g || r.mod) continue;
    const L = tr._line(r), name = tr.titleOf(r);
    if (g.name === name && sameScript(g.script, L.script) && (!r.range || sameRange(g.source?.range, L.range))) continue;
    const { cut: _, ...src } = g.source || {};   // (cut: a marker an earlier build wrote; nothing reads it)
    tr.patchGhost(r.id, { name, script: L.script, source: { ...src, ...(r.range ? { range: L.range } : {}) } });
  }
  if (tr.rangeSel && !tr.runRanges.some((r) => r.id === tr.rangeSel)) tr.rangeSel = '';   // its range is gone (an undo / redo / jump)
}
function shelve(tr, id, removed = false) {
  const gs = tr.app.doc.ghosts, mine = (g) => g.id === id || (isAxesGhost(g) && g.source.runId === id);
  // where each list had it (a Remove undone puts it back in its place: the Runs list, the lanes' order)
  const at = (list, x) => [list.indexOf(x), x], run = tr.run(id), file = tr.fileRuns.find((r) => r.id === id) || null;
  tr._shelf.set(id, { removed, run, file, ghosts: gs.filter(mine), links: tr.links.filter((l) => l.run === id),
    at: { runs: run ? [at(tr.runs, run)] : [], files: file ? [at(tr.fileRuns, file)] : [], ghosts: gs.flatMap((g, i) => (mine(g) ? [[i, g]] : [])) } });
  tr.remove(id, true);
}
function unshelve(tr, id, s) {
  tr._shelf.delete(id);
  tr._gone.delete(id); tr._dropped.delete(id);   // in the runs again: written with them
  // a split's second half goes back beside its first (a redo leaves the lists as the split made them); else where it was
  const a = s.run?.cutFrom, after = (list, x, was = []) => {
    if (!a) { const out = [...list]; for (const [i, y] of was) out.splice(Math.max(0, Math.min(i, out.length)), 0, y); return was.length ? out : [...list, ...x]; }
    const k = list.findIndex((y) => y.id === a); return k < 0 ? [...list, ...x] : [...list.slice(0, k + 1), ...x, ...list.slice(k + 1)];
  };
  if (s.run) tr.runs = after(tr.runs, [s.run], s.at?.runs);
  if (s.file) tr.fileRuns = after(tr.fileRuns, [s.file], s.at?.files);
  const back = new Set(s.ghosts.map((g) => g.id));   // (a history entry gone back to brought them already)
  tr.app.doc.ghosts = after(tr.app.doc.ghosts.filter((g) => !back.has(g.id)), s.ghosts, s.at?.ghosts);
  if (s.links.length) tr.links = [...tr.links, ...s.links].sort((a, b) => a.t0 - b.t0);
  tr.runsDirty = true;
}
// ---- paw-m477k: split a run in two at a point; color; remove with an Undo ----
/** The colors run `except` must not take: the script's own (PALETTE[0]), every other ghost's (runs, references), the shelved runs'. */
export function takenColors(tr, except = '') { const gone = goneIds(tr); return [{ color: PALETTE[0] }, ...tr.ghosts.filter((g) => g.id !== except && !(except && g.source?.runId === except)), ...[...tr._shelf].filter(([id, s]) => !(s.run?.cutFrom && !tr.cutOf(id)) && !gone.has(id)).map(([, s]) => s.run || {}).filter((r) => r.id !== except)]; }   // a split's shelved half (an undone split), a removed run: its color is free (a redo / undo recolors it on a clash)
/** Run id's color (its ghost, its boxes, the overlay): c, a PALETTE entry. */
export function recolor(tr, id, c) {
  const r = tr.run(id);
  if (!r || r.color === c) return;
  runStep(tr, `Color of ${tr.titleOf(r)}`, () => paint(tr, id, c));
}
function paint(tr, id, c) {
  tr.patchRun(id, { color: c });
  tr.app.doc.ghosts = (tr.app.doc.ghosts || []).map((g) => (g.id === id || (isAxesGhost(g) && g.source.runId === id) ? { ...g, color: c } : g));   // its axes' lines too
}
/** Where Split cuts run id near t: its played point nearest t strictly inside its range there (a cut on a point leaves what
 *  plays as it was). -> {t, range} | {why}. */
export function splitPoint(tr, id, t) {
  const r = tr.run(id), g = tr.ghost(id);
  if (!r || !g) return { why: 'No run plays here' };
  if (r.ref || r.tag || r.mod || r.derived) return { why: `${tr.titleOf(r)} cannot be split` };
  const R = tr.runRanges.find((x) => x.run === id && t >= x.t0 && t < x.t1);
  if (!R) return { why: `${tr.titleOf(r)} does not play here` };
  let best = null;
  for (const p of g.script || []) if (p.at > R.t0 && p.at < R.t1 && (best == null || Math.abs(p.at - t) < Math.abs(best - t))) best = p.at;
  return best == null ? { why: `${tr.titleOf(r)} has no point here to cut at` } : { t: best, range: R };
}
/**
 * Split run id at t (snapped: splitPoint) into two runs: it keeps what plays before the cut, a new run (the next number and a
 * free color; '#4' becomes '#4a' and '#4b') everything from the cut on: its ranges there, and a copy of each shot setting
 * (Adjust, fusion, strokes, direction stretches), scene link and cleared hatch it had, so every shot plays what it played.
 * Both share the tracked data (frames, channels: one copy, also in the .pawruns). Ranges and shots are ONE undo step; the
 * toast's Undo is that step. -> the new run | null.
 */
export function splitRun(tr, id, t, opts = {}) {
  const app = tr.app, sp = tr.splitPoint(id, t);
  if (sp.why) { app.toast?.(sp.why, 'quiet'); return null; }
  const A = tr.run(id), gA = tr.ghost(id), at = sp.t, n = tr.nextRunNumber();
  tr.runSeq = Math.max(tr.runSeq, n);
  // the cut lives in the document (doc.runCuts, undoable): an undo / redo / jump puts each half's cut back as that step had it
  const cuts = app.doc.runCuts || {}, cA = tr.cutOf(A.id), of = cA?.of ?? A.n, pa = cA?.part ?? 'a';
  // the letters the document names (an undone split's half is not named: its letter is free)
  const used = new Set([pa, ...Object.values(cuts).filter((c) => c.of === of).map((c) => c.part)]);
  let pb = 'b';
  while (used.has(pb)) pb = String.fromCharCode(pb.charCodeAt(0) + 1);
  // B: the record shares A's tracked data; cutFrom (fixed at birth) says it only exists while the document names its cut
  const B = { ...A, id: 'run' + n, n, color: nextColor(takenColors(tr)), cutFrom: A.id };
  const name0 = tr.titleOf(A);
  // flipAt: the directions as they are now, for the anchors beyond each half's cut (rederive.js anchorsOfHalf); beyond an earlier cut, as it was then
  const flipAt = cA?.flipAt ? spansWithin({ ...A, flips: [], flipAt: cA.flipAt }, 'flips', dirSpans(A, 'flips'), { t0: cA.t0 ?? -Infinity, t1: cA.t1 ?? Infinity }) : dirSpans(A, 'flips');
  const nextCuts = { ...cuts, [A.id]: { of, part: pa, t0: cA?.t0 ?? null, t1: at, flipAt }, [B.id]: { of, part: pb, t0: at, t1: cA?.t1 ?? null, flipAt } };
  // the runs and ghosts (never undo steps): B beside A, sharing its data and composed the same (its compose key copied); each
  // line takes its cut at syncShelf below
  const i = tr.runs.findIndex((r) => r.id === A.id);
  tr.runs = [...tr.runs.slice(0, i + 1), B, ...tr.runs.slice(i + 1)];
  tr._deriveKeys.set(B.id, tr._deriveKeys.get(A.id)); if (tr._flipSeen.has(A.id)) tr._flipSeen.set(B.id, tr._flipSeen.get(A.id));
  const gB = { ...gA, id: B.id, color: B.color, source: { ...gA.source, runId: B.id } };
  const gs = app.doc.ghosts, k = gs.findIndex((g) => g.id === A.id);
  app.doc.ghosts = [...gs.slice(0, k + 1), gB, ...gs.slice(k + 1)];
  // its scene links (they pick the run scenes' channels): copies, B's first on the shots past the cut
  const mine = tr.links.filter((l) => l.run === A.id);
  if (mine.length) { const rank = (l) => (l.run !== B.id ? 1 : (l.t0 + l.t1) / 2 >= at ? 0 : 2); tr.links = [...tr.links, ...mine.map((l) => ({ ...l, run: B.id }))].sort((a, b) => a.t0 - b.t0 || rank(a) - rank(b)); }
  // ONE undo step: what plays where, the shots' settings for B, the cleared hatches past the cut
  const shots = tr.scenes.map((s) => {
    const d = s.derives?.[A.id], p = s.polarity?.[A.id];
    return d || p ? { ...s, ...(d ? { derives: { ...s.derives, [B.id]: d } } : {}), ...(p ? { polarity: { ...s.polarity, [B.id]: p } } : {}) } : s;
  });
  const cl = app.doc.cleared, past = (cl || []).filter((h) => h.run === A.id && h.t1 > at);
  const ranges = splitRanges(rangesToEdit(tr), A.id, B.id, at);
  // a baked piece the cut lands in stays baked on both sides (baked is per piece): a side none of its points are in is baked empty
  const sh = shotsOrWhole(tr).find((s) => at >= s.start_ms && at < s.end_ms), p0 = Math.round(Math.max(sh?.start_ms ?? 0, sp.range.t0)), p1 = Math.round(Math.min(sh?.end_ms ?? Infinity, sp.range.t1));
  const empties = [...new Set([gA.axis ?? 'stroke', ...gs.filter((g) => isAxesGhost(g) && g.source.runId === A.id).map((g) => g.axis)])].flatMap((axis) => {
    const base = app.doc.axes[axis] || [], em = emptyOn(tr, axis);
    return hasIn(base, p0, p1) || emptyIn(em, p0, p1) ? [[p0, at], [at, p1]].filter(([a, b]) => b > a && !hasIn(base, a, b) && !emptyIn(em, a, b)).map(([t0, t1]) => ({ axis, t0, t1 })) : [];
  });
  app.transact(opts.group ? 'Re-track keeps the split' : 'Split run', () => {
    app.doc.runRanges = ranges;
    app.doc.runCuts = nextCuts;
    if (empties.length) app.doc.bakedEmpty = [...(app.doc.bakedEmpty || []), ...empties];
    if (shots.some((s, j) => s !== tr.scenes[j])) app.doc.shots = shots;
    if (past.length) app.doc.cleared = [...cl, ...past.map((h) => ({ ...h, run: B.id }))];
  }, opts);
  tr.runsDirty = true;
  tr.syncShelf();
  if (app.doc.ghosts.some((g) => isAxesGhost(g) && g.source.runId === A.id)) deriveAxes(app, tr, [B.id]);   // named by its cut
  if (tr.rangeSel) tr.rangeSel = '';
  tr.scoreGhost(B.id);
  app.usage?.note('tracking:split', { run: A.id, into: B.id, at, ...(opts.group ? { again: true } : {}) });
  if (opts.group) return tr.run(B.id);   // a re-track's own (splitAgain): its toast says what it did
  const top = app.history?.topId, seq = tr.runsSeq;
  app.toast?.(`Split ${name0} at ${fmtTime(at)} into #${tr.noOf(A)} and #${tr.noOf(B)}`, 'ok',
    { action: { label: 'Undo', run: () => { if (seq === tr.runsSeq && app.history?.topId === top) app.undo(); } } });
  return tr.run(B.id);
}
/** The stroke lane's Runs submenu: the Runs rows in menu form, each run named and colored as everywhere, with Show (its line
 *  and trackers; it still plays), Color (the free ones), Use here (the shot at the playhead), Split here (the playhead), Remove. */
export function laneRunItems(tr, axis) {
  const gs = axis === 'stroke' ? tr.ghosts.filter((g) => g.source?.kind === 'tracker' && !g.source.tag && tr.run(g.id) && !tr.run(g.id).derived) : [];
  if (!gs.length) return [];
  const t = playheadFrameStart(tr.app.player), s = tr.scenes.find((x) => t >= x.start_ms && t < x.end_ms) || null;
  const label = (c) => SERIES.find((x) => x.key === colorKey(c))?.label || colorKey(c);
  const per = (g) => {
    const pl = s ? playsText(tr.playing, g.id, s, tr.runExtent(g.id), fmtTime, !g.script?.length, tr.silentIn(g.id, s)) : null, why = tr.splitPoint(g.id, t).why || '';
    return [{ label: 'Show', help: 'tracking-reference#the-tracking-panel/eye', checked: g.visible !== false, tip: 'The line and video trackers (it still plays)', run: () => tr.toggleVisible(g.id) },
      { label: 'Color', help: 'tracking-reference#the-tracking-panel/color', items: tr.freeColors(g.id).map((c) => ({ label: label(c), help: 'tracking-reference#the-tracking-panel/color', type: 'radio', color: c, checked: colorKey(c) === colorKey(g.color), run: () => tr.recolor(g.id, c) })) },
      { label: 'Use here', help: 'tracking-reference#the-tracking-panel/use-here', disabled: !pl?.use, tip: pl?.use ? 'Play the run over what it tracked in this shot' : !s ? 'No shot at the playhead' : pl.state !== 'none' ? 'It plays here already' : pl.text,
        run: () => pl?.use && tr.useRun(g.id, pl.use.t0, pl.use.t1, `Use ${tr.nameOf(g.id)} here`) },
      { label: 'Split here', help: 'tracking-reference#direction-anchors-and-depth/split', disabled: !!why, tip: why || undefined, run: () => tr.splitRun(g.id, t) },
      { separator: true }, { label: 'Remove', help: 'tracking-reference#the-tracking-panel/remove-this-run', run: () => tr.removeRun(g.id) }];
  };
  return [{ separator: true }, { label: 'Runs', help: 'tracking-reference#the-tracking-panel', items: gs.map((g) => ({ label: tr.nameOf(g.id), help: 'tracking-reference#the-tracking-panel', color: g.color, items: per(g) })) }];
}
/** Remove run id (Runs row, the lane's Runs menu, the strip's Delete run): ONE undo step, its ranges with it. Its record, ghosts and links
 *  wait on the shelf while the document has that step (syncShelf): Ctrl+Z (or the toast's Undo) puts it back as it was, also
 *  after a save (the next save writes it again). */
export function removeRun(tr, id) {
  const g = tr.ghost(id), app = tr.app;
  if (!g || g.pinned) return false;
  const name = tr.nameOf(id), key = addEdit(tr, { gone: id });
  app.transact(`Remove ${name}`, () => {
    app.doc.runEdits = [...(app.doc.runEdits || []), key];
    const rr = app.doc.runRanges;
    if (rr?.some((r) => r.run === id)) app.doc.runRanges = rr.filter((r) => r.run !== id);
  });
  tr.syncShelf();
  const top = app.history?.topId, seq = tr.runsSeq;
  app.toast?.(`Removed ${name}`, 'ok', { action: { label: 'Undo', run: () => { if (seq === tr.runsSeq && app.history?.topId === top) { app.undo(); tr.syncShelf(); } } } });
  return true;
}
function addEdit(tr, e) { forgetEdits(tr); const key = `edit${++tr._editSeq}`; tr._edits.set(key, { path: tr.videoPath, ...e }); return key; }
/** Back to a history entry that has runs `ids` (a Set): a Remove of one of them is no longer in effect (inside the caller's step). */
export function unremove(tr, ids) {
  const l = tr.app.doc.runEdits || [], next = l.filter((k) => !ids.has(tr._edits.get(k)?.gone));
  if (next.length !== l.length) tr.app.doc.runEdits = next;
}
/** The edits no Ctrl+Z / Ctrl+Y can toggle any more (their step fell off the history, a redo branch was dropped, the history was
 *  cleared) are forgotten as they stand, and with a Remove the run it held. */
function forgetEdits(tr) {
  if (!tr._edits.size || !tr.app.history?.rebase) return;
  const states = [new Set(tr.app.doc.runEdits)];   // now, then every state the history holds (rebase visits them; nothing changes)
  tr.app.history.rebase('runEdits', (v) => { states.push(new Set(v)); return v; });
  for (const [key, e] of tr._edits) {
    const on = states[0].has(key);
    if (states.some((s) => s.has(key) !== on) || (!e.gone && tr._editsOn.has(key) !== on)) continue;
    tr._edits.delete(key); tr._editsOn.delete(key);
    if (on && e.gone && !goneIds(tr).has(e.gone)) tr._shelf.delete(e.gone);
  }
}
/** paw-ors0y: the run edits undo.json can keep: key -> {runs, added, removed}. Not a Remove, nor an edit of a run that is not here
 *  (removed, replaced: after a reopen there is nothing to put it on). */
export function savedEdits(tr) {
  const here = (id) => tr._runsPending || !!tr.run(id);
  return new Map([...tr._edits].filter(([, e]) => e.runs && e.path === tr.videoPath && [...e.runs.map((x) => x.id), ...[...e.added, ...e.removed].map((l) => l.run)].every(here))
    .map(([k, { runs, added, removed }]) => [k, { runs, added, removed }]));
}
/** The run edits undo.json kept, all in effect in the project just opened (its runs file has them). JSON's null is no value. */
export function takeEdits(tr, edits) {
  const val = (v) => v ?? undefined;
  for (const [key, e] of edits) {
    tr._edits.set(key, { path: tr.app.doc.media?.path || null, added: e.added, removed: e.removed, runs: e.runs.map((x) => ({ id: x.id, f: Object.fromEntries(Object.entries(x.f).map(([k, v]) => [k, v.map(val)])) })) });
    tr._editsOn.add(key);
    tr._editSeq = Math.max(tr._editSeq, +key.slice(4) || 0);
  }
  tr.app.doc.runEdits = [...edits.keys()];
}
/** The runs a Remove in effect takes out (the document's run edits). */
export function goneIds(tr) { return new Set((tr.app.doc.runEdits || []).map((k) => tr._edits.get(k)?.gone).filter(Boolean)); }
/** fn's run changes as ONE undo step `label`, with what fn writes to the document (a source pick's shots): the RUN_FIELDS of each
 *  run it changed, the links it put / took. Inside another step or transaction: part of that one. -> fn's result */
export function runStep(tr, label, fn) {
  if (tr._inStep) return fn();
  const app = tr.app, runs0 = new Map(tr.runs.map((r) => [r.id, r])), links0 = tr.links;
  tr._inStep = true;
  try {
    return app.transact(label, () => {
      const out = fn();
      const runs = tr.runs.flatMap((r) => {
        const b = runs0.get(r.id), f = {};
        // its directions as time, never scene numbers: a cut moved since renumbers them (lib/rescene.js)
        const of = (x, k) => (k === 'flips' || k === 'dirs' ? dirSpans(x, k) : x[k]);
        if (b && b !== r) for (const k of RUN_FIELDS) if (JSON.stringify(of(b, k)) !== JSON.stringify(of(r, k))) f[k === 'flips' ? 'flipAt' : k === 'dirs' ? 'dirAt' : k] = [of(b, k), of(r, k)];
        return Object.keys(f).length ? [{ id: r.id, f }] : [];
      });
      const added = tr.links.filter((l) => !links0.includes(l)), removed = links0.filter((l) => !tr.links.includes(l));
      if (runs.length || added.length || removed.length) {
        const key = addEdit(tr, { runs, added, removed });
        tr._editsOn.add(key);
        app.doc.runEdits = [...(app.doc.runEdits || []), key];
      }
      return out;
    });
  } finally { tr._inStep = false; }
}
/** The secondary axes of runs `ids`, made by hand, as ONE undo step: they play on their lanes, so Ctrl+Z over it takes them away. Runs that
 *  have theirs are only made again: no step. -> the number of ghosts made */
export function axesStep(tr, ids) {
  const app = tr.app, has = (id) => tr.ghosts.some((g) => isAxesGhost(g) && g.source.runId === id), bare = ids.filter((id) => !has(id)), n = deriveAxes(app, tr, ids);
  const axes = bare.filter(has);
  if (axes.length) app.transact(`Secondary axes from ${axes.length === 1 ? tr.titleOf(tr.run(axes[0])) : `${axes.length} runs`}`, () => {
    const key = addEdit(tr, { axes });
    tr._editsOn.add(key);
    app.doc.runEdits = [...(app.doc.runEdits || []), key];
  });
  return n;
}
/** The runs as doc.runEdits says (an undo takes an edit back, a redo puts it in again): only the fields and links each edit
 *  changed, so what changed them since without a step (a track's arrival) stays. syncShelf runs it. */
export function syncEdits(tr) {
  const want = new Set(tr.app.doc.runEdits || []), keys = [...tr._edits.keys()].filter((k) => !tr._edits.get(k).gone);
  const flip = (key, on) => {
    const e = tr._edits.get(key), side = on ? 1 : 0, ids = new Set();
    if (e.axes) {
      if (e.path !== tr.videoPath || !e.axes.some((id) => tr.run(id))) return;
      if (on) { tr._editsOn.add(key); deriveAxes(tr.app, tr, e.axes); } else { tr._editsOn.delete(key); dropAxes(tr.app, e.axes); }
      return;
    }
    if (e.path !== tr.videoPath || ![...e.runs.map((x) => x.id), ...e.added.map((l) => l.run), ...e.removed.map((l) => l.run)].some((id) => tr.run(id))) return;   // its runs are not here (shelved): when they are back
    if (on) tr._editsOn.add(key); else tr._editsOn.delete(key);
    for (const x of e.runs) {
      if (!tr.run(x.id)) continue;
      const { color, ...rest } = Object.fromEntries(Object.entries(x.f).map(([k, v]) => [k, v[side]]));
      if ('color' in x.f) paint(tr, x.id, color);
      if (Object.keys(rest).length) { tr.patchRun(x.id, rest.flipAt || rest.dirAt ? { ...rest, ...withDir(tr.run(x.id), rest) } : rest); ids.add(x.id); }
    }
    const drop = on ? e.removed : e.added, put = on ? e.added : e.removed;
    if (drop.length || put.length) {
      const has = (list, l) => list.some((x) => x === l || (x.t0 === l.t0 && x.t1 === l.t1 && x.run === l.run && x.channel === l.channel));   // by value: a reopen read them anew
      const kept = tr.links.filter((l) => !has(drop, l));
      tr.links = [...kept, ...put.filter((l) => !has(kept, l))].sort((a, b) => a.t0 - b.t0);
      for (const l of [...drop, ...put]) ids.add(l.run);
    }
    for (const id of ids) recompose(tr, id);
  };
  for (const key of [...keys].reverse()) if (tr._editsOn.has(key) && !want.has(key)) flip(key, false);
  for (const key of keys) if (!tr._editsOn.has(key) && want.has(key)) flip(key, true);
}
function queueRuns(tr, job) { const p = tr._runsWrites.then(job); tr._runsWrites = p.catch(() => {}); return p; }
async function writeRuns(tr, path, runs, { cow = false, compact = false } = {}) {
  const be = tr.app.backend, k = pathKey(path);
  // paw-ee14: the project's runs file copy-on-write when the shell can (a change writes its new blocks and a commit);
  // else version 1 whole, as before
  if (cow && cowShell(be)) {
    const job = startWrite(basename(path));
    try {
      const pr = tr.app.project, keep = pr?.runRefsKept ? pr.runRefsKept() : [];   // null: the history is not known, every record stays
      const st = await writeRunsCow(be, path, runs, tr._cow.get(k) || null, { keep, compact, onProgress: (d, t) => job.progress(d, t) });
      if (st) { tr._cow.set(k, { ...st, ids: runs.map((r) => r.id) }); tr._written.delete(k); }
      return st;
    } finally { job.end(); lighten(tr, runs); }
  }
  const w = tr._written.get(k), stat = async () => { try { const st = await be.stat(path); return st?.exists === false ? null : st?.mtime_ms ?? null; } catch { return null; } };
  const { key, bytes } = await encodeRunsAsync(runs, w?.mtime != null && (await stat()) === w.mtime ? w.key : null);
  if (bytes) {
    tr._written.delete(k);
    tr._cow.delete(k);
    const job = startWrite(basename(path));
    try { const res = await be.writeBytes(path, bytes); tr._written.set(k, { key, mtime: res?.mtime_ms ?? (await stat()) }); }
    finally { job.end(); }
  }
  if (cow) lighten(tr, runs);
  return null;
}
/** paw-d1sq: runs tracked this session hold their points as arrays until a reopen; once written, every frame that decodes
 *  from its packed section to the same numbers reads from those bytes instead (in place, in the background). */
function lighten(tr, runs) {
  const todo = runs.filter((r) => r.frames?.ov?.length && !lazyFrames(r.frames));
  if (todo.length) queueMicrotask(async () => { for (const r of todo) await lightenFrames(r.frames).catch(() => 0); });
}
/** At open: a copy-on-write file's blocks checked against their names (async); a run whose record is gone or bad is said
 *  (the others open), a run whose frames are damaged opens without them. -> the runs to use */
async function checkRuns(tr, path, runs, seq) {
  const st = runsFileState(runs);
  if (!st) return runs;
  // paw-acfc: ids line up with st.runs (a record left out as unreadable has no run here: its id is null)
  const out = new Set(st.damaged?.filter((d) => !d.frames).map((d) => d.k) || []);
  let j = 0;
  const ids = st.v === 2 ? st.runs.map((_, k) => (out.has(k) ? null : runs[j++]?.id ?? null)) : null;
  if (seq === tr.runsSeq) tr._cow.set(pathKey(path), { ...st, ids });
  if (st.v !== 2) return runs;
  const bad = await verifyRuns(runs), lost = [...st.damaged.map((d) => d.id || `#${d.k + 1}`), ...[...bad].filter(([, w]) => w === 'record').map(([id]) => id)];
  const noFrames = [...st.damaged.filter((d) => d.frames).map((d) => d.id), ...[...bad].filter(([, w]) => w === 'frames').map(([id]) => id)];
  if (seq === tr.runsSeq && (lost.length || noFrames.length)) {
    const parts = [lost.length && `${lost.filter((id) => !noFrames.includes(id)).join(', ')} could not be read`, noFrames.length && `${noFrames.join(', ')} opened without frames`].filter(Boolean);
    // paw-acfc: the state stays (the records the history keeps stay in the file) without the bad blocks; the next write
    // rewrites the file and keeps the damaged one in the rolling backups first (never the only copy destroyed)
    for (const d of st.damaged) if (!d.frames) bad.bad.add(d.hash);
    if (bad.bad.size) tr._cow.set(pathKey(path), { ...withoutBad(st, bad.bad), ids });
    tr.app.toast(`${basename(path)} is damaged: ${parts.join('; ')}. The other runs are fine; the damaged file is kept in the backups at the next write`, 'warn', { timeout: 0 });
  }
  return runs.map((r) => (bad.get(r.id) === 'frames' ? { ...r, frames: null } : r));
}
/** paw-s49h: {run id: record hash} of the runs in the project's runs file as last written or read (a history entry keeps
 *  them, so a restore can bring a gone run back whole). {} when the file is not copy-on-write. */
export function runRefs(tr) {
  const proj = tr.app.doc.project?.path, st = proj && tr._cow.get(pathKey(runsPath(proj)));
  if (st?.v !== 2 || !st.ids) return {};
  return Object.fromEntries(st.ids.map((id, i) => [id, st.runs[i]]).filter(([id, h]) => id && h));
}
/** paw-s49h: a history entry's runs that are not here (or only as their ghost's points) read back from the runs file,
 *  frames and all. -> the ids brought back */
export async function reviveRuns(tr, refs) {
  const proj = tr.app.doc.project?.path, be = tr.app.backend, seq = tr.runsSeq;
  tr.syncShelf();   // a run the entry un-removed is back from memory first (the effect runs later)
  const want = Object.entries(refs || {}).filter(([id]) => { const r = tr.run(id); return !r || r.restored; });
  if (!proj || !want.length || typeof be.readBytes !== 'function') return [];
  await tr.runsLoad;
  let got = [];
  try { got = await decodeRecords(await be.readBytes(runsPath(proj)), want.map(([, h]) => h)); } catch { return []; }
  if (seq !== tr.runsSeq || !got.length) return [];
  const ids = new Set(got.map((r) => r.id));
  tr.fileRuns = [...tr.fileRuns.filter((r) => !ids.has(r.id)), ...got.map((r) => fileRun(tr, r))];
  tr.runs = tr.runs.filter((r) => !(ids.has(r.id) && r.restored));
  tr.restoreRuns();
  rederive(tr);
  tr.runsDirty = true;
  return [...ids];
}
/** What he set on the runs still here, as a history entry had it (its records, refs): their directions and channel, a color is its
 *  ghost's. Read before the restore's step (the file is read only when a run's record changed since). -> () => sets it, inside
 *  that step (so Ctrl+Z takes it back), or null: nothing differs. sec {t0, t1, last, links (the entry's)}: only inside that span (a
 *  shot's commit), where the channel is the shot's link and the rest of the run keeps its own */
export async function runsAsThen(tr, refs, sec = null) {
  const now = runRefs(tr), want = Object.entries(refs || {}).filter(([id, h]) => now[id] && now[id] !== h).map(([, h]) => h), be = tr.app.backend;
  const recs = want.length && typeof be.readBytes === 'function' ? await decodeRecords(await be.readBytes(runsPath(tr.app.doc.project.path)), want) : [];
  const as = (r, w, f) => (sec ? spansWithin(r, f, dirSpans(w, f), sec) : dirSpans(w, f));
  const same = (r, w) => (sec || r.channel === w.channel) && ['flips', 'dirs'].every((f) => JSON.stringify(dirSpans(r, f)) === JSON.stringify(as(r, w, f)));
  const then = recs.filter((w) => tr.run(w.id) && !same(tr.run(w.id), w)), links = sec ? linksWithin(tr, sec, recs) : null;
  if (!then.length && !links) return null;
  return () => runStep(tr, 'Runs as they were', () => {
    const ids = new Set(links?.ids);
    if (links) tr.links = links.links;
    for (const w of then) {
      const r = tr.run(w.id);
      if (!r) continue;
      tr.patchRun(r.id, { ...(sec ? {} : { channel: w.channel }), ...withDir(r, { flipAt: as(r, w, 'flips'), dirAt: as(r, w, 'dirs') }) });
      ids.add(r.id);
    }
    for (const id of ids) recompose(tr, id);
  });
}
/** Clean project (paw-ee14 GC): the runs file written whole with only what the runs and the history use. -> bytes freed */
export async function compactRunsFile(tr) {
  const proj = tr.app.doc.project?.path, be = tr.app.backend, seq = tr.runsSeq;
  if (!proj || !cowShell(be)) return 0;
  await tr.runsLoad;
  return queueRuns(tr, async () => {
    const path = runsPath(proj), before = tr._cow.get(pathKey(path))?.size ?? (await be.stat(path).catch(() => null))?.size ?? 0;
    if (seq !== tr.runsSeq || !before || !tr.runsFile?.ok) return 0;
    const st = await writeRuns(tr, path, runsToWrite(tr), { cow: true, compact: true });
    return st ? Math.max(0, before - st.size) : 0;
  });
}
/** paw-f4i2 Save a copy to…: every run, whole, beside a copy of the project (its own runs file and state untouched). */
export async function copyRunsTo(tr, projectPath) {
  const be = tr.app.backend;
  await tr.runsLoad;
  const runs = runsToWrite(tr);
  if (!runs.length || typeof be.writeBytes !== 'function') return;
  await be.writeBytes(runsPath(projectPath), (await encodeRunsAsync(runs)).bytes);
}
export function runsToWrite(tr) {
  const mods = new Set((tr.app.doc.fx || []).map((e) => e.id));
  return tr.runs.filter((r) => !r.ref && !(r.mod && !mods.has(r.mod)) && !tr.isLiveFill(r)).map((r) => {
    const g = tr.ghost(r.id);
    if (!g) return r;
    const visible = g.visible !== false, color = g.color ?? r.color, m = tr._merged.get(r);
    if (m?.visible === visible && m.color === color) return m;
    const out = { ...r, visible, color };
    tr._merged.set(r, out);
    return out;
  });
}
/** After a save of the .pawproj (block 'runs' saved): every run of this store -> <stem>.pawruns. A file this session did
 *  not read cleanly or write (unreadable, or another project's under this name) is copied to <name>.<ms>.bak first;
 *  a failure throws, so the save reports it and the document stays dirty. No runs and no file: nothing is written.
 *  paw-abi2: keep = the runs discarded since (_gone) that are still written: true all of them (before the .pawproj is
 *  written: the one on disk may still name them), a Set of ghost ids those the new .pawproj names; else none. */
export async function saveRunsFile(tr, projectPath, { keep = null } = {}) {
  const be = tr.app.backend, seq = tr.runsSeq;
  if (typeof be.writeBytes !== 'function') return;
  await tr.runsLoad;   // never replace a file that is still being read
  return queueRuns(tr, async () => {
    if (seq !== tr.runsSeq) return;   // another project loaded since this save began: its runs never go under this name
    const path = runsPath(projectPath);
    let runs = runsToWrite(tr);
    const ids = new Set(runs.map((r) => r.id)), gone = [...tr._gone].filter(([id]) => !ids.has(id));
    const kept = gone.filter(([id]) => keep === true || keep?.has?.(id));
    if (kept.length) runs = [...runs, ...kept.map(([, r]) => r)];
    const ours = tr.runsFile?.ok && pathKey(tr.runsFile.path) === pathKey(path), exists = await be.exists(path);
    if (!runs.length && !exists) return;
    if (!exists) tr._cow.delete(pathKey(path));   // gone (moved, deleted): written whole, though no run changed since the last write
    if (exists && !ours) await be.writeBytes(`${path}.${Date.now()}.bak`, await be.readBytes(path));
    const dirty = tr.runsDirty;
    if (seq === tr.runsSeq) tr.runsDirty = false;
    try { await writeRuns(tr, path, runs, { cow: true }); } catch (e) { if (seq === tr.runsSeq) tr.runsDirty ||= dirty; throw e; }
    if (seq === tr.runsSeq) { tr.runsFile = { path, ok: true }; for (const [id] of gone) if (!kept.some(([k]) => k === id)) tr._gone.delete(id); }
  });
}
