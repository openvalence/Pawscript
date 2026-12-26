<!--
  ScratchView: a scratch picture (a dropped image or a chosen video frame, masktests.svelte.js) in the mask chain's picture window,
  with the chain's shown map over it in the window's view mode. Wheel zooms, a drag pans, double-click fits (video/view.js, as the
  painter's picture). readout: the cell and value under the pointer. Nothing here paints.
-->
<script>
  import { viewMatrix, zoomAround, panView, toNorm, DEFAULT_VIEW } from '../video/view.js';
  import { gridFor } from './heat.js';
  import { offPaint, paintView, newest } from './chainworker.js';
  import { groupPaint } from '../tracking/colors.js';
  import MaskMarks from './MaskMarks.svelte';

  let { app, ws, bare = false, readout = $bindable('') } = $props();
  // svelte-ignore state_referenced_locally
  const T = ws.maskTests, ctl = ws.masks;
  const hexRgb = (c) => { const h = /^#?([0-9a-f]{6})$/i.exec(String(c))?.[1]; return h ? [16, 8, 0].map((s) => (parseInt(h, 16) >> s) & 255) : [255, 255, 255]; };

  let box = $state(), cw = $state(0), ch = $state(0), vw = $state(0), vh = $state(0), view = $state({ ...DEFAULT_VIEW }), cv = $state(), inv = $state();
  const it = $derived(T.current), file = $derived(T.fileOf(it)), src = $derived(file ? app.backend?.mediaUrl?.(file) || file : '');
  $effect(() => { void it?.id; view = { ...DEFAULT_VIEW }; });
  const M = $derived(viewMatrix(view, cw, ch, vw || 1, vh || 1, 1));
  const style = $derived(`width:${vw}px;height:${vh}px;transform:matrix(${M.a},${M.b},${M.c},${M.d},${M.e},${M.f})`);
  const map = $derived(T.currentArgs ? ctl.shownMap : null);
  const inner = $derived(T.currentArgs ? ctl.shownInner : null);
  const put = (c, px) => { if (!c) return; if (!px) { c.width = 1; c.height = 1; c.getContext('2d').clearRect(0, 0, 1, 1); return; } c.width = px.w; c.height = px.h; c.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0); };
  const showPx = newest((px) => put(cv, px)), showInv = newest((px) => put(inv, px));
  $effect(() => {
    const on = !bare && map && vw;
    void cv; void inv;
    showPx(on ? paintView(map, ws.maskView, hexRgb(groupPaint('c1_' + ctl.part)), { occluded: ctl.probe ? null : ctl.output?.occluded, section: inner && { map: inner.map, rgb: hexRgb(groupPaint('c1_' + inner.part)) },
      grid: gridFor(vw, vh, Math.min(cw / vw, ch / vh), app.settings?.get?.('tracking.groups.ditherCell') ?? 4) }) : null);
    showInv(on && ws.maskView.invert ? offPaint('invert', map) : null);
  });
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let drag = null;
  function down(e) { if (e.button > 1) return; const [x, y] = local(e); drag = { x, y }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); }
  function move(e) {
    const [x, y] = local(e);
    if (drag) { view = panView(view, cw, ch, vw, vh, x - drag.x, y - drag.y, 1); drag = { x, y }; }
    const m = map, [rx, ry] = toNorm(M, vw, vh, x, y);
    if (!m) { readout = ''; return; }
    const cx = Math.floor(rx * m.w), cy = Math.floor(ry * m.h);
    readout = cx >= 0 && cy >= 0 && cx < m.w && cy < m.h ? `cell ${cx}, ${cy} · ${m.v[cy * m.w + cx].toFixed(3)}` : '';
  }
  function wheel(e) { e.preventDefault(); const [x, y] = local(e), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; view = zoomAround(view, cw, ch, vw, vh, x, y, Math.pow(1.0018, -dy), 1); }
  $effect(() => { const b = box; if (!b) return; b.addEventListener('wheel', wheel, { passive: false }); return () => b.removeEventListener('wheel', wheel); });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="sv" bind:this={box} bind:clientWidth={cw} bind:clientHeight={ch} onpointerdown={down} onpointermove={move} onpointerup={() => (drag = null)}
     onpointercancel={() => (drag = null)} onpointerleave={() => (readout = '')} ondblclick={() => (view = { ...DEFAULT_VIEW })} data-testid="label-scratch-view">
  {#if src}
    <img class="pic" {src} alt="" draggable="false" style={style} onload={(e) => { vw = e.currentTarget.naturalWidth; vh = e.currentTarget.naturalHeight; }} />
    <canvas bind:this={inv} class="pic ov inv" style={style}></canvas>
    <canvas bind:this={cv} class="pic ov" style={style}></canvas>
    {#if map && vw && !bare}<MaskMarks {map} {inner} innerColor={inner ? groupPaint('c1_' + inner.part) : ''} edge={ws.maskView.edge} ants={ws.maskView.ants} {style} />{/if}
  {/if}
  {#if !it}<p class="k-hint msg">No scratch pictures: drop images or videos here, or Add pictures</p>
  {:else if !T.currentArgs}<p class="k-hint msg">{T.fetching ? 'reading the models' : 'no heat for this picture'}</p>{/if}
</div>

<style>
  .sv { position: absolute; inset: 0; z-index: 3; overflow: hidden; background: var(--bg-sunken); cursor: grab; touch-action: none; }
  .pic { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; pointer-events: none; }
  .ov { image-rendering: pixelated; }
  .inv { mix-blend-mode: difference; }
  .msg { position: absolute; inset: 0; display: grid; place-content: center; pointer-events: none; }
</style>
