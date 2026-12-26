<script>
  // The guided tour's panel and the outline round the control it speaks about (tour.svelte.js does the rest). It floats over the right
  // dock at a fixed place and size, so nothing under it moves and its own buttons stay where they are; its head can be dragged. It
  // takes no focus and no key. On the Projects page it is one line that leads back.
  import { untrack } from 'svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import ProgressBar from '../../../ui/kit/ProgressBar.svelte';
  import Keys from '../../palette/Keys.svelte';
  import { DISCORD_URL } from '../../../app/release.js';
  import { scriptOf } from '../../../lib/script-of.js';
  import { fmtDuration } from '../../../lib/time-format.js';
  import { numbersOf } from '../../timeline/inspect-facts.js';
  import { tour, tourOn, tick, hold, go, skip, show, stepNow, listNow, leaveTour, resumeTour, reopen, does, helpId, onPaintFrame, PARTS, TRACKS } from './tour.svelte.js';
  import { wordsOf } from './steps.js';

  let { app } = $props();
  untrack(() => resumeTour(app));
  const on = $derived(tourOn(app) && !app.tabs.home), end = $derived(tour.id === 'end');
  const waits = $derived(!!tour.path && app.tabs.home && !end);
  const step = $derived((tour.id, stepNow())), s = $derived(tour.s);
  const list = $derived((tour.s, listNow())), n = $derived(step ? list.indexOf(step) + 1 : list.length);
  const words = (x) => wordsOf(typeof x === 'function' ? x(s) : x);
  const isDone = $derived(!!step && !!s && step.done(s));
  const guide = $derived(['help.guide', 'help.quickStart'].find((id) => app.commands.get(id)));
  const keysOf = (id) => app.commands.keysFor(id === 'palette.help' ? helpId(app) : id)[0];

  // ---- the outline: where the step's target is now, looked up as often as the facts are (a canvas, a scrolled list and a dragged border say nothing) ----
  let box = $state.raw(null), aside = $state(8);   // aside: from the right edge; the guide in the right dock (F1 twice, or Guide on the last card) stays free to read
  const besideGuide = () => { const g = document.querySelector('[data-panel="guide"]')?.getBoundingClientRect(); return g?.width && g.right > innerWidth - 328 ? Math.max(8, Math.min(innerWidth - 328, innerWidth - g.left + 8)) : 8; };
  const union = (l) => { const x = Math.min(...l.map((r) => r.left)), y = Math.min(...l.map((r) => r.top)); return { x, y, w: Math.max(...l.map((r) => r.right)) - x, h: Math.max(...l.map((r) => r.bottom)) - y }; };
  function place(t) {
    if (PARTS[t]) {   // a part on the video: the bounds of its brush strokes
      if (!onPaintFrame(app)) return null;
      const v = document.querySelector('[data-testid="video-stage"] video')?.getBoundingClientRect(), g = PARTS[t], m = app.doc.media;
      if (!v?.width) return null;
      const k = Math.min(v.width / m.width, v.height / m.height), w = m.width * k, h = m.height * k, X = v.x + (v.width - w) / 2, Y = v.y + (v.height - h) / 2, p = g.strokes.flat();
      const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), r = g.radius * h;
      const x = Math.max(X, X + Math.min(...xs) * w - r), y = Math.max(Y, Y + Math.min(...ys) * h - r);
      return { x, y, w: Math.min(X + w, X + Math.max(...xs) * w + r) - x, h: Math.min(Y + h, Y + Math.max(...ys) * h + r) - y };
    }
    if (t === 'lane' || t === 'shot') {   // the stroke lane, or the part of it over the shot at the playhead
      const c = document.querySelector('[aria-label^="stroke lane:"]')?.getBoundingClientRect();
      if (!c?.width) return null;
      const now = app.player.playheadMs, q = t === 'shot' && app.doc.shots.find((x) => x.start_ms <= now && x.end_ms > now), X = (at) => c.left + Math.min(1, Math.max(0, (at - app.view.start) / app.view.span)) * c.width;
      return q ? { x: X(q.start_ms), y: c.top, w: X(q.end_ms) - X(q.start_ms), h: c.height } : union([c]);
    }
    const el = [...document.querySelectorAll(t)].filter((e) => e.checkVisibility?.({ visibilityProperty: true }) !== false && !e.closest('[inert]')), r = el.map((e) => e.getBoundingClientRect()).find((e) => e.width && e.height);
    return r && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  }
  // in the top layer, shown anew at each move: over a popover that opened meanwhile (the control may be in it)
  const onTop = (_at) => (el) => { el.showPopover(); return () => el.isConnected && el.hidePopover(); };   // eslint-disable-line no-unused-vars
  const target = $derived(typeof step?.target === 'function' ? s && step.target(s) : step?.target);
  $effect(() => {
    if (!on) { box = null; return; }
    const beat = () => {
      tick(app);
      const b = target && (!step.tab || step.tab === app.mode) ? place(target) : null;
      if (JSON.stringify(b) !== JSON.stringify(untrack(() => box))) box = b;
      aside = besideGuide();
    };
    const t = setInterval(beat, 200);
    untrack(beat);
    addEventListener('resize', beat);
    return () => { clearInterval(t); removeEventListener('resize', beat); hold(app, null); };   // the step is over, or another tab shows
  });

  // ---- the head drags the panel (for this window; it never leaves the screen) ----
  let panel = $state(), drag = null;
  const down = (e) => { if (e.button || e.target.closest('button')) return; const r = panel.getBoundingClientRect(); drag = [e.clientX - r.x, e.clientY - r.y]; e.currentTarget.setPointerCapture(e.pointerId); };
  const moved = (e) => { if (drag) { const r = panel.getBoundingClientRect(); tour.pos = [Math.max(0, Math.min(innerWidth - r.width, e.clientX - drag[0])), Math.max(0, Math.min(innerHeight - r.height, e.clientY - drag[1]))]; } };
  const nums = $derived(end && on ? numbersOf(scriptOf(app, 'stroke'), 0, app.durationMs) : null);
  const took = $derived(tour.took > 0 && tour.took < 3600000 ? [Math.floor(tour.took / 60000), Math.floor((tour.took % 60000) / 1000)].map((v, i) => (v || i ? `${v}\u00a0${i ? 's' : 'min'}` : '')).filter(Boolean).join(' ') : '');
  const keep = (e) => e.preventDefault();   // a press on the panel leaves the focus where it is
</script>

{#snippet text(parts)}{#each parts as p, i (i)}{#if p.id}{@const k = keysOf(p.id)}{#if k}<Keys keys={k} />{:else}<b>{app.commands.get(p.id)?.title}</b>{/if}{:else if p.b}<b>{p.b}</b>{:else if p.code}<kbd>{p.code}</kbd>{:else}{p.t}{/if}{/each}{/snippet}

{#if on && box}
  <div class="ring" popover="manual" {@attach onTop(box)} aria-hidden="true" data-testid="tour-ring" style:left="{box.x - 4}px" style:top="{box.y - 4}px" style:width="{box.w + 8}px" style:height="{box.h + 8}px"></div>
{/if}

{#if on || waits}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section class="tour" class:small={waits} bind:this={panel} aria-label="Guided tour" data-testid="tour" data-toast-beside data-step={tour.id} onmousedown={keep}
    style:left={tour.pos ? `min(${tour.pos[0]}px, 100vw - 320px)` : undefined} style:top={tour.pos ? `min(${tour.pos[1]}px, 100vh - 120px)` : undefined} style:right={tour.pos ? 'auto' : on ? `${aside}px` : undefined}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header onpointerdown={down} onpointermove={moved} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)}>
      <span class="k-caps">Guided tour</span>
      {#if !waits && !end}<span class="k-hint n" data-testid="tour-count">Step {n} of {list.length}</span>{/if}
      <IconButton size="sm" icon="close" label="Leave the tour" tip={end ? undefined : 'Help > Take the tour continues from this step'} data-testid="tour-leave" onclick={() => leaveTour(app)} />
    </header>
    {#if waits}
      <p>{app.tabs.isOpen(tour.path) ? 'The tour is paused in its tab.' : 'The project of the tour is closed. It is saved.'}</p>
      <footer><Button size="sm" variant="primary" data-testid="tour-reopen" onclick={() => reopen(app)}>{app.tabs.isOpen(tour.path) ? 'Back to the tour' : 'Open it again'}</Button></footer>
    {:else if end}
      <div class="body" aria-live="polite">
        <h3>{s?.published ? 'Script published' : 'End of the tour'}</h3>
        <p class="say">{app.doc.shots.length} shots, {nums?.strokes ?? 0} strokes, {fmtDuration(app.durationMs)} of video{took ? `. It took ${took}` : ''}.</p>
        <p class="why">{#if s?.published}The .funscript is beside the video, and a player can open it.{:else}The script is not published yet. {@render text(wordsOf('{file.publish} writes it beside the video.'))}{/if} The steps are the same for any other video.</p>
      </div>
      <footer class="doors">
        <Button size="sm" variant="primary" icon="folder-open" data-command="file.open" onclick={() => { leaveTour(app); app.commands.run('file.open'); }}>Open a video…</Button>
        <Button size="sm" icon="info" data-command={guide} onclick={() => app.commands.run(guide)}>Guide</Button>
        <Button size="sm" icon="external" tip="Questions, bugs and ideas" onclick={() => app.backend.openUrl?.(DISCORD_URL)}>Discord</Button>
      </footer>
    {:else if step && s}
      <ol class="dots" aria-hidden="true">{#each list as x, i (x.id)}<li class:past={i < n - 1} class:now={i === n - 1}></li>{/each}</ol>
      <div class="body" aria-live="polite">
        <h3>{typeof step.title === 'function' ? step.title(s) : step.title}</h3>
        <p class="say">{@render text(words(step.say))}</p>
        {#if s.error && !s.busy}<p class="why bad" data-testid="tour-error">{s.error}. Try again, or press Skip this step to continue without it.</p>
        {:else if s.busy && tour.todo.includes(step.id)}<p class="why" data-testid="tour-waits">The tour runs this step and continues when the tracker is finished. Press Skip this step again to continue now.</p>
        {:else}<p class="why">{@render text(words(step.why))}</p>{/if}
      </div>
      <!-- one line, always there: what the tracker does, or that the step is done -->
      <p class="state" role="status">
        {#if s.busy}<ProgressBar value={s.frac || null} /><span>{s.label}</span>
        {:else if isDone}<span class="ok">Done</span>
        {:else if s.gpu === null && TRACKS.has(step.id)}<span>The tracker is loading</span>{/if}
      </p>
      <footer>
        <Button size="sm" disabled={n < 2} onclick={() => go(app, -1)} data-testid="tour-back">Back</Button>
        <span class="grow"></span>
        {#if target && !box && !s.busy}<Button size="sm" onclick={() => show(app)} data-testid="tour-show">Show it</Button>{/if}
        {#if isDone}<Button size="sm" variant="primary" onclick={() => go(app, 1)} data-testid="tour-next">Next</Button>
        {:else}<Button size="sm" tip={does(step.id) ? 'The tour runs this step itself' : undefined} onclick={() => skip(app)} data-testid="tour-skip">Skip this step</Button>{/if}
      </footer>
    {/if}
  </section>
{/if}

<style>
  .tour { position: fixed; z-index: 40; top: 88px; right: 8px; width: 320px; box-sizing: border-box; display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-3) var(--space-5) var(--space-5);
    border: 1px solid var(--line-3); border-radius: var(--radius); background: var(--bg-card); color: var(--tx); box-shadow: var(--shadow-3); font-size: var(--fs-2); line-height: 1.5; }
  header { display: flex; align-items: center; gap: var(--space-4); margin-right: calc(-1 * var(--space-4)); cursor: grab; touch-action: none; }
  header > .k-caps:first-child { flex: 1; }
  .dots { display: flex; gap: 3px; margin: 0; padding: 0; list-style: none; }
  .dots li { flex: 1; height: 3px; background: var(--line-2); }
  .dots .past { background: var(--reality); }
  .dots .now { background: var(--highlight); }
  .body { height: 160px; overflow-y: auto; }   /* the longest step fits: the buttons under it never move */
  h3 { margin: 0 0 var(--space-3); color: var(--tx-hi); font-size: var(--fs-4); font-weight: 500; line-height: 1.3; }
  p { margin: 0; }
  .say { color: var(--tx-hi); font-size: var(--fs-3); line-height: 1.55; }
  .why { margin-top: var(--space-4); }
  b { color: var(--tx-hi); font-weight: 500; }
  kbd { font: 500 var(--fs-1) / 1 var(--mono); padding: 2px 4px; border: 1px solid var(--line-2); border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx-hi); }
  .state { display: flex; align-items: center; gap: var(--space-4); height: 18px; color: var(--tx-mut); white-space: nowrap; }
  .state :global(.k-progress) { flex: 1; min-width: 60px; }
  .ok { color: var(--ok-ink); }
  .bad { color: var(--bad-ink); }
  footer { display: flex; align-items: center; gap: var(--space-3); }
  .grow { flex: 1; }
  .ring { position: fixed; inset: auto; margin: 0; padding: 0; background: none; box-sizing: border-box; pointer-events: none; border: 2px solid var(--highlight); border-radius: var(--radius); box-shadow: 0 0 0 4px color-mix(in srgb, var(--highlight) 22%, transparent); animation: breathe 2.4s ease-in-out infinite; }
  @keyframes breathe { 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--highlight) 10%, transparent); } }
  @media (prefers-reduced-motion: reduce) { .ring { animation: none; } }
</style>
