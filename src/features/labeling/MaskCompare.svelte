<!--
  MaskCompare: the compare row in the mask chain's picture window: up to six pictures of the test set, the Random draw, the
  scratch list or the folder, large and side by side, each with the shown part's result in the window's view; the sheet's runs
  (masktests.svelte.js: debounce, per-picture memo, SAM answers) feed it. Each cell frames its own region of interest (masktests.js
  roiRegions: the painted part, else the result, else the heat; largest first, R or the cell's count steps on); zoom and pan are
  shared in ROI terms. During a chain edit the ROIs hold still. A click shows that picture alone.
-->
<script>
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Spinner from '../../ui/kit/Spinner.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { eventChord } from '../../app/keymap.js';
  import { gridFor } from './heat.js';
  import { offPaint, paintView } from './chainworker.js';
  import { groupPaint } from '../tracking/colors.js';
  import { partWord } from '../tracking/groups.js';
  import { COMPARE_N, COMPARE_MAX, LINKED, tileCaption, roiRegions, roiAt, heldRegions, cellMatrix, zoomLinked, panLinked, wheelFactor } from './masktests.js';
  import { watchSheet } from './masktests.svelte.js';
  import MaskMarks from './MaskMarks.svelte';

  let { app, ws, bare = false } = $props();
  // svelte-ignore state_referenced_locally
  const T = ws.maskTests, ctl = ws.masks;
  // svelte-ignore state_referenced_locally
  watchSheet(ws);
  const hexRgb = (c) => { const h = /^#?([0-9a-f]{6})$/i.exec(String(c))?.[1]; return h ? [16, 8, 0].map((s) => (parseInt(h, 16) >> s) & 255) : [255, 255, 255]; };
  const TRUSTED = 0.75, CAUTION = 0.5, GAP = 4, CAP = 22, SETTLE_MS = 1200;

  const items = $derived(T.compareItems.map((x) => ({ ...x, name: x.im ? x.im.name : T.nameOf(x.it), src: app.backend?.mediaUrl?.(x.im ? x.im.path : T.fileOf(x.it)) || '' })));
  let rowW = $state(0), rowH = $state(0), nat = $state({}), at = $state({}), lv = $state({ ...LINKED });
  const cw = $derived(items.length ? Math.max(1, (rowW - GAP * (items.length - 1)) / items.length) : 1), ch = $derived(Math.max(1, rowH - CAP));

  // the ROIs hold still while the chain is being edited (a knob drag): result and heat ROIs come back when it settles
  let editing = $state(false), resetTick = $state(0), first = true, settle = 0;
  $effect(() => { void ctl.graph; if (first) { first = false; return; } editing = true; clearTimeout(settle); settle = setTimeout(() => { editing = false; }, SETTLE_MS); });
  $effect(() => () => clearTimeout(settle));
  const held = new Map();
  const rois = $derived.by(() => {
    const part = ctl.part, hold = editing, out = {};
    void resetTick;
    for (const x of items) { const k = `${x.id}|${part}`, r = heldRegions(held.get(k), roiRegions(T.roiSources(x.id, part), part), hold); held.set(k, r); out[x.id] = r; }
    return out;
  });
  const roiOf = (id) => roiAt(rois[id]?.regions, at[id] || 0, lv.fit);
  const step = (ids) => { for (const id of ids) if ((rois[id]?.regions.length || 0) > 1) at[id] = ((at[id] || 0) + 1) % rois[id].regions.length; };
  function fit(mode) { held.clear(); resetTick++; at = {}; lv = { ...LINKED, fit: mode }; }
  const matrixOf = (id) => { const n = nat[id]; return n ? cellMatrix(lv, roiOf(id), cw, ch, n.w, n.h) : null; };
  const styleOf = (id) => { const n = nat[id], m = matrixOf(id); return m ? `width:${n.w}px;height:${n.h}px;transform:matrix(${m.a},0,0,${m.d},${m.e},${m.f})` : 'visibility:hidden'; };

  // a cell's layers: the shown map (the previewed node's, else the result) in the window's view; its nested section when not previewing
  const dCell = $derived(app.settings?.get?.('tracking.groups.ditherCell') ?? 4);
  const innerOf = (t) => (!ctl.probe && t?.inner?.map ? { map: t.inner.map, part: t.inner.id } : null);
  const putPx = (cv, px) => { if (!px) { cv.width = 1; cv.height = 1; cv.getContext('2d').clearRect(0, 0, 1, 1); return; } cv.width = px.w; cv.height = px.h; cv.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0); };
  /** px (a promise | null) into the cell's canvas, unless the cell was drawn again meanwhile. */
  const putSoon = (cv, px) => { let live = true; if (px) px.then((x) => { if (live) putPx(cv, x); }); else putPx(cv, null); return () => { live = false; }; };
  const fillOf = (id, t, view, off) => (cv) => {
    const n = nat[id], inner = innerOf(t);
    return putSoon(cv, off || !t?.map || !n ? null : paintView(t.map, view, hexRgb(groupPaint('c1_' + ctl.part)), { section: inner && { map: inner.map, rgb: hexRgb(groupPaint('c1_' + inner.part)) }, grid: gridFor(n.w, n.h, Math.min(cw / n.w, ch / n.h), dCell) }));
  };
  const invOf = (t, on) => (cv) => putSoon(cv, on && t?.map ? offPaint('invert', t.map) : null);
  const needsPixels = $derived(ctl.graph?.nodes?.some((n) => n.type === 'src.picture'));

  // pointer: a drag pans every cell, the wheel zooms about the pointer (Shift fine, Ctrl to the next power of two), a click shows it alone
  let drag = null, hover = $state(null), over = false;
  const local = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function down(e, id) { if (e.button > 1) return; const [x, y] = local(e); drag = { id, x, y, x0: x, y0: y, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); }
  function move(e, id) {
    if (!drag || drag.id !== id) return;
    const [x, y] = local(e), n = nat[id];
    if (!drag.moved && Math.abs(x - drag.x0) + Math.abs(y - drag.y0) < 4) return;
    drag.moved = true;
    if (n) lv = panLinked(lv, roiOf(id), cw, ch, n.w, n.h, x - drag.x, y - drag.y);
    drag.x = x; drag.y = y;
  }
  function up(id) { const d = drag; drag = null; if (d && d.id === id && !d.moved && d.y0 < ch) { T.open(id); ws.setMaskLayout('single'); } }
  const wheelOn = (id) => (node) => {
    const f = (e) => {
      e.preventDefault();
      const n = nat[id];
      if (!n) return;
      const r = node.getBoundingClientRect(), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      lv = zoomLinked(lv, roiOf(id), cw, ch, n.w, n.h, e.clientX - r.left, e.clientY - r.top, wheelFactor(lv.z, dy, { shift: e.shiftKey, ctrl: e.ctrlKey }));
    };
    node.addEventListener('wheel', f, { passive: false });
    return () => node.removeEventListener('wheel', f);
  };
  // R: the next region by size, of the cell under the pointer (between cells: every cell)
  $effect(() => {
    const key = (e) => {
      if (!over || eventChord(e) !== 'R' || e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      step(hover ? [hover] : items.map((x) => x.id));
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  // which pictures: the test set, the Random draw, the scratch list (checked: in the row)
  function pick(e) {
    const entry = (id, name) => ({ label: name, checked: T.compare.ids.includes(id), run: () => T.toggleCompare(id) });
    const group = (label, list) => ({ label, items: list.length ? list : [{ label: 'None', disabled: true }] });
    showContextMenu(e.currentTarget, [
      group('Test set', T.images.map((im) => entry(im.key, im.name))),
      group('Random draw', T.randomImages.map((im) => entry(im.key, im.name))),
      group('Scratch', T.scratch.map((it) => entry(it.id, T.nameOf(it)))),
    ]);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="mc" data-testid="label-mask-compare" onpointerenter={() => (over = true)} onpointerleave={() => { over = false; hover = null; }}>
  <div class="mth k-hint num">
    <span>{items.length} / {COMPARE_MAX} pictures{lv.fit === 'picture' ? ' · whole pictures' : ''}</span>
    {#if T.fetching}<span class="mtf"><Spinner size={12} />heat {T.fetching.done} / {T.fetching.total}</span>{/if}
    {#if ctl.sam?.pending}<span class="mtf"><Spinner size={12} />SAM {ctl.sam.pending} left</span>{/if}
    <span class="grow"></span>
    <Button size="sm" variant="ghost" icon="list" onclick={pick} tip="Choose the pictures in the row">Pick</Button>
    <Button size="sm" variant="ghost" icon="shuffle" onclick={() => T.randomCompare()} tip="A new row: test set first, then the folder">Random {COMPARE_N}</Button>
    <Button size="sm" variant="ghost" icon="target" pressed={lv.fit === 'roi'} onclick={() => fit('roi')} tip="Each picture framed on its part">Fit part</Button>
    <Button size="sm" variant="ghost" icon="zoom-fit" pressed={lv.fit === 'picture'} onclick={() => fit('picture')} tip="Each picture whole">Fit picture</Button>
    <Button size="sm" variant="ghost" icon="image" onclick={() => ws.setMaskLayout('single')} tip="Back to one picture">Single</Button>
  </div>
  <div class="row" bind:clientWidth={rowW} bind:clientHeight={rowH}>
    {#if !items.length}<p class="mte k-hint">No pictures in the row: Pick or Random</p>{/if}
    {#each items as x (x.id)}
      {@const t = T.tiles.get(x.id)}
      {@const st = styleOf(x.id)}
      {@const regs = rois[x.id]?.regions.length || 0}
      <div class="cell" style:width="{cw}px" class:on={x.it ? ws.maskScratch && T.current?.id === x.id : !ws.maskScratch && ws.current?.key === x.id}>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="cp" style:height="{ch}px" onpointerdown={(e) => down(e, x.id)} onpointermove={(e) => move(e, x.id)} onpointerup={() => up(x.id)} onpointercancel={() => (drag = null)}
             onpointerenter={() => (hover = x.id)} {@attach wheelOn(x.id)} {@attach tooltip(x.name)}>
          {#if x.src}<img class="pic" src={x.src} alt="" draggable="false" style={st} onload={(e) => { nat[x.id] = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }; }} />{/if}
          <canvas class="pic ov inv" style={st} {@attach invOf(t, ws.maskView.invert && !bare)}></canvas>
          <canvas class="pic ov" style={st} {@attach fillOf(x.id, t, ws.maskView, bare)}></canvas>
          {#if t?.map && nat[x.id] && !bare}<MaskMarks map={t.map} inner={innerOf(t)} innerColor={innerOf(t) ? groupPaint('c1_' + innerOf(t).part) : ''} edge={ws.maskView.edge} ants={ws.maskView.ants} style={st} />{/if}
        </div>
        <div class="mtc k-num">
          <span class:drop={!!t?.drop} {@attach tooltip(t?.drop || x.name)}>{tileCaption(t, partWord)}{t?.drop ? ` · ${t.drop}` : ''}</span>
          {#if needsPixels && t && !T.hasPixels(x.id)}<span class="mtb low" {@attach tooltip('This picture has no pixels for the Picture source')}>needs pixels</span>{/if}
          {#if t?.trust != null}<span class="mtb" class:low={t.trust < CAUTION} class:high={t.trust >= TRUSTED} {@attach tooltip(`Check ${t.trust.toFixed(2)}`)}>{t.state || t.trust.toFixed(2)}</span>{/if}
          {#if regs > 1 && lv.fit === 'roi'}<Button size="sm" variant="ghost" onclick={() => step([x.id])} tip="Next region by size" shortcut="R">{((at[x.id] || 0) % regs) + 1} / {regs}</Button>{/if}
          <IconButton size="sm" icon="close" label="Out of the row" onclick={() => T.toggleCompare(x.id)} />
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .mc { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; background: var(--bg-sunken); }
  .mth { flex: none; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 6px; border-bottom: 1px solid var(--line-1); background: var(--bg); overflow: hidden; white-space: nowrap; }
  .mth > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .mtf { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .grow { flex: 1 1 auto; }
  .mte { margin: auto; }
  .row { position: relative; flex: 1 1 auto; min-height: 0; display: flex; gap: 4px; overflow: hidden; }
  .cell { flex: none; display: flex; flex-direction: column; min-width: 0; border: 1px solid transparent; }
  .cell.on { border-color: var(--tx-hi); }
  .cp { position: relative; flex: none; overflow: hidden; cursor: grab; touch-action: none; background: var(--media-bg); isolation: isolate; }
  .pic { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; pointer-events: none; }
  .ov { image-rendering: pixelated; }
  .inv { mix-blend-mode: difference; }
  .mtc { flex: none; display: flex; align-items: center; gap: 4px; padding: 0 2px 0 6px; font-size: var(--fs-1); height: 22px; background: var(--bg); }
  .mtc > span:first-child { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .drop { color: var(--warn-ink); }
  .mtb { flex: none; padding: 0 4px; border-radius: var(--radius); background: rgba(var(--ok-rgb), 0.08); white-space: nowrap; }
  .mtb.low { color: var(--warn-ink); }
  .mtb.high { color: var(--ok-ink); }
</style>
