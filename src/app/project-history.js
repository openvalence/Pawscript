// project-history.js -- what a continuous project keeps beside its .pawproj (paw-up1r stage 1): the undo history and the
// automatic checkpoints, in `<stem>.pawhistory/` (undo.json, index.json, <id>.pawproj). Pure: project.svelte.js does the IO
// (test/app-continuous.test.mjs).
//
//   index.json  {v: 1, checkpoints: [{id, at (ms), label, auto, keep?, key}]}   newest last; <id>.pawproj = the document then
//               (the .pawproj text: no run frames, those stay in the .pawruns). Stage 2's history list reads this.
//   undo.json   {v: 1, build, projectSha, index, entries}   the undo stack, newest first, each value stored as the slice that
//               differs from the next newer state (history.js patchCost's prefix / suffix), so a one-point edit on a long script
//               is a few actions. Only loaded when projectSha is the sha256 of the .pawproj it was written with, and `build` is
//               this build (paw-0tas: another build may hold a field in another shape, which an undo would write back).

//   stage 2: an entry also has kind ('auto' | 'commit' | 'publish'; older entries: auto), note? (the owner's words), version?
//               (publish), scope? (history-diff.js: the shot / scene all its changes fall in), changes ([{scope, lines}] since
//               the entry before it; a commit: since the last commit) and sum ({pts, runs, shots}). Commits and publishes
//               are never pruned (auto: false). paw-4onkx: a commit may have status ('wip' | 'draft' | 'final', statusOf). The entry's <id>.pawproj holds the whole document even when scoped.

import { patchCost } from './history.js';
import { APP_VERSION, APP_BUILD, actionsHash } from '../lib/provenance.js';

/** paw-vm6e: the age at which another window's lock.json (in the history folder) counts as left by a crash. */
export const LOCK_STALE_MS = 90_000;
/** Who writes a lock, from the backend: {app: the app data folder, pc: this PC (null: a shell that does not say)}. The folder alone
 *  reads the same on two PCs with one Windows user name. */
export async function lockOwner(be) {
  const p = await Promise.resolve(be.appPaths?.()).catch(() => null);
  return { app: p?.data_dir || null, pc: p?.pc || null };
}
/** The locks this process holds now (their ids): one left by a crash is never among them. */
export const liveLocks = new Set();
/** The lock another live window holds in lock.json `file`, or null: none, unreadable, stale, this project's own (id), or left by this
 *  same app on this PC (one process per app, so it is a run that crashed or was killed). One this process holds is live: the same
 *  project by another path, such as a mapped drive. */
export async function lockHeld(be, file, { app = null, pc = null, id = null } = {}) {
  try {
    const j = JSON.parse(await be.readText(file));
    const crashed = app && j.app === app && (j.pc || null) === pc && !liveLocks.has(j.id);
    return j?.id && j.id !== id && !crashed && Date.now() - (+j.at || 0) < LOCK_STALE_MS ? j : null;
  } catch { return null; }
}
export const historyDir = (projectPath) => String(projectPath).replace(/\.pawproj$/i, '') + '.pawhistory';
/** An index entry's kind (entries written before stage 2 have none). */
/** paw-vhcd: an entry's name without the `Before going back to “…”` (or `Go back to` / `Back to`) that earlier restores
 *  wrapped round it, so going back to such an entry never nests them. */
export function bareName(s) {
  let x = String(s ?? '');
  for (let m; (m = /^(?:Before going back to|Go back to|Back to) “([\s\S]*)”$/.exec(x));) x = m[1];
  return x;
}
/** paw-4onkx: a commit's status, picked in the commit dialog: 'wip' | 'draft' | 'final' (an entry with none has no key). */
export const STATUSES = [['wip', 'WIP'], ['draft', 'Draft'], ['final', 'Final']];
/** A project's status: the one of its newest entry that has one (list: index.json's, oldest first), else null. */
export const statusOf = (list = []) => [...(list || [])].sort((a, b) => (a?.at || 0) - (b?.at || 0)).reverse().find((c) => STATUSES.some(([k]) => k === c?.status))?.status ?? null;
/** The note of a project's newest commit that has one (list: index.json's), '' for none: what the project page's card says of where it stands. */
export const noteOf = (list = []) => [...(list || [])].sort((a, b) => (b?.at || 0) - (a?.at || 0)).find((c) => c?.kind === 'commit' && String(c.note ?? '').trim())?.note.trim() ?? '';
export const kindOf =(c) => c?.kind || (c?.auto === false ? 'commit' : 'auto');
/** Nothing to commit (p: project.pendingChanges()): nothing changed since a commit or publish. Since an automatic entry it is the first commit. */
export const nothingNew = (p) => !!(p?.empty && p.since && kindOf(p.since) !== 'auto');
/** What a publish writes, as one key: the final axes' actions, the stroke file's bookmarks and (paw-4onkx) the project's details,
 *  which go into each file's metadata. The empty list was the chapters (gone 2026-12-14): kept, so a key stored before then
 *  still matches; no details, no part for them, for the same reason. */
export const publishKey = (axes = {}, bookmarks = [], details = null) =>
  Object.keys(axes).filter((k) => axes[k]?.length).sort().map((k) => `${k}:${actionsHash(axes[k])}`).join(',') + '|' + contentKey(JSON.stringify([[], bookmarks || []])) + (details ? '|' + contentKey(JSON.stringify(details)) : '');

/** paw-0tas: the build an undo.json belongs to (version + commit). */
export const UNDO_BUILD = `${APP_VERSION}+${APP_BUILD.commit}`;
/** undo.json's text around `entries` (the exportHistory json). */
export const undoText = (projectSha, entries, build = UNDO_BUILD) => `{"v":1,"build":${JSON.stringify(build)},"projectSha":${JSON.stringify(projectSha || '')},"entries":${entries}}`;
/** Is this parsed undo.json the stack of this very file, written by this build? Anything else starts an empty stack. */
export const undoUsable = (u, sha, build = UNDO_BUILD) => u?.v === 1 && !!sha && u.projectSha === sha && u.build === build;

/** A checkpoint's identity: the text without its save / create stamps (FNV-1a), so an unchanged document makes none. */
export function contentKey(text) {
  const s = String(text).replace(/^\s*"(savedAt|createdAt)": "[^"]*",?\n/gm, '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0') + ':' + s.length;
}

/** Which checkpoints stay: every kept (keep: true) or manual one; of the automatic ones the newest `recent`, then the newest
 *  of each calendar day. -> {keep, drop}, both newest first. */
export function pruneCheckpoints(list = [], { recent = 20 } = {}) {
  const keep = [], drop = [], days = new Set();
  let n = 0;
  for (const c of [...list].sort((a, b) => b.at - a.at)) {
    if (c.keep || !c.auto) { keep.push(c); continue; }
    const day = new Date(c.at).toDateString();
    (n++ < recent || !days.has(day) ? keep : drop).push(c);
    days.add(day);
  }
  return { keep, drop };
}

// ---------- undo history ----------
/** The most undo.json may hold, in characters of JSON (older entries are dropped first; an entry bigger than this alone is not kept). */
export const UNDO_BYTES = 4_000_000;
const NONE = { u: 1 };   // undefined (an axis that did not exist) in JSON
const enc = (v) => (v === undefined ? NONE : v);
const dec = (v) => (v && typeof v === 'object' && !Array.isArray(v) && v.u === 1 && Object.keys(v).length === 1 ? undefined : v);
const selOut = (s) => (s ? { axis: s.selection?.axis, ats: [...(s.selection?.ats || [])], active: s.activeAxis } : null);
const selIn = (s) => (s ? { selection: { axis: s.axis, ats: new Set(s.ats || []) }, activeAxis: s.active } : null);

// per patch, its own part of the file (the slice of `before` that differs from `after`), kept while the patch holds the same values
const memo = new WeakMap();
function partOf(p) {
  let m = memo.get(p);
  if (m && m.b === p.before && m.a === p.after) return m;
  const b = p.before, a = p.after;
  if (Array.isArray(b) && Array.isArray(a)) {
    const n = Math.min(a.length, b.length);
    let pre = 0, suf = 0;
    while (pre < n && a[pre] === b[pre]) pre++;
    while (suf < n - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
    const mid = b.slice(pre, b.length - suf);
    m = { b, a, json: JSON.stringify({ p: p.path, d: [pre, suf, a.length, mid] }), cost: mid.length + 1 };
  } else m = { b, a, json: JSON.stringify({ p: p.path, v: enc(b) }), cost: Array.isArray(b) ? b.length + 1 : 1 };
  memo.set(p, m);
  return m;
}

/** Undoable values never written to undo.json: paw-oqwb3 doc.runAdds (the adds in effect: a run's add cannot be taken back after a
 *  reload, its tracked data is in the saved runs; the slice would not fit the reloaded `[]` and cut the history there). */
const UNSAVED = new Set(['runAdds', 'runEdits']);   // runEdits: the run edits in effect: written only with what each changed (paw-ors0y, editIn), a Remove and an edit of a run that is gone not at all
/** The run edit a runEdits patch put in, when what it changed can be written (edits: Map key -> payload): its key, else null. */
const editIn = (p, edits) => { const k = p.path === 'runEdits' && p.after?.length === (p.before?.length || 0) + 1 ? p.after.at(-1) : null; return k && edits?.has(k) ? k : null; };
/** What a Remove of a run leaves once its runEdits patch is out: ranges lost. Its run waited in memory, so after a reload the step
 *  would bring back ranges of nothing: not written either. */
const onlyLost = (p) => p.path === 'runRanges' && p.after?.length < p.before?.length && p.after.every((r) => p.before.includes(r));
/** paw-nh8yc: a step that would bring back ranges of a run that is not in the runs file any more (a re-track replaced it): after a
 *  reload Ctrl+Z over it left the stretch silent. Not written. */
const lostRun = (p, gone) => p.path === 'runRanges' && !!gone && (p.before || []).some((r) => gone(r.run));
/** The ids of a list whose every item has one, in its order; else null. */
const idsOf = (l) => (Array.isArray(l) && l.length && l.every((x) => x && typeof x === 'object' && x.id != null) ? l.map((x) => x.id) : null);
/** `list` in the order of `ids` (itself when it is in it: the next write knows it as the document's), null when it does not hold exactly those. */
function inOrder(list, ids) {
  if (ids.length === list.length && ids.every((i, k) => list[k]?.id === i)) return list;
  const by = new Map(list.map((x) => [x?.id, x]));
  return by.size === list.length && ids.length === list.length && ids.every((i) => by.has(i)) ? ids.map((i) => by.get(i)) : null;
}

/**
 * The applied part of a History (history.js) as the text of undo.json's `entries` (newest first), bounded to about `budget`
 * stored elements (older entries are dropped first). `now`: doc.read() at the time of writing. The redo branch is not kept.
 * edits: Map run edit key -> what it changed (tracking savedEdits), written beside its step.
 * gone: (run id) => is it out of the runs a reload brings (tracking runGone).
 * gone: (run id) => is it out of the runs a reload brings (tracking runGone).
 * A slice says positions, and a list may come back from the file in another order (the modifiers are sorted by time on open): the
 * newest slice of a list of items with ids has `o`, their order now.
 * -> {json, kept}
 */
export function exportHistory(h, now, { budget = 100_000, bytes = UNDO_BYTES, edits = null, gone = null } = {}) {
  const ref = { ...now }, parts = [], ordered = new Set();
  let cost = 0, kept = 0, size = 0;
  for (let i = h.index - 1; i >= 0; i--) {
    const e = h.entries[i], ps = [], pats = e.patches.filter((p) => !UNSAVED.has(p.path)), runEdits = e.patches.map((p) => editIn(p, edits)).filter(Boolean);
    if ((!pats.length && !runEdits.length) || (!runEdits.length && pats.length < e.patches.length && pats.every(onlyLost)) || pats.some((p) => lostRun(p, gone))) continue;
    let c = 0;
    for (const p of pats) {
      const m = partOf(p);
      // a value changed outside the history between this entry and the next newer state: its own `after` goes with it
      if (ref[p.path] !== p.after) { const full = JSON.parse(m.json); full.a = enc(p.after); ps.push(JSON.stringify(full)); c += Array.isArray(p.after) ? p.after.length : 1; }
      else {
        const o = !ordered.has(p.path) && Array.isArray(p.before) && idsOf(p.after);
        ps.push(o ? `${m.json.slice(0, -1)},"o":${JSON.stringify(o)}}` : m.json);
      }
      ordered.add(p.path);
      c += m.cost;
    }
    for (const k of runEdits) ps.push(JSON.stringify({ p: 'runEdits', e: [k, edits.get(k)] }));
    const sb = selOut(e.selBefore), sa = selOut(e.selAfter);
    c += (sb?.ats.length || 0) + (sa?.ats.length || 0);
    // also bounded in BYTES: one element can be megabytes (a scene with its painted masks): 40 paint strokes made a 250 MB
    // undo.json, rebuilt and written about every second, and the page ran out of memory (the owner, 2026-11-18)
    const len = ps.reduce((n, x) => n + x.length, 0);
    if ((kept && cost + c > budget) || size + len > bytes) break;
    size += len;
    for (const p of pats) ref[p.path] = p.before;
    parts.push(`{"label":${JSON.stringify(e.label)},"time":${e.time},"coalesce":${!!e.coalesce},"sb":${JSON.stringify(sb)},"sa":${JSON.stringify(sa)},"ps":[${ps.join(',')}]}`);
    cost += c; kept++;
  }
  return { json: '[' + parts.join(',') + ']', kept };
}

/**
 * Rebuilds the undo stack from undo.json's entries onto `h` (a fresh History over the loaded document): every entry's `after`
 * is the next newer state (the document itself for the newest), its `before` that with the stored slice put back. Stops at
 * the first entry that does not fit (a value of another length or with other items than written, or a list of items with ids and
 * no order `o`, an older undo.json's: its positions may name other items), keeping the newer ones. `now`: doc.read(). edits (a Map): the run edits read go in it, key -> what each changed; the document then has
 * them all in effect (the caller sets doc.runEdits to its keys). -> entries restored
 */
export function importHistory(h, entries, now, edits = null) {
  const list = Array.isArray(entries) ? entries : [], eds = edits ? list.flatMap((e) => (Array.isArray(e?.ps) ? e.ps : []).filter((p) => p?.p === 'runEdits' && Array.isArray(p.e)).map((p) => p.e)) : [];
  for (const [k, x] of eds.reverse()) edits.set(k, x);   // oldest first
  const cur = { ...now, ...(eds.length ? { runEdits: [...edits.keys()] } : {}) }, out = [], placed = new Set();
  for (const e of list) {
    const patches = [];
    let ok = !!e && Array.isArray(e.ps);
    for (const p of ok ? e.ps : []) {
      if (p.p === 'runEdits' && Array.isArray(p.e) && edits) { patches.push({ path: 'runEdits', before: cur.runEdits.filter((k) => k !== p.e[0]), after: cur.runEdits }); continue; }
      if (UNSAVED.has(p.p)) continue;   // an older undo.json's
      let after = 'a' in p ? dec(p.a) : cur[p.p], before;
      if (p.d && !('a' in p) && !placed.has(p.p) && (p.o || idsOf(after))) after = Array.isArray(p.o) && Array.isArray(after) ? inOrder(after, p.o) : null;
      placed.add(p.p);
      if (p.d) {
        const [pre, suf, n, mid] = p.d;
        if (!Array.isArray(after) || after.length !== n || !Array.isArray(mid)) { ok = false; break; }
        before = [...after.slice(0, pre), ...mid, ...after.slice(after.length - suf)];
      } else before = dec(p.v);
      patches.push({ path: p.p, before, after });
    }
    if (!ok) break;
    if (!patches.length) continue;
    for (const q of patches) cur[q.path] = q.before;
    out.unshift({ label: String(e.label ?? ''), time: +e.time || 0, coalesce: !!e.coalesce, patches, selBefore: selIn(e.sb), selAfter: selIn(e.sa) });
  }
  h.reset();
  for (const e of out) {
    const size = e.patches.reduce((s, p) => s + patchCost(p.before, p.after), 0);
    h.entries.push({ id: ++h.seq, ...e, size });
    h.total += size;
  }
  h.index = h.entries.length;
  h.last = '';
  h.markSaved();
  return out.length;
}
