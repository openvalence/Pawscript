<!-- GuideSheet: the guide in a dialog, where its panel cannot be reached: over the Projects page and over another dialog. And, as it is
     always there: the guide's panel comes along to the next workspace tab, since each has its own layout. -->
<script>
  import { untrack } from 'svelte';
  import Dialog from '../../ui/kit/Dialog.svelte';
  import GuidePanel from './GuidePanel.svelte';
  import { guide } from './help.svelte.js';
  let { app } = $props();
  let last = { mode: '', shows: false };
  $effect(() => {
    const mode = app.mode, shows = !!app.layout?.shows('guide');
    untrack(() => {
      const come = last.shows && !shows && mode !== last.mode;
      if (come) app.showPanel('guide');
      last = { mode, shows: shows || come };
    });
  });
</script>

{#if guide.sheet}
  <Dialog open={true} title="Guide" class="guide-sheet" onclose={() => (guide.sheet = false)} data-testid="guide-sheet"><div class="body"><GuidePanel {app} sheet /></div></Dialog>
{/if}

<style>
  .body { height: min(78vh, 860px); margin: 0 calc(-1 * var(--space-6)) calc(-1 * var(--space-6)); border-top: 1px solid var(--line-1); }
  :global(.k-dialog.guide-sheet) { --k-dialog-w: min(1040px, 94vw); }
</style>
