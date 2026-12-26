<!--
  VideoPick: a dropped video in the mask chain's picture window, to pick scratch frames from: the clip with the webview's own
  controls (scrub, step), Use this frame, an in / out range and Sample N (evenly spaced, scratch.js sampleTimes). Each frame is a
  scratch picture addressed by (video path, time); its still is made by the native frame extractor when its heat is read.
-->
<script>
  import Button from '../../ui/kit/Button.svelte';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import { sampleTimes, baseName, SAMPLE_N, MAX_SCRATCH } from './scratch.js';

  let { app, ws } = $props();
  // svelte-ignore state_referenced_locally
  const T = ws.maskTests;
  const path = $derived(T.videos[0]), src = $derived(path ? app.backend?.mediaUrl?.(path) || path : '');
  let el = $state(), n = $state(SAMPLE_N), mark = $state({ a: null, b: null });
  $effect(() => { void path; mark = { a: null, b: null }; });
  const now = () => Math.round((el?.currentTime || 0) * 1000), dur = () => Math.round((el?.duration || 0) * 1000);
  const fmt = (t) => (t == null ? '·' : `${Math.floor(t / 60000)}:${String(Math.floor((t % 60000) / 1000)).padStart(2, '0')}`);
  function sample() { const a = mark.a ?? 0, b = mark.b ?? dur(); if (b > a || a === b) T.addFrames(path, sampleTimes(a, b, n)); }
</script>

{#if path}
  <div class="vp" data-testid="label-video-pick">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={el} {src} controls preload="metadata"></video>
    <div class="vb">
      <span class="k-hint name">{baseName(path)}</span>
      <Button size="sm" variant="ghost" icon="add" onclick={() => T.addFrames(path, [now()])} tip="This frame as a scratch picture">Use this frame</Button>
      <Button size="sm" variant="ghost" onclick={() => (mark = { ...mark, a: now() })} tip="Sample from here">In {fmt(mark.a)}</Button>
      <Button size="sm" variant="ghost" onclick={() => (mark = { ...mark, b: now() })} tip="Sample up to here">Out {fmt(mark.b)}</Button>
      <span class="num"><NumberField size="sm" value={n} min={1} max={MAX_SCRATCH} step={1} label="Frames" onchange={(v) => (n = v)} oncommit={(v) => (n = v)} /></span>
      <Button size="sm" variant="ghost" icon="grid" onclick={sample} tip="Evenly spaced frames over the clip, or In to Out">Sample {n}</Button>
      <span class="grow"></span>
      <Button size="sm" variant="ghost" icon="close" onclick={() => T.doneVideo()} tip="Done with this video">Done</Button>
    </div>
  </div>
{/if}

<style>
  .vp { position: absolute; inset: 0; z-index: 4; display: flex; flex-direction: column; background: var(--bg-sunken); }
  video { flex: 1 1 auto; min-height: 0; width: 100%; background: var(--media-bg); }
  .vb { flex: none; display: flex; align-items: center; gap: 4px; padding: 2px 6px; overflow: hidden; white-space: nowrap; background: var(--bg-raised); border-top: 1px solid var(--line-1); }
  .name { max-width: 18ch; overflow: hidden; text-overflow: ellipsis; }
  .num { width: 56px; }
  .grow { flex: 1 1 auto; }
</style>
