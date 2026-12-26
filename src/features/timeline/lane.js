// lane.js -- the timeline's rows (the shell flattens arrays and sorts by `order`; the point-editing lanes sit
// around order 50). Each component gets {app, height}. Default stack: Overview, Time, Actions, Shots, Hand edits, the
// Tracker (features/tracking/lane.js, 31.75), Audio, the lanes (the loops: on the Shots strip, paw-llaa).
import Overview from './Overview.svelte';
import Ruler from './Ruler.svelte';
import ScenesLane from './ScenesLane.svelte';
import WaveformLane from './WaveformLane.svelte';
import FxLane from './FxLane.svelte';
import FilmstripLane from './FilmstripLane.svelte';
import ScenesHead from './ScenesHead.svelte';
import ActionsLane from './ActionsLane.svelte';
import ActionsHead from './ActionsHead.svelte';
import { hiddenOf, setHidden, HIDEABLE } from './kinds-hidden.js';
import { RAIL, railHeight, railDepth } from './action-rail.js';
import { handEdits } from './owned-fx.js';
import { timeMenu } from './ruler.js';
import { tl } from './state.svelte.js';

// paw-ef73.7: `modes` = the tabs a row shows in (none: every tab); the Scenes tab is the ruler, the Scenes / Shots strips
// at their usual compact height, the filmstrip (first / last frame per shot) taking the height the point lanes take
// elsewhere (Task 6.2: no Scene and shot chips row; its choices are on the rows' right-click menus). `scrubs`: a press-drag there seeks: the ruler only (test/app-tabs.test.mjs).
const NOT_SCENES = ['track', 'refine', 'review'];
// Task 3.2: `kinds` = the item kinds a row draws (kinds-hidden.js); such a row is on every tab and never folds away: with all its
// kinds hidden it leaves a stub. Expanded, the Actions row is its lanes' sum (action-rail.js railHeight: a hidden kind, the base too, a stub).
const actionsExtra = (app) => { const open = !!app.settings.get('timeline.actionsExpanded'); return railHeight(open, hiddenOf(app), open ? railDepth(app.doc.timeline) : 1) - RAIL.ROW_H; };

/** A checkbox per hideable kind (kinds-hidden.js; checked = shown): the row's own rows in its header's right-click menu. */
const kindItems = (app, kinds) => kinds.map((k) => ({ type: 'checkbox', label: HIDEABLE[k], checked: !hiddenOf(app).has(k), run: () => setHidden(app, [k], !hiddenOf(app).has(k)) }));

/** What the row's name says on hover (Timeline.svelte reads `tip` first, then this, so a row from another feature has one too). */
export const ROW_TIPS = {
  'timeline.overview': 'Speed of the whole video; drag to pan and zoom',
  'timeline.ruler': 'Ruler with cuts, repeated frames and fades',
  'timeline.actions': 'Actions, secondary actions, modifiers and moments',
  'timeline.scenes': 'Shots between cuts, with their cameras',
  'timeline.filmstrip': 'First and last frame of each shot',
  'timeline.fx': 'Patches and nudges made by hand',
  tracking: 'Signals and confidence of the visible runs',
  'timeline.waveform': 'Waveform of the video\u2019s audio',
};

export const ROW_SPLIT_TIP = 'Drag to resize the row; double-click for the default';

// `menu(app)`: the row's own rows in the right-click menu of its header (commands-view.js rowMenu puts the title above them and Hide, Reset height and Rows below)
// `fixed`: its height follows its content (extra), so no splitter sits under it
export default [
  { id: 'timeline.overview', title: 'Overview', order: 10, height: 44, modes: NOT_SCENES, component: Overview },
  { id: 'timeline.ruler', title: 'Time', order: 20, height: 28, scrubs: true, component: Ruler, menu: (app) => timeMenu(app, tl) },
  { id: 'timeline.actions', title: 'Actions', order: 28, height: RAIL.ROW_H, fixed: true, extra: actionsExtra, head: ActionsHead, kinds: ['base', 'secondary', 'modifiers', 'moments'], component: ActionsLane,
    menu: (app) => [...kindItems(app, ['base', 'secondary', 'modifiers', 'moments']), { separator: true },
      { type: 'checkbox', label: 'One lane per kind', checked: !!app.settings.get('timeline.actionsExpanded'), run: () => app.settings.set('timeline.actionsExpanded', !app.settings.get('timeline.actionsExpanded')) }] },
  { id: 'timeline.scenes', title: 'Shots', order: 30, height: 44, kinds: ['shots'], component: ScenesLane, head: ScenesHead, headTitle: '', menu: (app) => kindItems(app, ['shots']) },
  // the Scenes tab: the shots as pictures (select / move cuts; hover scrubs, a drag does not)
  { id: 'timeline.filmstrip', title: 'Shots (frames)', headTitle: 'Frames', order: 30.2, height: 'fill', minHeight: 24, modes: ['scenes'], component: FilmstripLane },
  // paw-bmlb6.3: the hand edits (Patch, Nudge), only while there are any (the doc's, so a drag moves no row); every other modifier is a
  // mark on the Actions row. Not on the Scenes tab (owner 2026-12-05: the Scenes tab is cuts and shots only)
  { id: 'timeline.fx', title: 'Hand edits', order: 31, height: 20, modes: NOT_SCENES, component: FxLane, visible: (app) => handEdits(app.doc.fx).some((e) => e.id !== tl.dropping) },
  // paw-z1b9: no Range row: Autorange's band is on the stroke lane (RangeOverlay), its policy on the Inspector's Range page
  // paw-llaa: no Loops row: the loops are drawn on their shots (ScenesLane), their preferred frames on the ruler
  // hidden when the probe says the media has no audio track (hasAudio null = unknown: shown, the lane hints)
  { id: 'timeline.waveform', title: 'Audio', order: 48, height: 36, modes: NOT_SCENES, component: WaveformLane, visible: (app) => app.doc.media?.hasAudio !== false },
  // no hint line (paw-idb5): its keys are F1's "Here" section (palette/here.js), what the pointer is over shows in the status bar
];
