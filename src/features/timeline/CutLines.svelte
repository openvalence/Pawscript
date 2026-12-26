<script>
  // paw-168y.3 (owner: "cuts between scenes are huge markers ... there should be a full line drawn from the bottom of time to the
  // bottom of the stroke window"): one canvas over the whole timeline stack, under nothing that takes a press. A hard cut is a
  // solid line, a camera move inside one take a dotted one, both from the Time ruler's bottom edge down to the lane editor (which carries them on to its bottom); the
  // selected cut in the accent. With the Shots row shown they start at its top. Every row shares one x-axis (app/Timeline.svelte), so the lines line up with each row's own marks.
  import { tl, listOf } from './state.svelte.js';
  import { boundaryTimes } from './shots.js';
  import { cutLines } from './cut-lines.js';

  let { app, stack } = $props();   // stack: the timeline's scrolling row container
  let canvas = $state(), tick = $state(0);
  const bump = () => tick++;
  $effect(() => {
    if (!stack) return;
    const ro = new ResizeObserver(bump);
    ro.observe(stack);
    for (const r of stack.children) ro.observe(r);
    const mo = new MutationObserver(() => { for (const r of stack.children) ro.observe(r); bump(); });   // rows shown / hidden
    mo.observe(stack, { childList: true });
    stack.addEventListener('scroll', bump, { passive: true });
    return () => { ro.disconnect(); mo.disconnect(); stack.removeEventListener('scroll', bump); };
  });
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  $effect(() => {
    tick; tl.themeTick; tl.cut;
    const view = app.view, B = boundaryTimes(listOf(app, 'shots'));
    if (!canvas || !stack) return;
    const box = canvas.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    const W = Math.round(box.width), H = Math.round(box.height);
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const rows = [...stack.querySelectorAll(':scope > .row')];
    // down to the lane editor's row: inside it the lanes draw the same lines in their own layer order (lanes/render.js, later the
    // stroke-overlay registry), under the modifier handles and the run strip
    const ruler = rows.find((r) => r.dataset.row === 'timeline.ruler'), lanesRow = rows.find((r) => r.dataset.row === 'lanes'), last = rows.at(-1);
    const scenes = rows.find((r) => r.dataset.row === 'timeline.scenes');
    if (!last) return;
    const top = scenes ? scenes.getBoundingClientRect().top - box.top : ruler ? ruler.getBoundingClientRect().bottom - box.top : 0;
    // x: a row's body (right of the header column, app/Timeline.svelte): every body shares one x-axis
    const body = (ruler || rows[0]).querySelector(':scope > .rbody') || last, bb = body.getBoundingClientRect(), lb = last.getBoundingClientRect(), left = bb.left - box.left;
    const bottom = Math.min(H, (lanesRow ? lanesRow.getBoundingClientRect().top : lb.bottom) - box.top);
    if (bottom <= top) return;
    const lines = cutLines(B, view, bb.width, tl.cut);
    for (const l of lines) {
      const x = Math.round(left + l.x) + 0.5;
      if (x < left) continue;
      ctx.strokeStyle = l.sel ? css('--reality') : css('--tx-mut');
      ctx.globalAlpha = l.sel ? 0.9 : 0.6;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, Math.max(0, top)); ctx.lineTo(x, bottom); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    canvas.dataset.cuts = String(lines.length);
    canvas.dataset.span = `${Math.round(top)}-${Math.round(bottom)}`;
  });
</script>

<canvas class="cutlines" bind:this={canvas} aria-hidden="true" data-testid="cut-lines"></canvas>

<style>
  .cutlines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; }
</style>
