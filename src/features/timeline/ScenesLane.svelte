<script>
  // The Shots row (Task 3.5): one block per shot, numbered 1, 2, 3 through the video (owner: "shots are just 123"), its type
  // camera chip (Static, Moving, Turntable, POV · the character's name from the roster, Rides the stroke), the view drawn as a fill (internal inset, blank
  // black), a 2 px tracked-state line at the bottom, a "?" badge for re-found groups, the loops along the top (paw-llaa), the
  // fades, the seed frames at the foot, the low-confidence hatch. Over a whole shot, a flush inset
  // (shot-insets.js, no shadow): a cutaway.
  // Cuts are 1 px lines (CutLines carries them on down). paw-tog0: nothing turns off for the whole strip as you zoom out: each
  // grip stays while it has room, each number while it fits (lod.js), thinned where they would touch; the one under the
  // pointer always.
  //   Boundaries (paw-p2p0): a cut's grip is filled, a camera move's (same take) the same grip hollow. Fades / dissolves keep
  //   their ramp / cross. A cut moves only from its grip (paw-ef73.18).
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import Popover from '../../ui/kit/Popover.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import CanvasLane from './CanvasLane.svelte';
  import { xToMs, frameStartOf, gridOf } from '../../lib/lane.js';
  import { theme, font, X, drawRange, drawHint, drawProgressText, drawGrip, ellipsize } from './draw.js';
  import { iconPaths } from '../../ui/kit/icons.js';
  import { shotInsets, typeChip, labelAt, labelParts, flowInstead, LABEL_X } from './shot-insets.js';
  import { jobOf, seriesAt, progressField, jobData, liveCols } from './progress-field.js';
  import { fieldCells, paintCells, mixRgb, KT, KR } from '../../ui/kit/dither-progress.js';
  import { reducedAt, watchLook } from '../../ui/kit/dither-fx.js';
  import { shownGrips, layoutLabels, endBefore, textW } from './lod.js';
  import { rowSnap, localX, CLICK_PX, hitInterval, follower, clickItem, regionDrag, shotsSpanItems } from './interact.js';
  import { addEntries } from './add-menu.js';
  import { addCtx } from './commands-add.js';
  import { fmtDuration } from '../../lib/time-format.js';
  import { cutDrag, loopDrag as dragLoop } from './row-drags.js';
  import { untrack, onDestroy } from 'svelte';
  import LoopPopover, { loopPop } from './LoopPopover.svelte';
  import * as LP from './loops.js';
  import * as A from './loop-actions.js';
  import { loopsInWords } from './loop-actions.js';
  import { loopLooks, linksOf, showMatch, showLoopMatch, clearMatch, seekSame } from './loop-look.svelte.js';   // paw-llaa: the loops on the Shots strip
  import { loopBand, isAuto, passAt, passesText } from './loop-marks.js';
  import { fmtMs } from '../../lib/video.js';
  import { tl, timelineOf, setDraft, clearDraft, durOf, sceneSelected, setSel, selOf, listOf } from './state.svelte.js';
  import { rowHit, rowNear, shotGrips, shotButtons, shotsGrip, pillOf, lostMarks, lostAt, LOST_R, LOST_Y, CUT_REACH } from './scenes-hit.js';
  import { fmtKeys } from '../../app/keymap.js';
  import { transitionText, sceneIndexAt } from './scenes.js';
  import { shotCamera } from './shotlist.js';
  import { tagLabel } from './acts.js';
  import { shotKind, endingGuessed, shotView, shotFill, shotCarried } from './read.js';
  import { shotLabel, selShot, selBox, boundaryTimes } from './shots.js';
  import { cutLines, overlayCuts } from './cut-lines.js';
  import { endingItems } from './scenes-menu.js';
  import { ENDING_WORDS, endingShown as endingOf, pickEnding, shotNames, shotState, openShotMenu, openCutMenu, openFadeMenu } from './shot-acts.js';
  import { trackingOf } from './deps.js';
  import { hatchAt, hatchTip, paintHatch } from './low-confidence.js';   // paw-s9kq: the low-confidence hatches
  import { continuations } from '../../lib/scenes-continue.js';
  import { fillHint, structure, applySel, shotClick, selectedCut, kindWords, seedsOf } from './commands-scenes.js';
  import { seedFrom, seedStep } from '../tracking/seed-marks.js';   // paw-46du: the seed frames at the foot of the Shots strip
  import { lostTip } from '../tracking/lost-parts.js';   // paw-xe4w: the "?" where Track lost the parts
  import { WAY_TIP } from '../tracking/way-doubt.js';   // paw-7v261: and on a shot Flow may have upside down
  import { partLabel } from '../tracking/groups.js';
  import { peekGroups } from './deps.js';
  import { frameAt, frameLen } from '../../lib/lane.js';
  import { paintFades, fadeGesture, fadeCursor, fadeTip, shownTransitions, landAt } from './transitions.svelte.js';   // paw-ef73.13: fades on their shots, adjustable

  let { app } = $props();
  const TICK_MIN = 6, CAP_W = 22, OWN_W = 26;   // CAP_W: the "?" at the right edge (labels stop short of it; the strip names: the header column)
  const tln = $derived(timelineOf(app)), list = $derived(tln.shots);
  const select = { box: (t0, _y0, t1, _y1, mode) => applySel(app, selBox(list, t0, t1, mode, selOf()), 'box', { seek: false }) };   // B / C (lib/selmodal.js)
  const tr = $derived(trackingOf(app));
  // the continuations (lib/scenes-continue.js: members inside one action run) of the timeline drawn, drafts in
  const conts = $derived(continuations(tln));
  /** A shot with a kind: 'continue' (a cutaway with an action marked under it: carried) or 'mute'; null for a plain shot. */
  const flowOf = (i) => (shotKind(tln, i) && !endingGuessed(tln, i) ? (shotCarried(tln, i) ? 'continue' : 'mute') : null);
  /** Shot i's card: its flow when it is a cutaway (shots.js cutawayMode), else null. */
  const cutOf = (i) => (list[i]?.cutaway ? (shotCarried(tln, i) ? 'continue' : 'mute') : null);
  let region = null;   // a plain drag's span (interact.js regionDrag)
  let cutting = $state.raw(null);   // a cut's grip being dragged (row-drags.js)
  let drag = null, cursor = $state('default'), box = $state.raw(null), legend = $state(false), qEl = $state(null);
  let hot = $state.raw(null);   // what the pointer is over (scenes-hit.js rowHit, + shot for a body): it highlights
  let near = $state('');   // paw-ef73.28: the grip the pointer is near ('strip:i', scenes-hit.js rowNear): it grows
  const icons = new Map();
  $effect(() => { tl.hotCut = hot?.kind === 'cut' ? list[hot.i]?.start_ms ?? null : null; return () => { tl.hotCut = null; }; });
  const band = (el) => [0, el.clientHeight];   // the shot band, for the fades on it
  let fade = null;   // a fade handle being dragged (transitions.svelte.js fadeGesture)
  /** Each shot's rect in a w x H row (the hover outline, the shot the buttons sit on; cut: cutOf). */
  const layersOf = (w, H) => ({ shots: list.map((s, i) => ({ i, x0: X(app.view, w, s.start_ms), x1: X(app.view, w, s.end_ms), y0: 0, y1: H, cut: cutOf(i) })) });
  /** The insets (shot-insets.js) of a w x H row. */
  const insetsOf = (w, H) => shotInsets(list, { view: app.view, w, h: H });
  /** The roster's names for the type chip (Solo: the Actor). */
  const names = () => shotNames(app);
  /** A kit icon (stroke and fill paths, ui/kit/icons.js), size px, vertically centered on ym. */
  function kitIcon(ctx, name, x, ym, col, size) {
    let p = icons.get(name);
    if (!p) { const { s, f } = iconPaths(name); icons.set(name, (p = { s: s && new Path2D(s), f: f && new Path2D(f) })); }
    ctx.save(); ctx.translate(x, ym - size / 2); ctx.scale(size / 16, size / 16); ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.5; ctx.lineCap = ctx.lineJoin = 'round';
    if (p.s) ctx.stroke(p.s);
    if (p.f) ctx.fill(p.f);
    ctx.restore();
  }
  // paw-b4iv.4: continue (a wave: the script carries on through the shot) / mute (a flat line: it goes quiet), 16x16 paths
  const FLOW_ICON = { continue: 'M1 8Q4.5 2 8 8T15 8', mute: 'M1.5 8H14.5' };
  const flowGlyph = (ctx, flow, x, ym, col, size = 10) => { ctx.save(); ctx.translate(x, Math.round(ym - size / 2)); ctx.scale(size / 16, size / 16); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke(new Path2D(FLOW_ICON[flow])); ctx.restore(); };
  const round = (ctx, x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
  // ---- paw-rcjp: the row as the progress surface (progress-field.js): the running job's field, its pulse and drain, the
  // tracker's confidence in tracked shots. The field clock bumps fieldTick only while a job runs or drains.
  let fieldTick = $state(0), reduced = $state(false), fcells = null;
  const pfield = progressField(() => fieldTick++);
  const STAGE_INK = { scenes: 'intent', loop: 'intent', describe: 'highlight', track: 'reality', score: 'reality' };
  $effect(() => { const f = () => (reduced = reducedAt(document.documentElement)); f(); return watchLook(f); });

  $effect(() => () => pfield.set(null, true));
  /** The field under the Shots labels (holes: the text boxes); -> whether anything was drawn. */
  function paintField(ctx, w, h, holes) {
    fieldTick;
    if (import.meta.env.VITE_TEST_ID) window.__fieldHoles = holes;   // dev/progress-field-check.mjs: the labels the field leaves out
    pfield.set(jobOf(tr, app.durationMs), reduced);   // here, not in an effect: the paint must see this job, whatever order effects run in
    const t = performance.now(), v = app.view, job = pfield.geom(t, (ms) => X(v, w, ms)), conf = [];
    for (const s of list) {
      const x0 = X(v, w, s.start_ms), x1 = X(v, w, s.end_ms), cf = x1 > 0 && x0 < w ? tr?.shotRunOf?.(s)?.confidence : null;
      if (cf?.t?.length) conf.push({ x0, x1, at: (x) => seriesAt(cf, xToMs(v, w, x)) });
    }
    if (!job && !conf.length) return false;
    const T = theme(), ink = T[STAGE_INK[job?.key] || 'reality'];
    // paw-svg5: the columns behind the front rise with what the job streamed (progress-field.js jobData / liveCols)
    let col = null, cuts = [], ripples = [];
    if (job) {
      const ms = (x) => xToMs(v, w, x), t0 = ms(job.x0), t1 = ms(job.x1);
      const d = jobData({ key: job.key, feed: tr.feed, frames: tr.live?.frames, spans: tr.jobSpans, t0, t1, endAt: pfield.endAt });
      const lps = [];
      for (const l of loops) {
        const m = loopMeta.get(l.id), e = Math.max(l.t1, l.tiledTo || 0, l.auto?.end || 0);
        if (m?.P > 0 && e > t0 && l.t0 < t1 && X(v, w, e) <= job.hi + 1) lps.push({ t0: l.t0, t1: e, P: m.P, at: pfield.since('loop:' + l.id, t) });
      }
      const c = liveCols({ ...d, loops: lps, now: t, still: reduced, gapMs: 1.5 * v.span / Math.max(1, w) });
      col = (a, b) => c(ms(a), ms(b));
      cuts = d.cuts.map((ms) => X(v, w, ms));
      // paw-ysxd: a cut lands (its hit and ring) when the front reaches it, from the band's middle
      if (!reduced) for (let k = 0; k < cuts.length; k++) {
        if (cuts[k] > job.hi + 1) continue;
        const age = t - pfield.since('cut:' + d.cuts[k], t);
        if (age < KR.MS) ripples.push({ x: cuts[k], y: (h - 3) / 2, age });
      }
    }
    fcells = fieldCells(w, h, window.devicePixelRatio || 1, reduced ? 0 : t, { y0: 0, y1: h - 3, job, conf, holes, col, cuts, ripples, idle: job?.idle }, fcells);
    paintCells(ctx, fcells, [mixRgb(ink, T.bg, KT.FIELD), ink, mixRgb(ink, T.txHi, 0.55), mixRgb(T.reality, T.bg, KT.TINT)]);
    return true;
  }
  // ---- paw-s9kq: where the Flow field run that plays is unsure (low-confidence.js): a diagonal hatch over the shot band, orange
  // doubtful, red low, above the 2 px tracked-state line. It goes once the stretch plays another run, is baked or edited. ----
  const lowConf = $derived(tr?.lowConf || []);
  const HATCH_INK = (T, level) => (level === 'low' ? T.bad : T.series('orange', T.warn));
  function paintLowConf(ctx, w, h, T, y1) {
    const v = app.view;
    for (const q of lowConf) {
      const a = Math.max(0, X(v, w, q.t0)), b = Math.min(w, Math.max(X(v, w, q.t1), X(v, w, q.t0) + 2));
      if (b > 0 && a < w) paintHatch(ctx, a, b, y1, h - 3, HATCH_INK(T, q.level));
    }
  }
  const trackState = (i) => shotState(app, i, tln);   // shot-acts.js: 'baked' | 'live' | 'filled' | 'bridged' | 'generated' | '' (not yet)
  const STATE_LINE = { baked: 'Baked: permanent points, Unbake returns it to its run', live: 'Live: plays its run, Bake makes it permanent', filled: 'Filled from the shots around it, not tracked', bridged: 'Bridged from the shots around it, not tracked', generated: 'Generated, not tracked', '': 'Not tracked yet' };
  /** Groups found again after a cut and not yet accepted, drawn on shot i's frames. */
  const unconfirmed = (i) => (list[i]?.groups || []).filter((g) => g.unconfirmed && g.t_ms >= list[i].start_ms && g.t_ms < list[i].end_ms).length;

  // ---- paw-llaa: the loops, merged into the Shots strip (the Loops row is gone; owner: "we merge the loops at the bottom
  // into the shots, they get the solid then dashed for every repeat, and you can edit or remove them from there") ----
  // A band along the top of the Shots strip (the fades' band: a fade's handles still win there): each loop's first pass
  // solid in its color, every repeat a dash-box (pass by pass, to count them), a tint only when a pass is under 3 px; an
  // approximate loop (the loop search) dotted and lighter; its words ("8 f × 28") on the shot's label line, the rest in its
  // tip. Click: select it and highlight where its pictures play; drag the solid first pass: move (its edges: resize); the
  // end handle of a tiled loop / the tab right of an untiled one: tiles; ×: remove; double-click / Enter: options;
  // right-click: its menu. Shots that hold the same loop footage get a chain on their label: click it to highlight them
  // and go to the next one.
  const loops = $derived(listOf(app, 'loops'));
  const light = $derived((tl.themeTick, typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'));
  const looks = $derived((loops, light, loopLooks(app, light)));
  const loopMeta = $derived.by(() => {
    const m = new Map();
    for (const l of loops) {
      const P = LP.periodOf(l, A.fmOf(app)), s = A.scriptOf(app, l), cyc = LP.cycleOf(s, l, P);
      m.set(l.id, { P, points: cyc.length, warn: LP.seamWarning(cyc, P), stale: LP.needsRetile(s, l, P), info: LP.loopInfo(l, A.fmOf(app)) });
    }
    return m;
  });
  // the loop search's finds under loop_min_confidence are no suggestion (paw-ef73.10); none over a loop already there
  const minConf = $derived(+(tr?.loopVals?.loop_min_confidence ?? 0.5));
  const sugs = $derived(LP.suggestions(list).filter((s) => (s.confidence ?? 0) >= minConf).filter((s) => !loops.some((l) => l.t0 < s.t1 && s.t0 < Math.max(l.t1, l.tiledTo || 0, l.auto?.end || 0))));
  // re-tile prompt: one toast when a tiled loop goes stale (not on every edit of the burst)
  const staleIds = $derived(app.doc.loops.filter((l) => A.isStale(app, l)).map((l) => l.id));
  const notes = untrack(() => A.staleNotes(app));
  $effect(() => { const ids = staleIds; untrack(() => notes(ids)); });
  onDestroy(() => notes([]));
  let loopDrag = null, hotLoop = $state(null), readout = $state(null), chains = [], endings = [], signs = [];   // signs: the camera words and the "?"s of re-found parts, for F1 [{x0, x1, y0, y1, hit}]; chains: the chain glyphs painted [{x0, x1, y0, y1, i}]; endings: the ending words
  const TAB_W = 9;
  /** The loops' band in a Shots strip [y1, H): {a, b} px. */
  const bandOf = (y1, H) => { if (H - y1 < 18) return { a: y1, b: y1 + 4 };   // a squeezed row: the labels keep the room for a whole line
    const bh = Math.max(5, Math.min(8, Math.round((H - y1) * 0.32))); return { a: y1 + 2, b: y1 + 2 + bh }; };
  const loopText = (o) => `${o.l.auto?.approx && isAuto(o.l) ? '~' : ''}${o.g.frames} f × ${passesText(o.g)}`;
  const shotsOf = (t0, t1) => list.flatMap((s, i) => (s.start_ms < t1 && t0 < s.end_ms ? [i] : []));
  /** Where the label line starts (y): every label and loop's words of the row stand on one line, the strip's middle; a strip too low for
   *  that under the loops' band (and a video with loops) moves the whole line under it. */
  const lineTop = (y1, H) => { const b = bandOf(y1, H).b; return looks.size && b > (y1 + H) / 2 - 6 ? b : y1; };

  function paintLoops(ctx, w, H, T, y1) {
    const v = app.view, B = bandOf(y1, H), bh = B.b - B.a;
    ctx.save(); ctx.beginPath(); ctx.rect(0, y1, w, H - y1); ctx.clip();
    for (const s of sugs) {   // a detected period not marked yet: a faint dotted box (click: add it)
      const x0 = X(v, w, s.t0), x1 = X(v, w, s.t1);
      if (x1 < 0 || x0 > w) continue;
      ctx.setLineDash([1, 2]); ctx.strokeStyle = T.txMut; ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, B.a + 0.5, Math.max(1, x1 - x0 - 1), bh - 1); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    for (const o of looks.values()) {
      const l = o.l, bd = loopBand(l, o.g, v, w), m = loopMeta.get(l.id);
      if (bd.xe < 0 || bd.x0 > w) continue;
      const sel = tl.loop === l.id, lit = sel || hotLoop === l.id, approx = !!l.auto?.approx && isAuto(l), col = o.color, rep = m?.stale ? T.warn : col;
      // the repeats: one dash per pass (a lighter block, a gap between: count them); an approximate loop's dotted boxes;
      // under 4 px a pass, the dashes would merge: a tint
      if (!bd.passes || bd.passes.some((p) => p.x1 - p.x0 < 4)) { ctx.fillStyle = rep; ctx.globalAlpha = approx ? 0.18 : 0.38; ctx.fillRect(bd.x1, B.a, Math.max(1, bd.xe - bd.x1), bh); }
      else for (const p of bd.passes) {
        const pw = p.x1 - p.x0, gap = pw >= 10 ? 2 : 1;
        if (p.x1 < 0 || p.x0 > w) continue;
        if (approx) { ctx.strokeStyle = rep; ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.setLineDash([1, 2]); ctx.strokeRect(p.x0 + gap + 0.5, B.a + 0.5, pw - 2 * gap - 1, bh - 1); ctx.setLineDash([]); continue; }
        ctx.fillStyle = rep; ctx.globalAlpha = 0.5; ctx.fillRect(p.x0 + gap, B.a + 1, pw - 2 * gap, bh - 2);
      }
      ctx.globalAlpha = 1;
      // the first pass: solid (an approximate loop: dotted, lighter)
      const cw = Math.max(1, bd.x1 - bd.x0);
      ctx.fillStyle = col; ctx.globalAlpha = approx ? 0.3 : 0.9; ctx.fillRect(bd.x0, B.a, cw, bh); ctx.globalAlpha = 1;
      if (approx) { ctx.setLineDash([1, 2]); ctx.strokeStyle = col; ctx.strokeRect(bd.x0 + 0.5, B.a + 0.5, cw - 1, bh - 1); ctx.setLineDash([]); }
      if (A.isLooping(app, l)) { ctx.fillStyle = T.highlight; ctx.fillRect(bd.x0, B.a - 2, cw, 2); }
      if (m?.warn && bd.x1 >= 0 && bd.x1 <= w) { ctx.fillStyle = T.warnInk; ctx.fillRect(bd.x1 - 0.5, B.a - 1, 1.5, bh + 2); }   // the seam jumps
      if (sel) { ctx.strokeStyle = T.txHi; ctx.lineWidth = 1.5; ctx.strokeRect(bd.x0 - 0.25, B.a - 1.25, Math.max(1, bd.xe - bd.x0) + 0.5, bh + 2.5); }
      if (!lit) continue;
      if (LP.isTiled(l)) { ctx.fillStyle = col; ctx.fillRect(bd.xe - 1.5, B.a - 2, 3, bh + 4); }   // the tiles' end handle
      else if (!isAuto(l) && (m?.points ?? 0) >= 2) { ctx.fillStyle = col; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(bd.x1 + 1, B.a); ctx.lineTo(bd.x1 + TAB_W, B.a + bh / 2); ctx.lineTo(bd.x1 + 1, B.b); ctx.fill(); ctx.globalAlpha = 1; }   // drag right: tile
      const xr = xOf(bd);
      if (xr != null) {   // ×: remove
        ctx.fillStyle = T.card; ctx.fillRect(xr - 5, B.a - 1, 10, bh + 2); ctx.strokeStyle = T.txHi; ctx.lineWidth = 1.2; ctx.beginPath();
        const c = (B.a + B.b) / 2; ctx.moveTo(xr - 2.5, c - 2.5); ctx.lineTo(xr + 2.5, c + 2.5); ctx.moveTo(xr + 2.5, c - 2.5); ctx.lineTo(xr - 2.5, c + 2.5); ctx.stroke();
      }
    }
    ctx.restore();
  }
  /** The × of a loop drawn as bd: its center x (inside the right end of its band, clear of a tiles' handle), or null when too narrow. */
  const xOf = (bd) => (bd.xe - bd.x0 >= 22 ? bd.xe - 9 : null);
  /** The loops' words on their shots' label line: "8 f × 28" in the loop's color, after the shot's own label (labEnd[i]). */
  function paintLoopWords(ctx, w, H, y1, labEnd) {
    const v = app.view, y = (lineTop(y1, H) + H) / 2 + 0.5;
    ctx.save(); ctx.font = font(9, true, 600); ctx.textBaseline = 'middle';
    let last = -Infinity;
    for (const o of [...looks.values()].sort((a, b) => a.l.t0 - b.l.t0)) {
      const i = sceneIndexAt(list, o.l.t0), x = Math.max(X(v, w, o.l.t0) + 3, endBefore(labEnd, i) + 6, last + 8, 2);
      const end = Math.min(X(v, w, o.g.end), list[i] ? X(v, w, list[i].end_ms) - CUT_REACH - 2 : w, w - CAP_W), txt = loopText(o);
      if (end - x < ctx.measureText(txt).width + 2) continue;
      ctx.fillStyle = o.color; ctx.fillText(txt, x, y);
      last = labEnd[i] = x + ctx.measureText(txt).width;
    }
    ctx.restore();
  }
  /** The highlighted matches (tl.match): every span outlined on the Shots strip, in its color. */
  function paintMatch(ctx, w, H, T, y1) {
    const M = tl.match;
    if (!M) return;
    const v = app.view, spans = M.spans || [];
    ctx.strokeStyle = M.color || T.txHi; ctx.fillStyle = M.color || T.txHi; ctx.lineWidth = 2;
    for (const s of spans) {
      const a = X(v, w, s.t0), b = X(v, w, s.t1);
      if (b < 0 || a > w) continue;
      ctx.globalAlpha = 0.12; ctx.fillRect(a, y1, Math.max(2, b - a), H - y1); ctx.globalAlpha = 1;
      ctx.strokeRect(a + 1, y1 + 1, Math.max(1, b - a - 2), H - y1 - 2);
    }
  }
  /** A chain (two links), 11 x 7 px from (x, cy - 3.5). */
  function chainGlyph(ctx, x, cy, col, hollow = false) {
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = hollow ? 1 : 1.4;
    if (hollow) ctx.setLineDash([1.5, 1.2]);   // paw-0zwb: found by the loop-pair search (the same loop re-framed), not exact repeats
    const r = (cx) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(cx, cy - 2.5, 6, 5, 2.5); else ctx.rect(cx, cy - 2.5, 6, 5); ctx.stroke(); };
    r(x + 0.5); r(x + 4.5); ctx.restore();
  }
  const mss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  /** The chain's words for shot i: "Same loop as shot 20.1 (1:43) and 23.2 (3:10) · same footage as shot 14, cropped ×1.8". */
  function chainText(i) {
    const e = linksOf(app).get(i);
    if (!e) return '';
    const cj = new Set((e.crops || []).map((c) => c.j)), names = e.others.filter((k) => !cj.has(k)).map((k) => `${shotLabel(list, k)} (${mss(list[k].start_ms)})`);
    const loop = names.length ? `Same loop as shot ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}` : '';
    const crops = (e.crops || []).map((c) => (c.via === 'loops'   // paw-0zwb
      ? `same loop as shot ${shotLabel(list, c.j)}, ${c.tighter ? 'this one ' : ''}re-framed ×${(+c.scale || 1).toFixed(1)}: matched on all ${c.frames} frames, ${c.checks?.ok ?? 0} spot checks ok`
      : `same footage as shot ${shotLabel(list, c.j)}, ${c.tighter ? 'this one ' : ''}cropped ×${(+c.scale || 1).toFixed(1)}`));
    const t = [loop, ...crops].filter(Boolean).join(' · ');
    return `${t[0].toUpperCase()}${t.slice(1)} · click: highlight them and go to the next`;
  }
  const chainColor = (i, T) => {
    const f = linksOf(app).get(i)?.fams[0], s = list[i];
    for (const o of looks.values()) if (f != null && o.group === f) return o.color;
    for (const o of looks.values()) if (s && o.l.t0 < s.end_ms && s.start_ms < o.g.end) return o.color;   // a crop link: the color of a loop on the shot
    return T.txVal;
  };
  /** A click on shot i's chain: its linked shots highlighted, the playhead on the next one (round the set). The hook for
   *  paw-ef73.33 (reuse the linked shot's script / run): linksOf(app).get(i).others, the shots that play the same loop. */
  function followChain(i) {
    const e = linksOf(app).get(i);
    if (!e) return;
    const all = [i, ...e.others].sort((a, b) => a - b), next = all[(all.indexOf(i) + 1) % all.length], s = list[next];
    showMatch(app, { shots: all, color: chainColor(i, theme()), text: 'chain' });
    app.player.seek(landAt(app, s.start_ms, s.end_ms));
    const v = app.view;
    if (s.start_ms < v.start || s.end_ms > v.start + v.span) app.setView({ start: Math.max(0, s.start_ms - v.span * 0.2), span: v.span });
    app.usage?.note?.('loops:chain', { shots: all.length });
  }
  /** What the pointer is on among the loops (the Shots strip's band), or null:
   *  {kind: 'loopX' | 'loopEnd' | 'loopCycle' (part: t0 | t1 | body) | 'loopPasses' | 'loopSug', l?, s?, t}. */
  function loopHit(x, y, w, H, y1) {
    const B = bandOf(y1, H), v = app.view;
    if (y < B.a - 3 || y > B.b + 3) return null;
    for (const o of looks.values()) {
      const l = o.l, bd = loopBand(l, o.g, v, w), xr = xOf(bd);
      if ((tl.loop === l.id || hotLoop === l.id) && xr != null && Math.abs(x - xr) <= 5) return { kind: 'loopX', l };
      if (LP.isTiled(l) && Math.abs(x - bd.xe) <= 5) return { kind: 'loopEnd', l };
      if (!LP.isTiled(l) && !isAuto(l) && (loopMeta.get(l.id)?.points ?? 0) >= 2 && x > bd.x1 + 1 && x <= bd.x1 + TAB_W + 2) return { kind: 'loopEnd', l };
    }
    const hi = hitInterval(loops, v, w, x, 4);
    if (hi) return { kind: 'loopCycle', l: hi.item, part: hi.part };
    const t = xToMs(v, w, x);
    for (const o of looks.values()) if (t >= o.l.t0 && t < o.g.end) return { kind: 'loopPasses', l: o.l, t };
    const s = sugs.find((q) => t >= q.t0 && t < q.t1);
    return s ? { kind: 'loopSug', s, t } : null;
  }
  const chainAt = (x, y) => chains.find((c) => x >= c.x0 - 2 && x < c.x1 + 2 && y >= c.y0 - 2 && y < c.y1 + 2) ?? null;
  const endingAt = (x, y) => endings.find((c) => x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1) ?? null;
  /** The ending word shot i shows ('none': no word). */
  const endingShown = (i) => endingOf(app, i, tln);
  /** The ending word's menu: Intro / Outro / After / None, and back to the guess once he picked (scenes-menu.js endingItems; shot-acts.js
   *  pickEnding: one undo step, the fix log says what it was; the shot's Ending submenu picks through it too). */
  function endingMenu(e, i) {
    showContextMenu(e, [{ section: `Shot ${shotLabel(list, i)} ending` }, ...endingItems(endingShown(i), list[i]?.ending, { ending: pickEnding(app, i) })], { source: e.currentTarget });
  }
  const LOOP_CURSOR = { loopX: 'pointer', loopEnd: 'ew-resize', loopPasses: 'pointer', loopSug: 'pointer' };
  function loopHint(h) {
    const k = (id) => fmtKeys(app.commands.keysFor?.(id)?.[0] || '');
    if (h.kind === 'loopSug') return `Detected loop period (${h.s.frames ? h.s.frames + ' f' : Math.round(h.s.period) + ' ms'}) · click: add it as a loop`;
    if (h.kind === 'loopX') return `Remove this loop (${k('lanes.delete')})`;
    if (h.kind === 'loopEnd') {
      // paw-j3to: the footage goes on at another phase: a click on the tiles' end continues it there
      const c = LP.isTiled(h.l) ? h.l.cont : null, more = c ? ` · the pictures go on with the same cycle ${Math.abs(c.shift)} frame${Math.abs(c.shift) > 1 ? 's' : ''} ${c.shift > 0 ? 'later' : 'earlier'}: click to continue from here, shifted` : '';
      return LP.isTiled(h.l) ? `Tiles' end${more} · drag: tile extent (whole cycles; Shift free)` : 'Drag right: tile this cycle';
    }
    const words = loopsInWords(app).get(h.l.id)?.short ?? '';
    return `Loop ${words} · click: select · ${h.kind === 'loopCycle' ? (h.part === 'body' ? 'drag: move' : 'drag: resize') + ' · ' : ''}double-click: options · right-click: more`;
  }
  function loopTip(h) {
    if (h.kind === 'loopSug') return `Detected loop ${h.s.frames ? h.s.frames + ' f · ' : ''}${LP.sugPeriod(h.s, A.fmOf(app)).toFixed(1)} ms (${h.s.kind ?? 'motion'} ${Math.round((h.s.confidence ?? 0) * 100)}%) · click: add it`;
    if (h.kind !== 'loopCycle' && h.kind !== 'loopPasses') return loopHint(h);
    const l = h.l, m = loopMeta.get(l.id), o = looks.get(l.id), wd = loopsInWords(app).get(l.id);
    const lines = [wd?.long ?? '', `${LP.loopLabel(l, A.fmOf(app))}${m?.info.exact ? '' : ' (not a whole number of frames)'}`];
    if (h.kind === 'loopPasses' && o) lines.push(`pass ${passAt(l, o.g, h.t, gridOf(app.player)) + 1} of ${o.g.n}`);
    if (LP.isTiled(l)) lines.push(`tiled ×${((l.tiledTo - l.t0) / m.P).toFixed(1)}${m.stale ? ' · out of date: re-tile' : ''}`);
    if (m?.warn) lines.push(`seam jumps ${m.warn.dpos} in ${Math.round(m.warn.dt)} ms`);
    return lines.filter(Boolean).join('\n');
  }
  /** A press on a loop (the band). -> true when handled. */
  function loopDown(e, el, h) {
    const w = el.clientWidth, x = localX(e, el);
    tl.cut = null;
    if (h.kind === 'loopX') { A.deleteLoop(app, h.l.id); clearMatch(); hotLoop = null; return true; }
    if (h.kind === 'loopSug') { loopDrag = { sug: h.s, x0: x }; return true; }
    tl.loop = h.l.id;
    el.setPointerCapture?.(e.pointerId);
    if (h.kind === 'loopEnd') {
      const l = h.l, P = loopMeta.get(l.id).P, max = LP.roomOf(app.doc.loops, l, durOf(app)).hi;
      const d = { id: l.id, end: l.tiledTo ?? l.t1, x0: x, cont: LP.isTiled(l) && !!l.cont, head: follower(app), tile: (ev) => {
        d.end = LP.tiledEndAt(l, xToMs(app.view, w, localX(ev, el)), { P, snap: !ev.shiftKey, max });
        d.head.to(d.end);   // the playhead follows the tiled end
        setDraft('loops', app.doc.loops.map((q) => (q.id === l.id ? { ...q, tiledTo: d.end } : q)));
        const n = (d.end - l.t0) / P;
        readout = { x: X(app.view, w, d.end), text: d.end <= LP.cycleEnd(l, P) ? 'no tiles' : `×${Number.isInteger(Math.round(n * 1000) / 1000) ? Math.round(n) : n.toFixed(2)} · to ${fmtMs(d.end)}` };
      } };
      loopDrag = d;
      return true;
    }
    if (h.kind === 'loopCycle') {
      loopDrag = { id: h.l.id, part: h.part, looping: A.isLooping(app, h.l), d: dragLoop(app, el, e, h.l, h.part) };
      cursor = h.part === 'body' ? 'grabbing' : 'ew-resize';
      return true;
    }
    loopDrag = { click: h.l.id };   // the passes: a click selects and highlights
    return true;
  }
  function loopMove(e, el) {
    const d = loopDrag, w = el.clientWidth;
    if (d.d) {
      d.d.move(e);
      const it = tl.draft.loops?.find((q) => q.id === d.id), at = d.part === 't0' ? 't0' : 't1';
      readout = it ? { x: X(app.view, w, it[at]), text: `${LP.loopLabel(it, A.fmOf(app))} · ${at === 't0' ? 'in' : 'out'} ${fmtMs(it[at])}` } : null;
    } else if (d.tile && (d.moved ||= Math.abs(localX(e, el) - d.x0) >= CLICK_PX)) d.tile(e);
  }
  function loopUp(e, el) {
    const d = loopDrag;
    loopDrag = null; readout = null;
    if (d.tile && !d.moved) { d.head.end(); if (d.cont) A.continueShifted(app, d.id); else showLoopMatch(app, d.id); return; }   // a click moves no end; paw-j3to: the offer
    if (d.tile) { d.tile(e); readout = null; d.head.end(); clearDraft('loops'); A.setTiledEnd(app, d.id, d.end); return; }
    if (d.sug) { if (Math.abs(localX(e, el) - d.x0) < CLICK_PX) A.acceptSuggestion(app, d.sug); return; }
    if (d.click) { showLoopMatch(app, d.click); return; }
    if (!d.d.end(e)) showLoopMatch(app, d.id);
    else if (d.looping) { const l = A.getLoop(app, d.id); if (l) app.player.setLoop(l); }
  }
  function loopCancel() { loopDrag?.d?.cancel(); if (loopDrag?.tile) { clearDraft('loops'); loopDrag.head.cancel(); } loopDrag = null; readout = null; }
  /** Right-click on a loop: its menu (every entry a command naming the loop, as the Loops row had) + the same-frame steps. */
  function loopMenu(e, h) {
    const t = h.t ?? xToMs(app.view, e.currentTarget.clientWidth, localX(e, e.currentTarget));
    if (h.kind === 'loopSug') { showContextMenu(e, [{ id: 'add', label: `Add detected loop (${h.s.frames ? h.s.frames + ' f' : Math.round(h.s.period) + ' ms'})`, help: 'timeline#loops-that-pawscript-finds', icon: 'add', run: () => A.acceptSuggestion(app, h.s) }]); return; }
    const l = h.l, id = l.id, m = loopMeta.get(id), tiled = LP.isTiled(l), avg = A.avgState(app, l)?.on ?? !!l.avg, one = A.avgWhy(app, l);
    tl.loop = id;
    const target = LP.tileTarget(l, { range: app.doc.range, scenes: list, loops: app.doc.loops, dur: durOf(app) });
    const kf = (c) => app.commands.keysFor?.(c)?.[0];
    const cmd = (c, label, o = {}) => ({ id: c, label, shortcut: kf(c), run: () => app.commands.run(c, { id }), ...o });
    const ft = frameStartOf(t, gridOf(app.player));
    showContextMenu(e, [
      { section: `Loop · ${loopsInWords(app).get(id)?.short ?? ''}` },
      { label: 'Next same frame', help: 'timeline#the-loop-bar/next-same-frame-previous-same-frame', shortcut: kf('loops.nextSame'), run: () => seekSame(app, 1, ft) },
      { label: 'Previous same frame', help: 'timeline#the-loop-bar/next-same-frame-previous-same-frame', shortcut: kf('loops.prevSame'), run: () => seekSame(app, -1, ft) },
      { label: 'Show where it plays', run: () => showLoopMatch(app, id) },
      { separator: true },
      cmd('loops.tile', target ? `Tile to ${target.why} end (${fmtMs(target.end)})` : 'Tile…', { help: 'timeline#loop-options/tile-re-tile', icon: 'layers', disabled: m.points < 2 }),
      cmd('loops.retile', m.stale ? 'Re-tile (cycle changed)' : 'Re-tile', { help: 'timeline#loop-options/tile-re-tile', icon: 'refresh', disabled: !tiled }),
      { separator: true },
      { label: 'Average the passes', type: 'checkbox', checked: avg, disabled: !!one, tip: one || undefined, run: () => A.setLoopAvg(app, id, !avg) },
      cmd('loops.playback', 'Loop playback', { help: 'timeline#loop-options/loop-playback', icon: 'loop', type: 'checkbox', checked: A.isLooping(app, l), shortcut: kf('loop.playToggle') }),
      { label: 'Options…', run: () => { loopPop.id = id; } },
      { separator: true },
      cmd('loops.remove', 'Delete loop', { icon: 'delete', shortcut: kf('lanes.delete') }),
    ]);
  }
  let anchorEl = $state();
  const popLoop = $derived(A.getLoop(app, loopPop.id));

  function paint(ctx, w, h) {
    const H = h;
    const T = theme(), v = app.view, sc = list, sh = -1, y1 = 0;   // no header strip: the shot band is the whole row [0, H) (scenes-hit.js reads it as [sh + 1, H))
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    if (!sc.length) {
      if (!paintField(ctx, w, h, [])) drawHint(ctx, h, app.mode === 'scenes' ? 'No shots: detect them in the Shots panel' : 'No shots: detect them in the Shots tab');
      paintLowConf(ctx, w, h, T, y1);
      return;
    }
    // paw-tog0: no zoom-wide switch any more (one narrow shot anywhere used to hide every grip and number): each boundary keeps
    // its grip while it has room (lod.js shownGrips; the selected, hovered and near one always), each shot its number while
    // it fits before the next drawn grip (layoutLabels)
    const job = tr?.busyRange, L = layersOf(w, H), labEnd = [], links = linksOf(app), labs = [];
    const grips = gripsShown(w), cutX = (k) => X(v, w, sc[k].start_ms);
    // stop[k]: x of the first drawn grip or cutaway at or after boundary k (a label runs up to it), from the right edge in
    const stop = new Float64Array(sc.length + 1).fill(Infinity);
    for (let k = sc.length - 1; k >= 1; k--) { const xk = cutX(k); stop[k] = xk > w ? Infinity : grips.has(k) || L.shots[k]?.cut ? xk : stop[k + 1]; }
    // wideFrom[k]: x of the first shot at or after k that has room for its own number: a narrow shot's label never runs over it
    const wideFrom = new Float64Array(sc.length + 1).fill(Infinity), ly = lineTop(y1, h);
    for (let k = sc.length - 1; k >= 1; k--) wideFrom[k] = X(v, w, sc[k].end_ms) - cutX(k) >= OWN_W ? cutX(k) - 2 : wideFrom[k + 1];
    let lf = '';   // the label font last set (setting ctx.font is a parse: once per change, not per shot)
    const setFont = (f) => { if (f !== lf) ctx.font = lf = f; };
    chains = []; endings = []; signs = [];
    const ins = insetsOf(w, H), nm = names(), leads = new Map();   // leads: inset -> numX (shot-insets.js labelAt)
    {
      for (let i = 0; i < sc.length; i++) {
        const s = sc[i], x0 = X(v, w, s.start_ms), x1 = X(v, w, s.end_ms), cut = L.shots[i].cut;
        if (x1 < 0 || x0 > w) continue;
        const a = Math.max(0, x0), b = Math.min(w, x1), blank = shotView(tln, i) === 'blank', sel = sceneSelected(i), wide = b - a >= TICK_MIN;
        // Task 3.5: one block per shot (no shade by scene or take), 1 px in from each cut, its edge in the row's line ink
        const ba = Math.max(-2, x0) + 1, bb = Math.min(w + 2, x1) - 1;
        round(ctx, ba + 0.5, y1 + 1.5, Math.max(0, bb - ba - 1), h - y1 - 4, Math.min(3, Math.max(0, bb - ba) / 2));
        ctx.fillStyle = blank ? T.mediaBg : T.card; ctx.fill(); ctx.strokeStyle = T.line3; ctx.lineWidth = 1; ctx.stroke();
        if (sel) { ctx.fillStyle = T.reality; ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; }
        if (shotView(tln, i) === 'internal' && b - a > 8) { ctx.save(); ctx.setLineDash([2, 2]); ctx.strokeStyle = T.txVal; ctx.lineWidth = 1; ctx.strokeRect(a + 3.5, y1 + 3.5, b - a - 7, h - y1 - 8); ctx.restore(); }   // internal view: a dotted inset (never solid: that is the active shot)
        // tracked state: a 2 px line at the bottom
        const ts = wide ? trackState(i) : '';
        if (ts) {
          ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = ts === 'baked' ? T.reality : ts === 'live' ? T.txVal : ts === 'generated' ? T.txMut : T.ok;
          if (ts === 'live' || ts === 'bridged') ctx.setLineDash([4, 3]); else if (ts === 'generated') ctx.setLineDash([1, 3]);
          ctx.beginPath(); ctx.moveTo(a + 1, h - 1); ctx.lineTo(b - 1, h - 1); ctx.stroke(); ctx.restore();
          // paw-40ps: a live shot's baked run pieces (an edit / Bake of one piece): solid over their part of the line
          if (ts === 'live') for (const p of tr?.bakeState?.(i).pieces || []) if (p.state === 'baked') {
            const pa = Math.max(a + 1, X(v, w, p.t0)), pb = Math.min(b - 1, X(v, w, p.t1));
            if (pb > pa) { ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = T.reality; ctx.beginPath(); ctx.moveTo(pa, h - 1); ctx.lineTo(pb, h - 1); ctx.stroke(); ctx.restore(); }
          }
        }
        if (sel && i === tl.scene) { ctx.strokeStyle = T.reality; ctx.lineWidth = 2; ctx.strokeRect(a + 1, y1 + 1, Math.max(0, b - a - 2), h - y1 - 2); }   // the active shot
        const edge = s.transition, gw = Math.min(10, (x1 - x0) / 4);
        if (edge && !blank && gw >= 4) {   // soft edges: a ramp = fade, a cross = dissolve
          ctx.strokeStyle = T.txMut; ctx.lineWidth = 1.2; ctx.beginPath();
          const ya = h - 2, yb = y1 + 2;
          if (edge.in === 'fade') { ctx.moveTo(x0 + 1, ya); ctx.lineTo(x0 + gw, yb); }
          if (edge.in === 'dissolve') { ctx.moveTo(x0 + 1, ya); ctx.lineTo(x0 + gw, yb); ctx.moveTo(x0 + 1, yb); ctx.lineTo(x0 + gw, ya); }
          if (edge.out === 'fade') { ctx.moveTo(x1 - gw, yb); ctx.lineTo(x1 - 1, ya); }
          if (edge.out === 'dissolve') { ctx.moveTo(x1 - gw, yb); ctx.lineTo(x1 - 1, ya); ctx.moveTo(x1 - gw, ya); ctx.lineTo(x1 - 1, yb); }
          ctx.stroke();
        }
        if (a > w - CAP_W) continue;
        // the label (shot-insets.js labelParts): the shot's number, its type chip, the kind word, the chain, a "?" for re-found
        // groups, as many as fit before the next drawn grip (its room may run over a narrow shot whose grip is thinned out) and
        // the shot's next inset, else none (paw-tog0). An inset over its start holds the number there
        // (labelAt: the lead, drawn by paintInsets); the rest goes right after it.
        const fs = Math.max(8, Math.min(10, h - ly - 5)), lab = shotLabel(sc, i), chip = typeChip(s, nm), gs = Math.min(11, h - ly - 3);
        setFont(font(fs, true));
        const nw = textW(ctx, lab), P = labelAt(ins, i, Math.max(x0, 0) + LABEL_X + (edge?.in === 'fade' || edge?.in === 'dissolve' ? gw : 0), nw);   // ponytail: shots x insets per paint; group the insets by shot if a video ever has thousands
        if (P.lead) { leads.set(P.lead, P.numX); P.room = Math.min(P.room, x1 - CUT_REACH); }   // the rest stays in its shot
        const kd = shotKind(tln, i);   // paw-b4iv.4: intro / outro / blank say so
        const ids = labelParts({ lead: !!P.lead, cut: !!cut, kind: !!kd, chain: links.has(i), unconfirmed: unconfirmed(i) > 0 });
        setFont(font(fs, false, 500));
        const W = { number: nw + 5, chip: gs + 3 + textW(ctx, chip.label) + 6, kind: kd ? textW(ctx, kd) + fs + 8 : 0, chain: 14, '?': 10 };
        setFont(font(fs, true));
        labs.push({ i, x: P.x, room: Math.min(P.room, w - CAP_W, stop[i + 1] - CUT_REACH, sel || hot?.shot === i ? Infinity : wideFrom[i + 1]), ids, parts: ids.map((id) => W[id]), ly, fs, chip, gs, kd, flow: flowOf(i), col: blank ? T.series('gray') : sel ? T.txHi : T.txVal, force: sel || hot?.shot === i, pri: hot?.shot === i ? 1 : 0 });
      }
      // the labels, thinned where they would overlap (the selected / hovered shot's first)
      const shown = layoutLabels(labs);
      paintField(ctx, w, h, labs.flatMap((q, n) => (shown[n] ? [[q.x - 3, q.ly, q.x + q.parts.slice(0, shown[n]).reduce((s, p) => s + p, 0) + 3, h]] : [])));
      paintLowConf(ctx, w, h, T, y1);
      labs.forEach((q, n) => {
        if (!shown[n]) return;
        const i = q.i, ym = (q.ly + h) / 2 + 0.5;
        let x = q.x;
        q.ids.slice(0, shown[n]).forEach((id, k) => {
          if (id === 'number') { setFont(font(q.fs, true)); ctx.fillStyle = q.col; ctx.fillText(shotLabel(sc, i), x, ym); }
          else if (id === 'chip') {   // Task 3.5: the type chip; detected (no type set): muted
            kitIcon(ctx, q.chip.icon, x, ym, q.chip.set ? T.txVal : T.txMut, q.gs);
            setFont(font(q.fs, false, 500)); ctx.fillStyle = q.chip.set ? T.tx : T.txMut; ctx.fillText(q.chip.label, x + q.gs + 3, ym);
            signs.push({ x0: x, x1: x + q.parts[k], y0: ym - 7, y1: ym + 7, hit: 'shots.camera' });
          } else if (id === 'kind') {
            flowGlyph(ctx, q.flow, x, ym, q.flow === 'continue' ? T.series('sky') : T.txMut, q.fs);
            setFont(font(q.fs, false, 500)); ctx.fillStyle = T.tx; ctx.fillText(q.kd, x + q.fs + 3, ym);
            if (ENDING_WORDS.includes(q.kd)) endings.push({ x0: x, x1: x + q.parts[k], y0: ym - 6, y1: ym + 6, i });   // a click names it (endingMenu)
          } else if (id === 'chain') {   // paw-llaa: the same loop in another shot
            const e = links.get(i), cj = new Set((e.crops || []).map((c) => c.j));
            chainGlyph(ctx, x, ym, chainColor(i, T), !!e.crops?.length && e.crops.every((c) => c.via === 'loops') && e.others.every((j) => cj.has(j)));
            chains.push({ x0: x, x1: x + 11, y0: ym - 4, y1: ym + 4, i });
          } else { ctx.fillStyle = T.warn; setFont(font(q.fs, true, 600)); ctx.fillText('?', x, ym); signs.push({ x0: x - 2, x1: x + 8, y0: ym - 7, y1: ym + 7, hit: 'shots.refound' }); }
          x += q.parts[k];
        });
        labEnd[i] = x;
      });
    }
    paintLoops(ctx, w, H, T, y1);
    paintLoopWords(ctx, w, H, y1, labEnd);
    // ---- cuts: a 1 px line in the shot band (paw-168y.2), drawn by the timeline's overlay (CutLines, from this row down) where
    // it is on, else here ----
    if (!overlayCuts(app.mode)) for (const l of cutLines(boundaryTimes(sc), v, w, tl.cut)) {
      const x = Math.round(l.x) + 0.5;
      ctx.save(); ctx.strokeStyle = l.sel ? T.reality : T.txMut; ctx.globalAlpha = l.sel ? 0.9 : 0.6; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, h); ctx.stroke(); ctx.restore();
    }
    paintFades(ctx, app, v, w, [y1, h], T);
    paintInsets(ctx, w, T, sc, ins, leads, buttonsOf(L, h));
    paintHot(ctx, w, h, L, T, sh, y1);
    paintMatch(ctx, w, h, T, y1);
    // paw-168y (owner Q4): a grip shows only where a press would take it: the hovered, near or selected cut (the row keeps every
    // grip's room for the labels and the hit area as before)
    const taken = new Set([selectedCut(app), hot?.kind === 'cut' ? hot.i : -1, near.startsWith('shots:') ? +near.slice(6) : -1].filter((i) => grips.has(i)));
    paintGrips(ctx, w, h, T, sh, taken);
    h = H;
    drawRange(ctx, v, w, h, app.doc.range);
    if (tl.region?.lane === 'scenes') drawRange(ctx, v, w, h, tl.region);
    if (box) { const a = X(v, w, Math.min(box.t0, box.t1)), b = X(v, w, Math.max(box.t0, box.t1)); ctx.fillStyle = T.reality; ctx.globalAlpha = 0.15; ctx.fillRect(a, 0, b - a, h); ctx.globalAlpha = 0.8; ctx.strokeStyle = T.reality; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, 0.5, Math.max(0, b - a - 1), h - 1); ctx.globalAlpha = 1; }
    if (job) drawProgressText(ctx, v, w, { ...job, text: tr.progressLabel }, 0, h, (labEnd[sceneIndexAt(sc, Math.max(job.t0, v.start))] ?? -8) + 8);   // right of that shot's label and loop words
    // the strip names: the header column (ScenesHead.svelte, paw-168y.1)
    // the grip being taken (selected, hovered, near) is drawn over the names' plate too: what a press takes is seen (paw-tog0)
    const live = new Set([selectedCut(app), hot?.kind === 'cut' ? hot.i : -1, near.startsWith('shots:') ? +near.slice(6) : -1].filter((i) => grips.has(i) && cutX(i) > w - CAP_W - 8));
    if (live.size) paintGrips(ctx, w, h, T, sh, live);
    paintSeeds(ctx, w, h, T);
    paintLost(ctx, w, T);
    if (cutting && tl.draft.shots) { ctx.fillStyle = T.warn; ctx.fillRect(X(v, w, cutting.at()) - 1, 0, 2, h); }
  }

  // ---- paw-46du: the seed frames (painted parts, the runs' seeds; commands-scenes.js seedsOf): a small tab pointing up near the
  // foot of the Shots strip, in --intent (the playhead is --highlight: a mark under it stays seen), its base SEED_UP px over the
  // bottom edge (the row splitter's hit band takes the last 4 px), away from the ruler's cut ticks and bookmarks; over a cut it
  // sits on the lower end of the grip's pill (drawn over it); drawn over the strip names' plate too. Only those in view are visited (seedFrom: binary search), one per 2 px.
  // Hover: what and when; click: that exact frame; right-click: previous / next, Groups on that frame ----
  const SEED_W = 5, SEED_H = 7, SEED_UP = 5, SEED_HIT = 14;
  function paintSeeds(ctx, w, h, T) {
    const v = app.view, S = seedsOf(app);
    if (!S.length) return;
    ctx.save(); ctx.fillStyle = T.intent; ctx.strokeStyle = T.bg; ctx.lineWidth = 1;
    let last = -Infinity;
    for (let k = seedFrom(S, xToMs(v, w, -SEED_W - 1)); k < S.length; k++) {
      const x = X(v, w, S[k].t);
      if (x > w + SEED_W + 1) break;
      const lit = hot?.kind === 'seed' && hot.m.t === S[k].t;
      if (x - last < 2 && !lit) continue;
      last = x;
      const hw = lit ? SEED_W + 1 : SEED_W, hh = lit ? SEED_H + 2 : SEED_H;
      const yb = h - SEED_UP;
      ctx.beginPath(); ctx.moveTo(x - hw, yb); ctx.lineTo(x, yb - hh); ctx.lineTo(x + hw, yb); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  // ---- paw-xe4w: where the run that plays lost the parts it pins (lost-parts.js): a 2 px line along the top of the stretch in the
  // warning ink and a "?" at its middle. Hover: who and why; click: paint on its first frame (T then tracks only the stretch);
  // right-click: Paint, Checked. paw-7v261: a shot Flow may have upside down (way-doubt.js) wears the same; click: go there ----
  const lost = $derived([...(tr?.lost || []), ...(tr?.wayDoubts || [])]);
  const askTip = (q) => (q.way ? WAY_TIP : lostTip(q));
  function paintLost(ctx, w, T) {
    if (!lost.length) return;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(9, false, 700); ctx.lineWidth = 1.5;
    for (const { q, a, b, c } of lostMarks(lost, app.view, w)) {
      const lit = hot?.kind === 'lost' && hot.q.t0 === q.t0;
      ctx.fillStyle = T.warn; ctx.fillRect(Math.max(0, a), 0, Math.max(2, Math.min(w, b) - Math.max(0, a)), 2);
      ctx.beginPath(); ctx.arc(c, LOST_Y, lit ? LOST_R + 1 : LOST_R, 0, 2 * Math.PI);
      ctx.fillStyle = lit ? T.warn : T.bg; ctx.fill(); ctx.strokeStyle = T.warn; ctx.stroke();
      ctx.fillStyle = lit ? T.bg : T.warn; ctx.fillText('?', c, LOST_Y + 0.5);
    }
    ctx.restore();
  }
  /** The "?" under (x, y), or null. */
  const lostHit = (x, y, w) => lostAt(lostMarks(lost, app.view, w), x, y);
  /** The seed frame whose tab is under (x, y) in a w x H row (the strip's foot above the splitter's band, SEED_W + 2 px either
   *  side), or null. */
  function seedAt(x, y, w, H) {
    if (y < H - SEED_HIT || y >= H - SEED_UP + 1) return null;
    const S = seedsOf(app), v = app.view, r = SEED_W + 2;
    let best = null, bd = r + 0.01;
    for (let k = seedFrom(S, xToMs(v, w, x - r)); k < S.length; k++) {
      const d = X(v, w, S[k].t) - x;
      if (d > r) break;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = S[k]; }
    }
    return best;
  }
  const seedName = (m) => (m.painted.length ? 'Painted frame' : 'Start frame of a run');
  function seedTip(m) {
    const g = gridOf(app.player), n = frameLen(g) ? frameAt(m.t, g) : Math.round(m.t / (app.player.frameMs || 1000 / 30));
    const parts = m.painted.map((p) => partLabel(p) || 'a part'), kp = key('timeline.key.prevSeed'), kn = key('timeline.key.nextSeed');
    return [`${seedName(m)} · ${fmtMs(m.t)} (frame ${n})`,
      parts.length ? `Painted here: ${parts.slice(0, 4).join(', ')}${parts.length > 4 ? ` and ${parts.length - 4} more` : ''}` : '',
      m.runs.length ? `Run${m.runs.length > 1 ? 's' : ''} ${m.runs.join(', ')} start${m.runs.length > 1 ? '' : 's'} from this frame` : '',
      `Click: go there${kp || kn ? ` · ${kp} / ${kn}: previous / next painted frame` : ''}`, 'Right-click: more'].filter(Boolean).join('\n');
  }
  function seedMenu(e, m) {
    const kf = (c) => app.commands.keysFor?.(c)?.[0], go = (t) => app.player.seek(t, { exact: true }), S = seedsOf(app), fm = Math.max(1, (app.player.frameMs || 1000 / 30) / 2);
    const G = 'tracking.groups', canPaint = !peekGroups?.(app)?.on && app.commands.enabled(G);
    showContextMenu(e, [
      { section: `${seedName(m)} · ${fmtMs(m.t)}` },
      { label: 'Go to this frame', run: () => go(m.t) },
      { label: 'Previous painted frame', help: 'painting#the-card-of-painted-frames/previous-painted-frame-next-painted-frame', shortcut: kf('timeline.key.prevSeed'), disabled: S.length < 2, run: () => go(seedStep(S, m.t, -1, fm)) },
      { label: 'Next painted frame', help: 'painting#the-card-of-painted-frames/previous-painted-frame-next-painted-frame', shortcut: kf('timeline.key.nextSeed'), disabled: S.length < 2, run: () => go(seedStep(S, m.t, 1, fm)) },
      ...(canPaint ? [{ separator: true }, { label: `${app.commands.get(G)?.title || 'Groups'} on this frame`, help: 'painting#painting-parts', shortcut: kf(G), run: () => { go(m.t); app.commands.run(G); } }] : []),
    ], { source: e.currentTarget });
  }

  /** Task 3.5: the insets (shot-insets.js), flush in their shot (no shadow, 1 px in from each end): a cutaway in violet over the whole
   *  shot (dashed when nothing is carried through it), its label as much as fits before the shot's buttons (btns); the lead (over the
   *  shot's label start) the shot's number first. */
  function paintInsets(ctx, w, T, sc, ins, leads, btns = []) {
    for (const q of ins) {
      const a = Math.max(-2, q.x0 + 1), b = Math.min(w + 2, q.x1 - 1), ih = q.y1 - q.y0;
      if (b - a < 1 || q.x1 < 0 || q.x0 > w) continue;
      const ink = T.series('violet', T.intent);
      const edge = () => round(ctx, a + 0.5, q.y0 + 0.5, Math.max(0, b - a - 1), ih - 1, Math.min(3, (b - a) / 2));
      ctx.save(); edge(); ctx.fillStyle = T.card; ctx.fill(); ctx.clip();
      ctx.fillStyle = ink; ctx.globalAlpha = 0.3; ctx.fillRect(a, q.y0, b - a, ih); ctx.globalAlpha = 1;
      ctx.restore();
      edge(); if (!shotCarried(tln, q.i)) ctx.setLineDash([3, 2]);
      ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
      const r = Math.min(b, w - CAP_W, ...btns.filter((k) => k.x1 > a && k.x0 < b && k.y1 > q.y0 && k.y0 < q.y1).map((k) => k.x0)) - 4, ym = (q.y0 + q.y1) / 2 + 0.5, fs = Math.max(8, Math.min(10, ih - 6)), ld = leads.get(q);
      let x = ld ?? Math.max(a, 0) + 4;
      if (r - x < 8 || ih < 10) continue;   // too low for a whole word: the bar alone
      ctx.save(); ctx.beginPath(); ctx.rect(a, q.y0, Math.max(0, r - a), ih); ctx.clip(); ctx.textBaseline = 'middle';
      if (ld != null) {
        ctx.font = font(fs, true); ctx.fillStyle = sceneSelected(q.i) ? T.txHi : T.tx; const n = shotLabel(sc, q.i); ctx.fillText(n, x, ym); x += ctx.measureText(n).width + 5;
      }
      ctx.font = font(fs, false, 500); ctx.fillStyle = T.tx;
      const flow = shotCarried(tln, q.i) ? 'continue' : 'mute';
      const t = flowInstead(ctx.measureText(q.label).width, r - x, fs) ? (flowGlyph(ctx, flow, x, ym, flow === 'continue' ? T.series('sky') : T.tx, fs), '') : ellipsize(ctx, q.label, r - x);
      if (t) ctx.fillText(t, x, ym);
      ctx.restore();
    }
  }
  /** The hovered shot or inset (a faint lift and outline), the cut grip under the pointer (its line bright) and the selected
   *  cut (its line in the accent), and the buttons on the hovered / selected shot. */
  function paintHot(ctx, w, h, L, T, sh, y1) {
    const v = app.view;
    if ((hot?.kind === 'body' || hot?.kind === 'inset') && hot.shot >= 0 && !drag) {
      {
        const r = hot.q ?? L.shots[hot.shot];
        if (r) { ctx.fillStyle = T.txHi; ctx.globalAlpha = 0.06; ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); ctx.globalAlpha = 0.5; ctx.strokeStyle = T.txHi; ctx.lineWidth = 1; ctx.strokeRect(r.x0 + 0.5, r.y0 + 0.5, Math.max(0, r.x1 - r.x0 - 1), r.y1 - r.y0 - 1); ctx.globalAlpha = 1; }
      }
    }
    const line = (i, col, lw, top) => { if (!(i > 0 && i < list.length)) return; ctx.fillStyle = col; ctx.fillRect(X(v, w, list[i].start_ms) - lw / 2, top, lw, h - top); };
    line(selectedCut(app), T.reality, 2, y1);
    if (hot?.kind === 'cut') line(hot.i, T.txHi, 3, y1);
    for (const b of buttonsOf(L, h)) {
      const lit = hot?.kind === 'button' && hot.b.id === b.id && hot.shot === b.shot;
      round(ctx, b.x0 + 0.5, b.y0 + 0.5, b.x1 - b.x0 - 1, b.y1 - b.y0 - 1, 3);
      ctx.fillStyle = T.card; ctx.globalAlpha = 0.94; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = b.on ? T.reality : lit ? T.txHi : T.line4; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = font(8, false, 600); ctx.fillStyle = b.on || lit ? T.txHi : T.tx; ctx.textAlign = 'center';
      ctx.fillText(b.label, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2 + 0.5); ctx.textAlign = 'left';
    }
  }
  /** Every cut's grip (paw-ef73.18): a pill on its line in the Shots strip's grip strip (paw-ef73.28: the whole strip when
   *  no fade handle is near; scene boundaries also in the Scenes strip, in the gap): light with a dark rim, bigger as the
   *  pointer comes near, bright under it, the accent when selected. */
  function paintGrips(ctx, w, h, T, sh, shown) {
    const v = app.view, sel = selectedCut(app);
    const cuts = [];
    for (const i of shown) cuts.push({ i, x: X(v, w, list[i].start_ms) });
    const G = shotGrips({ sh, H: h, w, view: v, dur: durOf(app), fades: shownTransitions(app), cuts });
    for (const { i, x } of cuts) {
      const on = hot?.kind === 'cut' && hot.i === i && hot.strip === 'shots', p = pillOf(x, G.get(i), on || near === `shots:${i}`);
      drawGrip(ctx, p, { col: i === sel ? T.reality : on ? T.txHi : undefined });
    }
  }
  /** paw-tog0: the boundaries in view whose grip is drawn (lod.js shownGrips: thinned only where grips would touch; the
   *  selected, hovered and near one always: the one a press takes is the one drawn). -> Set(i) */
  function gripsShown(w) {
    const v = app.view, sel = selectedCut(app), hi = hot?.kind === 'cut' ? hot.i : -1, ni = near.startsWith('shots:') ? +near.slice(6) : -1, cuts = [];
    for (let i = 1; i < list.length; i++) {
      const x = X(v, w, list[i].start_ms);
      if (x < -8) continue;
      if (x > w + 8) break;
      cuts.push({ i, x, force: i === sel || i === hi || i === ni });
    }
    return shownGrips(cuts);
  }
  const yOf = (e, el) => e.clientY - el.getBoundingClientRect().top;
  /** The shot the buttons sit on: the hovered one (its body or its buttons), else the active selected one. */
  const buttonShot = () => ((hot?.kind === 'body' || hot?.kind === 'inset') && hot.strip === 'shots' ? hot.shot : hot?.kind === 'button' ? hot.shot : tl.shots.includes(tl.scene) ? tl.scene : -1);
  /** The buttons on that shot (scenes-hit.js shotButtons: a plain shot "cutaway", a card its two choices). */
  function buttonsOf(L, H) {
    const k = buttonShot(), r = L.shots[k];
    if (!r || drag || cutting || fade) return [];
    return shotButtons(r, shotsGrip(0, H), { timing: shotFill(tln, k) === 'timing' }).map((b) => ({ ...b, shot: k }));
  }
  /** What the pointer at x is on (scenes-hit.js rowHit), with the shot under it for a body. */
  function hitOf(e, el, x) {
    const w = el.clientWidth, H = el.clientHeight, sh = -1, L = layersOf(w, H), v = app.view;
    const cuts = list.slice(1).map((s, k) => ({ i: k + 1, x: X(v, w, s.start_ms) }));
    const q = { px: x, py: e.offsetY, sh, H, w, view: v, dur: durOf(app), fades: shownTransitions(app), cuts, sceneCuts: [] };   // paw-2lp7.5: no scene grips
    const n = rowNear(q);
    near = n ? `${n.strip}:${n.i}` : '';
    const py = yOf(e, el);
    const sd = seedAt(x, py, w, H);   // paw-46du: a seed frame's tab (drawn over the grips and buttons: it answers first)
    if (sd) return { kind: 'seed', m: sd, strip: 'shots', shot: sceneIndexAt(list, sd.t) };
    const lq = lostHit(x, py, w);   // paw-xe4w
    if (lq) return { kind: 'lost', q: lq, strip: 'shots', shot: sceneIndexAt(list, lq.t0) };
    const ins = insetsOf(w, H), r = rowHit({ ...q, buttons: buttonsOf(L, H), insets: ins });
    if (r.kind === 'body' || r.kind === 'inset') { r.t = xToMs(v, w, x); r.shot = r.q ? r.q.i : sceneIndexAt(list, r.t); }
    if ((r.kind === 'body' || r.kind === 'inset') && r.strip === 'shots') {   // the chains and the loops' band come before an inset
      const c = chainAt(x, e.offsetY);
      if (c) return { kind: 'chain', i: c.i, strip: 'shots', shot: c.i };
      const en = endingAt(x, e.offsetY);
      if (en) return { kind: 'ending', i: en.i, strip: 'shots', shot: en.i };
      const lh = loopHit(x, e.offsetY, w, H, 0);
      if (lh) return { ...lh, strip: 'shots', shot: r.shot };
    }
    return r;
  }
  const CURSOR = { seed: 'pointer', lost: 'pointer', handle: 'ew-resize', cut: 'col-resize', button: 'pointer', body: 'default', inset: 'default' };
  const key = (id) => fmtKeys(app.commands.keysFor?.(id)?.[0] || '');
  /** The hint line's words for what the pointer is over (paw-ef73.18): what a click and a drag do, with the keys. */
  function hintOf(h) {
    const scenesTab = app.mode === 'scenes', k = (id, words) => (scenesTab ? ` · ${key(id)} ${words}` : '');
    if (h.kind === 'seed') return seedTip(h.m).replace(/\n/g, ' · ');
    if (h.kind === 'lost') return askTip(h.q);
    if (h.kind === 'handle') return 'Fade handle · drag: move it · onto its other end: remove · click: select · Alt+Left / Right: nudge · right-click: more';
    if (h.kind === 'button') return BUTTON_TIP[h.b.id]?.(h) ?? '';
    if (h.kind === 'inset') return insetTip(h.q);
    if (h.kind === 'cut') {
      const sel = selectedCut(app) === h.i;
      return `Cut · ${shotLabel(list, h.i - 1)} | ${shotLabel(list, h.i)} · drag: move it (Shift: no snap) · click: select`
        + (sel ? `, then ${key('timeline.key.nudgeEarlier')} ${key('timeline.key.nudgeLater')} move a frame, ${key('lanes.delete')} merges` : '') + ' · right-click: more';
    }
    return `Shot ${shotLabel(list, h.shot)} · click: select · drag: add over a span · Shift: add or remove · Ctrl: extend · Alt: the whole action`
      + k('timeline.key.cut', 'cut at the playhead') + k('timeline.shot.cutaway', list[h.shot]?.cutaway ? 'cutaway off' : 'cutaway');
  }
  const sec = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
  /** An inset's hover words: what it is, its shot. */
  const insetTip = (q) => `Cutaway: ${q.label} · whole shot · shot ${shotLabel(list, q.i)}`;
  /** Words for the boundary before shot i (tooltip and menus). */
  function boundaryText(i) {
    const s = list[i];
    return `Cut at ${sec(s.start_ms)}\nBetween shots ${shotLabel(list, i - 1)} and ${shotLabel(list, i)}\nTrack starts again here`;
  }
  const hoverText = (t, x, e) => {
    const el = e?.currentTarget ?? e?.target, w = el?.clientWidth ?? 0, hit = el ? hitOf(e, el, x) : null, strip = hit?.strip ?? 'shots';
    if (hit?.kind === 'seed') return seedTip(hit.m);
    if (hit?.kind === 'lost') return askTip(hit.q);
    const ft = el && hit.kind !== 'cut' ? fadeTip(app, list, w, x, e.offsetY, band(el)) : null;
    if (ft) return ft;
    if (hit?.kind === 'cut') return boundaryText(hit.i);
    if (hit?.kind === 'chain') return chainText(hit.i);
    if (hit?.kind === 'ending') return 'Click: Intro, Outro, After or None';
    if (hit?.kind?.startsWith('loop')) return loopTip(hit);
    if (hit?.kind === 'button') return hintOf(hit);
    const lc = strip === 'shots' && (!hit || hit.kind === 'body' || hit.kind === 'inset') ? hatchAt(lowConf, t) : null;   // paw-s9kq
    if (lc) return hatchTip(lc);
    if (hit?.kind === 'inset') return hintOf(hit);
    const i = sceneIndexAt(list, t), s = list[i];
    if (!s) return null;
    const own = [...(shotView(tln, i) === 'internal' ? ['X-ray view'] : []), ...(s.kind === 'still' ? ['Still picture'] : []), ...transitionText(s).map((x) => x[0].toUpperCase() + x.slice(1))];
    const cam = shotCamera(s), u = unconfirmed(i), cm = cutOf(i), kd = shotKind(tln, i);   // the chip's source (shot-insets.js typeChip)
    const fill = fillText(i);
    return [`Shot ${shotLabel(list, i)} · ${sec(s.start_ms)}–${sec(s.end_ms)}`, cam ? `Camera: ${tagLabel(cam)}` : '', ...own,
      kd ? kindWords(tln, i) : STATE_LINE[trackState(i)], fill, u ? `${u} group${u > 1 ? 's' : ''} found again after the cut, not accepted yet` : '', cm ? '' : contText(i)].filter(Boolean).join('\n');
  };
  /** F1: what of the row is under the pointer (hitOf, a fade, a hatch), as hoverText asks. */
  function help(t, x, e) {
    const el = e.currentTarget, h = hitOf(e, el, x);
    if (h?.kind !== 'cut' && fadeTip(app, list, el.clientWidth, x, e.offsetY, band(el))) return { hit: 'shots.fade' };
    if (h?.kind === 'body' || h?.kind === 'inset') {
      const s = signs.find((q) => x >= q.x0 && x < q.x1 && e.offsetY >= q.y0 && e.offsetY < q.y1), i = sceneIndexAt(list, t);
      if (s) return { hit: s.hit };
      if (hatchAt(lowConf, t)) return { hit: 'shots.unsure' };
      if (i >= 0 && e.offsetY >= el.clientHeight - 9 && trackState(i)) return { hit: 'shots.line' };
      if (h.kind === 'inset') return { hit: 'shots.cutaway' };
      return { hit: i < 0 ? 'shots.empty' : shotView(tln, i) === 'blank' ? 'shots.blank' : 'shots.shot' };
    }
    if (h?.kind === 'loopSug') return { hit: 'shots.offer' };
    if (h?.kind === 'loopEnd') return { hit: 'shots.tiles' };
    return { hit: 'shots.' + (h?.kind?.startsWith('loop') ? 'loop' : h?.kind === 'lost' && h.q.way ? 'way' : h?.kind === 'handle' ? 'fade' : h?.kind === 'button' ? 'cutaway' : h?.kind ?? 'empty') };
  }
  /** The fill line of the hover text for shot i ('' = none). */
  function fillText(i) {
    const f = tr?.fills?.find((x) => x.lo <= i && x.hi >= i);
    return f?.need ? fillHint(f) : '';
  }
  /** The cutaway line of the hover text for shot i ('' = none). */
  function contText(i) {
    const c = conts.find((x) => i >= x.b0 && i <= x.b1);
    if (!c || c.internal.includes(i)) return c ? 'Part of the act, tracked' : '';
    const bm = tr?.bridges?.find((b) => b.t0 === list[c.b0]?.start_ms)?.mode;
    return `The act goes on behind it${bm === 'hold' ? ', held at the level before' : bm ? ', bridged with carried strokes' : ''}`;
  }

  function down(e) {
    if (e.button !== 0 || !list.length) return;
    const el = e.currentTarget, w = el.clientWidth, x = localX(e, el), hit = hitOf(e, el, x);
    if (hit.kind === 'button') return pressButton(hit);
    if (hit.kind === 'chain') return followChain(hit.i);
    if (hit.kind === 'ending') return endingMenu(e, hit.i);
    if (hit.kind === 'seed') { app.player.seek(hit.m.t, { exact: true }); app.usage?.note?.('timeline:seedMark'); return; }   // paw-46du: that exact frame
    if (hit.kind === 'lost') { if (hit.q.way) checkWay(hit.q); else tr?.paintLost(hit.q); return; }   // paw-xe4w
    if (hit.kind.startsWith('loop')) { loopDown(e, el, hit); return; }
    tl.loop = null;   // a press on anything else: the loop selection and the highlight go
    if (tl.match) clearMatch();
    fade = fadeGesture(app, list, w, x, e.offsetY, band(el));
    if (fade) { el.setPointerCapture(e.pointerId); return; }
    el.setPointerCapture(e.pointerId);
    hot = null;
    if (hit.kind === 'cut' && hit.i > 0) { cutting = cutDrag(app, el, e, list[hit.i].start_ms); return; }   // a cut moves only from its grip (paw-ef73.18)
    const t = xToMs(app.view, w, x), q = hit.kind === 'inset' ? hit.q : null;   // q: a cutaway pressed: a click goes to it
    if (!(e.shiftKey || e.ctrlKey || e.metaKey || e.altKey)) {   // paw-tldnt: a plain drag paints a span, then its menu, as on the Actions row
      region = regionDrag({ app, menu: showContextMenu, lane: 'scenes', el, e, snap: (ev) => rowSnap(app, el.clientWidth, ev), items: spanItems, click: () => bodyClick({}, t, q) });
      return;
    }
    drag = { x0: x, w, moved: false, t0: t, q, mode: e.shiftKey ? 'add' : e.ctrlKey || e.metaKey ? 'sub' : 'replace', sel0: selOf() };
  }
  /** What a painted span offers: its shots and the Actions row's own menu. */
  function spanItems(t0, t1) {
    const sel = selBox(list, t0, t1);
    return shotsSpanItems(app, addEntries({ ...addCtx(app), span: `over the range, ${fmtDuration(t1 - t0)}` }), t0, t1, sel.shots.length, () => applySel(app, sel, 'box', { seek: false }));
  }
  /** The selection a range drag over [d.t0, t1) gives (shots.js selBox: the shots it touches). */
  const boxSel = (d, t1) => selBox(list, d.t0, t1, d.mode, d.sel0);
  /** A button on a shot: the cutaway button (the selection when the shot is in it, else that shot), a card's choice. */
  function pressButton(hit) {
    const shots = tl.shots.includes(hit.shot) ? [...tl.shots] : [hit.shot];
    const id = hit.b.id;
    if (id === 'cutaway') structure.cutaway(app, shots, true);
    else if (id === 'timing') structure.timing(app, shots);
  }
  /** Hover: what is under the pointer highlights, the cursor says what a drag does, the hint line says it in words. */
  function hover(e, el, x) {
    const h = hitOf(e, el, x);
    fadeCursor(app, list, el.clientWidth, x, e.offsetY, band(el));   // the fade under the pointer lights its grips
    hot = h; hotLoop = h.l?.id ?? null;
    cursor = h.kind === 'loopCycle' ? (h.part === 'body' ? 'grab' : 'ew-resize') : h.kind === 'chain' || h.kind === 'ending' ? 'pointer' : LOOP_CURSOR[h.kind] ?? CURSOR[h.kind] ?? 'default';
    tl.hint = { lane: 'scenes', text: h.kind === 'chain' ? chainText(h.i) : h.kind === 'ending' ? 'Click: Intro, Outro, After or None' : h.kind.startsWith('loop') ? loopHint(h) : hintOf(h) };
  }
  function move(e) {
    const el = e.currentTarget, x = localX(e, el);
    if (loopDrag) return loopMove(e, el);
    if (fade) return fade.move(x);
    if (cutting) return cutting.move(e);
    if (region) return region.move(e);
    if (!drag) return hover(e, el, x);
    if (!drag.moved && Math.abs(x - drag.x0) < CLICK_PX) return;   // nothing moves on a press that travels under 3 px
    drag.moved = true;
    const t = xToMs(app.view, drag.w, x);
    box = { t0: drag.t0, t1: t }; setSel(boxSel(drag, t));   // a box select, live
  }
  function up(e) {
    if (loopDrag) { loopUp(e, e.currentTarget); return; }
    if (fade) { fade.end(); fade = null; return; }
    if (cutting) { const c = cutting; cutting = null; if (c.end(e)) app.usage?.note?.('scenes:moveBoundary'); return; }
    if (region) { const r = region; region = null; r.end(e); return; }
    const d = drag; drag = null;
    if (!d) return;
    if (box) {
      const b = box;
      box = null;
      applySel(app, boxSel(d, b.t1), 'box', { seek: false });
      return;
    }
    bodyClick(e, d.t0, d.q);
  }
  /** A click on the row at t, on the inset q or on the shot there. */
  function bodyClick(e, t, q) {
    const i = sceneIndexAt(list, t);
    if (i < 0) return;
    tl.cut = null;
    // click = the shot; Shift = one shot in or out; Ctrl = extend from the active shot; Alt = the action run (commands-scenes.js shotClick)
    if (!q || e?.shiftKey || e?.ctrlKey || e?.metaKey || e?.altKey) return shotClick(app, e, list, i);
    insetClick(q);
  }
  /** paw-7v261: a click on a doubtful shot's "?": the shot as any click on it, and the key that turns it over. */
  function checkWay(q) {
    if (app.mode === 'scenes') app.setMode('track');   // the flip's key does nothing in the Shots tab
    bodyClick(null, (q.t0 + q.t1) / 2, null);
    app.usage?.note?.('tracking:wayAsk', { run: q.run, scene: q.scene, chance: q.chance });
    app.toast(`If the line runs backward here, ${key('track.flipAtPlayhead')} flips the shot`, 'quiet');
  }
  /** A click on a cutaway's inset picks its shot, its start and span. */
  function insetClick(q) {
    applySel(app, selShot(q.i), 'click', { seek: false });
    clickItem(app, q);
  }
  /** The card buttons' hover words (paw-2lp7.4). */
  const BUTTON_TIP = {
    cutaway: (h) => `Make shot ${shotLabel(list, h.shot)} a cutaway (${key('timeline.shot.cutaway')})\nNot tracked; a moving action under it carries through\nWith none, the script goes quiet there`,
    timing: (h) => (shotFill(tln, h.shot) === 'timing' ? 'Tracked: turn times from this shot\nDepth comes from the shots around it\nClick: back to Bridged' : 'Track this shot for its turn times\nDepth still comes from the shots around it'),
  };
  // paw-ef73.11: the Shots row's right-click is scenes-menu.js (one short menu for what was clicked); shot-acts.js finds what that is
  // and hands it the actions, the same for the filmstrip (openShotMenu, openCutMenu, openFadeMenu)
  function menu(e) {
    e.preventDefault();
    const el = e.currentTarget, w = el.clientWidth, x = localX(e, el), hit = hitOf(e, el, x), t = xToMs(app.view, w, x);
    if (hit.kind === 'cut') return openCutMenu(app, e, hit.i);
    if (hit.kind === 'handle') return openFadeMenu(app, e, hit.x, (spec) => import('../inspector/dialogs.js').then((D) => D.openDialog(spec)));
    if (hit.kind === 'seed') return seedMenu(e, hit.m);
    if (hit.kind === 'lost') return showContextMenu(e, [{ section: askTip(hit.q).split(':')[0] }, ...(tr?.hatchItems?.(hit.q.t0) || [])], { source: e.currentTarget });
    if (hit.kind.startsWith('loop')) return loopMenu(e, hit);
    const i = sceneIndexAt(list, t);
    if (i < 0) return;
    const top = !hit.kind || hit.kind === 'body' || hit.kind === 'inset' ? tr?.hatchItems?.(t) || [] : [];   // paw-hrsk: Checked on a hatch
    openShotMenu(app, e, { i, t, q: hit.kind === 'inset' ? hit.q : null, top });
  }
  function cancel() { loopCancel(); region?.cancel(); region = null; fade?.cancel(); fade = null; cutting?.cancel(); cutting = null; if (box) setSel(drag.sel0); drag = null; box = null; }
  /** Double-click a cut: merge the two shots; a loop: its options. */
  function dbl(e) {
    const el = e.currentTarget, x = localX(e, el), hit = hitOf(e, el, x), i = hit.kind === 'cut' ? hit.i : -1;
    if (hit.kind === 'button' || hit.kind === 'handle' || hit.kind === 'chain' || hit.kind === 'seed' || hit.kind === 'lost' || hit.kind === 'ending') return;
    if (hit.l) { tl.loop = hit.l.id; loopPop.id = hit.l.id; return; }   // a loop: its options
    if (i < 1) return;
    structure.removeCut(app, i);
  }
</script>

<CanvasLane {app} lane="scenes" label="Shots" focusTag={false} {paint} {cursor} {hoverText} {help} {select} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onpointerleave={() => { if (drag || region || loopDrag || cutting) return; hot = null; hotLoop = null; near = ''; fadeCursor(app, list, 1, -1e9, 0, null); }} ondblclick={dbl} oncontextmenu={menu}>
  {#snippet children({ w, h })}
    {@const a = popLoop ? Math.max(0, Math.min(w - 2, X(app.view, w, popLoop.t0))) : 0}
    <div class="anchor" tabindex="-1" bind:this={anchorEl} style:left="{a}px" style:top="0px" style:width="{popLoop ? Math.max(2, Math.min(w, X(app.view, w, popLoop.t1)) - a) : 0}px" style:height="{Math.max(1, h)}px"></div>
    {#if anchorEl}<LoopPopover {app} anchor={anchorEl} />{/if}
    {#if readout}<div class="readout" class:flip={readout.x > w - 200} style:left="{Math.min(w - 4, readout.x + 8)}px">{readout.text}</div>{/if}
    {#if list.length}
      <button bind:this={qEl} class="legend-q" type="button"  aria-label="What the Shots row shows" {@attach tooltip('What the Shots row shows')} aria-haspopup="dialog" aria-expanded={legend} onpointerdown={(e) => e.stopPropagation()} onclick={() => { legend = !legend; if (legend) app.usage?.note?.('scenes:legend'); }}>?</button>
      <Popover bind:open={legend} anchor={qEl} placement="bottom-end" label="Shots legend" title="Shots">
        <div class="legend">
          <p>One block per shot, numbered 1, 2, 3, with its camera: Static, Moving, Turntable, POV and whose view it is, or Rides the stroke. A muted name is a guess from the video. Click a shot to select it. Drag along the row to paint a span: the menu selects its shots or adds an action or a modifier over it. Shift+drag or Ctrl+drag adds shots to the selection or takes them out.</p>
          <p class="row"><svg viewBox="0 0 24 14" width="24" height="14" aria-hidden="true"><rect x="11.5" y="4" width="1" height="10" class="line" /></svg><span><b>Cut</b>: a thin line from this row down to the stroke window. Hover it for its grip.</span></p>
          <p class="row"><svg viewBox="0 0 24 14" width="24" height="14" aria-hidden="true"><path d="M12 3.5L15.5 7L12 10.5L8.5 7Z" fill="none" stroke="var(--tx-val)" stroke-width="1.3" /></svg><span><b>Repeated picture</b> (a diamond on the time ruler): these pictures play elsewhere too. Click it to light every place they play.</span></p>
          <p><b>Cutaway</b> ({key('timeline.shot.cutaway')}): a shot of something that is not the act, not tracked. <b>Bridged</b>: the motion is carried from the action underneath. <b>Tracked</b>: the turn times come from the shot, the depth from around it. A dashed edge: no action is marked under it, so the script goes quiet. <b>Blank</b> says so on the shot.</p>
          <p>Bottom line of a shot: <b>solid</b> = baked, <b>dashed</b> = live, <b>green</b> = filled / bridged, <b>dotted gray</b> = generated, none = not tracked yet. <b>Inset outline</b> = X-ray view, <b>black</b> = blank, <b class="warn">?</b> = groups found again after a cut. <b class="seed">▲</b> at its foot: a <b>painted frame</b>, or the start frame of a run (click: go there). <b class="warn">?</b> on a line along the top: the tracker lost the parts there (click: paint them, then T tracks only that stretch), or Flow may have the shot upside down (click: go there, then {key('track.flipAtPlayhead')} flips it).</p>
          <p>A cut moves only from its <b>grip</b>: drag it, or click it and press , / . to move it a frame. Double-click a grip, or right-click: Merge.</p>
        </div>
      </Popover>
    {/if}
  {/snippet}
</CanvasLane>

<style>
  .anchor { position: absolute; pointer-events: none; outline: none; }
  .readout { position: absolute; top: 2px; pointer-events: none; padding: 1px 6px; background: var(--bg-card); border: 1px solid var(--line-3); border-radius: var(--radius);
    font: var(--fs-1) var(--mono); color: var(--tx-hi); white-space: nowrap; box-shadow: var(--shadow-1); line-height: 18px; height: 20px; box-sizing: border-box; z-index: 2; }
  .readout.flip { translate: calc(-100% - 16px) 0; }
  .legend-q { position: absolute; right: 3px; top: 2px; z-index: 3; width: 15px; height: 15px; padding: 0; border-radius: 50%; font: 600 var(--fs-1)/13px var(--font); color: var(--tx-mut);
    background: var(--bg-raised); border: var(--bw) solid var(--line-2); cursor: pointer; }
  .legend-q:hover, .legend-q[aria-expanded='true'] { color: var(--tx-hi); border-color: var(--line-4); }
  .legend { display: grid; gap: var(--space-2); max-width: 26rem; font-size: var(--fs-1); color: var(--tx-val); line-height: var(--lh); }
  .legend p { margin: 0; }
  .legend .row { display: flex; gap: var(--space-3); align-items: center; }
  .legend svg { flex: none; }
  .legend .line { fill: var(--line-4); }
  .legend b { color: var(--tx-hi); font-weight: 500; }
  .legend .warn { color: var(--warn-ink); }
  .legend .seed { color: var(--intent); }
</style>
