<!--
  MenuList (internal): one menu panel, and its open submenu (itself, recursively). Menu, MenuBar and
  contextmenu.js render it; the API is theirs (docs/menus.md).

  Focus stays on the panel (role=menu, tabindex=-1); the keyboard's row is aria-activedescendant +
  data-active, as in Select and ComboBox. A submenu is a top-layer popover nested in its parent's DOM, so
  the parent's outside-click rule covers it; its keys stop at its own panel.
-->
<script module>
  // Input modality: a menu opened from the keyboard starts on its first row; one opened by the pointer on none.
  // Installed on first use (not at import), so importing the kit has no side effects.
  let keyed = false, watching = false;
  export function watchModality() {
    if (watching) return;
    watching = true;
    document.addEventListener('keydown', () => { keyed = true; }, true);
    document.addEventListener('pointerdown', () => { keyed = false; }, true);
  }
</script>

<script>
  import { untrack } from 'svelte';
  watchModality();
  import Icon from './Icon.svelte';
  import MenuList from './MenuList.svelte';
  import { float, dismiss } from './position.js';
  import { nextIndex, createTypeahead, nextId } from './focus.js';
  import { shortcutText } from './keys.js';
  import { tooltip } from './tooltip.js';
  import { isRow, menuColumns, trailHeads, searchItems, searchKey, autoAlign, reveal, drawLater } from './menus.js';

  const GRACE_MS = 300;   // a pointer resting this long on another row on its way to the submenu means that row
  const TELL_MS = 120;    // the same, when it stops before it has gone far enough to show where it is heading

  let {
    items = [],
    search = false,          // printable keys build a query that searches every submenu (else typeahead)
    anchor,                  // level 0: Element | {x, y, width?, height?}; submenus: the opener row
    container = null,        // submenus: the parent panel
    placement = 'bottom-start',
    offset = 2,
    level = 0,
    initial = 'auto',        // 'first' | 'last' | 'none' | 'auto' (first when opened from the keyboard)
    inside = [],             // level 0: elements a pointerdown on does not close it (the anchor, a menubar)
    label = undefined,
    onselect,                // (item, e) a leaf was chosen
    onclose,                 // (reason) 'select' | 'escape' | 'left' | 'tab' | 'outside'
    onnav,                   // (dir) ArrowRight on a leaf / ArrowLeft at level 0: MenuBar moves
    onenter,                 // submenus: the pointer reached this panel (the parent stops its grace timer)
    onactive,                // (item | null) the row the pointer / keys are on (a preview of what it would pick), an open submenu's row first
    class: cls = '',
    ...rest
  } = $props();

  let el = $state();
  let active = $state(-1);
  let sub = $state(-1);            // row whose submenu is open
  let subInitial = $state('none');
  let subGen = $state(0);
  let grace = 0, restore = null;
  let query = $state('');
  let subActive = $state.raw(null);   // the open submenu's row under the pointer / keys (its onactive)
  const typeahead = createTypeahead();
  const found = $derived(query ? searchItems(items, query) : []);
  const shown = $derived(query ? [{ section: `Search: ${query}` }, ...(found.length ? found : [{ section: 'No matches' }])] : items.filter((it) => it.search !== 'only'));

  const cols = $derived(menuColumns(shown));
  // a row inside the open submenu wins over its opener (the parts' measures: see and pick)
  $effect(() => { const it = (sub >= 0 ? subActive : null) ?? rows[active]?.it ?? null; if (onactive) untrack(() => onactive(it)); });
  // paw-u1xca, the owner: "pointer but see through": while the row under the pointer plays a preview (its `peek`), every panel of
  // the menu lets the page show through; the row itself stays readable
  const seeThrough = $derived.by(() => { const it = (sub >= 0 ? subActive : null) ?? rows[active]?.it; return level === 0 && !!it?.peek && !it.disabled; });
  const model = $derived.by(() => {
    let r = 0;
    return shown.map((it) => (isRow(it) ? { it, ri: r++, id: nextId('k-mi') } : { it }));
  });
  const rows = $derived(model.filter((m) => m.ri !== undefined));
  const off = (i) => !!rows[i]?.it.disabled;
  const hasSub = (i) => !!rows[i]?.it.items?.length && !off(i);
  const rowEl = (i) => (rows[i] ? document.getElementById(rows[i].id) : null);
  const role = (it) => it.type === 'radio' ? 'menuitemradio' : it.type === 'checkbox' || it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem';

  function setActive(i, scroll) {
    active = i;
    if (scroll && i >= 0) reveal(el, rowEl(i));
  }
  function openSub(i, how) {
    clearTimeout(grace);
    if (sub === i && how === 'none') return;
    sub = i;
    subInitial = how;
    subGen++;
  }
  function closeSub(refocus) {
    clearTimeout(grace);
    if (sub < 0) return;
    if (refocus) { active = sub; el.focus({ preventScroll: true }); }
    sub = -1;
  }
  function close(reason) {
    if (level === 0) restore?.();
    onclose?.(reason);
  }
  /** A leaf: level 0 closes the tree, then runs it. */
  function pick(it, e) {
    if (level > 0) return onselect?.(it, e);
    close('select');
    it.run?.();
    onselect?.(it, e);
  }
  function childClosed(reason) {
    if (reason === 'escape' || reason === 'left') closeSub(true);
    else close(reason);
  }

  function onkey(e) {
    if (e.target !== el) return;   // a submenu's keys bubble through this panel: not ours
    const k = e.key, n = rows.length;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const page = Math.max(1, Math.floor(el.clientHeight / (rowEl(0)?.offsetHeight || 24)) - 1);
    const to = nextIndex(n, active, k, { disabled: off, page });
    if (to != null) {
      stop();
      if (sub >= 0 && to !== sub) closeSub();
      setActive(to, true);
      return;
    }
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const nq = search ? searchKey(query, k, plain) : null;
    if (nq !== null) {
      stop();
      closeSub();
      query = nq;
      setActive(query && found.length ? 0 : -1, true);
      return;
    }
    if (!search && plain && k.length === 1) {
      const t = typeahead(k, rows.map((r) => r.it.label), active, off);
      if (t != null) { stop(); if (sub !== t) closeSub(); setActive(t, true); return; }
    }
    const it = rows[active]?.it;
    switch (k) {
      case 'Enter':
      case ' ':
        stop();
        if (it && !it.disabled) hasSub(active) ? openSub(active, 'first') : pick(it, e);
        return;
      case 'ArrowRight':
        stop();
        if (hasSub(active)) openSub(active, 'first');
        else onnav?.(1);
        return;
      case 'ArrowLeft':
        stop();
        if (level > 0) onclose?.('left');
        else onnav?.(-1);
        return;
      case 'Escape':
        stop();
        if (level > 0) onclose?.('escape'); else close('escape');
        return;
      case 'Tab':
        // No preventDefault: focus goes back to the anchor first, then Tab moves on from there.
        if (level > 0) onclose?.('tab'); else close('tab');
        return;
    }
    // An open menu is modal for the keyboard: no other key (5, Ctrl+2…) reaches app shortcuts behind it.
    e.stopPropagation();
  }

  let trail = [];   // the pointer's places over this panel since it came onto the row whose submenu is open (trailHeads)
  /** How long the pointer has to rest on another row to take it while a submenu is open: 0 = it is not on its way there. */
  function patience() {
    const box = el.querySelector('.k-menu')?.getBoundingClientRect();   // the open submenu
    const to = box ? trailHeads(trail, box) : false;
    return to ? GRACE_MS : to === null ? TELL_MS : 0;
  }
  function hover(i, e) {
    if (e.pointerType === 'touch') return;
    onenter?.();
    trail = [...trail.slice(-63), { x: e.clientX, y: e.clientY }];
    if (document.activeElement !== el) el.focus({ preventScroll: true });   // the keys follow the pointer
    clearTimeout(grace);
    // On its way into the open submenu: the rows it crosses stay quiet. Resting on one takes it after all.
    const wait = sub >= 0 && sub !== i ? patience() : 0;
    if (wait) grace = setTimeout(() => land(i), wait);
    else land(i);
  }
  /** The pointer is on row i: it lights up, its submenu opens, another row's closes. */
  function land(i) {
    const want = off(i) ? -1 : i;
    if (active === want && (sub < 0 || sub === i)) return;
    active = want;
    trail = trail.slice(-1);
    if (sub !== i) closeSub();
    if (sub < 0 && hasSub(i)) openSub(i, 'none');
  }
  function unhover(i) {
    clearTimeout(grace);   // left the row: whatever comes next decides (another row, the submenu, or nothing: it stays open)
    if (sub !== i && active === i) active = -1;
  }
  function subEntered() {
    clearTimeout(grace);
    trail = [];
    if (sub >= 0) active = sub;
  }
  function click(i, e) {
    const it = rows[i].it;
    if (it.disabled) return;
    if (hasSub(i)) { if (sub !== i) openSub(i, e.detail === 0 ? 'first' : 'none'); return; }
    pick(it, e);
  }

  let placed = null;
  $effect(() => { if (query || shown) untrack(() => placed?.update()); });   // the list changed: placed before it is painted (float's own watch is a frame late)

  function setup(node) {
    return untrack(() => {
      const before = document.activeElement;
      node.addEventListener('keydown', onkey);   // before dismiss(): this one handles Escape
      let pl = placement, at = anchor, gap = offset;
      if (level > 0) {
        // Beside the parent panel, the first row level with the opener.
        pl = 'right-start';
        gap = -1;   // the two frames share one hairline
        at = () => {
          const r = anchor.getBoundingClientRect(), m = container.getBoundingClientRect();
          const first = node.querySelector('.k-item');
          return { x: m.left, y: r.top - (first ? first.offsetTop : 0) - node.clientTop, width: m.width, height: r.height };
        };
      } else {
        node.showPopover();
        const a = anchor instanceof Element ? anchor.getBoundingClientRect() : { x: anchor.x, y: anchor.y, width: anchor.width ?? 0, height: anchor.height ?? 0 };
        const vh = document.documentElement.clientHeight, room = Math.max(a.y, vh - a.y - a.height) - offset - 8;
        // At a point with room for the whole menu neither above nor below: beside it, over the window's full height.
        if (!(anchor instanceof Element) && node.offsetHeight > room) pl = 'right-start';
        else pl = autoAlign(placement, { x: a.x, width: a.width }, node.offsetWidth, document.documentElement.clientWidth);
      }
      const f = placed = float(node, at, { placement: pl, offset: gap, hold: search ? 160 : undefined });
      const undismiss = level === 0 ? dismiss(node, () => close('outside'), inside) : null;

      let how = initial === 'auto' ? (keyed ? 'first' : 'none') : initial;
      if (how === 'first' || how === 'last') setActive(nextIndex(rows.length, -1, how === 'first' ? 'Home' : 'End', { disabled: off }) ?? -1, true);
      if (level === 0 || how !== 'none') node.focus({ preventScroll: true });

      if (level === 0) {
        let done = false;
        restore = () => {
          if (done) return;
          done = true;
          const a = document.activeElement;
          if (a && a !== document.body && !node.contains(a)) return;   // focus already went elsewhere
          const back = anchor instanceof Element ? anchor : before;
          if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
        };
      }
      return () => {
        clearTimeout(grace);
        onactive?.(null);   // closed by its owner (a second click on its button): nothing is under the pointer any more
        node.removeEventListener('keydown', onkey);
        undismiss?.();
        f.destroy();
        restore?.();
      };
    });
  }
</script>

<div
  bind:this={el}
  class="k-pop k-menu {cls}"
  role="menu"
  tabindex="-1"
  popover="manual"
  aria-label={label}
  aria-activedescendant={rows[active]?.id}
  data-gutters={cols.gutters}
  data-subs={cols.subs || undefined}
  data-level={level}
  data-searching={query ? '' : undefined}
  data-peek={seeThrough || undefined}
  {...rest}
  {@attach setup}
>
  {#each model as m}
    {#if m.it.separator}
      <div class="k-menu-sep" role="separator"></div>
    {:else if m.ri === undefined}
      <div class="k-menu-sec k-caps" role="presentation" data-help={m.it.help}>{m.it.section}</div>
    {:else}
      {@const it = m.it}
      {@const ri = m.ri}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
      <div
        class="k-item"
        id={m.id}
        role={role(it)}
        aria-checked={role(it) === 'menuitem' ? undefined : !!it.checked}
        aria-disabled={it.disabled ? 'true' : undefined}
        aria-haspopup={it.items ? 'menu' : undefined}
        aria-expanded={it.items ? sub === ri : undefined}
        aria-keyshortcuts={it.shortcut || undefined}
        data-active={active === ri || undefined}
        data-command={it.command}
        data-help={it.help}
        onpointermove={(e) => hover(ri, e)}
        onpointerleave={() => unhover(ri)}
        onclick={(e) => click(ri, e)}
        {@attach tooltip({ text: it.tip, placement: 'right' })}
      >
        {#if cols.gutters === 2 || (cols.gutters && !it.icon && !it.color)}<span class="k-item-check">{#if it.checked}<Icon name={it.type === 'radio' ? 'dot' : 'check'} />{/if}</span>{/if}
        {#if cols.gutters === 2 || (cols.gutters && (it.icon || it.color))}<span class="k-item-icon">{#if it.icon}<Icon name={it.icon} />{:else if it.color}<span class="k-item-swatch" style:background={it.color}></span>{/if}</span>{/if}
        <span class="k-item-label">{it.label}</span>
        <span class="k-item-keys">{#if it.draw}
          {@const at = it.mark?.()}
          <svg class="k-item-draw" viewBox="0 -5 100 110" preserveAspectRatio="none" aria-hidden="true">
            {#if at != null}<line x1={at} x2={at} y1="-5" y2="105" />{/if}
            <path {@attach (n) => drawLater(() => { const d = it.draw(), put = (x) => n.setAttribute('d', x); return d?.then ? d.then(put) : put(d); }, { level, first: !!it.checked })} />
          </svg>
        {:else if it.detail}<span class="k-item-detail">{it.detail}</span>{:else}{it.shortcut ? shortcutText(it.shortcut) : ''}{/if}</span>
        {#if cols.subs}<span class="k-item-chev">{#if it.items}<Icon name="chevron-right" size={12} />{/if}</span>{/if}
      </div>
      {#if sub === ri}
        {#key subGen}
          <MenuList
            items={it.items}
            anchor={rowEl(ri)}
            container={el}
            level={level + 1}
            initial={subInitial}
            label={it.label}
            onselect={pick}
            onclose={childClosed}
            {onnav}
            onenter={subEntered}
            onactive={onactive ? (it) => (subActive = it) : undefined}
          />
        {/key}
      {/if}
    {/if}
  {/each}
</div>

<style>
  .k-menu { min-width: 12rem; }
  /* Only the columns this panel uses (a nested panel sets its own); section titles start on the label column. */
  .k-menu { --m-gutters: ; --m-sub: ; --m-lead: var(--space-4); }
  .k-menu[data-gutters='1'] { --m-gutters: 16px; --m-lead: calc(var(--space-3) * 2 + 16px); }
  .k-menu[data-gutters='2'] { --m-gutters: 16px 16px; --m-lead: calc(var(--space-3) * 3 + 32px); }
  .k-menu[data-subs] { --m-sub: 12px; }
  .k-menu > .k-item { grid-template-columns: var(--m-gutters) minmax(0, 1fr) auto var(--m-sub); }
  .k-menu[data-searching] > .k-item { grid-template-columns: var(--m-gutters) auto minmax(0, 1fr) var(--m-sub); }   /* short of room: where it lives is cut, never its name */
  .k-menu[data-searching] > .k-item > .k-item-keys { min-width: 0; justify-self: end; max-width: 100%; }
  .k-menu[data-gutters='0'] > .k-item { padding-left: var(--space-4); }
  .k-menu > .k-menu-sec { padding-left: var(--m-lead); }
  .k-item-check, .k-item-icon, .k-item-chev { display: grid; place-items: center; }
  .k-item-check { color: var(--accent-ink); }
  .k-item-swatch { width: 10px; height: 10px; border-radius: 50%; }
  .k-item-chev, .k-item-detail { color: var(--tx-mut); }
  .k-item-detail { display: block; max-width: 16rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .k-menu:has(.k-item-draw) { max-width: min(42rem, calc(100vw - 16px)); }   /* the labels keep the room they had */
  .k-item-draw { display: block; width: 200px; height: var(--row-h); margin: var(--space-1) 0; background: var(--bg-sunken); fill: none; stroke: var(--tx); }
  .k-item-draw > * { vector-effect: non-scaling-stroke; }
  .k-item-draw > line { stroke: var(--tx-mut); }
  .k-item-draw > path { stroke-width: 1.25; stroke-linejoin: round; }
  .k-item[aria-checked='true'] .k-item-draw > path { stroke: var(--accent-ink); stroke-width: 1.75; }
  .k-item[aria-expanded='true'] { background: var(--bg-hover); color: var(--tx-hi); }
  .k-item[aria-disabled='true'] :is(.k-item-check, .k-item-chev) { color: var(--tx-ghost); }
  /* The keyboard's bar only in the panel that has focus; an ancestor's opener keeps just its fill. */
  .k-menu:not(:focus) > .k-item[data-active]::before { content: none; }
  /* A preview plays behind it: the panels go to glass, no blur (the line behind has to be read), nothing moves. */
  .k-menu { transition: background-color var(--t-quick), box-shadow var(--t-quick); }
  .k-menu > * { transition: opacity var(--t-quick); }
  .k-menu[data-peek], .k-menu[data-peek] :global(.k-menu) { background: color-mix(in srgb, var(--bg-overlay) 22%, transparent); box-shadow: none; }
  .k-menu[data-peek] > :not([data-active], :global(.k-menu)), .k-menu[data-peek] :global(.k-menu > :not([data-active], .k-menu)) { opacity: 0.4; }
  .k-menu[data-peek] > .k-item[data-active], .k-menu[data-peek] :global(.k-menu > .k-item[data-active]) { background: var(--bg-overlay); }
  .k-menu-sec { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: none; }
</style>
