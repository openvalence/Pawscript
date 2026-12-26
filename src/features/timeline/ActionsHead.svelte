<script>
  // The Actions row's header cell (Task 3.4): the expand / collapse toggle (setting timeline.actionsExpanded) beside the row name.
  // Collapsed: a chip per hidden kind ("Modifiers 3 hidden", a click shows it). Expanded: each thin lane's name level with it,
  // or its chip when that kind is hidden (the canvas draws the lane's stub).
  import { Button, Chip, tooltip } from '../../ui/kit/index.js';
  import { timelineOf } from './state.svelte.js';
  import { hiddenOf, setHidden, kindCount, HIDEABLE } from './kinds-hidden.js';
  import { railLanes, railDepth } from './action-rail.js';

  let { app, height } = $props();
  const NAME = { secondary: 'Secondary', modifiers: 'Modifiers', moments: 'Moments' };
  const NAME_TIP = { secondary: 'Actions that blend into or override the base', modifiers: 'What shapes the strokes, in the order it plays', moments: 'Spurts and other one-frame marks' };
  const HELP = { secondary: 'timeline#secondary-actions', modifiers: 'timeline#modifiers-and-moments', moments: 'actions-list#moments' };   // F1
  const showTip = (k) => `Show the ${k === 'base' ? 'Actions' : NAME[k]} lane`;
  const expanded = $derived(!!app.settings.get('timeline.actionsExpanded'));
  const hidden = $derived(hiddenOf(app));
  const lanes = $derived(railLanes(timelineOf(app), expanded, hidden, expanded ? railDepth(app.doc.timeline) : 1, height).slice(1).filter((l) => l.h));   // the first is the row name's; an empty lane in a low timeline has no room
  const chips = $derived(expanded ? [] : ['base', 'secondary', 'modifiers', 'moments'].filter((k) => hidden.has(k)).map((k) => ({ k, count: kindCount(timelineOf(app), k) })));
  const toggle = () => app.settings.set('timeline.actionsExpanded', !expanded);
</script>

<div class="head">
  <span class="tog"><Button size="sm" variant="ghost" icon={expanded ? 'chevron-down' : 'chevron-right'} pressed={expanded}
    tip={expanded ? 'Collapse the actions into one row' : 'Expand the actions, a lane per kind'}
    aria-label={expanded ? 'Collapse the actions' : 'Expand the actions'} onclick={toggle} /></span>
  {#if chips.length}
    <div class="chips">{#each chips as c (c.k)}<Chip onclick={() => setHidden(app, [c.k], false)} {@attach tooltip(showTip(c.k))}>{HIDEABLE[c.k]} {c.count} hidden</Chip>{/each}</div>
  {/if}
  {#each lanes as l (l.kind)}
    <div class="lane" style:top="{l.y + l.h / 2}px">
      {#if l.stub}<Chip onclick={() => setHidden(app, [l.kind], false)} {@attach tooltip(showTip(l.kind))}>{l.stub.label} {l.stub.count} hidden</Chip>{:else}<span class="nm" data-help={HELP[l.kind]} {@attach tooltip(NAME_TIP[l.kind])}>{NAME[l.kind]}</span>{/if}
    </div>
  {/each}
</div>

<style>
  /* --ctl-h-sm: the toggle and the chips at a 16 px stub's height (as KindStub) */
  .head { position: absolute; inset: 0; pointer-events: none; --ctl-h-sm: 14px; }
  .head :global(.k-button), .head :global(.k-chip) { pointer-events: auto; }
  .tog { position: absolute; top: 1px; right: 24px; }
  .chips { position: absolute; top: 18px; left: var(--space-3); right: var(--space-2); bottom: 2px; display: flex; flex-wrap: wrap; gap: 2px; overflow: hidden; }
  .lane { position: absolute; left: var(--space-3); right: var(--space-2); transform: translateY(-50%); display: flex; overflow: hidden; }
  .nm { pointer-events: auto; font: 500 var(--fs-1)/14px var(--font); letter-spacing: var(--caps-track, .08em); text-transform: uppercase; color: var(--tx-mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
