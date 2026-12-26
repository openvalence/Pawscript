// The status bar, and the messages: the toasts over the picture and the health slot of the bar (messages.js finds their entry).
const S = 'interface#the-status-bar';

export default {
  areas: [
    { at: '.k-status-bar', title: 'status bar', topic: S, in: [S, 'messages'] },
    { at: '.k-toast-host', title: 'messages', topic: 'messages#where-messages-appear', in: ['messages#where-messages-appear'] },
  ],
  things: {
    '.k-status-bar .selpill': S + '/the-selection',
    '.k-status-bar [data-testid=selection-pill] .k-button': S + '/the-selection',
    '.k-status-bar .media': S + '/video-size-and-frame-rate',
    '.k-status-bar [data-command="lanes.nextLane"]': S + '/the-axis-and-its-points',
    '[data-testid=status-origin]': S + '/the-origin-of-the-script',
    '.k-status-bar [data-command="view.fitRange"]': S + '/the-range',
    '.k-status-bar [data-command="loop.playToggle"]': S + '/loop',
    '.k-status-bar [data-command="view.fit"]': S + '/the-visible-time',
    '.k-status-bar [data-command="view.follow"]': S + '/no-follow',
    '[data-testid=status-published]': S + '/the-published-version',
    '[data-testid=status-problems]': S + '/a-warning-sign-with-a-number',
    '[data-testid=status-help]': S + '/the-i-in-the-corner',
    '[data-testid=status-hint]': S + '/the-hint-of-a-row',
    '[data-testid=status-xform]': S + '/the-state-of-a-transform',
    '[data-testid=status-note]': S + '/a-short-note',
    '.k-status-bar .task': S + '/a-job-with-a-bar',
  },
  hits: {
    message: { to: 'messages#where-messages-appear', in: ['messages'], title: 'Message' },
  },
  commands: {},
};
