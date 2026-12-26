<script>
  // ModHandles {app, axis, geom}: the selected modifier's parameters as handles ON the stroke window (paw-1292.6; a
  // stroke-window layer, app/plugins.js strokeOverlays). The handles come from lib/fx-handles.js (the glyph tells the drag
  // axis); a drag is ONE undo step (app.begin on the first move, the live final follows, commit on release); Shift = fine
  // (a tenth); double-click a handle = that parameter back to its default. A Join sits on every cut: the marker at the foot
  // of each cut selects it (CutLinesLane, paw-7h8im: under every handle; its handles here: the fades, the meet triangle on a track
  // at the plot's bottom). The press takes the nearest handle and that one is painted on top (lane-stack.js).
  // Task 4.7: with no modifier or Join selected, the selected mark's owned effect (a knotting, a throbbing, a tie's knot, a spurt:
  // tl.mark, owned-fx.js ownedBy) shows its handles here, over the strokes they shape. An owned effect's times are its owner's:
  // its span handles are left out and a drag writes its params only. A drag's playhead follows the handle's time (interact.js)
  // when the drag moves it in time (fx-edit.js handleTimeAfter); else it stays where the handle sits.
  // A Tie / Untie's knot: its pop handle is the moment (owned-fx.js knotMoment): a drag moves the moment as the Actions row does
  // (action-rail.js snapPlan: frames, the row's snaps, Shift none), its knot following, one "Move Tie" step.
  // Spurts (owner, Dec 18): with a spurt or an Orgasm selected, every spurt in play shows its diamond (its frame and velocity: a
  // drag writes that spurt) and its length pill (the kicks: a drag writes its parent Orgasm, so all its spurts, or a spurt under
  // none itself). In play: a spurt's shot's spurts (no shots: its Orgasm's), an Orgasm's own spurts. Each handle carries
  // `fx` (the effect it writes) and `gp` (the spurt's params as they play: what its set() reads at the grab).
  import { untrack } from 'svelte';
  import { FX_KINDS, fxParams, fxSchema, envOf, isPointFx, isPushFx, parentOf, moveDot, addDot, withPath, driveOf, envDots } from '../../lib/fx.js';
  import { handlesOf, splitPatch, TRACK_PX, pushDots, pathPatch, smoothPath, moveEnvDot, addEnvDot } from '../../lib/fx-handles.js';
  import { monotone } from '../../lib/fx-keys.js';
  import { posAt } from '../../lib/core/script.js';
  import { scriptOf } from '../../lib/script-of.js';
  import { finishOf, actingJoins, CEILING } from '../../lib/finish.js';
  import { gridOf, navGridOf, frameLen } from '../../lib/lane.js';
  import { tl } from './state.svelte.js';
  import { ownedBy, knotMoment } from './owned-fx.js';
  import { follower, rowSnap } from './interact.js';
  import { snapPlan, dragLabel } from './action-rail.js';
  import { markLabel } from './families.js';
  import { lookKind } from '../../lib/fx-looks.js';
  import { fieldMax, handlePatch, handleTimeAfter, spurtsInPlay, spurtHandlesOf, unitOf } from './fx-edit.js';
  import { modMenuItems } from './mod-menu.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import { bakedNote, trackedOf } from './commands-fx.js';
  import { tremoloTop, resetParams } from '../../lib/fx-kinds.js';
  import { notePulse, pulseStep } from './throb-mask.js';
  import { pressed, paintOrder, spread, labelSpot } from './lane-stack.js';
  import { lanes } from '../lanes/state.svelte.js';
  import { followWhy } from './strength-follow.js';
  
  let { app, axis = null, geom } = $props();
  let cv = $state(), hot = $state(null), drag = null, raf = 0;
  const on = $derived(axis === 'stroke');
  // the amount's strip along the top: lower on a short lane, clear of its edge so a dot at 100 % shows whole
  const STRIP = $derived({ y: 8, h: Math.min(24, Math.max(12, Math.round(geom.h * 0.16))) }), MARK = 7, TRACK_Y = 28;   // the Join marker sits inside the plot's bottom (CutLinesLane), the meet track above it
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  // ---- what is selected: a modifier (tl.fx) or a cut's join (tl.cut) ----
  const joins = $derived(on ? actingJoins(app.doc, app.doc.shots || []) : []);
  const cuts = $derived(joins.map((j) => j.at));   // a marker per acting Join (CutLinesLane paints and presses them)
  const sel = $derived.by(() => {
    if (!on) return null;
    if (tl.fx) { const e = (app.doc.fx || []).find((x) => x.id === tl.fx); if (e && (FX_KINDS[e.kind])) return { e, p: fxParams(e) }; }
    if (tl.cut != null) { const j = joins.find((x) => Math.abs(x.at - tl.cut) <= 1); if (j) return { e: j, p: j.params }; }
    const o = ownedBy(app.doc.fx, tl.mark);   // the selected action's own effect
    return o && FX_KINDS[o.kind] ? { e: o, p: fxParams(o) } : null;
  });
  const base = $derived(on ? scriptOf(app, 'stroke') : []);
  const owned = (q) => sel?.e.on && (q.id === 't0' || q.id === 't1');   // an owned effect's span is its owner's
  const moment = $derived(sel ? knotMoment(sel.e, app.doc.marks) : null);
  const hctx = $derived({ base, frameMs: frameLen(gridOf(app.player)) || 1000 / 30, win: held ? held.win : winOf(sel?.e) });
  // a drag holds where the handles were set apart and which part of the span they sit in: nothing moves but what he moves
  let held = $state.raw(null);
  /** The part of e's span in view, null when it is all of it or a sliver. */
  function winOf(e) {
    if (!e || e.t1 - e.t0 < 1) return null;
    const v0 = geom.T(geom.left ?? 0), v1 = geom.T(geom.w), t0 = Math.max(e.t0, v0), t1 = Math.min(e.t1, v1);
    return (t0 > e.t0 || t1 < e.t1) && t1 - t0 > 0.25 * (v1 - v0) ? { t0, t1 } : null;
  }
  const acting = $derived(sel && isPushFx(sel.e) ? trackedOf(app).list.find((x) => x.id === sel.e.id) : undefined);
  const spurtHandles = $derived(sel && (sel.e.kind === 'spurt' || sel.e.kind === 'orgasm') ? spurtHandlesOf(app.doc.fx || [], spurtsInPlay(app.doc.fx || [], app.doc.shots || [], sel.e), hctx) : []);
  // a Throb / Wink under a Throbbing / Winking: the parent's period and amount pills, dimmed (a drag writes the parent: `fx`, as a child spurt's length does)
  const parentHandles = $derived.by(() => {
    const par = sel && (sel.e.kind === 'throb' || sel.e.kind === 'wink') ? parentOf(app.doc.fx || [], sel.e) : null;
    if (!par) return [];
    const gp = fxParams(par);
    return handlesOf(par, gp, hctx).filter((q) => q.id === 'period' || q.id === 'amount').map((q) => ({ ...q, key: q.id, id: `parent:${q.id}`, fx: par, src: par, gp, dim: true }));
  });
  const handles = $derived(sel ? [...(sel.e.kind === 'spurt' ? [] : handlesOf(sel.e, sel.p, { ...hctx, acting, rateMax: tremoloTop(CEILING.minGapMs), followWhy: followWhy(app, sel.e, base) }).filter((q) => !owned(q))
    .map((q) => (moment && q.id === 'popAt' ? { ...q, moves: moment.id, label: `${markLabel(moment)} at ${(moment.t0 / 1000).toFixed(2)} s` } : q))), ...spurtHandles, ...parentHandles] : []);
  const shown = $derived(handles);   // paw-z1b9: the Range band's handles are RangeOverlay's (with nothing selected)
  // test builds only (dev/modifiers-look.mjs): where each handle is painted, in the layer's own px
  if (import.meta.env.VITE_TEST_ID) $effect(() => { window.__modHandles = { sel: sel?.e.id ?? null, at: shown.map((q) => ({ id: q.id, glyph: q.glyph, x: xOf(q), y: yOf(q) })), labels: said, cuts: cuts.map((c) => ({ c, x: geom.X(c), y: geom.h - MARK - 2 })) }; });

  // ---- where a handle is ----
  const trueY = (h) => (h.track != null ? geom.h - TRACK_Y : h.u != null ? STRIP.y + STRIP.h - h.u * STRIP.h : geom.Y(h.pos));
  const trueX = (h) => geom.X(h.t) + (h.track ?? 0) + (h.id === 'fadeL' && !sel?.p?.fadeL ? -8 : 0);
  /** Px each handle is set aside so that none covers another (lane-stack.js spread). */
  const aside = $derived.by(() => {
    if (held) return held.aside;
    const at = spread(shown.map((q) => ({ id: q.id, glyph: q.glyph, small: q.small, x: trueX(q), y: trueY(q) })), { left: geom.left ?? 0, right: geom.w, h: geom.h, ...(sel && !isPointFx(sel.e) && sel.e.kind !== 'join' ? { x0: geom.X(sel.e.t0), x1: geom.X(sel.e.t1) } : {}) });
    return new Map(shown.map((q) => { const [x, y] = at.get(q.id); return [q.id, [x - trueX(q), y - trueY(q)]]; }));
  });
  const xOf = (h) => trueX(h) + (aside.get(h.id)?.[0] ?? 0), yOf = (h) => trueY(h) + (aside.get(h.id)?.[1] ?? 0);

  // ---- the two lines a press adds a dot to: the amount over the span, a push's path ----
  const path = $derived(sel && isPushFx(sel.e) ? pushDots(sel.e, sel.p, base, acting) : []), env = $derived(sel && sel.e.kind !== 'join' && !isPointFx(sel.e) && !FX_KINDS[sel.e.kind].noEnv ? envDots(sel.e, sel.p) ?? [] : []);
  const tracked = (u) => posAt(base, sel.e.t0 + u * (sel.e.t1 - sel.e.t0)), pathAt = $derived(path.length > 1 ? monotone(path.map((d) => d[0]), path.map((d) => d[1] ?? tracked(d[0]))) : null), envAt = $derived(env.length ? envOf(sel.e, sel.p) : null);
  /** The line under (x, y): {what: 'path' | 'env', u}. */
  function lineAt(x, y) {
    if (!sel || (!pathAt && !envAt)) return null;
    const { t0, t1 } = sel.e, u = (geom.T(x) - t0) / Math.max(1, t1 - t0);
    if (u <= 0.005 || u >= 0.995 || geom.pointAt?.(x, y)) return null;   // a point of the script under it takes the press
    if (envAt && Math.abs(y - (STRIP.y + STRIP.h - envAt(u) * STRIP.h)) <= 5) return { what: 'env', u };
    return pathAt && Math.abs(y - geom.Y(pathAt(u))) <= 7 ? { what: 'path', u } : null;
  }
  function hit(x, y) {
    const h = pressed(shown, x, y, (q) => [xOf(q), yOf(q)], 14, geom.pointAt);   // 14 px: an 18 x 8 pill is small for a pen or a touch
    return h ? { h } : null;
  }
  const CURSOR = { hpill: 'ns-resize', vpill: 'ew-resize', dot: 'move', diamond: 'move', tri: 'ew-resize' };

  // ---- writes ----
  function write(patch, target = null) {
    const s = sel;
    if (!s) return;
    if (target) { app.doc.fx = handlePatch(app.doc.fx || [], target.id, patch); return; }
    if (s.e.kind === 'join') {
      const { params } = splitPatch(patch);
      const J = finishOf(app.doc).joins || {}, at = { ...(J.at || {}) }, k = s.e.key ?? s.e.at;
      at[k] = { ...(at[k] || {}), ...params };
      if ('tidy' in params) delete at[k].tidyWas;   // tidy set by hand: Fill this cut again has nothing to put back
      for (const q of Object.keys(at[k])) if (at[k][q] === undefined) delete at[k][q];
      app.doc.finish = { ...finishOf(app.doc), joins: { ...J, at } };
      return;
    }
    app.doc.fx = handlePatch(app.doc.fx || [], s.e.id, patch);
  }
  const label = (h = null) => (h?.fx ? (h.key === 'len' ? (h.fx.kind === 'orgasm' ? 'Spurts: length' : 'Spurt: length') : h.fx.kind === 'spurt' ? 'Spurt' : `Modifier: ${FX_KINDS[h.fx.kind]?.label ?? h.fx.kind}`) : sel.e.kind === 'join' ? `Join at ${(sel.e.at / 1000).toFixed(1)} s` : `Modifier: ${FX_KINDS[sel?.e.kind]?.label ?? ''}`);

  // ---- gestures (LaneView asks these first) ----
  export function hover(e, x, y) {
    if (!on || drag) return null;
    const r = hit(x, y);
    const id = r?.h.id ?? null;
    if (id !== hot) { hot = id; paint(); }
    return r ? (r.h.click ? 'pointer' : CURSOR[r.h.glyph]) : lineAt(x, y) ? 'copy' : null;
  }
  /** F1: the handle of the selected modifier there, or its line: 'mod.<kind>.<handle>' (features/help/topics-modifiers.js) */
  export function help(x, y) {
    const h = on ? hit(x, y)?.h : null, L = !h && on ? lineAt(x, y) : null, id = h?.key ?? h?.id;
    if (!h && !L) return null;
    const what = L ? (L.what === 'path' ? 'dot' : 'env') : h.pulse ? 'pulse' : id === 't0' || id === 't1' ? 'edge' : id.replace(/^(env|dot)\d+$/, '$1').replace(/^strength(Lo|Hi)$/, 'follow');
    return { hit: `mod.${lookKind(h?.src ?? sel.e)}.${what}` };
  }
  export function leave() { if (hot) { hot = null; paint(); } }   // LaneView: the pointer left this layer
  export function down(e, x, y) {
    if (!on) return false;
    const r = hit(x, y), L = r || e.shiftKey || e.ctrlKey || e.altKey ? null : lineAt(x, y);
    if (!r && !L) return false;
    const h = r ? r.h : newDot(L, x, y);
    if (!h) return false;
    held = { aside, win: hctx.win };
    drag = { h, x0: x, y0: y, grab: { t: h.t, pos: h.pos ?? 50, u: h.u ?? 0, px: h.track ?? 0, p: h.gp ?? sel?.p }, group: null, head: follower(app), T: h.moves ? app.doc.timeline : null };
    if (L) { drag.group = app.begin(`${label(h)}: dot added`); drag.pending = null; write(drag.last = h.set({ t: h.t, pos: h.pos, u: h.u }, drag.grab)); if (sel.e.baked) app.toast(bakedNote(app, sel.e)); }
    return true;
  }
  /** A dot on the line under the press, dragged on in the same press: the handle it becomes. null: no more fit. */
  function newDot({ what, u }, x, y) {
    const e = sel.e, push = what === 'path', D = push ? path : env, v = push ? pathAt(u) : envAt(u), N = (push ? addDot : addEnvDot)(D, u, v), i = N.findIndex((d) => !D.includes(d));
    if (N === D || i < 0) return null;
    const at = (to) => (to.t - e.t0) / (e.t1 - e.t0), t = e.t0 + u * (e.t1 - e.t0);
    return { id: push ? `dot${i}` : `env${i}`, glyph: 'dot', t, ...(push ? { pos: v } : { u: v }), set: push ? (to) => pathPatch(moveDot(N, i, at(to), to.pos)) : (to) => ({ $env: moveEnvDot(N, i, at(to), to.u) }) };
  }
  export function move(e, x, y) {
    if (!drag) return;
    const d = drag, k = e.shiftKey ? 0.1 : 1, dx = (x - d.x0) * k, dy = (y - d.y0) * k;
    if (d.h.moves) {   // the moment: planned on the marks as they were at the press, so each move is from there
      const id = d.h.moves, m = d.T.marks.find((q) => q.id === id);
      const r = snapPlan(d.T, { id, part: 'body', at: d.grab.t }, geom.T(geom.X(d.grab.t) + x - d.x0), navGridOf(app.player), rowSnap(app, geom.w, e, (q) => q.o.id === id));
      tl.snap = r.snap ? { t: r.snap.t, label: r.snap.label } : null;
      d.group ??= app.begin(dragLabel(m, 'body'));
      app.doc.marks = r.marks ?? d.T.marks;
      d.head.to(app.doc.marks.find((q) => q.id === id)?.t0);
      return;
    }
    if (d.h.click) { d.moved = Math.max(d.moved ?? 0, Math.hypot(x - d.x0, y - d.y0)); return; }   // a click handle (Wriggle's direction): a drag does nothing
    const to = { t: geom.T(geom.X(d.grab.t) + dx), pos: geom.P(geom.Y(d.grab.pos) + dy), u: d.grab.u - dy / STRIP.h, px: d.grab.px + dx };
    const patch = d.h.set(to, d.grab);
    if (!d.group) { d.group = app.begin(d.h.pulse ? pulseStep(sel.e).move : label(d.h)); if (sel.e.baked) app.toast(bakedNote(app, sel.e)); }
    d.pending = patch; d.last = patch;
    d.head.to((d.h.fx && d.h.fx !== d.h.src ? null : handleTimeAfter(d.h.src ?? sel.e, d.h.key ?? d.h.id, patch, hctx)) ?? d.grab.t);
    raf ||= requestAnimationFrame(() => { raf = 0; if (drag?.pending) { write(drag.pending, drag.h.fx); drag.pending = null; } });
  }
  export function up() {
    const d = drag;
    drag = null; held = null;
    d?.head.end();
    if (d?.T) tl.snap = null;
    if (d?.h.click && sel) { if ((d.moved ?? 0) >= 3) return; const k = sel.e.kind; app.transact(`Modifier: ${FX_KINDS[k]?.label ?? k}`, () => write(d.h.click())); return; }
    if (!d?.group) return;
    cancelAnimationFrame(raf); raf = 0;
    if (d.pending) write(d.pending, d.h.fx);
    d.group.commit();
    // paw-5q927: his weakest / strongest drags into the usage log, as the source picks (strength-follow.js setFollow)
    if (d.h.id === 'strengthLo' || d.h.id === 'strengthHi') { const R = sel && driveOf((app.doc.fx || []).find((x) => x.id === sel.e.id) ?? sel.e)[FX_KINDS[sel.e.kind].strength?.key]; if (R) app.usage?.note?.('timeline:fx.strength', { kind: sel.e.kind, from: R.src, lo: R.lo, hi: R.hi }); }
    if (d.h.pulse) { const add = d.last?.edits?.find((x) => !(d.grab.p.edits || []).includes(x)); notePulse(app, sel?.e, d.h.pulse, 'move', add ? add.to : d.h.pulse.from); }
  }
  export function cancel() { const d = drag; drag = null; held = null; cancelAnimationFrame(raf); raf = 0; d?.group?.cancel(); d?.head.cancel(); if (d?.T) tl.snap = null; }
  export function dbl(e, x, y) {
    const r = on ? hit(x, y) : null;
    if (!r || !sel) return false;
    if (r.h.click) return true;   // a click handle: its clicks did the work
    if (r.h.dbl) {   // paw-059jm: a pulse of the mask's: double-click deletes it
      const e = sel.e;
      if (!r.h.pulse) { app.transact(`${label(r.h)}: dot removed`, () => write(r.h.dbl())); return true; }   // paw-bmlb6: a dot of a push's path
      app.transact(pulseStep(e).delete, () => write(r.h.dbl()));
      notePulse(app, e, r.h.pulse, 'delete');
      return true;
    }
    return resetHandle(r.h);
  }
  /** The params a handle writes (its patch with the handle put where it is, the span's edges aside). */
  const keysOf = (h) => Object.keys(splitPatch(h.set({ t: h.t, pos: h.pos ?? 50, u: h.u ?? 0, px: 0 }, { t: h.t, pos: 50, u: 0, px: 0, p: h.gp ?? sel.p })).params);
  function resetHandle(h) {
    const keys = keysOf(h);
    if (h.reset) { app.transact(`${label(h)}: back to default`, () => write(h.reset, h.fx)); return true; }
    if (!keys.length) return true;
    const k = h.fx?.kind ?? sel.e.kind;
    app.transact(`${label(h)}: back to default`, () => write(resetParams(k, keys, { minGapMs: CEILING.minGapMs }), h.fx));
    return true;
  }
  const AMOUNT_OF = new Set(['at', 'amount']);   // a moment's own size: its amount label
  const AS_TRACKED = new Set(['lo', 'hi', 'loEnd', 'hiEnd']);   // Reshape's band: null = the strokes' own
  /** The one param a typed value goes to: the handle's own id when its patch has it, else its only one. null: more than one. */
  const keyOfHandle = (h) => { const ks = keysOf(h); return ks.includes(h.key ?? h.id) ? (h.key ?? h.id) : ks.length === 1 ? ks[0] : null; };
  const specOf = (h, key) => { const kind = h.fx?.kind ?? sel.e.kind, s = fxSchema(kind).find((q) => q.key === key); return s && { ...s, max: fieldMax(kind, s) }; };
  // right-click on a handle: back to default, as tracked, type a value, delete a pulse, then the effect's own rows
  export function menu(e, x, y) {
    const r = on && !drag && sel ? hit(x, y) : null, L = !r && on && !drag ? lineAt(x, y) : null;
    if (L?.what === 'path') {   // the line of a push itself: the whole path
      showContextMenu(e, [{ label: 'Add a dot here', tip: 'A dot on the line, to drag', run: () => { const h = newDot(L); if (h) app.transact(`${label()}: dot added`, () => write(h.set(h, h))); } }, ...pathItems(), { separator: true }, ...modMenuItems(app, sel.e)], { source: cv?.parentElement });
      return true;
    }
    if (!r) return false;
    const h = r.h, k = h.fx?.kind ?? sel.e.kind, key = h.click || h.num ? null : keyOfHandle(h), spec = h.num ?? (key && specOf(h, key));
    showContextMenu(e, [
      { section: h.label ?? (h.id === 't0' ? 'Start' : h.id === 't1' ? 'End' : h.id) },
      ...(h.click || h.id.startsWith('dot') ? [] : [{ label: 'Back to default', tip: 'Put this value back to its default', disabled: !h.reset && !keysOf(h).length, run: () => resetHandle(h) }]),
      ...(k === 'shape' && AS_TRACKED.has(h.id) ? [{ label: 'As tracked', tip: 'Follow the strokes as tracked', disabled: !!h.asis, run: () => app.transact(`${label(h)}: as tracked`, () => write({ [h.id]: undefined })) }] : []),
      ...(spec ? [{ label: 'Type a value…', tip: 'Enter the number', run: () => openTyper(h, key, spec) }] : []),
      ...(h.tracked ? [{ label: 'As tracked here', tip: 'Follow the strokes as tracked at this dot', run: () => app.transact(`${label(h)}: as tracked`, () => write(h.tracked())) }] : []),
      ...(h.dbl && !h.pulse ? [{ label: 'Remove this dot', tip: 'Take it off the line', shortcut: 'Double-click', run: () => app.transact(`${label(h)}: dot removed`, () => write(h.dbl())) }] : []),
      ...(h.id.startsWith('dot') ? pathItems() : []),
      ...(h.pulse && h.dbl ? [{ label: 'Delete this pulse', tip: 'Remove it from the pulses', run: () => { const e2 = sel.e; app.transact(pulseStep(e2).delete, () => write(h.dbl())); notePulse(app, e2, h.pulse, 'delete'); } }] : []),
      ...(sel.e.kind !== 'join' && !h.fx ? [{ separator: true }, ...modMenuItems(app, sel.e)] : []),
    ], { source: cv?.parentElement });
    return true;
  }
  /** What a right-click on a push's path offers for all of it. */
  const pathItems = () => [{ label: 'Smooth', tip: 'The same move with one dot fewer', disabled: path.length < 3, run: () => app.transact(`${label()}: smooth`, () => write(pathPatch(smoothPath(path, tracked)))) },
    { label: 'Follow the motion again', tip: 'Drop the dots and play the motion under it', disabled: !sel.p.path, run: () => app.transact(`${label()}: follow the motion`, () => { app.doc.fx = app.doc.fx.map((x) => (x.id === sel.e.id ? withPath(x, null) : x)); }) }];
  // "Type a value…": a number field at the handle (the value in the twin's units: a share as a percent); Enter writes it, Esc or a click away closes it
  let typing = $state(null);
  function openTyper(h, key, spec) {
    const { scale } = unitOf(spec.unit), cur = h.num ? h.num.value : (h.gp ?? sel.p)[key];
    typing = { h, key, spec, scale, v: cur == null ? 0 : cur * scale, x: xOf(h), y: yOf(h) };
  }
  function typed(v) {
    const t = typing;
    typing = null;
    if (!t || !Number.isFinite(v)) return;
    const { h, key, spec, scale } = t, val = Math.min(spec.max ?? Infinity, Math.max(spec.min ?? -Infinity, Math.round(v / scale / (spec.step || 0.01)) * (spec.step || 0.01)));
    app.transact(`${label(h)}: ${key ?? h.label}`, () => write(h.num ? h.num.put(Math.round(val * 1e4) / 1e4) : { [key]: Math.round(val * 1e4) / 1e4 }, h.fx));
  }

  // ---- painting ----
  $effect(() => { shown; sel; cuts; geom; hot; aside; untrack(paint); });
  // what a drag does here, in the status bar's hint while the pointer is on this lane (it used to be drawn over the strokes)
  const over = $derived(!!sel && lanes(app).hover?.axis === axis);
  const say = $derived.by(() => {
    if (!over) return null;
    const q = shown.find((x) => x.id === hot), name = sel.e.kind === 'join' ? `Join at ${(sel.e.at / 1000).toFixed(1)} s · ${sel.p.type}` : FX_KINDS[sel.e.kind].label;
    if (q?.click) return `${name} · ${q.label}`;
    if (q) return `${name} · ${q.label ?? (q.id === 't0' ? 'start' : 'end')} · drag it · Shift: fine · double-click: ${q.dbl ? 'remove' : 'back to default'} · right-click: more`;
    return `${name} · drag a handle${path.length ? ' · click its line: add a dot' : ''} · right-click a handle: more`;
  });
  $effect(() => { const text = say; untrack(() => { if (text) tl.hint = { lane: 'mods', text }; else if (tl.hint?.lane === 'mods') tl.hint = null; }); });
  $effect(() => () => { if (tl.hint?.lane === 'mods') tl.hint = null; });
  function rgba(c, a) {
    if (c.startsWith('#')) { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
    return c;
  }
  function glyph(g, kind, x, y, color, state, r = 6) {
    g.save();
    g.lineWidth = 2; g.strokeStyle = state === 'drag' ? css('--intent') : color; g.fillStyle = css('--bg-card'); g.setLineDash(state === 'drag' ? [3, 2] : []);
    g.shadowColor = rgba(css('--bg-sunken'), 0.65); g.shadowBlur = 3; g.shadowOffsetY = 1;
    g.beginPath();
    if (kind === 'dot') g.arc(x, y, r, 0, 7);
    else if (kind === 'hpill') g.roundRect(x - 9, y - 4, 18, 8, 4);
    else if (kind === 'vpill') g.roundRect(x - 4, y - 9, 8, 18, 4);
    else if (kind === 'diamond') { g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y); g.closePath(); }
    else if (kind === 'tri') { g.moveTo(x, y - 7); g.lineTo(x + 7, y + 5); g.lineTo(x - 7, y + 5); g.closePath(); }
    g.fill(); g.shadowColor = 'transparent'; g.stroke();
    if (state) { g.setLineDash([]); g.lineWidth = 1; g.strokeStyle = css('--highlight'); g.beginPath(); if (kind === 'dot') g.arc(x, y, 9, 0, 7); else g.roundRect(x - 12, y - 12, 24, 24, 4); g.stroke(); }
    g.restore();
  }
  function text(g, s, b, color) {
    g.fillStyle = rgba(css('--bg'), 0.85); g.fillRect(b.x0, b.y0, b.x1 - b.x0, 16);
    g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(s, b.x0 + 3, b.y0 + 8);
  }
  let said = [];   // the labels last painted (test builds)
  function paint() {
    if (!cv) return;
    const { w, h, dpr } = geom, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!on || !sel) return;
    const { e, p } = sel, color = FX_KINDS[e.kind]?.color || css('--reality'), x0 = geom.X(e.t0), x1 = geom.X(e.t1);
    // span tint and the strength strip
    if (!isPointFx(e) && e.kind !== 'join') {
      g.fillStyle = rgba(color, 0.06); g.fillRect(x0, 0, x1 - x0, h);
      g.strokeStyle = rgba(color, 0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 0.5, 0); g.lineTo(x0 + 0.5, h); g.moveTo(x1 - 0.5, 0); g.lineTo(x1 - 0.5, h); g.stroke();
      if (!FX_KINDS[e.kind]?.noEnv) {
        g.fillStyle = rgba(color, 0.08); g.fillRect(x0, STRIP.y, x1 - x0, STRIP.h);
        g.beginPath(); g.moveTo(x0, STRIP.y + STRIP.h);
        const n = Math.max(2, Math.min(200, Math.round((x1 - x0) / 4)));
        const f = envOf(e, p);
        for (let k = 0; k <= n; k++) g.lineTo(x0 + ((x1 - x0) * k) / n, STRIP.y + STRIP.h - f(k / n) * STRIP.h);
        g.lineTo(x1, STRIP.y + STRIP.h); g.closePath(); g.fillStyle = rgba(color, 0.18); g.fill();
        g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath();
        for (let k = 0; k <= n; k++) { const xx = x0 + ((x1 - x0) * k) / n, yy = STRIP.y + STRIP.h - f(k / n) * STRIP.h; k ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }
        g.stroke();
      }
    }
    if (pathAt) {   // a push's path, the line its dots are on
      g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath();
      const u0 = path[0][0], u1 = path.at(-1)[0], n = Math.max(8, Math.min(300, Math.round((x1 - x0) / 3)));
      for (let k = 0; k <= n; k++) { const u = u0 + ((u1 - u0) * k) / n, xx = x0 + (x1 - x0) * u, yy = geom.Y(pathAt(u)); k ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }
      g.stroke();
    }
    if (e.kind === 'shape' && (p.lo != null || p.hi != null)) {   // the depth band as a dashed trapezoid
      const hs = Object.fromEntries(handles.map((q) => [q.id, q]));
      g.save(); g.setLineDash([6, 4]); g.strokeStyle = color; g.lineWidth = 1.2;
      for (const [a, b] of [['hi', 'hiEnd'], ['lo', 'loEnd']]) { g.beginPath(); g.moveTo(x0, geom.Y(hs[a].pos)); g.lineTo(x1, geom.Y(hs[b].pos)); g.stroke(); }
      g.restore();
    }
    if (e.kind === 'join') {
      const xc = geom.X(e.at);
      g.fillStyle = rgba(color, 0.12); g.beginPath(); g.moveTo(geom.X(e.at - p.fadeL), STRIP.y + STRIP.h); g.lineTo(xc, STRIP.y); g.lineTo(geom.X(e.at + p.fadeR), STRIP.y + STRIP.h); g.closePath(); g.fill();
      g.strokeStyle = css('--line-4'); g.lineWidth = 2; g.beginPath(); g.moveTo(xc - TRACK_PX / 2, h - TRACK_Y); g.lineTo(xc + TRACK_PX / 2, h - TRACK_Y); g.stroke();
      g.strokeStyle = css('--tx-hi'); g.lineWidth = 1; g.beginPath(); g.moveTo(xc + 0.5, 0); g.lineTo(xc + 0.5, h); g.stroke();
    }
    const marks = [], tags = [];
    for (const q of paintOrder(handles, drag?.h.id ?? hot)) {   // the one a press takes (hot) on top
      if (q.from != null) { g.strokeStyle = color; g.lineWidth = 1.2; g.beginPath(); g.moveTo(geom.X(q.from), yOf(q)); g.lineTo(xOf(q), yOf(q)); g.stroke(); }
      const x = xOf(q), y = yOf(q), st = drag?.h.id === q.id ? 'drag' : hot === q.id ? 'hover' : null;
      if (q.dim) g.globalAlpha = 0.45;   // an edit of another effect (a Throb's Throbbing)
      glyph(g, q.glyph, x, y, q.asis ? css('--tx-ghost') : color, st, q.small ? 4.5 : 6);
      g.globalAlpha = 1;
      marks.push({ id: q.id, x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 });
      if (q.label && (st || q.always || (isPointFx(e) && AMOUNT_OF.has(q.key ?? q.id) && (q.src?.id ?? e.id) === e.id))) tags.push({ q, x, y, st, s: st ? q.label : q.short ?? q.label });
    }
    // labels: the amount's always, any other while its handle is hovered or dragged; the hot one first, off the handles
    const taken = [], room = { left: geom.left ?? 0, right: w, h };
    said = [];
    g.font = `10px ${css('--mono') || 'monospace'}`;
    for (const { q, x, y, st, s } of tags.sort((a, b) => !!b.st - !!a.st)) {
      const b = labelSpot(x, y, g.measureText(s).width, room, [...taken, ...marks.filter((m) => m.id !== q.id)], !!st);
      if (!b) continue;
      taken.push(b); said.push({ id: q.id, text: s, ...b });
      if (q.dim) g.globalAlpha = 0.45;
      text(g, s, b, st ? css('--tx-hi') : css('--tx-val'));
      g.globalAlpha = 1;
    }
  }
</script>

<canvas class="mods" bind:this={cv} style:height={geom.h + 'px'} aria-hidden="true"></canvas>
{#if typing}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="typer" style:left="{Math.min(typing.x + 12, Math.max(0, geom.w - 110))}px" style:top="{Math.max(2, typing.y - 12)}px" onfocusout={() => (typing = null)}
    onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); typing = null; } }}>
    <NumberField size="sm" label={typing.h.label ?? typing.key} value={typing.v} min={(typing.spec.min ?? -Infinity) * typing.scale} max={(typing.spec.max ?? Infinity) * typing.scale} step={(typing.spec.step || 1) * typing.scale}
      unit={unitOf(typing.spec.unit).unit} oncommit={typed} data-autofocus />
  </div>
{/if}

<style>
  .mods { position: absolute; left: 0; top: 0; width: 100%; pointer-events: none; display: block; }
  .typer { position: absolute; width: 100px; z-index: 5; pointer-events: auto; }
</style>
