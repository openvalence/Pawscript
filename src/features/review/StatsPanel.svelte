<script>
  import { untrack } from 'svelte';
  import './review.css';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { SegmentedControl, Select, IconButton, Section, EmptyState } from '../../ui/kit/index.js';
  import Chart from './Chart.svelte';
  import { getReview } from './state.svelte.js';
  import { statistics } from '../../lib/analyze/index.js';
  import { speedHistogram, amplitudeSeries, spmSeries, statsWindow, STAT_ROWS, statsAsText, fmtDur, fmtCount, splitUnit, niceMax } from './logic/charts.js';
  import { finalOf, CEILING } from '../../lib/finish.js';
  import { fmtSpan } from '../../lib/time-format.js';
  import { slug } from '../help/md.js';   // the address of a number in the guide

  let { app } = $props();
  const rv = getReview(app);
  const BINS = 40;

  // 'all' | 'range' | 'selection': kept on Review, so Copy statistics (Review menu) copies the span this panel shows
  const scope = $derived(rv.statsScope);
  let result = $state.raw(null), busy = $state(false), timer = 0;

  const script = $derived(finalOf(app, app.doc.activeAxis));   // what plays, as the timeline's Inspector numbers read it
  const sel = $derived(scope === 'selection' ? app.doc.selection : null);   // a selection click only matters to the Selection scope

  function compute() {
    const s = script, { t, note } = statsWindow(s, app.doc, scope), [t0, t1] = t, ceil = CEILING.maxSpeed;
    if (s.length < 2 || !(t1 > t0)) { result = null; busy = false; return; }
    const win = Math.max(1000, (t1 - t0) / BINS);
    const st = statistics(s, { t0, t1, windowMs: win, stepMs: win });
    const cap = Math.max(300, Math.ceil((ceil * 1.6) / 50) * 50);
    const sp = speedHistogram(s, t0, t1, { bins: 24, cap, limit: ceil });
    result = { st, sp, cap, t0, t1, note, spm: spmSeries(st.strokesPerMinSeries, t0, t1, BINS), amp: amplitudeSeries(s, t0, t1, BINS), ceil };
    busy = false;
  }
  // live: recompute shortly after anything it depends on changes
  $effect(() => {
    void script; void scope; void app.doc.range; void sel;
    clearTimeout(timer); busy = true;
    timer = setTimeout(() => untrack(compute), untrack(() => result) ? 160 : 0);   // untracked: compute() writes result
    return () => clearTimeout(timer);
  });

  const extra = $derived(result ? { overShare: result.sp.overShare } : null);
  async function copy() {
    if (!result) return;
    const text = statsAsText(`${app.doc.activeAxis}: ${fmtSpan(result.t0, result.t1)}`, result.st, extra);
    try { await navigator.clipboard.writeText(text); app.toast('Statistics copied', 'ok'); } catch { app.toast('Could not copy', 'error'); }
  }
  const SCOPES = [{ value: 'all', label: 'Whole' }, { value: 'range', label: 'Range' }, { value: 'selection', label: 'Selection' }];
  // below this width the scope segments truncate: show them as a Select instead
  let panelW = $state(0);
  const narrow = $derived(panelW > 0 && panelW < 340);
  const pct = (v) => `${(v * 100).toFixed(0)}%`;
  const spmMax = $derived(result ? niceMax(result.spm.values) : 1);
  const maxOf = (a) => Math.max(0, ...a);
  const tickT = (r) => [0, 0.5, 1].map((f) => ({ f, label: fmtDur(r.t0 + (r.t1 - r.t0) * f) }));
</script>

<div class="rv kit-root" bind:clientWidth={panelW}>
  <div class="rv-head">
    <div class="rv-row">
      {#if narrow}
        <Select class="rv-grow" full label="Statistics scope" options={SCOPES} bind:value={() => rv.statsScope, (v) => (rv.statsScope = v)} />
      {:else}
        <SegmentedControl label="Statistics scope" options={SCOPES} bind:value={() => rv.statsScope, (v) => (rv.statsScope = v)} />
        <span class="rv-sp"></span>
      {/if}
      <IconButton variant="default" icon="copy" label="Copy as text" onclick={copy} disabled={!result} />
    </div>
    {#if result?.note}<div class="k-hint" data-help="review#statistics/whole-range-selection">{result.note}</div>{/if}
  </div>

  <div class="rv-body k-scroll" aria-busy={busy}>
    {#if !result}
      <EmptyState icon="heatmap" title="No statistics" description="Needs at least two points over a span." />
    {:else}
      <Section title="Numbers" count={fmtSpan(result.t0, result.t1)}>
        <div class="rv-kv">
          {#each STAT_ROWS as [label, fn] (label)}{@const [v, u] = splitUnit(fn(result.st, extra))}{@const at = `review#statistics/${slug(label)}`}<span data-help={at} {@attach tooltip(label === 'Points that play' ? 'Modifiers included, as the device gets them' : label === 'Strokes/min' ? 'First point to last; moves under 10 are not counted' : '')}>{label}</span><span data-help={at}><span class="k-num">{v}{#if u}<span class="k-hint">{u}</span>{/if}</span></span>{/each}
        </div>
      </Section>

      <Section title="Position" data-help="review#charts/position" count="share of time">
        <div class="rv-chart"><Chart values={result.st.positionHist} ticks={[{ f: 0, label: '0' }, { f: 0.5, label: '50' }, { f: 1, label: '100' }]} height={74} top={pct(maxOf(result.st.positionHist))}
          readout={(i) => `${i * 5}–${i * 5 + 5}: ${(result.st.positionHist[i] * 100).toFixed(1)}%`} label="Position histogram" /></div>
        <div class="k-hint">0 is deepest, 100 is out. Tall bars at the ends mean the stroke sits at its limits.</div>
      </Section>

      <Section title="Speed" data-help="review#charts/speed" count="segments">
        <div class="rv-chart"><Chart values={result.sp.counts} split={Math.ceil((result.ceil / result.cap) * result.sp.counts.length)}
          marker={{ f: Math.min(1, result.ceil / result.cap), label: `${result.ceil} pos/s` }}
          ticks={[{ f: 0, label: '0' }, { f: 0.5, label: String(result.cap / 2) }, { f: 1, label: `${result.cap}+ pos/s` }]} height={86} top={fmtCount(maxOf(result.sp.counts))}
          readout={(i) => `${Math.round((i * result.cap) / 24)}–${Math.round(((i + 1) * result.cap) / 24)} pos/s: ${fmtCount(result.sp.counts[i])}`} label="Speed distribution" /></div>
        <div class="k-hint">Segments by speed; red bars are over the {result.ceil} pos/s ceiling.</div>
      </Section>

      <Section title="Strokes per minute" data-help="review#charts/strokes-per-minute">
        <Chart type="line" values={result.spm.values} yMax={spmMax} top="{spmMax} /min" ticks={tickT(result)} height={76} readout={(i) => (result.spm.values[i] == null ? '' : `${result.spm.values[i].toFixed(0)} /min`)} label="Strokes per minute over time" />
      </Section>

      <Section title="Amplitude" data-help="review#charts/amplitude" count="mean move">
        <Chart type="line" values={result.amp.values} yMax={100} top="100" ticks={tickT(result)} height={76} color="violet" readout={(i) => (result.amp.values[i] == null ? '' : `${result.amp.values[i].toFixed(0)} pos`)} label="Mean amplitude over time" />
      </Section>
    {/if}
  </div>
</div>
