<!--
  Tabs: a line-style tab list (WAI-ARIA tabs, automatic activation, roving tabindex) and, when `children` is
  given, the one tabpanel it controls. Too many tabs for the width: the tabs that have an icon show it alone (their name in
  a tooltip) and the active one's name stands after the last tab, so no icon moves when another is picked; still too many: a run of whole tabs shows, in order and with the active
  one in it, and a trailing "More tabs" button opens a menu of every tab. The wheel moves the run tab by tab.
  <Tabs label="Side panel" tabs={[{ id: 'insp', label: 'Inspector', icon: 'settings' },
        { id: 'prob', label: 'Problems', badge: 12, badgeTone: 'warn' }]} bind:value>
    {#snippet children(id)}{#if id === 'insp'}…{/if}{/snippet}
  </Tabs>
  Internal classes carry a `kit-` prefix so a host stylesheet's bare `.label` / `.tab` cannot reach them.
-->
<script>
  import { untrack, flushSync } from 'svelte';
  import Icon from './Icon.svelte';
  import Dither from './Dither.svelte';
  import Badge from './Badge.svelte';
  import IconButton from './IconButton.svelte';
  import Menu from './Menu.svelte';
  import { nextIndex, nextId } from './focus.js';
  import { tabRun } from './position.js';
  import { tooltip } from './tooltip.js';

  let {
    tabs = [], value = $bindable(), size = 'md', label, overflow = 'menu' /* 'scroll' once hid the button; both show it now */, onchange, children, class: cls = '', ...rest
  } = $props();

  const uid = nextId('k-tabs');
  const active = $derived(tabs.some((t) => t.id === value) ? value : tabs.find((t) => !t.disabled)?.id);
  const activeIdx = $derived(tabs.findIndex((t) => t.id === active));
  let list = $state(null);
  let over = $state(false);      // the tabs are wider than the bar: show the overflow button
  let squeeze = $state(false);   // the names did not fit: tabs with an icon show it alone, the active one's name after the strip
  let natural = 0;               // the list's width with every name shown (measured while not squeezed)
  let run = $state.raw([0, Infinity]);   // [first, last] tab that shows; the rest are in the menu
  let shift = $state(0);         // px the strip is moved left so tab `first` starts it
  let menuOpen = $state(false);
  let moreBtn = $state(null);
  const alone = (t) => squeeze && !!t.icon;
  let nameRoom = $state(false);  // what the icons leave holds a readable piece of the name
  const named = $derived(nameRoom && alone(tabs[activeIdx] || {}) ? tabs[activeIdx].label : '');
  const hasBadge = (t) => t.badge != null && t.badge !== '';
  const menuItems = $derived(tabs.map((t) => ({
    id: t.id, icon: t.icon, type: 'radio', checked: t.id === active, disabled: t.disabled,
    label: hasBadge(t) ? `${t.label} (${t.badge})` : t.label,
  })));

  // The active tab's value: 0 to 1 as it fills, from the side the choice came from (dir 1: from its left).
  let last = -1, dir = $state(0);
  $effect.pre(() => { const i = activeIdx; if (i !== last) { dir = last < 0 || i < 0 ? 0 : Math.sign(i - last); last = i; } });
  const cov = (x, y, w, h, v) => ((dir < 0 ? w - x : x) < v * w ? 0.5 : 0);

  function select(i, e) {
    const t = tabs[i];
    if (!t || t.disabled) return;
    reveal(i);
    if (t.id === active) return;
    value = t.id;
    onchange?.(t.id, e);
  }

  // From the overflow menu: same as a click, then focus the tab (the menu already put focus on its button).
  function pick(item, e) {
    const i = tabs.findIndex((t) => t.id === item.id);
    select(i, e);
    focusTab(i);
  }
  // A tab outside the run is hidden until the next paint of the strip, and a hidden element takes no focus.
  function focusTab(i) { flushSync(); list?.children[i]?.focus({ preventScroll: true }); }

  const widths = () => [...list.children].map((c) => c.getBoundingClientRect().width);
  const total = () => widths().reduce((a, w) => a + w, 0);
  /** Show the run of whole tabs that holds tab i (-1: whatever starts at `from`). The strip never scrolls and never cuts one. */
  function reveal(i, from = run[0]) {
    if (!list) return;
    const w = widths(), next = over ? tabRun(w, list.clientWidth, i, from) : [0, Infinity];
    if (next[0] !== run[0] || next[1] !== run[1]) run = next;
    shift = w.slice(0, next[0]).reduce((a, x) => a + x, 0);
  }

  function onkeydown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const cur = [...list.children].indexOf(document.activeElement);
    const i = nextIndex(tabs.length, cur < 0 ? activeIdx : cur, e.key, { orientation: 'horizontal', disabled: (k) => !!tabs[k].disabled });
    if (i == null) return;
    e.preventDefault();
    select(i, e);
    focusTab(i);
  }

  // Overflow is the tabs' total width against the whole bar's. Neither changes when the button comes or
  // goes, so the strip cannot flip back and forth at the threshold.
  $effect(() => {
    void tabs;   // re-observe the tab elements when the tabs change
    const node = list;
    if (!node) return;
    const ro = new ResizeObserver(() => {
      const room = node.parentElement.clientWidth;
      const need = total();
      if (!squeeze && need > room + 0.5 && tabs.some((t) => t.icon)) { natural = need; squeeze = true; return; }
      if (squeeze && natural <= room) { squeeze = false; return; }
      over = need > room + 0.5;
      nameRoom = room - need >= 32;
      if (!over) menuOpen = false;
      reveal(activeIdx);
    });
    ro.observe(node.parentElement);
    ro.observe(node);
    for (const c of node.children) ro.observe(c);
    return () => ro.disconnect();
  });
  const names = $derived(tabs.map((t) => t.id + '\u0000' + t.label).join('\u0001'));
  $effect(() => { void names; squeeze = false; });   // other tabs or names: measure them again
  $effect(() => { const i = activeIdx; void over; untrack(() => reveal(i)); });   // a value set from outside comes into view too

  // The wheel over the strip moves the run by one tab.
  function wheeler(node) {
    const wheel = (e) => {
      const d = Math.sign(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
      if (!over || !d) return;
      e.preventDefault();
      if (d < 0 || run[1] < tabs.length - 1) reveal(-1, run[0] + d);
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }
</script>

<div class="k-tabs kit-tabs-{size} {cls}" {...rest}>
  <div class="kit-tab-bar">
    <!-- svelte-ignore a11y_interactive_supports_focus (focus lives on the tabs: roving tabindex) -->
    <div class="kit-tab-list" class:kit-tab-over={over} role="tablist" aria-label={label} bind:this={list} {onkeydown} {@attach wheeler} style:--shift="{-shift}px">
      {#each tabs as t, i (t.id)}
        <button
          type="button"
          role="tab"
          class="kit-tab"
          class:kit-tab-out={over && (i < run[0] || i > run[1])}
          class:kit-tab-iconly={alone(t)}
          aria-label={alone(t) ? t.label : undefined}
          {@attach tooltip(alone(t) && t.id !== active ? t.label : '')}
          id="{uid}-{i}"
          aria-selected={t.id === active}
          aria-controls={children && t.id === active ? `${uid}-p` : undefined}
          tabindex={t.id === active ? 0 : -1}
          disabled={t.disabled}
          onclick={(e) => select(i, e)}
        >
          {#if t.id === active}<Dither v={1} from={dir ? 0 : null} {cov} ink="var(--cell-sel)" class="kit-tab-fill" />{/if}
          {#if t.icon}<Icon name={t.icon} size={size === 'sm' ? 14 : 16} />{/if}
          <span class="kit-tab-label">{t.label}</span>
          {#if hasBadge(t)}
            <Badge tone={t.badgeTone ?? 'neutral'} num={typeof t.badge === 'number'}>{t.badge}</Badge>
          {/if}
        </button>
      {/each}
    </div>
    {#if named}<span class="kit-tab-name" aria-hidden="true" {@attach tooltip((n) => (n.scrollWidth > n.clientWidth ? named : ''))}>{named}</span>{/if}
    {#if over}
      <div class="kit-tab-more">
        <IconButton
          icon="chevron-down"
          label="More tabs"
          {size}
          tip={menuOpen ? '' : undefined}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onclick={() => (menuOpen = !menuOpen)}
          {@attach (n) => { moreBtn = n; }}
        />
        <Menu bind:open={menuOpen} anchor={moreBtn} placement="bottom-end" label={label ?? 'Tabs'} items={menuItems} onselect={pick} />
      </div>
    {/if}
  </div>
  {#if children}
    <div class="kit-tab-panel" role="tabpanel" id="{uid}-p" aria-labelledby="{uid}-{activeIdx}" tabindex="0">
      {@render children(active)}
    </div>
  {/if}
</div>

<style>
  .k-tabs { --tab-h: var(--ctl-h); display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .kit-tabs-sm { --tab-h: var(--ctl-h-sm); }
  .kit-tabs-lg { --tab-h: var(--ctl-h-lg); }

  /* The bar's bottom hairline is an inset shadow, so the active tab's indicator paints over it, flush. */
  .kit-tab-bar { flex: none; display: flex; min-width: 0; height: var(--tab-h); box-shadow: inset 0 -1px var(--line-1); }
  .kit-tab-list { position: relative; flex: 0 1 auto; display: flex; min-width: 0; overflow: clip; }
  .kit-tab-list:has(+ .kit-tab-name) { flex-shrink: 0; max-width: 100%; }
  .kit-tab-over:has(+ .kit-tab-name) { flex-shrink: 1; }
  .kit-tab-name { flex: 0 1 auto; min-width: 0; align-self: center; padding-left: var(--space-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--tx-hi); font-size: var(--fs-2); line-height: var(--lh-tight); }
  .kit-tab-over { flex: 1 1 auto; }   /* the button keeps the bar's end whatever the run's width */
  .kit-tab-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; line-height: var(--lh-tight); }   /* one name longer than the whole strip */
  .kit-tab-iconly .kit-tab-label { display: none; }
  .kit-tab-over > .kit-tab { translate: var(--shift); }
  .kit-tab-out { visibility: hidden; }

  .kit-tab {
    position: relative; flex: none; max-width: 100%; display: inline-flex; align-items: center; gap: var(--space-3);
    height: 100%; padding: 0 var(--space-4); margin: 0;
    border: 0; border-radius: 0; background: none;
    color: var(--tx-mut); font-size: var(--fs-ui); line-height: 1; white-space: nowrap;
    transition: color var(--t-quick) var(--ease-out);
  }
  .kit-tabs-sm .kit-tab { font-size: var(--fs-2); gap: var(--space-2); padding: 0 var(--space-3); }
  .kit-tabs-sm .kit-tab-iconly { padding: 0 5px; }   /* 24 px: room for the name */
  .kit-tab::after {
    content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
    background: var(--reality); opacity: 0; transition: opacity var(--t-quick) var(--ease-out);
  }
  .kit-tab:hover:not(:disabled) { color: var(--tx); }
  .kit-tab:active:not(:disabled) { color: var(--highlight); }
  .kit-tab[aria-selected='true'] { color: var(--tx-hi); }
  .kit-tab[aria-selected='true']::after { opacity: 1; }
  .kit-tab[aria-selected='true'] { isolation: isolate; }
  .kit-tab > :global(.kit-tab-fill) { z-index: -1; }
  .kit-tab:disabled { opacity: .45; cursor: not-allowed; }
  /* Inset: the list clips anything drawn outside a tab. */
  .kit-tab:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: calc(var(--ring-w) * -1); }

  /* The overflow button: flush square at the bar's end. Its left hairline and the bar's bottom one are drawn
     over it, so its hover fill never hides either. */
  .kit-tab-more { position: relative; flex: none; display: flex; }
  .kit-tab-more::after {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    box-shadow: inset 1px 0 var(--line-1), inset 0 -1px var(--line-1);
  }
  .kit-tab-more :global(.k-button) { border-radius: 0; }
  .kit-tab-more :global(.k-button[aria-expanded='true']) { background-color: var(--bg-hover); color: var(--tx-hi); }
  .kit-tab-more :global(.k-button:focus-visible) { outline-offset: calc(var(--ring-w) * -1); }

  .kit-tab-panel { flex: 1 1 auto; min-width: 0; min-height: 0; }
  .kit-tab-panel:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: calc(var(--ring-w) * -1); }
</style>
