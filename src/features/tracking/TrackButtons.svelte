<script>
  // The Track buttons in the lane toolbar (Task 6.2: they sat beside the Scene and Shot chips, which went; paw-rw84, paw-unuy):
  // Groups (the painting tool on the shot, pressed while it is open, its take's painted groups counted), Track (the point grid
  // over the whole frame: THE Track, T), Track part (one painted part: SAM; Ctrl+T) and the cog with the tracker's settings
  // (TrackMenu: the tracker, its points, the signal, the progress in its tooltip). Narrower, Groups and Track part lose their
  // words; narrower still they move into the cog's popover. Not in the Scenes tab: tracking is the Track tab's. The usage
  // counters keep the chips' names (chips.grid / chips.track / chips.groups / chips.tracker, ctlLog 'chips': dev/usage-report.mjs).
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Popover from '../../ui/kit/Popover.svelte';
  import { cmd } from '../../app/cmd.js';
  import { ctlLog } from '../../app/ctl-log.js';
  import { noteUsage } from '../../app/usage.svelte.js';
  import { trackingFor } from './tracking.svelte.js';
  import { groupsFor } from './groups.svelte.js';
  import { isIgnore, isSuggested } from './groups.js';
  import { chipLabel, pickCtx } from './run-pickers.js';
  import { gridBlock } from './commands.js';
  import TrackMenu, { trackTip, roiTip } from './TrackMenu.svelte';
  import { listOf, selOf } from '../timeline/state.svelte.js';
  import { cleanSel } from '../timeline/shots.js';
  import { sceneIndexAt } from '../timeline/scenes.js';
  import { trackSpan } from '../timeline/selection.js';
  import { playheadFrameStart } from '../../lib/lane.js';
  import { ICONS, WORDS } from '../lanes/toolbar-room.js';

  // fit 'inline': every button, no words, whatever the slot's width (the lane toolbar, while a control group shares its middle)
  let { app, fit = '' } = $props();
  let w = $state(0), open = $state(false), anchor = $state(null);
  const tr = $derived(app.mode !== 'scenes' ? trackingFor(app) : null);
  const list = $derived(listOf(app, 'shots'));
  // the shot the buttons read (Groups' count, the signal): the active selected shot, else the one under the playhead
  const k = $derived.by(() => { const s = cleanSel(list, selOf()); return s.shots.length ? s.active : sceneIndexAt(list, playheadFrameStart(app.player)); });
  const span = $derived(trackSpan(app));   // paw-p07s: what Track takes ('shots 2 to 3', 'the I-O range')
  const what = $derived(span.label.toLowerCase());
  const gridPts = $derived(Math.round(+app.settings.get('tracking.gridPoints', 512)) || 512);
  // the signal: the run that plays the shot (paw-m477k: its ranges), else the selected run; its own source first (paw-9qm)
  const run = $derived.by(() => tr?.shotRun?.(k) || tr?.selected || null);
  const sig = $derived.by(() => {
    if (!run) return '';
    const l = tr.sceneLink?.(k);
    const c = tr.shotSource?.(run, k) || (l && l.runId === run.id && l.channel) || run.channel;
    return c ? chipLabel(pickCtx(tr, run, k), c) : '';
  });
  const tracker = $derived(tr?.trackers?.find((t) => t.id === tr.trackerId) ?? null);
  const pts = $derived(tr?.params?.box_points ?? tr?.params?.max_points ?? null);
  const busy = $derived(!!tr?.busyRange && tr.busyRange.t0 < span.t1 && tr.busyRange.t1 > span.t0);
  const trackText = $derived([tracker?.name || (tr?.listed ? 'No tracker' : 'Tracker'), ...(pts ? [`${pts} pts`] : []), ...(sig ? [`signal ${sig}`] : []), ...(busy ? [tr.progressLabel] : [])].join(' · '));
  const notes = $derived([...(tr?.error ? [String(tr.error).split(/\r?\n/)[0]] : []), ...(!tr?.canTrack && tr?.trackBlock ? [tr.trackBlock] : [])]);
  // the inline buttons and their words only while the slot has room (never a second line; lanes/toolbar-room.js keeps it)
  const inline = $derived(fit === 'inline' || w >= ICONS), worded = $derived(!fit && w >= WORDS);
  const G = $derived(tr && app.doc.media ? groupsFor(app) : null);   // made here, so `pressed` follows the tool from the start
  const count = $derived((list[k]?.groups || []).filter((g) => !isIgnore(g) && !isSuggested(g)).length);
  const canPaint = $derived(!!app.doc.media && app.mode === 'track');
  const groupsTip = $derived(!app.doc.media ? 'Open a video first' : !canPaint ? 'Groups: paint the parts to track (the Track tab)'
    : G?.on ? 'Groups tool open: click to close it (Esc)' : `Groups: paint the parts the tracker pins${count ? ` (${count} painted)` : ''}`);
  const key = (id) => app.commands.keysFor?.(id)?.[0] || '';
  const groups = () => { noteUsage(app, 'chips.groups'); groupsFor(app).toggle(); };
  // another shot under the playhead / selected: the cog's popover closes (the chips closed theirs on another scene)
  let lastK = -1;
  $effect(() => { if (k !== lastK) { lastK = k; open = false; } });
</script>

{#snippet groupsLabel()}{#if worded}Groups{/if}{#if count}<span class="cnt k-num">{count}</span>{/if}{/snippet}

{#if tr}
  <div class="tb" bind:clientWidth={w} {@attach ctlLog(app, 'chips')}>
    <span class="inl" role="group" aria-label="Track">
      {#if inline}<Button size="sm" icon="brush" data-btn="groups" pressed={!!G?.on} disabled={!canPaint} onclick={groups} tip={groupsTip} shortcut={key('tracking.groups')} aria-label="Groups{count ? ` (${count})` : ''}"
        children={worded || count ? groupsLabel : undefined} />{/if}
      <Button size="sm" variant="primary" icon="grid" data-btn="track" {...cmd(app, 'track.gridFrame', undefined, { tip: gridBlock(tr) || trackTip(tr, gridPts, what), before: () => noteUsage(app, 'chips.grid') })}
        loading={tr.busy === 'track' || tr.queued === 'grid'} progress={tr.busy === 'track' && tr.progressFrac > 0 ? tr.progressFrac : null}>Fusion track</Button>
      {#if inline}<Button size="sm" icon="crosshair" data-btn="track-roi" {...cmd(app, 'track.run', undefined, { tip: roiTip(tr, what), before: () => noteUsage(app, 'chips.track') })}
        aria-label="Track part" label={worded ? 'Track part' : ''} />{/if}
      <span class="mw">
        <IconButton size="sm" icon="gear" data-btn="track-menu" class={busy ? 'busy' : ''} aria-haspopup="dialog" aria-expanded={open}
          label="Tracker settings" tip={open ? '' : ['Tracker settings', trackText, ...notes].join(' · ')} onclick={(e) => { anchor = e.currentTarget; open = !open; if (open) { noteUsage(app, 'chips.tracker'); tr.ensureListed?.(); } }} />
        {#if notes.length}<i class="note" aria-label="{notes.length} note{notes.length > 1 ? 's' : ''}"></i>{/if}
      </span>
    </span>
  </div>
  <Popover {open} onclose={() => (open = false)} {anchor} placement="bottom-start" class="tmpop" label="The tracker's settings" title="Tracker · {trackText}">
    <div class="pop">
      {#each notes as n (n)}<p class="pnote" role="status">{n}</p>{/each}
      <TrackMenu {app} {tr} {sig} {busy} compact={!inline} onroi={() => noteUsage(app, 'chips.track')} ongroups={groups} {groupsTip} />
    </div>
  </Popover>
{/if}

<style>
  .tb { display: flex; align-items: center; min-width: 0; flex: 1 1 0; width: 100%; overflow: hidden; white-space: nowrap; }   /* fills the slot: its width is the room there */
  /* one group of controls; the toolbar's own separator (theme.css .k-sep, LaneToolbar) sets it off, no bars of its own */
  .inl { display: inline-flex; align-items: center; gap: var(--space-1); flex: none; }
  .mw { position: relative; display: inline-flex; }
  .mw > :global(button.busy) { box-shadow: inset 0 0 0 1px var(--reality); }
  .note { position: absolute; top: 2px; right: 2px; width: 6px; height: 6px; border-radius: 50%; background: var(--warn); }
  .cnt { display: inline-block; min-width: 1.2em; padding: 0 3px; margin-left: 2px; border-radius: var(--radius); background: var(--bg-active); color: var(--tx-val); font-size: var(--fs-1); line-height: 1.4; text-align: center; }
  :global(.k-popover.tmpop:popover-open) { display: flex; flex-direction: column; overflow: hidden; }   /* its sections scroll, its title and foot stay (TrackMenu) */
  .pop { display: flex; flex-direction: column; gap: var(--space-2); min-height: 0; }
  .pnote { flex: none; margin: 0; max-width: 340px; font-size: var(--fs-2); line-height: var(--lh-tight); color: var(--warn-ink); }
</style>
