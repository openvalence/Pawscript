// The library and Stash: the Stash view of the Projects page, the Stash rows of the settings, and the windows they open. A window of
// app.choose or app.confirm names its place itself (help:); here are those whose buttons have entries of their own.
const SCENES = 'library#open-a-scene';

export default {
  areas: [
    { at: '[data-testid=stash-filter], [data-testid=stash-crumbs], [data-testid=stash-folder], [data-testid=stash-error]', title: 'Projects page, Stash', topic: 'library#stash', in: [SCENES, 'library#find-and-sort'] },
    { at: '[data-testid=stash-group]', title: 'Settings panel, Stash', topic: 'library#stash', in: ['settings-reference#projects--tabs', 'library#stash'] },
    { at: 'dialog:has([data-choice=backup])', title: 'Remove the original video window', topic: 'library#remove-the-original-video', in: ['library#remove-the-original-video'] },
    { at: 'dialog:has([data-choice=open]):has([data-testid=dialog-rows])', title: 'Scripts beside the video window', topic: 'library#scripts-beside-the-video', in: ['library#scripts-beside-the-video'] },
  ],
  things: {
    '[data-testid=stash-filter] .k-select, [data-testid=stash-filter] .k-select ~ * .k-item': `${SCENES}/sort-the-scenes-by`,
    '[data-testid=stash-filter] .k-combobox, [data-testid=stash-filter] .k-combobox *': `${SCENES}/stash-tag`,
    '[data-testid=stash-crumbs] *': `${SCENES}/all-folders`,
    '[data-testid=stash-folder]': `${SCENES}/a-folder-of-stash`,
    '[data-testid=stash-count], [data-testid=stash-more]': `${SCENES}/the-number-of-scenes`,
    '[data-testid=stash-error], [data-testid=stash-error] *, [data-testid=panel-scene-unread]': `${SCENES}/couldnt-read-the-stash-scenes`,
    '[data-testid=library-error], [data-testid=library-error] *': 'library#beside-the-video-or-in-the-library/couldnt-read-the-library',
    '[data-testid=stash-pair] *, [data-testid=stash-group] > .k-button': 'settings-reference#projects--tabs/stash-paths',
    '[data-testid=stash-status]': 'library#connect',
    'dialog:has([data-choice=backup]) :is(h2, .msg, .det)': 'library#remove-the-original-video',
    'dialog:has([data-testid=dialog-rows]):has([data-choice=open]) :is(h2, .msg, .who, [data-choice=open])': 'library#scripts-beside-the-video',
  },
  hits: {},
  commands: {},
};
