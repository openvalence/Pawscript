<!-- Welcome: one card on the Projects page the first time the window is ready, as Blender's Quick Setup: what you script, keys, theme and
     size, each with a good default and each a setting that stays in Settings, then the tour or a video. Any way out of it counts as the
     answer; Help › Welcome shows it again (welcome.svelte.js). Props {app}. -->
<script>
  import { Dialog, Button, SegmentedControl, Checkbox, Field } from '../../ui/kit/index.js';
  import Keys from '../palette/Keys.svelte';
  import { THEMES, DENSITIES } from '../../ui/kit/tokens.js';
  import { applyLook } from '../../app/core-commands.js';
  import { welcomeOn, closeWelcome, setScripts } from './welcome.svelte.js';

  let { app } = $props();
  const get = (k) => app.settings.get(k);
  const look = (k, v) => { app.settings.set(k, v); applyLook(app); };
  const SCRIPTS = [{ value: 'animation', label: 'Animation' }, { value: 'live', label: 'Live action' }, { value: 'both', label: 'Both' }];
  const SAYS = {
    animation: 'Detect also looks for loops and held frames.',
    live: 'A new video opens with Live action on, a switch in the Shots panel.',
    both: 'For a filmed video, turn on Live action in the Shots panel.',
  };
  const KEYS = [{ value: 'blender', label: 'Blender' }, { value: 'ofs', label: 'OFS' }];
  const KEYS_SAY = { blender: 'The number row selects by point, segment or stroke.', ofs: 'The number row places points.' };
  const SIZES = DENSITIES.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) }));
  const on = $derived(welcomeOn(app));
  const settingsKey = $derived(app.commands.keysFor('settings.open')[0]);
  // a video opened from outside takes this window's page away with the dialog on it: that is no answer, the Projects page asks again
  let gone = false;
  $effect(() => () => { gone = true; });
  function go(id) { closeWelcome(app); app.commands.run(id); }
</script>

<Dialog open={on} title="Welcome to Pawscript" class="welcome" data-testid="welcome" onclose={() => { if (!gone) closeWelcome(app); }}>
  <div class="w">
    <Field label="You script most" inline hint={SAYS[get('onboard.scripts')]}>
      {#snippet children({ id, describedby })}<SegmentedControl {id} aria-describedby={describedby} label="You script most" full options={SCRIPTS} value={get('onboard.scripts')} onchange={(v) => setScripts(app.settings, v)} data-testid="welcome-scripts" />{/snippet}
    </Field>
    <Field label="Furry items" inline>
      {#snippet children({ id })}<Checkbox {id} size="sm" checked={get('content.furry') !== false} onchange={(v) => app.settings.set('content.furry', v)} label="Tails, sheaths and animal bodies in the lists" data-testid="welcome-furry" />{/snippet}
    </Field>
    <Field label="Keys" inline hint={KEYS_SAY[get('keys.preset')]}>
      {#snippet children({ id, describedby })}<SegmentedControl {id} aria-describedby={describedby} label="Keys" full options={KEYS} value={get('keys.preset')} onchange={(v) => app.settings.set('keys.preset', v)} data-testid="welcome-keys" />{/snippet}
    </Field>
    <Field label="Theme" inline>
      {#snippet children({ id })}<SegmentedControl {id} label="Theme" full options={THEMES.map((t) => ({ value: t.id, label: t.label }))} value={get('ui.theme')} onchange={(v) => look('ui.theme', v)} data-testid="welcome-theme" />{/snippet}
    </Field>
    <Field label="Size" inline>
      {#snippet children({ id })}<SegmentedControl {id} label="Size" full options={SIZES} value={get('ui.density')} onchange={(v) => look('ui.density', v)} data-testid="welcome-size" />{/snippet}
    </Field>
    <p class="k-hint">All of this can be changed later in Settings{#if settingsKey}{' '}<Keys keys={settingsKey} />{/if}, under General and Keyboard.</p>
  </div>
  {#snippet footer()}
    <div class="start">
      <p>The tour makes a script of a short sample video with you.</p>
      <div class="go">
        {#if app.commands.get('help.tour')}<Button variant="primary" size="lg" icon="play" data-autofocus onclick={() => go('help.tour')} data-testid="welcome-tour">Take the tour (5 minutes)</Button>{/if}
        <Button size="lg" icon="folder-open" onclick={() => go('file.open')} data-testid="welcome-open">Open a video…</Button>
        <Button size="lg" variant="ghost" class="skip" onclick={() => closeWelcome(app)} data-testid="welcome-skip">Skip</Button>
      </div>
    </div>
  {/snippet}
</Dialog>

<style>
  :global(.welcome) { --k-dialog-w: 560px !important; }
  /* every hint is one line, so no pick moves the rest */
  .w { display: grid; gap: var(--space-5); --field-label-w: 108px; }
  .start { flex: 1; display: grid; gap: var(--space-4); }
  .go { display: flex; flex-wrap: wrap; gap: var(--space-4); }
  .go :global(.skip) { margin-left: auto; }
</style>
