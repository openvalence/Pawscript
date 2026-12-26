<script>
  import { tooltip } from '../ui/kit/tooltip.js';
  // The timeline stack: rows from src/features/*/lane.js, sorted by order, full width (so lib/lane.js view math
  // lines up pixel for pixel across rows), each with a resizable height and a hide chip on hover; a hidden row leaves the
  // stack (paw-idb5: no strip at its foot; the bottom tray's Rows tab and any row chip's right-click bring it back). A row that
  // draws item kinds (lane.js `kinds`: Actions, Shots) hides its kinds instead, on every tab, and leaves a stub (KindStub).
  // Until features/lanes provides the editor, one fallback row per axis stands in.
  import Splitter from '../ui/kit/Splitter.svelte';
  import Button from '../ui/kit/Button.svelte';
  import { showContextMenu } from '../ui/kit/index.js';
  import FallbackLane from './FallbackLane.svelte';
  import { lanes } from './plugins.js';
  import { share, roomOf, fit } from './areas.js';
  import { rowsIn } from './layout.svelte.js';
  import { toastSpot } from '../ui/kit/position.js';
  import { toasts } from '../ui/kit/toast.svelte.js';
  import CutLines from '../features/timeline/CutLines.svelte';
  import { overlayCuts } from '../features/timeline/cut-lines.js';
  import KindStub from '../features/timeline/KindStub.svelte';
  import { hiddenOf, setHidden, rowState, STUB_H } from '../features/timeline/kinds-hidden.js';
  import { rowMenu } from '../features/timeline/commands-view.js';
  import { lookDrop } from '../features/timeline/looks.svelte.js';
  import { ROW_TIPS, ROW_SPLIT_TIP } from '../features/timeline/lane.js';

  let { app, grow = null } = $props();   // grow(px): the section's bottom edge (Areas), -> px applied; null when it cannot move
  let stackEl = $state();
  $effect(() => { app.mode; if (stackEl) stackEl.scrollTop = 0; });   // another tab: its rows from the top (not the last tab's scroll)
  // paw-ky2g: where toasts go (toastSpot): the lower right of the picture, so they cover no panel, transport or timeline,
  // and clear of the buttons of the empty / missing video card (data-toast-clear), measured again when a toast or the card comes
  $effect(() => {
    const el = stackEl, root = document.documentElement, VARS = ['--toast-right', '--toast-bottom', '--toast-room', '--toast-width'];
    void [toasts.length, app.player?.error, app.player?.missing, app.doc.media];
    if (!el) return;
    let mine = '';
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    // the picture as far as a floating panel over its right side leaves it (the guided tour's, in a small window)
    const free = (s, p) => (s && p && p.left < s.right && p.right > s.left && p.top < s.bottom ? { left: s.left, top: s.top, bottom: s.bottom, height: s.height, right: p.left, width: p.left - s.left } : s);
    const put = () => {
      const at = toastSpot({ W: innerWidth, H: innerHeight, stage: free(rect('[data-testid="video-stage"]'), rect('[data-toast-beside]')), timeline: el.getBoundingClientRect(), transport: rect('[role=toolbar][aria-label="Transport"]'),
        keep: [...document.querySelectorAll('[data-testid="video-stage"] [data-toast-clear] button')].map((b) => b.getBoundingClientRect()) });
      [at?.right, at?.bottom, at?.room, at?.width].forEach((v, i) => root.style.setProperty(VARS[i], v == null ? '' : v + 'px'));
      mine = root.style.getPropertyValue('--toast-bottom');
    };
    const ro = new ResizeObserver(put), stage = document.querySelector('[data-testid="video-stage"]');
    ro.observe(el); if (stage) ro.observe(stage);
    addEventListener('resize', put);   // (no put() here: the observer's first call comes before the paint, with the layout done; a second layout per toast otherwise, paw-yy2nk)
    return () => {
      ro.disconnect(); removeEventListener('resize', put);
      if (root.style.getPropertyValue('--toast-bottom') === mine) VARS.forEach((v) => root.style.removeProperty(v));   // another tab's timeline may have set it since
    };
  });
  const layout = $derived(app.layout);
  const hasEditor = lanes.some((l) => l.feature === 'lanes');
  const axes = $derived(Object.keys(app.doc.axes).length ? Object.keys(app.doc.axes) : ['stroke']);
  const rows = $derived(rowsIn([
    ...lanes,
    ...(hasEditor ? [] : axes.map((a, i) => ({ id: 'fallback:' + a, title: a, order: 50 + i / 100, height: a === app.doc.activeAxis ? 'fill' : 64, fallback: a }))),
  ], app));

  const measured = $state({});   // px of 'fill' rows, so every lane gets a numeric height
  const heightOf = (r) => layout.row(r.id).height ?? r.height;
  /** px a row asks for on top of its height for now (lane.js `extra`; no row asks since Task 2.1, the plan reuses it in Phase 3); never stored. */
  const extraOf = (r) => { try { return Math.max(0, Math.round(r.extra?.(app) ?? 0)); } catch { return 0; } };
  // hidden rows leave the stack (the bottom tray's Rows tab, a row chip's right-click: Show); a kinds row is a stub instead
  const hidden = $derived(hiddenOf(app));
  const states = $derived(new Map(rows.map((r) => [r.id, r.height === 'fill' || r.fallback ? 'shown' : rowState(r, hidden, layout.row(r.id).collapsed)])));
  const isStub = (r) => states.get(r.id) === 'stub';
  const shown = $derived(rows.filter((r) => states.get(r.id) !== 'folded'));
  const hide = (r) => (r.kinds ? setHidden(app, r.kinds, true) : layout.setRow(r.id, { collapsed: true }));
  // paw-168y.4: a row's toolbar (lane.js `bar`: the lane editor's) sits over the whole stack, not between the rows and its row,
  // so the stroke window reads as one more row of the stack; the cut lines (CutLines) run from the Shots row's top (no Shots row: the ruler's foot)
  // down to the lane editor's row
  const bar = $derived(shown.find((r) => r.bar)?.bar ?? null);
  const cutsOn = $derived(overlayCuts(app.mode));
  // The section's height is set by its borders (Areas); inside it the rows share it (paw-3lmy): fixed rows keep their px, the fill
  // row (the lanes, the filmstrip) takes the rest, and when that is not enough the fixed rows give way (areas.js fit); a splitter
  // moves height between its neighbors (areas.js share). So no resize makes the stack scroll: it scrolls only when the rows'
  // minimums alone do not fit.
  const MIN_ROW = 16;
  let stackH = $state(0), snap = $state(null);   // snap: {i, s} the sizes when a splitter drag started
  // (a row's own minHeight holds for a fixed row too, paw-oln: the Tracker row's chip and range overrides need ~76 px)
  const prefs = $derived(shown.map((r) => { if (isStub(r)) return STUB_H; const h = heightOf(r); return h === 'fill' ? null : Math.max(r.minHeight ?? 0, (typeof h === 'number' ? h : 60) + extraOf(r)); }));
  const mins = $derived(shown.map((r) => (isStub(r) ? STUB_H : r.minHeight ?? (heightOf(r) === 'fill' ? 180 : MIN_ROW))));
  const avail = $derived(stackH - prefs.filter((p, k) => p != null && !isStub(shown[k])).length);   // less the 1 px splitters (a stub has none)
  const sizes = $derived(stackH ? fit(prefs, mins, avail) : prefs.map((p, k) => p ?? mins[k]));
  /** The fixed rows stored as `out` shows them (only those that differ), so the next gesture starts from what the owner sees.
   *  A stub keeps STUB_H (its row's own height is for when it shows again). */
  function keep(out) {
    const patch = {};
    shown.forEach((r, k) => { if (prefs[k] != null && !isStub(r) && out[k] !== prefs[k]) patch[r.id] = { height: Math.max(MIN_ROW, out[k] - extraOf(r)) }; });
    layout.setRows(patch);
  }
  function drag(i, v) {
    if (snap?.i !== i) snap = { i, s: sizes, done: 0 };
    if (i < snap.s.length - 1) keep(share(snap.s, mins, i, v - snap.s[i]));
    else snap.done += growEdge(i, v - snap.s[i] - snap.done);
  }
  // Row i's bottom edge d px down (the fill row's: the lanes' last grip, Ctrl+wheel over a lane): it trades with the rows under it;
  // under the last row it is the section's bottom edge (grow: the open dock, else the video). -> the px row i changed.
  function growEdge(i, d) {
    const s = sizes;
    d = Math.max(Math.round(d), mins[i] - s[i]);
    if (i < s.length - 1) { const out = share(s, mins, i, d); keep(out); return out[i] - s[i]; }
    if (!grow || !d) return 0;
    const over = Math.max(0, s.reduce((a, b) => a + b, 0) - avail);   // minimums that did not fit: those px come first
    const got = d < 0 ? grow(d) : Math.max(0, grow(d + over) - over), out = [...s];
    out[i] += got;
    keep(out);   // the other rows hold what they show: the section's change is row i's
    return got;
  }

  // the right-click menu of a row's whole header (commands-view.js rowMenu); the rows of this tab, fill rows left out, are its Rows submenu
  const menuRows = $derived(rows.filter((r) => r.height !== 'fill' && !r.fallback));
  const headMenu = (e, r) => { e.preventDefault(); showContextMenu(e, rowMenu(app, r, menuRows)); };
</script>

{#snippet failed(error, reset)}
  <div class="failed"><span class="k-caps">Lane crashed</span> <code>{error?.message || error}</code> <Button size="sm" onclick={reset}>Reload</Button></div>
{/snippet}

<div class="tl">
{#if bar}{@const B = bar}<div class="tbar"><B {app} /></div>{/if}
<div class="wrap">
<div class="stack k-scroll" role="group" aria-label="Timeline" bind:this={stackEl} bind:clientHeight={stackH} {@attach lookDrop(app)}>
  {#each shown as r, i (r.id)}
    {@const hh = heightOf(r)}
    {#if isStub(r)}
    <div class="row" data-row={r.id} style:height={sizes[i] + 'px'} oncontextmenu={(e) => headMenu(e, r)}><KindStub {app} row={r} /></div>
    {:else}
    <div class="row" data-row={r.id} class:fill={hh === 'fill'} class:active={r.fallback === app.doc.activeAxis || r.axis === app.doc.activeAxis}
      style:height={hh === 'fill' ? null : sizes[i] + 'px'} style:min-height={hh === 'fill' && r.minHeight ? r.minHeight + 'px' : null} bind:clientHeight={measured[r.id]}>
      <!-- paw-168y.1 (owner Q1): every row's name and its own switches in one header column on the left (lane.js `head`); a row that
           holds several (the lane editor, `ownHead`) draws its cells itself at the same width (--row-head-w) -->
      {#if !r.ownHead}
        <div class="rhead" role="group" aria-label={r.title} oncontextmenu={(e) => !r.fallback && headMenu(e, r)}>
          <span class="rname" {@attach tooltip(r.tip ?? ROW_TIPS[r.id] ?? '')}>{r.headTitle ?? r.title}</span>
          {#if r.head}{@const H = r.head}<div class="rctl"><H {app} height={hh === 'fill' ? measured[r.id] : sizes[i]} /></div>{/if}
          {#if hh !== 'fill' && !r.fallback}
            <button class="fold" onclick={() => hide(r)} aria-label="Hide {r.title}" {@attach tooltip(`Hide the ${r.title} row${r.kinds ? '\nLeaves a stub to show it again' : ''}`)}>‹</button>
          {/if}
        </div>
      {/if}
      <div class="rbody">
        <svelte:boundary {failed} onerror={(e) => console.error('[lane ' + r.id + ']', e)}>
          {#if r.fallback}<FallbackLane {app} axis={r.fallback} />{:else}<r.component {app} height={hh === 'fill' ? measured[r.id] || undefined : sizes[i]} grow={hh === 'fill' && (grow || i < shown.length - 1) ? (d) => growEdge(i, d) : undefined} />{/if}
        </svelte:boundary>
      </div>
    </div>
    {#if hh !== 'fill' && !r.fixed && (grow || i < shown.length - 1)}
      {@const s0 = snap?.i === i ? snap.s : sizes}
      {@const last = i === shown.length - 1}
      <Splitter orientation="horizontal" value={sizes[i]} min={last ? mins[i] : s0[i] - roomOf(s0, mins, 0, i + 1)} max={last ? s0[i] + 4000 : s0[i] + roomOf(s0, mins, i + 1, s0.length)} label="Resize {r.title}" class="rowsplit" {@attach tooltip(ROW_SPLIT_TIP)}
        onresize={(v) => drag(i, v)} oncommit={() => (snap = null)} onreset={() => layout.setRow(r.id, { height: null })} />
    {/if}
    {/if}
  {/each}
</div>
{#if cutsOn}<CutLines {app} stack={stackEl} />{/if}
</div>
</div>

<style>
  .tl { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .tbar { flex: none; }
  .wrap { position: relative; flex: 1 1 0; min-height: 0; }
  .stack { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow-y: auto; background: var(--bg-sunken); }
  .row { position: relative; flex: 0 1 auto; min-height: 16px; overflow: hidden; }   /* shrinks only by a rounding px: sizes fit the section */
  .stack > :global(.rowsplit:last-child::before), .stack > :global(.rowsplit:last-child::after) { bottom: 0; }   /* the section's bottom edge: no overhang (a 1-4 px scroll) */
  .row.fill { flex: 1 1 0; min-height: 180px; }
  .row { display: flex; }
  /* the header column (paw-168y.1): the same width on every row, so every row's body (its canvas) shares one x-axis */
  .stack { --row-head-w: 104px; }
  .rhead { position: relative; flex: none; width: var(--row-head-w); display: flex; align-items: flex-start; gap: var(--space-2); padding: 0 var(--space-2) 0 var(--space-3);
    box-sizing: border-box; background: var(--bg-raised); border-right: var(--bw) solid var(--line-2); overflow: hidden; }
  .rname { flex: 1 1 auto; min-width: 0; font: 500 var(--fs-1)/16px var(--font); letter-spacing: var(--caps-track, .08em); text-transform: uppercase; color: var(--tx-mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-top: 1px; }
  .rctl { position: absolute; inset: 0 0 0 0; pointer-events: none; }
  .rctl > :global(*) { pointer-events: auto; }
  .rbody { position: relative; flex: 1 1 0; min-width: 0; }
  .fold { flex: none; z-index: 3; margin-top: 1px; padding: 0 4px; height: 15px; line-height: 13px; border-radius: var(--radius); border: 1px solid transparent; color: var(--tx-ghost); font-size: var(--fs-1); opacity: 0; pointer-events: none; transition: opacity var(--t-quick) var(--ease-out); }
  .row:hover .fold, .fold:focus-visible { opacity: 1; pointer-events: auto; transition: none; }
  .fold:hover { color: var(--tx-hi); border-color: var(--line-4); background: var(--bg-card); }
  .failed { padding: var(--space-3); display: flex; gap: var(--space-4); align-items: center; font-size: var(--fs-2); }
  .failed code { color: var(--bad-ink, var(--bad)); font: var(--fs-1) var(--mono); }
</style>
