<script>
  // The Shots panel (left dock, the Scenes tab's own; paw-2lp7.5: it was the Scenes panel; the owner: "the idea being you set up
  // your scenes completely before tracking with little need to go back and adjust"): Detect / Describe all with the running
  // job's progress, the project cards, then every shot, one line each (number, time, cut / camera move, camera glyph, view,
  // status; click = that shot), and the current shot's Describe and boxes (the selected shot, else the one at the playhead).
  // Task 2.1: the action region rows, gap rows, proposals and recent-action chips went with the action strip.
  // Scene options (cut_*, loop incl. loop_min_confidence, describe) in one closed group at the bottom. State: trackingFor(app).
  import Icon from '../../ui/kit/Icon.svelte';
  import { taggerShown } from '../../lib/content.js';
  import Button from '../../ui/kit/Button.svelte';
  import ProgressBar from '../../ui/kit/ProgressBar.svelte';
  import { cmd } from '../../app/cmd.js';
  import { fmtKeys } from '../../app/keymap.js';
  import Section from '../../ui/kit/Section.svelte';
  import ParamForm from '../../ui/kit/ParamForm.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { paramSchema } from '../../lib/protocol.js';
  import { fmtSpanTime, fmtDuration } from '../../lib/time-format.js';
  import { tl, timelineOf, sceneSelected } from '../timeline/state.svelte.js';
  import { tagLabel, tagColor, TAG } from '../timeline/acts.js';
  import { shotView } from '../timeline/read.js';
  import { shotCamera } from '../timeline/shotlist.js';
  import { shotLabel } from '../timeline/shots.js';
  import { shotClick } from '../timeline/commands-scenes.js';
  import { sceneStatus } from '../timeline/scenes.js';
  import { trackingFor } from './tracking.svelte.js';
  import ProjectCards from './ProjectCards.svelte';
  import Switch from '../../ui/kit/Switch.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import { liveOf, setLive, setCamera, mergeOne } from './live-action.js';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);   // app never changes for a mounted panel
  tr.ensureListed();

  const T = $derived(timelineOf(app));
  const list = $derived(T.shots);
  const live = $derived(liveOf(app));
  const CAMERA_OPTS = [
    { value: 'static', label: 'Static', tip: 'Fixed mount: no camera removal' },
    { value: 'handheld', label: 'Moving', tip: 'A camera in the hand; Fusion track removes its motion' },
    { value: 'pov', label: 'POV', tip: 'Camera on a performer: its motion is part of the action' },
  ];
  const key = (id) => fmtKeys(app.commands.keysFor(id)?.[0] || '');
  const short = fmtSpanTime;   // a span's end, m:ss.d
  const pct = (x) => Math.round(x * 100) + ' %';
  const cur = $derived(tr.currentScene);
  // the running job: a bar and '43 % · 1:20 left · 0:12' (a hung describe must be visible)
  const working = $derived(['scenes', 'describe', 'loop'].includes(tr.busy));
  const frac = $derived(tr.progress.total ? tr.progress.done / tr.progress.total : null);
  // what the buttons that started a job fill with: detect its own share, Describe all the shots done and the running one's share
  const detecting = $derived(tr.busy === 'scenes' ? frac : null);
  const describing = $derived(tr.busy === 'describe' && tr.batch ? Math.min(1, (tr.batch.done + (frac || 0)) / tr.batch.total) : null);
  let now = $state(Date.now());
  $effect(() => { if (!tr.startedAt) return; now = Date.now(); const iv = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(iv); });
  const elapsed = $derived(tr.startedAt ? Math.max(0, Math.round((now - tr.startedAt) / 1000)) : 0);
  const mmss = (s) => fmtDuration(s * 1000);
  const BUSY = { scenes: 'Detecting shots', describe: 'Describing', loop: 'Looking for a loop' };

  /** Per shot: its view chip (read.js shotView: a carried cutaway reads offscreen), camera (shotCamera; none for a
   *  static one, nothing moves), run status. */
  const shotRow = (i) => {
    const s = list[i], view = shotView(T, i);
    return { s, i, view, cam: shotCamera(s), st: sceneStatus(s, app.doc.axes[app.doc.activeAxis] || [], tr.ghost(tr.shotRunOf(s)?.id ?? '')) };
  };
  const STATUS_TIP = { none: 'Not tracked: the active axis has points over less than half', accepted: 'Baked: the active axis has permanent points over it', ghost: 'A tracker run covers it and plays live; Bake keeps it' };
  const STATUS_WORD = { none: 'not tracked', accepted: 'baked', ghost: 'live' };   // paw-x7w7: the words; the state ids stay
  /** A shot line: the same click as on the Shots row (commands-scenes.js shotClick: Ctrl = extend, Shift = toggle, Alt = the run). */
  const pickShot = (i, e) => shotClick(app, e, list, i);
</script>

{#snippet opts(title, schema, vals)}
  {#if schema?.length}
    <p class="k-caps sub">{title}</p>
    <ParamForm schema={paramSchema(schema)} values={vals} onchange={(v) => Object.assign(vals, v)} />
  {/if}
{/snippet}

<div class="scp k-scroll">
  <section class="top">
    <div class="acts">
      <Button size="sm" grow progress={detecting} {...cmd(app, 'track.detectScenes', undefined, { tip: !tr.listed ? 'The tracker is not available' : live ? 'Find hard cuts only; your cut edits are kept' : 'Find the cuts and each shot\'s camera; your edits are kept' })}>Detect</Button>
      <Button size="sm" grow progress={describing} {...cmd(app, 'track.describeAll', undefined, { tip: tr.describeParams ? 'Describe every shot: tags and boxes' : tr.listed ? 'Describe is not installed' : 'The tracker is not available' })}>Describe all</Button>
      <!-- paw-s9kq: Flow field over the whole video once, then the Track tab with the doubtful stretches hatched -->
      <Button size="sm" grow {...cmd(app, 'track.flowPass', undefined, { tip: tr.flowTracker ? 'Track the whole video, then open the Track tab' : tr.listed ? 'Flow track is not installed' : 'The tracker is not available' })}>Flow track</Button>
    </div>
    <div class="row">
      <span class="grow" {@attach tooltip('Live footage: hard cuts only, no loop or held-frame search')}><Switch size="sm" label="Live action" checked={!!live} onchange={(on) => setLive(app, on)} /></span>
      {#if live && list.length > 1}<Button size="sm" onclick={() => mergeOne(app)} tip="Join every shot into one; groups, actions and runs are kept">Merge to one shot</Button>{/if}
    </div>
    {#if live}
      <SegmentedControl size="sm" full label="Camera" value={live.camera} onchange={(v) => setCamera(app, v)} options={CAMERA_OPTS} />
    {/if}
    {#if working}
      <ProgressBar value={frac} aria-label={BUSY[tr.busy]} />
      <p class="k-hint num">{BUSY[tr.busy]}{tr.batch ? ` shot ${Math.min(tr.batch.done + 1, tr.batch.total)} of ${tr.batch.total}` : tr.busyScene >= 0 && tr.busy !== 'scenes' ? ` shot ${tr.busyScene + 1}` : ''} · {tr.progressLabel} · {mmss(elapsed)} ({key('track.cancel') || 'Esc'} stops, after it clears a selection)</p>
    {/if}
    {#if tr.listed && !tr.describeParams}<p class="k-hint">Describe is not available: it needs an NVIDIA or AMD graphics card.</p>{/if}
  </section>
  <ProjectCards {app} />

  <div class="list">
    {#if list.length}
      {@const d = cur}
      {@const ds = list[d]}
      {@const inf = tr.sceneInfo[d] || {}}
      <div class="shots">
        {#each list.map((_, i) => shotRow(i)) as sh (sh.s.start_ms)}
          <button class="shot" class:on={sceneSelected(sh.i)} class:act={tl.scene === sh.i && sceneSelected(sh.i)} class:cur={sh.i === d} onclick={(e) => pickShot(sh.i, e)} aria-label="Shot {shotLabel(list, sh.i)}">
            <b class="num" aria-hidden="true">{shotLabel(list, sh.i)}</b>
            <span class="num t" aria-hidden="true">{short(sh.s.start_ms)}–{short(sh.s.end_ms)}</span>
            {#if sh.i > 0}<span class="k-hint d" aria-hidden="true" {@attach tooltip('A cut before this shot: the tracker reseeds there')}>cut</span>{/if}
            {#if sh.cam && TAG[sh.cam].icon}<svg class="cam" viewBox="0 0 16 16" width="12" height="12" role="img" aria-label="camera: {tagLabel(sh.cam)}" {@attach tooltip(`Camera: ${tagLabel(sh.cam)}`)}><path d={TAG[sh.cam].icon} /></svg>{/if}
            {#if sh.view}<span class="chip" aria-hidden="true"><i style:background={tagColor(sh.view === 'offscreen' ? 'cutaway' : sh.view)}></i>{tagLabel(sh.view)}</span>{/if}
            {#if tr.sceneInfo[sh.i]?.error}<span class="k-hint err" aria-hidden="true" {@attach tooltip(tr.sceneInfo[sh.i].error)}>error</span>{/if}
            <span class="st st-{sh.st.state} num" aria-hidden="true" {@attach tooltip(STATUS_TIP[sh.st.state])}>{STATUS_WORD[sh.st.state]}{sh.st.state !== 'none' ? ' ' + pct(sh.st.cover) : ''}</span>
          </button>
        {/each}
      </div>
      {#if ds}
        <div class="body">
          {#if inf.error}<p class="err-line" {@attach tooltip(inf.error)}><Icon name="error" size={14} /><span class="grow ell2">{inf.error}</span></p>{/if}
          <div class="row">
            <span class="k-hint num">shot {shotLabel(list, d)}</span>
            {#if inf.busy}<span class="k-hint num">{inf.busy === 'describe' ? 'describing' : 'looping'}{tr.busy === inf.busy && tr.busyScene === d ? '' : ' · queued'}</span>{/if}
            {#if tr.describeParams}<Button size="sm" variant="ghost" onclick={() => tr.describeScene(d)} disabled={inf.busy === 'describe'} tip={tr.locked ? 'Queued after the running job' : 'Tags and boxes for this shot'}>{ds.describe ? 'Describe again' : 'Describe'}</Button>{/if}
          </div>
          {#if app.settings.get('content.taggerTags') !== false && ds.describe?.tags?.some((t) => t.box && taggerShown(t.tag))}
            <div class="tags">
              {#each ds.describe.tags.filter((t) => t.box && taggerShown(t.tag)).slice(0, 8) as tg (tg.tag)}
                <span class="tag">
                  <span>{tg.tag} <i class="num">{tg.score.toFixed(2)}</i></span>
                  <Button size="sm" variant="ghost" pressed={!!tr.shownBoxes[d + ':' + tg.tag]} onclick={() => tr.toggleBox(d, tg.tag)} tip="Draw this box on the video">Show</Button>
                </span>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    {:else}
      <p class="k-hint empty">No shots: open a video first.</p>
    {/if}
  </div>

  <Section title="Shot options" open={false} class="opts">
    {@render opts('Shot detection', tr.sceneParams.filter((p) => p.key !== 'cut_live'), tr.sceneVals)}
    {@render opts('Loops (Fusion track uses this too)', tr.loopParams, tr.loopVals)}
    {@render opts('Describe', tr.describeParams, tr.describeVals)}
    {#if !tr.sceneParams.length && !tr.loopParams.length && !tr.describeParams}<p class="k-hint">{tr.listed ? 'No options.' : 'The tracker list has not loaded yet.'}</p>{/if}
  </Section>
</div>

<style>
  .scp { height: 100%; overflow-y: auto; display: flex; flex-direction: column; font-size: var(--fs-2); }
  section.top { display: grid; gap: var(--space-3); padding: var(--space-5); border-bottom: 1px solid var(--line-1); }
  .acts, .row { display: flex; gap: var(--space-3); align-items: center; }
  .acts { gap: var(--space-2); }
  .acts > :global(*) { flex-basis: auto; }   /* by their words, so a narrow dock cuts none */
  .grow { flex: 1; min-width: 0; }
  .num { font-family: var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .list { display: grid; gap: var(--space-1); padding: var(--space-3) var(--space-4); align-content: start; }
  .empty { padding: var(--space-3) var(--space-1); }
  .t { color: var(--tx-val); }
  .d { font-size: var(--fs-1); }
  .cam { flex: none; fill: none; stroke: var(--tx-mut); stroke-width: 1.6; }
  .st { flex: none; margin-left: auto; font-size: var(--fs-1); white-space: nowrap; padding: 0 var(--space-2); border-radius: var(--radius); color: var(--tx-ghost); border: var(--bw) solid var(--line-1); }
  .st-ghost { color: var(--tx-val); border-style: dashed; border-color: var(--line-3, var(--line-2)); }
  .st-accepted { color: var(--tx-hi); border-color: var(--sel-line); }
  .chip { display: inline-flex; align-items: center; gap: var(--space-1); white-space: nowrap; }
  .chip i { width: 7px; height: 7px; border-radius: var(--radius); flex: none; }
  .body { display: grid; gap: var(--space-3); padding: var(--space-2) 0 var(--space-3); border-top: 1px solid var(--line-1); }
  .body > .row, .body > .tags { margin: 0 var(--space-3); }
  .tags { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .tag { display: inline-flex; gap: var(--space-2); align-items: center; font-size: var(--fs-1); border: 1px solid var(--line-2); border-radius: var(--radius); padding: 0 var(--space-2); }
  .tag i { font-style: normal; color: var(--tx-mut); }
  .err-line { display: flex; gap: var(--space-3); align-items: flex-start; color: var(--bad-ink); font-size: var(--fs-2); line-height: var(--lh); margin: 0 var(--space-3) var(--space-2); }
  .ell2 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
  .scp :global(.opts) { margin-top: auto; border-top: 1px solid var(--line-1); }
  .sub { margin: var(--space-3) 0 0; color: var(--tx-mut); }
  .shots { display: grid; gap: 1px; margin: 0 var(--space-3); }
  .shot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); padding: var(--space-1) var(--space-2); border-radius: var(--radius); text-align: left; color: inherit; font-size: var(--fs-1); border: var(--bw) solid transparent; }
  .shot:hover { background: var(--bg-raised); }
  .shot.cur { border-color: var(--line-2); }
  .shot.on { border-color: var(--sel-line); background: var(--bg-raised); }
  .shot.act { box-shadow: inset 2px 0 0 var(--reality); }
  .shot b { color: var(--tx-val); font-weight: 500; min-width: 2.4em; }
  .shot .err { color: var(--bad-ink); }
</style>
