<script>
  // One panel area of the Blender-style layout (Areas.svelte places it): the header (panel picker, tabs, empty
  // space to grab the area by, options, fold) or, folded, a rail of its tabs. The panel bodies are drawn by Areas
  // over this frame, so moving a panel between areas never remounts it.
  import { tooltip } from '../ui/kit/tooltip.js';
  import Tabs from '../ui/kit/Tabs.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import Menu from '../ui/kit/Menu.svelte';
  import { showContextMenu } from '../ui/kit/contextmenu.js';
  import { leaves, neighbor } from './areas.js';

  let { app, leaf, panels, all, edge = '', maximized = false, ongrab, onsplit, onmovepanel } = $props();
  const L = $derived(app.layout);
  const active = $derived(panels.find((p) => p.id === leaf.tab) || panels[0]);
  const cmd = $derived(leaf.home ? 'layout.toggle' + leaf.home[0].toUpperCase() + leaf.home.slice(1) : '');
  const keyOf = (id) => (id ? app.commands.keysFor(id)[0] : undefined);
  const badge = (p) => { try { const b = p.badge?.(app); return b === 0 || b == null || b === '' ? undefined : b; } catch { return undefined; } };
  const tabs = $derived(panels.map((p) => ({ id: p.id, label: p.title, icon: p.icon, tip: p.tip, badge: badge(p), badgeTone: p.badgeTone })));
  let menuOpen = $state(false), menuBtn = $state(), pickOpen = $state(false), pickBtn = $state();
  const foldIcon = $derived(edge === 'left' ? 'panel-left' : edge === 'right' ? 'panel-right' : 'panel-bottom');
  // Blender's editor-type menu: every panel of this mode; picking one moves it here
  const pickItems = $derived([{ section: 'Show in this area' }, ...all.map((p) => ({ label: p.title, icon: p.icon, tip: p.tip, type: 'radio', checked: p.id === active?.id,
    run: () => (panels.includes(p) ? L.tab(leaf.id, p.id) : L.moveTab(p.id, leaf.id, 'center')) }))]);
  const menuItems = $derived([
    { section: active?.title || 'Area' },
    // paw-m3b6: the area.* commands (searchable, right click: Quick menu / shortcut), on this area
    { label: 'Split left / right', icon: 'panel-right', command: 'area.splitRight', shortcut: keyOf('area.splitRight'), run: () => app.commands.run('area.splitRight', { id: leaf.id }) },
    { label: 'Split top / bottom', icon: 'panel-bottom', command: 'area.splitBottom', shortcut: keyOf('area.splitBottom'), run: () => app.commands.run('area.splitBottom', { id: leaf.id }) },
    ...joinItems,
    { label: maximized ? 'Restore area' : 'Maximize area', shortcut: keyOf('layout.maximize'), run: () => L.toggleMax(leaf.id) },
    { label: 'Close area (tabs move to its neighbor)', command: 'area.close', shortcut: keyOf('area.close'), run: () => app.commands.run('area.close', { id: leaf.id }) },
    ...(edge ? [{ label: 'Fold area', shortcut: keyOf(cmd), run: () => L.toggle(leaf.id, false) }] : []),
    { separator: true },
    { label: 'Reset layout for this tab', command: 'layout.reset', run: () => app.commands.run('layout.reset') },
  ]);
  // Join: this area grows over its sibling across an edge (the same rule as the corner drag and the border's menu)
  const joinItems = $derived(['left', 'right', 'top', 'bottom'].map((side) => {
    const nb = neighbor(L.tree, leaf.id, side), ok = !!nb && L.canJoin(leaf.id, nb.id);
    return { label: `Join into the ${side} area`, disabled: !ok, tip: ok ? undefined : 'Only a sibling area that shares the whole edge', run: () => L.join(leaf.id, nb.id) };
  }));
  // right click on a panel tab (or a folded rail's): where it can go, and the area's fold
  const dockName = (l) => (l.home === 'left' ? 'Left dock' : l.home === 'right' ? 'Right dock' : l.home === 'bottom' ? 'Bottom tray' : '');
  function tabMenu(p, e) {
    const others = leaves(L.tree).filter((l) => !l.kind && l.id !== leaf.id);
    const there = (l) => dockName(l) || `Area with ${L.active(l)?.title || 'no panel'}`;
    const lone = panels.length < 2;
    showContextMenu(e, [
      { section: p.title },
      { label: 'Move to', items: [
        ...others.map((l) => ({ label: there(l), run: () => L.moveTab(p.id, l.id, 'center') })),
        ...(others.length ? [{ separator: true }] : []),
        { label: 'New area on the right', disabled: lone, tip: lone ? 'It is the only panel of this area' : undefined, run: () => onmovepanel?.(p.id, 'right') },
        { label: 'New area below', disabled: lone, tip: lone ? 'It is the only panel of this area' : undefined, run: () => onmovepanel?.(p.id, 'bottom') },
      ] },
      { label: maximized ? 'Restore area' : 'Maximize area', shortcut: keyOf('layout.maximize'), run: () => L.toggleMax(leaf.id) },
      ...(edge ? [{ label: leaf.collapsed ? 'Unfold this area' : 'Fold this area', shortcut: keyOf(cmd), run: () => L.toggle(leaf.id, !!leaf.collapsed) }] : []),
    ]);
  }
  // the tab an event is on; the active one's name after the icons (Tabs.svelte kit-tab-name) counts as that tab
  const tabEl = (e) => e.target.closest?.('[role=tab]') ?? (e.target.closest?.('.kit-tab-name') ? e.currentTarget.querySelector('[role=tab][aria-selected=true]') : null);
  const tabAt = (e) => { const b = tabEl(e); const i = b ? [...b.parentElement.children].indexOf(b) : -1; return panels[i]; };
  const headMenu = (e) => { if (!e.target.closest?.('[role=tab], .kit-tab-name')) showContextMenu(e, menuItems); };
  // the panel's tip on its tab: the kit Tabs has no per-tab tip, so each tab button gets its own tooltip as the strip changes
  function tabTips(node) {
    let offs = [];
    const wire = () => {
      offs.forEach((f) => f?.());
      offs = [...node.querySelectorAll('[role=tab]')].map((b, i) => (tabs[i]?.tip ? tooltip(tabs[i].tip)(b) : null));
    };
    wire();
    const mo = new MutationObserver(wire);
    mo.observe(node, { childList: true, subtree: true });
    return () => { mo.disconnect(); offs.forEach((f) => f?.()); };
  }
  // the folded rail: every name, or the icons alone when the names do not all fit
  function fit(node) {
    const ro = new ResizeObserver(() => {
      node.classList.remove('tight');
      node.classList.toggle('tight', node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }
  // a tab pressed: Areas turns it into a drag once the pointer travels
  function tabDown(e) {
    const b = tabEl(e);
    // the room beside the tabs moves the whole area, as the handle after them does
    if (!b) { if (!e.target.closest?.('button')) ongrab?.(e, { kind: 'area', id: leaf.id, from: leaf.id }); return; }
    const i = [...b.parentElement.children].indexOf(b);
    if (tabs[i]) ongrab?.(e, { kind: 'tab', id: tabs[i].id, from: leaf.id });
  }
</script>

{#if leaf.collapsed && edge}
  <nav class="rail {edge}" aria-label="{active?.title || 'Area'} (folded)" {@attach fit}>
    {#each tabs as t (t.id)}
      <button class="rtab" onclick={() => L.tab(leaf.id, t.id)} oncontextmenu={(e) => tabMenu(panels.find((x) => x.id === t.id), e)} {@attach tooltip(`${t.label}${t.tip ? '\n' + t.tip : ''}`)}>{#if t.icon}<Icon name={t.icon} size={14} />{/if}<span>{t.label}</span>{#if t.badge !== undefined}<i class="k-num">{t.badge}</i>{/if}</button>
    {/each}
  </nav>
{:else}
  <section class="area" aria-label="{active?.title || 'Empty'} area">
    <header oncontextmenu={headMenu}>
      <span bind:this={pickBtn}><IconButton icon={active?.icon || 'layers'} label="Panel shown in this area" size="sm" onclick={() => (pickOpen = !pickOpen)} /></span>
      <Menu bind:open={pickOpen} anchor={pickBtn} placement="bottom-start" items={pickItems} />
      {#if tabs.length}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="tabs" onpointerdown={tabDown} oncontextmenu={(e) => { const p = tabAt(e); if (p) tabMenu(p, e); }} {@attach tabTips}>
          <Tabs {tabs} value={active.id} size="sm" label="Panels of this area" onchange={(id) => L.tab(leaf.id, id)} class="dtabs" />
        </div>
      {:else}
        <button class="pick" onclick={() => (pickOpen = !pickOpen)}>Choose a panel…</button>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="grab" class:wide={!tabs.length} onpointerdown={(e) => ongrab?.(e, { kind: 'area', id: leaf.id, from: leaf.id })}
        {@attach tooltip('Drag to dock on an edge, or onto a middle to swap')}></div>
      <span bind:this={menuBtn}><IconButton icon="more" label="Area options" size="sm" onclick={() => (menuOpen = !menuOpen)} /></span>
      <Menu bind:open={menuOpen} anchor={menuBtn} placement="bottom-end" items={menuItems} />
      {#if edge}
        <IconButton icon={foldIcon} label="Fold" tip="Fold this area to its edge" size="sm" shortcut={keyOf(cmd)} onclick={() => L.toggle(leaf.id, false)} />
      {/if}
    </header>
    {#if !tabs.length}
      <p class="empty k-hint">Pick a panel for this area with the menu at the top left, or drag a tab here.</p>
    {/if}
  </section>
{/if}

<style>
  .area { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; background: var(--bg); }
  header { display: flex; align-items: center; gap: var(--space-1); height: var(--ctl-h); flex: none; padding: 0 var(--space-2); background: var(--bg-raised); border-bottom: 1px solid var(--line-1); }
  /* the strip has all the room there is, so its names fold to icons (and its menu shows) only when they do not fit */
  .tabs { flex: 1 1 0; min-width: 0; align-self: stretch; display: flex; cursor: grab; }
  .tabs :global(button) { cursor: default; }
  .tabs :global(.dtabs) { flex: 1; min-width: 0; }
  /* what is left of the handle when the tabs fill the strip; with room, the strip beside them is the handle */
  .grab { flex: 0 0 var(--space-4); align-self: stretch; cursor: grab; }
  .grab.wide { flex: 1; }
  .pick { font-size: var(--fs-2); color: var(--tx-mut); padding: 0 var(--space-3); }
  .pick:hover { color: var(--tx-hi); }
  .empty { margin: auto; padding: var(--space-6); text-align: center; max-width: 28ch; }
  .rail { display: flex; gap: 1px; width: 100%; height: 100%; background: var(--bg-raised); overflow: auto; scrollbar-width: none; }
  .rail.left, .rail.right { flex-direction: column; padding-top: var(--space-2); }
  .rail.top, .rail.bottom { padding-left: var(--space-2); border-top: 1px solid var(--line-1); }
  .rtab { display: flex; align-items: center; gap: var(--space-2); font-size: var(--fs-1); font-weight: 500; text-transform: uppercase; letter-spacing: var(--caps-track); color: var(--tx-mut); padding: var(--space-4) 0; white-space: nowrap; }
  .rail:global(.tight) .rtab span { display: none; }   /* too many names for the edge: icons, the names in their tooltips */
  .rtab :global(svg) { flex: none; }
  /* ten icons in the lowest dock (200 px, Refine on a 768 px screen): they give up their padding before one is cut off; beyond that the rail scrolls */
  .rail:is(.left, .right):global(.tight) .rtab { flex: 0 1 30px; padding: 2px 0; justify-content: center; }
  .rail.left .rtab :global(svg) { transform: rotate(180deg); }
  .rail.left .rtab, .rail.right .rtab { writing-mode: vertical-rl; }
  .rail.left .rtab { transform: rotate(180deg); }
  .rail.top .rtab, .rail.bottom .rtab { padding: 0 var(--space-5); }
  .rtab:hover { color: var(--tx-hi); background: var(--bg-hover); }
  .rtab i { font-style: normal; color: var(--warn-ink); }
</style>
