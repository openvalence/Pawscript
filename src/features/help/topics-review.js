// The Review tab: Statistics, Compare, Heatmap; the project's history (Checkpoints, the Commit window) and
// the undo history; the export, bean and replace windows. The numbers of Statistics and Compare name their own row (data-help).
const S = '[data-panel="review.stats"]', C = '[data-panel="review.compare"]', H = '[data-panel="review.device"]', E = '[data-panel="history.entries"]', U = '[data-panel="inspector.history"]';
const READ = 'review#read-the-result/', CHK = 'interface#checkpoints/', UNDO = 'interface#undo-history/', EXP = 'publish#export', THERE = 'publish#if-a-script-is-already-there';
const Q = 'dialog.choice:has([data-choice=';   // a question knows no id: it is told by what it offers

const BAD = 'errors-and-warnings/-without-a-usable-time-or-position--outside-0100--before-time-0--out-of-time-order--share-a-timestamp';
export default {
  areas: [
    { at: S, title: 'Statistics panel', topic: 'review#statistics', in: ['review#statistics', 'interface#statistics'], tips: 'review' },
    { at: C, title: 'Compare panel', topic: 'review#compare', in: ['review#read-the-result', 'review#the-numbers-in-full', 'review#compare', 'interface#compare'], tips: 'review' },
    { at: H, title: 'Heatmap panel', topic: 'review#heatmap', in: ['review#heatmap', 'interface#heatmap'], tips: 'review' },
    { at: E, title: 'Checkpoints panel', topic: 'interface#checkpoints', in: ['interface#checkpoints'], tips: 'save-and-publish' },
    { at: U, title: 'Undo history panel', topic: 'interface#undo-history', in: ['interface#undo-history'], tips: 'editing-points' },
    { at: '[data-testid=commit-dialog]', title: 'Commit window', topic: 'publish#commit', in: ['publish#commit'], tips: 'save-and-publish' },
    { at: '[data-testid=beans-dialog]', title: 'Linked beans window', topic: 'publish#a-bean/linked-beans', in: ['publish#a-bean'], tips: 'save-and-publish' },
    { at: `${Q}next])`, title: 'export window', topic: EXP, in: [EXP, 'publish#a-bean', 'publish#the-paw-file'], tips: 'save-and-publish' },
    { at: `${Q}reload]), ${Q}replace]):has([data-choice=ghost])`, title: 'Replace files on disk window', topic: THERE, in: [THERE, 'messages#r'], tips: 'save-and-publish' },
    { at: `${Q}axis]):has([data-choice=ghost])`, title: 'import window', topic: 'library#import-later', in: ['library#import-later', 'messages#i/import-clipfunscript'], tips: 'review' },
    { at: `${Q}again])`, title: "Can't write there window", topic: 'messages#c/cant-write-there', in: ['messages#c/cant-write-there', EXP], tips: 'save-and-publish' },
    { at: `${Q}find])`, title: 'PawPlayer not found window', topic: 'publish#watch-it-in-pawplayer-first', in: ['publish#watch-it-in-pawplayer-first'], tips: 'save-and-publish' },
  ],
  things: {
    // Statistics and Compare
    [`${S} .chart[aria-label="Position histogram"]`]: 'review#charts/position',
    [`${S} .chart[aria-label="Speed distribution"]`]: 'review#charts/speed',
    [`${S} .chart[aria-label="Strokes per minute over time"]`]: 'review#charts/strokes-per-minute',
    [`${S} .chart[aria-label="Mean amplitude over time"]`]: 'review#charts/amplitude',
    [`${C} [aria-label="Difference view"] button:first-of-type`]: READ + 'regions',
    [`${C} [aria-label="Difference view"] button:last-of-type`]: READ + 'extremes',
    [`${C} .k-empty-state`]: READ + 'nothing-to-compare-with',
    // the Heatmap panel's settings: told in Review, more than in the list of settings
    [`${H} [data-prop="review.heatmapScale"], ${H} [data-prop="review.heatmapScale"] *`]: 'review#heatmap/color-scale',
    [`${H} [data-prop="review.heatmapMax"], ${H} [data-prop="review.heatmapMax"] *`]: 'review#heatmap/top-of-scale',
    // Checkpoints and the undo history
    [`${E} [data-testid=history-published]`]: CHK + 'v1-published',
    [`${E} .row`]: CHK + 'an-entry',
    [`${E} .name, ${E} [data-testid=history-note]`]: CHK + 'the-name-of-an-entry',
    [`${E} .warn`]: CHK + 'runs-no-longer-in-the-project',
    [`${E} .k-empty-state`]: 'interface#checkpoints',
    [`${E} [data-testid=history-restore-section]`]: CHK + 'go-back-in--only',
    [`${U} .pi-bar > .k-hint`]: UNDO + 'step',
    [`${U} .hist [role=option]`]: UNDO + 'a-line',
    // the Commit window: Note has no label, a status is one line of Status
    '[data-testid=commit-note], [data-testid=commit-dialog] .k-text-field': 'publish#commit/note',
    '[data-testid=commit-changes], [data-testid=commit-dialog] .since': 'publish#commit/the-list-of-changes',
    '[data-testid=commit-status], [data-testid=commit-status] button': 'publish#commit/status',
    'dialog .kit-dialog-head [aria-label=Close], dialog [data-choice=cancel], [data-testid=commit-dialog] .kit-dialog-foot button:first-child, [data-testid=beans-dialog] .kit-dialog-foot button:last-child': 'interface#windows-that-open-on-top/close-cancel',
    [`${Q}next]) .msg, ${Q}next]) .det`]: EXP,
    [`${Q}reload]) .msg, ${Q}reload]) .det, ${Q}replace]):has([data-choice=ghost]) .msg`]: THERE,
    [`${Q}axis]) .msg, ${Q}axis]) h2`]: 'library#import-later',
    [`${Q}again]) .msg, ${Q}again]) .det`]: 'messages#c/cant-write-there',
    [`${Q}find]) .msg, ${Q}find]) .det`]: 'publish#watch-it-in-pawplayer-first/pawplayer-not-found',
    '[data-testid=beans-dialog] p, [data-testid=beans-dialog] li': 'publish#a-bean/linked-beans',
    // the replace windows without a choice of their own, by their one danger
    [`${Q}replace]):not(:has([data-choice=ghost])):not(:has([data-choice=next]))`]: 'messages#r/replace-the-published-file',
  },
  hits: {
    // a tick in the overview, by the kind of its problem (lib/analyze/problems.js): the row of the table that says what to do
    ...Object.fromEntries(Object.entries({
      'speed-limit': 'errors-and-warnings/peak--poss-is-over-the-800-poss-ceiling', 'kinematic-limit': 'problems', 'too-close': 'errors-and-warnings/-shorter-than-20-ms',
      'long-gap': 'errors-and-warnings/-s-with-no-points-between-', 'cut-jump': 'errors-and-warnings/position-jumps--units-across-the-cut', 'past-media': 'errors-and-warnings/-after-the-end-of-the-media',
      'invalid-action': BAD, 'out-of-range': BAD,
      redundant: 'information/-in-a-flat-hold-at--add-nothing', 'cut-sync': 'information/rhythm-continues-unbroken-across-the-cut', jitter: 'information/-tiny-reversals', micro: 'information/micro-glitch',
    }).map(([kind, to]) => [`review.problem.${kind}`, `review#${to}`])),
    'review.over': { to: READ + 'compare-over', title: 'Compare over' },
    'review.regions': { to: READ + 'regions', title: 'Regions' },
    'review.extremes': { to: READ + 'extremes', title: 'Extremes' },
  },
  commands: {},
};
