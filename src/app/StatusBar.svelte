<script>
  import { tooltip } from '../ui/kit/tooltip.js';
  // The status bar: playhead (time, frame), fps, active axis, selection, range, zoom, problems (review
  // feature's window event), background tasks with progress, sidecar state, autosave. paw-idb5: the bottom edge of the window;
  // the centered button folds the bottom tray in and out (Ctrl+J), the (i) in the corner opens F1's shortcuts, and what a
  // click and a drag do on the thing under the pointer shows here (it was the hint line under the timeline).
  import StatusBar from '../ui/kit/StatusBar.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import { tl } from '../features/timeline/state.svelte.js';
  import SelectionPill from '../features/timeline/SelectionPill.svelte';
  import { selectionSpan, pointsSpan } from '../features/timeline/selection.js';
  import StatusItem from '../ui/kit/StatusItem.svelte';
  import ProgressBar from '../ui/kit/ProgressBar.svelte';
  import Spinner from '../ui/kit/Spinner.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import { fmtSpan, fmtDuration } from '../lib/time-format.js';
  import { statuses } from './plugins.js';
  import HealthSlot from './HealthSlot.svelte';
  import { readProvenance, originLabel, originText } from '../lib/provenance.js';
  import { scriptOf } from '../lib/script-of.js';   // paw-x7w7: baked + live

  let { app } = $props();
  const p = $derived(app.player);
  const fps = $derived(app.doc.media?.fps || (p.frameMs ? 1000 / p.frameMs : 0));
  const k = (id) => app.commands.keysFor(id)[0] || '';
  const nextAxis = $derived(app.commands.get('lanes.nextLane') ? 'lanes.nextLane' : 'axis.next');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const problemsTip = $derived(`${plural(problems?.error || 0, 'error')}, ${plural(problems?.warn || 0, 'warning')}`);
  const n = $derived(scriptOf(app, app.doc.activeAxis).length);
  let problems = $state(null);
  $effect(() => {
    const on = (e) => (problems = e.detail?.counts || null);
    window.addEventListener('pawscript:review', on);
    return () => window.removeEventListener('pawscript:review', on);
  });
  // a Blender-style modal transform (lib/xform.js: G / S / Shift+D) or select mode (lib/selmodal.js: B / C) says what it is doing
  // and which keys it takes
  let xform = $state(null), xfIcon = $state('move'), xfTip = $state('');
  $effect(() => {
    const on = (e) => { xform = e.detail?.hint || null; xfIcon = e.detail?.icon || 'move'; xfTip = e.detail?.tip || 'Transform: Enter confirms, Esc cancels'; };
    window.addEventListener('pawscript:xform', on);
    return () => window.removeEventListener('pawscript:xform', on);
  });
  const task = $derived(app.tasks.at(-1));
  // the Projects page shows no document's facts (paw-hdxk): the tray toggle already hides there
  const hasDoc = $derived(!app.tabs?.home && (!!app.doc.media || Object.keys(app.doc.axes).length > 0));
  // the rows set tl.hint = {lane, text} on hover (ScenesLane, FilmstripLane, Ruler); shown while the pointer is still on that row
  // ('mods': ModHandles, which takes its own back)
  const hint = $derived(!app.tabs?.home && tl.hint && (tl.hint.lane === 'mods' || tl.hover?.lane === tl.hint.lane) ? tl.hint.text : null);
  // a hint, a note or a running transform has the bar up to the facts on its right, over the tray's button while it reaches it (nothing else moves; at half the bar
  // it was cut with an ellipsis beside empty space)
  const said = $derived(xform || app.note || hint);
  let sayEl = $state(null), trayEl = $state(null), over = $state(false);
  $effect(() => {
    if (!said || !sayEl || !trayEl) { over = false; return; }
    const look = () => { over = sayEl.getBoundingClientRect().right > trayEl.getBoundingClientRect().left - 8; };
    look();
    // paw-1x35n: the words move without changing when the selection's pill comes in before them or the window is resized; their
    // item has the room that is left, so its size changes then
    const ro = new ResizeObserver(look); ro.observe(sayEl.closest('.k-status-item'));
    return () => ro.disconnect();
  });
  // the range a selection sets is the pill's own span, and a click on either zooms to it: said once
  const sel = $derived(hasDoc ? selectionSpan(app) ?? pointsSpan(app) : null);
  const range = $derived(app.doc.range && !(sel && sel.t0 === app.doc.range.t0 && sel.t1 === app.doc.range.t1) ? app.doc.range : null);
  const trayOn = $derived(hasDoc && !!app.layout && app.panelsIn('bottom').length > 0);
  const trayOpen = $derived(!!app.layout?.trayOpen);
  const trayTip = $derived(trayOn ? `${trayOpen ? 'Hide' : 'Show'} the bottom tray (${app.panelsIn('bottom').map((x) => x.title).join(', ')})` : '');
  // paw-xn04: where the active axis's file came from (written by Pawscript / changed outside since / another tool / unknown)
  const file = $derived(app.doc.files?.[app.doc.activeAxis]);
  const origin = $derived.by(() => {
    if (!file?.raw) return null;
    const info = readProvenance(file.raw), proj = app.project?.path ? app.project.path.split(/[\\/]/).pop() : null;
    return { label: originLabel(info), text: `${file.path ? `${file.path.split(/[\\/]/).pop()}: ` : ''}${originText(info, { project: proj })}`, kind: info.kind };
  });
</script>

<StatusBar class="sb{said ? ' said' : ''}{over ? ' over' : ''}">
  {#if xform}<StatusItem icon={xfIcon} tone="accent" tip={xfTip} data-testid="status-xform"><span class="k-num xform" bind:this={sayEl}>{xform}</span></StatusItem>{/if}
  <!-- what is selected, in every tab, first and always (a row's hint used to take its place): Esc clears it -->
  {#if hasDoc && !xform}<span class="selpill"><SelectionPill {app} /></span>{/if}
  {#if app.note && !xform}<StatusItem icon="info" class="line" data-testid="status-note"><span role="status" bind:this={sayEl}>{app.note}</span></StatusItem>{/if}
  {#if hint && !xform && !app.note}<StatusItem icon="pointer" class="line" tip="What a click and a drag do here" data-testid="status-hint"><span bind:this={sayEl}>{hint}</span></StatusItem>{/if}
  {#if hasDoc && !xform && !hint && !app.note}
    {#if app.doc.media}
      <StatusItem icon="film" class="media" tone={app.doc.media.isVfr ? 'warn' : 'neutral'} tip={app.doc.media.isVfr ? 'Variable frame rate, steps use real frame times' : 'Video size, frame rate and its type (CFR or VFR)'}><span class="k-num">{#if app.doc.media.width && app.doc.media.height}<span class="px">{app.doc.media.width}×{app.doc.media.height}{' · '}</span>{/if}{fps ? +fps.toFixed(3) + ' fps ' : ''}{app.doc.media.isVfr ? 'VFR' : 'CFR'}</span></StatusItem>
    {/if}
    <StatusItem icon="stroke" tip="Active axis and its point count; click for the next" shortcut={k(nextAxis)} data-command={nextAxis} onclick={() => app.commands.run(nextAxis)}>{app.doc.activeAxis} <span class="k-num">· {n.toLocaleString()} points</span></StatusItem>
    {#if origin}<StatusItem icon="file" tone={origin.kind === 'changed' ? 'warn' : 'neutral'} class="origin" tip={origin.text} data-testid="status-origin"><span class="from">{origin.label}</span></StatusItem>{/if}
    {#if range}<StatusItem icon="ruler" tip="I/O range; click to zoom to it" shortcut={k('view.fitRange')} data-command="view.fitRange" onclick={() => app.commands.run('view.fitRange')}><span class="k-num">{fmtSpan(range.t0, range.t1)} ({fmtDuration(range.t1 - range.t0)})</span></StatusItem>{/if}
    {#if p.loop}<StatusItem icon="loop" tone="accent" tip="Loop playback is on; click to turn it off" shortcut={k('loop.playToggle')} data-command="loop.playToggle" onclick={() => app.commands.run('loop.playToggle')}><span class="k-num">loop {fmtDuration(p.loop.t1 - p.loop.t0)}</span></StatusItem>{/if}
    <StatusItem icon="zoom-fit" tip="Visible span; click to fit the video" shortcut={k('view.fit')} data-command="view.fit" onclick={() => app.commands.run('view.fit')}><span class="k-num">{fmtDuration(app.view.span)}</span></StatusItem>
    {#if !app.follow}<StatusItem icon="unlock" tip="Not following the playhead; click to follow" shortcut={k('view.follow')} data-command="view.follow" onclick={() => app.commands.run('view.follow')}>no follow</StatusItem>{/if}
  {/if}
  {#snippet middle()}
    {#if trayOn}
      <button type="button" class="tray" bind:this={trayEl} data-testid="tray-toggle" aria-pressed={trayOpen} data-command="layout.toggleBottom" onclick={() => app.commands.run('layout.toggleBottom')}
        {@attach tooltip({ text: trayTip, shortcut: app.commands.keysFor('layout.toggleBottom')[0], placement: 'top' })}><Icon name={trayOpen ? 'chevron-down' : 'chevron-up'} size={12} />{trayOpen ? 'Hide' : 'Show'}</button>
    {/if}
  {/snippet}
  {#snippet end()}
  <!-- paw-wfd2.3: degradations (a write that fails, the tracker, the frames, models, the GPU) in one slot -->
  <HealthSlot {app} />
  {#each statuses as s (s.id)}<svelte:boundary onerror={(e) => console.error('[status ' + s.id + ']', e)}><s.component {app} /></svelte:boundary>{/each}
  {#if task}
    <div class="task" {@attach tooltip(app.tasks.map((t) => t.label).join('\n'))}>
      <span>{task.label}{app.tasks.length > 1 ? ` (+${app.tasks.length - 1})` : ''}</span>
      <ProgressBar value={task.total ? task.done / task.total : null} aria-label={task.label} />
      {#if task.cancel}<IconButton icon="close" size="sm" class="x" label="Cancel {task.label}" onclick={() => task.cancel()} />{/if}
    </div>
  {/if}
  {#if (problems?.error || 0) + (problems?.warn || 0)}<StatusItem icon="warning" tone={problems.error ? 'bad' : 'warn'} tip={problemsTip} data-testid="status-problems"><span class="k-num">{(problems.error || 0) + (problems.warn || 0)}</span></StatusItem>{/if}
  {#if app.sidecar === 'busy'}<StatusItem tip="The tracker is running a job" class="tracker-busy" data-testid="status-tracker-busy"><Spinner size={20} label="" />tracker busy</StatusItem>{/if}
  <StatusItem icon="info" tip="Shortcuts for what you're doing" shortcut={k('palette.help')} aria-label="Keyboard shortcuts" data-testid="status-help" data-command="palette.help" onclick={() => app.commands.run('palette.help')} />
  {/snippet}
</StatusBar>

<style>
  /* the left half: what is selected keeps its words; as room runs out the video's size and the script's origin go to their
     tooltips, then the video's fact, then whole items from the end (they wrap to a second line nobody sees), never half of one */
  :global(.sb > .kit-status-bar-grp:first-child) { container: sb-left / inline-size; flex-wrap: wrap; }
  :global(.sb > .kit-status-bar-grp:first-child > *) { height: 100%; }
  :global(.sb .k-status-item.line) { flex: 1 1 160px; }
  /* the right side keeps its width and its place, the left one takes the rest, the tray's button stays centered behind them */
  :global(.sb.said) { position: relative; }
  :global(.sb.said > .kit-status-bar-end) { flex: 0 0 auto; max-width: 50%; }
  :global(.sb.said > .kit-status-bar-middle) { position: absolute; left: 50%; top: 0; bottom: 0; translate: -50% 0; }
  :global(.sb.over > .kit-status-bar-middle) { visibility: hidden; }
  .selpill { display: flex; align-items: center; padding: 0 var(--space-2); flex: none; max-width: 100%; box-sizing: border-box; }
  @container sb-left (max-width: 1040px) { :global(.sb .selpill:has(*) ~ .media .px), :global(.sb .selpill:has(*) ~ .origin .from) { display: none; } }
  @container sb-left (max-width: 700px) { :global(.sb .px), :global(.sb .from), :global(.sb .selpill:has(*) ~ .media) { display: none; } }
  .selpill:not(:has(*)) { display: none; }
  .task { display: flex; align-items: center; gap: var(--space-3); font-size: var(--fs-2); color: var(--tx-val); }
  .task :global(.k-progress-bar) { width: 90px; }
  :global(.tracker-busy .kit-status-item-txt) { display: flex; align-items: center; gap: var(--space-2); }
  .tray { display: inline-flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-5); color: var(--tx-mut); font-size: var(--fs-1); text-transform: uppercase; letter-spacing: .06em; border-left: 1px solid var(--line-1); border-right: 1px solid var(--line-1); }
  .tray:hover { color: var(--tx-hi); background: var(--bg-hover); }
  .tray[aria-pressed='true'] { color: var(--tx-val); }
</style>
