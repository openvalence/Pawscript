<!--
  ParamField: the control for ONE node param on its card, from its schema (kit params.js dialect plus the graph's
  `editor` hint, lib/graph README §3): numbers scrub, choices and the mask chains' pickers (`editor`: heat / painted /
  part / flowpart, filled by sources.list) are a Select, anything else is a text box.
  onchange(value, commit): commit=false while scrubbing (one gesture), true when the edit is done.
-->
<script>
  import NumberField from '../../ui/kit/NumberField.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import { choiceList, stepOf } from '../../ui/kit/params.js';

  let { p, value, sources = null, onchange } = $props();

  const num = $derived(['number', 'float', 'int'].includes(p.type));
  /** Picker options from the document, keeping a stored value that is not there any more. */
  function pick(kind) {
    let list = [];
    try { list = sources?.list?.(kind) || []; } catch { /* nothing to pick */ }
    const opts = list.map((o) => ({ value: o.id, label: o.name || o.id, hint: o.detail }));
    if (value && !opts.some((o) => o.value === value)) opts.unshift({ value, label: `${value} (missing)` });
    return opts;
  }
</script>

{#if p.editor}
  <!-- '' is a real option (this part) -->
  <Select size="sm" options={pick(p.editor)} value={value ?? ''} label={p.label} full onchange={(v) => onchange?.(v, true)} />
{:else if num}
  <NumberField size="sm" {value} min={p.min ?? -Infinity} max={p.max ?? Infinity} step={stepOf(p)} unit={p.unit || ''} label={p.label}
               class="gnum" onchange={(v) => onchange?.(v, false)} oncommit={(v) => onchange?.(v, true)} />
{:else if p.type === 'choice'}
  <Select size="sm" options={choiceList(p)} {value} label={p.label} class="gsel" onchange={(v) => onchange?.(v, true)} />
{:else}
  <input class="gtext" value={value ?? ''} aria-label={p.label} onchange={(e) => onchange?.(e.currentTarget.value, true)} />
{/if}

<style>
  .gtext { box-sizing: border-box; width: 100%; height: var(--ctl-h-sm); padding: 0 var(--pad-x); font: inherit; font-size: var(--fs-1); color: var(--tx-val);
    background: var(--bg-sunken); border: var(--bw) solid var(--line-ctl); border-radius: var(--radius); box-shadow: var(--recess); outline: none; }
  .gtext:hover { border-color: var(--line-ctl-hover); }
  .gtext:focus { border-color: var(--focus); box-shadow: var(--recess), 0 0 0 1px var(--focus); color: var(--tx-hi); }
</style>
