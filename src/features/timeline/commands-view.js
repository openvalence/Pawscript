// commands-view.js -- timeline view / navigation commands.
import { tl, listOf } from './state.svelte.js';
import lanes from './lane.js';
import trackingLane from '../tracking/lane.js';
import { rowsIn } from '../../app/layout.svelte.js';
import { repeatsShown } from './repeats.svelte.js';
import { transitionsShown } from './transitions.svelte.js';
import { jumpCut } from './commands-scenes.js';
import { frameCursorMode } from './frame-cursor.js';
import { framesView } from './ticks.js';
import { guard } from '../../app/commands.js';
import { hiddenOf, setHidden, rowState } from './kinds-hidden.js';
import { playheadFrameStart } from '../../lib/lane.js';

const zoomTo = (app, t0, t1) => { const pad = (t1 - t0) * 0.03; app.setView({ start: t0 - pad, span: t1 - t0 + 2 * pad }); };
const now = (app) => playheadFrameStart(app.player);

const before = new WeakMap();   // app -> the view before "Zoom to frames", for the way back (paw-0zfa: each tab its own)
/** Shift+Z (paw-ef73.18): the timeline zoomed around the playhead until frames are ~12 px wide (ticks.js framesView); again
 *  (still zoomed in that far): back to the view before. The rows' width: the Time ruler's. */
export function zoomFrames(app) {
  const w = globalThis.document?.querySelector('[data-tl-lane="ruler"]')?.clientWidth || 1000, fm = app.player.frameMs || 1000 / 30, b = before.get(app);
  if (b && (fm / app.view.span) * w >= 9) { app.setView(b); before.delete(app); return; }
  before.set(app, app.view);
  app.setView(framesView(w, fm, now(app)));
}

// A row's hide / show. A kinds row (Actions, Shots) hides / shows its kinds on every tab (kinds-hidden.js); any other row folds on this tab
// (layout.setRow collapsed), which needs the shell's Layout (app.layout).
const isShown = (app, r) => rowState(r, hiddenOf(app), app.layout?.row?.(r.id).collapsed) === 'shown';
export function showRow(app, r, on) {
  if (r.kinds) { setHidden(app, r.kinds, !on); return; }
  const lay = app.layout;
  if (!lay?.setRow) { app.toast('Lane toggling is not available here', 'warn'); return; }
  lay.setRow(r.id, { collapsed: !on });
}

/** The right-click menu of a row's header (app/Timeline.svelte): the row's title, its own rows (lane.js `menu`), Hide, Reset height,
 *  Rows (every row of this tab as a checkbox, then the Rows panel), Reset rows. `rows`: the rows of this tab (rowsIn), fill rows left out. */
export function rowMenu(app, r, rows) {
  const lay = app.layout, mine = r.menu?.(app) ?? [], shown = isShown(app, r);
  return [
    { section: r.title },
    ...(mine.length ? [...mine, { separator: true }] : []),
    { label: `${shown ? 'Hide' : 'Show'} ${r.title}`, help: 'timeline#the-menu-of-a-row/hide-or-show-with-the-name-of-the-row', run: () => showRow(app, r, !shown) },
    { label: 'Reset height', disabled: lay.row(r.id).height == null, run: () => lay.setRow(r.id, { height: null }) },
    { separator: true },
    { label: 'Rows', help: 'timeline#the-menu-of-a-row/rows', items: [
      ...rows.map((x) => ({ type: 'checkbox', label: x.title, checked: isShown(app, x), run: () => showRow(app, x, !isShown(app, x)) })),
      { separator: true },
      { label: 'Rows panel…', help: 'interface#rows', run: () => app.showPanel?.('timeline.rows') },
    ] },
    { label: 'Reset rows to this tab’s default', help: 'timeline#the-menu-of-a-row/reset-rows-to-this-tabs-default', run: () => lay.resetRows() },
  ];
}

// One "Show the <row> row" toggle per row of any feature, but the fill rows (the lanes: they hold the work, never hidden). `when`: the row
// is on this tab; `checked`: it is shown here.
const toggled = [...lanes, trackingLane].filter((l) => l.height !== 'fill');
const onTab = (l) => guard((app) => rowsIn([l], app).length > 0, 'This row is not on this tab');

export default [
  // D1: the cycles are radio groups in View › Time and frames (the Time row's right-click has the same rows: ruler.js timeMenu)
  ...[['time', 'Timecode'], ['frames', 'Frames']].map(([v, label]) => ({ id: 'timeline.view.time.' + v, title: `Time shown as: ${label}`, menu: 'View', group: 'timeline',
    radio: ['Time and frames', 'Time shown as'], checked: () => (tl.timeMode === 'frames') === (v === 'frames'), run: () => { tl.timeMode = v; } })),
  ...[['off', 'Off', 'No gray frame cursor'], ['ruler', 'Ruler only', 'The gray cursor shows on the ruler'], ['full', 'Every row', 'The gray cursor runs through every row']].map(([v, label, tip]) => ({
    id: 'timeline.view.frameCursor.' + v, title: `Frame cursor: ${label}`, menu: 'View', group: 'timeline', radio: ['Time and frames', 'Frame cursor'], tip,
    checked: (app) => frameCursorMode(app.settings.get('timeline.frameCursor', 'full')) === v, run: (app) => app.settings.set('timeline.frameCursor', v) })),
  { id: 'timeline.view.repeats', title: 'Ruler: repeated frames', menu: 'View', group: 'timeline', checked: (app) => repeatsShown(app),
    run: (app) => { const on = !repeatsShown(app); app.settings.set('timeline.repeats', on); app.toast(on ? 'Repeated frames shown on the ruler' : 'Repeated frames hidden', 'quiet'); } },
  { id: 'timeline.view.transitions', title: 'Ruler: fades and dissolves', menu: 'View', group: 'timeline', checked: (app) => transitionsShown(app),
    run: (app) => { const on = !transitionsShown(app); app.settings.set('timeline.transitions', on); app.toast(on ? 'Fades and dissolves shown' : 'Fades and dissolves hidden', 'quiet'); } },
  // paw-ef73.11: was on the Scenes row's right-click
  { id: 'timeline.view.sceneGuides', title: 'Lanes: guide lines at the cuts', menu: 'View', group: 'timeline', checked: (app) => app.settings.get('timeline.sceneGuides', true) !== false,
    run: (app) => { const on = app.settings.get('timeline.sceneGuides', true) === false; app.settings.set('timeline.sceneGuides', on); app.toast(on ? 'Cut guide lines shown' : 'Cut guide lines hidden', 'quiet'); } },
  { id: 'timeline.zoom.scene', title: 'Zoom to the shot at the playhead', keys: ['Alt+Shift+Z'], menu: 'View', group: 'timeline-zoom',
    when: guard((app) => listOf(app, 'shots').length > 0, 'Open a video first'), run: (app) => {
      const t = now(app), ss = listOf(app, 'shots'), s = ss.find((x) => t >= x.start_ms && t < x.end_ms) ?? ss[ss.length - 1];
      zoomTo(app, s.start_ms, s.end_ms);
    } },
  { id: 'timeline.zoom.frames', title: 'Zoom to frames (again: back)', keys: ['Shift+Z'], menu: 'View', group: 'timeline-zoom',
    tip: 'Each frame a numbered cell on the ruler', run: zoomFrames },
  { id: 'timeline.cut.next', title: 'Next cut', keys: ['Shift+PageDown'], menu: 'Play', group: 'jump', run: (app) => jumpCut(app, 1) },
  { id: 'timeline.cut.prev', title: 'Previous cut', keys: ['Shift+PageUp'], menu: 'Play', group: 'jump', run: (app) => jumpCut(app, -1) },
  ...toggled.map((l) => ({ id: 'timeline.toggle.' + l.id.split('.').pop(), title: `Show the ${l.title} row`, menu: 'View', group: 'rows', when: onTab(l), checked: (app) => isShown(app, l), run: (app) => showRow(app, l, !isShown(app, l)) })),
  { id: 'timeline.rows.panel', title: 'Rows panel…', menu: 'View', group: 'rows', run: (app) => app.showPanel?.('timeline.rows') },
];
