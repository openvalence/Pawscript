// The Actions row: actions, secondary actions, modifiers and moments, each by its own name; the Add menu (Shift+A) and the right-click
// menus of the marks; the card that names an action; the Hand edits row. The selected modifier's handles: topics-modifiers.js.
const ACT = ['acts', 'actions-list'], MODS = ['modifiers-reference#smooth', 'modifiers-reference'];   // Smooth is a button of a Push in too
const ADD = 'actions-list#the-add-menu', CARD = 'actions-list#the-card-of-an-action', OWN = 'actions-list#your-own-actions', ON = 'timeline#right-click-an-action', MOD = 'timeline#right-click-a-modifier-or-a-moment', COPY = 'modifiers-reference#copy-split-link-and-mute';
const menu = (...labels) => labels.map((l) => `.k-menu[aria-label="${l}"]`).join(', ');
const picks = { rw: 'who', rp: 'where', gp: 'what', gw: 'whose', custom: 'yours' };
const steps = { Who: 'who', Where: 'where', What: 'what', Whose: 'whose', 'Which act': 'which', Matches: 'type-an-action-or-a-part', 'More actions': 'more', Yours: 'yours' };

export default {
  areas: [
    { at: '[data-testid=act-picker]', title: 'card of an action', topic: CARD, in: [CARD, 'actions-list'] },
    { at: '[data-testid=act-card]', title: 'card of an action', topic: CARD, in: [CARD] },
    { at: '[data-testid=new-tag]', title: 'New action card', topic: OWN, in: [OWN, 'actions-list'] },
    { at: '[data-row="timeline.actions"]', title: 'Actions row', topic: 'timeline#actions', in: ['timeline#actions', 'timeline#rows', 'timeline'] },
    { at: '[data-row="timeline.fx"]', title: 'Hand edits row', topic: 'editing#editing-by-hand', in: ['editing#editing-by-hand', 'timeline#rows'] },
    // the Add menu and its submenus, which the right-click menus have too; a submenu is inside its menu
    { at: menu('Action', 'Secondary action', 'Start an action here', 'Add a secondary action from here', 'Change action'), title: 'Add menu', topic: 'actions-list#actions-and-tags', in: ['actions-list'] },
    { at: menu('Modifier', 'Add a modifier from here'), title: 'Add menu', topic: 'actions-list#modifiers', in: MODS },
    { at: menu('Moment', 'Add a moment here'), title: 'Add menu', topic: 'actions-list#moments', in: ['modifiers-reference'] },
    { at: menu('Change'), title: 'menu of a mark', topic: `${MOD}/change`, in: MODS },
    { at: menu('Camera'), title: 'Add menu', topic: 'timeline#camera-types', in: ['timeline#camera-types'] },
    { at: menu('Cutaway'), title: 'Add menu', topic: 'timeline#cutaways', in: ['timeline#cutaways'] },
    { at: menu('Add here'), title: 'Add menu', topic: `${ON}/add-here`, in: [ADD] },
    { at: menu('Add'), title: 'Add menu', topic: ADD, in: [ADD, 'actions-list', ...MODS] },
  ],
  things: {
    '[data-row="timeline.actions"] .tog, [data-row="timeline.actions"] .tog *': 'timeline#rows/the-arrow-beside-actions',
    '[data-row="timeline.actions"] .rname, [data-row="timeline.actions"] .rhead, [data-row="timeline.actions"] .head': 'timeline#rows/actions',
    '[data-row="timeline.actions"] .head .k-chip, [data-row="timeline.actions"] .head .k-chip *': 'timeline#the-menu-of-a-row/the-kinds-such-as-modifiers',
    '[data-row="timeline.fx"] .rname': 'timeline#rows/hand-edits',
    '[data-testid=act-chip], [data-testid=act-chip] *': 'timeline#a-button-on-an-action',
    ...Object.fromEntries(Object.entries(steps).map(([label, to]) => [`[data-testid=act-picker] .line[aria-label="${label}"]`, `${CARD}/${to}`])),
    ...Object.fromEntries(Object.entries(picks).map(([step, to]) => [`[data-testid=act-picker] [data-step=${step}]`, `${CARD}/${to}`])),
    '[data-testid=act-card], [data-testid=act-picker]': CARD,
    '[data-testid=new-tag], [data-testid=new-tag-add], [data-testid=new-tag-note]': OWN,
    '[data-testid=act-picker] [data-step=new]': `${ADD}/new-action`,
  },
  // in: where the name of the mark under the pointer is looked up (Wriggle, Missionary); to: the kind of mark, when it is not there
  hits: {
    'actions.action': { to: 'timeline#actions', in: ACT },
    'actions.own': { to: OWN },
    'actions.secondary': { to: 'timeline#secondary-actions', in: ['actions-list'] },
    'actions.modifier': { to: 'timeline#modifiers-and-moments', in: MODS },
    'actions.moment': { to: 'timeline#modifiers-and-moments', in: ['modifiers-reference', 'actions-list#moments'] },
    'actions.gap': { to: 'timeline#actions/a-gap-between-two-actions', title: 'Change of position' },
    'actions.tied': { to: 'modifiers-reference#tie/tied', title: 'Tied' },
    'actions.unsure': { to: 'actions-list#an-action-with-a-', title: 'An action with a ?' },
    'actions.more': { to: 'timeline#modifiers-and-moments', title: 'More marks' },
    'actions.empty': 'timeline#actions/an-empty-part-of-the-row',
    'edits.item': { to: 'editing#editing-by-hand', in: ['editing#editing-by-hand'] },
    'edits.empty': 'editing#editing-by-hand',
  },
  commands: {
    'timeline.add': ADD,
    'timeline.actions.startHere': CARD,
    'timeline.add.spurt': 'modifiers-reference#spurt',
    // the right-click menus of the marks (marks-menu.js, mod-menu.js)
    'timeline.marks.inspect': `${ON}/open-in-the-inspector`,
    'timeline.marks.demote': `${ON}/make-it-a-secondary-action`,
    'timeline.marks.promote': `${ON}/make-it-the-main-action`,
    'timeline.marks.endHere': `${ON}/end-here`,
    'timeline.marks.clearEnd': `${ON}/remove-the-end`,
    'timeline.marks.delete': `${ON}/delete`,
    'timeline.marks.select': `${MOD}/select-the-orgasm-make-an-orgasm-around-it`,
    'timeline.marks.orgasmAround': `${MOD}/select-the-orgasm-make-an-orgasm-around-it`,
    'timeline.marks.copy': `${COPY}/copy-and-paste-at-the-playhead`,
    'timeline.marks.paste': `${COPY}/copy-and-paste-at-the-playhead`,
    'timeline.marks.duplicateGrab': `${COPY}/duplicate-then-place-the-copy-with-a-click`,
    'timeline.marks.mute': `${COPY}/mute-or-unmute`,
    'timeline.marks.split': `${COPY}/split-here`,
    'timeline.marks.splitOrgasm': 'modifiers-reference#orgasm/split-here',
    'timeline.marks.fit': `${COPY}/stretch-it-over-the-shot`,
    'timeline.fx.link': `${COPY}/link`,
    'timeline.fx.unlink': `${COPY}/separate-them-again`,
  },
};
