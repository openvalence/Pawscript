<script>
  // The Shots row's cell in the header column (paw-168y.1), level with the shots.
  import { tooltip } from '../../ui/kit/index.js';
  let { height = 66 } = $props();
</script>

<span class="nm" style:top="{height / 2}px" {@attach tooltip('Shots between cuts, with their cameras')}>Shots</span>

<style>
  .nm { position: absolute; left: var(--space-3); transform: translateY(-50%); pointer-events: auto; font: 500 var(--fs-1)/14px var(--font);
    letter-spacing: var(--caps-track, .08em); text-transform: uppercase; color: var(--tx-mut); }
</style>
