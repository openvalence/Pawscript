// The first start: the downloads, the welcome, the tour, the hint under the menus.
const R = 'requirements#', H = 'interface#the-first-run-hint';

export default {
  areas: [
    { at: '[data-hint-row]', title: 'first-run hint', topic: H, in: [H], tips: 'The window' },
    { at: '[data-testid=first-start]', title: 'first start', topic: R + 'the-first-start', in: [R + 'the-first-start', R + 'models-later'], tips: 'Settings, keys and models' },
    { at: '[data-testid=welcome]', title: 'welcome', topic: R + 'welcome', in: [R + 'welcome', 'settings-reference'], tips: 'Settings, keys and models' },
    { at: '[data-testid=tour]', title: 'guided tour', topic: 'commands#help/take-the-tour', in: ['quick-start'] },
  ],
  things: {
    '[data-testid=onboard-hint] > .tx, [data-testid=onboard-hint] > .k-hint': H + '/next-step',
  },
  hits: {},
  commands: {},
};
