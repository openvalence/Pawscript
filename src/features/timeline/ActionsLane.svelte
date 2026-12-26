<script>
  // The Actions row (Task 3.4; action-rail.js lays it out, the looks are action-rail-views.html / action-colors.html): each base a
  // fill in its family's color (as high as the script moves there: paintMotion) with a 3 px edge at its start and its end, both handles (a split at the start: a double edge; two acts of one family side by side: the alt shade),
  // secondaries a bordered inset with their mode badge (expanded: base-style, a fill and a left edge), modifiers and tied spans vertical stripes, moments diamonds, repositions
  // a gray hatch. Collapsed: one row; expanded (ActionsHead): a lane per kind, a hidden kind a stub.
  // Task 4.6: the card at a base (Shift+K, a double-click on it): the act picker; at a spot (New tag… in Shift+A or the right-click menu):
  // the New tag form, which adds there (tl.actCard).
  // Task 4.7: the selected mark's owned effect (a tie / untie's knot, a knotting, a throbbing, a spurt) shows its handles on the
  // stroke lane (ModHandles), over the strokes they shape, not on this row. paw-r0vv9: a double-click on it (or Curve… on its
  // right-click menu) opens that effect's curve popover (FxEditor), every one of its settings as a handle; a mark with no curve
  // (a secondary, a moment or modifier with no effect) opens the Inspector.
  // A drag scrubs (the edge dragged, a body's start); a click goes to the mark's start and makes it the range (interact.js). A drag
  // on empty space paints a span and opens the add menu for it (an action, a secondary, a modifier over exactly that span).
  // Several at once (selection.js pickMarks): Shift+click adds or removes one, Ctrl+click takes everything from the active one, Alt /
  // Shift / Ctrl+drag is a box (replace / add / take out). Actions cover the whole row, so Alt and Ctrl box from
  // on top of them too (Shift+drag on a mark moves it without snapping), and so does B. A drag, the arrows and Delete take all of
  // them, an Orgasm its spurts.
  import Popover from '../../ui/kit/Popover.svelte';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { fmtKeys } from '../../app/keymap.js';
  import ActPicker from './ActPicker.svelte';
  import FxEditor from './FxEditor.svelte';
  import { shapeOf, withMoments } from './owned-fx.js';
  import NewTag from './NewTag.svelte';
  import { actFor } from './paths.js';
  import { noteCustomTag, addCtx } from './commands-add.js';
  import CanvasLane from './CanvasLane.svelte';
  import { X, theme, font, drawRange, drawHint, ellipsize, drawStripes, drawDoubleEdge } from './draw.js';
  import { paintHatch } from './low-confidence.js';
  import { motionColumns } from './motion.js';
  import { finalOf } from '../../lib/finish.js';
  import { ditherOn, ditherRect, ditherGeom, CELL } from '../../ui/kit/dither-fx.js';
  import { tl, timelineOf, byClick } from './state.svelte.js';
  import { hiddenOf } from './kinds-hidden.js';
  import { RAIL, railDepth, railLayout, railHit, railTarget, snapPlan, railText, markSpan, dragLabel, marksWords, boxMarks, extendMarks } from './action-rail.js';
  import { markIds, pickMarks, clickRange } from './selection.js';
  import { combineIds } from './intervals.js';
  import { railMenu, momentParent, MODE_TIP } from './marks-menu.js';
  import { showMarksMenu, canPaste, moveMarks } from './commands-marks.js';
  import { modMenuItems } from './mod-menu.js';
  import { followPeek } from './strength-follow.js';
  import { trackedOf, effectIds } from './commands-fx.js';
  import { linkMembers } from './fx-edit.js';
  import { sourceText } from './mods-tracked.js';
  import { trackerWord } from './mod-runs.js';
  import { fmtTime } from '../../lib/funscript.js';
  import { fmtDuration } from '../../lib/time-format.js';
  import { playheadFrameStart } from '../../lib/lane.js';
  import { localX, draftDrag, rowSnap, modSnap, regionDrag, spanPicks, clickItem, clickEmpty, CLICK_PX } from './interact.js';
  import { addEntries } from './add-menu.js';
  import { xToMs, frameStartOf, navGridOf } from '../../lib/lane.js';
  import { untrack } from 'svelte';
  import { syncThrobs, throbText } from './throb-mask.js';
  import { syncGrows } from './strength-follow.js';
  import { kindLabel, lookKind } from '../../lib/fx-looks.js';
  import { PULSED, FX_KINDS, MOMENT_PARENTS, knotMode } from '../../lib/fx.js';
  import { trackingOf } from './deps.js';
  import Chip from '../../ui/kit/Chip.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { chipLabel, chipTip, chipFit } from '../tracking/act-chips.js';

  let { app } = $props();
  // paw-059jm: a Throbbing modifier with no penis mask answer for its span runs the throb job (throb-mask.js)
  $effect(() => { app.doc.fx; app.doc.timeline?.shots; trackingOf(app)?.videoPath; trackingOf(app)?.runs; app.doc.ghosts; untrack(() => { syncThrobs(app); syncGrows(app); }); });   // paw-5q927: a strength that follows a mask too; Dec 18: runs too (a modifier reading a deleted SAM run goes back to Auto), shots too (no mask pulse in a camera move)
  // paw-s1mb9: "Track the hand" on an action no run follows (act-chips.js); shown / clicked / dismissed go to the usage log
  const chips = $derived(trackingOf(app)?.actChips || []);
  $effect(() => { const c = chips; untrack(() => trackingOf(app)?.noteChips(c)); });
  const chipKey = () => app.commands.keysFor?.('track.gridFrame')?.[0] || 'T';
  const addKey = () => fmtKeys(app.commands.keysFor?.('timeline.add')?.[0] || '');
  // what the last paint drew, for the chips: each item's box and its label's [start, end] (x). A chip sits just after its
  // action's name, in the first stretch where it covers no other box (a modifier, a secondary, a moment) and no base's name
  let painted = $state([]);
  const CHIP_H = 20, BAND_H = 15;   // BAND_H: on the collapsed row, the chip stands in the names' band, never over the insets under it
  /** A chip's box: after its action's name, clear of everything else painted on its band, in its kind's lane or the row. */
  function chipBox(c, w) {
    const expanded = app.settings.get('timeline.actionsExpanded'), kind = c.act === 'second' ? 'secondary' : 'base', hidden = hiddenOf(app);
    if (hidden.has(kind)) return null;   // its kind is hidden: its action is not drawn, nor its chip
    const L = expanded ? layout.lanes.find((l) => l.kind === kind) : null;
    if (expanded && (!L || L.stub)) return null;   // its lane is a stub: no chip drawn over it
    const ch = L ? CHIP_H : BAND_H, y = L ? L.y + L.h / 2 : (RAIL.BAND + 2) / 2, y0 = y - ch / 2, y1 = y + ch / 2;
    const a = Math.max(0, X(app.view, w, c.t0)), b = Math.min(w, X(app.view, w, c.t1)), own = painted.find((i) => i.id === c.id);
    const obs = painted.filter((i) => i.id !== c.id && i.y0 < y1 && i.y1 > y0)
      .map((i) => (i.kind === 'base' ? (i.l ? [i.l[0] - 4, i.l[1] + 4] : null) : [i.x0 - 4, Math.max(i.x1, i.l?.[1] ?? -Infinity) + 4]))   // over a base: only its name is in the way
      .concat(L ? [] : layout.more.filter((m) => m.box).map((m) => [m.box.x0 - 4, m.box.x1 + 4]))
      .filter((o) => o && o[1] > a && o[0] < b).sort((p, q) => p[0] - q[0]);
    const free = [], full = chipLabel(c).length * 6.5 + 48;   // ponytail: the chip's width estimated from its words (11 px type, icon, ×)
    let x = Math.max(a + RAIL.EDGE_W + 5, (L || c.act !== 'second' ? own?.l?.[1] ?? a : a) + 6);   // a secondary on the collapsed row: over its own start
    for (const [p, q] of obs) { if (q <= x) continue; if (p > x) free.push([x, Math.min(p, b)]); x = Math.max(x, q); }
    if (x < b) free.push([x, b]);
    const f = chipFit(free, full, b - a);
    return f && { ...f, y, band: !L };
  }
  let layout = { lanes: [], items: [], more: [], buried: [] }, rowH;   // the last one painted: railHit reads it; rowH: its height
  if (import.meta.env.VITE_TEST_ID) window.__rail = () => layout.items;   // dev/one-home-check.mjs clicks what is drawn
  let drag = null, naming = null, keys = null, cursor = $state('default');   // Task 4.5: the mark being dragged (interact.js draftDrag)

  const clip = (ctx, x, y, w, h, r = 3) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.clip(); };

  let labelAt = 0;   // where the last label() started (x)
  function label(ctx, ink, text, x0, x1, cy, w, right = 0) {
    const tx = (labelAt = Math.max(x0, 0) + RAIL.EDGE_W + 5), s = ellipsize(ctx, text, Math.min(x1, w) - tx - 5 - right);
    if (s) { ctx.fillStyle = ink; ctx.fillText(s, tx, cy); }
    return tx + (s ? ctx.measureText(s).width : 0);
  }

  /** Where a "+N" is drawn (kept on it: moreAt): in the names' strip, where what it stands for starts (as a bar's own name does), past the
   *  base's name `from`; at the latest where it ends. */
  function moreBox(ctx, m, w, from = -Infinity) {
    const f = ctx.font; ctx.font = font(10, false, 600);
    const text = `+${m.ids.length}`, bw = ctx.measureText(text).width + 8, x0 = Math.max(m.x0, Math.min(Math.max(m.x0, 0, from), Math.min(m.x1, w) - bw));
    ctx.font = f;
    return (m.box = { x0, x1: x0 + bw, y0: m.y0, y1: m.y1, text });
  }

  /** A block's label, and its mode badge when there is room. -> where they end (x); labelAt: where the label starts. */
  function texts(ctx, T, it, ink, text, cy, w) {
    if (it.kind === 'base') return label(ctx, text, it.label, it.x0, Math.min(it.x1, ...layout.more.filter((m) => m.x1 > it.x0 && m.x0 < it.x1).map((m) => moreBox(ctx, m, w, Infinity).x0 - 4)), cy, w);   // room left for a "+N"
    if (!it.badge) {   // clear of the diamonds on its bar: in the first gap between them that holds the name, else small in the widest
      const lo = Math.max(it.x0, 0), hi = Math.min(it.x1, w), on = layout.items.filter((i) => i.style === 'diamond' && i.x0 > lo + 1 && i.x0 < hi - 1 && i.y0 < cy && i.y1 > cy).map((i) => i.x0).sort((a, b) => a - b);
      const gaps = [lo, ...on].map((x, k) => [x, on[k] == null ? hi : on[k] - RAIL.DIAMOND + 3]), fits = () => gaps.find(([x, y]) => y - x >= ctx.measureText(it.label).width + 13);
      let gap = fits(); if (!gap) { ctx.font = font(9, false, 500); gap = fits() ?? gaps.reduce((m, g) => (g[1] - g[0] > m[1] - m[0] ? g : m)); }
      const [a, b] = gap;
      return label(ctx, text, it.label, a, b, cy, w);
    }
    const f = ctx.font;
    ctx.font = font(9, false, 700);
    const b = it.badge.toUpperCase(), pw = ctx.measureText(b).width + 8;
    ctx.font = f;
    const end = label(ctx, text, it.label, it.x0, it.x1, cy, w, pw + 4);
    if (end + 4 + pw > Math.min(it.x1, w) - 3) return end;   // no room for the badge
    ctx.fillStyle = ink; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(end + 4, cy - 6, pw, 12, 3); else ctx.rect(end + 4, cy - 6, pw, 12); ctx.fill();
    ctx.font = font(9, false, 700); ctx.fillStyle = T.bg; ctx.fillText(b, end + 8, cy);
    return end + 4 + pw;
  }

  /** A modifier's amount over its span: its block is dark above the curve, so a build or a fade reads as its shape. */
  function paintAmount(ctx, T, it, ink) {
    const n = it.curve.length - 1, bw = it.x1 - it.x0, x = (k) => it.x0 + (k / n) * bw, y = (v) => it.y1 - 1 - v * (it.y1 - it.y0 - 2);
    ctx.beginPath(); it.curve.forEach((v, k) => (k ? ctx.lineTo(x(k), y(v)) : ctx.moveTo(x(k), y(v))));
    ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.globalAlpha = 0.45; ctx.stroke();
    ctx.lineTo(it.x1, it.y0); ctx.lineTo(it.x0, it.y0); ctx.closePath();
    ctx.fillStyle = T.card; ctx.globalAlpha = 0.7; ctx.fill(); ctx.globalAlpha = 1;
  }

  const columns = motionColumns();
  /** An action's fill (paw-v4rdo): cells piled from its foot, as high as the script that plays moves there (motion.js motionAt, 0..1),
   *  thinning toward the top; any motion at all is one row, none is only the tint. Its cells hang on its own corner, so they pan with
   *  it. -> false: Dither fills is off, the flat fill. */
  function paintMotion(ctx, it, ink, w, script, expanded) {
    if (!ditherOn()) return false;
    const dpr = window.devicePixelRatio || 1, cell = ditherGeom(CELL, 100, dpr).cd / dpr, bw = it.x1 - it.x0, bh = it.y1 - it.y0;
    const at = columns(it.id, script, it.t0, it.t1, cell * app.view.span / w);
    const top = expanded ? 0 : Math.max(0, Math.min(RAIL.BAND - it.y0, bh - 12)), H = bh - top;   // collapsed: below the name along the top
    const name = expanded && it.label ? RAIL.EDGE_W + 9 + (it.badge ? 48 : 0) + ctx.measureText(it.label).width + Math.max(0, -it.x0) : 0;   // expanded: the name is in the middle, no cells behind it
    ctx.fillStyle = ink; ctx.globalAlpha = it.alt ? 0.24 : 0.12; ctx.fillRect(it.x0, it.y0, bw, bh);
    ctx.globalAlpha = it.alt ? 0.75 : 0.55;
    let most = 0;   // from the highest pile in view down: a quiet stretch asks for few cells
    for (let i = Math.max(0, Math.floor(-it.x0 / cell)), n = Math.min(bw, w - it.x0) / cell; i < n; i++) most = Math.max(most, at(i));
    const skip = Math.max(0, bh - Math.ceil((H * most) / cell + 1) * cell);   // whole rows, from the foot
    if (most > 0.01) ditherRect(ctx, it.x0, it.y0 + skip, bw, bh - skip, (x, y) => {
      const m = at(Math.floor(x / cell)), up = bh - skip - y;
      if (m <= 0.01 || (x < name && Math.abs(up - bh / 2) < 9)) return 0;
      return up < cell ? 1 : (H * m - up) / (H * 0.6) - 0.04;
    }, ink, it.x0, it.y1);
    ctx.globalAlpha = 1;
    return true;
  }

  function paint(ctx, w, h) {
    const T = theme(), expanded = !!app.settings.get('timeline.actionsExpanded'), hidden = hiddenOf(app), script = finalOf(app, 'stroke');
    const L = (layout = railLayout(timelineOf(app), { view: app.view, w, expanded, hidden, selected: markIds(app), depth: expanded ? railDepth(app.doc.timeline) : 1, room: h }));
    rowH = h;
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    for (const [k, l] of L.lanes.entries()) {
      if (k) { ctx.fillStyle = T.grid; ctx.fillRect(0, l.y, w, 1); }
      if (!l.stub) continue;
      ctx.fillStyle = T.raised; ctx.fillRect(0, l.y + 1, w, l.h - 1);
      ctx.font = font(10, false, 500); ctx.fillStyle = T.txMut; ctx.fillText(`${l.stub.label} · ${l.stub.count} hidden`, 8, l.y + l.h / 2 + 0.5);
    }
    if (!L.items.length && !L.lanes.some((l) => l.stub)) drawHint(ctx, Math.min(h, RAIL.ROW_H), `No actions: drag a span, or ${addKey() ? 'press ' + addKey() : 'right-click'} to add one`);
    let momentEnd = -Infinity;
    const ends = {}, mx = L.items.filter((i) => i.style === 'diamond').map((i) => i.x0).sort((a, b) => a - b);
    // a spurt's dashed line from its Orgasm's bar down to its diamond (expanded: the bar sits above the moments lane)
    for (const it of L.items) if (it.parent && it.parent.y < it.y0) {
      ctx.save(); ctx.strokeStyle = it.parent.color ?? T.series(it.parent.series, T.txMut); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(it.x0 + 0.5, it.parent.y); ctx.lineTo(it.x0 + 0.5, it.y0); ctx.stroke(); ctx.restore();
    }
    for (const it of L.items) {
      const ink = it.unnamed || it.muted ? T.txMut : it.color ?? T.series(it.series, T.txMut), text = railText(ink, T.txHi), bw = it.x1 - it.x0, bh = it.y1 - it.y0, cy = (it.kind === 'base' && !expanded ? (it.y0 + Math.min(RAIL.BAND, it.y1)) / 2 : (it.y0 + it.y1) / 2) + 0.5;   // a base's name along its top, clear of the insets
      ctx.font = font(11);
      if (it.style === 'hatch') { paintHatch(ctx, it.x0, it.x1, it.y0, it.y1, ink); continue; }
      if (it.style === 'diamond') {
        const d = RAIL.DIAMOND, x = it.x0, c = (it.y0 + it.y1) / 2;
        ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(x, c - d); ctx.lineTo(x + d, c); ctx.lineTo(x, c + d); ctx.lineTo(x - d, c); ctx.closePath(); ctx.fill();
        if (it.selected) { ctx.strokeStyle = T.reality; ctx.lineWidth = 2; ctx.stroke(); }   // selected: the active outline (the Shots row's)
        if (it.labelY != null) {   // beside the diamond; a label that would run into the next diamond is left out (the hover names it)
          ctx.font = font(10); const lw = ctx.measureText(it.label).width, lx = x + d + 3, next = mx.find((v) => v > x) ?? Infinity;
          if (lx >= momentEnd + 4 && lx + lw <= next - d - 2) { ctx.fillStyle = text; ctx.fillText(it.label, lx, it.labelY + 0.5); momentEnd = lx + lw; ends[it.id] = [lx, lx + lw]; }
        }
        continue;
      }
      ctx.save(); clip(ctx, it.x0, it.y0, bw, bh);
      ctx.fillStyle = T.card; ctx.fillRect(it.x0, it.y0, bw, bh);   // on the card color, as the mockup: on the row's near-black the fill read as no color
      if (it.baked) { /* hollow: its motion is in the points */ }
      else if (it.style === 'stripes') drawStripes(ctx, it.x0, Math.min(it.x1, w + 2 * RAIL.STRIPE_W), it.y0, bh, ink, RAIL.STRIPE_A, RAIL.STRIPE_W);
      else if (it.style !== 'solid' || !paintMotion(ctx, it, ink, w, script, expanded)) { ctx.fillStyle = ink; ctx.globalAlpha = it.style === 'inset' ? RAIL.INSET_A : it.alt ? RAIL.ALT_A : RAIL.FILL_A; ctx.fillRect(it.x0, it.y0, bw, bh); ctx.globalAlpha = 1; }
      if (it.curve && bw >= 16) paintAmount(ctx, T, it, ink);
      if (it.style !== 'solid') { ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.strokeRect(it.x0 + 0.5, it.y0 + 0.5, bw - 1, bh - 1); }
      if (it.split) drawDoubleEdge(ctx, it.x0, it.y0, bh, ink, RAIL.EDGE_W, RAIL.SPLIT_GAP);
      else if (it.style !== 'inset') { ctx.fillStyle = ink; ctx.fillRect(it.x0, it.y0, RAIL.EDGE_W, bh); }
      if (it.style === 'solid') { ctx.fillStyle = ink; ctx.fillRect(it.x1 - RAIL.EDGE_W, it.y0, RAIL.EDGE_W, bh); }   // its end: a handle like its start
      if (bh >= 8) { if (bh < 12) ctx.font = font(9, false, 500); const e = texts(ctx, T, it, ink, text, cy, w); ends[it.id] = [labelAt, e]; }   // inside the box's clip: a stacked row's label is cut at its edges, never over a neighbor
      ctx.restore();
      if (it.selected) { ctx.strokeStyle = T.reality; ctx.lineWidth = 2; ctx.strokeRect(it.x0 + 1, it.y0 + 1, Math.max(0, bw - 2), bh - 2); }
    }
    for (const m of L.more) {   // what a full stack folds away: a line over each one's span, in its color, and how many; a click opens the lanes
      const b = moreBox(ctx, m, w, 6 + Math.max(...L.items.filter((i) => i.kind === 'base' && i.x0 < m.x1 && i.x1 > m.x0).map((i) => ends[i.id]?.[1] ?? -Infinity)));
      for (const i of L.buried) if (m.ids.includes(i.id)) { ctx.fillStyle = i.muted ? T.txMut : i.color ?? T.series(i.series, T.txMut); ctx.fillRect(i.x0, b.y1 - 2, i.x1 - i.x0, 2); }
      if (b.x1 < 0 || b.x0 > w) continue;
      ctx.fillStyle = T.raised; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 3); else ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.fill();
      ctx.fillStyle = T.txHi; ctx.font = font(10, false, 600); ctx.fillText(b.text, b.x0 + 4, (b.y0 + b.y1) / 2 + 0.5);
    }
    ctx.textBaseline = 'alphabetic';
    const R = Math.round, now = L.items.map((i) => ({ id: i.id, kind: i.kind, x0: R(i.x0 - (i.style === 'diamond' ? RAIL.DIAMOND : 0)), x1: R(i.x1 + (i.style === 'diamond' ? RAIL.DIAMOND : 0)), y0: R(i.y0), y1: R(i.y1), l: ends[i.id]?.map(R) }));
    if (JSON.stringify(now) !== JSON.stringify(untrack(() => painted))) untrack(() => { painted = now; });
    drawRange(ctx, app.view, w, h, app.doc.range);
    if (tl.region?.lane === 'actions') drawRange(ctx, app.view, w, h, tl.region);
  }

  /** The "+N" under (x, y), or null. */
  const moreAt = (x, y) => layout.more.find((m) => m.box && x >= m.box.x0 && x <= m.box.x1 && y >= m.box.y0 && y <= m.box.y1) ?? null;
  /** What a press at (x, y) takes (action-rail.js railTarget): down, move, dbl and hoverText all ask this. */
  const target = (x, y) => railTarget(layout, x, y, { selected: tl.mark });

  /** The hover: what it is, then what it does, one line each (no line cut: each is short). */
  function hoverText(t, x, e) {
    const more = moreAt(x, e.offsetY);
    if (more) return `${more.ids.map((id) => layout.buried.find((i) => i.id === id)?.label).filter(Boolean).join(', ')}\nClick: a lane for each`;
    const g = target(x, e.offsetY);
    const it = g && layout.items.find((i) => i.id === g.hit.id);
    if (!it) return g ? null : 'Drag a span to add an action\nRight-click: add here';
    if (it.unnamed && g.hit.part === 'body') return 'Not sure what this is · click to pick the act';
    const T = timelineOf(app), m = T.marks.find((q) => q.id === it.id);
    if (!m) return it.label;
    if (m.kind === 'base') return `${it.label}\nAction · ${fmtTime(m.t0)} to ${fmtTime(markSpan(T.marks, T.dur, m.id)?.t1 ?? T.dur)}`;
    if (m.kind === 'second') return `${it.label}\nSecondary action · ${it.badge ?? 'Blend'}\n${trackingOf(app)?.modeWhy(m)?.join('\n') ?? MODE_TIP[m.mode ?? 'blend']}`;   // a mode that changes nothing says why, not what it would do
    if (m.kind === 'moment') {
      const P = MOMENT_PARENTS[m.tag], p = momentParent(T, m), L = P && FX_KINDS[P.parent].label;
      return `${it.label} at ${fmtTime(m.t0)}${!P ? '' : p ? `\nIn the ${L} ${fmtTime(p.t0)} to ${fmtTime(p.t1)}` : `\nIn no ${L}: plays its own shape`}`;
    }
    // a modifier: its mode word, its span, what it tracks (commands-fx.js trackedOf), what it plays, linked, muted or baked
    const own = (app.doc.fx || []).find((x) => x.on === m.id), s = own && trackedOf(app).by.get(own.id);
    const mode = own?.kind === 'knotting' ? ` · ${knotMode(own.params) === 'single' ? 'one knot' : knotMode(own.params)}` : '';
    const how = !own || !FX_KINDS[own.kind]?.event ? '' : s ? sourceText(s, trackerWord).replace(/^tracked: /, 'Tracks the ') : 'Its own curve, nothing tracked';
    const n = own?.link ? linkMembers(app.doc.fx, own.id).length : 0;
    return [`${it.label}${mode}`, `${fmtTime(m.t0)} to ${fmtTime(m.t1)}`, how, own && PULSED.has(own.kind) ? throbText(app, own) : '', n > 1 ? `Linked: ${n} share its settings` : '', it.muted ? 'Muted' : '', it.baked ? 'Baked: its motion is in the points' : ''].filter(Boolean).join('\n');   // paw-059jm, paw-dq7nt: what it plays
  }

  /** F1: the kind of mark under the pointer, by its name in the guide. */
  function help(t, x, e) {
    if (moreAt(x, e.offsetY)) return { hit: 'actions.more' };
    const g = target(x, e.offsetY), it = g && layout.items.find((i) => i.id === g.hit.id);
    if (!it) {   // what is drawn there and is no mark: the change of position in a gap, the deep band after a Tie
      const y = e.offsetY, w = layout.items.find((i) => (i.kind === 'reposition' || i.kind === 'tied') && x >= i.x0 && x <= i.x1 && y >= i.y0 && y <= i.y1);
      return { hit: w?.kind === 'tied' ? 'actions.tied' : w ? 'actions.gap' : 'actions.empty' };
    }
    if (it.unnamed) return { hit: 'actions.unsure' };
    const m = timelineOf(app).marks.find((q) => q.id === it.id), own = m && (app.doc.fx || []).find((q) => q.on === m.id);
    if (!m) return { hit: 'actions.action' };
    return m.kind === 'base' ? { hit: String(m.tag).startsWith('custom:') ? 'actions.own' : 'actions.action', name: it.label } : m.kind === 'second' ? { hit: 'actions.secondary', name: it.label }
      : { hit: m.kind === 'moment' ? 'actions.moment' : 'actions.modifier', name: own ? kindLabel(lookKind(own)) : it.label };
  }

  const card = $derived(tl.actCard);
  const cardMark = $derived(card?.id ? app.doc.marks.find((m) => m.id === card.id && m.kind === 'base') ?? null : null);
  const cardT = $derived(cardMark ? cardMark.t0 : card?.as ? card.t : null);
  let cardAnchor = $state();
  $effect(() => { if (card?.id && !cardMark) tl.actCard = null; });   // its base gone (an undo, a delete): a redo does not bring the card back
  const scrubbing = (t) => t instanceof Element && !!t.closest('[data-tl-lane="ruler"]');   // scrubbing on the ruler keeps the card

  /** The picker's pick on the card's base: a path step (the card stays for the next step), a named entry or the user's tag (it closes). */
  function pickAct(p) {
    if (p?.custom) noteCustomTag(app, p.custom);
    const pick = p?.named ? { tag: p.named } : p?.custom ? { tag: p.custom.id, label: p.custom.label, family: p.custom.family } : { tag: actFor(p)?.id ?? 'act', path: p };
    app.commands.run('timeline.marks.change', { id: card.id, pick });
    if (p?.named || p?.custom) tl.actCard = null;
  }
  /** New tag… at a spot: keep the tag, add it there as the action or secondary picked in the menu. */
  function addTag(tag) {
    const c = card;
    tl.actCard = null;
    noteCustomTag(app, tag);
    app.commands.run('timeline.add.pick', { pick: { type: c.as, tag: tag.id, label: tag.label, family: tag.family, ...(c.t1 != null && { t1: c.t1 }) }, t: c.t });
  }

  // paw-r0vv9: the curve popover of a modifier's / moment's own effect, at the mark's start: {id (the effect), t}
  let shape = $state(null), shapeAnchor = $state();
  const shapeFx = $derived(shape ? (app.doc.fx || []).find((x) => x.id === shape.id) ?? null : null);
  $effect(() => { if (shape && !shapeFx) shape = null; });   // its mark (and so its effect) gone: an undo, a delete
  const openShape = (m) => { const own = shapeOf(app.doc.fx, m); if (own) { tl.mark = m.id; tl.actCard = null; shape = { id: own.id, t: m.t0 }; } return !!own; };

  /** Double-click a base: select it, its picker card; a modifier or moment that shapes the strokes: its curve; anything else (a
   *  secondary, a modifier or moment with no effect): the Inspector. */
  function dbl(e) {
    const x = localX(e, e.currentTarget), g = target(x, e.offsetY);
    const hit = g?.kind === 'mark' ? g.hit : null, m = hit && app.doc.marks.find((q) => q.id === hit.id);
    if (!m) return;
    if (m.kind !== 'base') { if (!openShape(m)) app.commands.run('timeline.marks.inspect', { id: m.id }); return; }
    tl.mark = hit.id;
    tl.actCard = { id: hit.id };
  }

  /** Several marks' own rows (their menu): copy, mute, link, unlink; only what applies to them. */
  function severalItems() {
    const fx = effectIds(app).map((id) => app.doc.fx.find((x) => x.id === id)), key = (id) => app.commands.keysFor?.(id)?.[0], on = (id) => app.commands.enabled(id);
    const mods = fx.filter((x) => app.doc.marks.some((m) => m.id === x.on && m.kind === 'mod'));
    const l = [...(on('timeline.marks.copy') ? [{ label: 'Copy', cmd: 'timeline.marks.copy', shortcut: key('timeline.marks.copy') }] : []),
      ...(mods.length ? [{ label: mods.every((x) => x.muted) ? 'Unmute' : 'Mute', cmd: 'timeline.marks.mute', shortcut: key('timeline.marks.mute') }] : []),
      ...(on('timeline.fx.link') ? [{ label: 'Link', tip: 'Share one set of settings between modifiers of a kind', cmd: 'timeline.fx.link' }] : []),
      ...(fx.some((x) => x.link) ? [{ label: 'Unlink', tip: 'Each keeps the settings it has now', cmd: 'timeline.fx.unlink' }] : [])];
    return l.length ? [...l, { separator: true }] : [];
  }

  /** Right-click: on a mark selects it and opens its menu; on empty space the menu adds at that spot. From the keyboard (the
   *  ContextMenu key, Shift+F10 on the focused row: clientX 0) the selected mark's menu at the playhead. */
  function menu(e) {
    const el = e.currentTarget, w = el.clientWidth, key = !e.clientX && !e.clientY && e.button !== 2;
    let x, t, hit, at = e;
    if (key) {
      t = playheadFrameStart(app.player); x = X(app.view, w, t);
      hit = tl.mark && app.doc.marks.some((q) => q.id === tl.mark) ? { id: tl.mark, part: 'body' } : null;
      const r = el.getBoundingClientRect();
      e.preventDefault(); at = { x: r.left + Math.max(0, Math.min(w, x)), y: r.top + r.height / 2 };
    } else {
      x = localX(e, el); t = frameStartOf(xToMs(app.view, w, x), navGridOf(app.player)); hit = railHit(layout, x, e.offsetY);
    }
    tl.focus = 'actions';
    const several = markIds(app);
    if (hit && several.length > 1 && several.includes(hit.id)) {   // one of several: they stay selected, and the menu is theirs
      return showMarksMenu(app, at, [{ section: `${marksWords(app.doc.marks.filter((q) => several.includes(q.id)))} selected` },
        ...severalItems(),
        { label: 'Delete', icon: 'delete', cmd: 'timeline.marks.delete', shortcut: app.commands.keysFor?.('lanes.delete')?.[0] }], t);
    }
    if (hit) tl.mark = hit.id;
    const m = hit && app.doc.marks.find((q) => q.id === hit.id), own = m?.kind === 'mod' ? shapeOf(app.doc.fx, m) : null;
    const items = railMenu(timelineOf(app), hit, t, { ...addCtx(app, t),
      keys: (id) => app.commands.keysFor?.(id)?.[0], curve: (q) => (shapeOf(app.doc.fx, q) ? () => openShape(q) : null),
      modItems: (fx) => modMenuItems(app, fx, { t, curve: () => { const q = app.doc.marks.find((x) => x.id === fx.on); if (q) openShape(q); } }), paste: canPaste(app) });
    const pk = own && followPeek(app, own.id);   // a modifier's row hovered plays as a preview (mod-menu.js rows carry `peek`)
    showMarksMenu(app, at, items, t, pk ? { onactive: pk.onactive, onclose: pk.onclose } : {});
  }

  // Task 4.5: a press on a mark selects it; a drag (past CLICK_PX) moves an edge or the whole mark (action-rail.js snapPlan),
  // drawn as the 'marks' draft and committed on release as one "Move <label>" step. Esc: CanvasLane cancels it.
  const CURSOR = { t0: 'ew-resize', t1: 'ew-resize', body: 'grab' };
  /** Several picked: the range is theirs, as several shots' is (moments alone leave it); nothing left: a range a click made goes. */
  function pickAll(ids, active) {
    pickMarks(ids, active);
    const s = app.doc.marks.filter((m) => ids.includes(m.id) && m.kind !== 'moment').map((m) => markSpan(app.doc.marks, app.doc.timeline.dur, m.id));
    if (s.length) clickRange(app, Math.min(...s.map((x) => x.t0)), Math.max(...s.map((x) => x.t1)));
    else if (!ids.length && byClick.has(app.doc.range)) app.doc.range = null;
  }
  const inBox = (t0, t1, y = {}) => boxMarks(timelineOf(app), { t0, t1, ...y, room: rowH, expanded: !!app.settings.get('timeline.actionsExpanded'), hidden: hiddenOf(app) });
  const select = { box: (t0, y0, t1, y1, mode) => pickAll(combineIds(markIds(app), inBox(t0, t1, { y0, y1 }), mode)) };   // B / C (lib/selmodal.js)
  /** Alt / Shift / Ctrl+drag: the box, with regionDrag's shape. click: what a press that never moved does. */
  function boxDrag(e, el, click) {
    const x0 = localX(e, el), a = xToMs(app.view, el.clientWidth, x0), had = markIds(app), act = tl.mark, mode = e.shiftKey ? 'add' : e.altKey ? 'replace' : 'sub';
    let ids = null;
    const move = (ev) => {
      const x = localX(ev, el), b = xToMs(app.view, el.clientWidth, x);
      if (!ids && Math.abs(x - x0) < CLICK_PX) return;
      tl.region = { lane: 'actions', t0: Math.min(a, b), t1: Math.max(a, b) };
      pickMarks(ids = combineIds(had, inBox(a, b), mode));
    };
    return { move, box: true, cancel() { tl.region = null; if (ids) pickMarks(had, act); },
      end(ev) { move(ev); tl.region = null; if (ids) pickAll(ids); else click?.(a); return !!ids; } };
  }
  function down(e) {
    if (e.button !== 0) return;
    if (moreAt(localX(e, e.currentTarget), e.offsetY)) { app.settings.set('timeline.actionsExpanded', true); return; }
    const el = e.currentTarget, x = localX(e, el), g = target(x, e.offsetY);
    const hit = g?.kind === 'mark' ? g.hit : null, m = hit && app.doc.marks.find((q) => q.id === hit.id);
    const ctrl = e.ctrlKey || e.metaKey, had = markIds(app), dur = app.doc.timeline.dur;
    keys = m && !e.altKey ? { id: m.id, had, act: tl.mark, shift: e.shiftKey && !ctrl, ctrl } : null;
    if (e.altKey || ctrl || (e.shiftKey && !g)) {
      el.setPointerCapture(e.pointerId);
      drag = boxDrag(e, el, !e.altKey ? null : m ? () => { tl.mark = m.id; clickItem(app, markSpan(app.doc.marks, dur, m.id)); } : (t) => clickEmpty(app, t));
      return;
    }
    if (!m) {   // empty space: a click selects nothing and goes there; a drag paints a span, then the add menu for it
      if (g) return;
      el.setPointerCapture(e.pointerId);
      drag = regionDrag({ app, menu: showContextMenu, lane: 'actions', el, e, snap: (ev) => rowSnap(app, el.clientWidth, ev),
        items: (t0, t1) => spanPicks(app, addEntries({ ...addCtx(app), span: `over the range, ${fmtDuration(t1 - t0)}` }).filter((it) => ['Action', 'Secondary action', 'Modifier', 'Moment'].includes(it.label)), t0, t1) });
      return;
    }
    // Shift: the click picks (up); a press on one of several keeps them (a body drag moves them all, a click collapses to it)
    const body = hit.part === 'body', group = body && had.includes(m.id) ? had : [m.id];
    if (!keys.shift && group.length < 2) tl.mark = m.id;
    el.setPointerCapture(e.pointerId);
    const at = xToMs(app.view, el.clientWidth, x), grid = navGridOf(app.player);
    const ids = body ? withMoments(app.doc.marks, app.doc.fx || [], group) : [m.id], L = app.doc.marks;
    const plan = (t, ev) => {   // snapped as the other rows (cuts, fades, loops, range, playhead, the other marks); Shift: frames only
      const sc = (m.kind === 'mod' ? modSnap : rowSnap)(app, el.clientWidth, ev, (x) => ids.includes(x.o.id));   // a modifier lands on the stroke's turns too
      const r = snapPlan(app.doc.timeline, { ...hit, at, ids }, t, grid, sc);
      tl.snap = r.snap ? { t: r.snap.t, label: r.snap.label } : null;
      return r.marks;
    };
    const part = hit.part === 't1' ? 't1' : 't0';   // the playhead follows the edge dragged, a body's start
    const label = ids.length > 1 ? `Move ${marksWords(L.filter((q) => group.includes(q.id)), L.filter((q) => ids.includes(q.id)))}` : dragLabel(m, hit.part);
    drag = draftDrag({ app, key: 'marks', el, e, plan, commit: (l) => moveMarks(app, label, l, ids), at: (l) => markSpan(l, dur, m.id)?.[part], item: keys.shift ? null : markSpan(L, dur, m.id) });
    naming = body && !keys.shift && !!layout.items.find((i) => i.id === m.id)?.unnamed ? m.id : null;   // a click (no drag) on a "?" names it
    if (body) cursor = 'grabbing';
  }
  function move(e) {
    const el = e.currentTarget, x = localX(e, el);
    if (drag) return drag.move(e);
    if (moreAt(x, e.offsetY)) { cursor = 'pointer'; return; }
    const g = target(x, e.offsetY);
    cursor = g?.kind === 'mark' ? CURSOR[g.hit.part] : 'default';
  }
  function up(e) {
    const d = drag, id = naming, k = keys; drag = null; naming = null; keys = null;
    const moved = d?.end(e);
    if (!k || (moved && d.box)) { /* no mark pressed, or a box: it picked */ }
    else if (moved ? !k.had.includes(k.id) : !k.shift && !k.ctrl) tl.mark = k.id;
    else if (!moved) {
      const ids = k.ctrl ? extendMarks(app.doc.marks, k.had.length ? k.act : null, k.id) : k.had.includes(k.id) ? k.had.filter((x) => x !== k.id) : [...k.had, k.id];
      pickAll(ids, k.ctrl && k.had.length ? k.act : k.id);
    }
    if (moved === false && id) tl.actCard = { id };   // a click on a "?": the act picker
    move(e);
  }
  function cancel() { drag?.cancel(); drag = null; naming = null; keys = null; cursor = 'default'; }
</script>

<CanvasLane {app} lane="actions" label="Actions" {paint} {cursor} {hoverText} {help} {select} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} oncontextmenu={menu} ondblclick={dbl}>
  {#snippet children({ w, h })}
    {#each chips as c (`${c.key}:${c.id ?? ''}`)}
      {@const b = chipBox(c, w)}
      {#if b}
        <span class="chip" class:small={b.small} class:band={b.band} data-testid="act-chip" style:left="{b.left}px" style:top="{b.y}px" style:max-width="{b.max}px" {@attach tooltip(chipTip(c, chipKey()))}
          oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); trackingOf(app)?.dismissChip(c); }}>
          <Chip icon={c.quiet ? 'info' : 'target'} label={chipLabel(c)} removable onclick={() => (c.quiet ? app.commands.run('timeline.marks.setMode', { id: c.id, mode: 'override' }) : trackingOf(app)?.paintChip(c))} onremove={() => trackingOf(app)?.dismissChip(c)} />
        </span>
      {/if}
    {/each}
    {#if cardT != null}
      <div class="anchor" tabindex="-1" bind:this={cardAnchor} style:left="{Math.max(0, Math.min(w - 1, X(app.view, w, cardT)))}px" style:height="{h}px"></div>
      {#if cardAnchor}{#key card}
        <Popover open anchor={cardAnchor} placement="bottom-start" label={card.id ? 'Action' : 'New action'} keep={scrubbing} onclose={() => (tl.actCard = null)} data-testid="act-card">
          {#if cardMark}<ActPicker {app} path={cardMark.path ?? null} tag={cardMark.tag} onpick={pickAct} ondone={() => (tl.actCard = null)} />{:else}<NewTag family={card.family} custom={app.settings.get('timeline.customTags', [])} onadd={addTag} />{/if}
        </Popover>
      {/key}{/if}
    {/if}
    {#if shapeFx}
      <div class="anchor" tabindex="-1" bind:this={shapeAnchor} style:left="{Math.max(0, Math.min(w - 1, X(app.view, w, shape.t)))}px" style:height="{h}px"></div>
      {#if shapeAnchor}{#key shape.id}
        <Popover open anchor={shapeAnchor} placement="bottom-start" label="Effect curve" keep={scrubbing} onclose={() => (shape = null)} data-testid="mark-fx-pop">
          <FxEditor {app} id={shape.id} />
        </Popover>
      {/key}{/if}
    {/if}
  {/snippet}
</CanvasLane>

<style>
  .chip { position: absolute; display: flex; transform: translateY(-50%); z-index: 1; }
  .chip.band { --ctl-h-sm: 15px; }
  .chip.band :global(.k-chip) { font-size: var(--fs-1); border-color: transparent; }   /* no frame of its own: its top edge ran into the action's */
  .chip.small :global(.k-chip-label) { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); }   /* its words: read out, not drawn */
  .chip.small :global(.kit-chip-x) { display: none; }   /* a right-click still removes it */
  .chip.small :global(.kit-chip-main) { padding: 0 var(--space-2); }
  .anchor { position: absolute; top: 0; width: 1px; pointer-events: none; outline: none; }
</style>
