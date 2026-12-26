// home.js -- the project page's model (paw-xn04), pure so node can test it (test/app-home.test.mjs).
//
// Recents live where they always did (settings 'recent', lib/io recovery.js addRecent). An entry may now also carry
// `video` (a project's video), `summary` (summarize(): how far along it is, refreshed on open / save / autosave) and
// `thumb` / `thumbKey` / `thumbMs` (a JPEG in <data_dir>/thumbs, project.svelte.js). Unsaved work comes from the autosave
// folders themselves (backend.autosaveList, unsaved_work), so it is listed as long as its autosave exists: until it is
// saved or explicitly discarded, whatever the recents list says.

import { actionRuns } from '../features/timeline/read.js';

export const pathKey = (p) => String(p).replace(/\\/g, '/').toLowerCase();
const fileName = (p) => String(p).split(/[\\/]/).pop();
/** A project's details as a card shows them: title, creator, performers, tags (never the description), only those that hold something; null when none does. */
export const slimDetails = (d) => { const o = Object.fromEntries(['title', 'creator', 'performers', 'tags'].filter((k) => d?.[k]?.length).map((k) => [k, d[k]])); return Object.keys(o).length ? o : null; };
/** A card's name, the one place it is made: the project's title (summary.details), else the video's (or file's) name without its extension. */
export const cardName = (summary, from) => summary?.details?.title || fileName(from).replace(/\.[A-Za-z0-9]{1,5}$/, '');
const isLink = (l) => l && Number.isFinite(l.t0) && Number.isFinite(l.t1);

/** Shots of a document (doc.shots, pawproj v5). */
const shotsOf = (d) => (Array.isArray(d?.shots) ? d.shots.filter((s) => Number.isFinite(s?.start_ms) && Number.isFinite(s?.end_ms)) : []);
/** paw-iz68p: a shot is tracked when runs play over most of it (d.runRanges; a bake keeps them). A project before ranges: when its
 *  scene links (tracking block `links`) do. -> (shot) => bool */
const trackedBy = (d, links) => {
  const on = d?.runRanges?.filter((r) => !(r.layer | 0)) ?? ((links ?? d?.project?.extra?.links)?.scenes || []).filter(isLink);
  return (s) => on.reduce((n, l) => n + Math.max(0, Math.min(l.t1, s.end_ms) - Math.max(l.t0, s.start_ms)), 0) > (s.end_ms - s.start_ms) / 2;
};

/** The strip on a card (paw-ikaqq): the script's mean speed in PACE_N equal parts of the video, 0..PACE_TOP pos/s on every card, one base-36
 *  digit a part, so it is kept with the summary. PACE_TOP: 98 of 100 parts of 174 hand-made scripts are slower. '': nothing moves. */
export const PACE_N = 96, PACE_TOP = 500;
export function paceOf(points, durationMs) {
  const s = (Array.isArray(points) ? points : []).filter((p) => Number.isFinite(p?.at) && Number.isFinite(p?.pos)), D = durationMs > 0 ? durationMs : s.at(-1)?.at;
  if (!(D > 0)) return '';
  const w = D / PACE_N, way = new Float64Array(PACE_N);   // pos traveled in each part
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1].at, b = s[i].at, v = Math.abs(s[i].pos - s[i - 1].pos) / (b - a);
    if (!(b > a) || !v) continue;
    for (let k = Math.max(0, Math.floor(a / w)); k < PACE_N && k * w < b; k++) way[k] += v * Math.max(0, Math.min(b, (k + 1) * w) - Math.max(a, k * w));
  }
  const out = Array.from(way, (d) => Math.round(35 * Math.min(1, (d * 1000) / w / PACE_TOP)).toString(36)).join('');
  return /[^0]/.test(out) ? out : '';
}
/** paceOf's digits as 0..1. */
export const paceRead = (s) => Array.from(s || '', (c) => parseInt(c, 36) / 35);
/** The strip's cells (card-pace.js): a column as high as the speed, thinning toward its top. */
export function paceCov(x, y, w, h, v) {
  const s = v[Math.min(v.length - 1, Math.floor((x / w) * v.length))] || 0, u = 1 - y / h;
  return Math.max(0, Math.min(1, ((s - u) * h) / 2 + 0.5)) * (1 - 0.55 * Math.min(1, u / (s || 1)));
}

/**
 * How far along a document is: {durationMs, scenes, shots, tracked, points, coverage (0..1 of the busy time, null when
 * unknown), axes: [axis ids with points], pace? (paceOf, when the stroke moves)}. d: {shots, marks, axes, media, runRanges, project} (an appDocFrom of a snapshot, or the
 * open doc's fields); links: the `links` block ({v, scenes: [...]}) when the caller has it, else d.project.extra.links.
 * Scenes = the action runs (read.js: touching shots under one base mark). Busy time = the shots that are not cutaways (no
 * shots: the whole video); covered = within it, the time between stroke points less than 2 s apart.
 */
export function summarize(d, { links = null } = {}) {
  const shots = shotsOf(d);
  const axes = Object.entries(d?.axes || {}).filter(([, s]) => s?.length).map(([a]) => a);
  const stroke = d?.axes?.stroke || [], durationMs = d?.media?.durationMs || 0;
  const busy = shots.length ? shots.filter((s) => !s.cutaway).map((s) => [s.start_ms, s.end_ms]) : durationMs ? [[0, durationMs]] : [];
  const total = busy.reduce((n, [a, b]) => n + Math.max(0, b - a), 0);
  let covered = 0;
  // paw-juql: the shots are sorted and do not overlap (their ends rise), so a gap meets only the shots from the first one ending
  // after it: a binary search, not every shot for every point (13,000 points x 400 shots: ~30 ms of every autosave)
  const rising = busy.every((x, k) => !k || x[0] >= busy[k - 1][1]);
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1].at, b = stroke[i].at;
    if (b - a >= 2000) continue;
    let k = 0;
    if (rising) for (let hi = busy.length; k < hi;) { const m = (k + hi) >> 1; if (busy[m][1] <= a) k = m + 1; else hi = m; }
    for (; k < busy.length && (!rising || busy[k][0] < b); k++) covered += Math.max(0, Math.min(b, busy[k][1]) - Math.max(a, busy[k][0]));
  }
  const details = slimDetails(d?.project?.extra?.details), pace = paceOf(stroke, durationMs);
  return {
    ...(details ? { details } : {}), ...(pace ? { pace } : {}),
    durationMs, scenes: shots.length ? actionRuns({ shots, marks: Array.isArray(d?.marks) ? d.marks : [], dur: durationMs }).length : 0, shots: shots.length, tracked: shots.filter(trackedBy(d, links)).length,
    points: Object.values(d?.axes || {}).reduce((n, s) => n + (s?.length || 0), 0), coverage: total ? Math.min(1, covered / total) : null, axes,
  };
}

/** The frame a card shows (ms): the middle of the first tracked shot, else of the first shot with stroke points, else
 *  10 % in (never the first, often black, frame). */
export function thumbTime(d, { links = null, durationMs = 0 } = {}) {
  const shots = shotsOf(d), stroke = d?.axes?.stroke || [];
  const s = shots.find(trackedBy(d, links)) || shots.find((x) => stroke.some((p) => p.at >= x.start_ms && p.at < x.end_ms));
  if (s) return Math.round((s.start_ms + s.end_ms) / 2);
  const D = durationMs || d?.media?.durationMs || 0;
  return D ? Math.round(D * 0.1) : 1000;
}

/** Cache key of a card's thumbnail: the project (or video) path + the video's size and mtime, so a replaced video gets a new one. */
export function thumbKey(path, stat) {
  const s = `${pathKey(path)}|${stat?.size ?? ''}|${stat?.mtime_ms ?? ''}`;
  let h = 0x811c9dc5, g = 0x01000193;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 16777619); g = Math.imul(g ^ s.charCodeAt(i), 2246822519); }
  return (h >>> 0).toString(16).padStart(8, '0') + (g >>> 0).toString(16).padStart(8, '0');
}

/** The stills on the disk by their key: entries of <data_dir>/thumbs ('<thumbKey>-<ms>.jpg'), the newest when a key has two. -> Map(key -> path) */
export function stillsOf(entries) {
  const out = new Map();
  for (const e of [...(entries || [])].sort((a, b) => (a.mtime_ms || 0) - (b.mtime_ms || 0))) {
    const m = !e.is_dir && /^([0-9a-f]{16})-\d+\.jpg$/.exec(e.name);
    if (m) out.set(m[1], e.path);
  }
  return out;
}

/**
 * The cards, most recent first (pinned on top). recent: settings 'recent' entries; autosaves: the unsaved autosave
 * candidates, each {id, project_path, base (the video / funscript an untitled one belongs to), title, updated_ms,
 * summary?, video?}. A video entry that a project card already shows is folded into it unless it has unsaved work
 * of its own. Every unsaved autosave is a card: matched to its entry (project path, else base) or on its own.
 * -> [{key, path, kind: 'project' | 'video' | 'funscript' | 'unsaved', name, video, openedAt, pinned, missing, summary,
 *      thumb, thumbKey, autosave: candidate | null, unsaved: bool (no saved project: 'not saved yet')}]
 */
export function homeCards(recent = [], autosaves = []) {
  const K = pathKey, used = new Set(), out = [];
  const projVideos = new Set(recent.filter((e) => e.kind === 'project' && e.video).map((e) => K(e.video)));
  const mine = (e) => (c) => !used.has(c.id) && (e.kind === 'project' ? !!c.project_path && K(c.project_path) === K(e.path) : !c.project_path && !!c.base && K(c.base) === K(e.path));
  for (const e of recent) {
    if (!e || typeof e.path !== 'string') continue;
    const a = autosaves.find(mine(e)) || null;
    if (e.kind !== 'project' && projVideos.has(K(e.path)) && !a) continue;
    if (a) used.add(a.id);
    const video = e.kind === 'project' ? e.video || a?.video || null : e.kind === 'video' ? e.path : null;
    out.push({ ...e, key: K(e.path), name: cardName(e.summary || a?.summary, video || e.path), video, autosave: a, unsaved: e.kind !== 'project' && !!a,
      summary: e.summary || a?.summary || null, openedAt: Math.max(e.openedAt || 0, a?.updated_ms || 0) });
  }
  for (const a of autosaves) {
    if (used.has(a.id)) continue;
    const path = a.project_path || a.base || null, video = a.video || (a.base && !/\.funscript$/i.test(a.base) ? a.base : null);
    out.push({ key: 'autosave:' + a.id, path, kind: a.project_path ? 'project' : 'unsaved', name: cardName(a.summary, video || path || a.title || 'Untitled'), video,
      openedAt: a.updated_ms || 0, pinned: false, missing: false, summary: a.summary || null, autosave: a, unsaved: !a.project_path });
  }
  return out.sort((x, y) => (!!y.pinned - !!x.pinned) || y.openedAt - x.openedAt);
}

/** The state line of a card, as short phrases: ['8 / 30 shots tracked', '1,204 points', '64 % covered', 'stroke + roll']. */
export function stateLine(s) {
  if (!s) return [];
  const n = (v) => v.toLocaleString('en-US'), pl = (v, w) => `${n(v)} ${w}${v === 1 ? '' : 's'}`, out = [];
  if (s.shots) out.push(`${s.tracked} / ${s.shots} shots tracked`);
  out.push(s.points ? pl(s.points, 'point') : 'no points yet');
  if (s.points && s.coverage != null) out.push(`${Math.round(s.coverage * 100)} % covered`);
  if (s.axes?.length) out.push(s.axes.length === 1 ? `${s.axes[0]} only` : s.axes.join(' + '));
  return out;
}

/** paw-4onkx: what a card does with an event: a click selects it, a double-click or Enter opens it. -> 'select' | 'open' | null */
export const cardEvent = (e) => (e.type === 'dblclick' || (e.type === 'keydown' && e.key === 'Enter') ? 'open' : e.type === 'click' ? 'select' : null);

/** '3 min ago', '5 h ago', 'yesterday', '12 days ago', or a date. */
export function ago(ms, now = Date.now()) {
  const m = Math.round((now - ms) / 60000);
  if (!ms) return '';
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  if (m < 2880) return 'yesterday';
  if (m < 60 * 24 * 60) return `${Math.round(m / 1440)} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
/** A folder shortened for a card: its last two parts with the drive ('W:\…\Videos\set'), written the way the path is. */
export function shortDir(p) {
  p = String(p || '');
  const sep = p.includes('\\') ? '\\' : '/', top = p.startsWith('/') ? '/' : '', parts = p.split(/[\\/]/).slice(0, -1).filter(Boolean);
  return top + (parts.length <= 3 ? parts : [parts[0], '…', ...parts.slice(-2)]).join(sep);
}
export { fmtDuration } from '../lib/time-format.js';   // a video's length (paw-p8o2: one form per kind)
