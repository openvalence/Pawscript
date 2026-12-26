// Autorange: its band on the stroke lane (hits: timeline/RangeOverlay.svelte) and the Range menu. Its page: topics-inspector.js.
const MENU = 'autorange#the-range-menu', BAND = 'autorange#read-the-band-on-the-lane';
export default {
  areas: [
    { at: '.k-menu[aria-label="Lane menu"] .k-menu[aria-label="Range"]', title: 'Range menu', topic: MENU, in: [MENU, 'autorange'], tips: 'autorange' },
  ],
  things: {},
  hits: {
    'range.edge': { to: BAND + '/edge-of-the-band', title: 'Edge of the band' },
    'range.end': { to: BAND + '/end-bar', title: 'End bar of the band' },
    'range.key': { to: BAND + '/key', title: 'Key of the band' },
  },
};
