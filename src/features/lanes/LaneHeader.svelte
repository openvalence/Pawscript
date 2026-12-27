<script>
  // paw-g56v: a lane's controls without a header bar (the owner: "the bar between goes away"). Over the lane's canvas: a narrow
  // left gutter with the axis color and its name written upwards (click = edit this lane, drag = reorder, double-click =
  // collapse, right-click = the lane menu) and, at the right edge, the lane's buttons (layers, solo, hide, lock, collapse): faint
  // until the lane is hovered, except one whose state is not the default (soloed, hidden, locked, ghosts off), which always
  // shows. In the header column the cell also says how many points (and how many are selected) and carries the lane's 100 / 50 / 0 at its right edge.
  // A collapsed lane is a thin strip (the same controls), so it can be opened again. Drops: LaneStack (the whole lane row).
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import ToggleButton from '../../ui/kit/ToggleButton.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { seriesVar } from '../../ui/kit/tokens.js';
  import { fmtKeys } from '../../app/keymap.js';
  import { lanes } from './state.svelte.js';
  import { axisSeries, ghostAxis } from './render.js';
  import { laneItems } from './commands.js';
  import { GUTTER_W, posToY } from './geom.js';
  import { zoneLine } from './deps.js';
  import { scriptOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live

  let { app, axis, cell = false } = $props();   // cell: in the timeline's header column (paw-168y.1), the name across, the buttons under it
  // (paw-o3o6t, the owner: "vertically perhaps?"): one per line down the cell's empty left side, a second column only when the lane is short
  const L = $derived(lanes(app));
  const focused = $derived(app.doc.activeAxis === axis);
  const count = $derived(scriptOf(app, axis).length ?? 0);
  const hasGhosts = $derived((app.doc.ghosts || []).some((g) => ghostAxis(g) === axis));
  const collapsed = $derived(L.flag('collapsed', axis));
  const hidden = $derived(L.flag('hidden', axis));
  const locked = $derived(L.flag('locked', axis));
  const soloed = $derived(L.solo === axis);
  const ghostsOn = $derived(!L.flag('ghostsOff', axis));

  const off = $derived(!hidden && !locked && !L.editable(axis));   // another lane is soloed: no button of this lane says so
  const filtered = $derived(L.ghostsFiltered && hasGhosts);
  const picked = $derived(app.doc.selection.axis === axis ? app.doc.selection.ats.size : 0);
  const plotH = $derived(L.plotH[axis] || 0);
  // the Zones view's names beside its line (the two regions' colors: machine/stroker.js REGIONS); a tick under one makes room for it
  const zl = $derived(zoneLine(app, axis)), zy = $derived(zl ? posToY(plotH, zl.pos) : 0);
  const inPlot = (y) => Math.round(Math.max(6, Math.min(plotH - 6, y)));
  const zoneTags = $derived(!zl || plotH < 26 ? [] : zl.only ? [{ y: inPlot(posToY(plotH, 75)), glans: zl.only === 'glans', text: zl.only === 'glans' ? 'Glans' : 'Shaft' }]
    : [{ y: Math.min(inPlot(zy - 7), plotH - 18), glans: zl.up, text: zl.up ? 'Glans' : 'Shaft' }, { y: Math.max(inPlot(zy + 7), 18), glans: !zl.up, text: zl.up ? 'Shaft' : 'Glans' }]);
  const ticks = $derived((plotH < 60 ? [] : plotH < 110 ? [100, 0] : [100, 50, 0]).filter((p) => !zoneTags.some((z) => Math.abs(z.y - posToY(plotH, p)) < 10)));
  const zoneTip = $derived(!zl ? [] : [zl.only === 'shaft' ? 'Zones: the entrance never reaches the glans' : zl.only ? 'Zones: the entrance never leaves the glans' : `Zones: the line is the sleeve's entrance at the corona${zl.up ? '' : '\nThe stroke window is inverted'}`]);
  const run = (id) => app.commands.run(id, { axis });
  let downs = 0;   // presses on the open header since a click on the strip opened it: that double-click's second press is not one that collapses it again
  const keys = (id) => fmtKeys(app.commands.keysFor?.(id)?.[0] || '');
  const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  // paw-unuy: the ghosts' names are the gutter's tooltip, not written over the lane: two named, then a count. Where what plays is not the
  // points, the tooltip says which line is which
  const short = (g) => ((g.name || g.id).length > 18 ? (g.name || g.id).slice(0, 17) + '…' : g.name || g.id);
  const shown = $derived(L.ghostsFor(axis)), ghostNames = $derived(shown.filter((g) => g.id !== 'final').map(short));
  const ghostLine = $derived(ghostNames.length > 3 ? `Ghosts: ${ghostNames.slice(0, 2).join(', ')} and ${ghostNames.length - 2} more` : `Ghosts: ${ghostNames.join(', ')}`);
  const tip = $derived([
    `${axis} · ${group(count)} point${count === 1 ? '' : 's'}${hidden ? ' · hidden' : ''}${locked ? ' · locked' : ''}${soloed ? ' · solo' : ''}`,
    ...(ghostNames.length < shown.length ? ['Thick line: what plays · thin line: the points'] : []),
    ...(ghostNames.length ? [ghostLine] : []),
    ...(filtered ? ['Some ghosts are filtered out'] : []),
    ...zoneTip,
    ...(off ? ['Not editable: another lane is soloed'] : []),
    collapsed ? 'Click: expand' : 'Click: edit · double-click: collapse',
    `Drag: reorder · ${keys('lanes.moveLaneUp')} / ${keys('lanes.moveLaneDown')}`,
    'Right-click: lane menu',
  ].join('\n'));

  function menu(e) {
    e.preventDefault();
    app.setActiveAxis(axis);
    L.menu = { x: e.clientX, y: e.clientY, items: laneItems(app, axis) };
  }
  function dragstart(e) {
    e.dataTransfer.setData('text/x-pawscript-lane', axis);
    e.dataTransfer.effectAllowed = 'move';
    const row = e.currentTarget.closest('.lrow');
    if (row) e.dataTransfer.setDragImage(row, 8, 10);
  }
</script>

{#snippet buttons()}
  <div class="btns">
    {#if hasGhosts}
      <ToggleButton size="sm" class={ghostsOn && !filtered ? '' : 'pin'} icon="layers" label="Ghosts on this lane" shortcut={keys('lanes.toggleLaneGhosts')} data-command="lanes.toggleLaneGhosts" bind:pressed={() => ghostsOn, () => run('lanes.toggleLaneGhosts')} />
    {/if}
    <ToggleButton size="sm" class={soloed ? 'solo pin' : 'solo'} aria-label="Solo" tip="Solo: only this lane can be edited" shortcut={keys('lanes.toggleSolo')} data-command="lanes.toggleSolo" bind:pressed={() => soloed, () => run('lanes.toggleSolo')}>S</ToggleButton>
    <IconButton size="sm" class={hidden ? 'pin' : ''} icon={hidden ? 'eye-off' : 'eye'} label={hidden ? 'Show lane' : 'Hide lane'} tip={hidden ? 'Show lane: draws its points' : 'Hide lane: hides its points'} shortcut={keys('lanes.toggleVisible')} data-command="lanes.toggleVisible" onclick={() => run('lanes.toggleVisible')} />
    <ToggleButton size="sm" class={locked ? 'pin' : ''} icon={locked ? 'lock' : 'unlock'} label="Lock lane" tip="Lock lane: its points cannot be edited" shortcut={keys('lanes.toggleLock')} data-command="lanes.toggleLock" bind:pressed={() => locked, () => run('lanes.toggleLock')} />
    {#if !collapsed}
      <IconButton size="sm" icon="chevron-up" label="Collapse {axis}" shortcut={keys('lanes.toggleCollapse')} aria-expanded="true" data-command="lanes.toggleCollapse" onclick={() => run('lanes.toggleCollapse')} />
    {/if}
  </div>
{/snippet}

{#if collapsed}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div class="strip" class:focused data-axis={axis} draggable="true" ondragstart={dragstart} oncontextmenu={menu} onclick={(e) => { if (!e.target.closest('button')) { downs = 0; run('lanes.toggleCollapse'); } }} {@attach tooltip(tip)}>
    <IconButton size="sm" icon="chevron-right" label="Expand {axis}" shortcut={keys('lanes.toggleCollapse')} aria-expanded="false" data-command="lanes.toggleCollapse" onclick={() => run('lanes.toggleCollapse')} />
    <span class="sw" style:background={seriesVar(axisSeries(axis))}></span>
    <span class="name">{axis}</span>
    <span class="k-hint">{count ? group(count) : 'empty'}</span>
    {@render buttons()}
  </div>
{:else}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="gutter" class:cell class:focused data-axis={axis} style:width={cell ? null : `${GUTTER_W}px`} draggable="true" ondragstart={dragstart}
    onpointerdown={() => { downs++; app.setActiveAxis(axis); }} ondblclick={() => { if (downs > 1) run('lanes.toggleCollapse'); }} oncontextmenu={menu} {@attach tooltip(tip)}>
    <span class="sw" style:background={seriesVar(axisSeries(axis))}></span>
    <span class="name">{axis}</span>
    {#if cell}
      <span class="k-hint cnt" class:picked={picked > 0}>{!count ? 'empty' : picked ? `${group(picked)} of ${group(count)}` : `${group(count)} point${count === 1 ? '' : 's'}`}</span>
      {#if off}<span class="k-hint off">not soloed</span>{/if}
      {#each zoneTags as z (z.text)}<i class="tick zone" aria-hidden="true" class:glans={z.glans} style:top="{z.y}px">{z.text}</i>{/each}
      {#each ticks as p (p)}<i class="tick k-num" aria-hidden="true" style:top="{Math.round(posToY(plotH, p))}px">{p}</i>{/each}
    {/if}
  </div>
  <div class="bw" class:cell>{@render buttons()}</div>
{/if}

<style>
  .gutter {
    position: absolute; left: 0; top: 0; bottom: 0; z-index: 2; display: flex; flex-direction: column-reverse; align-items: center; gap: 3px;
    padding: 4px 0; overflow: hidden; cursor: grab; user-select: none; color: var(--tx-mut);
    background: color-mix(in srgb, var(--bg-raised) 85%, transparent); border-right: var(--bw) solid var(--line-1);
  }
  .gutter:hover { color: var(--tx); }
  .gutter.focused { color: var(--tx-hi); box-shadow: inset 2px 0 0 var(--focus); }
  /* upwards (the mock-up): vertical, turned so it reads bottom to top from the color square; cut with an ellipsis */
  .gutter .name { writing-mode: vertical-rl; transform: rotate(180deg); flex: 0 1 auto; min-height: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-1); line-height: 1; }
  .sw { width: 8px; height: 8px; flex: none; border-radius: var(--radius); }
  .btns { position: absolute; top: 2px; right: 4px; z-index: 2; display: flex; align-items: center; gap: 2px; pointer-events: none; }
  .btns > :global(*) { pointer-events: auto; visibility: hidden; background: color-mix(in srgb, var(--bg-raised) 88%, transparent); }
  .btns > :global(.pin), :global(.lrow:hover) .btns > :global(*), .btns:has(:focus-visible) > :global(*) { visibility: visible; }
  /* in the header column: the whole cell, the swatch and the name across like every row's name, the count under it */
  .gutter.cell { right: 0; flex-direction: row; flex-wrap: wrap; align-items: center; align-content: flex-start; gap: 2px var(--space-2); padding: 1px var(--space-2) 0 var(--space-3); background: var(--bg-raised); border-right: var(--bw) solid var(--line-2); }
  .gutter.cell .name { writing-mode: horizontal-tb; transform: none; font: 500 var(--fs-1)/16px var(--font); letter-spacing: var(--caps-track, .08em); text-transform: uppercase; }
  .gutter.cell .cnt { flex-basis: 100%; font-size: var(--fs-1); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .gutter.cell .cnt.picked { color: var(--highlight); }
  .gutter.cell .off { position: absolute; left: 36px; top: 38px; font-size: var(--fs-1); }   /* right of the buttons' column */
  .tick { position: absolute; right: 5px; font: normal 400 9px/10px var(--mono); transform: translateY(-50%); color: var(--tx-mut); pointer-events: none; }   /* on its grid line */
  .tick.zone { font: 500 9px/10px var(--font); color: var(--series-blue); background: var(--bg-raised); padding-left: 3px; }
  .tick.zone.glans { color: var(--series-orange); }
  .gutter.cell.focused { box-shadow: inset 2px 0 0 var(--focus); }
  .bw { display: contents; }
  /* paw-o3o6t: in a column under the name and the count (a second column when it does not fit); on a lane too short for a column, a
     row at its foot again. The cell clips (LaneStack .lhead): a pinned button never draws over the next lane */
  .bw.cell .btns { top: 34px; bottom: 2px; left: var(--space-2); right: auto; flex-direction: column; flex-wrap: wrap; align-items: flex-start; align-content: flex-start; gap: 2px; }
  @container lanehead (max-height: 96px) { .bw.cell .btns { top: auto; flex-direction: row; flex-wrap: wrap-reverse; align-items: center; } }   /* five do not fit 104 px: the last wraps up, never clipped */
  .strip {
    position: relative; height: 100%; display: flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-2) 0 0;
    background: var(--bg-raised); color: var(--tx-mut); cursor: pointer; user-select: none; overflow: hidden; white-space: nowrap; font-size: var(--fs-1);
  }
  .strip.focused { box-shadow: inset 2px 0 0 var(--focus); }
  .strip .name { color: var(--tx); }
  .strip .btns { top: 0; }
</style>
