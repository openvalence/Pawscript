<script module>
  /** paw-unuy: the Track button's tooltip, one line: what it tracks with (the grid's tracker and its points), then how to change it. */
  export const trackerShort = (t) => (t ? t.name.replace(/\s*\(.*\)$/, '').replace(/\s+(points|mask)$/i, '') : '');
  export function trackTip(tr, gridPts, what = 'the selection') {
    const g = tr?.gridTracker;
    return g ? `Track ${what} with a grid of ${gridPts} ${trackerShort(g)} points` : 'No point tracker installed';
  }
  /** paw-bunr: the Track part button's tooltip: names its tracker. */
  export const roiTip = (tr, what = 'the selection') => (tr?.partTracker ? `Track one painted part of ${what} with ${trackerShort(tr.partTracker)}` : 'No mask tracker installed');
  // call 7: Cuts moved here from the Tracker panel's Track options fold (deleted)
  export const CUTS_TIP = 'Where Fusion track cuts the range; it reseeds at each cut';
  export const CUTS_OPTIONS = [
    { value: 'document', label: 'Timeline', tip: "Split at the timeline's cuts in the range" },
    { value: 'detect', label: 'Detect', tip: 'The tracker finds cuts while tracking' },
    { value: 'one', label: 'None', tip: 'The whole range as one shot, no cuts' },
  ];
</script>

<script>
  // The tracker's settings (paw-unuy), paw-bunr: three sections (Flow track added 2026-12-06, owner: "the cog menu doesn't have the flow track"), each headed with its button's icon, name and key: Track (T, always
  // TAPNext++: the grid points, cuts and its params) and Track part (Ctrl+T, always SAM: its params, the model size). No tracker picks
  // here: the Tracker panel's pick is for the custom tracks (right-click on either button). Then the signal, Cancel and the
  // Tracking panel. Opened from the cog beside Track (TrackButtons.svelte). `compact`: the toolbar has no room for Groups / Track part, so they are here too.
  import Icon from '../../ui/kit/Icon.svelte';
  import Prop from '../../app/Prop.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import ParamForm from '../../ui/kit/ParamForm.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { trackerSchemaOf } from './tracker-schema.js';
  import { fmtKeys } from '../../app/keymap.js';
  import { cmd } from '../../app/cmd.js';

  let { app, tr, sig = '', busy = false, compact = false, onroi, ongroups, groupsTip = '' } = $props();
  const g = $derived(tr.gridTracker), p = $derived(tr.partTracker);
  const sections = $derived([['grid', 'Fusion track', 'track.gridFrame', g], ['crosshair', 'Track part', 'track.run', p], ['wave', 'Flow track', 'track.flowPass', tr.flowTracker]]);
  const keyOf = (id) => { const k = app.commands.keysFor?.(id)?.[0]; return k ? ` (${fmtKeys(k)})` : ''; };
  const gridPts = $derived(Math.round(+app.settings.get('tracking.gridPoints', 512)) || 512);
  const GRID_TIP = 'Points in the Fusion track grid\nMore points follow small parts and use more VRAM';
</script>

<div class="tm" data-testid="track-menu">
  {#if compact}
    <div class="row">
      <Button size="sm" icon="brush" onclick={ongroups} tip={groupsTip}>Groups</Button>
      <Button size="sm" icon="crosshair" {...cmd(app, 'track.run', undefined, { tip: roiTip(tr), before: onroi })}>Track part</Button>
    </div>
  {/if}
  <div class="secs">
  {#if tr.gpuNote}<p class="k-hint gpu" data-testid="track-menu-gpu-note">{tr.gpuNote}</p>{/if}
  {#each sections as [icon, name, id, t] (id)}
    <div class="sec" data-testid="track-menu-{id}">
      <div class="head"><Icon name={icon} size={14} /><b>{name}{keyOf(id)}</b><span class="k-hint grow">· {trackerShort(t) || (tr.listed ? 'not installed' : 'loading…')}</span>
        {#if !t && tr.listed && id !== 'track.flowPass'}<Button size="sm" variant="ghost" {...cmd(app, 'models.open')}>Models…</Button>{/if}
        {#if id === 'track.flowPass'}<Button size="sm" icon="play" {...cmd(app, id, undefined, { tip: 'A rough track of the whole video' })}>Flow track</Button>{/if}</div>
      {#if id === 'track.gridFrame'}
        <div class="prow"><span class="lbl" {@attach tooltip(GRID_TIP)}>Points</span>
          <Prop {app} key="tracking.gridPoints" label="Fusion track: grid points" tip={GRID_TIP} data-testid="track-points" />
        </div>
        <div class="prow"><span class="lbl" {@attach tooltip(CUTS_TIP)}>Cuts</span>
          <Prop {app} key="tracking.scenes" full label="Cuts" options={CUTS_OPTIONS} value={tr.scenesMode} data-testid="track-cuts" />
        </div>
      {/if}
      {#if t?.params?.length && trackerSchemaOf(t, tr.hasAxis?.(t)).length}
        <div class="form">{#key t.id}<ParamForm schema={trackerSchemaOf(t, tr.hasAxis?.(t))} groupsOpen={false} values={tr.paramsBy[t.id]} onchange={(v) => Object.assign(tr.paramsBy[t.id], v)} />{/key}</div>
      {/if}
    </div>
  {/each}
  </div>
  <!-- the foot stays under the scrolling sections; Stop comes and goes in its own place, so nothing moves -->
  <div class="foot">
    <div class="row"><span class="lbl" data-help="tracking-reference#settings-of-the-trackers/signal">Signal</span><span class="val num grow" data-help="tracking-reference#settings-of-the-trackers/signal">{sig || '–'}{busy ? ` · ${tr.progressLabel}` : ''}</span></div>
    <div class="row">
      <Button size="sm" variant="ghost" icon="sliders" onclick={() => app.showPanel?.('tracking')} tip="Runs, their details, Bake and Export">Tracking panel</Button>
      <span class="grow"></span>
      {#if tr.busy === 'track'}<Button size="sm" icon="stop" {...cmd(app, 'track.cancel', undefined, { tip: 'Stop the running track' })}>Stop tracking</Button>{/if}
    </div>
  </div>
</div>

<style>
  /* one scroller (the sections), the foot under it; the popover itself never scrolls (TrackButtons .tmpop) */
  .tm { display: flex; flex-direction: column; gap: var(--space-4); width: 340px; min-height: 0; }
  .secs { flex: 0 1 auto; min-height: 0; max-height: min(60vh, 520px); overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: var(--space-4); container-type: inline-size; }
  .secs > * { flex: none; }
  .foot { flex: none; display: grid; gap: var(--space-2); padding-top: var(--space-4); border-top: var(--bw) solid var(--line-2); }
  .row { display: flex; align-items: center; gap: var(--space-4); min-width: 0; }
  /* Points and Cuts on the parameter form's own columns (ParamForm: an 8 px inset, labels 38 %) */
  .prow { display: grid; grid-template-columns: 38cqi minmax(0, 1fr); align-items: center; column-gap: var(--gap); min-height: var(--ctl-h); padding-left: var(--space-4); }
  /* the parameter labels' voice (ParamForm .kit-pf-label): one label style in the popover (paw-p8o2) */
  .lbl { flex: none; font-size: var(--fs-2); font-weight: 500; line-height: var(--lh-tight); letter-spacing: .04em;
    color: var(--tx-mut); text-transform: var(--label-case); cursor: help; }
  .foot .lbl { padding-left: var(--space-4); cursor: default; }
  .val { font-size: var(--fs-2); color: var(--tx-val); }
  .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sec { display: grid; gap: var(--space-2); }
  .sec + .sec { padding-top: var(--space-4); border-top: var(--bw) solid var(--line-2); }
  .head { display: flex; align-items: center; gap: var(--space-3); min-height: var(--ctl-h-sm); font-size: var(--fs-3); }
  .head b { font-weight: 500; color: var(--tx-hi); }
  .gpu { margin: 0; color: var(--tx-val); }
</style>
