<script>
  // A place a movable control group (control-groups.js) can sit: `at` = 'home' with `group` (where its owner draws it), 'rail'
  // (the lane toolbar's middle) or 'float' (one host over the window, Shell.svelte: the groups let go anywhere else, kept on
  // screen, and the outline of a group being dragged there). Each group shows behind its grip, the six dots: drag it to
  // another place (the places that take it light up; Esc cancels), click it (or right-click) for a menu of its places and Reset its place. The group's
  // controls are its owner's snippet (layout.setBody), so they work the same wherever they are drawn.
  import IconButton from '../ui/kit/IconButton.svelte';
  import Dither from '../ui/kit/Dither.svelte';
  import { contextMenu, showContextMenu } from '../ui/kit/contextmenu.js';
  import { clampRect } from '../ui/kit/dockwin.js';
  import { takes, dropPlace, GROUPS } from './control-groups.js';

  let { app, at, group = null, class: cls = '' } = $props();
  const L = $derived(app.layout);
  const ids = $derived(group ? (L.body(group) && L.group(group).at === at ? [group] : []) : L.groupsAt(at));
  const drag = $derived(L.groupDrag?.moved ? L.groupDrag : null);
  // a docked place that takes the dragged group: shown (empty, a drop box) and lit while it is dragged
  const target = $derived(!!drag && at !== 'float' && takes(drag.id, at) && (!group || group === drag.id));
  const over = $derived(target && drag.over === at);

  // the drop box's value: how near the pointer is, 0 at NEAR px and more, 1 on it; its cells thicken with it
  const NEAR = 320;
  let slotEl = $state();
  const near = $derived.by(() => {
    if (!target || !slotEl) return 0;
    const r = slotEl.getBoundingClientRect(), dx = Math.max(r.left - drag.x, 0, drag.x - r.right), dy = Math.max(r.top - drag.y, 0, drag.y - r.bottom);
    return Math.max(0, 1 - Math.hypot(dx, dy) / NEAR);
  });

  /** The docked place under the pointer that takes group id (the dragged group's own float host is not one). */
  function slotAt(x, y, id) {
    for (const el of document.elementsFromPoint(x, y)) {
      const s = el.closest?.('[data-dock]')?.dataset.dock;
      if (s && s !== 'float' && takes(id, s)) return s;
    }
    return null;
  }
  function gripDown(e, id) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const b = e.currentTarget.closest('.cg').getBoundingClientRect();
    L.groupDrag = { id, x0: e.clientX, y0: e.clientY, dx: e.clientX - b.left, dy: e.clientY - b.top, w: b.width, h: b.height, x: e.clientX, y: e.clientY, moved: false, over: null };
  }
  function gripMove(e) {
    const d = L.groupDrag;
    if (!d) return;
    const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 4;
    L.groupDrag = { ...d, x: e.clientX, y: e.clientY, moved, over: moved ? slotAt(e.clientX, e.clientY, d.id) : null };
  }
  function gripUp() {
    const d = L.groupDrag;
    L.groupDrag = null;
    if (!d?.moved) return;
    dragged = true;
    setTimeout(() => { dragged = false; }, 0);
    const p = dropPlace(d.id, d.over, d.x - d.dx, d.y - d.dy);
    const now = L.group(d.id);
    if (p && (p.at !== now.at || p.at === 'float')) L.placeGroup(d.id, p);
  }
  // the grip's menu (a click, Enter or Space on it, or a right click): where the group sits, and its home again. A drag still moves it.
  const gripItems = (id, el) => {
    const g = GROUPS[id], now = L.group(id).at;
    return [
      { section: g?.label ? g.label[0].toUpperCase() + g.label.slice(1) : id },
      { label: 'Move to', items: (g?.docks || []).map((at) => ({ label: g.places?.[at] || at, type: 'radio', checked: now === at, run: () => {
        if (at !== 'float') { L.placeGroup(id, { at }); return; }
        const b = el?.getBoundingClientRect?.();
        L.placeGroup(id, { at: 'float', x: Math.round(b?.left ?? 0), y: Math.round(b?.top ?? 0) });
      } })) },
      { separator: true },
      { label: 'Reset its place', disabled: now === 'home', run: () => L.putBack(id) },
    ];
  };
  let dragged = false;   // the click that ends a drag is not a press of the grip
  const gripClick = (e, id) => { if (dragged) { dragged = false; return; } showContextMenu(e.currentTarget, gripItems(id, e.currentTarget.closest('.cg'))); };

  // floating: where it was let go, kept whole inside the window (the stored place stays, so a bigger window shows it there again)
  let W = $state(0), H = $state(0), sz = $state({});
  const spot = (id) => { const p = L.group(id), s = sz[id] || { w: 0, h: 0 }; return clampRect({ x: p.x, y: p.y, w: s.w, h: s.h }, W, H, { w: 0, h: 0 }); };
  const ghost = $derived(at === 'float' && drag && !drag.over ? clampRect({ x: drag.x - drag.dx, y: drag.y - drag.dy, w: drag.w, h: drag.h }, W, H, { w: 0, h: 0 }) : null);
</script>

<svelte:window bind:innerWidth={W} bind:innerHeight={H}
  onkeydowncapture={(e) => { if (e.key === 'Escape' && L.groupDrag) { L.groupDrag = null; e.preventDefault(); e.stopPropagation(); } }} />

{#snippet grip(id)}
  <IconButton size="sm" icon="grip" class="grip" label="Move the {GROUPS[id]?.label || id}" tip="Drag to dock the {GROUPS[id]?.label || 'controls'} elsewhere" data-testid="dock-grip"
    {@attach contextMenu((e) => gripItems(id, e?.target?.closest?.('.cg')))} onclick={(e) => gripClick(e, id)} onpointerdown={(e) => gripDown(e, id)} onpointermove={gripMove} onpointerup={gripUp}
    onlostpointercapture={() => { if (L.groupDrag) L.groupDrag = null; }} />
{/snippet}

{#if at === 'float'}
  {#each ids as id (id)}
    {@const p = spot(id)}
    {@const B = L.body(id)}
    <div class="cg float" data-dock="float" data-group={id} data-testid="dock-float" style:left="{p.x}px" style:top="{p.y}px"
      bind:offsetWidth={() => sz[id]?.w ?? 0, (v) => (sz = { ...sz, [id]: { ...sz[id], w: v } })}
      bind:offsetHeight={() => sz[id]?.h ?? 0, (v) => (sz = { ...sz, [id]: { ...sz[id], h: v } })}>
      {@render grip(id)}<div class="gb">{@render B()}</div>
    </div>
  {/each}
  {#if ghost}<div class="ghost" aria-hidden="true" style:left="{ghost.x}px" style:top="{ghost.y}px" style:width="{ghost.w}px" style:height="{ghost.h}px"></div>{/if}
{:else if ids.length || target}
  <div class="k-dock {cls}" class:target class:over data-dock={at} data-testid="dock-{at}" bind:this={slotEl}>
    {#if target}<Dither v={0.5 * near} settle={80} ink="var(--cell-job)" style="z-index: -1" />{/if}
    {#each ids as id (id)}
      {@const B = L.body(id)}
      <div class="cg" data-group={id}>{@render grip(id)}<div class="gb">{@render B()}</div></div>
    {:else}
      <span class="drop">Drop here</span>
    {/each}
  </div>
{/if}

<style>
  .k-dock { display: flex; align-items: center; min-width: 0; border-radius: var(--radius); }
  .k-dock.target { outline: var(--bw) dashed var(--line-4); outline-offset: -1px; }
  .k-dock.over { outline: var(--ring-w, 2px) solid var(--reality); background: rgba(var(--reality-rgb), .12); }
  .k-dock.target { position: relative; isolation: isolate; }
  :global(:root:not([data-dither='off'])) .k-dock.over { background: none; }
  :global(:root:not([data-dither='off'])) .k-dock.target .drop { color: var(--tx-hi); }
  .drop { padding: 0 var(--space-3); color: var(--tx-mut); font-size: var(--fs-1); white-space: nowrap; }
  .cg { display: flex; align-items: center; flex: 0 1 auto; min-width: 0; gap: var(--space-1); }   /* its controls' width: the drag outline is its size */
  /* the controls scroll sideways when the place is narrower than they are (they never wrap or hide); the grip stays */
  .gb { flex: 1 1 auto; min-width: 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; }
  .cg :global(.grip) { color: var(--tx-ghost); cursor: grab; touch-action: none; }
  .cg :global(.grip:hover) { color: var(--tx-hi); }
  .cg :global(.grip:active) { cursor: grabbing; }
  .float { position: fixed; z-index: 30; max-width: 100vw; box-sizing: border-box; padding: var(--space-1) var(--space-2) var(--space-1) var(--space-1);
    background: var(--bg-raised); border: var(--bw) solid var(--line-2); border-radius: var(--radius); box-shadow: var(--shadow-1); }
  .ghost { position: fixed; z-index: 31; pointer-events: none; box-sizing: border-box; border: var(--ring-w, 2px) dashed var(--reality); border-radius: var(--radius); background: rgba(var(--reality-rgb), .08); }
</style>
