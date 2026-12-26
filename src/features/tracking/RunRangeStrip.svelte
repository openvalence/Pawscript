<script module>
  import { fmtTime } from '../../lib/funscript.js';
  import { snapUse, rangeAt } from '../../lib/run-ranges.js';
  import { playheadFrameStart } from '../../lib/lane.js';
  import { sceneAt } from '../../lib/runs.js';
  import { selectRun } from '../timeline/state.svelte.js';
  import { sourceItems, againstItems, goToShot, peekOpts, seekInto } from './run-pickers.js';
  import { gridBlock } from './commands.js';
  /** A range's words: its run's name and where it plays. */
  export const rangeTip = (tr, r) => `${tr.nameOf(r.run)}: ${fmtTime(r.t0)} to ${fmtTime(r.t1)}`;
  const MIN_MS = 100;   // an overlap shorter than this is not offered
  export const overlapping = (tr, t0, t1) => tr.ghosts.filter((g) => g.source?.kind === 'tracker' && !tr.run(g.id)?.tag).map((g) => { const x = tr.runExtent(g.id); return x && { g, a: Math.max(t0, x.t0), b: Math.min(t1, x.t1) }; }).filter((o) => o && o.b - o.a >= MIN_MS);
  /** A command's first key, for a menu row it backs. */
  const key = (tr, id) => tr.app?.commands?.keysFor?.(id)?.[0];
  // F1 on a row of the strip's menus: its place in the guide (the kit menu's `help`)
  const STRIP = 'tracking-reference#the-run-strip/', USE = STRIP + 'use-a-run-here';
  /** Use <run> here: the runs that tracked any of t0..t1 (but `except`), each over the stretch it tracked (paw-m477k: an end within
   *  a sliver of t0 / t1 taken to it), named and colored as everywhere. verb: the rows' first word ('Use ' where no submenu says
   *  it); none: the gray row when no run did. */
  export function useItems(tr, t0, t1, except = '', { verb = '', none = 'No other run tracked any of it' } = {}) {
    const gs = overlapping(tr, t0, t1).filter((o) => o.g.id !== except).map((o) => ({ ...o, ...snapUse(o.a, o.b, t0, t1) }));
    return gs.length ? gs.map(({ g, t0: a, t1: b }) => { const n = tr.nameOf(g.id); return { label: `${verb}${n} · tracked ${fmtTime(a)} to ${fmtTime(b)}`, help: USE, color: g.color, run: () => tr.useRun(g.id, a, b, `Use ${n} here`) }; })
      : [{ label: none, help: USE, disabled: true }];
  }
  /** paw-m477k: Split the range's run at t (the pointer's frame; none: the playhead), grayed with the reason. */
  export function splitItem(tr, r, t = null) {
    const at = t ?? playheadFrameStart(tr.app.player), why = tr.splitPoint(r.run, at).why || '';
    return { label: 'Split the run here', help: STRIP + 'split-the-run-here', shortcut: key(tr, 'track.splitRun'), disabled: !!why, tip: why || undefined, run: () => tr.splitRun(r.run, at) };
  }
  /** A re-normalize marker at t (the pointer's frame; none: the playhead's): each side normalized on its own (lib/renorm.js); a
   *  marker already on that frame: the row takes it off (never grayed). */
  export function renormItem(tr, t = null) {
    const at = t ?? playheadFrameStart(tr.app.player), on = tr.renormMarks.includes(at);
    return { label: on ? 'Remove the marker here' : 'Re-normalize here', help: STRIP + (on ? 're-normalize-marker' : 're-normalize-here'), tip: on ? undefined : 'Each side gets its own depth range, like a separate run', shortcut: key(tr, 'track.renormHere'),
      run: () => (on ? tr.removeRenorm(at) : tr.addRenorm(at)) };
  }
  /** Run piece r selected (one selection: the timeline's own kinds and the points drop), its run too. */
  export function selectPiece(tr, r) { selectRun(); tr.rangeSel = r.id; tr.polSel = null; tr.select(r.run); }
  /** paw-igadz: every control of piece r: it selected (its run too), Adjust unfolded, the Inspector shown. */
  export function openPiece(tr, r) { selectPiece(tr, r); tr.bandOpen = true; tr.app.showPanel?.('timeline.inspector'); }
  /** Is a stretch of piece r baked (its run's points made permanent there)? Then its menu offers Unbake. */
  const pieceBaked = (tr, r) => (tr.scenes.length ? tr.scenes : [{ start_ms: -Infinity, end_ms: Infinity }])
    .some((s, k) => s.start_ms < r.t1 && s.end_ms > r.t0 && tr.bakeState(k).pieces.some((p) => p.state === 'baked' && p.run === r.run && p.t0 < r.t1 && p.t1 > r.t0));
  /** The piece's own run where it is silent at t: over that stretch only (its reason's Use here), gray with the reason where it cannot play. */
  function ownItem(tr, r, t) {
    const x = tr.silent?.get(r.id)?.find((q) => t >= q.t0 && t < q.t1), n = tr.nameOf(r.run);
    if (!x) return [];
    return [{ label: `${n} · ${fmtTime(x.t0)} to ${fmtTime(x.t1)}`, help: USE, color: tr.ghost(r.run)?.color, ...(x.can ? { run: () => tr.useRun(r.run, x.t0, x.t1, `Use ${n} here`) } : { disabled: true, tip: x.why[0] }) }];
  }
  /** A range's menu (its right-click here, and the run chip's in the lane toolbar: paw-k8pe). t: the pointer's frame (Split and
   *  Re-normalize act there, Source, Measured against, Flip this shot and the Inspector's controls on its shot); none: the
   *  playhead's. only: the shot, when the opener acts on one (the run chip's row), wherever t is. Destructive rows last. */
  export function rangeItems(tr, r, t = null, only = -1) {
    const run = tr.run(r.run), at = t ?? playheadFrameStart(tr.app.player), s = tr.scenes[only], on = !!s && s.start_ms < r.t1 && s.end_ms > r.t0;
    const a = on ? Math.max(r.t0, s.start_ms) : r.t0, b = on ? Math.min(r.t1, s.end_ms) : r.t1, here = at >= a && at < b ? at : (a + b) / 2;
    const shot = sceneAt(tr.scenes, here), k = run ? sceneAt(run.scenes || [], here) : -1, span = { range: { t0: r.t0, t1: r.t1 } };
    const src = sourceItems(tr, run, shot), vs = againstItems(tr, run, shot);
    return [
      { section: `${tr.nameOf(r.run)} · ${fmtTime(r.t0)} to ${fmtTime(r.t1)}`, help: STRIP + 'run-piece' },
      { label: 'Open controls in the Inspector', help: STRIP + 'open-controls-in-the-inspector', detail: 'Double-click', run: () => { openPiece(tr, r); goToShot(tr, r, shot); } },
      { label: 'Source', help: 'tracking-reference#the-runs-controls/source', items: src, disabled: !src.length },
      { label: 'Measured against', help: 'tracking-reference#the-runs-controls/vs', items: vs, disabled: !vs.length },
      { label: 'Use a run here', help: USE, items: [...ownItem(tr, r, here), ...useItems(tr, r.t0, r.t1, r.run)] },
      { separator: true },
      { label: 'Flip this shot', help: STRIP + 'flip-this-shot-flip-this-piece', shortcut: key(tr, 'track.flipAtPlayhead'), disabled: k < 0, run: () => tr.flipScene(k, run) },
      { label: 'Flip this piece', help: STRIP + 'flip-this-shot-flip-this-piece', run: () => tr.invertRange(r.id) },
      { separator: true },
      splitItem(tr, r, t),
      renormItem(tr, t),
      { separator: true },
      pieceBaked(tr, r) ? { label: 'Unbake this piece', help: STRIP + 'bake-this-piece-unbake-this-piece', run: () => tr.unbake(span) } : { label: 'Bake this piece', help: STRIP + 'bake-this-piece-unbake-this-piece', shortcut: key(tr, 'tracking.bake'), run: () => tr.bake(span) },
      { separator: true },
      { label: 'Delete this piece', help: STRIP + 'delete-this-piece-delete-run', tip: 'Take the piece off the strip; the run stays', shortcut: key(tr, 'lanes.delete'), run: () => tr.removeRange(r.id) },
      tr.ghost?.(r.run)?.pinned ? { label: `Delete run #${tr.noOf(run)}`, help: STRIP + 'delete-this-piece-delete-run', disabled: true, tip: 'A pinned run cannot be deleted' } : { label: `Delete run #${tr.noOf(run)}`, help: STRIP + 'delete-this-piece-delete-run', run: () => tr.removeRun(r.run) },
    ];
  }
  /** The empty strip's menu at t: the shot there, Track it, the runs that tracked it; Re-normalize where a piece plays. */
  export function stripItems(tr, t) {
    const k = sceneAt(tr.scenes, t), s = tr.scenes[k], a = s ? s.start_ms : 0, b = s ? s.end_ms : Math.round(tr.app.durationMs || 0);
    return [
      { section: s ? `Shot ${k + 1} · ${fmtTime(a)} to ${fmtTime(b)}` : fmtTime(t), help: 'tracking-reference#the-run-strip' },
      { label: 'Track this shot', help: STRIP + 'track-this-shot', shortcut: key(tr, 'track.gridFrame'), disabled: !tr.canGrid, tip: tr.canGrid ? undefined : gridBlock(tr) || undefined, run: () => tr.gridFrame({ span: { t0: a, t1: b, kind: 'shots' } }) },
      { label: 'Use a run here', help: USE, items: useItems(tr, a, b, '', { none: 'No run tracked this shot' }) },
      ...(rangeAt(tr.runRanges, t) ? [{ separator: true }, renormItem(tr, t)] : []),
    ];
  }
  /** An end another piece meets (its start at r's end, or its end at r's start): its handle stays inside r, so at a shared edge
   *  each side has its own half (a straddling handle there would sit under the neighbor's and drag the wrong piece). */
  export const meets = (ranges, r, end) => ranges.some((q) => q !== r && (end ? q.t0 === r.t1 : q.t1 === r.t0));
</script>

<script>
  // paw-1ysd: the run strip, the top row of the Track lane's bottom band: which run plays where. It behaves as the Actions row does
  // (one rule for both rails: a drag snaps on the frame grid to cuts, the playhead, action edges and run ends, the guide shows
  // and the playhead follows; Shift: frames only; Esc cancels; a click selects and never toggles; a right-click selects, then
  // opens the item's menu):
  //   a range = a clean bar in its run's color (paw-k8pe: no name and no ± here any more: the run's chip and its direction are
  //     the lane toolbar's, at a readable size; the full title in the tooltip), its flipped stretches (hatched: click = select,
  //     Delete removes, an end drags to trim, right-click = its menu)
  //   click = select the range (and its run) and the playhead to its start; double-click = every control of it in the Inspector
  //     (paw-igadz); an end = shorten / lengthen (never past what the run tracked: shown faint while selected); a pressed end is
  //     selected: the arrows move it a frame (one undo step each); the piece the control row under the lane acts on (tracking
  //     piece) is outlined; a drag along a range or the empty strip = a span (interact.js regionDrag), then Flip this stretch or
  //     Use <run> (the runs that tracked any of it, each over its own stretch); Delete removes the selected range (the run stays:
  //     lanes.delete)
  //   the re-normalize markers (doc.renorm, document time: lib/renorm.js): a click selects one and goes there, a drag or the arrows
  //     move it, Delete removes it; right-click = Go to / Remove; right-click the strip or a range = Re-normalize here (Shift+N at the playhead)
  // Every write is one undo step in the store (useRun / moveRangeEnd / removeRange / invertRange / setRunFlips / addRenorm / moveRenorm / removeRenorm).
  import { tooltip } from '../../ui/kit/tooltip.js';
  import Button from '../../ui/kit/Button.svelte';
  import { contextMenu, showContextMenu } from '../../ui/kit/contextmenu.js';
  import { xToMs, navGridOf } from '../../lib/lane.js';
  import { xorFlips } from '../../lib/polarity.js';
  import { runName } from '../../lib/runs.js';
  import { sceneSpan } from '../../lib/runs.js';
  import { handleWords, nudgedEnd, TIERS } from './run-box.js';
  import { pieceEndDrag, flipEdgeDrag, markerDrag, nudgeMarker } from './strip-drags.js';
  import { selectedRenorm, clearSelection } from '../timeline/selection.js';
  import { rowSnap, beginDrag, regionDrag } from '../timeline/interact.js';
  import { tl } from '../timeline/state.svelte.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { ownKeys } from '../../lib/rederive.js';
  import { edgeFollow } from '../../lib/edge-scroll.js';

  let { app, tr, height = 10 } = $props();
  let el = $state(null), w = $state(0);
  const ranges = $derived(tr.runRanges);
  const shown = $derived.by(() => { const d = tr.rangeDraft; return d ? ranges.map((r) => (r.id === d.id ? { ...r, t0: d.t0, t1: d.t1 } : r)) : ranges; });
  const sel = $derived(ranges.find((r) => r.id === tr.rangeSel) || null);
  const cur = $derived(tr.piece?.id ?? '');   // paw-o3o6t: the piece the control row acts on
  const ext = $derived(sel ? tr.editExtent(sel.run) : null);
  /** The pointer's frame (a right-click, a click: never off the frame grid). */
  const msAt = (e) => app.player.snap(xToMs(app.view, w, e.clientX - el.getBoundingClientRect().left));
  const keyOf = (id) => app.commands?.keysFor?.(id)?.[0];

  const tipOf = (r) => rangeTip(tr, r);
  const END_TIP = 'Drag to trim; stops at what the run tracked\nSnaps to cuts and run ends; Shift: frames only\nArrows move a selected end one frame';
  const bodyTip = (r, f) => `${tipOf(r)}\nPlays ${f?.flipped ? 'flipped' : 'as tracked'}${f?.sections ? ` · ${f.sections} flipped section${f.sections === 1 ? '' : 's'}` : ''}\nDouble-click: every control in the Inspector`;

  /** Over a stretch where the run is not heard: what plays there instead, and what he can do about it (lib/plays.js whyOf). */
  const silentTip = (r, x) => [`${tr.pieceNo(r.id)} does not play from ${fmtTime(x.t0)} to ${fmtTime(x.t1)}`, ...x.why].filter(Boolean).join('\n');

  // ---- D11: the handle's words (run-box.js) and its two chips: direction (click = flip the run's scene there) and fusion ----
  function facts(r) {
    const run = runOf(r);
    if (!run) return null;
    const mid = (r.t0 + r.t1) / 2, i = sceneAt(tr.scenes, mid), k = sceneAt(run.scenes || [], mid);
    const fused = i >= 0 && tr.sceneSignal(run, i) === 'fused', fuse = fused ? tr.shotDerive(i, run.id)?.fuse : null;
    const own = fused && ownKeys(tr.scenes[i], run.id).includes('fuse');   // D13: set on this run, else from the shot (or automatic)
    return { run, k, i, own, shot: sceneSpan({ range: { start: r.t0, end: r.t1 } }, tr.scenes), kRun: tr.noOf(run), tracker: runName(run).replace(/^#\S+\s*/, ''),   // paw-m477k: the run's one name (#4b TAPNext++)
      flipped: k >= 0 && run.flips.includes(k), sections: stretchesIn(r).length, fusion: fused ? { edited: !!fuse && Object.keys(fuse).length > 0, own } : null };
  }
  /** The words and chips that fit: where the run's name and the worded chips do not fit side by side, the chips go short first. */
  const wordsOf = (r, f) => {
    if (!f) return f;
    const at = (n) => handleWords({ ...f, k: f.kRun }, n), n = ((r.t1 - r.t0) / app.view.span) * w, hw = at(n);
    return hw.dir && n >= TIERS.full && n < hw.text.length * 6.5 + (hw.fuse ? 175 : 105) ? at(TIERS.full - 1) : hw;   // 6.5 px a letter at --fs-1
  };
  function flipHere(e, r, f) { e.stopPropagation(); tr.flipScene(f.k, f.run); }
  function fusionHere(e, r) { e.stopPropagation(); openPiece(tr, r); }

  // ---- one press on the strip: the strip holds the pointer (a stretch's element goes and comes as the preview moves its bounds);
  // a release ends it, Esc (lib/drag.js), a cancel, a lost capture or the strip going away (a tab
  // switch) cancel it: a preview feeds the live script, so it must never outlive the drag. g: {move(ev), end(ev), cancel()}
  let holding = null;
  function hold(e, g) {
    holding?.();
    const id = e.pointerId;
    let over = false, last = null;
    const edge = edgeFollow({ app, el, step: () => last && g.move(last), x0: e.clientX });   // held at an edge, the view follows (paw-g1zq)
    const move = (ev) => { last = ev; g.move(ev); edge.move(ev.clientX); };
    const stop = (restore = false) => {
      over = true; holding = null; release(); edge.stop(restore);
      el?.removeEventListener('pointermove', move); el?.removeEventListener('pointerup', up); el?.removeEventListener('pointercancel', cancel); el?.removeEventListener('lostpointercapture', cancel);
      if (el?.hasPointerCapture?.(id)) el.releasePointerCapture(id);
    };
    const up = (ev) => { if (!over) { stop(); g.end(ev); } };
    const cancel = () => { if (!over) { stop(true); g.cancel(); } };
    const release = beginDrag(cancel);
    el.setPointerCapture(id);
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', cancel); el.addEventListener('lostpointercapture', cancel);
    holding = cancel;
  }
  $effect(() => () => holding?.());

  // ---- direction: a range's flipped stretches inside it ----
  const runOf = (r) => tr.run(r.run);
  // stretches that together cover all of the range (one per shot of the run: they split at its cuts) are the range's own
  // direction (Flip this piece), not drawn as stretches
  const stretchesIn = (r) => {
    const run = runOf(r), on = run ? tr.flipsOf(run).filter(([a, b]) => b > r.t0 && a < r.t1) : [];
    let at = r.t0;
    for (const [a, b] of on) { if (a > at) break; at = Math.max(at, b); }   // flipsOf is in time order
    return at >= r.t1 ? [] : on.map(([a, b]) => [Math.max(a, r.t0), Math.min(b, r.t1), a, b]);
  };
  function setFlips(run, list, label) { tr.setRunFlips(run.id, list, { label }); }
  function polRemove(run, st) { setFlips(run, xorFlips(tr.flipsOf(run), st[2], st[3]), 'Remove a flipped stretch'); tr.polSel = null; }
  function polPick(r, st) { selectRun(); tr.rangeSel = ''; tr.polSel = { rid: r.id, st }; el?.focus({ preventScroll: true }); }
  function polItems(r, st) {
    const run = runOf(r);
    return [
      { section: `Flipped stretch · ${fmtTime(st[2])} to ${fmtTime(st[3])}`, help: STRIP + 'flipped-stretch' },
      { label: "Extend to the piece's start", help: STRIP + 'flipped-stretch', run: () => setFlips(run, xorFlips(tr.flipsOf(run), r.t0, st[2]), 'Extend a flipped stretch') },
      { label: "Extend to the piece's end", help: STRIP + 'flipped-stretch', run: () => setFlips(run, xorFlips(tr.flipsOf(run), st[3], r.t1), 'Extend a flipped stretch') },
      { separator: true },
      { label: 'Delete the flipped stretch', help: STRIP + 'flipped-stretch', shortcut: keyOf('lanes.delete'), run: () => polRemove(run, st) },
    ];
  }
  // a stretch's end: trim / grow it (strip-drags.js), the stretch selected by the press
  function polEdgeDown(e, r, st, end) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    polPick(r, st);
    hold(e, flipEdgeDrag(app, tr, el, e, r, runOf(r), st, end));
  }

  // ---- ranges ----
  /** A click on a piece: it selected (never toggled), the playhead to its start (owner's call 3: the I-O range is left alone). */
  function pick(r) { selectPiece(tr, r); el?.focus({ preventScroll: true }); seekInto(tr, r.t0); }
  /** A double-click: the piece's controls for the shot pointed at, as its menu item (the click before it went to the piece's start: a run
   *  over the whole video opened shot 1 wherever it was double-clicked). Its own seek, never goToShot's: that click's seek is still on
   *  its way, so the playhead reads as in the shot already. */
  const openAt = (e, r) => { openPiece(tr, r); seekInto(tr, Math.max(tr.scenes[sceneAt(tr.scenes, msAt(e))]?.start_ms ?? r.t0, r.t0)); };
  // a press along a range or the empty strip: a click (onClick), or a drag = a span (interact.js regionDrag: painted, snapped,
  // the playhead on its moving end), then flip it (on a range) or the runs that can play it
  // the strip holds the pointer (hold), so a double-click lands on the strip, not on the piece's body: the last press says which piece
  let pressed = null;
  function spanDown(e, r = null, onClick) {
    if (e.button !== 0) return;
    e.stopPropagation();
    pressed = r;
    const g = regionDrag({ app, lane: 'runs', el, e, menu: showContextMenu, label: 'Use a run over the span', click: onClick, snap: (ev) => rowSnap(app, w, ev),
      items: (a, b) => [{ section: `${fmtTime(a)} to ${fmtTime(b)}` },
        ...(r ? [{ label: 'Flip this stretch', help: STRIP + 'flipped-stretch', run: () => tr.invertRange(r.id, Math.max(a, r.t0), Math.min(b, r.t1)) }] : []), ...useItems(tr, a, b, '', { verb: 'Use ' })] });
    hold(e, { move: g.move, end: g.end, cancel: g.cancel });
  }
  const emptyDown = (e) => spanDown(e);
  // an end: shorten / lengthen inside what the run tracked (strip-drags.js); the pressed end is focused: the editor selection, so the
  // arrows nudge it (endItem)
  function endDown(e, r, end) {
    if (e.button !== 0) return;
    pressed = null;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.focus({ preventScroll: true });
    selectPiece(tr, r);
    hold(e, pieceEndDrag(app, tr, el, e, r, end));
  }
  /** A selected end (focused): the arrows move it one frame, one undo step each. */
  const endItem = (id, end) => () => ({ drop: () => clearSelection(app), nudge: (dx) => {
    const r = ranges.find((x) => x.id === id), g = navGridOf(app.player);
    if (r && dx && g) tr.moveRangeEnd(id, end, nudgedEnd(r, end, dx, g), { label: `Nudge ${tr.pieceNo(id)} ${end ? 'end' : 'start'}` });
  } });
  // ---- the re-normalize markers: a press selects one, a drag and the arrows move it (strip-drags.js)
  const rnDraft = $derived(tl.draft.renorm), rnSel = $derived(rnDraft?.to ?? selectedRenorm(app));
  const rnShown = $derived(rnDraft ? tr.renormMarks.map((x) => (x === rnDraft.from ? rnDraft.to : x)) : tr.renormMarks);
  function rnDown(e, t) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.focus({ preventScroll: true });
    hold(e, markerDrag(app, tr, el, e, t));
  }
  const rnItems = (t) => [{ section: `Re-normalize marker · ${fmtTime(t)}`, help: STRIP + 're-normalize-marker' }, { label: 'Go to the marker', help: STRIP + 're-normalize-marker', run: () => app.player.seek(t) }, { label: 'Remove the marker', help: STRIP + 're-normalize-marker', shortcut: keyOf('lanes.delete'), run: () => tr.removeRenorm(t) }];
  /** A right-click on piece r (its chips and grips too): it selected, then its menu; a stretch or a chip that opened its own wins. */
  const pieceMenu = (r) => (e) => { if (e?.defaultPrevented) return []; selectPiece(tr, r); return rangeItems(tr, r, e?.clientX ? msAt(e) : null); };
  const L = (ms) => ((ms - app.view.start) / app.view.span) * 100 + '%';
  // the px a range shows: its words and chips draw only where they fit, never spilling over the next range's words (a range
  // mostly off the left edge)
  const WORDS_PX = 28, CHIPS_PX = 140;
  const px = (ms) => ((ms - app.view.start) / app.view.span) * w;
  const roomOf = (r) => Math.min(px(r.t1), w) - Math.max(px(r.t0), 0);
  const W = (ms) => (Math.max(0, ms) / app.view.span) * 100 + '%';
</script>

<!-- tabindex -1: focused by a click on it, so Delete removes what it has selected and nothing else -->
<div class="rr" bind:this={el} bind:clientWidth={w} style:height="{height}px" role="group" tabindex="-1" aria-label="Run ranges" data-testid="run-strip"
  {@attach tooltip('Which run plays where; drag a stretch to use another run')} {@attach contextMenu((e) => (e?.target === el ? stripItems(tr, e.clientX ? msAt(e) : playheadFrameStart(app.player)) : []))}
  onpointerdown={(e) => { if (e.target === el) emptyDown(e); }} ondblclick={(e) => { const r = pressed && ranges.find((x) => x.id === pressed.id); if (r) openAt(e, r); }}>
  {#if ext}<i class="ext" style:left={L(ext.t0)} style:width={W(ext.t1 - ext.t0)}></i>{/if}
  {#each shown as r (r.id)}
    {@const g = tr.ghost(r.run)}
    {@const f = facts(r)}
    {@const hw = wordsOf(r, f)}
    {@const vis = roomOf(r)}
    <div class="rg" class:on={r.id === tr.rangeSel} class:cur={r.id === cur} style:left={L(r.t0)} style:width={W(r.t1 - r.t0)} style:--c={g?.color || 'var(--accent)'} data-testid="run-range" data-run={r.run}
      {@attach contextMenu(pieceMenu(r), peekOpts(tr, () => r.run))}>
      <!-- paw-m477k: a bar of the strip, not a control of its own (the strip holds the keys): no raw button -->
      <div class="body" role="button" tabindex="-1" aria-pressed={r.id === tr.rangeSel} aria-label={hw?.tip || tipOf(r)} {@attach tooltip(bodyTip(r, f))}
        onpointerdown={(e) => spanDown(e, r, () => pick(r))} ondblclick={(e) => openAt(e, r)}></div>
      {#each (tr.silent?.get(r.id) ?? []).filter((x) => x.t0 < r.t1 && x.t1 > r.t0) as x (x.t0)}<i class="held" style:left="{((Math.max(x.t0, r.t0) - r.t0) / (r.t1 - r.t0)) * 100}%" style:width="{((Math.min(x.t1, r.t1) - Math.max(x.t0, r.t0)) / (r.t1 - r.t0)) * 100}%" data-testid="run-held" data-by={x.by}
        role="presentation" {@attach tooltip(silentTip(r, x))} onpointerdown={(e) => spanDown(e, r, () => pick(r))} ondblclick={(e) => openAt(e, r)}></i>{/each}<!-- the run is not heard there (a hold, a slow move, no points, baked ...): the tooltip says why; the pointer acts as on the piece -->
      {#if hw?.text && vis >= WORDS_PX}<span class="words" data-testid="run-handle-words" style:padding-left="{Math.max(8, 6 - px(r.t0))}px">{hw.text}</span>{/if}<!-- a range that starts left of the view keeps its words in it -->
      {#if (hw?.dir || hw?.fuse) && vis >= CHIPS_PX}
        <span class="chips">
          {#if hw.dir}<Button size="sm" variant="ghost" class="hc {hw.dir.on ? 'on' : ''}" data-testid="run-handle-dir" pressed={hw.dir.on} tip={`Plays ${f.flipped ? 'flipped' : 'as tracked'} in this shot: click flips it`}
            onpointerdown={(e) => e.stopPropagation()} onclick={(e) => flipHere(e, r, f)}>{hw.dir.text}</Button>{/if}
          {#if hw.fuse}<Button size="sm" variant="ghost" class="hc {hw.fuse.on ? 'on' : ''}" data-testid="run-handle-fusion" tip={`${f.own ? 'Mix set on this run' : f.fusion.edited ? `Mix from shot ${f.i + 1}` : 'Mix automatic'}: click opens its controls`}
            {@attach contextMenu(() => (f.own ? [{ label: `Mix: use shot ${f.i + 1}'s`, run: () => tr.useShotSetting(f.i, 'fuse', { run: f.run.id }) }] : []))}
            onpointerdown={(e) => e.stopPropagation()} onclick={(e) => fusionHere(e, r)}>{hw.fuse.text}</Button>{/if}
        </span>
      {/if}
      {#each stretchesIn(r) as st, j (j)}
        {@const on = tr.polSel?.rid === r.id && tr.polSel.st[2] === st[2] && tr.polSel.st[3] === st[3]}
        <span class="pol" class:on style:left="{((st[0] - r.t0) / (r.t1 - r.t0)) * 100}%" style:width="{((st[1] - st[0]) / (r.t1 - r.t0)) * 100}%" data-testid="flip-stretch">
          <span class="polb" role="button" tabindex="-1" aria-pressed={on} aria-label="Flipped stretch {fmtTime(st[2])} to {fmtTime(st[3])}" {@attach tooltip('Flipped stretch\nClick selects; Delete removes\nDrag an end to trim; right-click for more')}
            {@attach contextMenu(() => { polPick(r, st); return polItems(r, st); })}
            onpointerdown={(e) => spanDown(e, r, () => { polPick(r, st); seekInto(tr, st[0]); })}></span>
          <span class="ph l" role="presentation" onpointerdown={(e) => polEdgeDown(e, r, st, 0)}></span>
          <span class="ph r" role="presentation" onpointerdown={(e) => polEdgeDown(e, r, st, 1)}></span>
        </span>
      {/each}
      <span class="h l" class:in={meets(ranges, r, 0)} role="slider" tabindex="-1" aria-label="Start of {tipOf(r)}" aria-valuenow={r.t0} data-testid="run-end" {@attach tooltip(END_TIP)} {@attach editorItem(endItem(r.id, 0))} onpointerdown={(e) => endDown(e, r, 0)}></span>
      <span class="h r" class:in={meets(ranges, r, 1)} role="slider" tabindex="-1" aria-label="End of {tipOf(r)}" aria-valuenow={r.t1} data-testid="run-end" {@attach tooltip(END_TIP)} {@attach editorItem(endItem(r.id, 1))} onpointerdown={(e) => endDown(e, r, 1)}></span>
    </div>
  {/each}
  {#each rnShown as t, j (j)}
    <span class="rn" class:on={t === rnSel} style:left={L(t)} role="button" tabindex="-1" aria-label="Re-normalize marker at {fmtTime(t)}" data-testid="renorm-marker" data-t={t}
      {@attach tooltip('Each side gets its own depth range\nClick selects; Delete removes; drag or the arrows move it')} {@attach contextMenu(() => { tl.renorm = t; return rnItems(t); })}
      {@attach editorItem(() => ({ nudge: (dx) => nudgeMarker(app, tr, dx), drop: () => clearSelection(app) }))}
      onpointerdown={(e) => rnDown(e, t)}>
      <svg viewBox="0 0 9 10" aria-hidden="true"><path d="M4.5 0 8 3.2H1zM4.5 10 1 6.8h7z" /><rect x="3.8" width="1.4" height="10" /></svg>
    </span>
  {/each}
  {#if tl.region?.lane === 'runs'}<i class="rub" style:left={L(tl.region.t0)} style:width={W(tl.region.t1 - tl.region.t0)}></i>{/if}
</div>

<style>
  .rr { position: relative; flex: none; overflow: hidden; outline: none; }
  .rr:focus-visible { box-shadow: inset 0 0 0 1px var(--focus, var(--accent)); }
  .ext { position: absolute; top: 2px; bottom: 2px; background: var(--line-2); opacity: .5; border-radius: var(--radius); pointer-events: none; }
  /* paw-k8pe: a clean 6 px bar in the run's color (the strip's 10 px keep the lane's geometry; the 2 px above and below are
     its hit area too) */
  /* D11: the run box's handle (the box itself is RunBoxes, behind the strokes): its run's color under its words, 1 px in from
     each end so two runs that meet keep apart; selected = stronger and outlined */
  .rg { position: absolute; top: 1px; bottom: 1px; display: flex; align-items: center; min-width: 2px; padding: 0 1px; box-sizing: border-box; }
  .body { position: absolute; inset: 0 1px; padding: 0; border: 0; border-radius: var(--radius); background: color-mix(in srgb, var(--c) 32%, var(--bg-card)); cursor: pointer; }
  .rg.on .body { background: color-mix(in srgb, var(--c) 62%, var(--bg-card)); box-shadow: inset 0 0 0 2px var(--reality); }   /* selected: the blue outline every row uses */
  .rg.cur .body { box-shadow: inset 0 0 0 1.5px var(--c), inset 0 0 0 2.5px var(--tx-hi); }   /* paw-o3o6t: the piece the control row acts on */
  .rg.on.cur .body { box-shadow: inset 0 0 0 2px var(--reality), inset 0 0 0 3px var(--tx-hi); }   /* selected and acted on: both rings */
  .held { position: absolute; top: 0; bottom: 0; background: var(--bg-card) repeating-linear-gradient(135deg, color-mix(in srgb, var(--c) 30%, transparent) 0 1px, transparent 1px 4px); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 30%, transparent); cursor: pointer; }
  .rg.on .held { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--bg-card) 55%, transparent) 0 1px, transparent 1px 5px), color-mix(in srgb, var(--c) 62%, var(--bg-card)); }   /* selected: the piece's own fill under the hatch, so its dark words read */
  .words { position: relative; flex: 1 1 auto; min-width: 0; padding: 0 6px 0 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font: 500 var(--fs-1) / 1 var(--font); color: var(--tx-hi); pointer-events: none; }
  .rg.on .words { color: var(--on-accent); }
  .chips { position: relative; z-index: 2; flex: none; display: flex; gap: 3px; margin-right: 6px; }   /* margin: the end grips stay free */
  /* the direction / fusion chips: kit Buttons at the handle's height */
  .chips :global(.k-button.hc) { --h: auto; display: inline-flex; align-items: center; box-sizing: border-box; height: calc(100% - 4px); min-height: 12px; min-width: 0; padding: 0 5px; border: 1px solid color-mix(in srgb, var(--tx-hi) 35%, transparent); border-radius: var(--radius);
    background: none; color: var(--tx-hi); font: var(--fs-1) / 1 var(--font); cursor: pointer; white-space: nowrap; opacity: .75; }
  .chips :global(.k-button.hc.on) { border-color: transparent; background: rgba(var(--shade-rgb), .35); opacity: 1; }
  .chips :global(.k-button.hc:hover) { opacity: 1; border-color: var(--tx-hi); }
  .rg.on .chips :global(.k-button.hc) { color: var(--on-accent); border-color: color-mix(in srgb, var(--on-accent) 55%, transparent); opacity: 1; }
  .rg.on .chips :global(.k-button.hc.on) { border-color: transparent; color: var(--tx-hi); }
  .pol { position: absolute; top: 0; bottom: 0; }
  .polb { position: absolute; inset: 0; padding: 0; border: 0; cursor: pointer;
    background: repeating-linear-gradient(135deg, rgba(var(--highlight-rgb), .55) 0 2px, transparent 2px 4px); }
  .pol.on .polb { box-shadow: inset 0 0 0 1px var(--highlight); }
  .ph { position: absolute; top: 0; bottom: 0; width: 3px; cursor: ew-resize; z-index: 3; }   /* ends win over the chips */
  .ph.l { left: 0; } .ph.r { right: 0; }
  /* an end's grab zone: 8 px centered on the edge, a third of a piece narrower than 16 px (interact.js hitInterval) */
  .h { position: absolute; top: 0; bottom: 0; width: min(8px, 33.33%); cursor: ew-resize; z-index: 3; }
  .h::after { content: ''; position: absolute; top: 30%; bottom: 30%; left: calc(50% - 0.5px); width: 1px; background: currentColor; color: var(--tx-mut); }
  .rg.on .h::after { color: var(--on-accent); }
  .h.l { left: max(-4px, -16.67%); } .h.r { right: max(-4px, -16.67%); }
  .h.l.in { left: 0; } .h.r.in { right: 0; }   /* at a shared edge each side has its own (meets) */
  .h:focus { outline: none; background: var(--highlight); }   /* a selected end: the arrows move it */
  .h:focus::after { color: var(--on-accent); }
  /* a re-normalize marker: a bar with up / down carets (the range splits here), over the ranges and their chips */
  .rn { position: absolute; top: 0; bottom: 0; width: 9px; margin-left: -4.5px; z-index: 4; cursor: ew-resize; color: var(--tx-hi); filter: drop-shadow(0 0 1px var(--bg)); }
  .rn { outline: none; }
  .rn:hover { color: var(--highlight); }
  .rn.on { background: var(--reality); border-radius: var(--radius); color: var(--on-accent); }   /* selected: the blue every row uses */
  .rn svg { display: block; width: 100%; height: 100%; fill: currentColor; }
  .rub { position: absolute; top: 0; bottom: 0; background: rgba(var(--highlight-rgb), .3); pointer-events: none; }
</style>
