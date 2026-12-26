<script>
  // The Hand edits row (paw-bmlb6.3): the effects no mark owns (owned-fx.js handEdits): a Patch and a Nudge he made by hand, and an old
  // project's event effect that could not move to the Actions row. It is there only while there are any (lane.js), nothing is
  // added here, and every one can be moved, muted and deleted in every tab. Every other modifier is a mark on the Actions row.
  // They may overlap (applied in t0 order, later on top) and overlaps stack in sub-rows (fx-edit fxRows).
  // Gestures: drag on empty row = box select (Shift adds, Ctrl subtracts); drag a body to move, an edge to resize (snaps to the
  // stroke's turns, cuts, edges, range, playhead; Shift no snap; others never move); Alt+drag = a copy; double-click = its curve in
  // the Inspector; edges take the pointer within FX_EDGE_PX; the strength envelope is drawn on the block; click selects (Shift adds);
  // right-click: its menu. Keys: commands-fx.js (G / S / X / Shift+D / A ...). An old orgasm's spurts (its markers, paw-d1g7) sit
  // on its block.
  import { untrack } from 'svelte';
  import { xToMs } from '../../lib/lane.js';
  import { fmtMs } from '../../lib/video.js';
  import { showContextMenu } from '../../ui/kit/index.js';
  import CanvasLane from './CanvasLane.svelte';
  import { tl, listOf, newId, durOf } from './state.svelte.js';
  import { trackingOf, machineKnots } from './deps.js';
  import { hitInterval, modSnap, localX, CLICK_PX, clickItem, clickEmpty, draftDrag } from './interact.js';
  import { snapDelta, snapTime, spansIn, combineIds } from './intervals.js';
  import { theme, font, X, drawRange } from './draw.js';
  import { fitText, thin } from './lod.js';
  import { KIND, rgba } from './kinds.js';
  import { FX_KINDS, isPointFx, fxParams, envFlat, strength, knotMode } from '../../lib/fx.js';
  import { fxRows, dragFx, FX_EDGE_PX } from './fx-edit.js';
  import { handEdits } from './owned-fx.js';
  import { sourceText } from './mods-tracked.js';
  import { trackerWord } from './mod-runs.js';
  import { followPeek } from './strength-follow.js';
  import { commitFx, selIds, trackedOf, shiftFx } from './commands-fx.js';
  import { modMenuItems } from './mod-menu.js';
  import { scriptOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live

  let { app } = $props();
  const labelOf = (e) => e.label || FX_KINDS[e.kind]?.label || e.kind;
  const fxColor = (k) => KIND[k]?.color ?? FX_KINDS[k]?.color ?? theme().txMut;
  const list = $derived(handEdits(listOf(app, 'fx')));
  const lay = $derived(fxRows(list));
  const minLen = () => Math.round(app.player.frameMs) || 100;
  let root = $state(), hover = $state.raw(null), drag = null, press = null, box = $state.raw(null);
  const isSel = (id) => id === tl.fx || tl.fxSel.includes(id);
  const cursor = $derived(hover?.part === 't0' || hover?.part === 't1' ? 'ew-resize' : hover ? 'grab' : 'crosshair');
  /** id -> what drives it (mods-tracked trackedBy) for the tracked ones; the rest are generated. */
  const tracked = $derived.by(() => { app.doc.fx; app.doc.ghosts; scriptOf(app, 'stroke'); trackingOf(app)?.runs; return untrack(() => trackedOf(app).by); });
  /** The label's tail: ' · tracked: SAM shaft · own run' / ' · tracked: balls · shot run' / ' · its own curve' (event kinds). */
  const how = (e) => knotText(e) + (!FX_KINDS[e.kind]?.event ? '' : tracked.get(e.id) ? ` · ${sourceText(tracked.get(e.id), trackerWord)}` : ' · generated');
  /** A knotting's mode (lib/fx knotMode; paw-x11iy: a Knotting is cycles, a Tie one knot, an Untie unknot). */
  const knotText = (e) => { if (e.kind !== 'knotting') return ''; const m = knotMode(e.params); return ` · ${m === 'single' ? 'one knot' : m}`; };

  // paw-bg90: spurts closer than their diamonds are thinned (lod.js thin, a selected one always): a row of diamonds at a
  // whole-video zoom, never a bar. Only the drawn ones take the pointer (hitAt / anyAt); zoom in for the others.
  let shownPts = new Set();
  function thinPoints(w, rh) {
    const r = Math.max(3, Math.min(6, rh / 2 - 1)), byRow = new Map();
    for (const e of list) if (isPointFx(e)) { const k = lay.row.get(e.id); byRow.set(k, [...(byRow.get(k) || []), e]); }
    shownPts = new Set();
    for (const g of byRow.values()) {
      const keep = thin(g.map((e) => { const x = X(app.view, w, e.t0); return { x0: x - r, x1: x + r, force: isSel(e.id) }; }), 1);
      g.forEach((e, k) => { if (keep[k]) shownPts.add(e.id); });
    }
  }
  function paint(ctx, w, h) {
    const T = theme(), v = app.view, rh = h / lay.rows;
    thinPoints(w, rh);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    for (const e of list) {
      const x0 = X(v, w, e.t0), x1 = X(v, w, e.t1);
      if (x1 < -6 || x0 > w + 6) continue;
      if (isPointFx(e)) {   // a spurt: a diamond on its frame, not a block
        if (!shownPts.has(e.id)) continue;
        const cy = lay.row.get(e.id) * rh + rh / 2, r = Math.max(3, Math.min(6, rh / 2 - 1)), sel = isSel(e.id);
        ctx.globalAlpha = e.muted ? 0.35 : 1;
        ctx.beginPath(); ctx.moveTo(x0, cy - r); ctx.lineTo(x0 + r, cy); ctx.lineTo(x0, cy + r); ctx.lineTo(x0 - r, cy); ctx.closePath();
        if (e.baked) { ctx.strokeStyle = fxColor(e.kind); ctx.lineWidth = 1.5; ctx.stroke(); } else { ctx.fillStyle = fxColor(e.kind); ctx.fill(); }   // baked: hollow
        if (sel) { ctx.strokeStyle = T.txHi; ctx.lineWidth = 1.5; ctx.stroke(); }
        ctx.globalAlpha = 1;
        continue;
      }
      const a = Math.max(0, x0), b = Math.min(w, x1), c = fxColor(e.kind), sel = isSel(e.id), y = lay.row.get(e.id) * rh, bh = rh - 1;
      ctx.globalAlpha = e.muted ? 0.35 : 1;
      if (!e.baked) { ctx.fillStyle = rgba(c, sel ? 0.42 : 0.24); ctx.fillRect(a, y + 1, b - a, bh - 1); }   // baked: hollow (in the axis already)
      else { ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, y + 1.5, b - a - 1, bh - 2); }
      ctx.fillStyle = c; ctx.fillRect(a, y + bh - 1, b - a, 1.5);
      if (x0 >= 0) ctx.fillRect(x0, y + 1, 2, bh - 1);
      if (x1 <= w) ctx.fillRect(x1 - 2, y + 1, 2, bh - 1);
      if (sel) { ctx.strokeStyle = T.txHi; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, y + 1.5, b - a - 1, bh - 2); }
      if (!e.baked && !e.muted && x1 - x0 > 16 && rh >= 8) {   // paw-r9nh: the strength envelope drawn on the block (flat: nothing)
        const p = fxParams(e);
        if (!envFlat(p)) {
          ctx.strokeStyle = c; ctx.lineWidth = 1.25; ctx.beginPath();
          for (let k = 0; k <= 40; k++) { const xx = x0 + ((x1 - x0) * k) / 40, yy = y + bh - 2 - (bh - 4) * strength(k / 40, p) * (1 - p.follow / 2); k ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
          ctx.stroke();
        }
      }
      const kv = e.kind === 'knotting' && !e.muted ? machineKnots?.verdict(app, e.t0, e.t1) : null;
      if (kv && !kv.ok && x1 - 12 > a) {   // the Machine says this knot would not go in: a warning glyph at its end
        const gx = Math.min(b, x1) - 9, gy = y + rh / 2;
        ctx.fillStyle = T.warn; ctx.beginPath(); ctx.moveTo(gx, gy - 5); ctx.lineTo(gx + 5, gy + 4); ctx.lineTo(gx - 5, gy + 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = T.bg; ctx.fillRect(gx - 0.75, gy - 2, 1.5, 3.5); ctx.fillRect(gx - 0.75, gy + 2.25, 1.5, 1.25);
      }
      if (rh >= 10) {   // paw-tog0: its name while three letters and an ellipsis fit (lod.js fitText)
        ctx.font = font(Math.min(10, rh - 2), false, sel ? 600 : 400); ctx.fillStyle = sel ? T.txHi : T.txVal;
        const txt = fitText(ctx, (e.label || FX_KINDS[e.kind]?.label || e.kind) + (e.muted ? ' · muted' : e.baked ? ' · baked' : how(e)), b - a - 10);
        if (txt) ctx.fillText(txt, a + 6, y + rh / 2);
      }
      ctx.globalAlpha = 1;
    }
    const groups = new Map();   // linked modifiers: a thin line along the top from the first member to the last, a tick at each
    for (const e of list) if (e.link) groups.set(e.link + '|' + e.kind, [...(groups.get(e.link + '|' + e.kind) || []), e]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const xs = g.map((e) => X(v, w, (e.t0 + e.t1) / 2)), lo = Math.min(...xs), hi = Math.max(...xs);
      if (hi < 0 || lo > w) continue;
      ctx.fillStyle = rgba(fxColor(g[0].kind), 0.8);
      ctx.fillRect(Math.max(0, lo), 0, Math.min(w, hi) - Math.max(0, lo), 1);
      for (const x of xs) ctx.fillRect(x - 0.5, 0, 1, 4);
    }
    if (box) {
      const a = X(v, w, Math.min(box.t0, box.t1)), b = X(v, w, Math.max(box.t0, box.t1));
      ctx.fillStyle = T.txHi; ctx.globalAlpha = 0.08; ctx.fillRect(a, 0, b - a, h); ctx.globalAlpha = 1;
      ctx.strokeStyle = T.txHi; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, 0.5, b - a - 1, h - 1);
    }
    drawRange(ctx, v, w, h, app.doc.range);
  }

  /** The part of one under the pointer, in the sub-row under it. */
  function hitAt(e) {
    const el = root?.querySelector('canvas');
    if (!el) return null;
    const r = el.getBoundingClientRect(), row = Math.floor(((e.clientY - r.top) / Math.max(1, r.height)) * lay.rows), x = e.clientX - r.left;
    const inRow = list.filter((it) => lay.row.get(it.id) === row);
    let best = null, bd = FX_EDGE_PX;   // spurt markers first (a point has no edges: the whole marker moves it)
    for (const it of inRow) if (isPointFx(it) && shownPts.has(it.id)) { const d = Math.abs(X(app.view, r.width, it.t0) - x); if (d < bd) { bd = d; best = it; } }
    return best ? { item: best, part: 'body' } : hitInterval(inRow.filter((it) => !isPointFx(it)), app.view, r.width, x, FX_EDGE_PX);
  }
  /** What a box from t0 to t1 touches: the drag on empty space, B and C (lib/selmodal.js). */
  const boxHits = (a, b) => spansIn(list, a, b).map((x) => x.id);
  const pick = (ids) => { tl.fxSel = ids; tl.fx = ids[0] ?? null; };
  const select = { box: (t0, _y0, t1, _y1, mode) => pick(combineIds(selIds(app), boxHits(t0, t1), mode)) };
  /** The hover's lines: what it is and what drives it, its span, then the gestures. */
  const hoverText = (_t, _x, ev) => {
    const e = ev ? hitAt(ev)?.item : null;
    if (!e) return '';
    const kv = e.kind === 'knotting' && machineKnots ? machineKnots.text(machineKnots.verdict(app, e.t0, e.t1)) : '';
    return [`${FX_KINDS[e.kind]?.label ?? e.kind}${e.muted ? ' · muted' : how(e)}`, isPointFx(e) ? fmtMs(e.t0) : `${fmtMs(e.t0)} to ${fmtMs(e.t1)}`, 'Double-click: curve · right-click: more', ...(kv ? [`Machine: ${kv}`] : [])].join('\n');
  };

  const help = (_t, _x, e) => { const it = hitAt(e)?.item; return it ? { hit: 'edits.item', name: FX_KINDS[it.kind]?.label } : { hit: 'edits.empty' }; };   // F1

  // one drag at a time: tl.draft.fx while moving, ONE app.transact on release; other modifiers never move (layers)
  /** paw-r9nh: the stroke's turns in view join the snap targets (an edge lands on a turn by default; Shift: free, on frames). */
  const snapFor = (w, ev, id = null) => modSnap(app, w, ev, (x) => x.o?.id === id);
  function down(e) {
    if (e.button !== 0) return;
    const el = e.currentTarget, w = el.clientWidth, hit = hitAt(e), x0 = localX(e, el);
    press = { hit, t: xToMs(app.view, w, x0), shift: e.shiftKey };
    if (!hit) {   // a box once it moves (a click stays a click: up)
      box = { t0: press.t, t1: press.t, el, w, x0, moved: false, mode: e.shiftKey ? 'add' : e.ctrlKey || e.metaKey ? 'sub' : 'replace', sel0: selIds(app) };
      el.setPointerCapture?.(e.pointerId);
      return;
    }
    let it = hit.item, dup = false;
    if (e.altKey) {   // paw-r9nh: Alt+drag a modifier = a copy follows the pointer, the original stays (its spurts stay with it)
      it = { ...it, id: newId('fx') }; delete it.baked;
      dup = true;
    }
    // a press on an effect of the selection keeps it (a body drag moves them all, a click collapses it to this one)
    const group = !dup && !e.shiftKey && hit.part === 'body' && tl.fxSel.length > 1 && tl.fxSel.includes(it.id) ? selIds(app) : null;
    if (!e.shiftKey && !group) { tl.fx = it.id; tl.fxSel = []; }
    const part = dup ? 'body' : hit.part, id = it.id;
    const plan = (t, ev, dt) => {   // on the doc's effects as they are now, an Alt+drag's copy in
      const doc = app.doc.fx || [], fx = dup ? [...doc, it].sort((a, b) => a.t0 - b.t0) : doc, cur = fx.find((x) => x.id === id) ?? it, sc = snapFor(w, ev, id), o = { dur: durOf(app), minLen: minLen(), inner: !dup };
      const s = part === 'body' ? snapDelta([cur.t0, cur.t1], dt, sc.targets, sc.tol, sc.frameMs) : snapTime(t, sc.targets, sc.tol, sc.frameMs);
      const next = group ? shiftFx(fx, group, s.dt, o.dur).list : dragFx(fx, id, part, { ...o, dt: s.dt, t: s.t });
      tl.snap = s.target && { t: s.target.t, label: s.target.label };
      return next === doc ? null : next;
    };
    drag = { it, dup, orig: hit.item.id, group, d: draftDrag({ app, key: 'fx', el, e, plan, at: (l) => l.find((x) => x.id === id)?.[part === 't1' ? 't1' : 't0'],
      commit: (l) => commitFx(app, `${dup ? 'Duplicate' : part === 'body' ? 'Move' : 'Resize'} ${group ? 'hand edits' : labelOf(it)}`, l) }) };
    el.setPointerCapture?.(e.pointerId);
  }
  function move(e) {
    if (box) {   // a drag on empty space: everything the box touches, combined with the selection by the key held
      const x = localX(e, box.el);
      if (!box.moved && Math.abs(x - box.x0) < CLICK_PX) return;
      const t = xToMs(app.view, box.w, x);
      box = { ...box, t1: t, moved: true };
      pick(combineIds(box.sel0, boxHits(box.t0, t), box.mode));
      return;
    }
    if (drag) return drag.d.move(e);
    const h = hitAt(e), next = h ? { id: h.item.id, part: h.part } : null;
    if (next?.id !== hover?.id || next?.part !== hover?.part) hover = next;
  }
  function up(e) {
    const p = press, d = drag; press = null; drag = null;
    const b = box;
    box = null;
    if (b?.moved || (b && b.mode !== 'replace')) return;   // a box, or Shift / Ctrl+click on empty space (nothing)
    if (b) { clickEmpty(app, p.t); return; }
    if (!d || d.d.end(e)) return;
    if (p?.shift) {   // Shift+click: add to / take out of the selection
      const id = d.it.id, cur = tl.fxSel.length ? tl.fxSel : tl.fx ? [tl.fx] : [];
      tl.fxSel = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      tl.fx = tl.fxSel.includes(id) ? id : tl.fxSel[0] ?? null;
      return;
    }
    if (d.dup) { tl.fx = d.orig; return; }   // an Alt+click: nothing copied
    if (d.group) { tl.fx = d.it.id; tl.fxSel = []; }
    clickItem(app, d.it);   // the playhead to its start, its range
  }
  function dbl(e) { const hit = e.button === 0 && hitAt(e)?.item; if (hit) app.commands.run('timeline.fx.curve', { id: hit.id }); }
  function cancel() { if (box?.moved) pick(box.sel0); drag?.d.cancel(); drag = null; press = null; box = null; }
  function menu(e) {
    e.preventDefault();
    const r = root.getBoundingClientRect(), t = xToMs(app.view, r.width, e.clientX - r.left), at = Math.round(app.player.snap ? app.player.snap(t) : t);
    const fx = hitAt(e)?.item, run = (id, args) => () => app.commands.run(id, args);
    if (!fx) return;
    if (!tl.fxSel.includes(fx.id)) tl.fxSel = [];
    tl.fx = fx.id;
    const n = selIds(app).length;
    showContextMenu(e, [
      { section: n > 1 ? `${n} hand edits` : `${labelOf(fx)} ${fmtMs(fx.t0)}${isPointFx(fx) ? '' : ` to ${fmtMs(fx.t1)}`}` },
      ...modMenuItems(app, fx, { t: at }),
      { separator: true },
      n > 1 ? { label: 'Delete this one', tip: 'Delete removes all that are selected', run: run('timeline.fx.remove', { id: fx.id }) }   // Delete takes the whole selection: its key belongs to that, not to this one
        : { label: 'Delete', tip: fx.kind === 'orgasm' ? 'With its spurts' : 'Undo brings it back', shortcut: app.commands.keysFor('lanes.delete')?.[0], run: run('timeline.fx.remove', { id: fx.id }) },
    ], { source: root, ...peekOf(fx.id) });
  }
  /** The menu's hover preview (strength-follow.js followPeek): the picker row under the pointer plays. */
  const peekOf = (id) => { const pk = followPeek(app, id); return { onactive: pk.onactive, onclose: pk.onclose }; };

</script>

<div class="fx" bind:this={root} role="presentation" ondblclick={dbl} onpointerleave={() => { hover = null; }}>
  <CanvasLane {app} lane="fx" label="Hand edits" {paint} {cursor} {hoverText} {help} {select}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} oncontextmenu={menu} />
</div>

<style>
  .fx { position: absolute; inset: 0; }
</style>
