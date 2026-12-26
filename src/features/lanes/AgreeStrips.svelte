<script module>
  /** Height of one strip, with its 1 px gap (px). */
  export const STRIP_H = 6;
</script>

<script>
  // paw-hci9m: the agreement strips under a lane, one per diffed reference, in its color (lib/analyze/refdiff.js). Solid where
  // the turns agree, faint where a turn is missing or extra, nothing where the reference has no points. A press on a faint
  // stretch moves the playhead to its turn; with the strip focused, Enter or Space moves it to the next gap's turn after the
  // playhead's frame (the first one after the last). The counts are the tooltip: the whole script, or the I-O range when there is one.
  import { msToX, xToMs, playheadFrameStart } from '../../lib/lane.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { seriesVar } from '../../ui/kit/tokens.js';
  import { laneDiff } from './state.svelte.js';
  import { diffCounts, countsText, stripSegs } from '../../lib/analyze/refdiff.js';

  let { app, axis, refs = [], w = 0, bottom = 0 } = $props();

  const rows = $derived(refs.map((g) => {
    const d = laneDiff(app, axis, g), r = app.doc.range, on = !!(r && r.t1 > r.t0);
    return { g, segs: stripSegs(d), tip: countsText(diffCounts(d, on ? r.t0 : -Infinity, on ? r.t1 : Infinity), on) };
  }));
  const shown = (segs) => { const a = app.view.start, b = a + app.view.span; return segs.filter((s) => s.t1 >= a && s.t0 <= b); };
  const X = (t) => msToX(app.view, w, t);

  function down(e, row) {
    if (e.button !== 0) return;
    const t = xToMs(app.view, w, e.clientX - e.currentTarget.getBoundingClientRect().left);
    const gap = row.segs.find((s) => !s.ok && t >= s.t0 && t <= s.t1);
    if (!gap) return;
    e.preventDefault(); e.stopPropagation();
    app.player.seek(gap.ats.reduce((b, a) => (Math.abs(a - t) < Math.abs(b - t) ? a : b)), { exact: true });
  }
  function key(e, row) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const ats = row.segs.filter((s) => !s.ok).flatMap((s) => s.ats);
    if (!ats.length) return;
    e.preventDefault(); e.stopPropagation();
    // a seek lands on the start of the turn's frame, so a turn in the playhead's own frame is the one it is on already
    const now = playheadFrameStart(app.player), frame = 1000 / (app.doc.media?.fps || 30);
    app.player.seek(ats.find((a) => a >= now + frame) ?? ats[0], { exact: true });
  }
</script>

{#each rows as row, i (row.g.id)}
  <div class="strip" role="button" tabindex="0" data-testid="agree-strip" data-ref={row.g.id} data-counts={row.tip}
    aria-label="{row.g.name}: {row.tip}" style:bottom="{bottom + (rows.length - 1 - i) * STRIP_H}px" style:--c={seriesVar(row.g.color)}
    onpointerdown={(e) => down(e, row)} onkeydown={(e) => key(e, row)} {@attach tooltip(row.tip)}>
    {#each shown(row.segs) as s (s.t0)}<i class:bad={!s.ok} style:left="{X(s.t0)}px" style:width="{Math.max(1, X(s.t1) - X(s.t0))}px"></i>{/each}
  </div>
{/each}

<style>
  .strip { position: absolute; left: 0; right: 0; height: 5px; z-index: 2; outline: none; }
  .strip:focus-visible { box-shadow: 0 0 0 var(--ring-w) var(--focus); }
  i { position: absolute; top: 0; bottom: 0; background: var(--c); }
  i.bad { opacity: .22; cursor: pointer; }
</style>
