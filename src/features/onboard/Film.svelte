<!-- Film: one short film (films.js) in a box of 16:9: it plays once and says so (`onended`: the next one, or `loop`). Reduced motion or
     `playing` false: its poster. Not there yet: a quiet plate, and `onended` comes after a while. Props {name, label, playing, loop, onended}. -->
<script>
  import glyph from '../../assets/brand/pawscript-glyph.svg?raw';
  import { filmOf } from './films.js';

  let { name, label = '', playing = true, loop = false, onended } = $props();
  const film = $derived(filmOf(name));
  let el = $state(), failed = $state('');
  const there = $derived(film.video && failed !== name);
  $effect(() => { void name; if (!el) return; if (playing) el.play().catch(() => {}); else el.pause(); });
  $effect(() => { void name; if (there || loop || !playing) return; const t = setTimeout(() => onended?.(), 6000); return () => clearTimeout(t); });
</script>

<div class="film" data-testid="film" data-film={name} data-there={there ? '' : undefined}>
  {#if there}
    <!-- the poster under it: a film that is still being read never shows black -->
    <video bind:this={el} src={film.video} poster={film.poster} style:background-image={film.poster ? `url("${film.poster}")` : undefined} muted playsinline autoplay={playing} {loop} disablepictureinpicture
      aria-label={label} onended={() => onended?.()} onerror={() => (failed = name)}></video>
  {:else if film.poster}
    <img src={film.poster} alt={label} />
  {:else}
    <span class="plate" aria-hidden="true">{@html glyph}</span>
  {/if}
</div>

<style>
  .film { position: relative; width: 100%; aspect-ratio: 16 / 9; display: grid; overflow: hidden; background: var(--bg-sunken); border: 1px solid var(--line-1); border-radius: var(--radius); }
  video, img { width: 100%; height: 100%; min-height: 0; object-fit: contain; background: center / contain no-repeat; }
  .plate { display: grid; place-items: center; color: var(--tx-faint); }
  .plate :global(svg) { width: 72px; height: 72px; }
</style>
