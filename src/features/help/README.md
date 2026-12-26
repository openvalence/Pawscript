# features/help: F1, the help card and the guide

The guide's pages (`docs/guide/*.md`) are the one source. The app shows them: in a card beside the thing under the pointer (`F1`, or **Help > What is this?** and a click), and as a panel (**Help > Guide**, or `F1` twice). Nothing is written here a second time.

| File | What |
|---|---|
| `md.js` | a page as data; pure, also read by the site builder |
| `index.js` | the lookups: by place, label, command, setting; tips; search; the page list. Pure |
| `pages.js`, `guide.js` | the text and pictures as a chunk of its own, read at the first F1; a page is parsed when something asks for it |
| `topics-<area>.js`, `topics.js`, `merge.js` | the map from the window to the guide |
| `at.js` | a canvas says what is under a point |
| `resolve.js` | an element and a point to a topic |
| `help.svelte.js` | the state: pointer, card, pick mode, the guide's page and history |
| `HelpCard.svelte`, `beside.js`, `Blocks.svelte`, `Figure.svelte`, `Pick.svelte` | the card |
| `GuidePanel.svelte`, `GuideSheet.svelte` | the guide in its dock, and over a dialog or the Projects page |

## How a thing finds its topic

From the element up to its area, the first that says something:

1. `data-help="page#anchor"` on it.
2. A canvas's own answer (`at.js`).
3. `things` in the map: a selector.
4. A command (`data-command`, a button made with `cmd()`): `commands` in the map, else its label among the entries of its area, else its row in `commands.md`.
5. A setting (`data-prop`, a row of the Settings panel): its label among the entries of its area, else its entry in `settings-reference.md`.
6. Its label (text, `aria-label`, first line of the tooltip) among the entries of its area.

Then the area's own topic, with the element's label and tooltip above it. The last case is what the coverage test lists.

So **most controls need nothing here**: write an entry in the guide with the control's exact label (`**Label**` / `: What it is.`), in the section of its area. Add to a map file only when the label is not enough.

## Add topics

One file per area of the window. Each has the same shape:

```js
export default {
  // the areas: the innermost that holds the element wins. at: a selector; title: as it is read after the tab ('lane toolbar', 'Shots row');
  // topic: what the area is; in: where the labels of its controls are looked up, in this order ('page#section' with all under it, or
  // 'page'); tips: the section of tips.md, if it is not named like the title. A panel is an area by itself (interface.md, the section
  // with its title), and so is a dialog.
  areas: [{ at: '.tbar', title: 'lane toolbar', topic: 'interface#the-lane-toolbar', in: ['interface#the-lane-toolbar'] }],
  // a selector, matched on one element at a time, to a place
  things: { '[data-testid=make-loop]': 'interface#the-lane-toolbar/make-loop' },
  // what a canvas answers, to a place; title: its name on the card; in: where the name it gives is looked up first
  hits: { 'ruler.scrub': 'timeline#the-time-ruler', 'shots.cut': { to: 'timeline#shots-and-cuts', title: 'Cut' },
    'actions.modifier': { to: 'timeline#modifiers-and-moments', in: ['modifiers-reference'] } },
  // a command to a better place than its row in the list of commands
  commands: { 'track.gridFrame': 'tracking#track-a-shot' },
};
```

A place is `page#anchor`. A heading's anchor is GitHub's. A term or a table row is its section's anchor, `/`, and its own: `interface#the-lane-toolbar/zones`. Print those of a page with `node dev/help-topics.mjs interface`.

A canvas answers with an attachment on it: `{@attach helpAt((e) => ({ hit: 'shots.cut' }))}`. Ask the hit test that its press and hover use. The timeline's rows pass `help={(t, x, e) => ..}` to `CanvasLane`, and the layers over the stroke lane export `help(x, y)`.

## Tests

```
node --test test/help-topics.test.mjs test/help-index.test.mjs
E2E=1 node --test test/help-e2e.test.mjs            # the card, the guide, F1 in a dialog and a field
E2E=1 node --test test/help-coverage-e2e.test.mjs   # every control of the window; HELP_LIST=1 prints those that know only their area
```

`help-topics` checks that every place named in a map, in `tips.md` and in `data-help` is in the guide. After the guide changes its headings it says which to follow.
