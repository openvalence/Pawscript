<script module>
  /** The Size choices, one list for the run row's chips and Adjust's Size (value: lib/strokes.js range). */
  export const SIZE_WORDS = [
    { value: 'scene', word: 'own', tip: "The shot's own range; shallow stays shallow" },
    { value: 'ott', word: 'ott', tip: 'Small strokes up, big ones down, toward full range' },
    { value: 'compress', word: 'comp', tip: 'Squeeze strokes over 1.5x the median stroke' },
    { value: 'follow', word: 'agc', tip: 'Range follows a sliding window (automatic gain)' },
  ];
</script>

<script>
  // paw-f498: the editor of shot i's Size for run id (lib/strokes.js): ott's depth and smallest reversal, comp's curve (paw-woz5:
  // the compressor's amount and level time), agc's window. The Adjust panel shows it inline, the run row's size chips open it there
  // (right-click). Every drag previews; the release is one undo step.
  import { CurveEditor } from '../../ui/kit/index.js';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { STROKES, COMPRESS, OTT, WHERE, compressCurve } from '../../lib/strokes.js';
  import { trackingFor } from './tracking.svelte.js';

  let { app, i, id, scope = 'shot' } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);
  const S = $derived({ ...STROKES, ...(tr.shotDerive(i, id)?.strokes || {}) });
  const put = (k, v, commit, label) => tr.setStrokes(i, { [k]: v }, { commit, label, id, scope });

  // the compressor's curve (x = a stroke's size in medians, y = what it becomes; dashed: unchanged) with its two handles
  const CW = 300, CH = 110, CX = 4, PX = 12, PY = 8, TY = CH - 10, XM = 5;
  const cx = (x) => PX + (x / XM) * (CW - 2 * PX), cy = (v) => PY + (1 - v / XM) * (TY - 22 - PY), vOf = (y) => XM * (1 - (y - PY) / (TY - 22 - PY));
  const cms = (v) => PX + (Math.log(v / 1000) / Math.log(120)) * (CW - 2 * PX), msOf = (x) => 1000 * Math.exp(((x - PX) / (CW - 2 * PX)) * Math.log(120));
  const comp = $derived.by(() => {
    const a = S.amount ?? COMPRESS.amount, c = S.centerMs ?? COMPRESS.centerMs, T = COMPRESS.threshold;
    const curve = Array.from({ length: 51 }, (_, k) => [cx((k * XM) / 50), cy(compressCurve((k * XM) / 50, a))]);
    return {
      lines: [{ pts: [[cx(0), cy(0)], [cx(XM), cy(XM)]], kind: 'guide' }, { pts: [[cx(1), cy(0)], [cx(1), cy(XM)]], kind: 'ghost' },
        { pts: [[cx(T), cy(0)], [cx(T), cy(XM)]], kind: 'ghost' }, { pts: curve }, { pts: [[PX, TY], [CW - PX, TY]], kind: 'ghost' }],
      handles: [
        { key: 'amount', label: `Squeeze: how hard strokes over ${T}x the median are cut\nTop is no squeeze; a bigger stroke stays bigger`, shape: 'hpill', axis: 'y',
          x: cx(CX), y: cy(compressCurve(CX, a)), value: a, min: 0, max: 0.9, step: 0.05, text: a > 0 ? `${(1 / (1 - a)).toFixed(1)} : 1 over ${T}x median` : 'no squeeze',
          toValue: (_, y) => Math.min(0.9, Math.max(0, 1 - Math.log(Math.max(T, vOf(y)) / T) / Math.log(CX / T))) },
        { key: 'centerMs', label: 'Moves of the stroke center under this are drift\nLonger moves are a change of depth and are kept', shape: 'vpill', axis: 'x',
          x: cms(c), y: TY, value: c, min: 1000, max: 120000, step: 500, text: `level: moves over ${c >= 10000 ? Math.round(c / 1000) : (c / 1000).toFixed(1)} s`, toValue: (x) => Math.min(120000, Math.max(1000, msOf(x))) },
      ],
    };
  });
  let compLast = null;
  const compPreview = (k, v) => { compLast = [k, v]; put(k, v, false); };
  const compCommit = () => { if (compLast) put(compLast[0], compLast[1], true, 'comp: ' + compLast[0]); compLast = null; };
  const compCancel = () => { compLast = null; tr.derivePreview = null; };
</script>

{#if S.range === 'ott'}
  <div class="row" data-testid="size-ott">
    <span class="lbl k-caps" {@attach tooltip('Depth of ott; 100 % makes every stroke full')}>depth</span>
    <NumberField size="sm" label="ott depth" min={0} max={100} step={1} unit="%" default={OTT.depth * 100} value={Math.round(S.ott * 100)}
      onchange={(v) => put('ott', v / 100, false)} oncommit={(v) => put('ott', v / 100, true, 'ott: depth')} />
    <span class="lbl k-caps" {@attach tooltip('Smallest reversal moved, share of its neighbors')}>min rev</span>
    <NumberField size="sm" label="Smallest reversal moved" min={0} max={100} step={1} unit="%" default={WHERE.minRev * 100} value={Math.round(S.minRev * 100)}
      onchange={(v) => put('minRev', v / 100, false)} oncommit={(v) => put('minRev', v / 100, true, 'ott: min reversal')} />
  </div>
{:else if S.range === 'compress'}
  <CurveEditor W={CW} H={CH} height={110} lines={comp.lines} handles={comp.handles} label="comp curve" onpreview={compPreview} oncommit={compCommit} oncancel={compCancel} />
{:else if S.range === 'follow'}
  <div class="row" data-testid="size-agc">
    <span class="lbl k-caps" {@attach tooltip('Window length; the range follows its 5th to 95th percentile')}>window</span>
    <NumberField size="sm" label="agc window" min={1} max={60} step={0.5} unit=" s" default={STROKES.followMs / 1000} value={S.followMs / 1000}
      onchange={(v) => put('followMs', v * 1000, false)} oncommit={(v) => put('followMs', v * 1000, true, 'agc: window')} />
  </div>
{/if}

<style>
  .row { display: flex; gap: var(--space-3); align-items: center; min-width: 0; }
  .lbl { flex: none; white-space: nowrap; color: var(--tx-mut); cursor: help; }
</style>
