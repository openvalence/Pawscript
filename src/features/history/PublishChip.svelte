<!-- The status bar's published state (paw-up1r stage 2): "v3 published · 14 edits since", quiet, a state not a nag. A click
     opens the project history. -->
<script>
  import StatusItem from '../../ui/kit/StatusItem.svelte';
  import { publishState, publishTip } from './publish-state.js';
  let { app } = $props();
  const s = $derived(app.tabs?.home ? null : publishState(app));
  const tip = $derived(publishTip(s));
</script>

{#if s}
  <StatusItem icon="upload" tone="neutral" {tip} data-testid="status-published" data-version={s.version} data-edits={s.edits}
    data-command="file.history" onclick={() => app.commands.run('file.history')}><span class="k-num">{s.text}</span></StatusItem>
{/if}
