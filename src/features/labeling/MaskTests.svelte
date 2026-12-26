<!--
  MaskTests: the mask chain's contact sheet in the picture window (masktests.svelte.js runs it): the test set, a Random draw from
  the open folder (not saved; Keep moves a picture into the test set) and the scratch pictures. Each tile: the picture's thumbnail
  with the shown part's result (or the previewed node's map) in the window's view mode, or every computed part in its color; its
  islands; on a picture with painted groups of the part the overlap with them, marked when it dropped under the Snapshot reference
  (a scratch picture: when its islands or area changed). A click shows that picture.
-->
<script>
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import ToggleButton from '../../ui/kit/ToggleButton.svelte';
  import Spinner from '../../ui/kit/Spinner.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { paintView } from './chainworker.js';
  import { groupPaint } from '../tracking/colors.js';
  import { partWord, partLabel, decodeMask } from '../tracking/groups.js';
  import { MAX_TESTS, RANDOM_N, tileCaption } from './masktests.js';
  import { watchSheet } from './masktests.svelte.js';
  import { flowParts } from './maskchains.svelte.js';

  let { ws } = $props();
  // svelte-ignore state_referenced_locally
  const T = ws.maskTests, ctl = ws.masks;
  const hexRgb = (c) => { const h = /^#?([0-9a-f]{6})$/i.exec(String(c))?.[1]; return h ? [16, 8, 0].map((s) => (parseInt(h, 16) >> s) & 255) : [255, 255, 255]; };

  // show problems first: the lowest trust (a Check's verdict) first, pictures without one last
  let problems = $state(false);
  const trustOf = (key) => T.tiles.get(key)?.trust ?? Infinity;
  const byTrust = (list) => (problems ? [...list].sort((a, b) => trustOf(a.key) - trustOf(b.key)) : list);
  const imgs = $derived(byTrust(T.images)), rnd = $derived(byTrust(T.randomImages));
  const TRUSTED = 0.75, CAUTION = 0.5;
  // svelte-ignore state_referenced_locally
  watchSheet(ws);

  /** A tile's layers: the shown part's map, or every computed part's mask in its color. */
  const flowOfShown = $derived(flowParts(ctl.flowOf(ctl.part)));
  const layersOf = (id, t) => {
    if (T.show === 'part' || T.byPart.size < 2) return [{ map: t?.map, part: ctl.part, section: !ctl.probe && t?.inner ? { map: t.inner.map, rgb: hexRgb(groupPaint('c1_' + t.inner.id)) } : null }];
    return [...T.byPart].filter(([part]) => T.show === 'all' || flowOfShown.includes(part)).map(([part, m]) => ({ map: m.get(id), part })).filter((l) => l.map);
  };
  const SHOW = { part: 'This part', flow: 'This flow', all: 'All parts' }, NEXT = { part: 'flow', flow: 'all', all: 'part' };
  /** The tile's canvas: each layer in the view's rasters (a dither at most 96 cells across; edge or ants alone: the contour cells). */
  const draw = (layers, view) => (cv) => {
    let live = true;   // drawn again meanwhile (another result, another view): this one is dropped
    const L = layers.filter((l) => l.map);
    if (!L.length) { cv.width = 1; cv.height = 1; return; }
    const { w: mw, h: mh } = L[0].map, dither = view.fill === 'dither', w = dither ? Math.min(96, mw) : mw, h = dither ? Math.max(1, Math.round((w * mh) / mw)) : mh;
    Promise.all(L.map((l) => paintView(l.map, view, hexRgb(groupPaint('c1_' + l.part)), { section: l.section, grid: { w, h } }, view.edge || view.ants))).then((outs) => {
      if (!live) return;
      cv.width = w; cv.height = h;
      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = false;
      for (const out of outs) {
        if (!out) continue;
        const t = document.createElement('canvas');
        t.width = out.w; t.height = out.h;
        t.getContext('2d').putImageData(new ImageData(out.data, out.w, out.h), 0, 0);
        g.drawImage(t, 0, 0, w, h);
      }
    });
    return () => { live = false; };
  };
  const caption = (t) => tileCaption(t, partWord);
  const open = (id) => T.open(id), openScratch = open;
  const urlOf = (it) => { const f = T.fileOf(it); return f ? ws.real.backend?.mediaUrl?.(f) || '' : ''; };
  // the Pool view: the open dataset's staged results by part; tiles select for Commit selected
  let poolOn = $state(false), chosen = $state(new Set());
  const poolItems = $derived(ws.pool.filter((x) => x.dataset === ws.datasetId));
  const poolParts = $derived([...poolItems.reduce((m, x) => m.set(x.part, [...(m.get(x.part) || []), x]), new Map())]);
  const pick = (id) => { const s = new Set(chosen); if (s.has(id)) s.delete(id); else s.add(id); chosen = s; };
  const mapOf = (m) => { const d = decodeMask(m); return { w: d.w, h: d.h, v: d.a }; };
</script>

{#snippet poolBtn(key)}
  {@const tr = T.tiles.get(key)?.trust}
  <IconButton size="sm" icon="flag" label="Train pool" class={tr == null ? '' : tr >= TRUSTED ? 'trusted' : tr < CAUTION ? 'caution' : ''} tip={`Stage ${partWord(ctl.part)} here for the train pool`} pressed={ws.isStaged(key, ctl.part)} disabled={!T.tiles.get(key)?.mask && !ws.isStaged(key, ctl.part)} onclick={() => T.togglePool(key)} />
{/snippet}

{#snippet tile(id, name, src, onopen, on, actions, tip)}
  {@const t = T.tiles.get(id)}
  <div class="mtt" class:on>
    <div role="button" tabindex="0" class="mtp" onclick={onopen} onkeydown={(e) => { if (e.key === 'Enter') onopen(); }} aria-label={`Show ${name}`} {@attach tooltip(name)}>
      {#if src}<img {src} alt="" draggable="false" />{/if}
      <canvas {@attach draw(layersOf(id, t), ws.maskView)}></canvas>
    </div>
    <div class="mtc k-num"><span class:drop={!!t?.drop} {@attach tooltip(t?.drop || tip)}>{caption(t)}{t?.drop ? ` · ${t.drop}` : ''}</span>{#if t?.trust != null}<span class="mtb" class:low={t.trust < CAUTION} class:high={t.trust >= TRUSTED} {@attach tooltip(`Check ${t.trust.toFixed(2)}`)}>{t.state || t.trust.toFixed(2)}</span>{/if}{@render actions()}</div>
  </div>
{/snippet}

<div class="mt" data-testid="label-mask-tests">
  <div class="mth k-hint num">
    <span>{imgs.length} / {MAX_TESTS} pictures{T.scratch.length ? ` · ${T.scratch.length} scratch` : ''}{T.randomNote ? ` · ${T.randomNote}` : ''}</span>
    {#if T.fetching}<span class="mtf"><Spinner size={12} />heat {T.fetching.done} / {T.fetching.total}</span>{/if}
    {#if ctl.sam?.pending}<span class="mtf"><Spinner size={12} />SAM {ctl.sam.pending} left</span>{/if}
    {#if T.allProgress}<span class="mtf"><Spinner size={12} />{partWord(T.allProgress.part)} {T.allProgress.done} / {T.allProgress.total}</span>{/if}
    <span class="grow"></span>
    <Button size="sm" variant="ghost" icon="shuffle" onclick={() => T.drawRandom()} tip="Ten pictures from the folder, unlabeled first">Random {RANDOM_N}</Button>
    <ToggleButton size="sm" variant="ghost" icon="layers" pressed={T.allOn} onchange={(on) => T.setAll(on)} tip="Then every other part with an edited chain">All parts</ToggleButton>
    {#if T.allOn}<ToggleButton size="sm" variant="ghost" pressed={T.allDefaults} onchange={(on) => T.setAllDefaults(on)} tip="Parts on today's rule too">+ default</ToggleButton>{/if}
    {#if T.byPart.size > 1}<Button size="sm" variant="ghost" onclick={() => (T.show = NEXT[T.show])} tip="Tiles: this part, its flow, or every computed part">{SHOW[T.show]}</Button>{/if}
    <ToggleButton size="sm" variant="ghost" icon="check" pressed={problems} onchange={(on) => (problems = on)} tip="Lowest Check verdict first">Problems first</ToggleButton>
    <Button size="sm" variant="ghost" icon="pin" disabled={!T.tiles.size} onclick={() => T.snapshot()} tip="Each overlap now becomes its reference">Snapshot</Button>
    <ToggleButton size="sm" variant="ghost" icon="flag" pressed={poolOn} onchange={(on) => (poolOn = on)} tip="The staged results: review, then commit">Pool {poolItems.length}</ToggleButton>
  </div>
  {#if poolOn}
    <div class="mth k-hint num">
      <span>{chosen.size ? `${chosen.size} selected` : 'click a tile to select'}</span>
      <span class="grow"></span>
      {#if ws.lastCommit}<Button size="sm" variant="ghost" icon="undo" onclick={() => ws.undoCommit()} tip="The last commit's labels back as they were">Undo commit</Button>{/if}
      <Button size="sm" variant="ghost" disabled={!chosen.size} onclick={() => { ws.commitPool([...chosen]); chosen = new Set(); }} tip="Write the selected ones as labels">Commit selected</Button>
      <Button size="sm" variant="primary" disabled={!poolItems.length} onclick={() => { ws.commitPool(poolItems.map((x) => x.id)); chosen = new Set(); }} tip="Write every staged result as a label">Commit all</Button>
    </div>
    <div class="mtg k-scroll">
      {#if !poolItems.length}<p class="mte k-hint">Nothing staged: Train pool on a result stages it</p>{/if}
      {#each poolParts as [part, list] (part)}
        <p class="mtgh k-caps">{partWord(part)} {list.length}</p>
        {#each list as it (it.id)}
          {@const im = ws.images.find((x) => x.key === it.key)}
          {@const thumb = im ? ws.thumbUrl(im) : it.scratch ? ws.real.backend?.mediaUrl?.(it.image) || '' : ''}
          <div class="mtt" class:on={chosen.has(it.id)}>
            <div role="button" tabindex="0" class="mtp" aria-pressed={chosen.has(it.id)} onclick={() => pick(it.id)} ondblclick={() => open(it.key)} onkeydown={(e) => { if (e.key === 'Enter') pick(it.id); }} aria-label={`Select ${im?.name || it.key}`} {@attach tooltip('Click selects, double-click shows it')}>
              {#if thumb}<img src={thumb} alt="" draggable="false" />{/if}
              <canvas {@attach draw([{ map: mapOf(it.mask), part: it.part, section: it.section ? { map: mapOf(it.section), rgb: hexRgb(groupPaint('c1_' + it.section.id)) } : null }], ws.maskView)}></canvas>
            </div>
            <div class="mtc k-num"><span>{it.name ? `${partLabel(it.name)} · ` : ''}{im?.name || (it.scratch ? 'scratch: added on commit' : 'not in this folder')}</span><IconButton size="sm" icon="close" label="Remove from the pool" onclick={() => ws.unstageItems([it.id])} /></div>
          </div>
        {/each}
      {/each}
    </div>
  {:else if !imgs.length && !T.scratch.length && !rnd.length}
    <p class="mte k-hint">No test pictures: In test set adds the picture on screen</p>
  {:else}
    <div class="mtg k-scroll">
      {#if imgs.length}<p class="mtgh k-caps">Test set</p>{/if}
      {#each imgs as im (im.key)}
        {#snippet rm()}{@render poolBtn(im.key)}<IconButton size="sm" icon="close" label="Remove from test set" onclick={() => T.toggle(im.key)} />{/snippet}
        {@render tile(im.key, im.name, ws.thumbUrl(im), () => open(im.key), im.key === ws.current?.key && !ws.maskScratch, rm, 'Islands, overlap with the painted part')}
      {/each}
      {#if rnd.length}<p class="mtgh k-caps">Random</p>{/if}
      {#each rnd as im (im.key)}
        {#snippet keep()}{@render poolBtn(im.key)}<IconButton size="sm" icon="add" label="Keep in the test set" onclick={() => T.keep(im.key)} />{/snippet}
        {@render tile(im.key, im.name, ws.thumbUrl(im), () => open(im.key), im.key === ws.current?.key && !ws.maskScratch, keep, ws.labeled?.has(im.key) ? 'Islands, overlap with the painted part' : 'Islands; not labeled')}
      {/each}
      {#if T.scratch.length}
        <p class="mtgh k-caps">Scratch <Button size="sm" variant="ghost" icon="close" onclick={() => T.clearScratch()} tip="Forget every scratch picture">Clear scratch</Button></p>
        {#each T.scratch as it (it.id)}
          {#snippet rms()}{@render poolBtn(it.id)}<IconButton size="sm" icon="close" label="Remove from scratch" onclick={() => T.removeScratch(it.id)} />{/snippet}
          {@render tile(it.id, T.nameOf(it), urlOf(it), () => openScratch(it.id), ws.maskScratch && T.current?.id === it.id, rms, 'Islands; marked when they or the area changed')}
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .mt { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; background: var(--bg); }
  .mth { flex: none; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 6px; border-bottom: 1px solid var(--line-1); overflow: hidden; white-space: nowrap; }
  .mth > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .mtf { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .grow { flex: 1 1 auto; }
  .mte { margin: auto; }
  .mtgh { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; margin: 4px 0 0; }
  .mtg { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; padding: 6px; align-content: start; }
  .mtt { display: flex; flex-direction: column; border: 1px solid var(--line-1); background: var(--bg-card, var(--bg)); }
  .mtt.on { border-color: var(--tx-hi); }
  .mtp { position: relative; display: block; width: 100%; aspect-ratio: 16 / 10; padding: 0; border: 0; background: var(--media-bg); cursor: pointer; overflow: hidden; }
  .mtp img, .mtp canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; }
  .mtp canvas { image-rendering: pixelated; }
  .mtc { display: flex; align-items: center; gap: 4px; padding: 0 2px 0 6px; font-size: var(--fs-1); min-height: 22px; }
  .mtc > span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .drop { color: var(--warn-ink); }
  .mtc > .mtb { flex: none; padding: 0 4px; border-radius: var(--radius); background: rgba(var(--ok-rgb), 0.08); }
  .mtb.low { color: var(--warn-ink); }
  .mtb.high { color: var(--ok-ink); }
  .mtc :global(.trusted) { color: var(--ok-ink); }
  .mtc :global(.caution) { color: var(--warn-ink); }
</style>
