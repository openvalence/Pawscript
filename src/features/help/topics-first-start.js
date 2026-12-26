// The first start: the downloads, the setup's preferences, the tour, the hint under the menus.
const R = 'requirements#', H = 'interface#the-first-run-hint';

export default {
  areas: [
    { at: '[data-hint-row]', title: 'first-run hint', topic: H, in: [H], tips: 'The window' },
    { at: '[data-testid=first-start]', title: 'first start', topic: R + 'the-first-start', in: [R + 'the-first-start', R + 'the-preferences', R + 'models-later'], tips: 'Settings, keys and models' },
    { at: '[data-testid=setup]', title: 'setup', topic: R + 'the-preferences', in: [R + 'the-preferences', 'settings-reference', 'library#beside-the-video-or-in-the-library'], tips: 'Settings, keys and models' },
    { at: '[data-testid=tour]', title: 'guided tour', topic: 'commands#help/take-the-tour', in: ['quick-start'] },
  ],
  things: {
    '[data-testid=onboard-hint] > .tx, [data-testid=onboard-hint] > .k-hint': H + '/next-step',
  },
  hits: {},
  commands: {},
};
