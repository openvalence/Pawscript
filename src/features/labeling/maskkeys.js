// The mask chain canvas's keys: Blender's node editor (owner: "x needs to be del, shift d to duplicate, blender node logic").
// The controller owns its keymap (MaskChains.keyAction), so the script graph's editor keeps its own (features/graph/commands.js).
// A toggles all / none, Ctrl+A all, Alt+A none: the app's convention (the lanes' select toggle).

export const MASK_KEYS = Object.freeze({
  X: 'delete', Delete: 'delete', Backspace: 'delete',
  'Ctrl+X': 'dissolve',
  'Shift+D': 'duplicate',
  G: 'grab',
  'Shift+A': 'add',
  A: 'toggleAll', 'Ctrl+A': 'selectAll', 'Alt+A': 'selectNone',
  M: 'mute', H: 'collapse',
  Home: 'fit', '.': 'frame',
  P: 'probe',
  'Ctrl+C': 'copy', 'Ctrl+V': 'paste',
  'Ctrl+Z': 'undo', 'Ctrl+Y': 'redo', 'Ctrl+Shift+Z': 'redo',
  Enter: 'confirm', Escape: 'escape',
});
/** The action of a chord in the mask chain canvas, or ''. */
export const maskKeyAction = (chord) => MASK_KEYS[chord] || '';
/** The keys the node menu shows for its entries here (null: no key). */
export const MASK_MENU_KEYS = Object.freeze({ duplicate: 'Shift+D', copy: 'Ctrl+C', cut: null, delete: 'X', dissolve: 'Ctrl+X', mute: 'M', collapse: 'H', probe: 'P' });
