<!--
  Figure: one picture of the guide, or a film (its picture is the first frame) that loops without sound, with a pause button; it plays
  only while it is seen, and waits for a press when the system asks for less motion. A click makes it large. A file that is not there
  leaves its alt text. points: the regions that light up, hot: the lit one, onhot(n): the pointer is on it.
-->
<script>
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Dialog from '../../ui/kit/Dialog.svelte';
  import Figure from './Figure.svelte';
  import { fileOf, filmOf, shapes } from './guide.js';

  let { src, alt, film = null, points = null, hot = 0, onhot, large = false } = $props();
  const url = $derived(fileOf(src)), movie = $derived(film && fileOf(film));
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let play = $state(null);   // the film once it is read; its first frame stands there until then
  $effect(() => { const f = movie && film; if (f) filmOf(f).then((u) => { if (f === film) play = u; }); });
  let video = $state(), paused = $state(still), big = $state(false), ready = $state(false);
  const pct = (v) => v * 100 + '%';
  const shape = $derived(shapes[src] ?? 16 / 9);
  const known = (w, h) => { ready = true; if (w && h) shapes[src] = w / h; };

  // it plays while it is on screen and nobody paused it
  function seen(el) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !paused) el.play().catch(() => {}); else el.pause(); });
    io.observe(el);
    return () => io.disconnect();
  }
  function toggle() { paused = !paused; if (paused) video.pause(); else video.play().catch(() => {}); }
</script>

{#if url || movie}
  <div class="fig" class:large class:ready style:--shape={shape}>
    <a class="open" href={large ? undefined : url || movie} aria-label={large ? undefined : `Show large: ${alt}`} draggable="false" onclick={(e) => { e.preventDefault(); big = !large; }}>
      {#if movie}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video bind:this={video} src={play} poster={url || undefined} muted loop playsinline preload="auto" autoplay={!still} aria-label={alt} onloadedmetadata={(e) => known(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} {@attach seen}></video>
      {:else}<img src={url} {alt} draggable="false" onload={(e) => known(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />{/if}
      {#each points || [] as r (r.n)}
        <span class="pt" class:hot={hot === r.n} style:left={pct(r.box[0])} style:top={pct(r.box[1])} style:width={pct(r.box[2])} style:height={pct(r.box[3])}
          onpointerenter={() => onhot?.(r.n)} onpointerleave={() => onhot?.(0)} aria-hidden="true"></span>
      {/each}
    </a>
    {#if movie}<span class="pp"><IconButton size="sm" icon={paused ? 'play' : 'pause'} label={paused ? 'Play the film' : 'Pause the film'} onclick={toggle} /></span>{/if}
  </div>
  {#if big}
    <Dialog open={true} title={movie ? 'Film' : 'Picture'} class="help-large" onclose={() => (big = false)}>
      <Figure {src} {alt} {film} {points} large />
      <p class="cap">{alt}</p>
    </Dialog>
  {/if}
{:else}<p class="alt">{alt}</p>{/if}

<style>
  .fig { position: relative; border: 1px solid var(--line-1); background: var(--bg-sunken); line-height: 0; }
  .open { position: relative; display: block; }
  .open[href] { cursor: zoom-in; }
  img, video { display: block; width: 100%; height: auto; }
  .fig:not(.ready) img, .fig:not(.ready) video { aspect-ratio: var(--shape); }
  .large img, .large video { max-height: calc(100dvh - 140px); object-fit: contain; }
  .pt { position: absolute; border: 1px solid transparent; border-radius: var(--radius); }
  .pt.hot { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, transparent); }
  .pp { position: absolute; right: var(--space-3); bottom: var(--space-3); background: var(--media-scrim); border-radius: var(--radius); }
  .pp :global(.k-button) { color: var(--on-media); }
  .open:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: 1px; }
  .cap { margin: var(--space-4) 0 0; color: var(--tx-mut); font-size: var(--fs-3); }
  .alt { margin: 0; padding: var(--space-4) var(--space-5); color: var(--tx-mut); font-size: var(--fs-2); line-height: 1.5; border: 1px dashed var(--line-2); }
  :global(.k-dialog.help-large) { --k-dialog-w: min(1200px, 94vw); }
</style>
