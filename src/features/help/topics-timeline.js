// The timeline as a whole, its overview, ruler, audio and row heads.
export default {
  areas: [
    { at: '[data-row="timeline.overview"]', title: 'Overview', topic: 'timeline#the-overview', in: ['timeline#the-overview', 'timeline#rows'] },
    { at: '[data-row="timeline.ruler"]', title: 'Time row', topic: 'timeline#the-time-ruler', in: ['timeline#the-time-ruler', 'timeline#rows'] },
    { at: '[data-row="timeline.waveform"]', title: 'Audio row', topic: 'interface#the-rows/audio', in: ['timeline#rows', 'interface#the-rows'] },
    { at: '[data-area=timeline]', title: 'timeline', topic: 'timeline#the-timeline', in: ['timeline#rows', 'interface#the-timeline', 'timeline'] },
  ],
  things: {
    '.rhead .fold': 'timeline#rows/the-arrow-that-hides-a-row',
    '.rowsplit': 'timeline#rows/the-line-under-a-row',
    '[data-row] > .stub, [data-row] > .stub .k-caps': 'timeline#the-menu-of-a-row/hide-or-show-with-the-name-of-the-row',
  },
  hits: {
    'overview.speed': 'timeline#the-overview',
    'overview.frame': { to: 'timeline#the-overview/the-frame-of-the-overview', title: 'The part in view' },
    'ruler.scrub': 'timeline#the-time-ruler',
    'ruler.range': { to: 'timeline#the-range', title: 'Range' },
    'ruler.loop': { to: 'timeline#the-loop-bar', title: 'Loop' },
    'ruler.repeat': { to: 'timeline#the-time-ruler/a-hollow-diamond', title: 'Repeated picture' },
    'ruler.playhead': { to: 'timeline#the-playhead', title: 'Playhead' },
    'ruler.best': { to: 'timeline#the-time-ruler/a-small-triangle-at-the-top', title: 'Best frame to paint' },
    'ruler.fade': { to: 'timeline#fades-and-dissolves', title: 'Fade' },
  },
};
