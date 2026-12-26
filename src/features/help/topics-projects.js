// The project tabs and the Projects page: its rows, cards, filters and panels. Menu entries whose words are the user's own (a folder's
// name) or that mean something else in another menu name their place themselves (ProjectPage.svelte, help:).
const PAGE = ['library#while-the-page-is-empty', 'library#open-a-video', 'library#the-projects-page'];
const ONE = '[data-testid=library-panel]', MANY = '[data-testid=library-many]';

export default {
  areas: [
    { at: 'header.top .tabs', title: 'project tabs', topic: 'interface#project-tabs', in: ['interface#project-tabs'] },
    { at: '.home .folders', title: 'Projects page, places', topic: 'library#places-on-the-left', in: ['library#places-on-the-left', 'library#link-a-folder-of-videos', ...PAGE] },
    { at: '[data-testid=project-cards]', title: 'Projects page, cards', topic: 'library#cards', in: ['library#cards', ...PAGE] },
    { at: ONE, title: 'Projects page, panel', topic: 'library#preview-and-details', in: ['library#preview-and-details', 'library#card-menu', ...PAGE] },
    { at: MANY, title: 'Projects page, panel', topic: 'library#change-several-at-once', in: ['library#change-several-at-once', 'library#preview-and-details', 'library#card-menu', ...PAGE] },
    { at: '.shell > main:not([data-testid=editor])', title: 'Projects page', topic: 'library#the-projects-page', in: PAGE },
    // the menus of a card and of a row: a menu open on this page that is not one of the menu bar's
    { at: 'body:has(.home):not(:has(.menus [aria-expanded=true])) .k-menu', title: 'Projects page, menu', topic: 'library#card-menu', in: ['library#card-menu', 'library#places-on-the-left', 'library#link-a-folder-of-videos', 'interface#project-tabs', 'commands'] },
  ],
  things: {
    // tabs
    '[data-testid=tab-doc] .ring': 'interface#project-tabs/the-ring-on-a-tab',
    '[data-testid=tab-close]': 'interface#project-tabs/the-cross-on-a-tab',
    '[data-testid=tab-doc].parked .go': 'interface#project-tabs/a-name-in-italics',
    '[data-testid=tab-doc] .go': 'interface#project-tabs/a-projects-tab',
    // the rows at the left
    '.home .folders .count': 'library#places-on-the-left/the-number-on-a-row',
    '.home .folders [data-branch]': 'library#link-a-folder-of-videos/a-subfolder',
    '.home .folders .row:has(> .twist) > [data-folder-drop]': 'library#link-a-folder-of-videos',
    '.home .folders [data-folder-drop]': 'library#places-on-the-left/a-folder-of-your-own',
    '.home .folders .edit': 'library#places-on-the-left/new-folder',
    // above the cards
    '.home .brand, .home .brand *': 'library#the-projects-page',
    '.home .head .k-text-field, .home .head .k-text-field *': 'library#find-and-sort/search',
    '[data-testid=project-sort] .k-select, [data-testid=project-sort] .k-item': 'library#find-and-sort/sort-by',
    '.home .vname .crumbs ~ h2': 'library#link-a-folder-of-videos/a-subfolder',
    '.home .vname:has([data-testid=folder-dir]) h2': 'library#link-a-folder-of-videos',
    '.home .vname:has(> .k-button) h2': 'library#places-on-the-left/a-folder-of-your-own',
    '[data-testid=view-count]': 'library#above-the-cards/the-number-of-videos',
    '[data-testid=folder-crumbs]': 'library#above-the-cards/the-path-to-a-subfolder',
    '[data-testid=folder-crumbs] *': 'library#above-the-cards/the-path-to-a-subfolder',
    '[data-testid=folder-dir], [data-testid=library-dir]': 'library#above-the-cards/the-folder-on-the-disk',
    '[data-testid=tag-filter] .k-chip, [data-testid=tag-filter] .k-chip *, [data-testid=tag-filter] .k-combobox *, [data-testid=tag-filter]': 'library#find-and-sort/tag',
    '[data-testid=folder-missing], [data-testid=folder-missing] *': 'library#link-a-folder-of-videos/the-folder-is-not-there-any-more',
    '[data-testid=search-elsewhere] *': 'library#find-and-sort/results-in-other-places',
    '.home .nomatch': 'library#find-and-sort/nothing-to-show',
    // a card, from its picture to its tags
    '.card .pace': 'library#cards/the-speed-strip',
    '.card .dur, .card .len': 'library#cards/the-length',
    '.card .nm': 'library#cards/the-name',
    '.card .meta, .card .cells > .creator, .card .cells > .dir': 'library#cards/the-creator-and-the-folder',
    '.card .when': 'library#cards/the-time-it-was-opened',
    '.card .state': 'library#cards/how-far-it-is',
    '.card .note-line': 'library#cards/the-note',
    '.card .script': 'library#cards/the-script-beside-the-video',
    '.card .ctags': 'library#cards/the-tags',
    '.card .more': 'library#cards/the-menu-button',
    '.card .adding': 'library#cards/adding-to-the-library',
    '.card [data-testid=card-published]': 'library#cards/published-v2',
    '.card .thumb': 'library#cards/the-picture',
    '.home .card :is(.body, .last, .badges), [data-testid=project-card]': 'library#cards',   // not .card-open: its tooltip begins with the performers
    '[data-testid=list-head]': 'library#cards/a-column-head',
    '[data-testid=list-head] *': 'library#cards/a-column-head',
    // the panel of one card
    [`${ONE} h3.name`]: 'library#preview-and-details',
    '[data-testid=library-panel-empty]': 'library#preview-and-details',
    [`${ONE} .preview > video, ${ONE} .preview > img, ${ONE} .novideo`]: 'library#preview-and-details/the-preview',
    [`${ONE} .preview > .stroke, ${ONE} .preview > .k-hint`]: 'library#preview-and-details/the-line-under-the-preview',
    [`${ONE} .preview .k-select`]: 'library#preview-and-details/script',
    [`${ONE} .status`]: 'library#preview-and-details/status-wip-draft-final',
    [`${ONE} .status > .k-hint:nth-of-type(2)`]: 'library#preview-and-details/commit-note',
    [`${ONE} .save`]: 'library#preview-and-details/save',
    // the panel of several
    [`${MANY} h3, ${MANY} .fan`]: 'library#change-several-at-once/selected',
    [`${MANY} .acts .kit-button-v-primary`]: 'library#change-several-at-once/open-all',
    [`${MANY} [data-testid=panel-commit]`]: 'library#change-several-at-once/commit-all',
    [`${MANY} .kit-chip-removable`]: 'library#change-several-at-once/a-name-with-a-cross',
    [`${MANY} .kit-chip-removable *`]: 'library#change-several-at-once/a-name-with-a-cross',
    [`${MANY} .part *`]: 'library#change-several-at-once/a-name-with-a-count',
    [`${MANY} [data-testid=many-tags], ${MANY} [data-testid=many-performers]`]: 'library#change-several-at-once/add-a-tag-to-all-add-a-performer-to-all',
    [`${MANY} .fields input[aria-label=Creator]`]: 'library#change-several-at-once/one-creator-for-all',
    [`${MANY} .say`]: 'library#change-several-at-once/without-a-project',
    // the popover of Tags…
    '.k-popover:has(.tagpop), .tagpop *': 'library#card-menu/tags',
    // nothing listed yet
    '.home .empty > p, .home .empty > svg': 'library#while-the-page-is-empty',
    '[data-testid=home-furry]': 'commands#view/furry-items',
    '[data-testid=home-first-run], [data-testid=home-first-run] header, [data-testid=home-first-run] ol, [data-testid=home-first-run] ol *': 'quick-start',
    '[data-testid=project-footer]': 'offline',
  },
  hits: {},
  commands: {},
};
