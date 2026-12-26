# features/palette — command palette, shortcut help, keybinding editor

Everything here reads the one command registry (`app.commands`); nothing binds keys itself.

| File | What |
|---|---|
| `commands.js` | `palette.open` (Ctrl+K, Ctrl+Shift+P), `palette.help` (? = `Shift+/`), `palette.keys` (Ctrl+Alt+K; args `{focus: id, slot}` open it capturing keys for that command), `palette.close` (Esc, hidden, `when` an overlay is open) |
| `modal.js` | `[{id:'palette', component: Palette}, {id:'palette.help', component: Help}, {id:'palette.keys', component: KeysModal}, {id:'palette.quick', component: QuickHost}]` — mount once at top level with `{app}`; KeysModal is the keybinding editor as an overlay (there is no dock panel for it), QuickHost installs the right-click entries |
| `state.svelte.js` | `ui.open` = `'palette' \| 'help' \| null` (one overlay at a time), `ui.query`, focus restore, `ui.focusKeys` |
| `fuzzy.js` | pure scorer: contiguous (300+) > word starts (200+) > scattered; `match` (multi-word, multi-field), `rank` (ties by recency) |
| `here.js` | the keys for what you are doing now: the top section of F1 and the palette's Here section (one list per tab, plus the Groups tool while it is open) |
| `logic.js` | pure: menu grouping (the top bar's order, `menus.js`), prefix modes, time parsing, binding edits, conflict text, the Quick lists a Prop writes |
| `quick.js`, `QuickHost.svelte` | the right-click entries of every `[data-command]` element (below) |
| `Palette.svelte`, `Help.svelte`, `KeysPanel.svelte`, `Keys.svelte` (key caps), `palette.css` (shared `pp-` classes) | UI |

Tests: `test/palette-fuzzy.test.mjs`, `test/palette-logic.test.mjs`, `test/palette-context.test.mjs`, `test/quick-menu.test.mjs`; window check `dev/quick-check.mjs`.

## Palette

- Empty query: what applies here (`here.js`), up to 5 recently run commands, then every non-hidden command grouped by menu,
  in the top bar's order (`menus.js` MENU_ORDER and its sections: Undo and Open come first). A command with no menu sits under
  its feature's name. Disabled commands are listed grayed with their keys; Enter on one only says it is unavailable. A toggle
  says On or Off; the footer shows the active row's tip, or why it is off. The per-model Download / Remove commands are left
  out (Settings, Models has them).
- Typing ranks by `fuzzy.js` over title, menu, id and aliases (`logic.js` SYNONYMS adds the words people type); each space-separated
  word must match (`edit und`). A result's hint is its place in the menus (`Edit › Transform tools`).
- Prefixes: `>` commands (default), `:` go to a time (`:1:23.5`, `:83s`, `:500ms`, `:2m`, `:+5`, `:-1.5s`;
  bare numbers are seconds; clamped to the duration).
  Seeking also scrolls `app.view` when the target is off screen.
- ↑ ↓ PgUp PgDn Home End move, Enter runs (closes first, focus goes back, then runs after a tick), Esc or a click
  outside closes. Keys that are not the palette's own (Ctrl+K etc.) never reach the app's keymap while it is open.

## Help (?)

Every command that has keys, by menu then group, in columns; filter by name, id or key text (`ctrl+z`).
Conflicts are flagged: amber triangle when a user binding is involved, muted info icon when two defaults share
a key (e.g. Esc: `palette.close` and `edit.escape`; their `when` decides).

## Keybinding editor (overlay)

- Search (fuzzy over title, menu, id, key text), **Find by key** (press a chord to list what it runs),
  filters All / Changed / Conflicts, **Reset all** (asks via `app.confirm`).
- Click a binding (or `+`) to capture: press a chord, or up to three chords for a sequence (`G G`). Enter or
  leaving the cell saves, Esc cancels, Backspace clears what was typed (with nothing typed it removes that
  binding). A capture-phase window listener stops every key while capturing, so the app never sees it.
  Consequence: plain Esc, Enter and Backspace cannot be captured as bindings (modified ones can).
- Live conflict preview while capturing (same keys, and prefix: `G` vs `G G`), persistent notes after.
- `×` removes a binding, the row's undo button resets it. A result equal to the defaults is stored as no
  override. Overrides persist via `app.commands.setKeys` (settings `keys.overrides`).

## The right-click contract

Anything tied to a command carries `data-command="<id>"` (menu-bar rows via the kit MenuItem `command`, palette rows, kit buttons
whose click runs that command with no arguments) and answers right click with Assign shortcut… / Change shortcut (currently X)…
(this editor, capturing for it). Where the element has its own context menu these end it (kit `contextExtras`). A control not tied
to a command gets nothing: tie it to one (and add `data-command`) to give it the entry. The Quick menu (Shift+Q) is gone: the one
Quick list is Quick transforms (the Inspector's panel).

## Needs from the shell

- Mount `src/features/*/modal.js` components once at top level (the plug-in point in ARCHITECTURE.md).
- `app.showPanel(id)` to open the dock tab holding a panel (used by `palette.keys`; without it the command only
  focuses the panel if it is already visible).
- The app's global keydown handler must be a bubble-phase window listener (as in `dev/mock-app.js`), so the
  overlays' `stopPropagation` and the editor's capture-phase listener keep keys away from it.
