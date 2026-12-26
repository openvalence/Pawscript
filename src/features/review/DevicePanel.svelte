<!-- The Heatmap panel (id review.device: saved layouts keep it): the speed color scale and where it tops out. The device profile and
     its editor are in the Playback Device panel's Profile section. -->
<script>
  import './review.css';
  import { Field, Switch, Section } from '../../ui/kit/index.js';
  import Legend from './Legend.svelte';
  import Prop from '../../app/Prop.svelte';
  import { CEILING } from '../../lib/finish.js';

  let { app } = $props();
  const hmax = $derived((app.settings.values, app.settings.get('review.heatmapMax', 0)));
</script>

<div class="rv kit-root">
  <div class="rv-body k-scroll">
    <Section title="Heatmap">
      <div class="form">
        <Field inline label="Color scale">{#snippet children({ id })}<Prop {app} key="review.heatmapScale" {id} size="md" full label="Color scale" />{/snippet}</Field>
        <Legend {app} />
        <Switch label="Follow the speed ceiling" checked={!hmax} onchange={(on) => app.settings.set('review.heatmapMax', on ? 0 : CEILING.maxSpeed)} />
        <Field inline label="Top of scale">
          {#snippet children({ id, describedby })}
            <Prop {app} key="review.heatmapMax" {id} aria-describedby={describedby} size="md" full value={hmax || CEILING.maxSpeed} min={50} unit="pos/s" disabled={!hmax}
              store={(v) => Math.round(v)} />
          {/snippet}
        </Field>
        <div class="k-hint" data-help="review#heatmap/the-color-bar">The tick marks the {CEILING.maxSpeed} pos/s ceiling. Colors at or past the top of the scale mean that speed or more.</div>
      </div>
    </Section>
  </div>
</div>

<style>
  .form { display: flex; flex-direction: column; gap: var(--space-4); --field-label-w: 104px; }
</style>
