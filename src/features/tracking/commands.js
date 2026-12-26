// Tracking commands (menu: Track). `when` predicates only peek at an existing store (never create one).
import { trackingFor, peekTracking } from './tracking.svelte.js';
import { tl } from '../timeline/state.svelte.js';
import { trackSpan } from '../timeline/selection.js';
import { groupsFor as groupsOf, peekGroups as peekGroupsOf } from './groups.svelte.js';
import { isSuggested, partLabel, splitName, isUnassigned, unassignedIn, canDepth, isDepth, canShaft, isShaft } from './groups.js';
import { nextLabelMode, LABEL_MODE_NAMES } from './group-labels.js';
import { modTrackKey, trackMod } from './mod-track.js';
import { REACTS } from '../timeline/mods-tracked.js';
import { ownJob } from './jobs-store.js';
import { deriveCommand, addLanesCommand, flipAxisCommand, hasAxesGhosts } from './axes-derive.js';   // paw-2pcf
import { shaftNames } from '../../lib/shaft.js';
import { pickOrder } from './roi-part.js';
import { guard, whyOf, fillKeys } from '../../app/commands.js';
import { playheadFrameStart } from '../../lib/lane.js';
import { nextHatch } from '../timeline/low-confidence.js';   // paw-s9kq
import { isFlowRun, wholeFrame } from './track-store.svelte.js';

const T = trackingFor, P = peekTracking;
/** What the next-low-confidence command goes through: the hatches and the shots that may be upside down (paw-7v261), in time order. */
const unsureOf = (tr) => [...(tr?.lowConf || []), ...(tr?.wayDoubts || [])].sort((x, y) => x.t0 - y.t0);
/** Why there is nothing to go to: no Flow run, one that marks nothing (the picture model gives no confidence), or none left. */
const sureWhy = (tr) => { const f = (tr?.runs || []).filter((r) => isFlowRun(tr, r.id)); return !f.length ? 'No low-confidence stretch: run Flow track first' : f.some((r) => r.confidence?.t?.length) ? 'No low-confidence stretch left' : 'This Flow track does not mark low-confidence stretches'; };
const track = guard((app) => app.mode === 'track', 'Only in the Track tab');
// paw-714j: while the image-labeling workspace is open its Groups keys paint on ITS tool (app.labeling.app), not the project's
const lab = (app) => (app.labeling?.on ? app.labeling.app : app);
const groupsFor = (app) => groupsOf(lab(app)), peekGroups = (app) => peekGroupsOf(lab(app));
const groupsOn = guard((app) => !!peekGroups(app)?.on && (app.mode === 'track' || !!app.labeling?.on), 'Open the Groups tool first');
/** paw-c1m1: which part the per-part commands act on (GroupsOverlay sets row while a list row is hovered). */
export const groupTarget = { row: -1 };
function target(app, args) {
  const G = peekGroups(app);
  if (!G?.on || !G.onFrame) return null;
  const k = args?.k ?? (G.picker ? G.picker.k : groupTarget.row >= 0 ? groupTarget.row : G.hoverK >= 0 ? G.hoverK : G.active), g = G.groups[k];
  return g ? { G, k, g } : null;
}
const partWhy = (app, ok, no) => { const w = whyOf(app, groupsOn); if (w) return w; const t = target(app); if (!t) return peekGroups(app)?.onFrame === false ? 'Not the groups’ frame: go to it first' : 'Point at a painted part, or select one'; if (isUnassigned(t.g)) return `Assign ${partLabel(t.g.name)} a part first`; return ok(t.g) ? '' : no(t.g); };
const canMeasure = guard((app) => groupsOn(app) && !!target(app) && (canDepth(target(app).g) || canShaft(target(app).g)), (app) => partWhy(app, (g) => canDepth(g) || canShaft(g), (g) => `${partLabel(g.name)} has no depth to measure`));
// F belongs to the Groups tool only while a group is under the pointer (or selected in the labeling workspace)
export const groupsFlipOn = (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && g.keyTargets().length > 0; };
// paw-iphl: [key, id] of another command that would take a key of tracking.groups right now (its effective keys: a user's override wins)
const groupsKeyTaken = (app) => { const c = app.commands; for (const k of c?.keysFor?.('tracking.groups') || []) { const w = c.winner?.(k, ['tracking.groups']); if (w) return [k, w]; } return null; };
const groupsXfOk = (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && !!g.activeGroup && !g.draft && !g.xf && g.onFrame; };
// paw-25g one Track: a selection of shots that is not one unbroken run tracks exactly those shots (as the panel)
// paw-yt8q: T / Ctrl+T and the Track buttons (TrackButtons.svelte, the lane toolbar) are one path (selection.js trackSpan)
// paw-168y.6: Track does not write the range: Track's commands pass that span to the tracker (spanOf)
/** What Track takes (paw-p07s, paw-qkji: selection.js trackSpan, the one rule the panel's span uses too: the I-O range first) -> {t0, t1, kind, and for
 *  picked shots that are not one unbroken run shots + spans}.
 *  Passed to gridFrame / track / trackPart (kind: a 'playhead' / 'video' span is no owner pick, trackPart's one-take rule applies). */
const spanOf = (app) => { const { label: _l, ...s } = trackSpan(app); return s; };   // eslint-disable-line no-unused-vars
/** paw-rw84: why Track (the point grid, the default Track) cannot run now, as the buttons' toast says it ('' = it can).
 *  paw-u0ik: with no point tracker (no card, an old driver: errors.js gpuWhy), what works there without one.
 *  paw-ws19: before the tracker list has come there is no telling: never the "needs a GPU" words then. */
export const gridBlock = (T) => (T.canGrid ? '' : T.gridTracker ? 'Busy: wait for the current tracker job'
  : T.listed === false && !T.trackers?.length ? T.error || 'Loading the trackers…'
  : fillKeys(T.app || {}, `${T.gpuWhy ? `Fusion track is off. ${T.gpuWhy}` : 'Fusion track needs a point tracker (TAPNext++, which needs an NVIDIA or AMD graphics card).'}${T.trackers?.some((x) => x.id === 'lk_box') ? ' Flow track works without the card, and so does Track part ({track.run}) on a painted part' : ''}`));
// the Track buttons show in every tab but Scenes (TrackButtons.svelte): their commands run there too;
// the keys T / Ctrl+T stay in the Track tab (paw-ef73.1: keyWhen)
const tracks = guard((app) => app.mode !== 'scenes', 'Not in the Shots tab: Track, Refine or Review');
// paw-ws19: Track pressed while the tracker list is still loading (right after start) waits for it, the button showing it busy,
// then tracks; "needs a point tracker" only once the list came without one
async function grid(app) {
  const span = spanOf(app), s = T(app), why = () => (s.gridTracker || !s.listed ? app.toast(gridBlock(s), 'quiet', { timeout: 4000 }) : app.toast(gridBlock(s), 'warn', { timeout: 1000 * app.settings.get('ui.toastErrorS') }));   // no card: the only place that says what to do instead, so it stays to be read
  if (s.canGrid) return s.gridFrame({ span });
  if (s.listed || s.trackers.length || s.error) return why();
  if (s.queued) return;
  s.queued = 'grid';
  const path = s.videoPath;
  app.toast('Loading the trackers: Fusion track starts when they are in', 'quiet');
  try { s.ensureListed(); await s.listingNow(); } finally { s.queued = ''; }
  if (s.videoPath !== path) return;   // another video was opened meanwhile: the press was not for it
  return s.canGrid ? s.gridFrame({ span }) : why();
}
// effects are live (lib/finish.js): nothing else to take; a fill waiting under the playhead / range is enough (paw-essc)
// paw-ef73.26: T (and Ctrl+T) tracks a modifier: the one whose seed the Groups tool paints, else the selected one while the
// Hand edits row has the focus (an old one with no mark; its own run: SAM unless opened for another tracker)
const modSel = (app) => (tl.focus === 'fx' && tl.fx ? (app.doc.fx || []).find((e) => e.id === tl.fx && REACTS[e.kind]) ?? null : null);
const modKey = (app) => (!!peekGroups(app)?.on && !!peekGroups(app)?.mod) || !!modSel(app);
const modSelTrack = (app) => { const m = modSel(app); if (!m) return false; trackMod(app, m.id); return true; };
// paw-x7w7: something live to bake / a baked shot a run could play again
const anyLive = guard((app) => { const s = P(app); return !!s && [...s.liveAll.values()].some(Boolean); }, 'Nothing live to bake: track a shot first');
// paw-j89h: a video with no shots is one piece (bakeState(0) = the whole video, as unbake() scopes it): Unbake was never enabled there
const anyUnbake = guard((app) => { const s = P(app); return !!s && (s.scenes.length ? s.scenes : [0]).some((_, k) => s.bakeState(k).canUnbake); }, 'No baked shot a run could play again');
// paw-m3b6: reasons only (never a `when`): the first thing missing
const vid = guard((app) => !!app.doc.media, 'Open a video first');
const BUSY = 'Wait for the tracker job to finish';
const trackWhy = (app) => { const s = P(app); return !s?.videoPath ? 'Open a video first' : !s.listed ? 'Start the tracker first' : !s.tracker ? 'Pick a tracker first' : s.locked && !s.preempt ? BUSY : !(s.span?.t1 > s.span?.t0) ? 'Set a range first ({range.in} / {range.out})' : 'Paint the part with Groups ({tracking.groups}) first'; };
// ---- paw-x8we Track ROI: one painted part (roi-part.js). One part in the range: it; the Groups tool open on a part: that one;
// several: a menu at the pointer asks which (the part under the pointer, else the one tracked last on that shot, first and
// outlined on the video while the menu points at it); none: a box set by code (Describe, a plan, Fix), else the selected run's
// stored box (an old box run, re-tracked as it was), else what to do. args: {part} = that one, {all} = the old panel Track (every
// painted part / the box, the picked tracker)
let ptr = null;   // the pointer (the menu opens there; a key press has no position of its own)
if (typeof window !== 'undefined') window.addEventListener('pointermove', (e) => { ptr = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
function trackRoi(app, a) {
  const s = T(app), span = spanOf(app), go = () => s.track({}, { span });
  if (a?.all) return span.shots ? s.trackShots(span.shots) : go();
  if (s.tracker?.roi === 'none' && s.canTrack) return go();   // paw-9nvi.8: a whole-frame tracker (flow_field) takes no part
  const parts = s.paintedParts?.(span || undefined) || [], g = peekGroups(app), on = g?.on ? g.groups?.[g.active]?.name : '';
  const name = (a?.part && parts.some((p) => p.name === a.part) && a.part) || (on && parts.some((p) => p.name === on) && on) || (parts.length === 1 && parts[0].name) || '';
  if (name) return s.trackPart(name, span);
  if (parts.length > 1) return pickPart(app, s, parts, g?.on ? g.groups?.[g.hover]?.name : '');
  if (s.canTrack && s.trackRoi) return go();   // a box set by code / an internal view's
  const sel = s.selected, box = sel?.roi?.kind === 'box' && !wholeFrame(sel) ? sel.roi : null, tk = box && s.trackers.find((t) => t.id === (sel.tracker?.id ?? sel.tracker));
  if (tk) { s.selectTracker(tk.id, false); s.roi = { ...box }; app.toast(`No part painted here: ${sel.name || 'the selected run'} re-tracked with its stored box`, 'quiet'); return go(); }
  paintHint(app, span);
}
// paw-bunr: nothing painted: the paint tool opens on the video (the Groups tool) and a line says what to paint
// A painting with no part yet is not tracked: the line said to paint what he had just painted
function paintHint(app, span = null) {
  if (!peekGroups(app)?.on) app.commands.run('tracking.groups');
  const n = unassignedIn(app.doc.shots, span?.t0 ?? 0, span?.t1 ?? Infinity);
  app.toast(n ? `Pick the part of ${n > 1 ? 'the painted groups' : 'the painted group'} first: point at it, then {tracking.groupsAssign}` : 'Paint the part to track on the video', 'info');
}
async function pickPart(app, s, parts, under) {
  const { showContextMenu } = await import('../../ui/kit/contextmenu.js');
  const { groupColor } = await import('./colors.js');
  const shot = (p) => s.scenes.find((x) => p.group.t_ms >= x.start_ms && p.group.t_ms < x.end_ms);
  const at = (p) => s.lastPart.get(shot(p)?.start_ms);
  const order = pickOrder(parts, { first: under, last: parts.map(at).find(Boolean) || '' });
  const stage = document.querySelector('[data-testid="video-stage"]')?.getBoundingClientRect();
  const where = ptr || (stage ? { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 } : { x: 200, y: 200 });
  showContextMenu(where, [{ section: 'Track part: which part?' },
    ...order.map((p) => ({ label: partLabel(p.name), part: p.name, color: groupColor(p.name), tip: `Painted at ${(p.group.t_ms / 1000).toFixed(2)} s: its run covers that shot`, run: () => app.commands.run('track.run', { part: p.name }) })),
    { separator: true },
    { label: `Every painted part (${s.tracker?.name || 'the picked tracker'})`, run: () => app.commands.run('track.run', { all: true }) }],
  { label: 'Track part: which part', initial: 'first', onactive: (it) => { s.partHover = it?.part || null; }, onclose: () => { s.partHover = null; } });
}
const sidecarWhy = (app, has, what) => { const s = P(app); return !s?.videoPath ? 'Open a video first' : !s.listed ? 'Start the tracker first' : !has(s) ? `${what} is not installed` : ''; };

export default [
  // paw-u6s5: titled by what it does for you (the selected shots, else the I-O range, else the whole video), how in its tip
  // paw-rw84: the point grid is THE Track (the owner's most pressed button): T. A modifier the Groups tool is painting (or the
  // selected one in a focused Hand edits row) still tracks that modifier on T, as before
  // paw-u0ik: with a video and no grid (no point tracker installed: a CPU-only install; a job running) T says why, as the Track button does
  { id: 'track.gridFrame', title: 'Fusion track: the selected shot or range', tip: 'Points over the whole frame; your painted parts ride along', keys: ['T'], menu: 'Track', group: 'track', keyWhen: track, when: guard((app) => tracks(app) && (modKey(app) || !!P(app)?.canGrid || !!P(app)?.videoPath), (app) => whyOf(app, tracks) || 'Open a video first'), run: (app) => modTrackKey(app) || modSelTrack(app) || grid(app) },
  // paw-x8we: one painted part (trackRoi above), Ctrl+T; args {part} / {all}
  { id: 'track.run', title: 'Track part: one painted part', tip: 'Paint it first ({tracking.groups}); with several parts a menu asks', keys: ['Ctrl+T'], menu: 'Track', group: 'track', keyWhen: track,
    when: guard((app) => tracks(app) && (modKey(app) || !!trackSpan(app).shots || !!P(app)?.canTrack || !!P(app)?.canPart || (!!P(app)?.stopping && P(app)?.busy === 'track')), (app) => whyOf(app, tracks) || trackWhy(app)),
    run: (app, a) => modTrackKey(app) || modSelTrack(app) || trackRoi(app, a) },
  // the plan from the scene tags (lib/track-plan.js): a dialog lists it, Run tracks the scenes that need it
  { id: 'track.plan', title: 'Track every action…', keys: ['Shift+T'], menu: 'Track', group: 'track', when: guard((app) => !!app.doc.media && !P(app)?.planBusy, (app) => whyOf(app, vid) || 'Wait for Track every action to finish'), run: (app) => T(app).openPlan() },
  // a job with a status-bar task only (a Track, Suggest): the background seeder, ref scores, list (its task is only the
  // listing's) and grow leave Esc to edit.escape; never from a text field (Esc there is the field's); the open feedback note
  // takes Esc first (feedback.close). The Esc key stops a track only when it has nothing else to do: a selection to clear, a drag
  // or tool to cancel goes first (owner 2026-12-18: four runs were killed by an Esc meant to deselect). That yield is the key's
  // (keyWhen), never `when`: the menu's Stop tracking and the palette work whenever a job runs (a range is set on every Track)
  { id: 'track.cancel', title: 'Stop tracking', keys: ['Escape'], whileTyping: false, menu: 'Track', group: 'track', when: guard((app) => ownJob(P(app)), 'No tracker job running'), keyWhen: (app) => !app.commands?.winner?.('Escape', ['track.cancel']), run: (app) => T(app).cancel() },
  // the Groups tool's X / Delete, before the axis tool's X. paw-s7lh: the tool owns them while open, nothing picked or mid-stroke too: a
  // fall-through opened the axis arrow, which closed the tool
  { id: 'tracking.groupsDelete', title: 'Groups: delete the active group', keys: ['X', 'Delete', 'Backspace'], hidden: true, when: groupsOn, run: (app) => { const g = groupsFor(app); if (!g.draft) g.remove(); } },
  // stroke axis (axis.js). With something selected X deletes it (lanes.delete), as in Blender; nothing selected: the tool
  { id: 'tracking.axisDraw', title: 'Draw the stroke axis', keys: ['X'], menu: 'Track', group: 'track', keyWhen: (app) => !!P(app)?.axisOn || !app.commands?.enabled?.('lanes.delete'), when: guard((app) => track(app) && !!app.doc.media, (app) => whyOf(app, track, vid)), run: (app) => T(app).toggleAxisTool() },
  // the Groups tool (groups.svelte.js): paint the groups the tracker pins, on the scene's seed frame; its keys only while open
  // grab / scale the active group, Blender's G / S (the overlay drives the pointer: click / Enter keeps, Esc / right click
  // cancels). G is move, always: it never opens or closes the tool (Tab does, below)
  { id: 'tracking.groupsGrab', title: 'Groups: move the active group (G, Blender grab)', keys: ['G'], hidden: true, when: (app) => groupsXfOk(app), run: (app) => groupsFor(app).beginXf('grab') },
  { id: 'tracking.groupsScale', title: 'Groups: scale the active group', keys: ['S'], hidden: true, when: (app) => groupsXfOk(app), run: (app) => groupsFor(app).beginXf('scale') },
  // Tab opens / closes it on the press, as Blender's Edit mode (a held Tab does not toggle again: repeat false). With keyboard
  // navigation on (keys.uiNavigation) Tab moves the focus instead: the menu and the palette still open it
  { id: 'tracking.groups', title: 'Groups: paint the tracked parts', keys: ['Tab'], repeat: false, menu: 'Track', group: 'track', tip: 'Keyboard navigation on: Tab moves focus; open it here', when: guard((app) => track(app) && !!app.doc.media && (groupsOn(app) || !groupsKeyTaken(app)), (app) => whyOf(app, track, vid)), run: (app) => groupsFor(app).toggle(undefined, { key: app.commands?.via === 'key' }),   // paw-iwb7: Tab over the timeline takes the hovered frame
    why: (app) => { const w = track(app) && app.doc.media && groupsKeyTaken(app); return w ? `${w[0]} goes to ${app.commands.get(w[1])?.title || w[1]} here` : ''; } },   // paw-iphl: another command that applies on the tool's key (its own key, a user's G say: lanes.grab on selected points, a focused row's, the graph's) keeps it
  { id: 'tracking.groupsSuggest', title: 'Groups: suggest (learned suggestions + tagger)', menu: 'Track', group: 'track', when: guard((app) => groupsOn(app) && !groupsFor(app).busy, (app) => whyOf(app, groupsOn) || 'Wait for Suggest to finish'), run: (app) => groupsFor(app).suggest() },
  // paw-lgtx: Copy from… — a strip of frames of this video whose groups could seed the frame on screen (C again / Esc closes it)
  { id: 'tracking.groupsCopyFrom', title: 'Groups: copy from a similar frame…', keys: ['C'], menu: 'Track', group: 'track', when: guard((app) => { const g = groupsOn(app) && peekGroups(app); return !!g && !g.labelMode && !g.mod && !g.busy; }, (app) => { const g = peekGroups(app); return whyOf(app, groupsOn) || (g?.labelMode ? 'Not in image labeling' : g?.mod ? 'Not while painting a modifier' : 'Wait for Suggest to finish'); }), run: (app) => groupsFor(app).openCopy() },
  // the active character (paw-emy, paw-uzzr): 1 Bottom / 2 Top / 3 Extra while the tool is open (else they stay "set point 10 / 20 / 30")
  { id: 'tracking.groupsWho1', title: 'Groups: Bottom (again: the next Bottom)', keys: ['1'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).whoKey(groupsFor(app).keyKind(1)) },
  { id: 'tracking.groupsWho2', title: 'Groups: Top (again: the next Top)', keys: ['2'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).whoKey(groupsFor(app).keyKind(2)) },
  { id: 'tracking.groupsWho3', title: 'Groups: Toy (again: the next Toy)', keys: ['3'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).whoKey(groupsFor(app).keyKind(3)) },
  { id: 'tracking.groupsWho4', title: 'Groups: Tentacle (again: the next one)', keys: ['4'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).whoKey(groupsFor(app).keyKind(4)) },
  // paw-cnfg: F over a group (the labeling workspace: or with one selected) flips its side l <-> r; everywhere else F is the stroke-direction flip below
  { id: 'tracking.groupsFlip', title: 'Groups: flip the side (L / R) of the group under the pointer', keys: ['F'], hidden: true, when: groupsFlipOn, run: (app) => { const g = groupsFor(app), k = g.keyTargets()[0]; if (!g.flipSide(k)) app.toast(`${partLabel(g.groups[k].name)} has no sides`, 'quiet'); } },
  // paw-dgtr: Shift+K over a shaft (penis) group: its knot section, kept at once; elsewhere Shift+K starts an action at the playhead (timeline.actions.startHere)
  { id: 'tracking.groupsFindKnot', title: 'Groups: find the knot on the shaft', keys: ['Shift+K'], hidden: true, when: (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && g.keyTargets().some((k) => splitName(g.groups[k]?.name).part === 'penis'); }, run: (app) => { const g = groupsFor(app); g.findKnot(g.keyTargets()[0]); } },
  { id: 'tracking.groupsSwap', title: 'Groups: swap Bottom and Top', menu: 'Track', group: 'track', when: guard((app) => groupsOn(app) && !!peekGroups(app)?.groups.some((g) => g.who), (app) => whyOf(app, groupsOn) || 'Make a group Bottom or Top first'), run: (app) => groupsFor(app).swap() },
  { id: 'tracking.groupsSmaller', title: 'Groups: smaller brush', keys: ['['], hidden: true, when: groupsOn, run: (app) => groupsFor(app).resize(1 / 1.25) },
  { id: 'tracking.groupsBigger', title: 'Groups: bigger brush', keys: [']'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).resize(1.25) },
  { id: 'tracking.groupsCircle', title: 'Groups: circle to fill on / off', keys: ['W'], menu: 'Track', group: 'track', when: groupsOn, run: (app) => { const s = app.settings, on = !s.get('tracking.groups.circle', false); s.set('tracking.groups.circle', on); app.toast(on ? 'Circle to fill: loop most of a part' : 'Circle to fill off: the brush paints', 'quiet'); } },
  // paw-6m6o: the labels on the picture, Smart -> All -> None (setting tracking.groups.labels; group-labels.js)
  { id: 'tracking.groupsLabels', title: 'Groups: labels smart / all / none', keys: ['Shift+H'], menu: 'Track', group: 'track', when: groupsOn, run: (app) => { const s = app.settings, m = nextLabelMode(s.get('tracking.groups.labels')); s.set('tracking.groups.labels', m); app.toast(`Labels: ${LABEL_MODE_NAMES[m]}${m === 'smart' ? ', names for the selected, hovered and unsure' : m === 'none' ? ', hover a group for its name' : ''}`, 'quiet'); } },
  // paw-c1m1: the per-part switch of the list rows' icons, as commands (the picker a right click opens, the rows' icons, the palette):
  // the part they act on is groupTarget's (the picker's group, else the hovered list row, else the part under the pointer, else the selected one)
  { id: 'tracking.groupsDepth', title: 'Groups: measure its depth with SAM on the next Fusion track', menu: 'Track', group: 'track', when: canMeasure, checked: (app) => { const t = target(app); return !!t && (canShaft(t.g) ? isShaft(t.g, t.G.shaftScene) : isDepth(t.g, t.G.shaftScene)); }, run: (app, args) => { const t = target(app, args); if (t) (canShaft(t.g) ? t.G.toggleShaft(t.k) : t.G.toggleDepth(t.k)); } },
  { id: 'tracking.groupsGrow', title: 'Groups: grow on / off', keys: ['E'], menu: 'Track', group: 'track', when: groupsOn, run: (app) => { const s = app.settings, on = !s.get('tracking.groups.grow', false); s.set('tracking.groups.grow', on); app.toast(on ? 'Grow: dab or scribble on a part, SAM finds its outline' : 'Grow off: the brush paints', 'quiet'); } },
  // paw-k8jj: Alt + wheel over a group loosens / tightens it (the overlay's wheel); Alt + Up / Down are the keyboard twin (exactly one notch; ahead of the lane / axis cycling only while a group is targeted), one notch on the group under the pointer (else the active one); Shift+E grows the active group to the visible edge of the part
  { id: 'tracking.groupsKnot', title: 'Groups: knot brush on / off', keys: ['K'], menu: 'Track', group: 'track', when: groupsOn, run: (app) => { const on = groupsFor(app).toggleKnot(); app.toast(on ? 'Knot brush: paint the knot on the penis (Shift erases it; {tracking.groupsKnot}: back to the brush)' : 'Knot brush off: the brush paints groups', 'quiet'); } },   // paw-njnf; paw-k393: the image painter too
  { id: 'tracking.groupsLooser', title: 'Groups: looser (Alt+wheel up)', keys: ['Alt+ArrowUp'], hidden: true, when: (app) => groupsOn(app) && !!peekGroups(app)?.groups[peekGroups(app).active], run: (app) => groupsFor(app).dialKey(1) },
  { id: 'tracking.groupsTighter', title: 'Groups: tighter (Alt+wheel down)', keys: ['Alt+ArrowDown'], hidden: true, when: (app) => groupsOn(app) && !!peekGroups(app)?.groups[peekGroups(app).active], run: (app) => groupsFor(app).dialKey(-1) },
  { id: 'tracking.groupsGrowFill', title: 'Groups: grow to fill up to the part edge', keys: ['Shift+E'], menu: 'Track', group: 'track', when: guard((app) => groupsOn(app) && !!peekGroups(app)?.groups[peekGroups(app).active], (app) => whyOf(app, groupsOn) || 'Pick a group first'), run: (app) => groupsFor(app).growFill() },
  { id: 'tracking.groupsIgnore', title: 'Groups: paint an ignore region', tip: "SAM's outlines leave it out, the tracked points do not", keys: ['V'], hidden: true, when: groupsOn, run: (app) => groupsFor(app).pickPart('ignore') },
  { id: 'tracking.groupsDecline', title: 'Groups: decline all suggestions (Enter accepts them)', keys: ['Shift+Enter'], hidden: true, when: (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && g.groups.some(isSuggested); }, run: (app) => groupsFor(app).declineAll() },
  { id: 'tracking.groupsClose', title: 'Groups: close the tool', keys: ['Escape'], hidden: true, when: (app) => groupsOn(app) && (!ownJob(P(app)) || !!peekGroups(app)?.xf || !!peekGroups(app)?.draft || !!peekGroups(app)?.picker || !!peekGroups(app)?.lasso), run: (app) => { const g = groupsFor(app); if (g.picker) g.closePicker(); else if (g.xf) g.endXf(false); else if (g.draft) g.cancel(); else if (g.lasso) g.cancelLasso(); else if (!app.labeling?.on) g.toggle(false); } },
  // Enter: keep a grab / scale, else accept the re-found groups
  { id: 'tracking.groupsConfirm', title: 'Groups: keep suggestions and confident names', keys: ['Enter'], hidden: true, when: (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && (!!g.xf || g.groups.some((x) => x.unconfirmed || isSuggested(x)) || g.confirmable > 0 || (g.naming && g.unassigned.length > 0)); }, run: async (app) => { const g = groupsFor(app); if (g.xf) g.endXf(true); else { const sug = g.groups.some((x) => x.unconfirmed || isSuggested(x)); if (sug) g.accept(); if (app.labeling?.on && !sug) app.labeling.done(); else { if (g.naming) await g.proposalsSettled(); g.confirmProposals(); } } } },   // paw-wzxu: Enter before the (debounced) proposals came asks now and names what they say   // the labeling workspace's Enter is its own Done (which confirms proposals first)   // paw-p9ve: Enter also names the confident proposals
  // the learned seeder (paw-bn2): retrain now from the painted groups of the seed library (it also retrains after a save)
  // paw-8mf4: fill a take without groups from an exact repeat elsewhere when the Groups tool selects it (toggle)
  { id: 'tracking.groupsAutoFill', title: 'Groups: fill empty shots from repeated frames (toggle)', menu: 'Track', group: 'track', when: guard((app) => !!app.doc.media, 'Open a video first'), run: (app) => { const on = app.settings.get('tracking.groups.autoFromRepeats', true) === false; app.settings.set('tracking.groups.autoFromRepeats', on); app.toast(on ? 'Groups: empty shots fill from repeated frames' : 'Groups: no automatic fill (Use groups from, in the toolbar)', 'quiet'); } },
  { id: 'tracking.groupsRetrain', title: 'Groups: retrain the suggestions on your painted groups', menu: 'Track', group: 'track', when: guard((app) => !!app.doc.media && !peekGroups(app)?.training, (app) => whyOf(app, vid) || 'Wait for the suggestions to finish training'), run: (app) => groupsFor(app).retrain({ force: true }) },
  // paint first, assign after (paw-1mo): A opens the picker on the group under the pointer (else the assign-all pass) for clicking, A
  // again closes it; Shift+A opens it for typing, or turns an open one to typing
  { id: 'tracking.groupsAssign', title: 'Groups: assign the group under the pointer (again closes)', keys: ['A'], hidden: true, when: (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && g.groups.length > 0 && !g.draft && !g.xf; }, run: (app) => { const g = groupsFor(app); if (g.picker) g.closePicker(); else g.assignKey(g.hover, false); } },
  { id: 'tracking.groupsAssignType', title: 'Groups: type the part for the group under the pointer', keys: ['Shift+A'], hidden: true, when: (app) => { const g = groupsOn(app) && peekGroups(app); return !!g && g.groups.length > 0 && !g.draft && !g.xf; }, run: (app) => { const g = groupsFor(app); if (g.picker) g.typePicker(); else g.assignKey(g.hover, true); } },   // off the groups' frame assignKey only flashes where it is (paw-r0wp),
  { id: 'tracking.axisClear', title: 'Clear the stroke axis', menu: 'Track', group: 'track', when: guard((app) => !!P(app)?.axis, 'No stroke axis to clear'), run: (app) => { T(app).toggleAxisTool(false); T(app).setAxis(null); } },
  { id: 'tracking.axisCancel', title: 'Cancel drawing the stroke axis', keys: ['Escape'], hidden: true, when: (app) => !!P(app)?.axisOn, run: (app) => { const s = T(app); if (!s.axisPointer.cancel()) s.toggleAxisTool(false); } },
  { id: 'tracking.axisDelete', title: 'Delete the stroke axis', keys: ['Delete'], hidden: true, when: (app) => !!P(app)?.axisOn && !!P(app)?.axis, run: (app) => { T(app).toggleAxisTool(false); T(app).setAxis(null); } },
  // a level knot clicked in the Tracker row, while that row has focus (else Delete stays the lanes' point delete)
  { id: 'tracking.knotDelete', title: 'Delete the level knot', keys: ['Delete', 'Backspace'], hidden: true, when: (app) => { const s = P(app); return !!s?.laneFocused && !!s.knotSel; }, run: (app) => T(app).deleteKnot() },
  // paw-hiq5: a range override of the signal, by hand: over the I-O range (else the shot at the playhead); Delete removes the selected one
  { id: 'tracking.checkCamera', title: 'Check the camera motion of the selected run', menu: 'Track', group: 'run', when: guard((app) => { const s = P(app); return !!s?.selected && !s.locked && !wholeFrame(s.selected); }, (app) => { const r = P(app)?.selected; return !r ? 'Select a run first' : wholeFrame(r) ? 'Only for a Track part run: this run covers the whole frame' : BUSY; }), run: (app) => { const s = T(app); s.checkCamera(s.selectedId); } },
  { id: 'track.flipAtPlayhead', title: 'Flip the run\'s shot at the playhead', keys: ['F'], menu: 'Track', group: 'direction', when: guard((app) => tracks(app) && !!P(app)?.videoPath, (app) => whyOf(app, tracks) || 'Open a video first'), run: (app) => T(app).flipAtPlayhead() },
  // paw-m477k: K splits the run playing at the playhead there (the Scenes tab's K cuts the shot: the same habit); the Groups
  // tool's K (knot brush) comes first; no run there: K is the shuttle's stop again
  { id: 'track.splitRun', title: 'Split the run at the playhead', keys: ['K'], menu: 'Track', group: 'direction', keyWhen: (app) => app.mode === 'track',
    when: guard((app) => !!P(app)?.videoPath && !P(app).splitBlock(), (app) => (!P(app)?.videoPath ? 'Open a video first' : P(app).splitBlock())),
    // a run here it cannot split: K says why (not the shuttle stop)
    why: (app) => { const s = P(app); return app.mode === 'track' && s?.runAtTime(playheadFrameStart(app.player)) ? s.splitBlock() : ''; },
    run: (app) => { const s = T(app), t = playheadFrameStart(app.player), r = s.runAtTime(t); if (r) s.splitRun(r.id, t); } },
  // a re-normalize marker at the playhead's frame (lib/renorm.js; the run strip draws it and its right-click adds one there too)
  { id: 'track.renormHere', title: 'Re-normalize at the playhead', tip: 'Each side gets its own depth range; again: off', keys: ['Shift+N'], menu: 'Track', group: 'direction', keyWhen: (app) => app.mode === 'track',
    when: guard((app) => !!P(app)?.runAtTime(playheadFrameStart(app.player)), 'Put the playhead in a tracked run'),
    run: (app) => { const s = T(app), t = playheadFrameStart(app.player); if (s.renormMarks.includes(t)) s.removeRenorm(t); else s.addRenorm(t); } },
  { id: 'tracking.followPlayhead', title: 'Overlay: follow the playhead on / off', menu: 'View', group: 'preview', when: guard((app) => !!app.doc.media, 'Open a video first'), run: (app) => { const on = app.settings.get('tracking.blobs.follow') !== 'playhead'; app.settings.set('tracking.blobs.follow', on ? 'playhead' : 'selection'); app.toast(on ? 'Overlay follows the playhead: every shot\'s trackers' : 'Overlay: the selected shots\' trackers only', 'quiet'); } },
  // paw-6cx3a: the shaft on the video (TrackingOverlay drawShaft), its label and handles with it; on by default
  { id: 'tracking.shaftOverlay', title: 'Show the shaft on the video', menu: 'View', group: 'preview', tip: 'Full length, tracked depth and handles over the shaft',
    when: guard((app) => !!app.doc?.media, 'Open a video first'), checked: (app) => app.settings.get('tracking.shaftOverlay', true) !== false,
    run: (app) => { const v = app.settings.get('tracking.shaftOverlay', true) === false; app.settings.set('tracking.shaftOverlay', v); app.toast(`Shaft on the video ${v ? 'on' : 'off'}`, 'quiet'); } },
  // the same key as labeling.skeleton (the dataset painter's)
  { id: 'tracking.skeleton', title: 'Overlay: skeleton on / off', keys: ['Shift+Y'], menu: 'View', group: 'preview', when: guard((app) => track(app) && !app.labeling?.on, (app) => whyOf(app, track) || 'Not in image labeling'), checked: (app) => app.settings.get('tracking.skeleton', false) === true, run: (app) => app.settings.set('tracking.skeleton', app.settings.get('tracking.skeleton', false) !== true) },
  // paw-izk: existing points re-fitted to the stroke-shape model (lib/detail.js): the selected points, else the selected shots, else the scene
  { id: 'track.simplifyDetail', title: 'Simplify to this detail (preview)', menu: 'Track', group: 'run', when: guard((app) => (app.script?.length ?? 0) > 2, 'Add at least 3 points first'), run: (app) => T(app).simplifyPreview() },
  { id: 'track.simplifyAccept', title: 'Use the simplified points', menu: 'Track', group: 'run', when: guard((app) => !!P(app)?.simplify, 'Preview a simplify first'), run: (app) => T(app).simplifyAccept() },
  { id: 'track.simplifyCancel', title: 'Drop the simplify preview', keys: ['Escape'], hidden: true, when: (app) => !!P(app)?.simplify, run: (app) => T(app).simplifyCancel() },
  // paw-wg2d: anchors at the playhead's frame (lib/anchors.js): fusion solves the shot backwards to them; the same key on that
  // frame again takes the anchor off (the Tracker row's marks: drag = move frame by frame, Delete = remove)
  // owner, 2026-12-26: a bottom / top marks where a stroke turns and leaves the depth alone; the depth pair (Alt+1 / Alt+2) says it, in any shot
  ...[[0, 'anchorIn', 'a stroke’s bottom', ['Alt+0']], [100, 'anchorOut', 'a stroke’s top', ['Alt+9', 'Alt+Shift+0']], [50, 'anchorMid', 'the middle (pos 50)', ['Alt+M']]].map(([pos, id, label, keys]) => (
    { id: `tracking.${id}`, title: `Anchor: ${label} on this frame (again: off)`, keys, menu: 'Track', group: 'direction',
      when: guard((app) => !!app.doc.media && (app.doc.shots || []).some((s) => s.start_ms <= playheadFrameStart(app.player) && s.end_ms > playheadFrameStart(app.player)), (app) => whyOf(app, vid) || 'Put the playhead inside a shot'), run: (app) => T(app).anchorAt(pos) })),
  // paw-azd: the depth of the shot at the playhead (shot-edits.js depthAt): the shaft's calibration marks where it is read (also on the video:
  // click the "in" gauge), an anchor with a depth anywhere else
  ...[['out', 'shaftOut', 'fully out', 'Alt+1'], ['hilt', 'shaftHilt', 'fully in', 'Alt+2']].map(([kind, id, label, key]) => (
    { id: `tracking.${id}`, title: `Depth: ${label} on this frame (again: off)`, keys: [key], menu: 'Track', group: 'direction',
      when: guard((app) => track(app) && !!app.doc.media && (app.doc.shots || []).some((s) => s.start_ms <= playheadFrameStart(app.player) && s.end_ms > playheadFrameStart(app.player)), (app) => whyOf(app, track) || 'Put the playhead inside a shot'), run: (app) => T(app).depthAt(kind) })),
  // paw-4c48.15: the shaft's data under the Tracker lane (ShaftData.svelte): off by default, no room when off
  { id: 'tracking.shaftData', title: 'Shaft: show / hide its data', menu: 'View', group: 'preview', when: guard((app) => !!P(app)?.runs.some((r) => !r.restored && shaftNames(r).length), 'Track a shot with a shaft first'), run: (app) => app.settings.set('tracking.shaftData', !app.settings.get('tracking.shaftData', false)) },
  // for other features (see api.js): args {runId, t0, t1, sign} / {t0, t1}
  { id: 'tracking.retrack', title: 'Set up a re-track of the range', menu: 'Track', group: 'run', when: guard((app) => !!app.doc.media, 'Open a video first'), run: (app, a) => { const r = a?.t1 > a?.t0 ? a : app.doc.range; if (r) T(app).retrack(r); else app.toast('Set a range first ({range.in} / {range.out})', 'quiet'); } },
  // paw-x7w7: no Accept. A tracked shot plays its run live (lib/script-of.js); Bake = make permanent: no run, fusion or derive
  // change alters those points after; Unbake = the run plays there live again. One undo step each, never required.
  // args (scripts, the Track page's control): {shots: [i]} | {run: ghostId} | {all: true} | {range: {t0, t1}}; none = the
  // selected shots, else the I/O range, else the shot under the playhead. State: tracking store bakeState(i) / liveOf(axis).
  { id: 'tracking.bake', title: 'Bake: make the live points permanent', keys: ['Shift+B'], menu: 'Track', group: 'bake', when: anyLive, run: (app, a) => T(app).bake(a || {}) },
  { id: 'tracking.unbake', title: 'Unbake: the run plays live again', menu: 'Track', group: 'bake', when: anyUnbake, run: (app, a) => T(app).unbake(a || {}) },
  { id: 'track.export', title: 'Export the run to a funscript', menu: 'Track', group: 'bake', when: guard((app) => { const s = P(app); return !!s && !s.locked && !s.exportBlock(s.selectedGhost); }, (app) => { const s = P(app); return s?.locked ? BUSY : (!s?.selectedGhost ? '' : String(s.exportBlock?.(s.selectedGhost) || '').replace(/\.$/, '')) || 'Select a run first'; }), run: (app) => T(app).exportGhost() },
  { id: 'track.detectScenes', title: 'Detect shots', menu: 'Track', group: 'scenes', when: guard((app) => { const s = P(app); return !!s && !!s.videoPath && !s.locked && s.listed; }, (app) => { const s = P(app); return !s?.videoPath ? 'Open a video first' : s.locked ? BUSY : 'Start the tracker first'; }), run: (app) => T(app).detectScenes() },
  // args {index}: that scene; none: the scene at the playhead. Hidden (no key, no menu): the timeline's scene context menu runs it.
  { id: 'track.describeScene', title: 'Describe shot', hidden: true, when: (app) => { const s = P(app); return !!s && !!s.describeParams && s.scenes.length > 0; },   // queues behind a running job
    run: (app, args) => { const t = T(app), i = args?.index ?? t.scenes.findIndex((s) => playheadFrameStart(app.player) >= s.start_ms && playheadFrameStart(app.player) < s.end_ms); if (i >= 0) return t.describeScene(i); } },
  { id: 'track.describeAll', title: 'Describe all shots', menu: 'Track', group: 'scenes', when: guard((app) => { const s = P(app); return !!s && !!s.describeParams && s.scenes.length > 0 && !s.locked; }, (app) => sidecarWhy(app, (s) => !!s.describeParams, 'Describe') || (!P(app)?.scenes?.length ? 'Open a video first' : BUSY)), run: (app) => T(app).describeAll() },
  // paw-s9kq: the Scenes panel's third button: Flow field over the whole video once (the tracker picked in the panel stays),
  // then the Track tab, where the low-confidence stretches are hatched; Esc (track.cancel) stops it
  { id: 'track.flowPass', title: 'Flow track: the whole video', menu: 'Track', group: 'scenes',
    when: guard((app) => { const s = P(app); return !!s && !!s.videoPath && !s.locked && !!s.flowTracker; }, (app) => sidecarWhy(app, (s) => !!s.flowTracker, 'Flow track') || BUSY),
    run: (app) => { const p = T(app).flowPass(); app.setMode?.('track'); return p; } },
  // paw-s9kq: the playhead to the next hatched stretch (a Flow field run playing at low confidence), or shot that may be upside down (paw-7v261)
  { id: 'track.nextLowConf', title: 'Go to the next low-confidence stretch', menu: 'Track', group: 'scenes', when: guard((app) => !!unsureOf(P(app)).length, (app) => sureWhy(P(app))),
    run: (app) => { const h = nextHatch(unsureOf(P(app)), playheadFrameStart(app.player)); if (h) app.player.seek(h.t0); } },
  // paw-2lp7.3: a second way beside Describe all (trackers/experiments/descranges/RESULTS.md: somewhat fewer edits to the owner's
  // tagging, not decisively; Describe all keeps the per-shot facts: views, POV, boxes)
  { id: 'track.rangeToScene', title: 'Range to the shot at the playhead', menu: 'Track', group: 'scenes', when: guard((app) => (P(app)?.scenes.length || 0) > 0, 'Open a video first'), run: (app) => T(app).rangeToSceneAtPlayhead() },
  // paw-2pcf: the secondary axes (surge, sway, twist, roll, pitch) measured from a run (features/tracking/axes-derive.js)
  { id: 'tracking.deriveAxes', title: 'Secondary axes from the run (surge, sway, twist ...)', menu: 'Track', group: 'axes', when: guard((app) => (P(app)?.runs.length || 0) > 0, 'Track a shot first'), run: (app) => deriveCommand(app, T(app)) },
  { id: 'tracking.addAxisLanes', title: 'Add the secondary axis lanes that have data', menu: 'Track', group: 'axes', when: guard((app) => hasAxesGhosts(app), 'Derive the secondary axes first'), run: (app) => addLanesCommand(app) },
  // paw-ef73.33: linked shots fill each other (tracking.svelte.js syncFills): the shot under the playhead (or the timeline's)
  { id: 'tracking.fillFromLink', title: 'Fill this shot from its linked loop shot', menu: 'Track', group: 'run', when: guard((app) => { const s = P(app), i = s?.currentScene ?? -1; return i >= 0 && (s.scenes[i]?.linkfill === 'off' || s.scenes[i]?.linkfill === 'detached' || s.fillOffers.some((o) => o.i === i)); }, 'Put the playhead in a shot with a linked loop'), run: (app) => { const s = T(app); s.refill(s.currentScene); } },
  { id: 'tracking.fillDismiss', title: 'Dismiss this shot\'s looped run (not refilled until asked)', menu: 'Track', group: 'run', when: guard((app) => { const s = P(app), i = s?.currentScene ?? -1; return i >= 0 && !!s.runs.find((r) => r.derived && s.fillShot(r) === i); }, 'Put the playhead in a shot with a looped run'), run: (app) => { const s = T(app), r = s.runs.find((x) => x.derived && s.fillShot(x) === s.currentScene); if (r) s.dismissFill(r.id); } },
  { id: 'tracking.fillDetach', title: 'Detach this shot\'s looped run', menu: 'Track', group: 'run', when: guard((app) => { const s = P(app), i = s?.currentScene ?? -1; return i >= 0 && !!s.runs.find((r) => s.isLiveFill(r) && s.fillShot(r) === i); }, 'Put the playhead in a shot with a looped run'), run: (app) => { const s = T(app), r = s.runs.find((x) => s.isLiveFill(x) && s.fillShot(x) === s.currentScene); if (r) s.detachFill(r.id); } },
  { id: 'tracking.flipAxis', title: 'Flip the secondary axis of this lane in this shot', menu: 'Track', group: 'axes', when: guard((app) => !!P(app) && ['surge', 'sway', 'twist', 'roll', 'pitch'].includes(app.doc.activeAxis), (app) => (!P(app) ? 'Open the Track tab first' : 'Pick a secondary axis lane first')), run: (app, a) => flipAxisCommand(app, T(app), a?.axis, a?.index) },
  // paw-pktnm: a running Track dithered over the video (ActivityOverlay.svelte, activity.js)
  { id: 'tracking.activityToggle', title: 'Show tracking activity on the video', menu: 'View', group: 'preview', tip: 'Live points, masks, motion and progress of a running track',
    checked: (app) => app.settings.get('tracking.activity', true) !== false, run: (app) => app.settings.set('tracking.activity', app.settings.get('tracking.activity', true) === false) },
];
