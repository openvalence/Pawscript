<script>
  // RangeOverlay {app, axis, geom}: Autorange's band on the stroke window (paw-z1b9: the Range row is gone, its band lives here; a
  // stroke-window layer, app/plugins.js strokeOverlays). With Autorange on and no modifier or Join selected, every piece of the band
  // (lib/autorange-env.js: a scene, or a stretch a reason splits off) draws its top and deep edges solid with a light fill between,
  // and offers three handles, each moving on one axis only (paw-y9knm, the owner: "the handles are confusing slightly hard to see
  // and a lil unpredictable"):
  //   edge      the top / deep edge line: up / down (between two keys: that segment; else the whole edge). Double-click: a key there
  //   end bar   a vertical bar at each end of a piece: sideways, that end in time, snapping like the other timeline rows (cuts, shot
  //             edges, the playhead, other pieces' ends; Alt: the neighbor stays). Double-click: the piece back to auto
  //   key       a diamond on an edge: up / down; Alt+drag: in time only. A click selects it (Delete, X); double-click deletes it
  // Strength and the fade envelopes are in the right-click Range menu (split, merge, ease, strength, fades, leave as it is, back to
  // auto, flatten, the policy). Shift: fine, no snapping. ONE undo step per gesture; the final follows live.
  // The press takes what is under the pointer (range-edit.js rangeHitAt: within HIT_PX, a key before an end bar before an edge; never
  // the nearest of all), and a point always wins (geom.pointAt): a press on a point is the lane's. Handles are painted in full with
  // a dark outline, so they read over points and on any background.
  import { untrack } from 'svelte';
  import { finishOf } from '../../lib/finish.js';
  import { scriptOf } from '../../lib/script-of.js';
  import { tl, timelineOf } from './state.svelte.js';
  import { ownedBy } from './owned-fx.js';
  import { paintOrder } from './lane-stack.js';
  import { rowSnap, follower, clickEmpty } from './interact.js';
  import { snapTime, snapTargets } from './intervals.js';
  import { clearSelection, selectedRangeKey } from './selection.js';
  import { bandHandles, rangeHitAt, dragHandle, endTargets, keyHere, segmentKeys, axisOf, fadeNear, shareOptions } from './range-edit.js';
  import { planOf, gapsOf, acceptGaps, flatten, envOf, ovOf, writeOv, editOv, splitBand, splitByShots, splitBySpans, mergeBand, setBandPiece, rangeAgain, resetBand, dropOrphans, pieceAt, fadesOf, editFadeEnv, setAutorange, showRangePanel } from './commands-range.js';
  import { deleteKeys, setEase, neighborOf, keyId, bakedAt, bakedParts, FADE_SHARE } from '../../lib/autorange-env.js';

  let { app, axis, geom } = $props();
  const HELP = 'autorange#the-range-menu', FADE = 'autorange#where-two-bands-meet/starts-at-25--of-the-band-ends-at-25--of-the-band';   // F1 on the menu's rows that carry a number or a name
  let cv = $state(), hot = $state.raw(null), drag = $state.raw(null), raf = 0;   // raw: drag holds the env and ov as at the press
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const isStroke = $derived(axis === 'stroke');
  const picked = $derived(tl.fx != null || tl.cut != null || !!ownedBy(app.doc.fx, tl.mark));   // a modifier / Join / an action's own effect selected: its handles, not the band's
  const on = $derived(isStroke && !!finishOf(app.doc).autorange);
  const planned = () => { scriptOf(app, 'stroke'); app.doc.finish; tl.rangePolicy; return timelineOf(app); };   // what the plan is worked out from
  const plan = $derived.by(() => { if (!on) return []; const T = planned(); return untrack(() => planOf(app, { T })); });
  const env = $derived.by(() => { if (!on) return null; plan; app.doc.finish; return untrack(() => envOf(app, plan)); });
  const fades = $derived.by(() => { env; return env ? untrack(() => fadesOf(app)) : []; });
  const handles = $derived(env && !picked ? bandHandles(env, geom) : []);
  const hit = (x, y) => (on && !picked ? rangeHitAt(handles, x, y, geom.pointAt) : null);
  const selKey = $derived(selectedRangeKey(app) && `k${tl.rangeKey}`);   // the selected key's handle
  const keyed = (p) => { const k = env.keysIn(p); return k.hi.length + k.lo.length > 0; };
  /** What the hover / drag highlights: the handle, and on an edge between two keys the segment a drag moves ([t0, t1]). */
  const mark = (h, x) => ({ id: h.id, x, seg: h.part === 'edge' ? segmentKeys(env, h.piece, h.edge, geom.T(x))?.map((k) => k.t) ?? null : null });

  // ---- gestures (LaneView asks the layers first) ----
  export function hover(e, x, y) {
    if (!on || drag) return null;
    const h = hit(x, y);
    if (!h) { if (hot) hot = null; return null; }
    const m = mark(h, x);
    if (m.id !== hot?.id || m.seg?.[0] !== hot?.seg?.[0] || h.part === 'edge') hot = m;   // an edge's label follows the pointer
    return h.part === 'end' ? 'ew-resize' : h.part === 'key' && e.altKey ? 'move' : 'ns-resize';
  }
  /** F1 */
  export const help = (x, y) => { const h = on ? hit(x, y) : null; return h && `range.${h.part}`; };
  export function leave() { hot = null; }
  export function down(e, x, y) {
    const h = hit(x, y);
    if (!h) return false;
    clearSelection(app, { points: false });   // the band is what he has now: Delete must not take a shot picked before
    if (h.part === 'key') tl.rangeKey = keyId(h.key);
    const sc = rowSnap(app, geom.w);
    drag = { h, x0: x, y0: y, x, vs: geom.view.start, ov0: ovOf(app), env0: env, at: geom.T(x), ...mark(h, x), sc: { ...sc, targets: snapTargets(endTargets(env, h.piece, sc.targets)) }, head: follower(app), moved: false, group: null, pending: null };
    return true;
  }
  function compute(d, e, x, y) {
    const fine = e.shiftKey, dv = (geom.P(y) - geom.P(d.y0)) * (fine ? 0.1 : 1), dt = ((x - d.x0) / geom.w) * geom.view.span + (geom.view.start - d.vs);
    const r = dragHandle(d.ov0, d.env0, d.h, { dt, dv, at: d.at, alt: e.altKey,
      snapT: (t) => { const s = snapTime(t, fine ? [] : d.sc.targets, d.sc.tol, d.sc.frameMs); tl.snap = s.target && { t: s.target.t, label: s.target.label }; d.head.to(s.t); return s.t; } });
    if (r.id && d.id !== `k${r.id}`) { d.id = `k${r.id}`; d.keyId = r.id; }   // a key moved in time has a new id
    return r.ov;
  }
  export function move(e, x, y) {
    const d = drag;
    if (!d) return;
    if (!d.moved && Math.abs(axisOf(d.h, e.altKey) === 'x' ? x - d.x0 : y - d.y0) < 3) return;   // 3 px along its own axis
    d.moved = true; d.x = x;
    const ov = compute(d, e, x, y);
    if (ov === d.ov0 && !d.group) return;   // nothing moved yet: no write, no undo step
    d.group ??= app.begin(`Autorange: ${d.h.part === 'end' ? 'piece end' : d.h.part}`);
    d.pending = ov;
    raf ||= requestAnimationFrame(() => { raf = 0; if (drag?.pending) write(drag); });
  }
  function write(d) { writeOv(app, d.pending); d.pending = null; if (d.keyId) { tl.rangeKey = d.keyId; d.keyId = null; } }
  export function up() {
    const d = drag;
    if (!d) return;
    cancelAnimationFrame(raf); raf = 0;
    if (d.group) { if (d.pending) write(d); d.group.commit(); }
    drag = null; tl.snap = null; d.head.end();
    if (d.moved) return;
    if (d.h.part === 'edge') clickEmpty(app, d.at); else app.player.seek(d.h.key?.t ?? d.h.t + (d.h.side === 't1'));   // a click goes there, as on every row
  }
  export function cancel() { const d = drag; drag = null; cancelAnimationFrame(raf); raf = 0; if (!d) return; d.group?.cancel(); tl.snap = null; d.head.cancel(); if (d.h.part === 'key') tl.rangeKey = keyId(d.h.key); }
  export function dbl(e, x, y) {
    const h = hit(x, y);
    if (!h) return false;
    if (h.part === 'key') editOv(app, 'Autorange: delete key', (ov) => deleteKeys(ov, [keyId(h.key)]));
    else if (h.part === 'edge') editOv(app, 'Autorange: add key', (ov) => keyHere(ov, env, h.piece, h.edge, geom.T(x)).ov);
    else if (h.piece.hand || keyed(h.piece)) resetBand(app, 'piece', h.piece);
    else app.toast('This piece already follows the policy', 'quiet');
    return true;
  }

  // ---- right-click: items for the stroke lane's menu ----
  export function menu(e, x, y) {
    if (!isStroke || picked) return null;
    const t = Math.round(geom.T(x)), h = hit(x, y), items = [];
    if (!on) return [{ label: 'Autorange: range the stroke into its depth bands', help: 'autorange#turn-it-on', run: () => setAutorange(app, true) }, { label: 'Range policy…', help: `${HELP}/range-policy`, run: () => showRangePanel(app) }];
    const p = h?.piece ?? pieceAt(env, t), r = plan.find((q) => t >= q.t0 && t < q.t1), fills = r ? gapsOf(app, plan).filter((g) => g.row.i === r.i) : [];
    if (h?.part === 'key') {
      const id = tl.rangeKey = keyId(h.key);
      items.push({ section: `Range key · ${h.key.edge === 'hi' ? 'top' : 'bottom'} edge` },
        ...['hold', 'linear', 'smooth'].map((ease) => ({ label: `${ease[0].toUpperCase()}${ease.slice(1)} to the next handle`, type: 'radio', checked: (h.key.ease ?? 'linear') === ease, run: () => editOv(app, `Autorange: key ${ease}`, (ov) => setEase(ov, [id], ease)) })),
        { label: 'Delete key', shortcut: app.commands?.keysFor?.('lanes.delete')?.[0], run: () => editOv(app, 'Autorange: delete key', (ov) => deleteKeys(ov, [id])) });
    }
    const fz = fadeNear(fades, t, Math.max(100, (8 * geom.view.span) / geom.w));
    if (fz) items.push({ section: `${fz.side === 'in' ? 'Soft start (fade in)' : 'Soft stop (fade out)'} · ${Math.round(100 * fz.share)} %` },
      ...shareOptions(fz.share).map((share) => ({ label: `${fz.side === 'in' ? 'Starts' : 'Ends'} at ${Math.round(share * 100)} % of the band${share === FADE_SHARE ? ' (default)' : ''}`, help: FADE, type: 'radio', checked: Math.round(fz.share * 100) === Math.round(share * 100), disabled: fz.off, run: () => editFadeEnv(app, fz.key, { share }) })),
      { label: fz.off ? `Ramp the range over the fade ${fz.side}` : 'Remove the fade envelope', help: 'autorange#where-two-bands-meet/remove-the-fade-envelope', run: () => editFadeEnv(app, fz.key, { off: !fz.off }) },
      { label: 'Fade envelope back to the default', disabled: !app.doc.finish?.fades?.[fz.key], run: () => editFadeEnv(app, fz.key, null) });
    const sub = [];
    if (p) {
      const addAt = (edge) => () => editOv(app, 'Autorange: add key', (ov) => keyHere(ov, env, p, edge, t).ov), s0 = Math.round(100 * (p.hand?.strength ?? p.strength ?? 1));
      sub.push({ section: `${p.why[0]} · ${(p.t0 / 1000).toFixed(1)}–${(p.t1 / 1000).toFixed(1)} s${p.hand ? ' (hand)' : ''}` },
        { label: 'Add a key on the top edge here', run: addAt('hi') }, { label: 'Add a key on the bottom edge here', run: addAt('lo') },
        { separator: true },
        { label: 'Split band here', run: () => splitBand(app, t) },
        { label: 'Split by shots', run: () => splitByShots(app, p) },
        { label: 'Split by modifier spans', disabled: !env.mods.some((m) => (m.t0 > p.t0 && m.t0 < p.t1) || (m.t1 > p.t0 && m.t1 < p.t1)), run: () => splitBySpans(app, p) },
        { label: 'Merge with the piece before', disabled: !neighborOf(env, p, 't0'), run: () => mergeBand(app, p, 't0') },
        { label: 'Merge with the piece after', disabled: !neighborOf(env, p, 't1'), run: () => mergeBand(app, p, 't1') },
        { separator: true },
        { section: `Strength · ${s0} %` },
        ...[100, 75, 50, 25].map((v) => ({ label: `${v} %`, type: 'radio', checked: s0 === v, run: () => setBandPiece(app, p, { strength: v / 100 }, `Autorange: strength ${v} %`) })),
        { label: 'Strength back to the policy\'s', disabled: p.hand?.strength == null, run: () => setBandPiece(app, p, { strength: null }, 'Autorange: strength back to the policy') },
        { separator: true },
        p.off || bakedAt(env.baked, t) ? { label: 'Range this piece again', run: () => rangeAgain(app, p, t) } : { label: 'Leave this piece as it is', run: () => setBandPiece(app, p, { off: true }, 'Autorange: leave the piece as it is') },
        { label: 'Back to auto: this piece', disabled: !p.hand && !p.baked && !keyed(p), run: () => resetBand(app, 'piece', p) },
        { label: 'Back to auto: this action', run: () => resetBand(app, 'scene', p) },
        { label: 'Back to auto: everything', disabled: !(app.doc.finish?.bands?.length || app.doc.finish?.keys?.length || app.doc.finish?.baked?.length || timelineOf(app).marks.some((m) => m.range)), run: () => resetBand(app, 'all') },
        { label: 'Bake this piece', run: () => flatten(app, { t0: p.t0, t1: p.t1 + 1 }) },
        { separator: true });
    }
    if (fills.length) sub.push({ label: fills.length === 1 ? `Accept gap fill (${fills[0].row.kind === 'tease' ? 'tease' : fills[0].row.recipe})` : `Accept ${fills.length} gap fills`, help: `${HELP}/accept-gap-fill`, run: () => acceptGaps(app, [r.i]) });
    sub.push({ label: 'Range policy…', run: () => showRangePanel(app) }, { label: 'Autorange off: the points as they are', run: () => setAutorange(app, false) });
    items.push({ label: 'Range', help: 'editing#the-menu-of-a-lane/range', items: sub });
    return items;
  }

  // ---- what the Range row did on the side: orphaned hand edits dropped, the gap fills as a ghost, their count for the panel ----
  $effect(() => { if (!isStroke) return; app.doc.shots; app.doc.marks; untrack(() => { if (!tl.draft.shots && (app.doc.finish?.bands?.length || app.doc.finish?.keys?.length)) dropOrphans(app); }); });
  const GHOST = 'autorange-gaps';
  let gaps = $state.raw([]), due = 0;
  $effect(() => {
    if (!isStroke) return;
    if (on) { const p = plan; gaps = untrack(() => gapsOf(app, p)); return; }
    // paw-yy2nk: Autorange off, only the gap fills read the plan (15 ms on 400 shots): worked out once the edit has painted, not in its task
    planned();
    due ||= setTimeout(() => { due = 0; if (!on) gaps = gapsOf(app); }, 30);   // never put off again by the next edit: it keeps up with a drag
  });
  $effect(() => () => clearTimeout(due));
  $effect(() => {
    if (!isStroke) return;
    const script = gaps.flatMap((g) => g.script).sort((a, b) => a.at - b.at);
    tl.rangeGaps = gaps;
    untrack(() => {
      const cur = app.doc.ghosts || [], old = cur.find((g) => g.id === GHOST);
      if (!script.length && !old) return;
      if (old && JSON.stringify(old.script) === JSON.stringify(script)) return;
      const rest = cur.filter((g) => g.id !== GHOST);
      app.doc.ghosts = script.length ? [...rest, { id: GHOST, name: 'Autorange gap fills (suggested)', color: css('--warn'), axis: 'stroke', script, visible: true, source: { kind: 'autorange-preview' } }] : rest;
    });
  });
  $effect(() => () => untrack(() => { if (isStroke && (app.doc.ghosts || []).some((g) => g.id === GHOST)) app.doc.ghosts = app.doc.ghosts.filter((g) => g.id !== GHOST); }));
  // test builds only: where each handle is painted, in the layer's own px (an edge: the middle of its visible part)
  if (import.meta.env.VITE_TEST_ID) $effect(() => { if (isStroke) window.__rangeHandles = handles.map((q) => {
    if (q.part !== 'edge') return { id: q.id, part: q.part, side: q.side, edge: q.key?.edge, t: q.t ?? q.key?.t, x: q.x, y: q.y ?? (q.y0 + q.y1) / 2, y0: q.y0, y1: q.y1 };
    const x = (Math.max(0, q.x0) + Math.min(geom.w, q.x1)) / 2;
    return { id: q.id, part: q.part, edge: q.edge, x, y: q.yAt(x) };
  }); });
  if (import.meta.env.VITE_TEST_ID) $effect(() => { if (isStroke) { window.__rangeHot = (drag ?? hot)?.id ?? null; window.__rangeEdgeY = (id, x) => handles.find((q) => q.id === id)?.yAt(x) ?? null; } });   // the handle a press takes now; an edge's y at x

  // ---- painting ----
  $effect(() => { handles; env; geom; hot; drag; selKey; untrack(paint); });
  function rgba(c, a) {
    if (c.startsWith('#')) { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
    return c;
  }
  /** c brightened: a share u of the way to white (the hovered / dragged handle). */
  const lighter = (c, u = 0.45) => { if (!c.startsWith('#')) return c; const n = parseInt(c.slice(1), 16); return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * u)).join(',')})`; };
  function text(g, s, x, y, color) {
    g.font = `10px ${css('--mono') || 'monospace'}`;
    const w = g.measureText(s).width, bx = x > geom.w - w - 20 ? x - w - 28 : x;
    g.fillStyle = rgba(css('--bg'), 0.85); g.fillRect(bx - 3, y - 8, w + 6, 16);
    g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(s, bx, y);
  }
  function label(q, st, px) {
    const p = q.piece, lv = (t, edge) => Math.round(env.edgeAt(t, p)?.[edge === 'hi' ? 1 : 0] ?? 0);
    if (q.part === 'edge') { const v = lv(geom.T(px), q.edge); return [`${q.edge === 'hi' ? 'top' : 'deep'} ${v}${st === 'hover' ? ' · drag: up / down · double-click: add a key' : ''}`, px, q.yAt(px)]; }
    if (q.part === 'end') return [`${q.side === 't0' ? 'start' : 'end'} ${(q.t / 1000).toFixed(2)} s${st === 'hover' ? ' · drag: sideways · double-click: back to auto' : ''}`, q.x, (q.y0 + q.y1) / 2];
    return [`key ${lv(q.key.t, q.key.edge)}${st === 'hover' ? ' · drag: up / down · Alt+drag: in time · double-click: delete' : ''}`, q.x, q.y];
  }
  function paint() {
    if (!cv) return;
    const { w, h, dpr } = geom, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!env || picked) return;
    const DARK = rgba(css('--guide-halo'), 0.85), blue = css('--reality'), ghost = css('--tx-ghost'), lit = lighter(blue), v = geom.view;
    const cur = drag ?? hot, st = drag ? 'drag' : 'hover';
    const line = (pts, color, lw) => {   // a halo (the theme's canvas halo: dark here) under the colored line, so it reads over the points and the video
      g.beginPath(); let pen = false;
      for (const [x, y] of pts) { if (y == null) { pen = false; continue; } if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
      g.lineJoin = 'round'; g.strokeStyle = DARK; g.lineWidth = lw + 2; g.stroke(); g.strokeStyle = color; g.lineWidth = lw; g.stroke();
    };
    for (const [p, q] of env.pieces.flatMap((p) => bakedParts(env.baked, p).map((q) => [p, q]))) {   // a baked stretch of a piece: dim
      if (q.t1 < v.start || q.t0 > v.start + v.span) continue;
      const a = Math.max(0, geom.X(q.t0)), z = Math.min(w, geom.X(q.t1)), c = q.off || (p.fallback && !p.hand) ? ghost : blue, n = Math.max(2, Math.round((z - a) / 4)), ks = env.keysIn(p);
      // samples every 4 px, and on every key (a hold steps just before the next one)
      const xs = [...new Set([...Array.from({ length: n + 1 }, (_, j) => a + ((z - a) * j) / n), ...[...ks.hi, ...ks.lo].flatMap((k) => [geom.X(k.t) - 0.5, geom.X(k.t)])])].filter((x) => x >= a && x <= z).sort((x, y) => x - y);
      const bs = xs.map((x) => env.edgeAt(Math.min(p.t1, Math.max(p.t0, geom.T(x))), p)), pts = (k) => xs.map((x, j) => [x, bs[j] ? geom.Y(bs[j][k]) : null]);
      const top = pts(1).filter((q) => q[1] != null), deep = pts(0).filter((q) => q[1] != null);
      if (top.length > 1) { g.beginPath(); [...top, ...deep.reverse()].forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = rgba(c, q.off ? 0.04 : 0.1); g.fill(); }
      for (const [edge, k] of [['hi', 1], ['lo', 0]]) {
        line(pts(k), rgba(c, q.off ? 0.5 : 1), q.off ? 1 : 2);
        if (cur?.id !== `${p.t0}-${p.t1}${edge}`) continue;   // the hot edge: what a drag moves (the segment between two keys, else all of it)
        const [s0, s1] = cur.seg ? cur.seg.map(geom.X) : [a, z];
        line(pts(k).filter(([x]) => x >= s0 - 0.5 && x <= s1 + 0.5), lit, 3);
      }
    }
    for (const q of paintOrder(handles.filter((q) => q.part !== 'edge'), cur?.id)) {   // end bars, then keys over them; the hot one last
      const s = cur?.id === q.id ? st : null;
      g.save(); g.lineWidth = 1.5; g.strokeStyle = DARK; g.fillStyle = s ? lit : q.piece.fallback && !q.piece.hand ? ghost : blue;
      g.beginPath();
      if (q.part === 'end') g.roundRect(q.x - (s ? 2.5 : 2), q.y0, s ? 5 : 4, q.y1 - q.y0, 2);
      else { const r = s ? 6.5 : 5; g.moveTo(q.x, q.y - r); g.lineTo(q.x + r, q.y); g.lineTo(q.x, q.y + r); g.lineTo(q.x - r, q.y); g.closePath(); }
      if (q.id === selKey) { g.fillStyle = css('--tx-hi'); g.strokeStyle = blue; g.lineWidth = 2.5; }   // selected
      g.fill(); g.stroke(); g.restore();
    }
    const q = cur && handles.find((x) => x.id === cur.id);
    if (q) { const [s, x, y] = label(q, st, drag ? drag.x : cur.x); if (y != null) text(g, s, x + 14, y - 12, css('--tx-hi')); }
  }
</script>

<canvas class="range" bind:this={cv} style:height={geom.h + 'px'} aria-hidden="true"></canvas>

<style>
  .range { position: absolute; left: 0; top: 0; width: 100%; pointer-events: none; display: block; }
</style>
