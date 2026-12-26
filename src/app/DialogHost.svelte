<script>
  // Shows app.choose()/app.confirm() requests with the kit Dialog. One at a time (a new request answers the
  // previous one with null). Dismissing (Esc, backdrop, ×) answers null.
  // Each request gets its own Dialog instance (a keyed each of one) and its handlers close over THAT request: the native
  // `close` event of a dialog torn down after its answer arrives late (a task), and must not answer the next
  // request in a two-step chain (Export: "What to export?" then "Export to").
  import Dialog from '../ui/kit/Dialog.svelte';
  import Button from '../ui/kit/Button.svelte';
  import SegmentedControl from '../ui/kit/SegmentedControl.svelte';
  import Switch from '../ui/kit/Switch.svelte';
  import Checkbox from '../ui/kit/Checkbox.svelte';

  let { app } = $props();
  const d = $derived(app.dialog);
  // rows (paw-hci9m): their values live on the request's row objects; `tick` re-reads them after a pick (onpick may change others)
  let tick = $state(0);
  function pick(req, i, v) { req.rows[i].value = v; req.onpick?.(req.rows, i, v); if (req.toggle) on = !!req.toggle.on; tick++; }   // onpick may turn the switch off or disable it (Export funscripts: Device safe)
  // paw-62ia2: a request's toggle (app.choose): its state here, written back to the request as it flips; message, detail
  // and choices given as functions follow it
  let on = $state(false);
  $effect.pre(() => { on = !!d?.toggle?.on; });
  const val = (x) => (tick >= 0 && typeof x === 'function' ? x(on) : x);   // tick: a row picked re-asks the message, detail and choices
</script>

{#if d}
  {#each [d] as req (req)}
    {@const choices = val(req.choices)}
    {@const message = val(req.message)}
    {@const detail = val(req.detail)}
    <!-- 560 px at least (400 was cramped for a path and three buttons); many / long choices get 720 and wrap -->
    <Dialog open={true} title={req.title} class="choice" data-help={req.help || undefined} style="--k-dialog-w: {choices.reduce((n, c) => n + c.label.length + 6, 0) > 64 ? 720 : 560}px" onclose={() => req.resolve(null)}>
      {#if message}<p class="msg">{message}</p>{/if}
      {#if detail}<p class="k-hint det">{detail}</p>{/if}
      {#if req.rows}
        <div class="rows" data-testid="dialog-rows">
          {#each req.rows as r, i (i)}
            <div class="row">
              <div class="who"><span class="nm">{r.label}</span>{#if r.note}<span class="k-hint">{r.note}</span>{/if}</div>
              <SegmentedControl size="sm" label={r.label} options={r.options} value={tick >= 0 ? r.value : null} onchange={(v) => pick(req, i, v)} />
            </div>
          {/each}
        </div>
      {/if}
      {#if req.toggle}<div class="tog"><Switch bind:checked={on} label={req.toggle.label} disabled={tick >= 0 && !!req.toggle.disabled} data-testid="dialog-toggle" onchange={(v) => { req.toggle.on = v; }} /></div>{/if}
      {#each req.checks || [] as c (c.label)}
        {#if tick >= 0 && (c.show?.(on) ?? true)}<div class="tog"><Checkbox bind:checked={() => tick >= 0 && c.on, (v) => { c.on = !!v; tick++; }} label={c.label} data-testid="dialog-check" /></div>{/if}
      {/each}
      {#snippet footer()}
        {#each choices as c, i (c.id)}
          <Button variant={c.kind === 'danger' ? 'danger' : c.kind === 'primary' ? 'primary' : 'default'} data-autofocus={c.kind === 'primary' || (i === 0 && !choices.some((x) => x.kind === 'primary')) ? '' : undefined}
            disabled={!!c.disabled} soft={!!c.disabled} tip={c.tip || ''} data-choice={c.id}
            onclick={(e) => req.resolve(c.id, { trusted: !!e?.isTrusted })}>{c.label}</Button>
        {/each}
      {/snippet}
    </Dialog>
  {/each}
{/if}

<style>
  .msg { white-space: pre-line; color: var(--tx); line-height: 1.5; }
  .det { margin-top: var(--space-4); white-space: pre-line; }
  .msg, .det { overflow-wrap: anywhere; }
  .rows { display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-4); }
  .row { display: flex; align-items: center; gap: var(--space-4); }
  .who { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nm { color: var(--tx-hi); overflow-wrap: anywhere; }   /* long paths break instead of widening the box */
  .tog { margin-top: var(--space-4); }
  :global(.k-dialog.choice .kit-dialog-foot) { flex-wrap: wrap; }
</style>
