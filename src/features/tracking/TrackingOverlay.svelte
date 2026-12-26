<script>
  // The picks on the video (a blobs label, the shaft gauge; paw-x8we: no ROI is drawn here any more, Track
  // ROI takes a painted part, outlined while its pick menu points at it), describe tag boxes the user turned
  // on, and what the tracker saw -- the live frame while tracking, else the stored frame AT the playhead of the run there
  // (selected shots only, unless tracking.blobs.follow = playhead: overlay-pick.js). With features/video this registers a drawer + a pointer tool on app.player.overlays (env.map keeps
  // everything glued to the picture under zoom, pan, rotation and flips) and renders nothing itself; with the
  // shell's fallback pane it draws on its own canvas over fitRect of the picture. The drawing helpers are
  // the video feature's (features/video/roi.js); the blobs view (settings 'tracking.trails' = 'blobs') is
  // blobs.js, plus the tracker dock on the stage's left edge (TrackerDock.svelte: channel toggles with their facts, view
  // toggles, the display options tracking.blobs.*), the Info card beside it (opt-in) and, while the shot uses the fused
  // signal, the fusion contribution view (fusion-view.js).
  import { untrack } from 'svelte';
  import { fitRect } from '../../lib/video.js';
  import { drawRoi, drawFrameOverlay, drawTagBox, drawTrails } from '../video/roi.js';
  import { pathPoly } from '../video/overlays.svelte.js';
  import { trackingFor } from './tracking.svelte.js';
  import { LIVE_COLOR, TAG_COLOR, AXIS_COLOR, GROUP_COLORS, STATIC_COLOR, PAIR_COLOR, INK_COLOR, GRID_COLOR, semColor, semPaint, groupPaint, whoColor, paint as tok } from './colors.js';
  import { drawAxis, AXIS_MODES, axisInfo, axisParams } from './axis.js';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import { cmd } from '../../app/cmd.js';
  import { BLOB_SCHEMA, blobOpts, drawBlobsView, frameBodies, bodyAt, partAt, semAt, semNames, hudRows, pointInfo, sparkSeries, MAX_SEM } from './blobs.js';
  import { hiddenSlots, axisUnit } from './dock.js';
  import { partWeights, weightById, drawFusion, frameParts, partNear, drawPairPick } from './fusion-view.js';
  import { partLabel, takeGroups, maskSize } from './groups.js';
  import { sceneIndexAt } from '../timeline/scenes.js';
  import { cutsOf } from '../timeline/shots.js';
  import { drawSkeleton, onShaft, penisRest, SKELETON_PLATE } from './skeleton.js';
  import { skeletonLayer } from './skeleton-motion.js';
  import { sceneAt } from '../../lib/runs.js';
  import { liveAt, outlineAt, onFrame } from './activity.js';
  import TrackerDock from './TrackerDock.svelte';
  import { onThemeChange } from '../../ui/kit/tokens.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { drawShaft, fullLength, carryScale, handleAt, dragPatch, liveShaft, maskNames, inMaskOf } from './shaft-overlay.js';
  import { SHAFT_FORM, shaftPrior } from './cards.js';
  import { rosterFor } from './roster.svelte.js';
  import { relAt, swayAt, fixAt } from '../../lib/shaft-fix.js';
  import { railAt, shaftGeom, SHAFT } from '../../lib/shaft.js';
  import { sizeAt } from '../../lib/depth-seat.js';
  import { followOf } from '../../lib/follow.svelte.js';
  import { rangeIndices } from '../../lib/core/script.js';
  import { lookOf, lookKey } from '../video/posbar.js';
  import { lineAt } from '../lanes/device-lines.svelte.js';
  import { axisSeries } from '../lanes/render.js';
  import { pickToolOn } from './overlay-pick.js';
  import { playheadFrameStart } from '../../lib/lane.js';

  let { app } = $props();
  const lines = $derived(lineAt(app));   // the script between its points, as the lanes draw it
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);   // app never changes for a mounted panel / lane / overlay
  let canvas = $state(), cw = $state(0), ch = $state(0), themeTick = $state(0);
  $effect(() => onThemeChange(() => { themeTick++; layer?.invalidate(); }));   // tok() reads the theme at paint time

  // the pick tool owns the pointer in the Track tab (its id stays 'tracking.roi': PosBar / Sr6View treat it as the idle tool)
  const editable = $derived(pickToolOn(app, tr));
  let soloHit = null;   // the press landed on a blobs label: its release solos that thing (again: releases it)
  let gauge = null, gaugeHit = false;   // paw-azd: the shaft's tracking label (last paint); a press on it opens the marks menu
  const SHAFT_MARKS = [
    { label: 'Fully out here (depth mark)', run: () => tr.markShaft('out') },
    { label: 'Hilted here (depth mark)', run: () => tr.markShaft('hilt') },
    { label: 'Clear the depth marks', run: () => tr.markShaft(null) },
    { label: 'Reset the shaft corrections', run: () => tr.fixShaft(playheadFrameStart(app.player), null) },
  ];
  // paw-wc45: the shaft's handles (drawShaft's handles, the last paint): hover shows them, a drag corrects the shot's shaft. While held the
  // shaft draws from the drag alone (liveShaft: no derive on that path, one repaint per animation frame); the derive's preview runs at
  // most every PREVIEW_MS (the newest value; it never writes the drawn geometry back) and the release commits once
  const PREVIEW_MS = 150;
  // tips-tracking#16: what the shaft's handles, the gauge label and a blobs label do, on the tool's hint line
  const HANDLE_HINT = { tip: "Drag to set the shaft's full length", angle: 'Drag to turn the shaft; Ctrl snaps the angle', base: "Drag to move the shaft's base", side: "Drag to set the shaft's width" };
  let gaugeHint = $state(''), labelHint = $state('');
  let shaftHover = null, shaftSnap = null, shaftDrag = null, shaftLive = null, dragRaf = 0, dragTimer = 0;
  const repaint = () => { if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; layer?.invalidate(); }); };
  const previewSoon = () => { if (!dragTimer) dragTimer = setTimeout(() => { dragTimer = 0; if (shaftDrag && shaftLive) tr.fixShaft(shaftDrag.t, shaftLive, { commit: false }); }, PREVIEW_MS); };
  const ratioCard = (name) => { const who = /^([a-z]+\d*)_/.exec(name || '')?.[1], ro = rosterFor(app), c = who ? ro.card(who) : null; return c?.shaft === 'pegging' && c.toy ? { who: c.toy, card: ro.card(c.toy) } : { who, card: c || {} }; };
  // a press on nothing is not taken (false): a zoomed view pans as with no tool
  const tool = { id: 'tracking.roi', cursor: 'default',
    down(p, e) {
      if (!editable || e.button !== 0) return false;
      if (gauge && p.x >= gauge.x && p.x <= gauge.x + gauge.w && p.y >= gauge.y && p.y <= gauge.y + gauge.h) { gaugeHit = true; showContextMenu(e, SHAFT_MARKS); return true; }
      const hk = gauge && handleAt(gauge, p.x, p.y, gauge.k);
      if (hk && hk !== 'near' && shaftLast) {
        const t = app.player.timeMs, run = tr.shaftRun(t), kk = Math.max(0, sceneAt(run?.scenes || [], t)), G = run && shaftGeom(run, kk, shaftLast.sh.name, { aspect: aspect() });
        shaftDrag = { kind: hk, p0: { x: p.x, y: p.y }, h0: gauge.handles[hk], t, sh: shaftLast.sh, E: shaftLast.E, aspect: aspect(), rel: relAt(G, t), f0: fixAt(tr.deriveAt(t)?.shaft?.fix, t),
          scale: shaftLast.o?.scale || null, full: shaftLast.o?.full || 0, balls: G?.anchor?.size ? G.anchor.size * relAt(G, t) : NaN };
        return true;
      }
      const lb = labelAt(p.x, p.y);
      if (lb) { soloHit = lb; return true; }
      return false;
    },
    move(p, e) {
      if (!shaftDrag) return;
      const r = dragPatch(shaftDrag, p, { fine: e.shiftKey, snap: e.ctrlKey || e.metaKey });
      shaftLive = r.patch; shaftSnap = r.snap;
      repaint(); previewSoon();
    },
    up() {
      if (shaftDrag) {
        const d = shaftDrag, live = shaftLive, w = Number.isFinite(live?.w) ? live.w : d.sh.w / d.rel;
        clearTimeout(dragTimer); dragTimer = 0;
        shaftDrag = null; shaftLive = null; shaftSnap = null;
        if (live) {
          const rc = d.kind === 'tip' && Number.isFinite(live.L) ? ratioCard(d.sh.name) : null;
          tr.fixShaft(d.t, live, { ratio: rc ? { who: rc.who, lw: w > 0 ? live.L / w : NaN, lb: d.balls > 0 ? (live.L * d.rel) / d.balls : NaN } : null });
        } else tr.derivePreview = null;
        layer?.invalidate();
        return;
      }
      if (gaugeHit) { gaugeHit = false; return; }
      if (soloHit) { solo = sameThing(solo, soloHit) ? null : soloHit; soloHit = null; layer?.invalidate(); }
    },
    // H13: a right-click on the shaft label opens its depth marks, as a press does
    context(p, e) { if (gauge && p.x >= gauge.x && p.x <= gauge.x + gauge.w && p.y >= gauge.y && p.y <= gauge.y + gauge.h) showContextMenu(e, SHAFT_MARKS); },
    help(p) {   // F1: what a press or the hover would take there
      const on = (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
      if (tr.live) return { hit: 'picture.running' };
      if (gauge && on(gauge)) return { hit: 'picture.depth' };
      if (gauge && handleAt(gauge, p.x, p.y, gauge.k)) return { hit: 'picture.shaft' };
      const F = shown?.F, word = F?.words?.find(on), who = F?.labels?.find((l) => l.key.w && on(l)), lb = !word && !who && labelAt(p.x, p.y);
      if (word || who) return { hit: 'picture.word', name: word?.str };
      const at = lb || thingAt(p.x, p.y);
      if (!at) return null;
      if (at.j != null) return { hit: 'picture.point' };
      return at.s ? { hit: lb ? 'picture.label' : 'picture.part', name: partLabel(F.S[at.s - 1]?.name || '') } : { hit: 'picture.group' };
    },
  };
  const axisOn = $derived(tr.axisOn && tr.axisEditable);
  // paw-57dw: the next run's stroke axis (sent with Track ROI), beside the axis tool while it is on (was the Tracker panel's row)
  const AXIS_SHORT = { auto: 'auto', vertical: 'vert', horizontal: 'horiz', custom: 'arrow' };
  const AXIS_TIPS = { auto: 'Principal axis of the motion (right timing, arbitrary direction)', vertical: 'Up = out', horizontal: 'Right = out', custom: 'The drawn arrow: toward its IN end = deeper' };
  const AXIS_OPTIONS = AXIS_MODES.map((m) => ({ value: m, label: AXIS_SHORT[m], tip: AXIS_TIPS[m] }));
  const axisBar = $derived(axisOn && tr.hasAxis());
  const axisText = $derived.by(() => {
    if (!axisBar) return '';
    const t = tr.tracker, i = axisInfo(tr.axis, tr.aspect), sent = axisParams(t.params, tr.axisMode, tr.axis, tr.params, tr.aspect);
    const what = !tr.axisMode ? `tracker default (${t.params.find((p) => p.key === 'axis')?.default})` : sent.axis === 'custom' ? 'custom arrow' + (sent.primary ? ', primary proj' : '')
      : sent.axis ? sent.axis + (sent.pipe_invert !== undefined ? (sent.pipe_invert ? ', inverted' : ', not inverted') : '') + (tr.axisMode === 'custom' ? ' (nearest)' : '') : 'no arrow: tracker default';
    return (i ? `${i.angle}° · ${i.length.toFixed(2)} h · ` : '') + what;
  });
  // ---- pick a pair on the video (paw-ufv; the pair model is the store's, paw-9qm: tr.pairPick {first, span} | null,
  // tr.pickPairPart(key) per click -- the second click makes the pair the shot's signal). While picking, the pinned parts
  // of the frame on show are the targets: hover rings the one under the pointer, Esc / right-click cancels. ----
  const pairApi = typeof tr.pickPairPart === 'function';
  const picking = $derived(pairApi && !!tr.pairPick && app.mode === 'track');
  let pairHover = $state(null);   // the part (name) under the pointer while picking
  const partsNow = () => (shown ? frameParts(shown.fr, shown.i, shown.run, shown.F) : []);
  const pairName = (key) => (key || '').replace(/^sem_/, '');
  const pairTool = { id: 'tracking.pair', cursor: 'crosshair',
    hint: () => (tr.pairPick?.first ? `Pair: ${partLabel(pairName(tr.pairPick.first))} moves; now click the part it moves against · Esc cancels` : 'Pair: click the moving part · Esc cancels'),
    down(p, e) {
      if (e.button !== 0) return false;
      const n = shown ? partNear(partsNow(), shown.E, p.x, p.y) : null;
      if (n) tr.pickPairPart('sem_' + n);
      return true;
    },
    move() {}, up() {},
    context() { tr.pairPick = null; },
  };
  function startPick() { if (pairApi) tr.pairPick = tr.pairPick ? null : { first: '', span: null }; }
  $effect(() => {
    if (!picking) return;
    const key = (e) => { if (e.key === 'Escape') { tr.pairPick = null; e.preventDefault(); e.stopImmediatePropagation(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); untrack(() => (pairHover = null)); };
  });
  const cur = () => (picking ? pairTool : axisOn ? tr.axisPointer : tool);   // the fallback canvas's pointer tool

  const rect = () => fitRect(cw, ch, app.doc.media?.width, app.doc.media?.height);
  const env = () => { const f = rect(); return { f, w: cw, h: ch, map: (nx, ny) => [f.x + nx * f.w, f.y + ny * f.h], unmap: (x, y) => [(x - f.x) / f.w, (y - f.y) / f.h] }; };
  function pt(e) {
    const r = canvas.getBoundingClientRect(), f = rect();
    const rx = (e.clientX - r.left - f.x) / f.w, ry = (e.clientY - r.top - f.y) / f.h;
    return { nx: Math.min(1, Math.max(0, rx)), ny: Math.min(1, Math.max(0, ry)), rx, ry, x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e) { if (cur().down(pt(e), e)) { canvas.setPointerCapture(e.pointerId); e.preventDefault(); } }
  function move(e) { cur().move(pt(e), e); }
  function up(e) { cur().up(pt(e), e); }
  function context(e) { e.preventDefault(); cur().context(pt(e), e); }

  // ---- what is drawn (both paths): ctx in CSS px, E.map(nx, ny) -> px ----
  // paw-9qim: the take's painted groups at t (the blobs view carries their outlines by the points); one array per take
  // while the scenes are unchanged, so the bodies cache holds
  // paw-o60v.6: keyed on the cuts and that shot's own groups array (takeGroups reads nothing else): a tag, or an edit of
  // another take's groups, keeps it (and the blobs view's per-frame bodies with it)
  let paintMemo = { cuts: null, i: -2, gs: null, v: null };
  function paintAt(t) {
    const sc = app.doc.shots || [], i = sceneIndexAt(sc, t), cuts = cutsOf(sc), gs = sc[i]?.groups;
    if (paintMemo.cuts !== cuts || paintMemo.i !== i || paintMemo.gs !== gs) paintMemo = { cuts, i, gs, v: i >= 0 ? takeGroups(app.doc.timeline, i).filter((g) => g.poly?.length >= 3 && Number.isFinite(g.t_ms)) : null };
    return paintMemo.v;
  }
  // the skeleton layer (skeleton-motion.js): a shot's fit runs once, idle, never on the draw path; playback looks it up
  const idle = (f) => (globalThis.requestIdleCallback ? globalThis.requestIdleCallback(f, { timeout: 500 }) : setTimeout(f, 0));
  let skelTick = $state(0), skelBusy = false;
  function drawSkel(ctx, E, t, c, sh) {
    const sc = app.doc.shots || [], s = sc[sceneIndexAt(sc, t)];
    const L = skeletonLayer({ paint: paintAt(t), t, slack: Math.max(20, 0.75 * (app.player.frameMs || 1000 / 30)), size: maskSize(tr.aspect), pick: c,
      take: s ? [s.start_ms, s.end_ms] : null, names: c?.run ? semNames(c.run) : null });
    if (L?.fits) { drawSkeleton(ctx, E, onShaft(L.fits, sh), (w) => tok(whoColor(w)), SKELETON_PLATE); return penisRest(L.fits, sh); }   // drawShaft owns the capsule, inside and out
    if (L?.later && !skelBusy) { skelBusy = true; idle(() => { try { L.later(); } finally { skelBusy = false; skelTick++; layer?.invalidate(); } }); }
    return NaN;
  }
  // the shaft preview's inputs at t (shaft-overlay.js drawShaft): the scale is the shot's rail (tr.railFor, the position bar's),
  // flipped as the position bar's look flips that shot; the script is what plays on the axis the shot's run writes to.
  // Scene-constant parts are kept per run (seen, knot).
  const seenMemo = new WeakMap(), knotMemo = new WeakMap();
  const keep = (memo, r, key, make) => { let m = memo.get(r); if (!m) memo.set(r, (m = new Map())); if (!m.has(key)) m.set(key, make()); return m.get(key); };
  function shaftPreview(t, sh, rest) {
    const A = aspect(), run = tr.shaftRun(t), k = Math.max(0, sceneAt(run?.scenes || [], t)), i = sceneAt(tr.scenes, t), shot = tr.scenes[i];
    const R = tr.railFor(t), rc = R?.ctx?.G ? R.ctx : null, r = rc ? railAt(rc, t, A) : null;
    const rail = r && rc.b - rc.a > 1e-6 ? Math.hypot((r.O[0] - r.D[0]) * A, r.O[1] - r.D[1]) / (rc.b - rc.a) : NaN;
    const seen = run ? keep(seenMemo, run, `${k}|${sh.name}|${A.toFixed(4)}`, () => { const G = shaftGeom(run, k, sh.name, { aspect: A }); let m = 0; for (const L of G?.L || []) if (L > m) m = L; return m; }) : NaN;
    const vis = Math.hypot((sh.entry[0] - sh.base[0]) * A, sh.entry[1] - sh.base[1]);
    const st = run ? keep(knotMemo, run, `${k}|${tr.deriveAt(t, run.id)?.shaft?.knot ?? ''}`, () => tr.shaftStateOf(run, k)) : null;
    const half = st?.rec?.knot?.half_w > 0 && st.rec.l_full_w > 0 ? st.rec.knot.half_w / st.rec.l_full_w : SHAFT.KNOT_HALF;
    const knot = Number.isFinite(st?.knotAt) ? [st.knotAt - half, st.knotAt + half].map((f) => Math.min(1, Math.max(0, f))) : null;
    const flip = R?.shot != null && lookOf(app.settings.get(lookKey(app.doc.media?.path), null)).flips.includes(R.shot);
    // the script on the shot's axis; none in the shot: no marker
    const axis = (i >= 0 && tr.ghost(tr.shotRun(i)?.id)?.axis) || 'stroke', S = followOf(app, axis).script || [];
    const [i0, i1] = shot ? rangeIndices(S, shot.start_ms, shot.end_ms) : [0, 0], has = i1 > i0;
    // paw-wc45: the shaft type (the entity's card; a pegging character's Toy's) shapes it; its ratios (the card's own first) predict the
    // full length from the width and the balls; the receiver off the axis slides the entry bar
    const { card } = ratioCard(sh.name), form = SHAFT_FORM[card?.shaft] || null, G = run ? shaftGeom(run, k, sh.name, { aspect: A }) : null;
    const balls = G?.anchor?.size ? G.anchor.size * relAt(G, t) : NaN, pr = shaftPrior(card, sh.w, balls), sw = run ? swayAt(run, k, sh.name, sh, t, A) : null;
    const hand = fixAt(tr.deriveAt(t)?.shaft?.fix, t).L * relAt(G, t), full2 = fullLength({ rest, rail, seen, vis, prior: pr?.L, hand }).L;
    // paw-ktat: re-placed inside the penis (lib/shaft.js inRegion): the rail moves with it. Never the region's extent as the length: it is
    // what shows on this frame, so the entry sat at its end and every depth read "tracked 100"
    const G0 = sh.region, scale = !r ? null : G0?.u ? carryScale(G0, sh, r, A) : { D: r.D, O: r.O };
    return { aspect: A, full: Math.max(full2 || 0, G0?.L || 0), scale, flip, knot, form, prior: pr?.L ?? NaN, sway: sw?.conf >= 0.3 ? sw.v : NaN, hover: shaftDrag?.kind || shaftHover, snap: shaftSnap,
      warn: tok('var(--warn)'), script: has ? { p: lines(S, t, axis), color: tok(`var(--series-${axisSeries(axis)})`) } : null, size: sh.endOn && run ? sizeAt(run, k, t, { aspect: A }) : NaN };   // end-on: the size reading's label
  }
  function draw(ctx, E, t) {
    if (!app.doc.media) return;
    for (const [k, on] of Object.entries(tr.shownBoxes)) {   // tag boxes the user turned on, inside their scene
      if (!on) continue;
      const c = k.indexOf(':'), i = +k.slice(0, c), tag = k.slice(c + 1), s = tr.scenes[i];
      const box = tr.sceneInfo[i]?.describe?.tags?.find((x) => x.tag === tag)?.box;
      if (s && box && t >= s.start_ms && t < s.end_ms) drawTagBox(ctx, E, box, tag, tok(TAG_COLOR));
    }
    if (app.mode !== 'track') { shown = null; gauge = null; return; }   // the Scenes tab (paw-ef73.1): only the tag boxes its Scenes panel shows, no runs
    tr.tick; themeTick; skelTick;   // live frames arrive in place: re-read
    // each run draws only its own roi (an old box run's box; a part run's: the painting's bounds)
    // point runs (ov.pts) draw ~0.4 s motion trails unless settings 'tracking.trails' is 'off' ('groups': colored by the
    // motion group in pts[i][3] when the run has one, 'direction': hue = direction; 'blobs': the blobs view (blobs.js)
    // for runs with groups); others their dots / boxes / masks
    const mode = app.settings.get('tracking.trails'), n = Math.max(2, Math.min(60, Math.round(400 / (app.player.frameMs || 33))));
    const groups = mode === 'groups' || mode === 'blobs' ? [...GROUP_COLORS, STATIC_COLOR].map(tok) : null;
    shown = null;
    const c = current(t);
    // paw-6cx3a: the shaft on the video is a View toggle (tracking.shaftOverlay); off: no shaft, no label to click, no handles. Nothing
    // else is cut out round it any more: every other layer draws in full
    const shOn = app.settings.get('tracking.shaftOverlay', true) !== false;
    const live = shOn && shaftDrag ? liveShaft(shaftDrag.sh, shaftDrag.f0, shaftLive || {}, shaftDrag) : null, shSoon = !shOn ? null : live ? live.sh : tr.live ? null : tr.shaftAt(t);
    let masked = [];   // the parts whose SAM mask is drawn on this frame (maskNames)
    const fm = app.player.frameMs || 1000 / 30;
    if (tr.live) { if (onFrame(tr.live.roi?.t_ms, t, fm)) drawRoi(ctx, E, tr.live.roi, tok(LIVE_COLOR)); }   // a box on the frame it was given on
    else if (c?.run && c.i >= 0) drawRoi(ctx, E, c.run.roi, tok(c.run.color));
    if (c && c.i >= 0) {
      const { fr, i, tMin, tMax, run } = c, pts = fr.ov[i]?.pts;
      if (mode === 'blobs' && pts?.[0]?.length > 3) {
        const ink = { text: tok(INK_COLOR), axis: tok(AXIS_COLOR), pair: tok(PAIR_COLOR), grid: tok(GRID_COLOR) };
        const sn = semNames(run, fr), fz = opts.fusion && !picking ? fusionAt(run, t) : null, hid = app.settings.get('tracking.dock.hidden', []);
        const F = drawBlobsView(ctx, E, fr, i, { colors: groups, ink, opts: alt ? { ...opts, detail: true } : opts, run, solo, lane: run ? tr.channelFor(run, sceneAt(tr.scenes, t)) : 'primary', hi: tr.hoverGroup, hiPart: hover?.p ? hover : null, hiSem: hover?.s || 0, hoverPt: hover?.j ?? null, tMin, tMax, nextMs: run ? 2000 : 0, aspect: aspect(),
          hide: hiddenSlots(hid, sn), weight: fz ? weightById(fz.P, sn, WBUF) : null, paint: paintAt(t) });
        if (fz && F) drawFusion(ctx, E, frameParts(fr, i, run, F), fz.P, { run, info: fz.info, t, u: axisUnit(run, tMin, tMax, aspect()), aspect: aspect(), color: semPaint, ink: ink.axis, text: ink.text, alpha: opts.alpha.other ?? 1, hidden: (n) => hid.includes('sem:' + n), label: !opts.axis });
        shown = { ...c, F, E };
      } else if (mode !== 'off' && pts) drawTrails(ctx, E, fr, i, n, tMin, groups, tr.hoverGroup);
      else { drawFrameOverlay(ctx, E, fr.ov[i], tr.live ? tok(LIVE_COLOR) : tok(run.color)); masked = maskNames(fr.ov[i], run); }
      // paw-08206: a SAM part added into a points run: its outlines (lib/runs-add.js mergeAdded), in its part's color, while the
      // run has the part (its painting erased: restitch empties its channels, its outline goes with them)
      const M = mode !== 'off' && pts ? fr.ov[i]?.masks : null, mp = fr.ov[i]?.mask_part;
      if (M?.length) M.forEach((p, q) => { if (!mp?.[q] || run?.channels?.[`sem_${mp[q]}_x`]) { drawFrameOverlay(ctx, E, { masks: [p] }, mp?.[q] ? semPaint(mp[q]) : tok(run?.color || LIVE_COLOR)); masked.push(mp?.[q] ?? null); } });
    }
    const sh = shSoon;
    const rest = !tr.live && app.settings.get('tracking.skeleton', false) === true ? drawSkel(ctx, E, t, c, sh) : NaN;
    if (picking && shown) drawPairPick(ctx, E, partsNow(), { first: pairName(tr.pairPick?.first), hover: pairHover, color: semPaint, label: partLabel });
    // paw-rxr3: the shaft pass's outline on the frame it was made for (sidecar v4.44), only while that frame is on show
    const so = outlineAt(tr.live, t, fm);
    if (so) drawFrameOverlay(ctx, E, { masks: [so] }, tok(LIVE_COLOR));
    // paw-x8we: the part the Track ROI menu points at, as painted on its seed frame
    const ph = tr.partHover && tr.paintedParts().find((x) => x.name === tr.partHover);
    if (ph) {
      ctx.save(); ctx.strokeStyle = ctx.fillStyle = groupPaint(ph.name); ctx.lineWidth = 3;
      ctx.beginPath(); pathPoly(ctx, E, ph.group.poly); ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); ctx.restore();
    }
    tr.axisMap = E.map;
    tr.axisTick;
    if (app.mode === 'track') { const st = tr.axisPointer.state(); drawAxis(ctx, E, st.axis, { color: tok(AXIS_COLOR), pend: st.pend, dim: !axisOn && !tr.hasAxis() }); }
    // paw-azd: the shaft in place at its full length (shaft-overlay.js), over every other layer; click its label: depth marks; its handles.
    // paw-6cx3a: its mask on show is the visible part (inMask: no outline there); its labels keep off the tracker view's
    const so2 = sh ? { color: semPaint(sh.name), ink: tok(INK_COLOR), ...shaftPreview(t, sh, rest), ...(live ? { full: live.full, scale: live.scale } : {}), inMask: inMaskOf(sh.name, masked), avoid: shown?.F?.labels || [] } : null;
    gauge = sh ? { ...drawShaft(ctx, E, sh, so2), k: E.h > 0 ? Math.max(0.75, Math.min(1.6, E.h / 720)) : 1 } : null;
    if (!live) shaftLast = sh ? { sh, E, o: so2 } : null;   // a drag keeps its press's frame of reference
  }

  // ---- the frame on show: live (the frame on screen), else a stored run's frame AT t only (tracking.svelte.js overlayFrame:
  // overlay-pick.js; the selected shots limit it unless tracking.blobs.follow is 'playhead'), with its scene bounds ----
  function current(t) {
    // live: the frame the picture shows (the playhead follows the pass), never the newest drawn over another frame
    // (its worked-on frames are a few a second: no trails through them)
    if (tr.live) { const a = liveAt(tr.live, t, app.player.frameMs || 1000 / 30); return { ...a, tMin: a.fr === tr.live.frames ? -Infinity : t, tMax: Infinity, run: null }; }
    return tr.overlayFrame(t);
  }
  // ---- fusion view: the shot at t uses the fused signal (or Smart stroke, built on it) -> its run scene's fusion record
  // and each part's say now (fusion-view.js), else null ----
  const WBUF = new Float64Array(MAX_SEM + 1);
  function fusionAt(run, t) {
    if (!run?.channels?.fused) return null;
    const k = sceneAt(tr.scenes, t);
    if (k < 0 || !(tr.sceneSignal(run, k) === 'fused' || tr.shotDerive(k, run.id)?.smart)) return null;
    const info = run.channels.fused.info?.[Math.max(0, sceneAt(run.scenes || [], t))];
    return info ? { info, P: partWeights(info, t) } : null;
  }
  const aspect = () => (app.doc.media?.width && app.doc.media?.height ? app.doc.media.width / app.doc.media.height : 16 / 9);

  // ---- blobs view: options, hover, HUD ----
  const blobsOn = $derived(app.settings.get('tracking.trails') === 'blobs');
  const opts = $derived(blobOpts((k, d) => app.settings.get(k, d)));
  const formVals = $derived(Object.fromEntries(BLOB_SCHEMA.map((p) => [p.key, app.settings.get('tracking.blobs.' + p.key, p.default)])));
  function setOpts(v) { for (const p of BLOB_SCHEMA) if (v[p.key] !== formVals[p.key]) app.settings.set('tracking.blobs.' + p.key, v[p.key]); }
  let shaftLast = null;     // paw-wc45: the shaft's last paint {sh, E, o}: its handles' frame of reference
  let shown = null;         // the last blobs paint: {fr, i, tMin, tMax, run, F (bodies), E (env)} -- hit tests
  let hover = $state(null); // {g} a group's hull | {g, p} one of its parts' hull | {s} a pinned group's | {j} a drawn point, under the pointer
  let mine = false;         // tr.hoverGroup was set by hovering the video (cleared when we leave)
  let stageEl = null;       // features/video: the stage (env px are relative to it); fallback: the canvas is
  let solo = $state(null);  // a thing shown alone ({g} | {g, p} | {s}): click its label; click it again to release
  let alt = $state(false);  // Alt held: every blobs label in full
  const sameThing = (a, b) => !!a && !!b && a.g === b.g && a.p === b.p && a.s === b.s && a.w === b.w;
  /** The blobs label under (x, y) (env px) of the last paint: its thing, or null (a character's label: no hover). */
  const labelAt = (x, y) => { const l = shown?.F?.labels?.find((b) => !b.key.w && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); return l ? l.key : null; };
  $effect(() => {
    if (!blobsOn) return;
    const key = (e) => { if (e.key === 'Alt' && alt !== (e.type === 'keydown')) { alt = e.type === 'keydown'; layer?.invalidate(); } };
    const off = () => { if (alt) { alt = false; layer?.invalidate(); } };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key); window.addEventListener('blur', off);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', off); };
  });
  function setHover(h) {
    if (h?.g === hover?.g && h?.p === hover?.p && h?.s === hover?.s && h?.j === hover?.j) return;
    hover = h;
    if (!h) labelHint = '';
    if (h?.g) { tr.hoverGroup = h.g; mine = true; } else if (mine) { tr.hoverGroup = 0; mine = false; }
  }
  // a point drawn as its own mark (only those hover): visible ones when Points show, occluded ones when
  // those show, any with a non-zero extra element
  const drawnPt = (p) => (opts.points && p[2]) || (opts.occluded && !p[2])
    || (p.length > 6 && p.slice(6).some((e) => e));   // pts[4] is the part (v3.4), pts[5] the pinned group (v4.6): not flags
  /** What the last blobs paint has under (x, y): a drawn point {j}, else a label's thing, a part {s}, a body's part {g, p}, a body {g}; or null. */
  function thingAt(x, y) {
    const v = shown;
    if (!v) return null;
    const pts = v.fr.ov[v.i]?.pts || [];
    let j = -1, best = 36;   // within 6 px
    for (let k = 0; k < pts.length; k++) {
      if (!drawnPt(pts[k])) continue;
      const [X, Y] = v.E.map(pts[k][0], pts[k][1]), d = (X - x) ** 2 + (Y - y) ** 2;
      if (d < best) { best = d; j = k; }
    }
    if (j >= 0) return { j };
    const lb = labelAt(x, y);   // a label: its thing
    if (lb) return lb.s ? { s: lb.s } : lb.p ? { g: lb.g, p: lb.p } : { g: lb.g };
    const [nx, ny] = v.E.unmap(x, y), s = opts.seeded ? semAt(v.F, nx, ny) : 0;
    if (s) return { s };
    const pa = partAt(v.F, nx, ny), g = pa ? 0 : bodyAt(v.F, nx, ny);
    return pa || (g ? { g } : null);
  }
  $effect(() => {
    if (!blobsOn) return;
    const onMove = (e) => {
      const v = shown, host = layer ? stageEl : canvas;
      if (!v || !host || e.buttons) return setHover(null);
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (e.target instanceof Element && e.target.closest('.tdock')) return;   // the dock's rows set the hover themselves
      if (picking) { const n = x >= 0 && y >= 0 && x <= r.width && y <= r.height ? partNear(partsNow(), v.E, x, y) : null; if (n !== pairHover) { pairHover = n; layer?.invalidate(); } return; }
      if (x < 0 || y < 0 || x > r.width || y > r.height || (e.target instanceof Element && e.target.closest('.bhud, .k-popover'))) return setHover(null);
      const h = thingAt(x, y);
      if (h?.j == null) labelHint = labelAt(x, y) ? 'Click to solo it; click again to release' : '';
      setHover(h);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { window.removeEventListener('pointermove', onMove); untrack(() => setHover(null)); };
  });
  // paw-wc45: the shaft's handles show with the pointer near the shaft
  $effect(() => {
    if (!editable) return;
    const onMove = (e) => {
      const host = layer ? stageEl : canvas;
      if (!host || !gauge || shaftDrag) return;
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hv = handleAt(gauge, x, y, gauge.k);
      if (hv !== shaftHover) { shaftHover = hv; layer?.invalidate(); }
      const onLabel = !hv && x >= gauge.x && x <= gauge.x + gauge.w && y >= gauge.y && y <= gauge.y + gauge.h;
      gaugeHint = HANDLE_HINT[hv] ? HANDLE_HINT[hv] + ' · Shift: fine' : onLabel ? 'Click for the depth marks' : '';
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  });
  // the frame on show for the dock (null: nothing to show -- the selection rule of overlay-pick.js hides the previous
  // shot's trackers, and the dock with them)
  const view = $derived.by(() => {
    if (!blobsOn || app.mode !== 'track') return null;
    const c = current(app.player.timeMs);
    tr.tick;
    if (!c || c.i < 0 || !(c.fr.ov[c.i]?.pts?.[0]?.length > 3)) return null;
    return { ...c, aspect: aspect() };
  });
  const hud = $derived.by(() => {
    const c = view;
    if (!c || !opts.hud) return null;
    const t = app.player.timeMs;
    const lane = c.run ? tr.channelFor(c.run, sceneAt(tr.scenes, t)) : 'primary';   // the playhead's shot (sceneOf follows a selected piece)
    const F = frameBodies(c.fr, c.i, { run: c.run, paint: paintAt(t), aspect: aspect() });
    const body = hover?.g ? F.G[hover.g - 1] : null, sem = hover?.s ? F.S[hover.s - 1] : null, point = hover?.j != null ? pointInfo(c.fr, c.i, hover.j, c.tMin, c.tMax, aspect()) : null;
    return { t, run: c.run, lane, rows: hudRows({ run: c.run, t, lane, hover, body, sem, point, aspect: aspect() }) };
  });
  // sparkline: the primary (bright), the lane's channel when it is another, the candidate signals dim in their own
  // colors; t - 2 s .. t + 1 s, a dashed line at t. 0..1 channels on a fixed scale, others fitted to the window.
  const SPARK = [['proj', AXIS_COLOR], ['proj_cam', 'var(--series-blue)'], ['dist01', 'var(--series-yellow)'], ['who_pair_proj', PAIR_COLOR]];
  const SW = 232, SH = 48, SN = 116;
  let spark = $state();
  $effect(() => {
    const h = hud, cv = spark;
    themeTick;
    if (!cv || !h?.run) return;
    const d = window.devicePixelRatio || 1;
    if (cv.width !== SW * d) { cv.width = SW * d; cv.height = SH * d; }
    const ctx = cv.getContext('2d'), t0 = h.t - 2000, t1 = h.t + 1000, ch = h.run.channels;
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, SW, SH);
    const line = (s, unit, color, alpha, w) => {
      const v = sparkSeries(s, t0, t1, SN);
      let lo = 0, hi = 1;
      if (!unit) { lo = Infinity; hi = -Infinity; for (const y of v) if (y === y) { lo = Math.min(lo, y); hi = Math.max(hi, y); } if (!(hi > lo)) return; }
      ctx.strokeStyle = tok(color); ctx.globalAlpha = alpha; ctx.lineWidth = w; ctx.beginPath();
      let pen = false;
      for (let k = 0; k < SN; k++) {
        if (v[k] !== v[k]) { pen = false; continue; }
        const x = (k / (SN - 1)) * SW, y = 2 + (1 - (v[k] - lo) / (hi - lo)) * (SH - 4);
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
    };
    const unit = (c) => c.min >= 0 && c.max <= 1;
    for (const [k, c] of SPARK) if (ch[k] && k !== h.lane) line(ch[k], unit(ch[k]), c, 0.35, 1);
    if (h.lane !== 'primary' && ch[h.lane]) line(ch[h.lane], unit(ch[h.lane]), SPARK.find((x) => x[0] === h.lane)?.[1] || INK_COLOR, 0.9, 1.5);
    line(h.run.samples, true, INK_COLOR, 1, 1.75);
    const xn = (2000 / 3000) * SW;
    ctx.globalAlpha = 0.6; ctx.strokeStyle = tok(GRID_COLOR); ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(xn, 0); ctx.lineTo(xn, SH); ctx.stroke(); ctx.setLineDash([]);
  });
  const dockColor = (c) => (c.name ? semColor(c.name) : c.slot < 4 ? GROUP_COLORS[c.slot] : c.slot === 4 ? STATIC_COLOR : INK_COLOR);
  function dockHover(c) {
    if (!c) { setHover(null); layer?.invalidate(); return; }
    const s = c.name ? semNames(view?.run, view?.fr).indexOf(c.name) + 1 : 0;
    setHover(s ? { s } : c.slot < 4 ? { g: c.slot + 1 } : null); layer?.invalidate();
  }
  const rowColor = (c) => (c === 'hi' ? 'var(--tx-hi)' : c?.startsWith('sem-') ? semColor(c.slice(4)) : c?.startsWith('g') ? GROUP_COLORS[+c.slice(1) - 1] : null);
  // features/video: the HUD lives in the stage (its corner stays put under zoom / pan); its wrapper stays put for Svelte.
  // A second copy outside any stage (a harness mounting the overlay twice) stays hidden.
  function portal(node) {
    stageEl = (layer && node.parentElement?.closest('[data-testid="video-stage"]')) || null;
    if (stageEl) stageEl.appendChild(node);
    else if (layer) node.hidden = true;
    return { destroy() { node.remove(); } };
  }

  // ---- features/video: the player's overlay layer ----
  // svelte-ignore state_referenced_locally
  const layer = app.player.overlays || null;
  $effect(() => {
    if (!layer) return;
    // register once (add/addTool read the layer's own state: untracked, or this effect would loop)
    const offs = untrack(() => [layer.add({ id: 'tracking.runs', order: 20, draw: (ctx, env) => draw(ctx, env, env.timeMs) }), layer.addTool(tool), layer.addTool(tr.axisPointer), layer.addTool(pairTool)]);
    return () => untrack(() => offs.forEach((f) => f()));
  });
  $effect(() => {
    if (!layer) return;
    const want = picking ? 'tracking.pair' : axisOn ? 'tracking.axis' : editable ? 'tracking.roi' : null;
    untrack(() => { if (want) layer.tool = want; else if (['tracking.roi', 'tracking.axis', 'tracking.pair'].includes(layer.tool)) layer.tool = null; });
  });

  // ---- fallback pane: own canvas ----
  let raf = 0;
  $effect(() => {
    if (layer) return;
    cw; ch; themeTick; tr.axisTick; picking; pairHover; tr.pairPick?.first; tr.axis; tr.axisOn; app.mode; tr.partHover; tr.tick; tr.live; tr.selectedId; tr.runs; tr.sceneInfo; tr.shownBoxes; app.player.timeMs; app.doc.media; app.doc.ghosts; app.settings.values; hover; tr.hoverGroup; tr.links; solo; alt; tr.progress;
    if (!raf) raf = requestAnimationFrame(paint);
  });
  $effect(() => () => cancelAnimationFrame(raf));
  function paint() {
    raf = 0;
    if (!canvas) return;
    const d = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cw * d) || canvas.height !== Math.round(ch * d)) { canvas.width = Math.round(cw * d); canvas.height = Math.round(ch * d); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    draw(ctx, env(), app.player.timeMs);
  }
</script>

{#snippet blobsHud()}
  <div class="bhud-at"><div class="tdock-at" use:portal>
    <TrackerDock {app} {view} schema={BLOB_SCHEMA} values={formVals} onchange={setOpts} onhover={dockHover} colorOf={dockColor} pick={picking ? tr.pairPick : null} onpick={pairApi ? startPick : null} />
    {#if hud}<div class="bhud" data-testid="blobs-hud">
      <div class="head">
        <span class="k-caps">Info</span>
        {#if hud.run}<span class="name">{hud.run.name}</span>{/if}
      </div>
      {#if hud.rows.length}
        <dl class="k-num">
          {#each hud.rows as r, n (n)}
            {#if r.wide}<dd class="wide">{r.v}</dd>{:else}<dt class:sec={r.sec} style:color={rowColor(r.c)}>{r.k}</dt><dd class:sec={r.sec} style:color={rowColor(r.c)}>{r.v}</dd>{/if}
          {/each}
        </dl>
      {/if}
      {#if opts.spark && hud.run}<canvas bind:this={spark} class="spark" style:width="{SW}px" style:height="{SH}px"></canvas>{/if}
    </div>{/if}
  </div></div>
{/snippet}

{#snippet axisModeBar()}
  <div class="axbar" use:portal data-testid="axis-mode">
    <span class="k-hint num">Next run: {axisText}</span>
    <SegmentedControl size="sm" label="Stroke axis (next run)" options={AXIS_OPTIONS} value={tr.axisMode} onchange={(v) => tr.setAxisMode(v)} />
    <Button size="sm" variant="ghost" {...cmd(app, 'tracking.axisClear', undefined, { tip: 'Remove the stroke axis' })}>Clear</Button>
  </div>
{/snippet}

{#if axisBar}{@render axisModeBar()}{/if}
{#if !layer}
  <div class="ov" bind:clientWidth={cw} bind:clientHeight={ch}>
    <canvas bind:this={canvas} class:edit={editable || axisOn || picking} onpointerdown={down} onpointermove={move} onpointerup={up} oncontextmenu={editable || axisOn || picking ? context : undefined}></canvas>
    {#if picking}<span class="tip">{pairTool.hint()}</span>{:else if axisOn}<span class="tip">{tr.axisPointer.hint()}</span>{:else if gaugeHint || labelHint}<span class="tip" data-testid="overlay-hint">{gaugeHint || labelHint}</span>{/if}
    {#if view}{@render blobsHud()}{/if}
  </div>
{:else if view}{@render blobsHud()}{/if}

<style>
  .ov { position: absolute; inset: 0; pointer-events: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  canvas.edit { pointer-events: auto; cursor: crosshair; touch-action: none; }
  .bhud-at { display: contents; }
  /* above the tool hint (VideoPane .tip) at the stage's foot */
  .axbar { position: absolute; left: var(--space-5); bottom: calc(var(--space-5) + 30px); z-index: 2; pointer-events: auto; display: flex; align-items: center; gap: var(--space-3);
    max-width: calc(100% - 2 * var(--space-5)); padding: var(--space-1) var(--space-3); background: var(--glass); backdrop-filter: var(--glass-blur); border: var(--bw) solid var(--line-2); border-radius: var(--radius); }
  .axbar .k-hint { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  /* the dock on the stage's left edge, clear of the corner chips (top) and the tool hint (bottom); the Info card beside it */
  .tdock-at { position: absolute; left: var(--gdock-w, 0px);   /* beside the Groups bar while it is open, never under it */ top: calc(var(--space-4) + 32px); bottom: calc(var(--space-4) + 28px); z-index: 1; pointer-events: none;
    display: flex; align-items: flex-start; gap: var(--space-2); }
  /* paw-6bnmu: under the first-run hint when it wraps (--ob-h, onboard/NextStep.svelte; with the Groups tool open the hint is elsewhere) */
  :global([data-testid="video-stage"]:not(:has(> .gtools))) .tdock-at { top: max(calc(var(--space-4) + 32px), var(--ob-h, 0px)); }
  .bhud { align-self: flex-end; min-width: 200px; max-width: 280px; pointer-events: none;
    background: var(--glass); backdrop-filter: var(--glass-blur); border: var(--bw) solid var(--line-2); border-radius: var(--radius); padding: var(--space-2) var(--space-3); color: var(--tx); font-size: var(--fs-1); }
  .bhud .head { display: flex; align-items: center; gap: var(--space-2); pointer-events: auto; color: var(--tx-mut); }
  .bhud .name { color: var(--tx); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bhud dl { display: grid; grid-template-columns: auto 1fr; gap: 1px var(--space-3); margin: var(--space-1) 0 0; }
  .bhud dt { color: var(--tx-mut); }
  .bhud dd { margin: 0; text-align: right; color: var(--tx-val, var(--tx)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bhud .wide { grid-column: 1 / -1; text-align: left; white-space: normal; color: var(--tx-mut); font-family: var(--font); }
  .bhud .sec { border-top: 1px solid var(--line-1); padding-top: 2px; margin-top: 2px; }
  .bhud .spark { position: static; display: block; margin-top: var(--space-2); }
  .tip { position: absolute; left: var(--space-4); bottom: var(--space-4); pointer-events: none; font-size: var(--fs-2); color: var(--tx); background: var(--glass); backdrop-filter: var(--glass-blur); border: var(--bw) solid var(--line-2); border-radius: var(--radius); padding: var(--space-1) var(--space-4); }
</style>
