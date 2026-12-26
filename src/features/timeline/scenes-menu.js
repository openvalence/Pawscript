// scenes-menu.js -- the Scenes row's right-click (paw-ef73.11: short, and about structure). Pure: what the click hit
// and the actions in, kit MenuItems out (test/scenes-menu.test.mjs). Structure only: scenes, shots, cuts, cutaways. One
// short label per item, the explanation in its tip, its key when it has one; an item that cannot apply to what was
// clicked is left out, not grayed.
// paw-bmlb6.3: its Modifier submenu is the add menu's list, over the shots clicked. What used to be here lives on its own home:
//   the shot's type, cutaway, X-ray and angle: shotMenu below (Task 6.2: the Scene and Shot chips went);
//   modifiers: that submenu and the Actions row; Spurts from balls: the balls row; guide lines: View menu.
// paw-2lp7.5: no new scene / merge scenes / own scene here. Task 2.1: the action region items (select the action's shots,
// one action over the selection, select an action in this shot, the X-ray kind) went with the action strip. Task 2.2: the
// camera move / cut choice, One action with cutaways between and the proposed cutaway went with the scene merges. Task 4.4:
// one shot's menu opens on its own items (shotMenu: its camera, its cutaway, X-ray, its angle); a right-click on
// a cutaway's inset is its menu (insetMenu).
import { SHOT_TYPES } from './shotlist.js';
import { TAG, sceneTags } from './acts.js';
import { typeShown } from './shot-insets.js';

// F1 on a row: its place in the guide (the kit menu's `help`), where its label alone would find another thing or none
const SHOT = 'timeline#what-a-shot-is', CUT = 'timeline#correct-a-cut', FADES = 'timeline#fades-and-dissolves';

/**
 * m: {
 *   tab: 'scenes' | 'track' | 'refine' | 'review',
 *   target: 'shot' | 'cutaway' | 'multi' (a right-click on a shot / a selection) | 'cut' (a right-click on a cut),
 *   title: the section heading ('Scene 3', 'Shot 3.2', 'Shots 2.1–3.2', 'Cut'),
 *   can: {fadeIn, fadeOut (the shot has none: add one), dissolve (nothing fades at the cut: add one), removeIn, removeOut (it has one), zoom, cut, shotNext, shotPrev, describe, described, cutaway,
 *     mergeShots, merge (a cut's merge)} booleans,
 *   n: selected shots, cutaway: {kind: a shot kind | '' (every selected shot's, '' = plain or
 *     mixed), flow: 'continue' (an action is marked under it) | 'mute' | '', timing (the bridge's timing option on all of them)}, fx: MenuItem[] (the
 *     Modifier submenu: add-menu.js modifierItems) | null,
 *   shot: MenuItem[] (one shot's own items: shotMenu), first in a 'shot' / 'cutaway' menu,
 *   inset: MenuItem[] (a right-click on one of its insets: insetMenu) before them all; a cutaway inset's items replace the shot's own
 *     Cutaway submenu,
 *   accept: {label, tip} (paw-x7w7: Bake, the shot plays live points) | null,
 *   top: [{label, tip, run}] (paw-hrsk: 'Checked: hide this' on a low-confidence hatch), first, any target,
 *   keys: (commandId) => the key text | undefined,
 * }
 * act: {itemId: () => void}. -> MenuItem[] (each row carries its id and the command it mirrors as `cmd`).
 */
export function scenesRowMenu(m, act) {
  const HELP = { zoom: `${SHOT}/zoom-to-shot`, shotPrev: `${SHOT}/delete`, mergeShots: `${SHOT}/merge-with-the-next-shot`, timing: 'timeline#cutaways/tracked', fadeIn: FADES, fadeOut: FADES, dissolve: FADES, removeIn: `${FADES}/remove-it`, removeOut: `${FADES}/remove-it`,
    removeFade: `${FADES}/remove-it`, setLength: `${FADES}/type-its-length`, go: `${CUT}/go-to-the-cut`, earlier: `${CUT}/move-a-frame-earlier-move-a-frame-later`, later: `${CUT}/move-a-frame-earlier-move-a-frame-later`, merge: `${CUT}/merge-across` };
  const c = m.can || {}, key = (id) => (id && m.keys?.(id)) || undefined;
  // paw-ef73.18: in the Shots tab an item shows the single key that does the same (commands-scenes.js timeline.key.*)
  const sk = (id, other) => (m.tab === 'scenes' ? id : other);
  // a key is shown only where it works: Delete, Alt+C and the nudge keys need the Shots tab or the Shots row's focus (commands-scenes.js)
  const where = (id) => (m.tab === 'scenes' ? id : undefined);
  const it = (on, id, label, tip, cmd, x) => (on ? [{ id, label, tip, cmd, help: HELP[id], shortcut: key(cmd), run: act[id], ...x }] : []);
  const zoom = it(c.zoom, 'zoom', m.target === 'multi' ? 'Zoom to selection' : 'Zoom to shot', 'Fit it in the timeline', m.target === 'multi' ? 'lanes.zoomSelection' : 'timeline.zoom.scene');

  const next = it(c.shotNext, 'shotNext', 'Merge with the next shot', 'Remove the cut after this shot', 'timeline.shot.merge');
  const prev = it(c.shotPrev, 'shotPrev', 'Delete', 'Remove the cut before this shot', where('lanes.delete'));
  const cut = it(c.cut, 'cut', 'Cut here', 'Split the shot at this point', sk('timeline.key.cut', 'timeline.shot.split'));
  // Task 2.4: the cutaway on / off, then the bridge's timing option where it continues (an action is marked under it). Task
  // 4.4: on a selection only (one shot: its Cutaway submenu)
  const kind = m.cutaway?.kind || '', flow = m.cutaway?.flow || '';
  const cutaway = [
    ...it(c.cutaway, 'cutaway', 'Cutaway', 'Not the act on screen: not tracked', where('timeline.shot.cutaway'), { checked: kind === 'cutaway' }),
    ...it(kind === 'cutaway' && flow === 'continue', 'timing', 'Tracked', CUT_CHOICES[1][2], 'timeline.shot.bridge.timing', { checked: !!m.cutaway?.timing }),
  ];
  const describe = it(c.describe, 'describe', c.described ? 'Describe again' : 'Describe', 'Tag the shot and lay its actions on the Actions row', 'track.describeScene');
  // paw-ef73.22: a fade is added here (and by the commands), then adjusted by its grip: one item per edge, only where the shot has none
  const both = !c.fadeIn && !c.fadeOut && c.removeIn && c.removeOut, dis = (side) => m.fadeKind?.[side] === 'dissolve';
  const dissolve = it(c.dissolve, 'dissolve', 'Dissolve', 'A 1 s dissolve over the cut; drag its grips to adjust', 'timeline.fade.addDissolve');
  const fades = [
    ...it(c.fadeIn, 'fadeIn', 'Fade in', 'A 0.3 s fade at the start of the shot; drag its grip to adjust', 'timeline.fade.addIn'),
    ...it(c.fadeOut, 'fadeOut', 'Fade out', 'A 0.3 s fade at the end of the shot; drag its grip to adjust', 'timeline.fade.addOut'),
    ...dissolve,
    ...it(c.removeIn, 'removeIn', dis('in') ? (both ? 'Remove dissolve in' : 'Remove dissolve') : both ? 'Remove fade in' : 'Remove fade', 'The shot fades in no more (or drag the grip back onto its edge)'),
    ...it(c.removeOut, 'removeOut', dis('out') ? (both ? 'Remove dissolve out' : 'Remove dissolve') : both ? 'Remove fade out' : 'Remove fade', 'The shot fades out no more (or drag the grip back onto its edge)'),
  ];
  // Bake makes the live points permanent, Unbake gives them back to their run (one row each, only where it applies)
  const bake = [
    ...(m.accept ? [{ id: 'accept', label: m.accept.label, tip: m.accept.tip, run: act.accept }] : []),
    ...(m.unbake ? [{ id: 'unbake', label: m.unbake.label, tip: m.unbake.tip, cmd: 'tracking.unbake', run: act.unbake }] : []),
  ];
  const fx = m.fx?.length ? [{ id: 'fx', label: 'Modifier', tip: 'Shapes the strokes over what was clicked', items: m.fx }] : [];
  // a shot's own items, flat from shotMenu (the Inspector lists the same), grouped here under their headings: the camera (the type
  // radios), then the Cutaway submenu, then what is left (Ending, X-ray, Angle)
  const own = (m.shot || []).filter((r) => !(r.id === 'cutawayMenu' && m.inset?.some((x) => x.id === 'cut-none')));
  const camera = own.filter((r) => /^type-/.test(r.id || '')), cutawayMenu = own.filter((r) => r.id === 'cutawayMenu').map((r) => ({ ...r, shortcut: where('timeline.shot.cutaway') && r.shortcut }));
  const rest = own.filter((r) => !/^type-|^cutawayMenu/.test(r.id || '') && !r.separator);
  const cameraMenu = camera.length ? [{ id: 'camera', label: 'Camera', tip: 'What the camera does in the shot', items: camera }] : [];
  const plays = m.plays?.length ? [{ id: 'plays', label: 'What it plays', tip: 'The run and the channel that play this shot', items: m.plays }] : [];
  let groups;
  switch (m.target) {
    case 'shot': case 'cutaway': groups = [m.inset || [], [...plays, ...cameraMenu, ...cutawayMenu], rest, [...zoom], [...cut], fades, [...describe, ...fx], bake, [...next, ...prev]]; break;
    case 'multi': groups = [[...zoom, ...fx], it(c.mergeShots, 'mergeShots', m.mergeLabel || `Merge ${m.n} shots`, m.mergeTip || 'Remove every cut between the selected shots', where('lanes.delete')), cutaway, bake]; break;
    case 'cut': groups = [
      it(c.go, 'go', 'Go to the cut', 'Put the playhead on its frame'),
      it(c.earlier, 'earlier', 'Move a frame earlier', 'Move the cut one frame earlier', where('timeline.key.nudgeEarlier')),
      it(c.later, 'later', 'Move a frame later', 'Move the cut one frame later', where('timeline.key.nudgeLater')),
      dissolve,
      it(c.merge, 'merge', 'Merge across', 'Remove the cut, so the two shots become one', where('lanes.delete'))]; break;
    case 'fade': groups = [it(c.removeFade, 'removeFade', dis('in') ? 'Remove the dissolve' : 'Remove the fade', 'A detected one stays hidden'), it(c.setLength, 'setLength', 'Set the length…', 'Its length in frames or seconds')]; break;
    default: groups = [];
  }
  const out = [{ section: m.title, help: { cutaway: 'timeline#cutaways', cut: CUT, fade: FADES }[m.target] || SHOT }];
  groups.unshift((m.top || []).map((x, k) => ({ id: `top${k}`, ...x })));   // paw-hrsk: what is drawn under the pointer first (a hatch's Checked)
  for (const g of groups.filter((g) => g.length)) out.push(...(out.length > 1 ? [{ separator: true }] : []), ...g);
  return out;
}

/** The rows of a menu that do something (not sections / separators). */
export const menuRows = (items) => items.filter((x) => !x.section && !x.separator);

// ---- Task 4.4: one shot's own items, and an inset's menu ----
// the stored modes stay 'scene' and 'timing'; the words are Bridged and Tracked on every surface (shot-insets.js CUT_WORD, shot-acts.js)
const CUT_CHOICES = [['scene', 'Bridged', 'Motion carried from the action underneath'],
  ['timing', 'Tracked', 'Turn times from this shot, depth from around it']];
const ANGLES = Object.keys(TAG).filter((id) => TAG[id].cat === 'angle');
const idOf = (e) => (typeof e === 'string' ? e : e?.id);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
/** The cutaway's two choices as radios (mode: the shot's), act.cutaway(mode). */
const cutRadios = (mode, act) => CUT_CHOICES.map(([id, label, tip]) => ({ id: `cut-${id}`, label, tip, type: 'radio', checked: mode === id, run: () => act.cutaway?.(id) }));
const ENDING_ITEMS = [['intro', 'Intro', 'Before the first action; generated, not tracked'], ['outro', 'Outro', 'After the action, nobody in frame; generated'],
  ['after', 'After', 'After the action, bodies in frame; generated'], ['none', 'None', 'No ending; the shot is tracked']];
/** A shot's ending picks (read.js markEnding): four radios (`shown`: the ending word it shows, 'none' for no word) and, once he
 *  picked (`own`: shot.ending), Back to the guess. act.ending(pick | null). The ending word's menu and the shot's Ending submenu. */
export const endingItems = (shown, own, act = {}) => [
  ...ENDING_ITEMS.map(([v, label, tip]) => ({ id: `ending-${v}`, label, tip, help: `timeline#endings/${v}`, type: 'radio', checked: v === shown, run: () => act.ending?.(v) })),
  ...(own ? [{ separator: true }, { id: 'ending-guess', label: 'Back to the guess', help: 'timeline#endings/back-to-the-guess', tip: 'Let the timeline decide again', run: () => act.ending?.(null) }] : []),
];

/**
 * Shot i's own items: its camera (SHOT_TYPES as radios, POV with the roster's name; the set one again: back to the detected camera), its cutaway, its ending
 * (endingItems: reachable on a shot that shows no ending word), X-ray and its angle. o: {names: {c1, c2}, keys, ending: the
 * ending word it shows ('none': none)}. act: {type(id | null), cutaway(mode | null), ending(pick | null),
 * tag(tag, on) (X-ray; an angle on, the set one off for None: tag null when none is)}.
 * -> MenuItem[]
 */
export function shotMenu(shots, i, { names = {}, keys, ending = 'none' } = {}, act = {}) {
  const s = shots?.[i] || {}, tags = (s.tags || []).map(idOf), angle = ANGLES.find((a) => tags.includes(a)) ?? null, xray = sceneTags(s).includes('internal');   // his, else Describe's
  const shown = typeShown(s);   // what the Shots row says, his or not
  const types = Object.entries(SHOT_TYPES).map(([id, T]) => ({ id: `type-${id}`, label: T.who ? `${T.label} · ${names[T.who] ?? ''}` : T.label, icon: T.icon,
    tip: id === shown && s.type !== id ? 'Read from the video, not set; a click sets it' : T.tip, type: 'radio', checked: id === shown, run: () => act.type?.(s.type === id ? null : id) }));
  return [
    ...types,
    { separator: true },
    { id: 'cutawayMenu', label: 'Cutaway', tip: 'Not the act on screen: not tracked', cmd: 'timeline.shot.cutaway', shortcut: keys?.('timeline.shot.cutaway'), items: [
      ...cutRadios(s.cutaway, act),
      { id: 'cut-none', label: 'Not a cutaway', tip: 'The act on screen: tracked', type: 'radio', checked: !s.cutaway, run: () => act.cutaway?.(null) },
    ] },
    { id: 'ending', label: 'Ending', tip: "Set the shot's ending; Fusion track generates ending shots", items: endingItems(ending, s.ending, act) },
    { id: 'xray', label: 'X-ray view', tip: TAG.internal.tip, type: 'checkbox', checked: xray, run: () => act.tag?.('internal', !xray) },
    { id: 'angle', label: 'Angle', tip: 'The angle the shot is seen from', items: [
      ...ANGLES.map((a) => ({ id: `angle-${a}`, label: cap(TAG[a].label), help: `${SHOT}/angle`, tip: TAG[a].tip, type: 'radio', checked: angle === a, run: () => act.tag?.(a, true) })),
      { id: 'angle-none', label: 'None', help: `${SHOT}/angle`, tip: 'Not set: the detected angle, if any', type: 'radio', checked: !angle, run: () => act.tag?.(angle, false) },   // none set: refused, the caller says so
    ] },
  ];
}

/** A right-click on a cutaway's inset (shot-insets.js insetAt), its mode; act: {cutaway(mode | null)}. -> MenuItem[] */
export const insetMenu = (mode, act = {}) => [...cutRadios(mode, act), { separator: true }, { id: 'cut-none', label: 'Not a cutaway', tip: 'The act on screen: tracked', run: () => act.cutaway?.(null) }];

