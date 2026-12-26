<script>
  import { tooltip } from '../../ui/kit/tooltip.js';
  import './review.css';
  import { Select, Button, IconButton, SegmentedControl, Section, DataTable, EmptyState, Icon } from '../../ui/kit/index.js';
  import { getReview } from './state.svelte.js';
  import { getCompare } from './compare.svelte.js';
  import { cmd } from '../../app/cmd.js';
  import { fillKeys } from '../../app/commands.js';
  import { pointRange, clickRangeWhy } from '../../lib/point-range.js';   // paw-suvv9: Adopt writes points: never a click range
  import { grade, upsideDown } from './logic/compare.js';
  import { fmtCount } from './logic/charts.js';
  import { fmtTime } from '../../lib/funscript.js';
  import { fmtSpan } from '../../lib/time-format.js';
  import { onMount, untrack } from 'svelte';
  import { helpAt } from '../help/at.js';
  import { slug } from '../help/md.js';   // the address of a number in the guide

  let { app } = $props();
  const rv = getReview(app), cmp = getCompare(app);
  onMount(() => cmp.mount());
  $effect(() => cmp.watch());

  let tab = $state('regions');
  const q = $derived(cmp.quick);
  const adoptIn = $derived(pointRange(app));
  const rows = $derived(cmp.rows);
  const headline = $derived(cmp.score?.overall ?? q);
  const g = $derived(grade(headline?.f1));
  const win = $derived(cmp.window);
  const axisName = $derived(app.doc.activeAxis.charAt(0).toUpperCase() + app.doc.activeAxis.slice(1));

  const secs = fmtSpan;   // as Statistics writes a span
  const go = (t0, t1) => rv.focusSpan(t0, t1);
  async function copy() { try { await navigator.clipboard.writeText(cmp.asText()); app.toast('Comparison copied', 'ok'); } catch { app.toast('Could not copy', 'error'); } }

  const ghostOptions = $derived(cmp.ghosts.map((gh) => ({ value: gh.id, label: gh.name })));
  const scopeOptions = $derived.by(() => {
    return [{ value: 'all', label: 'Whole script' }, { value: 'range', label: 'Selected range', disabled: !app.doc.range, tip: fillKeys(app, 'Set a range with {range.in} and {range.out}') }];
  });
  // a row click (or the keyboard) shows that span on the timeline
  const goRow = (set, list, key) => { const k = [...set][0], r = list.find((x) => x[key] === k); if (r) go(r.t0, r.t1); };
  // every row in the panel's own scroll (a 10-row box scrolling inside the scrolling panel showed two bars); ponytail: past
  // 200 rows the table scrolls itself again, to keep the DOM small
  const tableH = (n) => `height: calc(var(--row-h) * ${Math.min(n, 200) + 1} + 2px)`;
  const adoptRow = (r) => cmp.adopt(r.t0, r.t1);
  let regSort = $state({ key: 'err', dir: 'desc' });
  // ponytail: the kit's windowRange does not clamp its start to the row count, so a table that shrinks while
  // scrolled past its new end would render a negative window. Pull the scroll back first (drop once the kit clamps).
  let regTable = $state(), missTable = $state(), body = $state();
  $effect.pre(() => {
    for (const [t, n, sel] of [[regTable, cmp.regions.length, 'r'], [missTable, cmp.misses.length, 'm']]) {
      const vp = body?.querySelector(`.tbl[data-t="${sel}"] .k-scroll-viewport`), rh = vp && parseFloat(getComputedStyle(vp).getPropertyValue('--k-rh'));
      if (t && n && rh && vp.scrollTop > (n - 1) * rh) untrack(() => t.scrollToIndex(n - 1));
    }
  });
  // narrow panels drop the secondary column of each table instead of scrolling it sideways
  let panelW = $state(0);
  const narrow = $derived(panelW > 0 && panelW < 300);
  const clearCmd = $derived(cmd(app, 'review.compareClear', undefined, { tip: 'Remove the difference markers from the timeline' }));
  const MISS_COLS = [
    { key: 'at', label: 'At', width: 88, numeric: true, align: 'left', sortable: true, format: (v) => fmtTime(v) },
    { key: 'what', label: 'What', sortable: true, format: (v, m) => `${m.kind > 0 ? 'Peak' : 'Valley'} ${v === 'extra' ? 'only in yours' : 'missing in yours'}` },
  ];
</script>

{#snippet adoptCell(r)}
  <!-- not a tab stop: Enter (or a double-click) on the row adopts it, so Tab leaves the table in one step -->
  <IconButton size="sm" icon="import" label="Adopt this region" tabindex="-1" onclick={(e) => { e.stopPropagation(); adoptRow(r); }}
    tip="Replace your script with the ghost over {secs(r.t0, r.t1)} (one undo step)" shortcut="Enter" />
{/snippet}

<div class="rv kit-root" bind:clientWidth={panelW}>
  <div class="rv-head">
    <div class="rv-row">
      <Select class="rv-grow rv-ghost" full label="Ghost to compare with" options={ghostOptions} value={cmp.ghost?.id} placeholder="No ghost loaded" disabled={!cmp.ghosts.length} onchange={(v) => (cmp.ghostId = v)} />
      <Select class="rv-scope" label="Compare over" options={scopeOptions} value={cmp.scope} onchange={(v) => (cmp.scope = v)} />
      <IconButton variant="default" icon="copy" label="Copy as text" onclick={copy} disabled={!q} />
    </div>
    <div class="k-hint" {@attach helpAt(() => ({ hit: 'review.over' }))}>{axisName} · <span class="k-num">{secs(win[0], win[1])}</span></div>
  </div>

  <div class="rv-body k-scroll" aria-busy={cmp.busy} bind:this={body}>
    {#if !cmp.ghost}
      <EmptyState icon="ghost" title="Nothing to compare with" description="Load a reference funscript as a ghost, or run a tracker, and its numbers show up here." />
    {:else if !q}
      <EmptyState icon="ghost" title="Not enough data" description="Both scripts need points in the chosen span." />
    {:else}
      <Section title="Agreement" data-help="review#read-the-result/agreement" count={cmp.score ? 'tracker score' : 'quick estimate'}>
        <div class="agree">
          <span class="big k-num {g}" aria-label="F1 score">{headline.f1 == null ? '-' : (headline.f1 * 100).toFixed(0) + '%'}</span>
          <span class="k-hint">{#if upsideDown(cmp.score?.overall)}Your script is upside down against the reference. This is its score turned over.
            {:else}Turning-point F1: how many extremes of your script land within 150 ms of the reference's.{/if}</span>
        </div>
      </Section>

      <Section title="Quick numbers" data-help="review#read-the-result/quick-numbers" count="estimate">
        <div class="rv-kv">{#each rows as r (r.key)}{@const at = `review#the-numbers-in-full/${slug(r.label)}`}<span data-help={at} {@attach tooltip(r.hint)}>{r.label}</span><span data-help={at}><span class="k-num">{r.value}</span></span>{/each}</div>
      </Section>

      <Section title="Full score" data-help="review#read-the-result/full-score">
        <div class="score-run">
          <span class="k-hint">{cmp.score ? 'From the tracker, with the direction checked.' : cmp.sidecarReady ? 'Also checks the direction.' : 'Needs the tracker, which is not running.'}</span>
          <Button size="sm" icon="play" loading={cmp.scoreBusy} disabled={!cmp.sidecarReady} onclick={() => cmp.runScore()}
            tip={cmp.sidecarReady ? 'Also checks which way up the script fits' : 'The tracker is not available'}>{cmp.score ? 'Score again' : 'Score with tracker'}</Button>
        </div>
        {#if cmp.scoreErr}<div class="rv-err" role="alert"><Icon name="error" size={14} />{cmp.scoreErr}</div>
        {:else if cmp.score}
          <div class="rv-kv">{#each cmp.scoreRows as r (r.key)}{@const at = `review#the-numbers-in-full/${slug(r.label)}`}<span data-help={at} {@attach tooltip(r.hint)}>{r.label}</span><span data-help={at}><span class="k-num">{r.value}</span></span>{/each}</div>
        {/if}
      </Section>

      <Section title="Differences" data-help="review#read-the-result/differences" count="in pos">
        <SegmentedControl size="sm" full label="Difference view" bind:value={tab}
          options={[{ value: 'regions', label: `Regions ${fmtCount(cmp.regions.length)}` }, { value: 'extremes', label: `Extremes ${fmtCount(cmp.misses.length)}` }]} />
        {#if tab === 'regions'}
          {#if !cmp.regions.length}<div class="k-hint gap">No window differs by more than a few units.</div>
          {:else}
            <DataTable bind:this={regTable} class="tbl" data-t="r" {@attach helpAt(() => ({ hit: 'review.regions' }))} label="Regions that differ, Enter adopts the ghost there" rows={cmp.regions} rowKey="t0" multiple={false} bind:sort={regSort}
              onselect={(set) => goRow(set, cmp.regions, 't0')} onactivate={adoptRow} style={tableH(cmp.regions.length)}
              columns={[
                { key: 't0', label: 'From', width: 'minmax(72px, 1fr)', numeric: true, align: 'left', sortable: true, format: (v) => fmtTime(v) },
                { key: 'err', label: 'Mean', width: 72, numeric: true, sortable: true, format: (v) => v.toFixed(0) },
                ...(narrow ? [] : [{ key: 'peak', label: 'Peak', width: 72, numeric: true, sortable: true, format: (v) => v.toFixed(0) }]),
                { key: 'adopt', label: '', width: 36, align: 'center', cell: adoptCell },
              ]} />
          {/if}
        {:else if !cmp.misses.length}<div class="k-hint gap">Every extreme is matched.</div>
        {:else}
          <DataTable bind:this={missTable} class="tbl" data-t="m" {@attach helpAt(() => ({ hit: 'review.extremes' }))} label="Unmatched extremes" columns={MISS_COLS} rows={cmp.misses} multiple={false} onselect={(set) => goRow(set, cmp.misses, 'id')} style={tableH(cmp.misses.length)} />
        {/if}
      </Section>
    {/if}
  </div>

  <div class="rv-foot">
    <Button size="sm" icon="import" disabled={!adoptIn || !cmp.ghost} onclick={() => cmp.adopt(adoptIn.t0, adoptIn.t1)} tip={clickRangeWhy(app) || 'Take the ghost over the selected range (one undo step)'}>Adopt in range</Button>
    {#if narrow}<Button size="sm" variant="ghost" icon="eraser" aria-label="Clear markers" {...clearCmd} />{:else}<Button size="sm" variant="ghost" icon="eraser" {...clearCmd}>Clear markers</Button>{/if}
  </div>
</div>

<style>
  .agree { display: flex; align-items: center; gap: var(--space-5); }
  .big { flex: none; font-size: var(--fs-7); line-height: 1; color: var(--tx-hi); }
  .big.good { color: var(--ok-ink); }
  .big.fair { color: var(--warn-ink); }
  .big.poor { color: var(--bad-ink); }
  .big.none { color: var(--tx-mut); }
  .score-run { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-3); }
  .score-run .k-hint { flex: 1; min-width: 0; }
  @container (width < 300px) { .score-run { flex-direction: column; align-items: stretch; } }
  .rv :global(.tbl) { margin-top: var(--space-4); }
  .gap { margin-top: var(--space-4); }
</style>
