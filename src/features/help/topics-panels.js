// The areas themselves: the header of a dock with its panel tabs, the folded rail, the Rows panel of the bottom tray.
export default {
  areas: [
    { at: '.area > header, .rail', title: 'panel tabs', topic: 'interface#panels', in: ['interface#panels', 'interface#move-split-and-join-areas', 'interface#resize-and-fold'] },
    { at: '[data-panel="timeline.rows"]', title: 'Rows panel', topic: 'interface#rows', in: ['interface#rows', 'timeline#rows', 'interface#the-rows'] },
  ],
  things: {
    '.areas .corner': 'interface#move-split-and-join-areas/a-corner-of-an-area',
    '[data-panel="timeline.rows"] .chips > *': 'interface#rows/the-chips',
    '.areas > .border, .areas > .border *': 'interface#resize-and-fold',
  },
  hits: {},
  commands: {},
};
