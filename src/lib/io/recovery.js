// The recent-files list (Recents, the Projects page). Pure decisions only.

// ---------- recent files ----------
// entry: { path, name, kind: 'project'|'video'|'funscript', openedAt (ms), pinned: bool, missing: bool }
export const RECENT_CAP = 20;
const key = (p) => String(p).replace(/\\/g, '/').toLowerCase();   // Windows: case-insensitive, slash-agnostic

/** Most recent first: pinned entries on top (their own recency order), then the rest. Pure; returns a new list. */
const order = (list) => [...list.filter((e) => e.pinned), ...list.filter((e) => !e.pinned)];

/** Add or touch an entry (dedupe by normalized path, keeps its pin). Cap applies to unpinned entries only. */
export function addRecent(list, entry, { cap = RECENT_CAP, now = Date.now() } = {}) {
  const prev = list.find((e) => key(e.path) === key(entry.path));
  const e = { kind: 'project', pinned: false, ...prev, name: String(entry.path).split(/[\\/]/).pop(), ...entry, openedAt: now, missing: false };
  const rest = list.filter((x) => key(x.path) !== key(entry.path)).sort((a, b) => b.openedAt - a.openedAt);
  const all = order([e, ...rest]);
  let unpinned = 0;
  return all.filter((x) => x.pinned || ++unpinned <= cap);
}
export const pinRecent = (list, path, pinned = true) => order(list.map((e) => (key(e.path) === key(path) ? { ...e, pinned } : e)));
export const removeRecent = (list, path) => list.filter((e) => key(e.path) !== key(path));
/** Mark entries whose path is not in `existing` (a Set/array of paths, or a predicate) as missing; never drops them. */
export function markMissing(list, existing) {
  const has = typeof existing === 'function' ? existing : ((s) => (p) => s.has(key(p)))(new Set([...existing].map(key)));
  return list.map((e) => ({ ...e, missing: !has(e.path) }));
}
