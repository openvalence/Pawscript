<script>
  import { onDestroy } from 'svelte';
  import './inspector.css';
  import Section from '../../ui/kit/Section.svelte';
  import Field from '../../ui/kit/Field.svelte';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import Slider from '../../ui/kit/Slider.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { selectionStats, rangeStats, axisStats, posRangeText, pointInfo, fmtTime, parseTime, msToFrame, frameToMs, firstPointKeys } from './logic.js';
  import { posAt, nearest } from '../../lib/core/script.js';
  import { applyPoint, select, selectRange, gesture } from './actions.js';
  import { scriptOf, axesOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live
  import { finalOf } from '../../lib/finish.js';
  import { gridOf, playheadFrameStart } from '../../lib/lane.js';
  import { helpAt } from '../help/at.js';

  let { app } = $props();
  const doc = $derived(app.doc);
  const EMPTY = new Set();
  const COUNTED = 'Points of the script, before modifiers';   // the ones he can pick; Statistics counts what plays
  const PLAYS = 'As it plays, modifiers included';

  const ax = $derived(doc.activeAxis);
  const script = $derived(scriptOf(app, ax));
  const plays = $derived(finalOf(app, ax));   // strokes/min and peak speed, as Statistics and the Inspector read them (paw-6bief)
  const selAts = $derived(doc.selection?.axis === ax ? doc.selection.ats : EMPTY);
  const range = $derived(doc.range);
  const grid = $derived(gridOf(app.player) || 1000 / (doc.media?.fps || 30));   // the player's clock: frame numbers as the transport's
  const mode = $derived(selAts.size === 1 ? 'one' : selAts.size > 1 ? 'many' : range ? 'range' : 'none');

  const one = $derived(mode === 'one' ? pointInfo(script, [...selAts][0]) : null);
  const stats = $derived(mode === 'many' ? selectionStats(script, selAts, plays) : mode === 'range' ? rangeStats(script, range.t0, range.t1, plays) : null);
  const axStats = $derived(mode === 'none' ? axisStats(script, plays) : null);
  const inRange = $derived(range ? rangeStats(script, range.t0, range.t1).count : 0);
  const playMs = $derived(playheadFrameStart(app.player));
  const axes = $derived(Object.keys(axesOf(app)));
  // paw-xn04: where the axis's file came from (its metadata.pawscript, else the tool / creator it names)
  const file = $derived(doc.files?.[ax]);
  const origin = $derived(file?.raw && app.project?.originOf ? app.project.originOf(file.raw) : '');

  /** F1 on a number: the name beside it (help/topics-inspector.js) */
  const as = (name) => helpAt(() => ({ hit: 'points.number', name }));
  const key = (id) => app.commands.keysFor(id)[0];
  const addKeys = $derived(firstPointKeys((id) => app.commands.keysFor(id)));

  const sp = (v) => (v == null ? '–' : v);
  const has = (v) => (stats?.count ? v : '–');
  const nearestTxt = $derived.by(() => {
    if (!script.length) return '–';
    const i = nearest(script, playMs);
    return i < 0 ? '–' : `${script[i].at - playMs >= 0 ? '+' : '−'}${Math.abs(script[i].at - playMs)} ms`;
  });

  // ---- single point: each scrub / held key / typed value is ONE undo entry ----
  const lo = $derived(one?.prevAt != null ? one.prevAt + 1 : 0);
  const hi = $derived(one?.nextAt != null ? one.nextAt - 1 : Infinity);
  const edit = (() => gesture(app))(); // app is fixed for the panel's life
  const setAt = (v) => edit.step('Move point', (o) => applyPoint(app, one.at, { at: Math.min(hi, Math.max(lo, v)) }, o));
  const setPos = (v) => edit.step('Set point position', (o) => applyPoint(app, one.at, { pos: v }, o));
  // A scrub that ends where it started fires no oncommit: close the gesture at the end of the pointer / key too.
  const endKey = (e) => { if (/^(Arrow|Page)/.test(e.key)) edit.end(); };
  onDestroy(() => edit.end());

  // Unparseable text stays in the field, marked invalid, until it is fixed or Esc reverts it.
  let tcText = $state(''), tcBad = $state(false);
  $effect(() => { tcText = one ? fmtTime(one.at) : ''; tcBad = false; });
  function tcSubmit(text) {
    const v = parseTime(text, { grid, base: one.at });
    if (!Number.isFinite(v)) { tcBad = true; app.toast?.('Not a time: try 1:23.456, 83.4s or f120', 'warn'); return; }
    tcBad = false;
    applyPoint(app, one.at, { at: Math.min(hi, Math.max(lo, v)) });
    tcText = fmtTime(one.at);
  }
  function tcKey(e) { // Esc reverts typed text here instead of reaching the app's "clear selection"
    if (e.key === 'Escape' && one && tcText !== fmtTime(one.at)) { tcText = fmtTime(one.at); tcBad = false; e.stopPropagation(); }
  }
  // Esc in a field with nothing to revert hands focus back to the panel; the next Esc (from the panel) reaches
  // the app and clears the selection. Fields that revert typed text stop the first Esc themselves.
  let root = $state();
  function escKey(e) { if (e.key === 'Escape' && e.target?.matches?.('input')) { e.stopPropagation(); root?.focus(); } }
  const neighbor = (at) => { if (at != null) { select(app, ax, [at]); app.player?.seek?.(at); } };

  const setAxis = (id) => (app.setActiveAxis ? app.setActiveAxis(id) : (doc.activeAxis = id));
</script>

{#snippet clear()}<IconButton icon="close" size="sm" label="Clear selection" shortcut="Escape" onclick={() => select(app, ax, [])} />{/snippet}
{#snippet speed(v, name)}<dd {@attach as(name)}><span class="k-num">{sp(v)}{#if v != null}{' '}<span class="k-hint">pos/s</span>{/if}</span></dd>{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (the focus target for Esc; keys bubble from the fields) -->
<div class="pi" bind:this={root} tabindex="-1" onkeydown={escKey} role="region" aria-label="Inspector">
  <div class="pi-scroll k-scroll">
    {#if mode === 'one' && one}
      <Section title="Point · {ax}" data-help="interface#points/one-point" count="#{one.i + 1}" actions={clear}>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions (gesture ends bubble up from the fields) -->
        <div class="grid" onpointerup={edit.end} onkeyup={endKey} onfocusout={edit.end} role="group" aria-label="Point">
          <Field label="Time">
            {#snippet children(f)}<div class="cell" {@attach tooltip('Milliseconds from the start of the video')}><NumberField id={f.id} full unit="ms" value={one.at} min={lo} max={hi} step={1} onchange={setAt} oncommit={edit.end} data-testid="pt-time" /></div>{/snippet}
          </Field>
          <Field label="Timecode">
            {#snippet children(f)}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="cell" onkeydown={tcKey} {@attach tooltip('Type 1:23.456, 83.4s or f120')}><TextField id={f.id} full bind:value={tcText} invalid={tcBad} oninput={() => (tcBad = false)} onchange={tcSubmit} class="k-num" data-testid="pt-tc" /></div>
            {/snippet}
          </Field>
          <Field label="Frame">
            {#snippet children(f)}<div class="cell" {@attach tooltip('Frame number at the video’s frame rate')}><NumberField id={f.id} full value={msToFrame(one.at, grid)} min={msToFrame(lo, grid)} max={Number.isFinite(hi) ? msToFrame(hi, grid) : Infinity}
              onchange={(n) => setAt(frameToMs(n, grid))} oncommit={edit.end} data-testid="pt-frame" /></div>{/snippet}
          </Field>
          <Field label="Position">
            <!-- one widget: drag the track, or click the number and type (paw-m3b6) -->
            {#snippet children(f)}<Slider id={f.id} full label="Position" value={one.pos} min={0} max={100} ticks={[0, 25, 50, 75, 100]} showValue format={String}
              onchange={setPos} oncommit={edit.end} data-testid="pt-pos" />{/snippet}
          </Field>
        </div>
        <div class="pi-row pnav">
          <IconButton icon="skip-back" variant="default" label="Previous point" disabled={one.prevAt == null} onclick={() => neighbor(one.prevAt)} />
          <IconButton icon="skip-forward" variant="default" label="Next point" disabled={one.nextAt == null} onclick={() => neighbor(one.nextAt)} />
          <Button class="grow" icon="arrow-right" tip="Move the playhead to this point" onclick={() => app.player?.seek?.(one.at)}>Go to point</Button>
          <Button class="grow" icon="marker" tip="Move this point to the playhead" disabled={playMs === one.at} onclick={() => applyPoint(app, one.at, { at: playMs })}>To playhead</Button>
        </div>
      </Section>
      <Section title="Speed" data-help="interface#points/speed-in-from-previous-out-to-next">
        <dl class="pi-stats">
          <dt data-help="interface#points/speed-in-from-previous-out-to-next">In (from previous)</dt>{@render speed(one.speedIn, 'In (from previous)')}
          <dt data-help="interface#points/speed-in-from-previous-out-to-next">Out (to next)</dt>{@render speed(one.speedOut, 'Out (to next)')}
        </dl>
      </Section>
    {:else if stats}
      <Section title="{mode === 'range' ? 'Range' : 'Selection'} · {ax}" data-help="interface#points/several-points-or-a-range" count={stats.count} countTip={COUNTED} actions={mode === 'many' ? clear : undefined}>
        <dl class="pi-stats">
          <dt data-help="interface#points/from-to-span-length">From</dt><dd {@attach as('From')}><span class="k-num">{fmtTime(mode === 'range' ? range.t0 : stats.t0)}</span></dd>
          <dt data-help="interface#points/from-to-span-length">To</dt><dd {@attach as('To')}><span class="k-num">{fmtTime(mode === 'range' ? range.t1 : stats.t1)}</span></dd>
          <dt data-help="interface#points/from-to-span-length">Span</dt><dd {@attach as('Span')}><span class="k-num">{fmtTime(mode === 'range' ? range.t1 - range.t0 : stats.span)}</span></dd>
          <dt data-help="interface#points/strokesmin" {@attach tooltip(`${PLAYS}; moves under 10 are not counted`)}>Strokes/min</dt><dd {@attach as('Strokes/min')}><span class="k-num">{has(stats.spm)}</span></dd>
          <dt data-help="interface#points/position-range-mean-position">Position range</dt><dd {@attach as('Position range')}><span class="k-num">{posRangeText(stats)}</span></dd>
          <dt data-help="interface#points/position-range-mean-position">Mean position</dt><dd {@attach as('Mean position')}><span class="k-num">{has(stats.posMean)}</span></dd>
          <dt data-help="interface#points/peak-speed-peak-at" {@attach tooltip(PLAYS)}>Peak speed</dt>{@render speed(stats.count ? stats.peakSpeed : null, 'Peak speed')}
        </dl>
        <div class="pos-track" aria-hidden="true">{#if stats.count}<i style="left:{stats.posMin}%; width:{Math.max(1, stats.posMax - stats.posMin)}%"></i><b style="left:{stats.posMean}%"></b>{/if}</div>
        {#if mode === 'range'}
          <div class="pi-row"><Button variant="primary" full icon="select" disabled={!stats.count} data-help="interface#points/select--points" onclick={() => selectRange(app)}>{stats.count ? `Select ${stats.count} point${stats.count === 1 ? '' : 's'}` : 'No points in the range'}</Button></div>
          <div class="pi-row">
            <Button class="grow" icon="loop-in" onclick={() => app.player?.seek?.(range.t0)}>Go to start</Button>
            <Button class="grow" icon="loop-out" onclick={() => app.player?.seek?.(range.t1)}>Go to end</Button>
          </div>
        {:else if range}
          <div class="pi-row"><Button full icon="select" onclick={() => selectRange(app)}>Select all in range ({inRange})</Button></div>
        {/if}
        {#if mode === 'many' && app.commands?.get?.('playback.preview')}
          <div class="pi-row"><Button full icon="device" disabled={!app.commands.enabled('playback.preview')} shortcut={app.commands.keysFor('playback.preview')[0] || ''}
            tip={app.commands.enabled('playback.preview') ? 'Play these points once on the device' : app.commands.whyNot('playback.preview')} data-command="playback.preview" onclick={() => app.commands.run('playback.preview')}>Test on device</Button></div>
        {/if}
      </Section>
    {:else if axStats}
      <Section title="Axis · {ax}" data-help="interface#points/nothing" count={axStats.count} countTip={COUNTED}>
        {#if axStats.count}
          <dl class="pi-stats">
            <dt data-help="interface#points/from-to-span-length">Length</dt><dd {@attach as('Length')}><span class="k-num">{fmtTime(axStats.duration)}</span></dd>
            <dt data-help="interface#points/strokesmin" {@attach tooltip(`${PLAYS}; moves under 10 are not counted`)}>Strokes/min</dt><dd {@attach as('Strokes/min')}><span class="k-num">{axStats.spm}</span></dd>
            <dt data-help="interface#points/position-range-mean-position">Position range</dt><dd {@attach as('Position range')}><span class="k-num">{posRangeText(axStats)}</span></dd>
            <dt data-help="interface#points/position-range-mean-position">Mean position</dt><dd {@attach as('Mean position')}><span class="k-num">{axStats.posMean}</span></dd>
            <dt data-help="interface#points/peak-speed-peak-at" {@attach tooltip(PLAYS)}>Peak speed</dt>{@render speed(axStats.peakSpeed, 'Peak speed')}
            <dt data-help="interface#points/peak-speed-peak-at">Peak at</dt><dd {@attach as('Peak at')}><span class="k-num">{fmtTime(axStats.peakAt)}</span></dd>
            {#if origin}<dt data-help="interface#points/file">File</dt><dd class="origin" data-testid="script-origin" {@attach tooltip(file.path)}>{origin}</dd>{/if}
          </dl>
        {:else}
          <EmptyState icon="stroke" title="No points yet" data-help="interface#points/no-points-yet">
            <p class="pi-note">{#if addKeys.length}Press <Kbd keys={addKeys[0]} />{#if addKeys[1]}–<Kbd keys={addKeys[1]} />{/if} at the playhead{:else}Run {app.commands.fill('{lanes.addPoint}')}{/if} to add one.</p>
          </EmptyState>
        {/if}
      </Section>
      <Section title="Playhead" data-help="interface#points/playhead">
        <dl class="pi-stats">
          <dt data-help="interface#points/playhead">Time</dt><dd data-help="interface#points/playhead"><span class="k-num">{fmtTime(playMs)}</span></dd>
          <dt data-help="interface#points/playhead">Frame</dt><dd data-help="interface#points/playhead"><span class="k-num">{msToFrame(playMs, grid)}</span></dd>
          <dt data-help="interface#points/playhead">Position</dt><dd data-help="interface#points/playhead"><span class="k-num">{script.length ? Math.round(posAt(script, playMs)) : '–'}</span></dd>
          <dt data-help="interface#points/nearest-point">Nearest point</dt><dd {@attach as('Nearest point')}><span class="k-num">{nearestTxt}</span></dd>
        </dl>
        <p class="pi-note" data-help="interface#points">Select points in a lane, or set a range{#if key('range.in') && key('range.out')}{' '}(<Kbd keys={key('range.in')} /> / <Kbd keys={key('range.out')} />){/if}, to inspect and edit them here.</p>
      </Section>
    {/if}
    {#if axes.length > 1}
      <Section title="Axes" count={axes.length}>
        {#if axes.length <= 4}
          <SegmentedControl full label="Active axis" value={ax} onchange={setAxis}
            options={axes.map((id) => ({ value: id, label: id, tip: `${scriptOf(app, id).length} points` }))} />
        {:else}
          <Select full label="Active axis" value={ax} onchange={setAxis}
            options={axes.map((id) => ({ value: id, label: id, hint: `${scriptOf(app, id).length}` }))} />
        {/if}
      </Section>
    {/if}
  </div>
</div>

<style>
  /* minmax(0, …): a 1fr track's automatic minimum would let a field's content widen the panel */
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4) var(--gap); }
  /* Seek / To playhead share the row from their own widths (labels of unequal length), still ending flush */
  .pi-row.pnav > :global(.grow) { flex-basis: auto; }
  /* narrow: one column of fields; "To playhead" wraps under prev / next / Seek instead of ellipsizing */
  @container (width < 270px) {
    .grid { grid-template-columns: minmax(0, 1fr); }
    .pnav { flex-wrap: wrap; row-gap: var(--space-4); }
    .pi-row.pnav > :global(.grow) { flex-basis: 40%; }
  }
  /* a sentence, not a value: its own line under its name, so it never squeezes the names above or leaves the panel */
  .pi-stats .origin { grid-column: 1 / -1; text-align: left; white-space: normal; overflow-wrap: anywhere; }
  .cell { width: 100%; }
  .pos-track { position: relative; height: var(--space-3); margin-top: var(--space-4); background: var(--bg-sunken); border: var(--bw) solid var(--line-1); border-radius: var(--radius); }
  .pos-track i { position: absolute; top: 0; bottom: 0; background: rgba(var(--reality-rgb), .45); }
  .pos-track b { position: absolute; top: calc(var(--space-1) * -1); bottom: calc(var(--space-1) * -1); width: 2px; margin-left: -1px; background: var(--tx-hi); }
</style>
