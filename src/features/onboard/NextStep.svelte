<script>
  // The first-run hint (paw-kxwz): one line with the next step and its key, for the shot under the playhead (steps.js), in a row
  // of its own under the top bar (Shell.svelte's [data-hint-row]), so it never lies over the picture. The x hides that step for
  // good; the row stays, or the picture would change its size at each shot whose step is hidden, and its x then turns the hints
  // off (Help › First-run hints brings them back). A profile that had projects before never sees it unless asked.
  // Mounted by the video pane, so it is there exactly when the pane is.
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Keys from '../palette/Keys.svelte';
  import { peekTracking } from '../tracking/tracking.svelte.js';
  import { factsOf, hintStep, lineOf, dismiss, hintsOn, setHints } from './steps.js';
  import { openQuickStart } from './open.js';
  import { tourOn } from './tour/tour.svelte.js';

  let { app } = $props();
  let played = $state.raw(new Set());   // the tracked shots he has played while the direction check showed ("run @ shot start"); ponytail: this window only, a reopened live shot asks again
  const at = $derived.by(() => {
    const tr = peekTracking(app), T = app.doc.timeline, i = tr?.currentScene ?? -1, s = T.shots[i];
    const ghost = tr && s ? tr.ghost(tr.shotRunOf?.(s)?.id ?? '') : null;
    return { T, i, ghost, noCard: !!tr?.listed && !tr.gridTracker, noDescribe: !!tr?.listed && !tr.describeParams, live: ghost && tr.bakeState(i).state === 'live' ? `${ghost.id} @ ${s.start_ms}` : '' };
  });
  const step = $derived(hintStep(app.settings, { ...factsOf(at.T, at.i, app.script, at.ghost, !!at.live && !played.has(at.live)), noCard: at.noCard }, { media: !!app.doc.media }));
  const live = $derived(at.live);   // its text only: `at` is a new object at each tick, which would end the check at the first one
  $effect(() => {   // the check stays through the playback and gives way when it stops
    const k = live;
    if (app.player.playing && step === 'check') return () => { played = new Set(played).add(k); };
  });
  const busy = $derived(peekTracking(app)?.busy === 'track');
  const on = $derived((app.settings.values, hintsOn(app.settings) && !!app.doc.media));
  // while a track runs the row stays (nothing under it moves) and says so
  const line = $derived(!on ? null : tourOn(app) ? [{ t: 'The guided tour shows the next step' }] : busy ? [{ t: 'Tracking. The next step shows here when it is done.' }] : step ? lineOf(step, app.mode, (id) => app.commands.keysFor(id), at) : [{ t: 'You hid the hint for this step' }]);
  const toRow = (node) => { document.querySelector('[data-hint-row]')?.append(node); return () => node.remove(); };   // moved out of its parent, so it leaves the row itself (paw-ww27e)
</script>

{#if line}
  <div class="ob" data-testid="onboard-hint" data-step={step ?? ''} {@attach toRow}>
    <span class="k-hint">Next step</span>
    <span class="tx">{#each line as p, i (i)}{#if p.keys}<Keys keys={p.keys} />{:else}{p.t}{/if}{/each}</span>
    <Button size="sm" variant="ghost" icon="info" tip="Every step from the first cut to the .funscript" onclick={() => openQuickStart(app)}>Quick start</Button>
    <IconButton size="sm" icon="close" label={step ? 'Hide this hint' : 'Turn off the hints'} tip={step ? undefined : 'Back with Help › First-run hints'} onclick={() => (step ? dismiss(app.settings, step) : setHints(app.settings, false))} />
  </div>
{/if}

<style>
  .ob { display: flex; align-items: center; gap: var(--space-4); height: var(--ctl-h); padding: 0 var(--space-3) 0 var(--space-5); background: var(--bg-raised); border-bottom: 1px solid var(--line-1); color: var(--tx); font-size: var(--fs-2); }
  .tx { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ob > :global(:not(.tx)) { flex: none; }
</style>
