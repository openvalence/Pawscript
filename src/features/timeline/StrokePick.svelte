<!-- Which strokes a modifier plays on (its `only`), as direct controls: the way in or out, every Nth, big or small, a share at random; and his own
     strokes under it, the picked ones lit: a click on a stroke makes it the first one. put(fn) previews, done() is the undo step (FxEditor.svelte). -->
<script>
  import { SegmentedControl, IconButton } from '../../ui/kit/index.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { onlyOf, withOnly, chosenIn, canOnlyDir } from '../../lib/fx.js';
  import { lowerBound, posAt } from '../../lib/core/script.js';
  import { lineAt } from '../lanes/device-lines.svelte.js';
  import { ordinal, strokesOf } from './card.js';
  import FineRange from './FineRange.svelte';

  let { app, e, cur, color, put, done, cancel } = $props();
  const o = $derived(onlyOf(e) ?? {}), H = 40;
  const set = (patch) => put((x) => withOnly(x, { ...(onlyOf(x) ?? {}), ...patch }));
  const once = (patch) => { set(patch); done(); };
  let w = $state(0);
  // his strokes: the first 32 under it (enough to see any pattern), lit where it plays
  const S = $derived(strokesOf(e, cur)), a = $derived(S.length ? Math.max(e.t0, S[0].t0) : e.t0), b = $derived(S.length ? Math.min(e.t1, S.at(-1).t1) : e.t1);
  const X = (t) => ((t - a) / Math.max(1, b - a)) * w, Y = (p) => 4 + (1 - p / 100) * (H - 8);
  // the lines between the points as the lanes draw them: on a curve a vertex every 2 px as well
  const at = $derived(lineAt(app));
  const line = (t0, t1) => {
    const ts = [t0, ...cur.slice(lowerBound(cur, t0 + 1e-6), lowerBound(cur, t1)).map((q) => q.at), t1], step = at === posAt || !w ? Infinity : (2 * Math.max(1, b - a)) / w;
    return ts.flatMap((t, i) => { const out = [t]; for (let u = t + step; u < ts[i + 1]; u += step) out.push(u); return out; }).map((t) => [t, at(cur, t)]).map(([t, p]) => `${X(t).toFixed(1)},${Y(p).toFixed(1)}`).join(' ');
  };
  const lit = $derived(S.length ? chosenIn(e, cur).map(([p, q]) => [Math.max(a, p), Math.min(b, q)]).filter(([p, q]) => q > p) : []);
  let hot = $state(-1);
  const strokeAt = (ev) => { const r = ev.currentTarget.getBoundingClientRect(), t = a + ((ev.clientX - r.left) / r.width) * (b - a); return S.findIndex((s) => t < s.t1); };
  /** Stroke i first: it counts from there (every stroke picked: every 2nd from it). */
  const first = (i) => { if (S[i]) { const every = o.every ?? 2; once({ every, first: ((S[i].k % every) + every) % every }); } };
  const step = (k) => { if (o.every) once({ first: (o.first + k + o.every) % o.every }); };
</script>

<div class="line">
  {#if canOnlyDir(e)}<SegmentedControl size="sm" label="Way of the stroke" value={o.dir ?? 'all'} onchange={(v) => once({ dir: v === 'all' ? null : v })}
    options={[{ value: 'all', label: 'Both ways', tip: 'Play on the way in and the way out' }, { value: 'in', label: 'In', tip: 'Play while the stroke goes in' }, { value: 'out', label: 'Out', tip: 'Play while the stroke comes out' }]} />{/if}
  <SegmentedControl size="sm" label="Size of the stroke" value={o.size ?? 'all'} onchange={(v) => once({ size: v === 'all' ? null : v })}
    options={[{ value: 'all', label: 'Any size', tip: 'Play on long and short strokes' }, { value: 'big', label: 'Big', tip: 'Play on the longer strokes only' }, { value: 'small', label: 'Small', tip: 'Play on the shorter strokes only' }]} />
</div>
<div class="set"><span>Every</span><FineRange value={o.every ?? 1} min={1} max={16} step={1} dflt={1} label="Every how many strokes" tip="One stroke of how many" fmt={(v) => (v < 2 ? 'stroke' : ordinal(v))} testid="only-every"
  oninput={(v) => set({ every: v < 2 ? null : v, first: Math.min(o.first ?? 0, v - 1) })} oncommit={done} oncancel={cancel} /><span class="end"></span></div>
<div class="set"><span>At random</span><FineRange value={o.chance ?? 1} min={0} max={1} step={0.01} dflt={1} scale={100} unit="%" label="Share of the strokes at random" tip="Share of the strokes, drawn at random" testid="only-chance"
  oninput={(v) => set({ chance: v >= 1 ? null : v, seed: o.seed ?? 1 })} oncommit={done} oncancel={cancel} /><IconButton size="sm" icon="shuffle" label="Draw others" tip={o.chance == null ? 'Set a share at random first' : 'Draw other strokes, as many'} disabled={o.chance == null} onclick={() => once({ seed: (o.seed ?? 1) + 1 })} /></div>
{#if S.length}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="strip" bind:clientWidth={w} style:--c={color} role="slider" tabindex="0" aria-label="The first stroke" aria-valuemin={1} aria-valuemax={o.every ?? 1} aria-valuenow={(o.first ?? 0) + 1} aria-valuetext="{lit.length} stretches picked" data-testid="only-strip"
    onpointermove={(ev) => (hot = strokeAt(ev))} onpointerleave={() => (hot = -1)} onclick={(ev) => first(strokeAt(ev))} {@attach tooltip('Click a stroke to make it the first')} {@attach editorItem(() => ({ nudge: (dx, dy) => step(dx || dy) }))}>
    {#if w}<svg width={w} height={H} aria-hidden="true">
      {#if S[hot]}<rect x={X(Math.max(a, S[hot].t0))} width={Math.max(2, X(Math.min(b, S[hot].t1)) - X(Math.max(a, S[hot].t0)))} y="0" height={H} class="hot" />{/if}
      <polyline points={line(a, b)} class="all" />{#each lit as [p, q] (p)}<polyline points={line(p, q)} class="lit" />{/each}
    </svg>{/if}
  </div>
{:else}<p class="none">No strokes under it</p>{/if}

<style>
  .line { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2); }
  .set { display: flex; align-items: center; gap: var(--space-1); font-size: var(--fs-1); color: var(--tx-mut); }
  .set > span:first-child { flex: none; width: 62px; }
  .end { flex: none; width: 24px; }
  .strip { position: relative; height: 40px; background: var(--bg-sunken); border: var(--bw) solid var(--line-1); border-radius: var(--radius); cursor: pointer; outline: none; overflow: hidden; }
  .strip:focus-visible { border-color: var(--focus); }
  svg { position: absolute; inset: 0; }
  polyline { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .all { stroke: var(--tx-ghost); stroke-width: 1; }
  .lit { stroke: var(--c); stroke-width: 2; }
  .hot { fill: var(--tx-hi); fill-opacity: .08; }
  .none { margin: 0; font-size: var(--fs-1); color: var(--tx-mut); }
</style>
