// quick.js -- the one right-click contract for anything bound to a command: any [data-command] element (a menu-bar row, a palette
// row, a kit button tied to a command) answers right click with Assign shortcut… / Change shortcut (currently X)… (the keybinding
// editor, capturing for that command). Where the element already has a context menu these end it (kit contextExtras); nothing is
// converted to a command here. The Quick menu (Shift+Q) and its lists are gone (call 7, Dec 19): Quick transforms stays.
import { contextExtras } from '../../ui/kit/contextmenu.js';
import { fmtKeys } from '../../app/keymap.js';

/** The right-click entries for the [data-command] element el is in (none when it is in none, or its command is unknown). */
export function commandEntries(app, el) {
  const id = el.closest?.('[data-command]')?.dataset.command;
  if (!id || !app.commands.get(id)) return [];
  const k = app.commands.keysFor(id)[0];
  return [{ label: k ? `Change shortcut (currently ${fmtKeys(k)})…` : 'Assign shortcut…', run: () => app.commands.run('palette.keys', { focus: id, slot: k ? 0 : -1 }) }];
}

/** Once per shown app (QuickHost.svelte): the right-click contract. -> uninstall */
export const installQuick = (app) => contextExtras((el) => commandEntries(app, el));
