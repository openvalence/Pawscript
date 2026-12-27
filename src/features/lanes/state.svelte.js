// state.svelte.js -- the lane editor's UI state, one per app (shared by LaneStack, every lane and commands.js).
// Persistent preferences live in app.settings under 'lanes.*'; transient interaction state lives here.

import { rooted } from '../../lib/rooted.svelte.js';
import { PAD, COLLAPSED_H, MIN_H, MAX_H } from './geom.js';
import { finalOf, layersOf } from '../../lib/finish.js';
import { scriptOf } from '../../lib/script-of.js';
import { machineGhost, playsAt } from './deps.js';
import { viewOf, shows } from './ghost-view.js';
import { headMs } from '../../lib/lane.js';
import { modeOf } from './elements.js';
import { ghostAxis } from './render.js';
import { refDiff } from '../../lib/analyze/refdiff.js';

export const KNOWN_AXES = ['stroke', 'surge', 'sway', 'twist', 'roll', 'pitch', 'vib', 'valve', 'suck', 'lube'];
const DEF_LAYOUT = { order: [], h: {}, collapsed: {}, hidden: {}, locked: {}, ghostsOff: {} };
export { COLLAPSED_H, MIN_H, MAX_H };
export const defaultHeight = (axis) => (axis === 'stroke' ? 168 : 104);

class LanesState {
  hover = $state.raw(null);      // {axis, x, y, h} pointer over a lane (mouse recording reads this)
  push = $state(false);          // sticky "push" drag mode (Meta while dragging does the same)
  rec = $state.raw(null);        // {mode: 'live'|'tap', axis, t0, samples: [{t,pos}], keyPos: number|null}
  popover = $state.raw(null);    // {axis, at, x, y} numeric point editor
  menu = $state.raw(null);       // {x, y, items} context menu
  xform = $state.raw(null);      // {axis, script, idx} while a modal G / S transform previews (commands.js, lib/xform.js)
  spaceHeld = false;             // Space held: drag pans
  clip = null;                   // lib/edit snippet {origin, duration, actions}
  solo = $state(null);           // axis id: only this lane is editable
  lastGhost = null;
  resizeLane = null;             // (axis, px): move a lane's bottom edge as its grip does (LaneStack sets it; Ctrl+wheel uses it)              // id of the ghost the user last accepted from or snapped to (Ctrl+Enter takes it)

  plotH = $state({});            // axis -> its plot's px (the canvas without the edge band): the header cell's scale
  els = {};                      // axis -> the lane's canvas element (set by LaneView; not reactive)

  constructor(app) { this.app = app; app.laneEditable = (axis) => this.editable(axis); }   // laneEditable: the lock and Solo, for the panels that edit points (inspector/actions.js)

  /** Client (viewport) coordinates of (at, pos) on a lane, or null if that lane is not mounted. */
  screenPoint(axis, at, pos) {
    const el = this.els[axis];
    if (!el) return null;
    const r = el.getBoundingClientRect(), v = this.app.view;
    return { x: r.left + ((at - v.start) / v.span) * r.width, y: r.top + PAD + (1 - pos / 100) * (r.height - 2 * PAD), rect: r };
  }

  get layout() { return { ...DEF_LAYOUT, ...(this.app.settings.get('lanes.layout') || {}) }; }
  setLayout(patch) { this.app.settings.set('lanes.layout', { ...this.layout, ...patch }); }
  flag(name, axis) { return !!this.layout[name]?.[axis]; }
  toggleFlag(name, axis, v) { const m = { ...this.layout[name] }; m[axis] = v ?? !m[axis]; this.setLayout({ [name]: m }); }
  height(axis) {
    if (this.flag('collapsed', axis)) return COLLAPSED_H;
    return this.layout.h[axis] ?? defaultHeight(axis);
  }
  setHeight(axis, px) { this.setLayout({ h: { ...this.layout.h, [axis]: Math.round(Math.max(MIN_H, Math.min(MAX_H, px))) } }); }

  get snap() {
    const s = this.app.settings;
    return { frames: s.get('edit.snapFrames'), ghosts: !!s.get('lanes.snapGhosts', false), cuts: !!s.get('lanes.snapCuts', true) };
  }
  get speedColors() { return this.app.settings.get('lanes.speedColors', true); }
  get showGhosts() { return this.app.settings.get('lanes.ghosts', true); }
  /** Which ghosts and signal lines show (ghost-view.js; setting lanes.ghostView): {only, off: Set of kind keys}. */
  get ghostView() { return viewOf(this.app.settings); }
  setGhostView(patch) { const v = this.ghostView; this.app.settings.set('lanes.ghostView', { only: v.only, off: [...v.off], ...patch }); }
  /** The run that plays at the playhead, while "Only the run that plays here" is on (else null, nothing read: a play does not repaint the lanes per frame; the id changes only at a run's edge). */
  playing = $derived.by(() => (this.ghostView.only ? playsAt(this.app, headMs(this.app.player)).run ?? null : null));
  /** Is a ghost filter on (Only the run that plays here, or a kind switched off)? The lane's info text then says so. */
  get ghostsFiltered() { const v = this.ghostView; return v.only || v.off.size > 0; }
  /** Does the ghost filter let ghost g through? (the final and previews always) */
  shows(g) { return shows(this.ghostView, g, this.playing, this.app.doc.ghosts || []); }
  /** Does run ghost g's signal line (the thin trace under the stroke lane) show? */
  showsSignal(g) { return !this.ghostView.off.has('signals') && (!g || this.shows(g)); }
  /** The recording latency in media ms: the setting is a reaction time (wall clock), which spans rate x as much media. */
  get latency() { const r = this.app.player?.rate; return (+this.app.settings.get('lanes.latencyMs', 0) || 0) * (r > 0 ? r : 1); }
  /** Scrub while dragging: a moved point (or a transform-box edge) seeks the paused player to its new time; Alt+hover peeks a point's frame. */
  get dragScrub() { return this.app.settings.get('lanes.dragScrub', true) !== false; }
  get hoverScrub() { return this.app.settings.get('lanes.hoverScrub', true) === true; }
  /** The playhead follows the pointer over the lanes now (Scrub on hover; not while playing, nor while the Groups tool holds it). */
  get hoverScrubs() { const p = this.app.player; return this.hoverScrub && !p.playing && !p.hoverHold; }
  /** A plain drag on empty lane space: 'box' (box select) or 'pan' (settings lanes.dragAction; a modifier box-selects either way). */
  get dragAction() { return this.app.settings.get('lanes.dragAction') === 'pan' ? 'pan' : 'box'; }
  /** A double-click on empty lane space: 'add' (a point there) or 'fit' (zoom to fit; settings lanes.dblClick). */
  get dblClick() { return this.app.settings.get('lanes.dblClick') === 'fit' ? 'fit' : 'add'; }
  /** paw-5zpf: the selection mode (elements.js MODES; setting lanes.selectMode). */
  get selMode() { return modeOf(this.app.settings.get('lanes.selectMode', 'point')); }
  toggle(key, def) { const s = this.app.settings; s.set(key, !s.get(key, def)); return s.get(key); }

  /** Lane order: the user's order, then any other axes the document has, in the usual axis order. */
  ids() {
    const have = Object.keys(this.app.doc.axes);
    // a stroke only a run plays is not in doc.axes, and its lane stays when another axis is added; a script of other axes alone has none
    if (!have.length || (!have.includes('stroke') && scriptOf(this.app, 'stroke').length)) have.push('stroke');
    const order = this.layout.order.filter((id) => have.includes(id));
    const rest = have.filter((id) => !order.includes(id)).sort((a, b) => (KNOWN_AXES.indexOf(a) + 1 || 99) - (KNOWN_AXES.indexOf(b) + 1 || 99));
    return [...order, ...rest];
  }
  editable(axis) { return !this.flag('locked', axis) && (!this.solo || this.solo === axis); }
  /** Visible ghosts of an axis (tracker runs as they are: on a live shot the script IS the run, paw-x7w7), and on the stroke
   *  the FINAL (lib/finish.js: the points through the live Autorange pass and effects; what plays and exports) whenever it
   *  differs from the points: the lane edits the points, the final follows. */
  ghostsFor(axis) {
    if (this.flag('hidden', axis)) return [];   // a hidden lane draws nothing: its Final and ghosts go with its points
    // the final is what plays, not a ghost: Ghosts off hides the reference scripts and runs, never it (owner 2026-12-18:
    // an Orgasm "not showing" with ghosts off, while the motion preview played it)
    const own = axis === 'stroke' ? finalGhost(this.app) : null;
    if (!this.showGhosts || this.flag('ghostsOff', axis)) return own ? [own] : [];
    const out = (this.app.doc.ghosts || []).filter((g) => g.visible !== false && ghostAxis(g) === axis && g.script?.length && this.shows(g));
    const mk = axis === 'stroke' && !this.ghostView.off.has('machine') ? machineGhost(this.app) : null;   // + the Machine's knot events (marks)
    return [...out, ...(own ? [own] : []), ...(mk ? [mk] : [])];
  }
}

const finals = new WeakMap();
/** The final, handed to the lane with its ghosts (never accepted, never saved; drawn as the full line, render.js isFinal), named by what acts.
 *  Same object while the final keeps its identity. null when the final is the points. */
export function finalGhost(app) {
  const base = scriptOf(app, 'stroke'), fin = finalOf(app);
  if (!base.length || fin === base) return null;
  const c = finals.get(fin);
  if (c) return c;
  const L = layersOf(app.doc), what = [L.autorange && 'autorange', L.effects && `${L.effects} effect${L.effects === 1 ? '' : 's'}`].filter(Boolean).join(' + ');
  const g = { id: 'final', name: `Final (${what}): what plays · you edit the points`, visible: true, script: fin, source: { kind: 'final-preview', axis: 'stroke' } };
  finals.set(fin, g);
  return g;
}

/** paw-k88v: reference ghost ref diffed against the line that plays and publishes (lib/finish.js finalOf: effects applied), so
 *  the project's own published file diffs clean; null without a reference. Tolerance: 2 frames of the video when that is more
 *  than 75 ms. */
export function laneDiff(app, axis, ref) {
  return ref?.script?.length ? refDiff(finalOf(app, axis), ref.script, { fps: app.doc.media?.fps || 0 }) : null;
}

const all = new WeakMap();
/** The lanes state for an app (created on first use). */
export function lanes(app) {
  let s = all.get(app);
  if (!s) { s = rooted(() => new LanesState(app), app); all.set(app, s); }   // paw-b7da: its own root, never the asking component's
  return s;
}
