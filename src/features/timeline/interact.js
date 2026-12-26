// interact.js -- the one drag and the one snap list of the timeline's rows (draftDrag, rowSnap; the region drag and the playhead
// follower beside them), so every thing drags the same way:
//   Shift  no snapping, still on frames   Esc  everything back, the playhead too
// Snap targets: cuts, actions, run ends, effects, loops, the range, the playhead, a fade's or dissolve's
// start / darkest frame / first clean frame (paw-ef73.3: a cut dragged near one lands where the owner wants it);
// within SNAP_PX pixels; otherwise the frame grid. A snapped drag sets tl.snap and every lane draws the guide.
import { msToX, xToMs, zoomAt, navGridOf, playheadFrameStart } from '../../lib/lane.js';
import { snapTargets, snapTime } from './intervals.js';
import { tl, setDraft, clearDraft, cutsOf } from './state.svelte.js';
import { run as runXform } from '../../lib/xform.js';
import { fadeSnaps, landAt } from './transitions.svelte.js';
import { clickRange, clearSelection } from './selection.js';
import { trackingOf } from './deps.js';
import { turnSnaps } from './fx-edit.js';
import { scriptOf } from '../../lib/script-of.js';
export { beginDrag, dragActive } from '../../lib/drag.js';   // Esc mid-drag

export const SNAP_PX = 7, EDGE_PX = 6, CLICK_PX = 3;

// ---- the playhead and a row's items (the owner: "when dragging anything the timeline should always scrub; clicking any region
// should take the playhead there") ----
/** The playhead follows a drag on a row: to(t) with the time being dragged (the edge dragged, a body's start). Paused, the
 *  decoded frames (player.dragTo, as the Fx row always did), one <video> seek at rest: end(). cancel() (Esc): back where it was.
 *  While it moves the playhead, the playhead snap target (rowSnap) stays where the playhead was at the press: else the
 *  dragged edge snaps to the playhead it just put there and moves in SNAP_PX jumps. */
let pinned = null;
export function follower(app) {
  const p = app.player, time0 = playheadFrameStart(p), me = { p, t: time0 };
  let on = false;
  const off = () => { on = false; if (pinned === me) pinned = null; };
  return {
    to(t) {
      if (!Number.isFinite(t)) return;
      on = true; pinned = me;
      const c = Math.max(0, Math.min(t, app.durationMs || Infinity));
      if (p.dragTo) p.dragTo(c, { snap: true }); else p.seek(c);
    },
    end() { if (on) p.scrubEnd?.(); off(); },
    cancel() { if (on) { p.scrubEnd?.(); p.seek(time0); } off(); },
  };
}
/** A plain click on an item with a time: the playhead to its start (one that starts with a shot: where a click on that shot lands, past its
 *  fade or dissolve); a ranged item ({t0, t1}) is also the I / O range (to the video's end). */
export function clickItem(app, it) {
  if (!Number.isFinite(it?.t0)) return;
  const t1 = Math.min(it.t1, app.durationMs || Infinity);
  if (t1 > it.t0) clickRange(app, it.t0, t1);   // paw-suvv9: Track takes it, the point keys do not
  app.player.seek(app.doc.shots?.some((s) => s.start_ms === it.t0) ? landAt(app, it.t0, t1) : Math.max(0, it.t0));
}

/** A plain click on empty space, on any row: nothing selected, the playhead there. A range he set (I / O) stays. */
export function clickEmpty(app, t) { clearSelection(app); app.player.seek(Math.max(0, t), { exact: true }); }

/** Pointer x in CSS px relative to el. */
export const localX = (e, el) => e.clientX - el.getBoundingClientRect().left;

/** The interval part under x: {item, part: 't0' | 't1' | 'body'} or null. Edges win within EDGE_PX (inside a third of narrow items). */
export function hitInterval(list, view, w, x, edgePx = EDGE_PX) {
  let edge = null, body = null;
  for (const it of list) {
    const x0 = msToX(view, w, it.t0), x1 = msToX(view, w, it.t1);
    if (x1 < x - edgePx || x0 > x + edgePx) continue;
    const e = Math.min(edgePx, (x1 - x0) / 3);
    const d0 = Math.abs(x - x0), d1 = Math.abs(x - x1);
    if (d0 <= edgePx && x <= x0 + e && (!edge || d0 < edge.d)) edge = { item: it, part: 't0', d: d0 };
    if (d1 <= edgePx && x >= x1 - e && (!edge || d1 < edge.d)) edge = { item: it, part: 't1', d: d1 };
    if (x >= x0 && x < x1) body = { item: it, part: 'body' };
  }
  return edge ? { item: edge.item, part: edge.part } : body;
}

/** Drag options from a pointer event's modifiers. */
export const modsOf = (e) => ({ snap: !e.shiftKey, push: e.ctrlKey || e.metaKey, edge: e.ctrlKey || e.metaKey ? 'push' : e.altKey ? 'clamp' : 'roll' });

/** What a drag on any row snaps to: {targets: [{t, label, o: the thing}], tol, frameMs (the frame grid, lane.js: the clock)}.
 *  skip(x) leaves out the dragged thing's own edges. Shift (e): no targets, still on frames (paw-ef73.14). */
export function rowSnap(app, w, e, skip = () => false) {
  const sc = { targets: [], tol: (SNAP_PX * app.view.span) / w, frameMs: navGridOf(app.player) }, r = app.doc.range;
  if (e && !modsOf(e).snap) return sc;
  const edges = (list, label) => (list || []).flatMap((o) => [o.t0, o.t1].filter(Number.isFinite).map((t) => ({ t, label, o })));
  return { ...sc, targets: snapTargets(
    fadeSnaps(app),   // first: where a cut sits on a fade's place, the place's name wins the tie
    [...cutsOf(app).map((t) => ({ t, label: 'cut', o: {} })), ...edges(app.doc.loops, 'loop'), ...edges(r ? [r] : [], 'range'),
      { t: pinned?.p === app.player ? pinned.t : playheadFrameStart(app.player), label: 'playhead', o: {} },   // follower: the press's playhead
      ...edges(app.doc.marks, 'action'), ...edges(trackingOf(app)?.runRanges, 'run'),
      ...edges((app.doc.fx || []).filter((x) => !x.on), 'effect')].filter((x) => !skip(x))) };   // an action's own effect has the action's edges
}
/** paw-r9nh: rowSnap for a modifier's drag: its edges land on the stroke's turns in view too, a live run's (not baked) as well. */
export function modSnap(app, w, e, skip) {
  const sc = rowSnap(app, w, e, skip), v = app.view;
  return e && !modsOf(e).snap ? sc : { ...sc, targets: snapTargets(sc.targets, turnSnaps(scriptOf(app, 'stroke'), v.start, v.start + v.span)) };
}
/** The time under pointer event ev on el (a rail): snapped to rowSnap's targets, Shift on frames only. -> {t, target} */
export function timeAt(app, el, ev, w = el.clientWidth) {
  const sc = rowSnap(app, w, ev);
  return snapTime(xToMs(app.view, w, localX(ev, el)), sc.targets, sc.tol, sc.frameMs);
}

/**
 * Task 4.5: a drag of one thing on a timeline row, drawn through tl.draft[key] and committed once on release. plan(t) -> the new
 * list for the pointer at time t (the pointer event: its modifiers; dt: how far it went), on the doc's list as it is then, so an
 * edit that lands mid-drag stays, or null (refused / unchanged: the doc's list shows); it may set
 * tl.snap (end and cancel clear it). Nothing happens until the pointer travels
 * CLICK_PX; the first move drops the add menu's open range (tl.openMark). end(e) -> false for a click (no draft, no undo step),
 * else true, after ONE app.transact labeled `label` when the plan changed anything. cancel(): the draft goes, the doc untouched.
 * write: how the list is stored (default app.doc[key] = list); commit: how it becomes a step (default one transact).
 * show: where the draft goes (default tl.draft[key]; null: it is over).
 * at(list) -> ms: the time the playhead follows in a planned list (the edge dragged, a body's start; follower). item {t0, t1?}: what
 * was pressed, a plain click goes there (clickItem).
 */
export function draftDrag({ app, key, el, e, plan, label, write = (l) => { app.doc[key] = l; }, commit = (l) => app.transact(label, () => write(l)), show = (l) => (l ? setDraft(key, l) : clearDraft(key)), at = null, item = null }) {
  const x0 = localX(e, el), t0 = xToMs(app.view, el.clientWidth, x0), head = follower(app);
  let moved = false, out = null, last = null;
  const move = (ev) => {
    const x = localX(ev, el);
    if (!moved && Math.abs(x - x0) < CLICK_PX) return;
    if (!moved) { moved = true; tl.openMark = null; }
    last = ev;
    const t = xToMs(app.view, el.clientWidth, x);
    out = plan(t, ev, t - t0);   // the view as it is now: it pans under a drag held at an edge
    show(out);
    if (out && at) head.to(at(out));
  };
  return {
    move,
    end(ev) {
      if (ev ?? last) move(ev ?? last);
      show(null); tl.snap = null;
      head.end();
      if (moved && out) commit(out);
      if (!moved && item) clickItem(app, item);
      return moved;
    },
    cancel: () => { show(null); tl.snap = null; head.cancel(); },
  };
}
/**
 * The owner: a drag on a row's empty space opens that row's add menu for the dragged span. The span is painted as tl.region
 * ({lane, t0, t1}: the lane's paint draws it, draw.js drawRange), its edges snapped as the row's (snap(ev) -> a snap context;
 * Shift: frames only), the playhead on the edge dragged. A plain click is one on empty space (clickEmpty), or the row's own (click).
 * Released after a drag: items(t0, t1) open at the pointer (label: the menu's name); what is picked adds over exactly [t0, t1);
 * Esc or closing the menu adds nothing. menu: the kit's showContextMenu (passed in: this module stays free of components, it loads in node tests).
 * -> {move(e), end(e) -> true | false, cancel()}
 */
export function regionDrag({ app, lane, el, e, snap, items, menu, label = 'Add over the span', click = () => clickEmpty(app, xToMs(app.view, el.clientWidth, localX(e, el))) }) {
  const x0 = localX(e, el), head = follower(app), dur = Math.max(1, Math.round(app.durationMs || 0));
  const at = (ev) => { const sc = snap(ev), s = snapTime(xToMs(app.view, el.clientWidth, localX(ev, el)), sc.targets, sc.tol, sc.frameMs); return { t: Math.max(0, Math.min(dur, s.t)), target: s.target }; };
  const a = at(e).t;
  let moved = false;
  const move = (ev) => {
    if (!moved && Math.abs(localX(ev, el) - x0) < CLICK_PX) return;
    moved = true;
    const b = at(ev);
    tl.region = { lane, t0: Math.min(a, b.t), t1: Math.max(a, b.t) };
    tl.snap = b.target ? { t: b.target.t, label: b.target.label } : null;
    head.to(b.t);
  };
  return {
    move,
    end(ev) {
      if (ev) move(ev);
      head.end(); tl.snap = null;
      const r = tl.region;
      if (!moved) click();
      if (!moved || !r || r.t1 <= r.t0) { tl.region = null; return moved; }
      const list = items(r.t0, r.t1);
      if (!list.length) { tl.region = null; return true; }
      menu(ev, list, { search: true, label, initial: 'first', onclose: () => { if (tl.region === r) tl.region = null; } });
      return true;
    },
    cancel() { tl.region = null; tl.snap = null; head.cancel(); },
  };
}
/** An add-menu subtree (add-menu.js: leaves with `pick`) as items that add over [t0, t1) (commands-add.js applyPick with the
 *  pick's t1); a leaf that cannot span (New tag…, End …) is left out. A moment is one frame of the span: only its search finds it (typed
 *  after the drag; the menu stays as long as it is). An Untie goes to the span's end, so the span stays tied up to it; a Tie, a Spurt,
 *  a Throb and a Wink to its start, where each begins. */
export function spanPicks(app, list, t0, t1) {
  return list.flatMap((it) => {
    if (it.items?.[0]?.pick?.type === 'moment') return [['start', t0, false], ['end', t1, true]].map(([at, t, last]) => ({ label: `${it.label}, at the ${at}`, search: 'only',
      items: it.items.filter((x) => (x.pick.tag === 'untie') === last).map((x) => ({ ...x, run: () => app.commands.run('timeline.add.pick', { pick: x.pick, t }) })) }));
    if (it.items) { const sub = spanPicks(app, it.items, t0, t1); return sub.length ? [{ ...it, items: sub }] : []; }
    if (!it.pick || ['moment', 'newTag', 'end'].includes(it.pick.type)) return it.separator || it.section ? [it] : [];
    return [{ ...it, run: () => app.commands.run('timeline.add.pick', { pick: { ...it.pick, t1 }, t: t0 }) }];
  });
}
/** The menu of a span painted on the Shots row (paw-tldnt), over [t0, t1): its n shots selected (the first row, so Enter does it),
 *  then what the Actions row's drag offers. entries: add-menu.js addEntries. */
export function shotsSpanItems(app, entries, t0, t1, n, select) {
  const of = (...labels) => spanPicks(app, entries.filter((it) => labels.includes(it.label)), t0, t1);
  return [{ label: n === 1 ? 'Select this shot' : `Select these ${n} shots`, run: select }, { separator: true }, ...of('Action', 'Secondary action', 'Modifier', 'Moment')];
}
/**
 * Blender G on a timeline row: the selected items of doc[key] follow the mouse in time (lib/xform.js, time only; a typed
 * number is an exact offset in ms; whole frames: structure always (paw-ef73.14), effects unless Shift). apply(base, dt) -> {list, dt (applied)}; done(list)
 * commits ONE transact. Drawn through tl.draft like a drag; Esc / right click drops the draft. Planned on the doc's list as it is at
 * each step and at confirm (an edit that lands mid-grab stays).
 */
export function grabRow(app, lane, key, apply, done, canceled = null) {
  const el = document.querySelector(`[data-tl-lane="${lane}"]`), now = () => app.doc[key] ?? [], w = el?.clientWidth || 1000, fms = app.player.frameMs || 0, motion = key === 'fx';
  let dt = 0;
  runXform({ kind: 'grab', axes: 'x', origin: tl.hover?.lane === lane ? [tl.hover.x, tl.hover.y] : null, follow: el ? { app, el } : null,
    mouse: (o, p, e) => { const dt = ((p[0] - o[0]) / w) * app.view.span; return { dt: fms && !(motion && e.shiftKey) ? Math.round(dt / fms) * fms : dt, dp: 0 }; },
    preview: (a) => { dt = Math.round(a.dt); const r = apply(now(), dt); setDraft(key, r.list); return { dt: r.dt, dp: 0 }; },
    cancel: () => { clearDraft(key); canceled?.(); },
    confirm: () => { clearDraft(key); const b = now(), out = apply(b, dt).list; if (out !== b) done(out); else canceled?.(); } });
}

/** Wheel over any timeline strip: zoom at the cursor (vertical), pan (horizontal / Shift). Same factor as the lanes. */
export function wheelView(app, e, w, x) {
  const v = app.view, unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;   // as the axis lanes (lanes/geom.js wheelIntent)
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    const d = (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * unit;
    app.setView({ start: v.start + (d / w) * v.span, span: v.span });
  } else {   // Ctrl: a touchpad pinch, faster
    // zoomAt: zooming out past the whole video lands on exactly 0..dur (it used to land with time 0 mid-row: the owner's "half of it off screen")
    app.setView(zoomAt(v, xToMs(v, w, x), Math.exp(e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015)), app.durationMs));
  }
}
