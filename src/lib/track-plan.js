// track-plan.js -- "Track every action": what to run per shot, read from the timeline (timeline/read.js). Pure.
// Why a shot is skipped is read.js shotSkip: a cutaway under an action -> skip (no run spans it, so the bridge fills it from the
// neighbors) unless it is a timing cutaway (tracked for its turn times); a cutaway with no action -> skip (muted); blank -> skip
// (held); an ending he picked (intro / idle / after / outro) -> skip (generated) unless exposed; a guessed intro / outro -> skip
// (it holds still) unless it is the only shot asked for; a guessed after -> tracked. Exposed (dick out, no act) -> a points
// tracker on the whole-frame grid, so the seeded penis / balls groups exist (sem_penis_scale is the throb signal); internal view
// -> SAM area (scenes-continue.js INTERNAL_TRACK) with the box drawn on that shot, else describe's shaft box, else it needs a
// box; any other shot -> the panel's tracker / params / ROI. The shots of one action run (read.js actionRuns) are ONE item: one
// row, its pieces tracked in `segments` (each a contiguous run of shots = one track request; the document cuts inside it still
// re-seed and normalize per shot, protocol.js trackCuts). Skipped shots and internal views between pieces are never inside a
// segment; an internal view's consecutive shots are an item of their own. A shot already linked to a live run, or wholly covered
// by a tracker run, is done unless `force`. The cameras of a shot are shotlist.js shotCamera.
import { roiOk } from './protocol.js';
import { INTERNAL_TRACK, shaftBox } from './scenes-continue.js';
import { linkFor } from './runs.js';
import { CAMERA_SIGNAL } from './runs-channel.js';
import { actionRuns, shotSkip, shotView, exposedIn, endingGuessed, restEnding } from '../features/timeline/read.js';
import { shotCamera } from '../features/timeline/shotlist.js';

// paw-x8we: no box is drawn on the video any more: a painted part's bounds are the box (tracking.svelte.js plan)
const ROI_ASK = { box: 'paint the part with Groups', points: 'paint the part with Groups', box_or_points: 'paint the part with Groups' };

/** paw-b4iv.5: the skipped items of a plan grouped by why, for the Tracking notice's chips (owner: a readable line, not
 *  "S1 (blank), S2 (intro), ... left out"): [{kind (the reason's first word: 'cutaway', 'blank' ...), why (the rest), shots:
 *  [{n (1-based shot number), at (ms: where to go)}]}] in the order the kinds first appear. */
export function leftOutGroups(items = []) {
  const out = [];
  for (const x of items) {
    if (x.action !== 'skip') continue;
    const [kind, ...rest] = String(x.reason || 'skipped').split(':'), why = rest.join(':').trim();
    let g = out.find((q) => q.kind === kind && q.why === why);
    if (!g) out.push((g = { kind, why, shots: [] }));
    for (const i of x.sceneIdx || []) g.shots.push({ n: i + 1, at: x.seekMs });
  }
  return out;
}
const GUESSED = 'a guess, holds still';
const HOW = { intro: 'click its intro word and pick None', outro: 'click its outro word and pick None', after: 'click its after word and pick None',
  idle: 'change its Idle action to the act', cutaway: 'right-click it, Cutaway › Not a cutaway' };
/** How to get the left-out shots tracked, the controls that do it, for the Tracking notice ('' = nothing to do: a blank holds). */
export function leftOutAdvice(groups = []) {
  const how = [...new Set(groups.map((g) => (g.why === GUESSED ? 'track it by itself' : HOW[g.kind])).filter(Boolean))];
  return how.length ? `To track one, ${how.join(', or ')}.` : '';
}
/** 'S3', 'S3–S4 + S6' for 0-based scene indices (sorted). */
export function scenesLabel(ix) {
  const out = [];
  for (let k = 0; k < ix.length; k++) {
    let j = k;
    while (j + 1 < ix.length && ix[j + 1] === ix[j] + 1) j++;
    out.push(j > k ? `S${ix[k] + 1}–S${ix[j] + 1}` : `S${ix[k] + 1}`);
    k = j;
  }
  return out.join(' + ');
}

/**
 * T: the timeline (read.js Timeline: its shots, marks, fx). Options: runs [{id, t0, t1, tag?}] (live tracker
 * runs / ghosts), links (tracking links), roi (the panel's pending or last ROI, roi.t_ms = where it was drawn),
 * trackerId / params (the panel's: the user's tracker, not an internal-view auto pick), trackers [{id, name, roi}],
 * range {t0, t1} (only the shots it touches, clipped; with no shots it is the one item), only (shot indices: just
 * those shots, a selection), force (re-track done shots), panelOnly (manual T: every piece takes the panel's tracker,
 * internal views too).
 * -> [{sceneIdx (shot indices), t0, t1, segments: [[t0, t1]], action: 'track'|'skip'|'needs-roi'|'done', tracker, roi, params,
 *  name, signal, cameras, reason, label, seekMs}] in time order. tracker '' = no tracker yet (needs-roi does not apply).
 */
export function planTracks(T = {}, o = {}) {
  const { runs = [], links = [], roi = null, trackerId = '', params = {}, trackers = [], range = null, force = false, panelOnly = false, grid = null } = o;
  const scenes = T.shots || [];
  const only = o.only ? new Set(o.only) : null;   // paw-k2u: a selection of shots: just those (the others are out of range)
  const internal = (i) => shotView(T, i) === 'internal', exposed = (i) => exposedIn(T, i, range?.t0, range?.t1);
  const tr = (id) => trackers.find((t) => t.id === id);
  const kindOf = (id) => tr(id)?.roi ?? 'none';
  const sam = !panelOnly && (!trackers.length || !!tr(INTERNAL_TRACK.tracker));   // no SAM installed: internal views take the panel's tracker
  // no box drawn and the tracker takes one: the whole-frame grid (the owner's "grid track everything"; the Grid button's
  // params), so a plan never stops for a box a grid would do. grid = {points} from settings 'tracking.gridPoints'.
  const gridBox = (k) => grid && (k === 'box' || k === 'box_or_points') ? { kind: 'box', x: 0, y: 0, w: 1, h: 1 } : null;
  const gridParams = (id) => ({ box_seed: 'grid', box_points: Math.min(4096, Math.max(4, Math.round(grid?.points) || 512)), ...(id === 'cotracker_points' ? { mode: 'offline' } : {}) });
  const panelItem = (base) => {
    const k = kindOf(trackerId), ok = k === 'none' || roiOk(k, roi), g = !ok && gridBox(k);
    if (trackerId && g) return { ...base, action: 'track', tracker: trackerId, roi: g, params: { ...params, ...gridParams(trackerId) }, name: '', grid: true,
      reason: ['whole-frame grid', base.reason].filter(Boolean).join(' · ') };
    return { ...base, action: !trackerId || ok ? 'track' : 'needs-roi', tracker: trackerId, roi: k === 'none' ? null : ok ? roi : null, params: { ...params }, name: '',
      reason: trackerId && !ok ? `${tr(trackerId)?.name || trackerId}: ${ROI_ASK[k] || 'paint the part with Groups'}` : base.reason || '' };
  };
  // exposed: the panel's tracker when it is a points tracker, else TAPNext++ (else the first one installed), on the whole frame (a box ROI:
  // the seeded groups need one); no points tracker that takes a box -> the panel's item
  const POINTS = /_points$/, pid = POINTS.test(trackerId) ? trackerId : (trackers.find((t) => t.id === 'tapnext_points') || trackers.find((t) => POINTS.test(t.id)))?.id;   // TAPNext++ first (paw-vdr4)
  const exposedItem = (base) => (!pid || kindOf(pid) === 'points' ? panelItem(base) : { ...base, action: 'track', tracker: pid, roi: { kind: 'box', x: 0, y: 0, w: 1, h: 1 },
    params: { ...(pid === trackerId ? params : {}), ...gridParams(pid) }, name: '', grid: true, reason: ['exposed: track for the throb (penis/balls scale)', base.reason].filter(Boolean).join(' · ') });
  if (!scenes.length) {
    if (!(range?.t1 > range?.t0)) return [];
    return [panelItem({ sceneIdx: [], t0: range.t0, t1: range.t1, segments: [[range.t0, range.t1]], signal: '', cameras: [], label: 'Whole range', seekMs: Math.round((range.t0 + range.t1) / 2) })];
  }
  const lo = (i) => Math.max(scenes[i].start_ms, range ? range.t0 : -Infinity), hi = (i) => Math.min(scenes[i].end_ms, range ? range.t1 : Infinity);
  const inRange = scenes.map((_, i) => hi(i) > lo(i) && (!only || only.has(i)));
  // a guessed intro / outro is mostly a title card: a Track over more shots leaves it holding still, T on it alone, or shots he picked one by one (only), is his word for it
  const many = !only && inRange.filter(Boolean).length > 1, guess = (i) => { const e = many && endingGuessed(T, i) && !exposed(i) && restEnding(T, i); return e ? `${e}: ${GUESSED}` : ''; };
  const why0 = scenes.map((_, i) => shotSkip(T, i, range?.t0, range?.t1) || guess(i)), off = (i) => !!why0[i], int = (i) => sam && internal(i);
  // groups: per action run, its shots tracked with the panel's tracker one group (across its skipped shots and internal views),
  // each stretch of consecutive internal views a group of its own
  const groups = [];
  for (const [a, z] of actionRuns(T)) {
    let main = null, iv = null;
    for (let i = a; i <= z; i++) {
      if (!inRange[i] || off(i)) iv = null;
      else if (int(i)) { if (!iv) groups.push((iv = [])); iv.push(i); }
      else { iv = null; if (!main) groups.push((main = [])); main.push(i); }
    }
  }
  const live = new Set(runs.map((r) => r.id));
  const doneBy = (i) => {
    const s = scenes[i], l = links[linkFor(links, s)];
    if (l && live.has(l.run)) return `linked to ${l.run}`;
    const r = runs.findLast((x) => !x.tag && x.t0 <= s.start_ms && x.t1 >= s.end_ms);   // a camera reference (tag) tracks no scene
    return r ? `covered by ${r.id}` : '';
  };
  const items = [];
  for (let i = 0; i < scenes.length; i++) {
    if (inRange[i] && off(i)) items.push({ sceneIdx: [i], t0: lo(i), t1: hi(i), segments: [], action: 'skip', tracker: '', roi: null, params: {}, name: '', signal: '', cameras: [],
      reason: why0[i], label: scenesLabel([i]), seekMs: Math.round((lo(i) + hi(i)) / 2) });
  }
  for (const g of groups) {
    const why = force ? [] : g.map(doneBy), todo = g.filter((_, k) => !why[k]);
    const segments = [];
    for (const i of todo) { const last = segments[segments.length - 1]; if (last && last.end === i - 1) { last.end = i; last.t1 = hi(i); } else segments.push({ end: i, t0: lo(i), t1: hi(i) }); }
    const cams = todo.map((i) => shotCamera(scenes[i])).filter(Boolean);
    const signal = [...new Set(cams.map((c) => CAMERA_SIGNAL[c]).filter(Boolean))].join(', ');
    const gaps = []; for (let i = g[0] + 1; i < g[g.length - 1]; i++) if (!g.includes(i)) gaps.push(i);
    const across = gaps.length ? `continues across ${gaps.map((i) => `S${i + 1} (${off(i) ? why0[i].split(':')[0] : int(i) ? 'internal' : 'own row'})`).join(', ')}` : '';
    const partly = why.some(Boolean) && todo.length ? `${scenesLabel(g.filter((_, k) => why[k]))} already done` : '';
    const first = todo[0] ?? g[0];
    const base = { sceneIdx: g, t0: lo(g[0]), t1: hi(g[g.length - 1]), segments: segments.map((x) => [x.t0, x.t1]), signal, cameras: cams, label: scenesLabel(g),
      seekMs: Math.round((lo(first) + hi(first)) / 2), reason: [across, partly].filter(Boolean).join(' · ') };
    if (!todo.length) { items.push({ ...base, action: 'done', tracker: '', roi: null, params: {}, name: '', reason: why[0] + (g.length > 1 ? ` (+${g.length - 1})` : '') }); continue; }
    if (!int(g[0])) { items.push(todo.every(exposed) ? exposedItem(base) : panelItem(base)); continue; }
    // internal view: SAM area; the box drawn on one of its scenes, else describe's shaft box, else ask for one
    const drawn = roi?.kind === 'box' && roi.t_ms != null && g.some((i) => roi.t_ms >= scenes[i].start_ms && roi.t_ms < scenes[i].end_ms) ? roi : null;
    const box = drawn || g.map((i) => shaftBox(scenes[i].describe)).find(Boolean) || null, k = kindOf(INTERNAL_TRACK.tracker);
    const ok = k === 'none' || roiOk(k, box);
    if (!ok && trackerId && gridBox(kindOf(trackerId))) {   // no box for SAM: the grid with the panel's tracker (paint the inserted part for SAM area)
      items.push({ ...base, action: 'track', tracker: trackerId, roi: gridBox(kindOf(trackerId)), params: { ...params, ...gridParams(trackerId) }, name: '', grid: true,
        reason: ['X-ray view, nothing painted: whole-frame grid (paint the inserted part for SAM area)', base.reason].filter(Boolean).join(' · ') });
      continue;
    }
    items.push({ ...base, action: ok ? 'track' : 'needs-roi', tracker: INTERNAL_TRACK.tracker, roi: ok && k !== 'none' ? box : null, params: { ...INTERNAL_TRACK.params }, name: INTERNAL_TRACK.label,
      reason: [ok ? `X-ray view: ${INTERNAL_TRACK.label}, ${drawn ? 'the bounds of the painted part' : 'the bounds Describe found'}` : 'X-ray view: paint the inserted part with Groups', base.reason].filter(Boolean).join(' · ') });
  }
  // a box drawn on an internal view is for the inserted part, not for the scenes around it
  if (sam && roi?.t_ms != null) {
    const at = scenes.findIndex((s) => roi.t_ms >= s.start_ms && roi.t_ms < s.end_ms);
    if (at >= 0 && internal(at)) for (const it of items) if (it.tracker === trackerId && it.action === 'track' && it.roi === roi && kindOf(trackerId) !== 'none') {
      const g = gridBox(kindOf(trackerId));
      Object.assign(it, g ? { roi: g, params: { ...it.params, ...gridParams(trackerId) }, grid: true, reason: 'whole-frame grid (the part is painted on an X-ray view)' }
        : { action: 'needs-roi', roi: null, reason: `${tr(trackerId)?.name || trackerId}: ${ROI_ASK[kindOf(trackerId)]} (the part is painted on an X-ray view)` });
    }
  }
  return items.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
}

/** '12 to track · 3 skipped · 2 need paint · 4 done' (zero counts left out; '' for an empty plan). */
export function planSummary(plan = []) {
  const n = (a) => plan.filter((x) => x.action === a).length, parts = [];
  const t = n('track'), s = n('skip'), r = n('needs-roi'), d = n('done');
  if (t) parts.push(`${t} to track`);
  if (s) parts.push(`${s} skipped`);
  if (r) parts.push(`${r} need${r === 1 ? 's' : ''} paint`);
  if (d) parts.push(`${d} done`);
  return parts.join(' · ');
}
