<!-- Setup: the setup's questions in a dialog. A new profile with nothing to download gets all of them on the Projects page; after an update,
     only the ones that are new, once; Help › Setup shows all at any time (questions.svelte.js asksNow). Every answer is written as it is
     picked, so any way out of it counts as done. Where projects are kept offers to move the ones beside their videos: how many and where, one
     after another, and what stayed is named. Props {app}. -->
<script module>
  import { besideProjects, moveProjects } from '../../app/library-fold.js';
  import { fileName, dirName } from '../../app/project-logic.js';

  // the window's, for a tab switch builds the dialog again. phase: '' | 'look' | 'found' | 'move' | 'done'
  const mv = $state({ phase: '', list: [], away: [], n: 0, path: '', stop: false, result: null });
  let turn = 0;
  export async function look(app) {
    const t = ++turn;
    Object.assign(mv, { phase: 'look', result: null, stop: false });
    const r = await besideProjects(app, () => t === turn).catch(() => ({ list: [], away: [] }));
    if (t === turn) Object.assign(mv, { phase: r.list.length ? 'found' : '', ...r });
  }
  const forget = () => { turn++; Object.assign(mv, { phase: '', list: [], away: [], result: null }); };
  export async function move(app) {
    if (mv.phase !== 'found') return;
    turn++;
    Object.assign(mv, { phase: 'move', n: 0, stop: false });
    try { mv.result = await moveProjects(app, $state.snapshot(mv.list), { onstep: (n, path) => Object.assign(mv, { n, path }), stopped: () => mv.stop }); }
    catch (e) { mv.result = { moved: 0, stayed: [], left: [], error: e?.message || String(e) }; }
    mv.result.stayed.push(...$state.snapshot(mv.away));
    mv.phase = 'done';
    window.dispatchEvent(new Event('focus'));   // the Projects page reads the library again, as when the window comes back
  }
</script>

<script>
  import { Dialog, Button, ProgressBar } from '../../ui/kit/index.js';
  import Keys from '../palette/Keys.svelte';
  import Questions from './Questions.svelte';
  import { setup, asksNow, answered, isNew } from './questions.svelte.js';
  import { untrack } from 'svelte';

  let { app } = $props();
  const linux = globalThis.__PAW_OS__ === 'linux', bin = linux ? 'trash' : 'Recycle Bin';
  const wants = $derived(asksNow(app));
  let library = $state(null);   // has this shell a library folder? asked once there is something to ask
  $effect(() => { if (wants.length && library === null) Promise.resolve(app.backend.appPaths?.()).then((p) => { library = !!p?.library; }, () => { library = false; }); });
  const list = $derived(library === null ? [] : wants.filter((q) => library || !q.library));
  const on = $derived(list.length > 0 || mv.phase === 'move');
  let shown = $state.raw([]);   // as it was while it closes
  $effect.pre(() => { if (list.length) shown = list; });
  const one = $derived(shown.length === 1 ? shown[0].ask : null);
  const fresh = $derived(isNew(app.settings));
  const settingsKey = $derived(app.commands.keysFor('settings.open')[0]);

  // the ones there are: looked for once the library is picked, never for a new profile
  const wanted = $derived(on && !fresh && shown.some((q) => q.library) && app.settings.get('project.newIn') === 'appData');
  $effect(() => { const w = wanted; untrack(() => { if (w && !mv.phase) look(app); else if (!w && on && (mv.phase === 'look' || mv.phase === 'found')) forget(); }); });
  const dirs = $derived([...new Set(mv.list.map(dirName))]);
  const rest = $derived(mv.result && mv.stop ? mv.list.length + mv.away.length - mv.result.moved - mv.result.stayed.length : 0);   // Cancel left them
  const many = (n) => (n === 1 ? '1 project' : `${n} projects`);

  // a video opened from outside takes this window's page away with the dialog on it: that is no answer, it is asked again
  let gone = false;
  $effect(() => () => { gone = true; });
  function close() {
    if (gone || mv.phase === 'move') return;
    setup.all = false;
    answered(app.settings);
    forget();
  }
  function go(id) { close(); app.commands.run(id); }
</script>

<Dialog open={on} title={one ? one[0] : fresh || setup.all ? 'Set up Pawscript' : 'New in this version'} class="setup" dismissible={mv.phase !== 'move'} data-testid="setup" onclose={close}>
  {#if one}<p class="lead">{one[1]}</p>{/if}
  <Questions {app} list={shown} onfolder={() => { if (wanted && mv.phase !== 'move') look(app); }}>
    {#if wanted && mv.phase}
      <div class="mv" data-testid="setup-move" data-phase={mv.phase}>
        {#if mv.phase === 'look'}<p>Looking for the projects beside your videos…</p>
        {:else if mv.phase === 'found'}
          <p><b>{many(mv.list.length)}</b> {mv.list.length === 1 ? 'is' : 'are'} beside {mv.list.length === 1 ? 'its video' : 'their videos'}, in {dirs.length === 1 ? dirs[0] : `${dirs.length} folders`}.</p>
          {#if dirs.length > 1}<ul class="k-scroll">{#each dirs as d (d)}<li>{d}</li>{/each}</ul>{/if}
          <p class="k-hint">Each one is copied and checked, then the old project files go to the {bin}. A network drive has none, so there they are deleted. Videos and scripts stay where they are.</p>
          <Button onclick={() => move(app)} data-testid="setup-move-go">Move {many(mv.list.length)}</Button>
        {:else if mv.phase === 'move'}
          <p class="k-num">{mv.stop ? 'Stopping after' : 'Moving'} {mv.n + 1} of {mv.list.length}: {fileName(mv.path)}</p>
          <ProgressBar value={mv.n / mv.list.length} aria-label="Moving the projects" />
          <Button disabled={mv.stop} onclick={() => (mv.stop = true)} data-testid="setup-move-cancel">Cancel</Button>
        {:else}
          <p><b>{many(mv.result.moved)} moved</b> into the library.{#if rest}{' '}Canceled, so {many(rest)} {rest === 1 ? 'is' : 'are'} still beside {rest === 1 ? 'its video' : 'their videos'}.{/if}</p>
          {#if mv.result.error}<p class="err">{mv.result.error}</p>{/if}
          {#if mv.result.stayed.length}<p>{mv.result.stayed.length === 1 ? 'This one stays' : 'These stay'} where {mv.result.stayed.length === 1 ? 'it is' : 'they are'}:</p>
            <ul class="k-scroll" data-testid="setup-move-stayed">{#each mv.result.stayed as s (s.path)}<li>{s.path}: {s.why}</li>{/each}</ul>{/if}
          {#if mv.result.left.length}<p>These old copies could not be deleted:</p><ul class="k-scroll">{#each mv.result.left as l (l)}<li>{l}</li>{/each}</ul>{/if}
        {/if}
      </div>
    {/if}
  </Questions>
  <p class="k-hint later">{one ? 'You can change this later in Settings' : 'All of this can be changed later in Settings'}{#if settingsKey}{' '}<Keys keys={settingsKey} />{/if}.</p>
  {#snippet footer()}
    {#if fresh && app.commands.get('help.tour')}<Button size="lg" icon="play" onclick={() => go('help.tour')} data-testid="setup-tour">Take the tour (5 minutes)</Button>{/if}
    <Button variant="primary" size="lg" data-autofocus disabled={mv.phase === 'move'} onclick={close} data-testid="setup-done">Done</Button>
  {/snippet}
</Dialog>

<style>
  :global(.setup) { --k-dialog-w: 620px !important; }
  p { margin: 0; }
  .lead { margin-bottom: var(--space-6); }
  .later { margin-top: var(--space-6); }
  .mv { display: grid; justify-items: start; gap: var(--space-4); margin-top: var(--space-4); padding: var(--space-5); border: 1px solid var(--line-2); border-radius: var(--radius); background: var(--bg-raised); }
  .mv > :global(.k-progress-bar) { width: 100%; }
  .mv p { overflow-wrap: anywhere; }
  b { font-weight: 500; color: var(--tx-hi); }
  ul { box-sizing: border-box; width: 100%; max-height: 132px; margin: 0; padding: 0 0 0 var(--space-6); overflow: auto; font-size: var(--fs-2); overflow-wrap: anywhere; user-select: text; }
  .err { color: var(--bad-ink); }
</style>
