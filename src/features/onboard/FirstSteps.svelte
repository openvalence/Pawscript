<script>
  // The empty Projects page's row for a newcomer (paw-a0eg, paw-kxwz): the tour, the finished sample and the Quick start; an x
  // hides it for good ('onboard.card'). Props: {app}.
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';

  let { app } = $props();
  const run = (id) => app.commands.run(id);
</script>

{#if app.settings.get('onboard.card') !== false}
  <section class="card" data-testid="home-first-run" aria-label="First steps">
    <p>Learn on the sample video</p>
    <div class="acts">
      {#if app.commands.get('help.tour')}<Button icon="play" data-testid="home-tour" data-command="help.tour" onclick={() => run('help.tour')} tip="Make a script of the sample video, step by step">Take the tour</Button>{/if}
      <!-- paw-ys3x: a finished example (generated clip, tracked, published) copied to Videos, opened on the Track tab -->
      <Button icon="folder-open" data-testid="home-sample" data-command="help.sample" onclick={() => run('help.sample')} tip="The finished script, to look around in">Open the sample project</Button>
      <Button icon="info" data-command="help.quickStart" onclick={() => run('help.quickStart')} tip="Each step and its usual mistake">Quick start</Button>
    </div>
    <IconButton icon="close" size="sm" label="Hide this row" tip="The Help menu has all three" onclick={() => app.settings.set('onboard.card', false)} />
  </section>
{/if}

<style>
  .card { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-3) var(--space-5); padding: var(--space-4) var(--space-5); border-top: 1px solid var(--line-1); color: var(--tx-mut); }
  .acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-3); }
</style>
