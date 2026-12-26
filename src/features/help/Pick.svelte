<!--
  Pick: "What is this?" from the Help menu. The pointer is a question mark and rings what it is on; the next click asks for its help
  and presses nothing. Escape or a right click leaves. A sheet of glass over the window takes the pointer, so nothing under it does.
-->
<script>
  let { onpick } = $props();
  let glass = $state(), ring = $state(), tip = $state({ x: -99, y: -99 });

  /** what is under the glass at a point: the control, else the element itself */
  function under(x, y) {
    glass.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    glass.style.pointerEvents = '';
    return el;
  }
  function move(e) {
    tip = { x: e.clientX, y: e.clientY };
    const el = under(e.clientX, e.clientY), c = el?.closest('button, input, select, a[href], label, [role], [data-command], [data-prop], [data-row], [data-panel]') || el, r = c?.getBoundingClientRect();
    ring.style.display = r && r.height < innerHeight * 0.4 && r.width < innerWidth * 0.8 ? 'block' : 'none';
    if (r) Object.assign(ring.style, { left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' });
  }
  function show(el) {
    el.showPopover();
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onpick(null); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="glass" popover="manual" data-testid="help-pick" bind:this={glass} {@attach show} onpointermove={move} oncontextmenu={(e) => { e.preventDefault(); onpick(null); }}
  onclick={(e) => { e.stopPropagation(); onpick(under(e.clientX, e.clientY), e.clientX, e.clientY); }}>
  <div class="ring" bind:this={ring}></div>
  <p class="say" class:low={tip.y < 80}>Click a thing to read about it. <kbd>Esc</kbd> leaves.</p>
</div>

<style>
  .glass { position: fixed; inset: 0; width: 100vw; height: 100vh; margin: 0; padding: 0; border: 0; background: transparent; cursor: help; overflow: hidden; }
  .ring { position: fixed; display: none; border: 1px solid var(--accent); border-radius: var(--radius); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); pointer-events: none; }
  .say { position: fixed; left: 50%; top: var(--space-6); translate: -50% 0; margin: 0; padding: var(--space-3) var(--space-5); color: var(--tx); background: var(--bg-card); border: 1px solid var(--line-3); border-top: 2px solid var(--accent); border-radius: var(--radius); box-shadow: var(--shadow-2); font: var(--fs-3) / 1.4 var(--font); pointer-events: none; }
  .say.low { top: auto; bottom: var(--space-8); }
  kbd { font: 500 var(--fs-1) / 1 var(--mono); padding: 2px 4px; border: 1px solid var(--line-2); border-bottom-width: 2px; border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx-val); }
</style>
