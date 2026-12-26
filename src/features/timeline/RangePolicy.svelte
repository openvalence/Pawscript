<script>
  // RangePolicy {app}: the Autorange policy as curves (kit CurveEditor; range-edit.js policyModel), its plain numbers as sliders (KNOBS). The
  // curve: one band per act family over a run (penetration / oral / foreplay in their colors; the picked family's
  // start band, full band and build-up as handles), the orgasm band at the right, the knot reserve, the tie level,
  // the depth offset and, for a machine, the floor. Under it: strength, kept depth, band width, ease between runs, the dead-gap
  // tease's reach and pace. Stroker | Machine above. A drag is ONE undo step: app.begin on the first preview, the
  // policy is written into the project (doc.finish.policy) as it moves, so the live pass and the final follow.
  import { onDestroy } from 'svelte';
  import { Button, CurveEditor, SegmentedControl, Slider } from '../../ui/kit/index.js';
  import { tl } from './state.svelte.js';
  import { kindOf } from './kinds.js';
  import { policyModel, policyWith, FAMILIES, KNOBS, CW, CH } from './range-edit.js';
  import { policyOf, setPolicy, writePolicy } from './commands-range.js';
  import { POLICY } from '../../lib/autorange.js';
  import { helpAt } from '../help/at.js';

  let { app } = $props();
  let group = null, timer = null, fam = $state('penetration');
  const P = $derived(tl.rangePolicy ?? policyOf(app));
  const says = (name) => helpAt(() => ({ hit: 'insp.policy', name }));   // F1 on a row (help/topics-inspector.js)
  const model = $derived(policyModel(P, fam));

  function preview(key, v) {
    group ??= app.begin('Autorange policy');
    tl.rangePolicy = policyWith(P, key, v);
    timer ??= setTimeout(flush, 60);
  }
  function flush() { clearTimeout(timer); timer = null; if (group && tl.rangePolicy) writePolicy(app, tl.rangePolicy); }
  function commit() { if (!group) return; flush(); setPolicy(app, tl.rangePolicy); const g = group; group = null; tl.rangePolicy = null; g.commit(); }
  function cancel() { clearTimeout(timer); timer = null; const g = group; group = null; tl.rangePolicy = null; g?.cancel(); }
  onDestroy(commit);

  const DEVICES = [
    { value: 'stroker', label: 'Stroker', tip: 'Stroker: the full 0 to 100, generous bands' },
    { value: 'machine', label: 'Machine', tip: 'Machine: never below the floor, tighter bands' },
  ];
  const FAMS = FAMILIES.map((f) => ({ value: f, label: kindOf(f).label, tip: `Edit the ${kindOf(f).label.toLowerCase()} ladder: its start band, full band and build-up` }));
  function setDevice(d) { app.transact(`Autorange: ${d}`, () => setPolicy(app, { device: d })); }
  // back to the defaults: one undo step (the pass follows)
  function defaults() {
    const { device, floor } = P;
    app.transact('Autorange policy: defaults', () => setPolicy(app, { ...POLICY, device, floor }));
  }
</script>

<div class="rp">
  <div class="row" {@attach says('Device')}>
    <span class="l">Device</span>
    <SegmentedControl size="sm" label="Device" options={DEVICES} value={P.device} onchange={setDevice} />
    <span class="grow"></span>
    <Button size="sm" variant="ghost" tip="Every handle back to its default, device and floor kept" onclick={defaults}>Defaults</Button>
  </div>
  <div class="row" {@attach says('Ladder')}>
    <span class="l">Ladder</span>
    <SegmentedControl size="sm" label="Ladder" options={FAMS} value={fam} onchange={(f) => (fam = f)} />
  </div>
  <CurveEditor W={CW} H={CH} height={170} clear lines={model.lines} handles={model.handles} label="Autorange policy curve" onpreview={preview} oncommit={commit} oncancel={cancel} />
  <div class="under"><span style:left="4%">start</span><span style:right="22.4%">full</span><span style:right="4%" style:color={kindOf('orgasm').css}>orgasm</span></div>
  {#each KNOBS as k (k.key)}
    <div class="row" {@attach says(k.name)}><span class="l">{k.name}</span><Slider size="sm" full showValue tip={k.label} label={k.name} min={k.min} max={k.max} step={k.step} default={POLICY[k.key]} value={P[k.key] ?? POLICY[k.key]} format={k.text}
      onchange={(v) => preview(k.key, v)} oncommit={commit} /></div>
  {/each}
  <p class="note">Left to right: one run of the act. Top: out. Faint: the other ladders. Blue dot: the depth offset.</p>
</div>

<style>
  .rp { display: flex; flex-direction: column; gap: var(--space-2); }
  .row { display: flex; align-items: center; min-width: 0; }
  .l { flex: none; width: var(--lab, 74px); font-size: var(--fs-1); font-weight: 600; color: var(--tx-mut); }
  .grow { flex: 1; }
  .under { position: relative; height: 14px; margin-top: calc(-1 * var(--space-1)); font-size: var(--fs-1); line-height: 14px; color: var(--tx-mut); }
  .under span { position: absolute; }
  .row :global(.kit-slider-value) { --chars: 6 !important; }   /* the tracks end on one line */
  .note { margin: 0; font-size: var(--fs-1); color: var(--tx-mut); }
</style>
