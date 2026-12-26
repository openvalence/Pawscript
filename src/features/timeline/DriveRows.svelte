<!-- What drives a modifier: what times it and places its pulses (its slots, mod-menu.js), then one block per number that follows something: the number,
     its source (a click: the picker, a row plays while hovered), the from..to that scales the set value, and the source over the span as it reads
     now, or why it plays flat. put(fn) previews, done() is the undo step (FxEditor.svelte). -->
<script>
  import { Button, IconButton } from '../../ui/kit/index.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { FX_KINDS, fxParams, drivable, driveOf, withDrive } from '../../lib/fx.js';
  import { followOf, FOLLOW_LO, FOLLOW_HI, FOLLOW_MAX } from '../../lib/fx-follow.js';
  import { slotInfo, driveItems, sourceItems, canDrive } from './mod-menu.js';
  import { followLabel, followWhy, partMotionOf } from './strength-follow.js';
  import { unitOf } from './fx-edit.js';
  import { scaleWords } from './card.js';
  import FineRange from './FineRange.svelte';

  let { app, e, cur, slots, open, put, done, cancel, weaker = false } = $props();
  const p = $derived(fxParams(e)), D = $derived(driveOf(e)), N = $derived(canDrive(e) ? drivable(e.kind).filter((d) => D[d.key]) : []), H = 26;
  const say = (d) => (v) => { const u = unitOf(d.unit); return `${+(v * u.scale).toFixed(2)}${u.unit ? ` ${u.unit}` : ''}`; };
  const range = (key, [lo, hi]) => put((x) => { const { old: _, ...d } = driveOf(x)[key] ?? {}; return d.src ? withDrive(x, key, { ...d, lo, hi }) : x; });   // eslint-disable-line no-unused-vars
  /** The multiplier over the span, 0..max as a line; '' = it plays flat (followWhy says why). */
  function trace(key) {
    const t0 = Math.max(Math.round(e.t0), cur[0]?.at ?? 0), t1 = Math.min(Math.round(e.t1), cur.at(-1)?.at ?? 0);
    const f = t1 > t0 ? followOf(e, p, FX_KINDS[e.kind], cur, t0, t1, partMotionOf(app) ?? {}, key) : null, top = Math.max(2, D[key].lo, D[key].hi);
    return f?.at ? { top, pts: Array.from({ length: 121 }, (_, k) => `${((k / 120) * 100).toFixed(2)},${(2 + (1 - f.at(t0 + ((t1 - t0) * k) / 120) / top) * (H - 4)).toFixed(2)}`).join(' ') } : null;
  }
</script>

{#each slots as s (s)}{@const d = slotInfo(app, e, s)}
  <div class="row"><span class="l">{d.label}</span><Button size="sm" variant="ghost" class="src" data-slot={s} tip={d.tip} onclick={(ev) => open(ev.currentTarget, driveItems(app, e, s), d.label)}><span class="cutoff">{d.word}</span> ▾</Button>
    {#if d.invert}<IconButton size="sm" icon="flip" label="Invert" pressed={d.invert.checked} disabled={d.invert.disabled} tip={d.invert.tip} data-testid="pulse-invert" onclick={d.invert.run} />{/if}</div>
  {#if d.say}<p class="say" data-say={s}>{d.say}</p>{/if}
{/each}
{#each N as d (d.key)}{@const R = D[d.key]}{@const T = trace(d.key)}{@const stays = p[d.key] == null || p[d.key] === d.zero}
  <div class="num" data-drive={d.key}>
    <div class="row"><span class="l">{d.label}</span><Button size="sm" variant="ghost" class="src" data-slot={d.main ? 'strength' : d.key} tip="Pick what it follows" onclick={(ev) => open(ev.currentTarget, sourceItems(app, e, d.key), d.label)}><span class="cutoff">{followLabel(R.src, app)}</span> ▾</Button>
      {#if R.src === 'random'}<IconButton size="sm" icon="shuffle" label="Draw others" onclick={() => { put((x) => { const { old: _, ...q } = driveOf(x)[d.key]; return withDrive(x, d.key, { ...q, seed: (q.seed ?? 1) + 1 }); }); done(); }} />{/if}
      <IconButton size="sm" icon="flip" label="Invert" pressed={R.lo > R.hi} disabled={R.lo === R.hi} tip="Strongest where it was weakest" data-testid="drive-invert" onclick={() => { range(d.key, [R.hi, R.lo]); done(); }} />
      <IconButton size="sm" icon="close" label="Stop following" tip="Play the set value everywhere" onclick={() => { put((x) => withDrive(x, d.key, null)); done(); }} /></div>
    <FineRange value={[R.lo, R.hi]} min={0} max={FOLLOW_MAX} step={0.05} dflt={[FOLLOW_LO, FOLLOW_HI]} label="{d.label}, times the set value" ends={['At the weakest', 'At the strongest']} tip="Weakest to strongest; cross them to turn it around" fmt={(v) => `×${v.toFixed(2)}`}
      testid="drive-range" oninput={(v) => range(d.key, v)} oncommit={done} oncancel={cancel} />
    {#if T && !stays}
      <svg viewBox="0 0 100 {H}" preserveAspectRatio="none" class="trace" aria-hidden="true"><line x1="0" x2="100" y1={2 + (1 - 1 / T.top) * (H - 4)} y2={2 + (1 - 1 / T.top) * (H - 4)} /><polyline points={T.pts} /></svg>
      <p class="say">{scaleWords(d, R, p[d.key], say(d))}</p>
    {:else}<p class="say why">{stays ? (p[d.key] == null ? 'It is as tracked: set a value to scale it' : `The set value is ${say(d)(d.zero)}, so there is nothing to scale`) : followWhy(app, e, cur, d.key) || 'It plays flat here'}</p>{/if}
  </div>
{/each}
{#if weaker}
  <div class="row wide"><span class="l" {@attach tooltip('How much smaller strokes lose of the amount')}>Weaker on small strokes</span><FineRange value={p.follow ?? 0} min={0} max={1} step={0.01} dflt={0} scale={100} unit="%" label="Weaker on small strokes" tip="How much smaller strokes lose of the amount" testid="fx-weaker"
    oninput={(v) => put((x) => ({ ...x, params: { ...x.params, follow: v } }))} oncommit={done} oncancel={cancel} /></div>
{/if}
{#if !slots.length && !N.length && !weaker}<p class="say">Every number plays as set. + lets one follow something</p>{/if}

<style>
  .row { display: flex; align-items: center; gap: var(--space-1); min-height: 24px; }
  .l { flex: none; max-width: 60%; font-size: var(--fs-1); color: var(--tx-val); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wide .l { flex: none; }
  .row :global(.src) { min-width: 0; flex: 1 1 0; justify-content: flex-end; }   /* the same width whatever it says: its menu hangs from it and stays put while a row previews */
  .row :global(.src .k-button-label) { display: flex; min-width: 0; gap: 4px; }
  .cutoff { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .num { display: flex; flex-direction: column; gap: 2px; padding-bottom: var(--space-1); }
  .trace { display: block; width: 100%; height: 26px; background: var(--bg-sunken); border-radius: var(--radius); }
  .trace polyline { fill: none; stroke: var(--reality); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .trace line { stroke: var(--line-3); stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
  .say { margin: 0; font-size: var(--fs-1); color: var(--tx-mut); font-variant-numeric: tabular-nums; }
  .say.why { color: var(--warn-ink, var(--warn)); }
</style>
