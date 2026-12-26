<!-- Films: how the work goes, in five short films (films.js STEPS) that follow each other: a film that has played makes room for the
     next, a click on a step shows its film. The pause button holds the film. Reduced motion: posters, changed by click only. -->
<script>
  import IconButton from '../../ui/kit/IconButton.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import Film from './Film.svelte';
  import { STEPS } from './films.js';

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let at = $state(0), playing = $state(!still);
  const s = $derived(STEPS[at]);
  const next = () => { if (playing) at = (at + 1) % STEPS.length; };
</script>

<div class="films" data-testid="films">
  <Film name={s.film} label={s.text} {playing} onended={next} />
  <div class="row">
    <SegmentedControl class="steps" size="sm" full label="How the work goes" options={STEPS.map((x, i) => ({ value: i, label: `${i + 1} ${x.name}` }))} value={at} onchange={(i) => (at = i)} />
    <IconButton size="sm" icon={playing ? 'pause' : 'play'} label={playing ? 'Hold the films' : 'Play the films'} onclick={() => (playing = !playing)} />
  </div>
  <p class="text" aria-live="off">{s.text}</p>
</div>

<style>
  .films { display: grid; gap: var(--space-4); align-content: start; min-width: 0; }
  .row { display: flex; align-items: center; gap: var(--space-3); }
  .row > :global(.steps) { flex: 1; min-width: 0; }
  /* two lines are kept: a longer sentence moves nothing */
  .text { margin: 0; min-height: calc(2 * 1.45em); color: var(--tx); font-size: var(--fs-4); line-height: 1.45; }
</style>
