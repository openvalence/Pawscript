<script>
  // The lanes' context menu: shows st.menu = {x, y, items, onactive?, onclose?} (set by the canvas, the headers and the
  // lanes.contextMenu command) in the kit's context menu. onactive(item | null): the row the pointer or keys are on (a hover preview, as
  // the effect editor's Strength follows); onclose(reason): the menu went away. A row's own `tip` (its reason while off) is shown. Items are the lanes' own shape --
  // {label, cmd?, args?, run?, keys?, checked?, disabled?, items?} | {sep: true} -- mapped onto kit MenuItems here
  // (`items` = a submenu of the same shape).
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { fmtKeys } from '../../app/keymap.js';
  import { lanes } from './state.svelte.js';

  let { app, source = null } = $props();
  const L = $derived(lanes(app));

  // (a kit-shaped {section} / {separator} / {tip}, from another feature's items appended to a lane's menu, passes through)
  const toKit = (it) => it.sep || it.separator ? { separator: true } : it.section ? { section: it.section, help: it.help } : {
    label: it.label,
    shortcut: it.keys ? fmtKeys(it.keys) : it.shortcut,
    disabled: !!it.disabled,
    ...(it.tip && { tip: it.tip }),
    ...(it.color && { color: it.color }),   // paw-m477k: a run's color dot
    ...(it.help && { help: it.help }),   // F1 on the row
    ...((it.cmd || it.command) && { command: it.cmd || it.command }),   // D12: a row that runs a command names it
    ...(it.checked !== undefined && { type: it.type === 'radio' ? 'radio' : 'checkbox', checked: !!it.checked }),
    ...(it.items ? { items: it.items.map(toKit) } : { run: () => (it.run ? it.run() : app.commands.run(it.cmd, it.args)) }),
  };

  $effect(() => {
    const m = L.menu;
    if (!m) return;
    return showContextMenu({ x: m.x, y: m.y }, m.items.map(toKit), {
      label: 'Lane menu', source, onactive: m.onactive, onclose: (reason) => { m.onclose?.(reason); if (L.menu === m) L.menu = null; },
    }); // close() is the cleanup: a new menu, or the stack unmounting, closes this one
  });
</script>
