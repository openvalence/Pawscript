<script>
  // One card of the Projects page (paw-sazt9: ProjectPage.svelte's own markup, out of it so the grid can be a VirtualList). The same height
  // whatever is known of it: every line keeps its place, so nothing moves while the disk is read. The page gives what it knows:
  // card (its facts in card.o: library-facts.js), still (its picture's path), open (in a tab), inLib, badges ({text, tone, tip}),
  // adding (a Stash scene's download 0..1, null: not started, undefined: none); selected (in the selection), active (where the arrows are).
  import { tooltip } from '../ui/kit/tooltip.js';
  import Badge from '../ui/kit/Badge.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import ProgressBar from '../ui/kit/ProgressBar.svelte';
  import { stateLine, ago, shortDir, fmtDuration } from './home.js';
  import { paceStrip } from './card-pace.js';
  import { fmtBytes } from './pack.js';
  import { cleanList } from './details.js';
  import { STATUSES } from './project-history.js';

  // list: the same card as one row of the list view, its columns as wide as the page says (--columns)
  let { card: c, list = false, id, src = null, tip = '', open = false, inLib = false, badges = [], adding, selected = false, active = false, onmenu, ...rest } = $props();
  const o = $derived(c.o || {});
  const s = $derived(stateLine(c.summary?.axes ? c.summary : null));
  const pace = $derived(c.summary?.pace ?? (c.summary?.points === 0 ? '' : o.pace));
  const chips = $derived(cleanList([...(c.tags || []), ...(c.summary?.details?.tags || [])]));
  const folder = $derived(c.scene ? c.scene.stashPath?.replace(/\/[^/]*$/, '') : inLib ? '' : shortDir(c.path || c.video || ''));
  const dur = $derived(c.summary?.durationMs ?? c.durationMs ?? c.scene?.durationMs);
  let broken = $state(null);   // the picture that would not load
</script>

{#snippet still()}
  {#if src && src !== broken}<img {src} alt="" draggable="false" onerror={() => { broken = src; }} />{/if}
  <Icon name={c.kind === 'unsaved' || c.kind === 'video' || c.video || c.scene ? 'film' : c.kind === 'project' ? 'layers' : 'stroke'} size={list ? 14 : 22} class="ph" />
{/snippet}
<!-- paw-ikaqq: the script's speed over the video (home.js paceOf), the same scale on every card; empty: no script -->
{#snippet strip()}{#if !c.scene}<div class="pace" data-testid="card-pace" {@attach tooltip(pace ? 'Script speed over the video' : '')} {@attach paceStrip(pace)}></div>{/if}{/snippet}
{#snippet marks()}
  {#if open}<Badge tone="ok" variant="solid" {@attach tooltip('Open in a tab')}>open</Badge>{/if}
  {#if c.status}<Badge tone={c.status === 'final' ? 'ok' : 'info'} variant="solid" data-testid="card-status" {@attach tooltip('The status of its last commit')}>{STATUSES.find(([k]) => k === c.status)?.[1]}</Badge>{/if}
  {#if o.published}<Badge tone="ok" variant="solid" data-testid="card-published" {@attach tooltip('The funscripts were published as this version')}>Published v{o.published}</Badge>{/if}
  {#if c.unsaved}<Badge tone="warn" variant="solid" {@attach tooltip('This work was never saved to a project; Open restores it')}>not saved yet</Badge>
  {:else if c.autosave}<Badge tone="info" variant="solid" {@attach tooltip('Changes kept from before it closed; Open restores them')}>unsaved changes recovered</Badge>{/if}
  {#if c.plain}<Badge variant="solid" {@attach tooltip('Opening this video starts a project')}>no project yet</Badge>{/if}
  {#each badges.filter((b) => !(o.published && b.text === 'published')) as b (b.text)}<Badge tone={b.tone} variant="solid" {@attach tooltip(b.tip)}>{b.text}</Badge>{/each}
  {#if c.lib?.mediaBytes}<Badge variant="solid" data-help="library#cards/12-gb-video-copy" {@attach tooltip('Free space in the card menu removes this copy')}>{fmtBytes(c.lib.mediaBytes)} video copy</Badge>{/if}
  {#if o.missing && !c.autosave}<Badge tone="bad" variant="solid" {@attach tooltip('The project file is not at its path; use Locate')}>missing</Badge>
  {:else if o.videoMissing}<Badge tone="bad" variant="solid" {@attach tooltip('The video is not at its path')}>video missing</Badge>{/if}
{/snippet}
{#snippet tagRow(n)}{#each chips.slice(0, n) as t (t)}<span class="tag">{t}</span>{/each}{#if chips.length > n}<span class="tag n">+{chips.length - n}</span>{/if}{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (the grid around it has the focus and the keys) -->
<div {id} role="option" aria-selected={selected} aria-label={c.name} class="card" class:list class:selected class:active class:missing={o.missing && !c.autosave} class:gone={o.videoMissing} class:plain={c.plain}
  data-testid="project-card" data-key={c.key} data-path={c.path || ''} data-unsaved={c.unsaved ? '1' : ''} oncontextmenu={onmenu} {...rest}>
  {#if list}
  <div class="card-open cells" {@attach tooltip(tip)}>
    <span class="thumb">{@render still()}</span>
    <span class="nm">{c.name}</span>
    <span class="badges">{@render marks()}</span>
    <span class="creator">{c.summary?.details?.creator || ''}</span>
    <span class="dir">{folder}</span>
    <span class="len k-num">{dur ? fmtDuration(dur) : ''}</span>
    <span class="script-cell">{@render strip()}</span>
    <span class="when">{ago(c.openedAt)}</span>
    <span class="ctags" data-testid={chips.length ? 'card-tags' : undefined}>{@render tagRow(2)}</span>
  </div>
  {:else}
  <div class="card-open" {@attach tooltip(tip)}>
    <div class="thumb">
      {@render still()}
      {@render strip()}
      <div class="badges">{@render marks()}</div>
      {#if adding !== undefined}<div class="adding" data-testid="card-adding"><ProgressBar value={adding} label="Adding to the library" /></div>{/if}
      {#if dur}<span class="dur k-num">{fmtDuration(dur)}</span>{/if}
    </div>
    <div class="body">
      <span class="nm">{c.name}</span>
      <span class="meta"><span class="dir">{[!c.scene && c.summary?.details?.creator && `by ${c.summary.details.creator}`, folder].filter(Boolean).join(' · ')}</span><span class="when">{ago(c.openedAt)}</span></span>
      <span class="state">{s.join(' · ')}</span>
      <span class="last">
        {#if o.note}<span class="note-line" data-testid="card-note">{o.note}</span>{/if}
        {#if o.script}<span class="script" class:ours={o.script.kind === 'pawscript'} class:changed={o.script.kind === 'changed'} data-testid="card-script"><Icon name="stroke" size={12} /><span class="txt">{o.note ? '' : o.script.file + ': '}{o.script.label}</span></span>{/if}
      </span>
      <span class="ctags" data-testid={chips.length ? 'card-tags' : undefined}>{@render tagRow(3)}</span>
    </div>
  </div>
  {/if}
  {#if list && adding !== undefined}<div class="adding" data-testid="card-adding"><ProgressBar value={adding} label="Adding to the library" /></div>{/if}
  <IconButton icon="more" size="sm" label="Menu for {c.name}" class="more" tabindex={-1} onclick={(e) => { e.stopPropagation(); onmenu?.(e, e.currentTarget); }} />
</div>

<style>
  .card { position: relative; min-width: 0; height: 100%; box-sizing: border-box; border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg-raised); overflow: hidden; transition: border-color var(--t-quick); }
  .card:hover { border-color: var(--line-3); }
  .card.selected { border-color: var(--focus); box-shadow: 0 0 0 1px var(--focus); }
  .card.missing { opacity: .6; }
  .card.plain { border-style: dashed; }
  .card.gone .thumb img { filter: grayscale(1) brightness(.6); }
  .card-open { display: flex; flex-direction: column; width: 100%; height: 100%; text-align: left; color: var(--tx); cursor: default; user-select: none; }
  .thumb { flex: 1; min-height: 0; position: relative; display: grid; place-items: center; background: var(--bg-sunken); overflow: hidden; }
  .thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }
  .thumb :global(.ph) { color: var(--tx-ghost); }
  .pace { position: absolute; z-index: 1; inset: auto 0 0; height: 16px; background: var(--bg-sunken) 0 0 / 100% 100% no-repeat; image-rendering: pixelated; }
  .pace ~ .dur { bottom: calc(16px + var(--space-3)); }
  :global(:root[data-dither='off']) .pace { display: none; }
  :global(:root[data-dither='off']) .pace ~ .dur { bottom: var(--space-3); }
  .badges { position: absolute; z-index: 2; top: var(--space-3); left: var(--space-3); display: flex; flex-wrap: wrap; gap: var(--space-2, 4px); }
  .dur { position: absolute; z-index: 2; right: var(--space-3); bottom: var(--space-3); padding: 1px 5px; border-radius: var(--radius); background: var(--media-scrim); color: var(--on-media); font-size: var(--fs-1); }
  /* five lines, always: the page gives the height (--card-body) */
  .body { flex: none; box-sizing: border-box; height: var(--card-body); display: grid; grid-template-rows: 1.5fr 1.15fr 1.15fr 1.15fr 1.3fr; align-items: center; padding: var(--space-3) var(--space-4); min-width: 0; font-size: var(--fs-1); white-space: nowrap; }
  .body > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .nm { color: var(--tx-hi); font-size: var(--fs-3); }
  .meta, .last { display: flex; gap: var(--space-4); color: var(--tx-mut); }
  .meta .dir { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .when { flex: none; }
  .note-line { flex: 1; min-width: 0; font-style: italic; overflow: hidden; text-overflow: ellipsis; }
  .script { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .txt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .note-line + .script { flex: none; max-width: 50%; }
  .script :global(svg) { flex: none; }
  .script.ours { color: var(--ok-ink, var(--ok)); }
  .script.changed { color: var(--warn-ink, var(--warn)); }
  .ctags { display: flex; gap: 4px; }
  .tag { min-width: 0; overflow: hidden; text-overflow: ellipsis; padding: 0 6px; border-radius: var(--radius); background: rgba(var(--reality-rgb), .12); color: var(--accent-ink); }
  .tag.n { flex: none; }
  /* one row of the list: a line between rows in place of the card's edge, one line of badges */
  .list { border-width: 0 0 1px; border-radius: 0; background: none; }
  .list:hover { background: var(--bg-raised); }
  .list.selected { background: rgba(var(--reality-rgb), .14); box-shadow: inset 2px 0 0 var(--focus); border-color: var(--line-1); }
  .cells { display: grid; grid-template-columns: var(--columns); align-items: center; gap: 0 var(--space-4); padding-right: 32px; box-sizing: border-box; font-size: var(--fs-2); color: var(--tx-mut); white-space: nowrap; }
  .cells > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .cells .thumb { height: calc(100% - 4px); }
  .cells .nm { font-size: var(--fs-2); }
  .cells .badges { position: static; flex-wrap: nowrap; }
  .cells .badges > :global(*) { flex: none; }
  .cells .len { text-align: right; }
  .cells .script-cell { display: block; height: 16px; }
  .cells .pace { position: static; width: 100%; }
  .card.list :global(.more) { top: 50%; transform: translateY(-50%); }
  .card :global(.more) { position: absolute; z-index: 3; top: var(--space-3); right: var(--space-3); background: var(--media-scrim); color: var(--on-media); opacity: 0; }
  .card:hover :global(.more), .card.active :global(.more) { opacity: 1; }
  .adding { position: absolute; z-index: 3; inset: auto var(--space-3) var(--space-3) var(--space-3); padding: var(--space-2, 4px) var(--space-3); border-radius: var(--radius); background: var(--media-scrim); color: var(--on-media); }
</style>
