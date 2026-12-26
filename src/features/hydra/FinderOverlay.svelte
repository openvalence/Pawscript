<script>
  // "Show what Suggest sees" (setting finder.show, View menu, Track tab): the request Suggest would send for the frame on screen, with the
  // record of how it got its answer (suggest_groups `trace`): the heat of each part in the part's color (the Labeling strip's dither), the
  // proposals' outlines, and the blobs thrown out, dashed, each with its reason in the panel. The frame is read once the picture rests, paused
  // (frame-reader.svelte.js); a window opened with the view left on reads nothing until asked. Read-only: no seed, point or setting changes.
  import { untrack } from 'svelte';
  import { finderRows, slim, errText } from './finder.js';
  import { FrameReader } from './frame-reader.svelte.js';
  import { ditherHeat, heatLayers, SOLO_BOOST } from '../labeling/heat.js';
  import { groupsFor } from '../tracking/groups.svelte.js';
  import { groupPaint, groupColor, paint } from '../tracking/colors.js';
  import { pathPoly } from '../video/overlays.svelte.js';
  import { IconButton, Spinner, tooltip } from '../../ui/kit/index.js';

  let { app } = $props();
  const GRID_W = 192;   // dither cells over the picture's width
  // svelte-ignore state_referenced_locally
  const G = groupsFor(app), reader = readers.get(app) || readers.set(app, new FrameReader(app, (path, mid) => G.viewRequest(mid), { keep: slim, cache: 60 })).get(app);
  const on = $derived(app.settings.get('finder.show', false) === true && !!app.doc.media?.path);
  // svelte-ignore state_referenced_locally
  let was = on;
  $effect.pre(() => { if (on && !was) session.asked = true; was = on; });   // switched on here: that is the asking
  $effect(() => { if (on && session.asked) return reader.rest(); });

  const now = $derived(on ? reader.at(app.player.timeMs) : null);
  let last = $state.raw(null);   // the panel keeps the last frame's rows (dimmed) until the next answer: nothing jumps
  $effect(() => { if (now) last = now; });
  const rows = $derived(finderRows(now || last, G.suggestConf));
  const part = $derived.by(() => { const p = app.settings.get('finder.part', '') || ''; return rows.some((r) => r.part === p) ? p : ''; });
  const setPart = (p) => app.settings.set('finder.part', p === part ? '' : p);
  const folded = $derived(app.settings.get('finder.folded', false) === true);
  let hover = $state('');   // an item's id: drawn strong
  const count = (s) => rows.reduce((n, r) => n + r.items.reduce((m, i) => m + (i.state === s ? i.n : 0), 0), 0);
  const line = $derived(reader.busy ? 'Reading this frame' : reader.err && !now ? errText(reader.err) : !session.asked && !now ? 'Not read yet' : now ? `${count('kept')} offered, ${count('held')} held back, ${count('out')} dropped`
    : app.player.playing ? 'Pause to read this frame' : app.sidecar === 'busy' ? 'Waiting for the tracker' : 'Reading this frame');

  const rgb = (c) => { const h = /^#?([0-9a-f]{6})$/i.exec(String(c))?.[1]; return h ? [16, 8, 0].map((s) => (parseInt(h, 16) >> s) & 255) : [255, 255, 255]; };
  let memo = {};
  function heatCanvas(ans, solo, vw, vh) {
    if (memo.ans !== ans || memo.solo !== solo) {
      const px = ditherHeat(heatLayers({ parts: ans.parts }, solo && 'p:' + solo), (l) => rgb(groupPaint(l.name)), { w: GRID_W, h: Math.max(1, Math.round((GRID_W * vh) / vw)) }, solo ? SOLO_BOOST : 1);
      let cv = null;
      if (px) { cv = document.createElement('canvas'); cv.width = px.w; cv.height = px.h; cv.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0); }
      memo = { ans, solo, cv };
    }
    return memo.cv;
  }
  function draw(ctx, E) {
    const ans = on ? reader.at(E.timeMs) : null;
    if (!ans) return;
    const cv = heatCanvas(ans, part, E.vw, E.vh), [x0, y0] = E.map(0, 0), [x1, y1] = E.map(1, 0), [x2, y2] = E.map(0, 1);
    if (cv) {
      ctx.save(); ctx.globalAlpha = 0.7; ctx.imageSmoothingEnabled = false;
      ctx.transform(x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0); ctx.drawImage(cv, 0, 0, 1, 1); ctx.restore();
    }
    ctx.font = '11px Chakra Petch, sans-serif'; ctx.lineJoin = 'round';
    const scrim = paint('var(--media-scrim)'), items = finderRows(ans, G.suggestConf).filter((r) => !part || r.part === part).flatMap((r) => r.items.flatMap((i) => i.polys.map((poly, k) => ({ ...i, poly, first: !k, part: r.part })))).filter((i) => i.poly.length >= 3);
    for (const i of items) {
      const hot = i.id === hover, c = groupPaint(i.part), kept = i.state === 'kept';
      ctx.setLineDash(kept ? [] : i.state === 'held' ? [6, 4] : [2, 3]);
      ctx.beginPath(); pathPoly(ctx, E, i.poly);
      ctx.lineWidth = hot ? 6 : 4; ctx.strokeStyle = scrim; ctx.stroke();
      ctx.lineWidth = hot ? 4 : kept ? 2 : 1.5; ctx.strokeStyle = c; ctx.stroke();
    }
    ctx.setLineDash([]); ctx.lineWidth = 3; ctx.strokeStyle = scrim; ctx.fillStyle = paint('var(--tx-hi)');   // ink: a name in its part's color is lost on the heat
    for (const i of items) {   // names on the offered ones; the others say theirs when their part is alone or under the pointer
      if (!i.first || (i.state !== 'kept' && !part && i.id !== hover)) continue;
      const pts = i.poly.map(([x, y]) => E.map(x, y)), X = Math.min(...pts.map((p) => p[0])), Y = Math.min(...pts.map((p) => p[1])) - 4;
      const s = `${i.label} ${Math.round(i.score * 100)} %`;
      ctx.strokeText(s, X, Y); ctx.fillText(s, X, Y);
    }
  }
  $effect(() => {
    const layer = app.player?.overlays;
    if (!layer) return;
    return untrack(() => layer.add({ id: 'finder.view', order: 18, draw }));   // under the painted groups (21): painting stays on top
  });
</script>

<script module>
  const session = $state({ asked: false });   // the view was switched on, or Read pressed, in this window
  const readers = new WeakMap();   // app -> its frames' answers (kept across a remount)
</script>

{#if on}
  <section class="finder" aria-label="What Suggest sees" data-testid="finder-panel">
    <header>
      <IconButton icon={folded ? 'chevron-down' : 'chevron-up'} size="sm" label={folded ? 'Open the part list' : 'Fold the part list'} data-testid="finder-fold" onclick={() => app.settings.set('finder.folded', !folded)} />
      <span class="k-caps grow">Suggest sees</span>
      {#if reader.busy}<Spinner size={14} label="" />{/if}
      <IconButton icon="refresh" size="sm" label="Read this frame again" disabled={reader.busy || app.player.playing} data-testid="finder-read" onclick={() => { session.asked = true; reader.again(); }} />
      <IconButton icon="close" size="sm" label="Close the Suggest view" onclick={() => app.settings.set('finder.show', false)} />
    </header>
    <p class="line" data-testid="finder-line" aria-live="polite">{line}</p>
    {#if rows.length && !folded}
      <div class="rows" class:old={!now}>
        <button type="button" class="part all" class:on={!part} aria-pressed={!part} data-testid="finder-all" onclick={() => app.settings.set('finder.part', '')}>All parts</button>
        {#each rows as r, k (r.part)}
          {#if r.faint && !rows[k - 1]?.faint}<p class="faint">Too faint, a spot needs {Math.round((now || last).bar * 100)} %</p>{/if}
          <button type="button" class="part" class:on={part === r.part} aria-pressed={part === r.part} data-part={r.part} style:--c={groupColor(r.part)} onclick={() => setPart(r.part)}
            {@attach tooltip({ text: `Show only this part's heat, peak ${Math.round(r.score * 100)} %`, placement: 'left' })}>
            <i class="sw"></i><span class="nm">{r.label}</span><span class="bar"><b style:width="{Math.min(100, r.score * 100)}%"></b></span><span class="k-num v">{Math.round(r.score * 100)}</span>
          </button>
          {#if r.note}<p class="it out">{r.note}</p>{/if}
          {#each r.items as i (i.id)}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="it {i.state}" class:hot={hover === i.id} data-state={i.state} onpointerenter={() => (hover = i.id)} onpointerleave={() => (hover = '')}>
              <span class="nm">{i.label}</span>{#if i.n > 1}<span class="k-num x">×{i.n}</span>{/if}<span class="k-num v">{Math.round(i.score * 100)}</span>{#if i.note}<small>{i.note}</small>{/if}
            </div>
          {/each}
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  /* fixed = pinned to the stage (`contain: strict`), over the picture: nothing beside it moves */
  .finder { position: fixed; right: 0; top: 0; z-index: 5; width: 224px; max-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; pointer-events: auto; overflow: hidden;
    background: var(--glass); backdrop-filter: var(--glass-blur); border: var(--bw) solid var(--line-2); border-width: 0 0 var(--bw) var(--bw); border-radius: 0 0 0 var(--radius); padding: var(--space-1) var(--space-2) var(--space-2); color: var(--tx); font-size: var(--fs-1); }
  header { flex: none; display: flex; align-items: center; gap: var(--space-1); }
  .grow { flex: 1; }
  .line { flex: none; margin: 0 0 var(--space-1); color: var(--tx-mut); min-height: 1.4em; }
  .rows { min-height: 0; overflow: hidden auto; scrollbar-gutter: stable; display: flex; flex-direction: column; }
  .rows.old { opacity: .45; }
  .part { all: unset; box-sizing: border-box; flex: none; display: grid; grid-template-columns: 10px minmax(0, 1fr) 40px 22px; align-items: center; gap: 5px; padding: 3px var(--space-1); margin-top: 2px; border-radius: var(--radius); cursor: pointer; color: var(--tx-hi); }
  .part.all { display: block; }
  .part:hover { background: var(--bg-hover); }
  .part.on { background: var(--sel-bg); }
  .part:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .sw { width: 10px; height: 10px; border-radius: var(--radius); background: var(--c); }
  .bar { height: 4px; border-radius: var(--radius); background: color-mix(in srgb, var(--tx) 18%, transparent); overflow: hidden; }
  .bar b { display: block; height: 100%; background: var(--c); }
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .v { text-align: right; }
  .it { flex: none; margin: 0; display: flex; flex-wrap: wrap; gap: 0 5px; padding: 1px var(--space-1) 1px 19px; border-radius: var(--radius); }
  p.it { display: block; }
  .it .v { margin-left: auto; min-width: 22px; }
  .faint { flex: none; margin: var(--space-2) 0 0; padding: 0 var(--space-1); color: var(--tx-mut); }
  .it small { flex: 0 0 100%; font-size: var(--fs-1); color: var(--tx-mut); }
  .it.held, .it.out { color: var(--tx-mut); }
  .it.out .nm { text-decoration: line-through; }
  .it.hot { background: var(--bg-hover); }
</style>
