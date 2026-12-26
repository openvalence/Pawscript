// The lane toolbar: the row of buttons over the timeline, and the menus they open. Its commands: topics-strokes.js, topics-track.js.
const BAR = 'interface#the-lane-toolbar', ZONES = 'playback#zones-on-the-stroke-lane', LATE = 'editing#record-live/recording-latency', SNAP = 'commands#view--snap';
export default {
  areas: [
    { at: '.tbar', title: 'lane toolbar', topic: BAR, in: [BAR, 'interface#the-timeline'] },
    { at: '.k-menu[aria-label="Snap"]', title: 'Snap menu', topic: BAR + '/snap', in: [SNAP] },
    { at: '.k-menu[aria-label="Zones"]', title: 'Zones menu', topic: ZONES, in: [ZONES] },
    { at: '.k-menu[aria-label="Add axis"]', title: 'Add axis menu', topic: 'editing#other-axes', in: ['editing#other-axes'] },
    { at: '.k-menu[aria-label="View options"]', title: 'View options menu', topic: BAR + '/view-options', in: [SNAP, ZONES, 'timeline#make-loop', 'settings-reference'] },
  ],
  things: {
    '.tbar .chips': BAR + '/the-axis-names',
    '.tbar .chips *': BAR + '/the-axis-names',
    '[data-testid=lanes-selmode], [data-testid=lanes-selmode] *': 'editing#select-strokes',
    '[data-testid=lanes-pivot], [data-testid=lanes-pivot] *': 'editing#the-pivot',
    '[data-testid=lanes-zones]': ZONES,
    '[data-testid=make-loop]': 'timeline#make-loop',
    '.tbar [aria-label="Add axis"]': 'editing#other-axes',
    '.tbar [aria-label="Tracker settings"]': BAR + '/tracker-settings',
    '.tbar .clean, .tbar .clean *': BAR + '/joins',
    '.tbar .lat, .tbar .lat *': LATE,
  },
  commands: {
    'tracking.groups': BAR + '/groups',
    'lanes.toggleFold': 'timeline#fold-held-frames',
    'view.follow': 'timeline#moving-around/follow-playhead',
  },
};
