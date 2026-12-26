<!--
  GuidePanel: the guide (docs/guide) in its panel: a page with its pictures and films, the list of pages, a search over everything in
  it, back and forward. Wide, the list of pages stands beside the text; narrow, it takes the text's place while it is open. Where it is
  is in help.svelte.js, so F1, a link and the Help menu turn the same page.
-->
<script>
  import { tick } from 'svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import Spinner from '../../ui/kit/Spinner.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Dither from '../../ui/kit/Dither.svelte';
  import Blocks from './Blocks.svelte';
  import { loadGuide, guideNow } from './guide.js';
  import { guide, read, goTo, step, closeGuide, lastPage } from './help.svelte.js';

  let { app, sheet = false } = $props();
  const WIDE = 720;   // px: from here the list of pages stands beside the text
  let G = $state.raw(guideNow()), failed = $state(''), W = $state(0), query = $state(''), list = $state(false), pick = $state(0), body = $state(), field = $state();
  if (!G) loadGuide().then((g) => (G = g), (e) => (failed = String(e?.message || e)));
  if (!guide.at) guide.at = lastPage(app);

  const id = $derived(G?.pages.has(guide.at.split('#')[0]) ? guide.at.split('#')[0] : 'README'), page = $derived(G?.pages.get(id));
  const wide = $derived(W >= WIDE), toc = $derived(G?.toc() ?? []);
  const flat = $derived(toc.flatMap((g) => g.pages)), at = $derived(flat.findIndex((p) => p.id === id));
  const found = $derived(G && query.trim() ? G.search(query) : null);
  const go = (ref) => { query = ''; list = false; goTo(app, ref); };

  // the place itself comes to the top and lights up for a moment; without an anchor the page starts at its title. A page that was
  // read before (Back, a search left, another workspace tab) stands where it was
  $effect(() => {
    void guide.n; void page; void found; const [, anchor] = guide.at.split('#');
    if (!body || !page || found || list) return;
    const y = read.y;
    tick().then(() => {
      if (y != null) { body?.scrollTo(0, y); return; }
      const el = anchor && body?.querySelector(`[id="${CSS.escape(anchor)}"]`);
      if (!el) { body?.scrollTo(0, 0); return; }
      body.scrollTo(0, body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 16);
      el.classList.remove('here'); void el.offsetWidth; el.classList.add('here');
    });
  });
  $effect(() => { void query; pick = 0; body?.scrollTo(0, 0); });
  $effect(() => { if (list) tick().then(() => body?.querySelector('.cur')?.scrollIntoView({ block: 'center' })); });
  function key(e) {
    if (!found?.length) return;
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); pick = Math.max(0, Math.min(found.length - 1, pick + d)); tick().then(() => body?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })); }
    else if (e.key === 'Enter') { e.preventDefault(); go(found[pick].topic.id); }
    else if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); query = ''; }
  }
</script>

{#snippet pages()}
  {#each toc as g (g.title)}
    <section><h2 class="k-caps">{g.title}</h2>
      {#each g.pages as p (p.id)}<a href="#{p.id}" draggable="false" class="pg" class:cur={p.id === id} aria-current={p.id === id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(p.id); }}>{p.title}</a>{/each}
    </section>
  {/each}
{/snippet}

<div class="gp" bind:clientWidth={W} data-testid="guide" data-page={id}>
  <div class="bar">
    <IconButton icon="arrow-left" size="sm" label="Back" disabled={!guide.back.length} onclick={() => step(app, -1)} data-testid="guide-back" />
    <IconButton icon="arrow-right" size="sm" label="Forward" disabled={!guide.fwd.length} onclick={() => step(app, 1)} data-testid="guide-forward" />
    {#if !wide}<IconButton icon="list" size="sm" label="Pages" pressed={list} onclick={() => { list = !list; query = ''; }} data-testid="guide-pages" />{/if}
    <span class="find" bind:this={field}><TextField size="sm" full icon="search" clearable bind:value={query} placeholder="Search the guide" onkeydown={key} data-testid="guide-search" /></span>
    {#if !sheet}<IconButton icon="maximize" size="sm" label="Read it large" onclick={() => (guide.sheet = true)} data-testid="guide-large" />{/if}
    {#if !sheet}<IconButton icon="close" size="sm" label="Close the guide" tip="Close the guide; F1 or the Help menu opens it" onclick={() => closeGuide(app)} data-testid="guide-close" />{/if}
  </div>
  <div class="main">
    {#if wide && page}<nav class="side k-scroll" aria-label="Pages">{@render pages()}</nav>{/if}
    <div class="body k-scroll" bind:this={body} onscroll={() => { if (page && !found && !list) read.y = body.scrollTop; }}>
      {#if failed}<EmptyState icon="warning" title="The guide could not be read" description={failed} />
      {:else if !page}<div class="wait"><Spinner /></div>
      {:else if found}
        <div class="hits" role="listbox" aria-label="Results">
          {#each found as f, i (f.topic.id)}
            <a href="#{f.topic.id}" draggable="false" class="hit" class:on={i === pick} role="option" aria-selected={i === pick} onclick={(e) => { e.preventDefault(); go(f.topic.id); }} onpointerenter={() => (pick = i)}>
              <span class="nm">{f.topic.names.join(', ')}</span><span class="pn">{f.page}</span><span class="tx">{f.text}</span></a>
          {:else}<EmptyState icon="search" title="Nothing found" description="Try one word of it" />{/each}
        </div>
      {:else if list && !wide}<nav class="over" aria-label="Pages">{@render pages()}</nav>
      {:else}
        {#key id}
          <article>
            <div class="top" aria-hidden="true"><Dither v={0.5} cov={(px, py, w, h, v) => v * Math.max(0, px / w - 0.5) * 1.6 * (1 - py / h)} ink="var(--cell-sel)" settle={0} /></div>
            <Blocks blocks={page.blocks} ids onlink={go} onout={(u) => app.backend.openUrl?.(u)} />
            <nav class="next" aria-label="Previous and next page">
              {#if flat[at - 1]}<a href="#{flat[at - 1].id}" draggable="false" onclick={(e) => { e.preventDefault(); go(flat[at - 1].id); }}><Icon name="arrow-left" size={12} />{flat[at - 1].title}</a>{/if}
              <span class="grow"></span>
              {#if at >= 0 && flat[at + 1]}<a href="#{flat[at + 1].id}" draggable="false" onclick={(e) => { e.preventDefault(); go(flat[at + 1].id); }}>{flat[at + 1].title}<Icon name="arrow-right" size={12} /></a>{/if}
            </nav>
          </article>
        {/key}
      {/if}
    </div>
  </div>
</div>

<style>
  .gp { display: flex; flex-direction: column; height: 100%; min-height: 0; font: 14px / 1.6 var(--font); }
  .bar { flex: none; display: flex; align-items: center; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line-1); background: var(--bg-raised); }
  .find { flex: 1; min-width: 0; display: flex; padding: 0 var(--space-2); }
  .main { flex: 1; min-height: 0; display: flex; }
  .side { flex: 0 0 220px; padding: var(--space-5) 0; border-right: 1px solid var(--line-1); }
  .body { flex: 1; min-width: 0; }
  article { position: relative; max-width: 74ch; padding: var(--space-6) var(--space-6) var(--space-8); margin: 0 auto; }
  .top { position: absolute; inset: 0 0 auto; height: 64px; pointer-events: none; }
  article > :global(.bl) { position: relative; }
  section { padding-bottom: var(--space-5); }
  section h2 { margin: 0; padding: 0 var(--space-5) var(--space-2); }
  .gp a { text-decoration: none; }
  .pg { display: block; padding: 3px var(--space-5); text-align: left; font: var(--fs-3) / 1.4 var(--font); color: var(--tx); border-left: 2px solid transparent; }
  .pg:hover { background: var(--bg-hover); color: var(--tx-hi); }
  .pg.cur { color: var(--accent-ink); border-left-color: var(--accent); background: var(--sel-bg); }
  .over { padding: var(--space-5) 0; }
  .hits { padding: var(--space-3) 0; }
  .hit { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 var(--space-4); padding: var(--space-3) var(--space-5); text-align: left; border-left: 2px solid transparent; }
  .hit.on { background: var(--sel-bg); border-left-color: var(--accent); }
  .nm { color: var(--tx-hi); }
  .pn { color: var(--tx-mut); font-size: var(--fs-2); }
  .tx { grid-column: 1 / -1; color: var(--tx-mut); font-size: var(--fs-2); line-height: 1.45; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .next { display: flex; gap: var(--space-5); margin-top: var(--space-8); padding-top: var(--space-5); border-top: 1px solid var(--line-1); }
  .next a { display: inline-flex; align-items: center; gap: var(--space-3); color: var(--accent-ink); font-size: var(--fs-3); text-align: left; }
  .next a:hover { text-decoration: underline; text-underline-offset: 3px; }
  .grow { flex: 1; }
  .wait { display: grid; place-items: center; height: 100%; }
  .pg:focus-visible, .hit:focus-visible, .next a:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: -2px; }
</style>
