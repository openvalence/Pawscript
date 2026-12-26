// Image labeling for the seeder (paw-714j). The keys work only inside the workspace (while it is open the shell admits
// only these, the Groups tool's own and the palette: app/commands.js gate). Space stays play / pause everywhere (here: nothing).
// Skip is L (later): K is the Groups tool's knot brush here too (paw-k393).
import { labelingFor } from './workspace.svelte.js';
import { guard, whyOf } from '../../app/commands.js';

const on = guard((app) => !!app.labeling?.on, 'Only while labeling images');
const ws = (app) => app.labeling;
// an older taxonomy's set: nothing is painted, trained or sorted in it
const editable = guard((app) => !ws(app)?.readOnly, 'Older set: label in v3');
const free = guard((app) => on(app) && ws(app).ready && editable(app) && !ws(app).G.draft && !ws(app).G.xf && !ws(app).G.picker, (app) => whyOf(app, on, editable));
const onEditable = guard((app) => on(app) && editable(app), (app) => whyOf(app, on, editable));
/** The mouse's back / forward buttons (event.button) -> the command they run: the same as the arrow keys. */
export const MOUSE_NAV = { 3: 'labeling.prev', 4: 'labeling.next' };
// moving on works while an image is still loading (fast presses of next must not be dropped); painting and the rest wait for it
const nav = (app) => on(app) && !ws(app).G.draft && !ws(app).G.xf && !ws(app).G.picker;
export default [
  { id: 'labeling.open', title: 'Label images for the suggestions…', menu: 'File', group: 'open', when: guard((app) => !on(app), 'Already labeling images'), run: (app, args) => labelingFor(app).enter(args?.folder) },
  { id: 'labeling.openFolder', title: 'Label images in another folder…', menu: 'File', group: 'open', when: guard((app) => !on(app), 'Already labeling images'), run: (app) => labelingFor(app).enter(undefined, { pick: true }) },
  { id: 'labeling.folder', title: 'Labeling: open another folder…', hidden: true, when: on, run: (app) => ws(app).changeFolder() },
  { id: 'labeling.leave', title: 'Leave image labeling', menu: 'File', group: 'open', keys: ['Ctrl+Shift+L'], when: on, run: (app) => ws(app).leave() },
  { id: 'labeling.next', title: 'Labeling: next image', keys: ['ArrowRight'], hidden: true, when: (app) => nav(app) && ws(app).index < ws(app).images.length - 1, run: (app) => ws(app).next() },
  { id: 'labeling.prev', title: 'Labeling: previous image', keys: ['ArrowLeft'], hidden: true, when: (app) => nav(app) && ws(app).index > 0, run: (app) => ws(app).prev() },
  { id: 'labeling.done', title: 'Labeling: confirm the names on this image', keys: ['Enter'], hidden: true, when: free, run: (app) => ws(app).done({ next: false }) },
  // paw-m3b6, G14: Done, next is the one "next unlabeled" (the bar's button and U; Enter only confirms the names)
  { id: 'labeling.doneNext', title: 'Labeling: done, next unlabeled image', keys: ['U'], hidden: true, when: free, run: (app) => ws(app).done() },
  { id: 'labeling.skip', title: 'Labeling: skip this image for later', keys: ['L'], hidden: true, when: (app) => nav(app) && !!ws(app).current, run: (app) => ws(app).skip() },
  { id: 'labeling.clearSkips', title: 'Labeling: clear skips', when: guard((app) => on(app) && ws(app).skipped.size > 0, (app) => whyOf(app, on) || 'No skipped images'), run: (app) => ws(app).clearSkips() },
  { id: 'labeling.none', title: 'Labeling: nothing to label in this image', keys: ['N'], hidden: true, when: free, checked: (app) => !!ws(app)?.none, run: (app) => ws(app).toggleNone() },
  { id: 'labeling.complete', title: 'Labeling: fully labeled on / off', keys: ['Y'], hidden: true, when: free, checked: (app) => !!ws(app)?.complete, run: (app) => ws(app).toggleComplete() },
  { id: 'labeling.shuffle', title: 'Labeling: shuffled / folder order', keys: ['Shift+O'], hidden: true, when: on, checked: (app) => !!ws(app)?.shuffle, run: (app) => ws(app).setShuffle(!ws(app).shuffle) },
  { id: 'labeling.duos', title: 'Labeling: skip solo', keys: ['Shift+D'], hidden: true, when: onEditable, checked: (app) => !!ws(app)?.duos, run: (app) => ws(app).setDuos(!ws(app).duos) },
  { id: 'labeling.cards', title: 'Labeling: character cards on / off', keys: ['C'], hidden: true, when: on, checked: (app) => !!ws(app)?.cardsOn, run: (app) => ws(app).setCards(!ws(app).cardsOn) },
  { id: 'labeling.maskClose', title: 'Labeling: close the mask chain', keys: ['Escape'], hidden: true, when: (app) => on(app) && !!ws(app).maskOn, run: (app) => ws(app).setMask(false) },
  { id: 'labeling.layers', title: 'Labeling: layer strip on / off', keys: ['Shift+V'], hidden: true, when: on, checked: (app) => !!ws(app)?.layersOn, run: (app) => ws(app).setLayers(!ws(app).layersOn) },
  // the same key as tracking.skeleton (the video tool's skeleton layer)
  { id: 'labeling.skeleton', title: 'Labeling: skeleton on / off', keys: ['Shift+Y'], hidden: true, when: on, checked: (app) => !!ws(app)?.skeletonOn, run: (app) => ws(app).setSkeleton(!ws(app).skeletonOn) },
  { id: 'labeling.sortNext', title: 'Labeling: sort the next 100 (duos first)', hidden: true, when: guard((app) => onEditable(app) && !!ws(app).current, (app) => whyOf(app, on, editable)), run: (app) => ws(app).sortNext() },
  { id: 'labeling.useV3', title: 'Labeling: label in v3', hidden: true, when: (app) => on(app) && ws(app).readOnly, run: (app) => ws(app).useV3() },
  { id: 'labeling.startFrom', title: 'Labeling: start from a label in another set', hidden: true, when: free, run: (app, args) => ws(app).startFrom(args?.id) },
  { id: 'labeling.reshuffle', title: 'Labeling: reshuffle', hidden: true, when: on, run: (app) => ws(app).reshuffle() },
  { id: 'labeling.train', title: 'Labeling: train the suggestions on these labels', hidden: true, when: guard((app) => onEditable(app) && !ws(app).training, (app) => whyOf(app, on, editable)), run: (app) => ws(app).train() },
  { id: 'labeling.suggest', title: 'Labeling: suggest groups on this image', keys: ['Shift+S'], hidden: true, when: free, run: (app) => ws(app).suggest() },
  { id: 'labeling.sameParts', title: 'Labeling: same parts as the last image', keys: ['R'], hidden: true, when: free, run: (app) => ws(app).sameParts() },
];
