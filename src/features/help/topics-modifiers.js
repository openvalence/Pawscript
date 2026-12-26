// The Modifiers panel, the modifier's card (FxEditor.svelte, in the Inspector and over the timeline), its menus, and the handles of the
// selected modifier on the stroke lane. The guide has a section for each kind with a row for each value and each look: which one is
// read from the same tables as the window (lib/fx.js, lib/fx-looks.js), so a new value or look only needs its row in the guide.
import { fxSchema } from '../../lib/fx.js';
import { LOOKS, LOOK_KINDS, fxKindOf, isOwn, kindLabel } from '../../lib/fx-looks.js';
import { slug } from './md.js';

const REF = 'modifiers-reference#', KINDS = Object.keys(LOOK_KINDS);
/** the section of a look kind */
export const home = (kind) => REF + slug(kindLabel(kind));
const CARD = (kind) => `[data-testid=fx-card][data-kind=${kind}]`;
const SPURTS = ['amount', 'swing', 'count', 'decay'];   // an Orgasm's spurts have the values of a Spurt
const ONCE = { wink: 'throb', pullout: 'insertion' };      // told once in the guide, at the other one
/** value `key` of a look kind -> its row (mod-menu.js reads it too) */
export function rowOf(kind, key) {
  const k = kind === 'orgasm' && SPURTS.includes(key) ? 'spurt' : ONCE[kind] ?? kind, s = fxSchema(fxKindOf(k)).find((q) => q.key === key);
  return s && `${home(k)}/${slug(s.label)}`;
}
// the handles of a card's curve (fx-edit.js) and of the lane (fx-handles.js) that write a value
const DOTS = REF + 'push-in/the-path';
const HANDLES = {
  wriggle: ['rate', 'slip', 'slipEnd', 'from', 'count'], flick: ['short', 'hit', 'bounce', 'count', 'decay', 'spacing'], slap: ['short', 'bounce', 'count', 'decay', 'spacing'], bumping: ['short', 'hit', 'bounce', 'count', 'decay', 'spacing'],
  shudder: ['size', 'rate', 'lasts', 'reach'], grind: ['at', 'size', 'rate', 'uneven'], tremolo: ['rate', 'depth'],
  throbbing: ['period', 'amount', 'attack', 'release', 'double'], winking: ['period', 'amount', 'attack', 'release', 'double'], throb: ['amount', 'attack', 'release', 'double'], wink: ['amount', 'attack', 'release', 'double'],
  knotting: ['lo', 'hi', 'knotOut', 'popTo', 'knotIn', 'press', 'variation'], tie: ['from', 'lo', 'knotOut', 'popTo', 'knotIn', 'press', 'push', 'pressTakes', 'popAt', 'settle', 'pullOut'], untie: ['knotOut', 'knotIn', 'popTo', 'pull', 'tugs', 'tugAmp', 'popAt', 'settle', 'to'],
  orgasm: ['lo', 'hi', ...SPURTS], spurt: [...SPURTS, 'vel'], shape: ['inFrac', 'accelIn', 'accelOut', 'dwellTop', 'dwellBottom', 'lo', 'hi'], smooth: ['window'], speedLimit: ['maxSpeed'],
  amplitude: ['factor'], offset: ['amount'], double: ['factor'], halve: ['factor'], timeShift: ['dt'], humanize: ['amount'],
};
const values = KINDS.flatMap((k) => (HANDLES[k] || []).map((key) => [k, key, rowOf(k, key)]));

// a kind's look is a row of its section; a name it shares with a value or a button of the section is the later one there
const SECOND = { 'insertion/smooth': 'smooth-1', 'orgasm/pulsing': 'pulsing-1' };
export const lookPlace = (l) => (isOwn(l) ? REF + 'the-modifiers-panel/yours-recent' : `${home(l.kind)}/${SECOND[l.id] ?? slug(l.name)}`);

const FOLD = (name) => `[data-testid=fx-card] [data-fold=${name}]`;
export default {
  areas: [
    { at: '[data-panel="timeline.library"]', title: 'Modifiers panel', topic: 'interface#modifiers', in: ['modifiers-reference#the-modifiers-panel', 'interface#modifiers', 'modifiers-reference#looks', 'modifiers-reference'] },
    // the parts of the card, then the card itself, by the kind it is on
    ...KINDS.map((k) => ({ at: `${CARD(k)} .k-curve, ${CARD(k)} [data-testid=fx-path]`, title: `curve of the ${kindLabel(k)} card`, topic: REF + 'the-card/the-curve', in: [home(k)] })),
    { at: '[data-testid=fx-card] .over', title: 'Over the span', topic: REF + 'over-the-span', in: [REF + 'over-the-span'] },
    { at: FOLD('only'), title: 'Which strokes', topic: REF + 'which-strokes', in: [REF + 'which-strokes'] },
    { at: FOLD('drive'), title: 'Driven by', topic: REF + 'driven-by', in: [REF + 'driven-by', REF + 'timing-from-and-pulses-from'] },
    { at: FOLD('stack'), title: 'Stack here', topic: REF + 'order', in: [REF + 'order'] },
    { at: `${FOLD('spurts')}, [data-testid=spurts-all]`, title: 'Each spurt', topic: REF + 'orgasm/each-spurt', in: [REF + 'orgasm/each-spurt', REF + 'orgasm', REF + 'spurt'] },
    { at: '[data-testid=fx-card] .strip', title: 'looks of the card', topic: REF + 'looks', in: [REF + 'looks', REF + 'the-modifiers-panel'] },
    ...KINDS.map((k) => ({ at: CARD(k), title: `${kindLabel(k)} card`, topic: home(k), in: [home(k), ...(ONCE[k] ? [home(ONCE[k])] : []), REF + 'the-card', REF + 'settings-every-modifier-has', REF + 'the-right-click-menu', 'modifiers#when-it-changes-nothing'] })),
    // the menus of a modifier: the submenus of its right-click menu, the pickers of the card
    { at: '.k-menu[aria-label="Which strokes"]', title: 'Which strokes', topic: REF + 'which-strokes', in: [REF + 'which-strokes'] },
    { at: '.k-menu[aria-label="Driven by"], .k-menu[aria-label="Driven by"] .k-menu', title: 'Driven by', topic: REF + 'driven-by', in: [REF + 'driven-by', REF + 'timing-from-and-pulses-from'] },
    { at: '.k-menu[aria-label="Timing from"], .k-menu[aria-label="Pulses from"]', title: 'Timing from and Pulses from', topic: REF + 'timing-from-and-pulses-from', in: [REF + 'timing-from-and-pulses-from'] },
    { at: '.k-menu[aria-label="Stack"]', title: 'Stack', topic: REF + 'order/stack', in: [REF + 'order'] },
    { at: '.k-menu[aria-label="Look"]', title: 'Look', topic: REF + 'looks', in: ['modifiers-reference'] },
    { at: '.k-menu[aria-label="More"]', title: 'menu of the card', topic: REF + 'the-right-click-menu', in: [REF + 'the-right-click-menu', REF + 'settings-every-modifier-has', REF + 'the-card', REF + 'copy-split-link-and-mute'] },
    { at: '.k-menu[aria-label="Looks"]', title: 'Modifiers panel', topic: REF + 'looks', in: [REF + 'looks'] },
  ],
  things: {
    ...Object.fromEntries(LOOKS.flatMap((l) => [[`[data-look="${l.id}"] .look-hit`, lookPlace(l)]])),
    '[data-look] .look-hit': REF + 'the-modifiers-panel/yours-recent',   // any other look is one he saved
    '[data-look] .look-more': REF + 'looks',
    '[data-look] .rename': REF + 'looks/rename',
    '[data-look] .std': REF + 'looks/use-for-every-new-',
    '[data-panel="timeline.library"] .lib': 'interface#modifiers',
    '[data-panel="timeline.library"] .top': REF + 'the-modifiers-panel/search-looks',
    '[data-panel="timeline.library"] .to .line': REF + 'the-modifiers-panel/the-line-under-the-search-box',
    '[data-panel="timeline.library"] [aria-label^="Overwrite"]': REF + 'the-modifiers-panel/save-as-a-new-look-overwrite',
    '[data-panel="timeline.library"] [aria-label="Import or export looks"]': 'interface#modifiers/the-menu-at-the-top-right',

    ...Object.fromEntries(values.map(([k, key, to]) => [`${CARD(k)} .k-curve .h[data-key=${key}]`, to])),
    ...Object.fromEntries(KINDS.flatMap((k) => [[CARD(k), home(k)], [`${CARD(k)} > .head`, home(k)]])),
    // 'Slips back by (start)' and '(end)' are one label to the lookup, which leaves out brackets
    [`${CARD('wriggle')} .k-curve-twins label:nth-of-type(3), ${CARD('wriggle')} .k-curve-twins label:nth-of-type(3) *`]: REF + 'wriggle/slips-back-by-end',
    '[data-testid=fx-card] [aria-label="Hide numbers"]': REF + 'the-card/show-numbers',
    '[data-testid=fx-card] .k-curve': REF + 'the-card/the-curve',
    '[data-testid=fx-path], [data-testid=fx-path] *': DOTS,
    '[data-testid=fx-look]': REF + 'the-card/look',
    '[data-testid=fx-card] .strip': REF + 'looks',
    '[data-testid=fx-card] .strip [aria-label^="Overwrite"]': REF + 'looks/overwrite',
    '[data-testid=fx-card] .strip [aria-label^="Use for every new"]': REF + 'looks/use-for-every-new-',
    '[data-testid=fx-card] .state': REF + 'the-card/the-line-under-the-name',
    '[data-testid=fx-card] > .set, [data-testid=fx-card] > .set *': REF + 'amount',
    '[data-testid=fx-card] .over': REF + 'over-the-span',
    '[data-testid=fx-card] [data-fold=only]': REF + 'which-strokes',
    '[data-fold=only] .set:has([data-testid=only-every])': REF + 'which-strokes/every',
    '[data-fold=only] .set:has([data-testid=only-chance])': REF + 'which-strokes/at-random',
    '[data-fold=only] [aria-label="Draw others"]': REF + 'which-strokes/at-random',
    '[data-testid=only-strip]': REF + 'which-strokes/the-strip',
    '[data-testid=fx-card] [data-fold=drive]': REF + 'driven-by',
    '[data-fold=drive] [data-slot]:not([data-slot=timing], [data-slot=pulses])': REF + 'driven-by/the-source',
    '[data-fold=drive] [data-slot=timing]': REF + 'timing-from-and-pulses-from/timing-from',
    '[data-fold=drive] [data-slot=pulses], [data-fold=drive] [data-say=pulses]': REF + 'timing-from-and-pulses-from/pulses-from',
    '[data-testid=pulse-invert]': REF + 'timing-from-and-pulses-from/invert',
    '[data-testid=drive-range], [data-testid=drive-range] *': REF + 'driven-by/weakest-and-strongest',
    '[data-drive] .trace, [data-drive] .say': REF + 'driven-by/the-line-under-the-slider',
    '[data-testid=fx-weaker], [data-testid=fx-weaker] *': REF + 'driven-by/weaker-on-small-strokes',
    '[data-testid=fx-card] [data-fold=stack]': REF + 'order/stack-here',
    '[data-testid=fx-card] [data-fold=spurts], [data-testid=spurts-all]': REF + 'orgasm/each-spurt',
    '[data-testid=mark-fx-pop]': REF + 'the-card',
  },
  // the selected modifier on the stroke lane (ModHandles.svelte): mod.<kind>.<handle>
  hits: {
    ...Object.fromEntries(values.map(([k, key, to]) => [`mod.${k}.${key}`, to])),
    ...Object.fromEntries(KINDS.flatMap((k) => [
      [`mod.${k}.edge`, { to: 'timeline#drag-and-snap/modifier', title: `End of the ${kindLabel(k)}` }], [`mod.${k}.master`, { to: REF + 'amount', title: 'Amount' }], [`mod.${k}.env`, { to: REF + 'over-the-span', title: 'Amount over the span' }],
      [`mod.${k}.follow`, { to: REF + 'driven-by/weakest-and-strongest', title: 'Weakest and strongest' }], [`mod.${k}.dot`, { to: DOTS, title: 'The path' }],
    ])),
    'mod.wriggle.dir': { to: REF + 'wriggle/on-the-way-out-in-both', title: 'Which way it slips' },
    'mod.shudder.at': { to: REF + 'shudder/deep-end-out-end-both', title: 'Which end shakes' },
    'mod.shape.loEnd': { to: REF + 'reshape/deep-end', title: 'Deep end at the end' }, 'mod.shape.hiEnd': { to: REF + 'reshape/out-end', title: 'Out end at the end' },
    'mod.throbbing.pulse': { to: REF + 'throbbing/a-pulse-on-the-lane', title: 'A pulse' }, 'mod.winking.pulse': { to: REF + 'throbbing/a-pulse-on-the-lane', title: 'A pulse' },
    'mod.spurt.at': { to: REF + 'spurt/the-diamond-on-the-lane', title: 'A spurt' }, 'mod.orgasm.at': { to: REF + 'spurt/the-diamond-on-the-lane', title: 'A spurt' },
    'mod.spurt.len': REF + 'spurt/kicks', 'mod.orgasm.len': REF + 'spurt/kicks',
    'mod.throb.period': REF + 'throbbing/beat-every', 'mod.wink.period': REF + 'winking/beat-every',
    'mod.nudge.turn': { to: REF + 'nudge', title: 'The moved turn' },
    'mod.join.meet': { to: 'fix-tracking#the-script-jumps-at-a-cut', title: 'Depth where the shots meet' }, 'mod.join.fadeL': { to: 'fix-tracking#the-script-jumps-at-a-cut', title: 'Fade before the cut' }, 'mod.join.fadeR': { to: 'fix-tracking#the-script-jumps-at-a-cut', title: 'Fade after the cut' },
  },
  commands: {
    ...Object.fromEntries(KINDS.filter((k) => !['nudge', 'spurt', 'throb', 'wink', 'tie', 'untie'].includes(k)).map((k) => [`timeline.mod.add.${k}`, home(k)])), 'timeline.mod.add.finish': REF + 'finish',
    'timeline.fx.curve': REF + 'the-right-click-menu/curve',
  },
};
