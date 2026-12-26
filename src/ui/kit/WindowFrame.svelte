<!--
  WindowFrame: the title bar and resize edges of a window that floats in a container and docks to its sides (dockwin.js has the
  rules). Put it first inside the positioned window element; place that element, the rest and the divider from
  dockLayout(win, W, H). Drag the title bar to move (to an edge: dock there; away from a dock: float), double-click it to toggle
  docked / floating, drag an edge or corner of a floating window to resize. `preview` is the side a drop would dock to (draw a
  hint for it). onchange(win) once per finished gesture (save it there).
  <WindowFrame bind:win bind:preview W={w} H={h} container={() => box.getBoundingClientRect()} title="Picture" onchange={save}>
    {#snippet actions()}…{/snippet}
  </WindowFrame>
-->
<script>
  import { undock, dropAt, toggleDock, snapSide, resizeRect, clampRect, TITLE_H } from './dockwin.js';

  let { win = $bindable(), preview = $bindable(null), W = 0, H = 0, title = '', container, onchange, actions } = $props();

  let bar = $state();
  let g = null;
  const own = (t) => !!t.closest?.('button, input, select, textarea, a, [role=combobox], [role=listbox]');
  function barDown(e) {
    if (e.button !== 0 || own(e.target)) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const wr = bar.parentElement.getBoundingClientRect();
    g = { px: e.clientX, py: e.clientY, x0: win.x, y0: win.y, moved: false, docked: win.dock !== 'float', gx: wr.width ? (e.clientX - wr.left) / wr.width : 0.5, gy: e.clientY - wr.top };
  }
  function barMove(e) {
    if (!g) return;
    if (!g.moved && Math.abs(e.clientX - g.px) + Math.abs(e.clientY - g.py) < 4) return;
    g.moved = true;
    const r = container(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (g.docked) { win = undock(win, x, y, g.gx, g.gy); Object.assign(g, { docked: false, x0: win.x, y0: win.y, px: e.clientX, py: e.clientY }); }
    else win = { ...win, x: g.x0 + e.clientX - g.px, y: g.y0 + e.clientY - g.py };
    preview = snapSide(x, y, W, H);
  }
  function barUp() {
    if (!g) return;
    const moved = g.moved;
    g = null;
    if (!moved) return;
    win = dropAt(win, preview, W, H);
    preview = null;
    onchange?.(win);
  }
  function dbl(e) { if (own(e.target)) return; win = toggleDock(win); onchange?.(win); }

  let rz = null;
  const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
  function rzDown(e, edge) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    rz = { edge, px: e.clientX, py: e.clientY, r0: { x: win.x, y: win.y, w: win.w, h: win.h } };
  }
  function rzMove(e) { if (rz) win = { ...win, ...clampRect(resizeRect(rz.r0, rz.edge, e.clientX - rz.px, e.clientY - rz.py), W, H) }; }
  function rzUp() { if (!rz) return; rz = null; onchange?.(win); }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="k-winbar" bind:this={bar} style:height="{TITLE_H}px" onpointerdown={barDown} onpointermove={barMove} onpointerup={barUp} onpointercancel={barUp} ondblclick={dbl}>
  <span class="k-wintitle">{title}</span>
  {#if actions}<span class="k-winact">{@render actions()}</span>{/if}
</div>
{#if win?.dock === 'float'}
  {#each EDGES as edge (edge)}
    <i class="k-winedge" data-e={edge} aria-hidden="true" onpointerdown={(e) => rzDown(e, edge)} onpointermove={rzMove} onpointerup={rzUp} onpointercancel={rzUp}></i>
  {/each}
{/if}

<style>
  .k-winbar { flex: none; display: flex; align-items: center; gap: var(--space-3); padding: 0 var(--space-2) 0 var(--space-4); background: var(--bg-raised); border-bottom: var(--bw) solid var(--line-1);
    cursor: move; user-select: none; touch-action: none; overflow: hidden; white-space: nowrap; font-size: var(--fs-1); color: var(--tx); }
  .k-wintitle { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .k-winact { flex: none; display: inline-flex; align-items: center; gap: var(--space-1); cursor: default; }
  .k-winedge { position: absolute; z-index: 3; touch-action: none; }
  .k-winedge[data-e='n'], .k-winedge[data-e='s'] { left: var(--space-4); right: var(--space-4); height: var(--space-3); cursor: ns-resize; }
  .k-winedge[data-e='e'], .k-winedge[data-e='w'] { top: var(--space-4); bottom: var(--space-4); width: var(--space-3); cursor: ew-resize; }
  .k-winedge[data-e='n'] { top: -3px; } .k-winedge[data-e='s'] { bottom: -3px; }
  .k-winedge[data-e='e'] { right: -3px; } .k-winedge[data-e='w'] { left: -3px; }
  .k-winedge[data-e='ne'], .k-winedge[data-e='nw'], .k-winedge[data-e='se'], .k-winedge[data-e='sw'] { width: var(--space-5); height: var(--space-5); }
  .k-winedge[data-e='ne'] { top: -4px; right: -4px; cursor: nesw-resize; } .k-winedge[data-e='sw'] { bottom: -4px; left: -4px; cursor: nesw-resize; }
  .k-winedge[data-e='nw'] { top: -4px; left: -4px; cursor: nwse-resize; } .k-winedge[data-e='se'] { bottom: -4px; right: -4px; cursor: nwse-resize; }
</style>
