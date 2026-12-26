<!--
  StrokerView: the Machine panel's Stroker mode (paw-un2p, paw-rdyrm). A plain gray rod on a soft base plate and the sleeve moving
  over it as the script drives it (pos 0 = deepest = the sleeve down at the base). The sleeve is a soft body: its section is
  solved (softbody.js) in chunks off the main thread (strokerrun.js) and drawn turned round the axis, cut away on the camera's side,
  its wall colored by contact pressure (stroker3d.js; the flat cutaway: strokerdraw.js). What is drawn is the script at the
  displayed frame: playback, scrubbing, a frame step and a loop read the same solved sections; a far seek first shows
  the wall at rest there, then that moment solved from the script just before it.
  On the model (shown while the pointer is over it): drag the tip (length), the side (girth), the corona (the glans's length), the
  plate's edge (how far it gives), and on the rail the two markers for where the entrance is at pos 0 and pos 100 (cross
  them to invert). Drag empty space orbits, Shift+drag or middle-drag pans, the wheel zooms, double-click frames; a camera
  per orientation (stroker.camUp / stroker.cam, the pivot as a fraction of the length: no size in it).
  Under it: the stimulation over time, the glans's and the shaft's totals now and for the view, the shot or selection and the
  script with their zones under them (stim.js has the definition), the readings (pressure, slip), the corona's
  number against stroke speed on this sleeve with a dot at the script's own speed, a second sleeve's beside them (stroker.compare), and a line when the script never reaches a zone, with a
  button that moves the marker.
  Settings: all local. stroker.body and what is drawn from it, stroker.rig and stroker.cam, are personal: never logged or saved in a
  project (app.svelte.js UNLOGGED). strokersetup.js reads those the solver needs; the rest: stroker.units / orientation / cut2d / case /
  sleeveTint / gain (the drawing's drag, enlarged) / detail (the mesh) / readouts.
-->
<script>
  import { untrack } from 'svelte';
  import { Select, Button, IconButton, Section, Slider, SegmentedControl, Menu, CurveEditor, ColorSwatch } from '../../ui/kit/index.js';
  import Prop from '../../app/Prop.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { cssVar, hexToRgb } from '../../ui/kit/color.js';
  import { onThemeChange } from '../../ui/kit/tokens.js';
  import { followOf } from '../../lib/follow.svelte.js';
  import { timesSpan } from '../../lib/edit/util.js';
  import { DisplayClock, timeSource } from './clock.js';
  import ToyImport from './ToyImport.svelte';
  import { SLEEVES, BODY_LIMITS, BODY_DEFAULT, bodyLimits, RIDGE_LIMITS, ZONES, REGIONS, DISPLAY, ZONE_LABEL, EMIN, validBody, rodProfile, sleeveFromToy, boreAt, sleeveOuter, caseRadius, driveAt, rigFor, rigToStore, overrun, padPress, seated } from './stroker.js';
  import { FEEL, SPEEDS, CHUNK, ROW, totals, strokesOf, speedOf, missedZones, numberOf, regionsOf, mostOf } from './stim.js';
  import { readSetup, drivenScript } from './strokersetup.js';
  import { takeRunner } from './strokerrun.js';
  import { StrokerScene, handles3d, hitHandle, dragMm, strokerCam, camOf, camToStore, orientView, fitView, PRESETS_BY } from './stroker3d.js';
  import { TINTS, placeSection, placeSkin, geoOf, drawFlat } from './strokerdraw.js';
  import { viewOf, orbit, pan, zoomAt, blend } from './camera.js';
  // the frame's state on window for dev/stroker-check.mjs: dev and test builds only (paw-garg: it holds the size)
  const DEBUG = typeof import.meta.env === 'object' && !!(import.meta.env.DEV || import.meta.env.VITE_TEST_ID);
  import { project, keepScene } from './gl3d.js';

  let { app, modeSwitch } = $props();
  const S = (k, v) => app.settings.set(k, v);
  const get = (k, d) => (app.settings.values, app.settings.get(k, d));

  // values while they are dragged (a Prop, app/Prop.svelte, writes its setting on release)
  let draft = $state.raw({});
  const dset = (k, v) => { const d = { ...draft }; if (v == null) delete d[k]; else d[k] = v; draft = d; };
  const now = $derived(readSetup(get, draft));
  const { body, sleeve, rig, edits, imported, grip, weights, feel } = $derived(now);
  const cmpId = $derived(get('stroker.compare', '') || ''), cmp = $derived(cmpId && cmpId !== sleeve.id ? readSetup(get, draft, cmpId) : null);
  const units = $derived(get('stroker.units', 'cm') === 'in' ? 'in' : 'cm');
  const fmt = (mm) => (units === 'in' ? `${(mm / 25.4).toFixed(1)} in` : `${(mm / 10).toFixed(1)} cm`);
  /** A marker's place: "4.0 cm", "1.0 cm past the base", "16.0 cm, off the end". */
  const fmtAt = (mm) => (mm < 0 ? `${fmt(-mm)} past the base` : mm > body.lengthMm ? `${fmt(mm)}, off the end` : fmt(mm));
  const pen = $derived(rodProfile(body));
  const geo = $derived(geoOf(pen, body, sleeve));
  const rOf = (z) => { const s = Math.round(geo.L - z), i = skin ? s - (geo.L - skin.z[0]) : -1; return s < 0 ? 0 : i >= 0 && i < skin.n ? skin.out[i] : geo.rp[Math.min(geo.rp.length - 1, s)]; };   // (the skin where it is now)

  // ---- the solver: one for the app (the strip beside the Machine reads the same) ----
  let rev = $state(0);
  const taken = takeRunner(() => { rev++; kick(); }), run = taken.r;
  const script = $derived((app.devicePreview?.rev, drivenScript(app, followOf(app).script, rig)));
  $effect(() => { run.detail = get('stroker.detail', 'auto'); run.set('main', now.solve, script); if (cmp) run.set('other', cmp.solve, script, { frames: false }); else run.set('other', null); untrack(() => { rev++; }); });
  $effect(() => taken.show(cw > 0 && !app.tabs?.home));
  $effect(() => () => { run.set('other', null); taken.release(); });
  const strokes = $derived(strokesOf(script, rig));
  const opt = $derived({ weights, feel, strokes });
  const tot = (name, a, b) => (rev, totals(run.result(name), a, b, opt));
  const tView = $derived(tot('main', app.view.start, app.view.start + app.view.span)), tAll = $derived(tot('main'));
  const oView = $derived(cmp && tot('other', app.view.start, app.view.start + app.view.span)), oAll = $derived(cmp && tot('other'));
  const missed = $derived(missedZones(body, sleeve, rig, script, rigFor(body, sleeve), weights)[0] || null);
  const applyFix = () => { const m = missed; if (m) S('stroker.rig', rigToStore({ ...rig, [m.key === 'up' ? 'upMm' : 'downMm']: m.toMm }, body)); };
  let part = $state.raw(null);   // [label, a, b]: the selection (2+ points) or the playhead's shot (throttled in frame)
  const tPart = $derived(part && tot('main', part[1], part[2])), oPart = $derived(cmp && part && tot('other', part[1], part[2]));

  // ---- canvas, colors, loop ----
  let glc = $state(), scene = null, glFailed = $state(false), sceneTick = $state(0);
  const cut2d = $derived(glFailed || get('stroker.cut2d', false) === true);
  const caseOn = $derived(get('stroker.case', true) !== false);   // a product's hard case drawn round the sleeve
  const orient = $derived(get('stroker.orientation', 'up') === 'side' ? 'side' : 'up');
  const gain = $derived(Math.max(1, Math.min(3, draft.gain ?? (+get('stroker.gain', 1.6) || 1))));
  const css = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
  const TINT_SW = Object.entries(TINTS).map(([k, c]) => ({ key: k, label: { clear: 'Clear', frosted: 'Frosted', pink: 'Pink', blue: 'Blue', smoke: 'Smoke' }[k], color: css(c) }));
  const tint = $derived(TINTS[get('stroker.sleeveTint', 'clear')] ? get('stroker.sleeveTint', 'clear') : 'clear');
  // the 3D camera (camera.js, as the Machine's), remembered per orientation (stroker.camUp / stroker.cam, the pan as
  // fractions of the length: camToStore); framed on the rod
  const camKey = $derived(orient === 'up' ? 'stroker.camUp' : 'stroker.cam');
  let cam = $state(null), camFor = '', anim = null, camTimer = 0, lastView = null, fitKey = '', fitBase = 1000;
  $effect(() => {
    const k = camKey, L = body.lengthMm, o = orient;
    if (camFor === k && cam) return;
    untrack(() => { cam = camOf(get(k, null), L, o); camFor = k; anim = null; fitKey = ''; });
  });
  const saveCam = () => { clearTimeout(camTimer); const k = camKey, L = body.lengthMm; camTimer = setTimeout(() => { if (cam) S(k, camToStore(cam, L)); }, 300); };
  function camNow() {
    if (!anim) return cam;
    const t = (performance.now() - anim.t0) / anim.ms;
    if (t >= 1) { cam = anim.to; anim = null; saveCam(); return cam; }
    return blend(anim.from, anim.to, t);
  }
  const goTo = (to, ms = 280) => { if (get('stroker.cut2d', false)) S('stroker.cut2d', false); anim = { from: camNow() || to, to, t0: performance.now(), ms }; kick(); };
  const LABEL = { up: { front: 'Front', quarter: '3/4', side: 'Side', top: 'Top-down' }, side: { side: 'Side', quarter: '3/4', top: 'Top', tip: 'End-on' } };
  const VIEWS = $derived([...Object.keys(PRESETS_BY[orient]).map((k) => ({ value: k, label: LABEL[orient][k] })), { value: 'cut2d', label: 'Cutaway', tip: 'Flat side cutaway' }]);
  const viewName = $derived(cut2d ? 'cut2d' : cam ? (VIEWS.find((o) => o.value !== 'cut2d' && (() => { const p = strokerCam(o.value, body.lengthMm, orient); return Math.abs(p.az - (((cam.az % 360) + 540) % 360 - 180)) < 1 && Math.abs(p.el - cam.el) < 1 && Math.abs(cam.zoom - 1) < 0.02; })())?.value || '') : '');
  function setView(v) { if (v === 'cut2d') { S('stroker.cut2d', true); return; } goTo(strokerCam(v, body.lengthMm, orient)); }
  // as the Machine's (gl3d.js keepScene): retried while the GPU comes up, rebuilt when a lost context is restored; only
  // then the flat cutaway
  $effect(() => {
    if (!glc) return;
    const stop = keepScene(glc, (c) => new StrokerScene(c), (s, e) => {
      scene = s;
      if (s) untrack(() => { sceneTick++; kick(); });
      else { console.warn('[stroker] 3D view unavailable, the flat cutaway:', e?.message || e); glFailed = true; }
    });
    return () => { stop(); scene = null; };
  });
  let info3 = { outer: 30 }, hs = [];

  let root = $state(), stage = $state(), cv = $state(), strip = $state(), rimCv = $state(), cw = $state(0), ch = $state(0), sw = $state(0), rw = $state(0), C = $state(null), themeTick = $state(0), importing = $state(false);
  let ro = $state.raw({ zone: [0, 0, 0, 0], rows: null }), lastRo = 0, raf = 0, dpr = 1, visible = true, hover = $state(null), over = $state(false), drag = $state.raw(null), view = $state({ zoom: 1, px: 0, py: 0 });
  const dclock = new DisplayClock();
  $effect(() => onThemeChange(() => themeTick++));
  $effect(() => { themeTick; if (root) { const v = (n) => cssVar(n, root); C = { bg: v('--bg-sunken'), tx: v('--tx'), mut: v('--tx-mut'), faint: v('--tx-faint'), line3: v('--line-3'), line4: v('--line-4'), heat: v('--series-orange'), reg: REGIONS.map((r) => v('--series-' + r.color)), sky: v('--series-sky') || v('--accent'), accent: v('--accent'), raised: v('--bg-raised'), font: v('--font') || 'sans-serif', mono: v('--mono') || 'monospace' }; } });
  const sized = (node) => { const o = new ResizeObserver(([e]) => { cw = e.contentRect.width; ch = e.contentRect.height; }); o.observe(node); return () => o.disconnect(); };
  const stripSized = (node) => { const o = new ResizeObserver(([e]) => { sw = e.contentRect.width; }); o.observe(node); return () => o.disconnect(); };
  const rimSized = (node) => { const o = new ResizeObserver(([e]) => { rw = e.contentRect.width; }); o.observe(node); return () => o.disconnect(); };
  const PIN_H = 400;   // px of panel: the view's 160 and a screenful of controls
  /** The view stays at the top while the controls scroll under it, so a slider's effect is in sight; not in a panel too short for both. */
  let pin = $state(false);
  const pins = (node) => { const box = node.closest('.k-scroll'); if (!box) return; const o = new ResizeObserver(() => { pin = box.clientHeight >= PIN_H; }); o.observe(box); return () => o.disconnect(); };
  const onScreen = (node) => { const o = new IntersectionObserver((es) => { visible = es.at(-1).isIntersecting; if (visible) kick(); }); o.observe(node); return () => o.disconnect(); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  $effect(() => {
    C; geo; now; script; cw; ch; sw; rw; view; hover; over; cam; cut2d; caseOn; orient; tint; gain; sceneTick; app.view; app.doc.activeAxis;
    if (!app.player.playing) app.player.shownMs; else app.player.playing;
    kick();
  });
  $effect(() => () => { cancelAnimationFrame(raf); raf = 0; clearTimeout(camTimer); });

  const rgb = (s) => { try { return hexToRgb(s); } catch { const m = String(s).match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128]; } };
  const rgb01 = (c) => rgb(c).map((x) => x / 255);
  function fit(c, w, h) { const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } }

  /** World (z mm from the base, r mm off the axis) -> px: fitted to the plate, the rod and most of the sleeve's
   *  travel, then the owner's zoom (about a point) and pan. */
  function layoutNow() {
    const [cw, ch] = flatDims();   // (upright: the lying frame's width is the canvas's height)
    const L = body.lengthMm, hiE = Math.max(rig.downMm, rig.upMm), lo = -14, hi = Math.max(L + 20, Math.min(hiE + Math.min(sleeve.lengthMm, 45), L + 50));
    const outer = outerNow();
    const k = Math.min((cw - 24) / (hi - lo), (ch - 52) / (2 * outer + 14)) * view.zoom, cx0 = cw / 2, cy0 = (ch - 34) / 2 + 6, zc = (lo + hi) / 2;
    return { k, X: (z) => cx0 + (z - zc) * k + view.px, cy: cy0 + view.py, cx0, cy0, outer };
  }
  let lay = null, handlesPx = [];
  /** The flat drawing upright: drawn in its lying frame (width = the canvas's height) turned a quarter, the tip up. */
  const flatUp = () => orient === 'up';
  const flatDims = () => (flatUp() ? [ch, cw] : [cw, ch]);
  /** Lying-frame px -> screen px, and a drag direction likewise. */
  const toScreen = (x, y) => (flatUp() ? [y, ch - x] : [x, y]);
  const dirScreen = (a) => (flatUp() ? [a[1], -a[0]] : a);
  const fromScreen = (x, y) => (flatUp() ? [ch - y, x] : [x, y]);
  const STRIP_MS = 10000;
  /** The widest the sleeve gets (mm): its rest wall stretched over the rod at constant volume, or its case. */
  function outerNow() {
    const ro = sleeveOuter(sleeve), rc = Math.min(...sleeve.profile.map((p) => p[1])), R = Math.max(...geo.rp);
    return Math.max(sleeve.caseMm && caseOn ? Math.max(...[0, 0.25, 0.5, 1].map((f) => caseRadius(sleeve, f * sleeve.caseMm))) : 0, Math.sqrt(ro * ro + Math.max(0, R * R - rc * rc)));
  }

  const sec = {}; let pts = null, have = false, skin = null;
  function frame() {
    raf = 0;
    if (!C || !cv || cw < 40 || ch < 40 || !visible) return;
    const pl = app.player, tNow = performance.now(), src = timeSource(pl);
    const t = dclock.at(src.t, tNow, { playing: src.direct, frameMs: pl.frameMs || 1000 / 30 });
    run.at(t, app.view.start, app.view.start + app.view.span);
    const e = script.length ? driveAt(script, t, rig) : rig.downMm, got = run.section('main', t, sec); have ||= !!got;
    // (while a moment is still being solved: the last section, carried to where the sleeve is now)
    const s = { t, e, seat: seated(geo, e), plate: padPress(geo, e).c, state: got?.state || 'waiting', air: got ? sec.air : 0, ...overrun(geo, e) };
    s.zone = got && script.length ? numberOf(sec.rows, 0, weights, feel).map((z) => z.reduce((a, b) => a + b, 0)) : [0, 0, 0, 0];
    skin = placeSkin(geo, have ? sec.A : null);
    if (have) pts = placeSection(sec, e, { gain, rOf }, pts);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!cut2d && scene && !scene.lost && glc && cam) draw3d(s); else drawCut(s);
    if (strip && sw > 40) drawStrip(t);
    if (!pl.playing || tNow - lastRo > 120) {
      lastRo = tNow; ro = { zone: s.zone, rows: got ? Array.from(sec.rows) : null };
      const ats = app.doc.selection?.ats, shot = (app.doc.shots || []).find((x) => x.start_ms <= t && t < x.end_ms), span = ats?.size >= 2 ? timesSpan(ats) : null;
      const p = span ? ['Selection', span[0], span[1]] : shot ? ['Shot', shot.start_ms, shot.end_ms] : null;
      if (JSON.stringify(p) !== JSON.stringify(part)) part = p;
      drawRim(t);
    }
    if (DEBUG) globalThis.__strokerView = { t, e, state: s.state, zone: s.zone, seat: s.seat, endMm: s.endMm, pastMm: s.pastMm, padMm: s.padMm, out: s.out, air: s.air, soft: sleeve.soft, grip, orient, gain, body: { ...body }, sleeve: sleeve.id, rig: { ...rig }, mode3d: !cut2d, cam: cam && { az: cam.az, el: cam.el }, handles: hs.map((q) => [q.key, q.x, q.y, q.a[0], q.a[1]]), all: tAll, view: tView, other: oAll, missed, stale: tAll.solved < 1, pace: run.pace, nc: sec.nc, m: sec.m, shown: pl.shownMs, src: src.t, lean: have ? leanOf() : 0, slid: have && geo.skin ? geo.skin.moved(sec.A || [0, 0, 0, 0, 0, 0], body.lengthMm * 0.6) : 0, cost: performance.now() - tNow, frames: (globalThis.__strokerView?.frames || 0) + 1 };
    if ((pl.playing || dclock.moving(tNow) || anim) && visible) raf = requestAnimationFrame(frame);
  }
  /** The inner wall's drag against the outer one (mm, + toward the end), mean over the length: what the material lines show. */
  function leanOf() { let a = 0; const { nc, m, rest, X } = sec; if (!rest) return 0; for (let i = 0; i < nc; i++) { const k = 2 * i * m, o = k + 2 * m - 2; a += X[k + 1] - rest[k + 1] - X[o + 1] + rest[o + 1]; } return a / nc; }

  const looks = () => ({ hot: rgb01(C.heat), tint: TINTS[tint], line: rgb01(C.tx) });
  const notesOf = (s) => [s.endMm > 0.5 ? `end pressed in ${fmt(s.endMm)}` : s.out ? 'rod out of the open end' : '', s.padMm > 0.5 ? `plate pressed ${fmt(s.padMm)}` : '', s.pastMm - s.padMm > 0.5 ? 'against its stop' : ''].filter(Boolean);
  function drawCut(s) {
    fit(cv, cw, ch);
    const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    lay = drag && drag.which !== 'pan' ? drag.lay : layoutNow();   // (a handle drag keeps the framing it started with)
    const { k, X, cy, outer } = lay, to = (z, r) => toScreen(X(z), cy - r * k), L = geo.L;
    drawFlat(g, to, k, { geo, plate: s.plate, skin, pts: have ? pts : null, sec: have ? sec : null, ...looks(), sleeve, seat: s.seat, showCase: caseOn && !!sleeve.caseMm, caseAt: (x) => caseRadius(sleeve, x) });
    const railR = -(outer + 9), ax = dirScreen([k, 0]), rd = dirScreen([0, -k]), H = (key, z, r, a) => { const [x, y] = to(z, r); return { key, x, y, a }; };
    hs = [H('tip', L + 3, 0, ax), H('girth', L * 0.42, geo.rp[Math.round(L * 0.58)], rd), H('glans', L - body.glansMm, -geo.rp[Math.round(body.glansMm)], ax.map((v) => -v)), H('pad', -s.plate - 4, geo.rp[L] + 22, ax.map((v) => -v)), H('down', rig.downMm, railR, ax), H('up', rig.upMm, railR, ax)];
    overlay(g, s, (z) => to(z, railR));
  }
  /** One 3D frame: the scene, then the rail, the handles and their numbers on the overlay. */
  function draw3d(s) {
    const c = camNow(), L = body.lengthMm, outer = outerNow(), span = 2 * Math.max(L / 2 + 14, Math.min(Math.max(rig.downMm, rig.upMm) + Math.min(sleeve.lengthMm, 45), L + 50) - L / 2), hw = outer + 18;
    // the points that must fit (the model's frame, about the pivot in the middle of the rod): of the setup only, so the frame stands still
    const box = [[0, -span / 2, 0], [0, span / 2, 0], [hw, 0, 0], [-hw, 0, 0], [0, 0, hw * 0.7], [0, 0, -hw * 0.7]];
    const fk = JSON.stringify([c.az, c.el, span, hw, cw, ch, orient]);
    if (fk !== fitKey) { fitKey = fk; fitBase = fitView({ ...c, shift: 0 }, box, cw, ch, orient); }
    const v0 = viewOf(c, fitBase, cw, ch), v = orientView(v0, orient); lastView = v0;   // (pan and zoom work on the world's camera)
    const K = looks();
    scene.render({ w: cw, h: ch, dpr, view: v, geo, plate: s.plate, skin, sec: have ? sec : null, pts: have ? pts : null, sleeve, seat: s.seat, showCase: caseOn && !!sleeve.caseMm, colors: { bg: rgb01(C.bg), hot: K.hot, tint: K.tint, edge: K.line } });
    if (!(drag && drag.h)) hs = handles3d({ L, glansMm: body.glansMm, R: pen.R, rig, outer, c: s.plate }, v, cw, ch);
    fit(cv, cw, ch); const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dn = hs.find((q) => q.key === 'down'); if (!dn) return;
    overlay(g, s, (y) => project(v.vp, [dn.at[0], y, dn.at[2]], cw, ch));
  }
  /** The rail (base to past the end, the window, the entrance now), and while the pointer is over the view the handles and numbers. */
  function overlay(g, s, at) {
    const L = body.lengthMm, a = at(Math.min(0, rig.downMm, rig.upMm)), b = at(Math.max(L, rig.downMm, rig.upMm)), h0 = at(0), d = at(rig.downMm), u = at(rig.upMm), n0 = at(s.e);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, tick = (p, r) => { g.beginPath(); g.moveTo(p[0] - nx * r, p[1] - ny * r); g.lineTo(p[0] + nx * r, p[1] + ny * r); g.stroke(); };
    g.strokeStyle = C.line4; g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); tick(h0, 4);
    g.strokeStyle = C.accent; g.lineWidth = 3; g.globalAlpha = 0.55; g.beginPath(); g.moveTo(d[0], d[1]); g.lineTo(u[0], u[1]); g.stroke(); g.globalAlpha = 1; g.lineWidth = 2; tick(d, 5); tick(u, 5);
    g.fillStyle = C.tx; g.beginPath(); g.arc(n0[0], n0[1], 3.5, 0, Math.PI * 2); g.fill(); g.lineWidth = 1;
    g.font = `10px ${C.mono}`; g.textBaseline = 'middle';
    if (over || drag) {
      // a plate beside its point, clear of every handle and of the plates already placed (the first side that is free)
      const taken = hs.map((q) => [q.x - 8, q.y - 8, 16, 16]);
      const hit = (r) => taken.some((t) => r[0] < t[0] + t[2] && t[0] < r[0] + r[2] && r[1] < t[1] + t[3] && t[1] < r[1] + r[3]);
      const plate = (txt, x, y) => {
        const w = g.measureText(txt).width + 6;
        let r = null;
        for (const [dx, dy] of [[10, -20], [10, 6], [-10 - w, -20], [-10 - w, 6], [-w / 2, -30], [-w / 2, 16], [10, -36], [10, 22], [-10 - w, -36], [-10 - w, 22]]) {
          const c = [Math.max(4, Math.min(cw - w - 4, x + dx)), Math.max(2, Math.min(ch - 16, y + dy)), w, 14];
          if (!hit(c)) { r = c; break; }
          r ??= c;
        }
        taken.push(r);
        g.globalAlpha = 0.85; g.fillStyle = C.bg; g.fillRect(r[0], r[1], w, 14); g.globalAlpha = 1; g.fillStyle = C.tx; g.textAlign = 'left'; g.fillText(txt, r[0] + 3, r[1] + 7.5);
      };
      const TEXT = { tip: fmt(L), girth: `girth ${fmt(body.girthMm)}`, glans: `glans ${fmt(body.glansMm)}`, down: `pos 0 · ${fmtAt(rig.downMm)}`, up: `pos 100 · ${fmtAt(rig.upMm)}`, pad: `plate ${fmt(body.padMm)}` };
      for (const q of hs) {
        const on = hover === q.key || drag?.h?.key === q.key;
        g.beginPath(); g.arc(q.x, q.y, 6, 0, Math.PI * 2); g.fillStyle = on ? C.accent : C.raised; g.strokeStyle = C.accent; g.lineWidth = 2; g.fill(); g.stroke(); g.lineWidth = 1;
        plate(TEXT[q.key], q.x, q.y);
      }
    }
    // what the sleeve is doing past its limits, top right under the view buttons
    notesOf(s).forEach((t, i) => { const w = g.measureText(t).width + 6, x0 = cw - w - 8, y0 = 40 + i * 16; g.globalAlpha = 0.85; g.fillStyle = C.bg; g.fillRect(x0, y0, w, 14); g.globalAlpha = 1; g.fillStyle = C.heat; g.textAlign = 'left'; g.fillText(t, x0 + 3, y0 + 7.5); });
  }

  function drawStrip(t) {
    const H = 48, g = strip.getContext('2d'), res = run.result('main');
    fit(strip, sw, H); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, strip.width, strip.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const span = STRIP_MS, a = t - span / 2, n = Math.ceil(sw), sv = new Float32Array(n), tv = new Float32Array(n);   // the stretch around the playhead
    g.font = `10px ${C.font}`; g.textBaseline = 'top'; g.textAlign = 'left';
    if (!res?.n) { g.fillStyle = C.faint; g.fillText('no script on this axis', 6, 4); return; }
    const nb = res.rows.length / ROW;
    let top = 0.5;
    for (let x = 0; x < n; x++) {
      const i0 = Math.floor((a + (x / sw) * span - res.t0) / res.bucket), i1 = Math.max(i0, Math.floor((a + ((x + 1) / sw) * span - res.t0) / res.bucket) - 1);
      for (let i = Math.max(0, i0); i <= Math.min(nb - 1, i1); i++) { const [gl, sh] = regionsOf(numberOf(res.rows, i * ROW, weights, feel).map((v) => v[0] + v[1] + v[2])); if (gl + sh > tv[x]) { tv[x] = gl + sh; sv[x] = sh; } }
      top = Math.max(top, tv[x]);
    }
    const y = (v) => H - 2 - (v / top) * (H - 14);
    // the shaft from the floor, the glans on it: each column at its highest moment
    const stack = (col, lo, hi) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, lo ? y(lo[0]) : H - 2); for (let x = 0; x < n; x++) g.lineTo(x, y(hi[x])); for (let x = n - 1; x >= 0; x--) g.lineTo(x, lo ? y(lo[x]) : H - 2); g.closePath(); g.fill(); };
    g.globalAlpha = 0.85; stack(C.reg[1], null, sv); stack(C.reg[0], sv, tv); g.globalAlpha = 1; g.lineWidth = 1;
    // a stretch still being solved: faint hatching instead of a false zero
    g.fillStyle = C.line3; for (let i = 0; i < res.n; i++) if (!res.done[i]) { const x0 = ((res.t0 + i * CHUNK - a) / span) * sw, x1 = x0 + (CHUNK / span) * sw; for (let x = Math.max(0, x0); x < Math.min(sw, x1); x += 4) g.fillRect(x, H - 6, 2, 4); }
    const px = ((t - a) / span) * sw; g.strokeStyle = C.accent; g.beginPath(); g.moveTo(Math.round(px) + 0.5, 0); g.lineTo(Math.round(px) + 0.5, H); g.stroke();
    let x0 = 4; REGIONS.forEach((r, i) => { g.fillStyle = C.reg[i]; g.fillText(r.label, x0, 2); x0 += g.measureText(r.label).width + 8; });
  }

  /** The corona's number against stroke speed on this sleeve, and a dot at the script's speed around the playhead. */
  const rimOpen = $derived(get('stroker.readouts', true) !== false);
  let rimNow = $state('');
  function drawRim(t) {
    if (!rimCv || rw < 60 || !rimOpen) return;
    const H = 40, g = rimCv.getContext('2d'), c = run.rim('main').map(([v, f]) => [v, FEEL.reduce((a, k, i) => a + feel[k] * f[i], 0) * weights.corona * 100]), vMax = SPEEDS[SPEEDS.length - 1];
    fit(rimCv, rw, H); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, rw, H); g.font = `10px ${C.font}`;
    const X = (v) => 4 + (v / vMax) * (rw - 8), top = Math.max(1, ...c.map((p) => p[1])) * 1.1, Y = (s) => H - 14 - (s / top) * (H - 20);
    g.fillStyle = C.faint; g.textBaseline = 'bottom'; for (const v of [0, 200, 400, 600]) { g.textAlign = v ? 'center' : 'left'; g.fillText(v === 600 ? '600 mm/s' : String(v), Math.min(rw - 26, X(v)), H); g.fillRect(X(v), H - 15, 1, 3); }
    if (c.length < 2) { g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('working it out…', 6, 4); rimNow = ''; return; }
    g.strokeStyle = C.heat; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); c.forEach(([v, s], i) => (i ? g.lineTo(X(v), Y(s)) : g.moveTo(X(v), Y(s)))); g.stroke(); g.lineWidth = 1;
    const v = speedOf(script, rig, -1500 + t, 1500 + t); if (!v) { rimNow = 'standing'; return; }   // (the number first: minified, a letter before the minus reads as a private file name to the release gate)
    const vc = Math.min(vMax, Math.max(c[0][0], v)); let i = 0; while (i < c.length - 2 && c[i + 1][0] < vc) i++;
    const f = Math.max(0, Math.min(1, (vc - c[i][0]) / (c[i + 1][0] - c[i][0]))), sN = c[i][1] + (c[i + 1][1] - c[i][1]) * f;
    g.fillStyle = C.tx; g.strokeStyle = C.bg; g.beginPath(); g.arc(X(vc), Y(sN), 4, 0, Math.PI * 2); g.fill(); g.stroke();
    rimNow = `${Math.round(v / 10) * 10} mm/s`;
  }

  // ---- pointer: the handles on the model; else pan / zoom / frame ----
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // a handle drags along its own screen direction (hs: {key, x, y, a: px per mm}, the 3D projection or the flat
  // drawing's), frozen at the grab so the picture moving under it does not feed back
  function down(e) {
    if (e.button !== 0 && e.button !== 1) return;
    const [x, y] = at(e), h = e.button === 0 ? hitHandle(hs, x, y) : null;
    e.preventDefault(); cv.setPointerCapture(e.pointerId); anim = null;
    const which = h ? 'handle' : cut2d ? 'pan' : e.shiftKey || e.button === 1 ? 'pan3' : 'orbit';
    drag = { which, h, x, y, lx: x, ly: y, body: { ...body }, rig: { ...rig }, view: { ...view }, k: lay?.k || 1, lay };
  }
  function move(e) {
    const [x, y] = at(e);
    if (!drag) { const h = hitHandle(hs, x, y)?.key ?? null; if (h !== hover) hover = h; over = true; return; }
    const b = drag.body, r0 = drag.rig, lim = BODY_LIMITS;
    const cl = (v, [a, z]) => Math.round(Math.min(z, Math.max(a, v)));
    if (drag.which === 'handle') {
      const mm = dragMm(drag.h.a, x - drag.x, y - drag.y), key = drag.h.key;
      if (key === 'tip') dset('body', { ...b, lengthMm: cl(b.lengthMm + mm, lim.lengthMm) });
      else if (key === 'girth') { const v = cl(b.girthMm + 2 * Math.PI * mm, lim.girthMm), f = v / b.girthMm; dset('body', validBody({ ...b, girthMm: v, baseGirthMm: Math.round(b.baseGirthMm * f), glansGirthMm: Math.round(b.glansGirthMm * f) })); }   // (the whole rod; one girth alone: the Shape fold)
      else if (key === 'pad') dset('body', { ...b, padMm: cl(b.padMm + mm, lim.padMm) });
      else if (key === 'glans') dset('body', { ...b, glansMm: cl(b.glansMm + mm, bodyLimits(b)('glansMm')) });
      else if (key === 'down') dset('rig', { ...r0, downMm: cl(r0.downMm + mm, [EMIN, b.lengthMm + 60]) });
      else if (key === 'up') dset('rig', { ...r0, upMm: cl(r0.upMm + mm, [EMIN, b.lengthMm + 60]) });
      return;
    }
    const dx = x - drag.lx, dy = y - drag.ly;
    drag.lx = x; drag.ly = y;
    if (drag.which === 'orbit' && cam) cam = orbit(cam, dx, dy);
    else if (drag.which === 'pan3' && cam && lastView) cam = pan(cam, lastView, dx, dy, cw, ch);
    else if (drag.which === 'pan') { const [ax, ay] = fromScreen(drag.x, drag.y), [bx, by] = fromScreen(x, y); view = { ...drag.view, px: drag.view.px + (bx - ax), py: drag.view.py + (by - ay) }; }
  }
  function up() {
    if (!drag) return;
    const was = drag.which;
    drag = null;
    const { body: b2, rig: r2 } = draft;
    if (b2) { S('stroker.body', validBody(b2)); dset('body', null); }
    if (r2) { S('stroker.rig', rigToStore(r2, body)); dset('rig', null); }
    if (was === 'orbit' || was === 'pan3') saveCam();
    kick();
  }
  const wheel = (node) => {
    const f = (e) => {
      e.preventDefault();
      if (!cut2d) {   // the Machine's zoom toward the pointer
        if (!cam || !lastView) return;
        const [x, y] = at(e); anim = null;
        cam = zoomAt(cam, lastView, Math.exp(-e.deltaY * 0.0015), (x / cw) * 2 - 1, 1 - (y / ch) * 2); saveCam(); return;
      }
      const [x, y] = fromScreen(...at(e)), z = Math.max(0.5, Math.min(6, view.zoom * Math.exp(-e.deltaY * 0.0015))), f0 = z / view.zoom;
      if (!lay) return;
      // about the pointer: the world point under it stays put
      view = { zoom: z, px: x - lay.cx0 - (x - lay.cx0 - view.px) * f0, py: y - lay.cy0 - (y - lay.cy0 - view.py) * f0 };
    };
    node.addEventListener('wheel', f, { passive: false });
    return () => node.removeEventListener('wheel', f);
  };
  const frameAll = () => { if (cut2d) view = { zoom: 1, px: 0, py: 0 }; else if (cam) goTo({ ...cam, zoom: 1, pan: strokerCam('quarter', body.lengthMm, orient).pan, shift: 0 }); };

  // ---- sleeve: pick, import, edit by dragging the channel (kit CurveEditor) ----
  const sleeveOptions = $derived([...SLEEVES, ...imported].map((s) => ({ value: s.id, label: s.name })));
  /** Picking a sleeve sets its own stroke window (rigFor: stroker.rig cleared); drag the markers to change it. */
  function pickSleeve(v) { S('stroker.sleeve', v); S('stroker.rig', null); }
  function saveImported(t) {
    const s = sleeveFromToy({ ...t, id: 'u-' + Date.now().toString(36), name: t.name });
    if (s) { S('stroker.imported', [...(get('stroker.imported', []) || []), s]); S('stroker.sleeve', s.id); }
    importing = false;
  }
  const SW = 300, SH = 120, RMAX = 30;
  /** The channel resampled to five stations (a preset already is; an imported one becomes editable that way). */
  const stations = (sl) => [0, 0.25, 0.5, 0.75, 1].map((f) => [f * sl.lengthMm, boreAt(sl, f * sl.lengthMm)]);
  const sleeveModel = $derived.by(() => {
    const sl = sleeve, Lmax = Math.max(sl.lengthMm * 1.25, body.lengthMm + 20), xOf = (mm) => 16 + (mm / Lmax) * (SW - 32), yOf = (r) => SH - 12 - (r / RMAX) * (SH - 24);
    const st = stations(sl), chan = [];
    for (let x = 0; x <= sl.lengthMm; x += sl.lengthMm / 60) chan.push([xOf(x), yOf(boreAt(sl, x))]);
    const rod = pen.profile.filter((_, i) => i % 3 === 0).map(([s, r]) => [xOf(s), yOf(r)]);   // its end at the entrance: how it meets the channel going in
    return {
      lines: [{ pts: [[xOf(0), yOf(0)], [xOf(Lmax), yOf(0)]], kind: 'guide' }, { pts: rod, kind: 'ghost' }, { pts: chan }, ...(sl.open ? [] : [{ pts: [[xOf(sl.lengthMm), yOf(0)], [xOf(sl.lengthMm), yOf(st[4][1])]] }])],
      handles: [
        ...st.map(([x, r], i) => ({ key: 'r' + i, label: `Channel radius ${i === 0 ? 'at the entrance (its tightness)' : i === 4 ? 'at the far end' : `at ${i * 25} % along`}`, x: xOf(x), y: yOf(r), axis: 'y', shape: 'hpill', text: i === 0 || i === 2 ? `${fmt(2 * r)} wide` : '', value: +r.toFixed(1), min: 2, max: RMAX, step: 0.5, toValue: (_, y) => ((SH - 12 - y) / (SH - 24)) * RMAX })),
        { key: 'len', label: 'Sleeve length', x: xOf(sl.lengthMm), y: yOf(0), axis: 'x', shape: 'vpill', text: fmt(sl.lengthMm), value: Math.round(sl.lengthMm), min: 15, max: 300, step: 1, toValue: (x) => ((x - 16) / (SW - 32)) * Lmax },
      ],
    };
  });
  function sleevePreview(key, v) {
    const sl = sleeve, st = stations(sl);
    if (key === 'len') dset('sleeve', { ...sl, lengthMm: v, profile: st.map(([x, r]) => [(x / sl.lengthMm) * v, r]) });
    else { const i = +key.slice(1); st[i] = [st[i][0], v]; dset('sleeve', { ...sl, profile: st }); }
  }
  function saveSleeve(patch = {}) {
    const sl = { ...sleeve, ...patch };
    S('stroker.sleeves', { ...edits, [sl.id]: { lengthMm: sl.lengthMm, profile: sl.profile, soft: sl.soft, open: sl.open, ridgeMm: sl.ridgeMm, ridgeEvery: sl.ridgeEvery, ...(sl.caseMm ? { caseMm: Math.max(sl.caseMm, sl.lengthMm) } : {}) } });
    dset('sleeve', null);
  }
  function resetSleeve() { const e2 = { ...edits }; delete e2[sleeve.id]; S('stroker.sleeves', e2); dset('sleeve', null); }

  // ---- shape: the glans, the corona and the tuck on a true-to-scale outline (tip at the left, the axis along the bottom), every number as a row ----
  const PW = 300, PH = 130;
  const short = (mm) => (units === 'in' ? `${(mm / 25.4).toFixed(2)} in` : `${+mm.toFixed(1)} mm`);
  const skinAtRest = $derived(placeSkin(geo));
  const shapeModel = $derived.by(() => {
    const g = body.glansMm, r = pen.profile.map((p) => p[1]), far = Math.min(body.lengthMm, pen.tuck + body.tuckLenMm + 24), k = Math.min((PW - 32) / far, (PH - 26) / Math.max(...r.slice(0, far | 0)));
    const xOf = (s) => 16 + s * k, yOf = (v) => PH - 12 - v * k, sOf = (x) => (x - 16) / k, rOf2 = (y) => (PH - 12 - y) / k, at = (s) => r[Math.min(r.length - 1, Math.round(s))], TAU = 2 * Math.PI, full = Math.min(far - 4, pen.tuck + body.tuckLenMm + 12), lim = bodyLimits(body);
    const named = (n, v) => (draft.body ? `${n} ${short(v)}` : n);   // (the number while it is dragged: the rows below may be out of sight)
    const H = (key, label, x, y, axis, text, step, toValue) => { const [min, max] = lim(key); return { key, label, x, y, axis, shape: axis === 'x' ? 'vpill' : 'hpill', text, value: body[key], min: Math.ceil(min / step) * step, max: Math.floor(max / step) * step, step, toValue, reset: BODY_DEFAULT[key] }; };
    return {
      lines: [{ pts: [[xOf(0), yOf(0)], [xOf(far), yOf(0)]], kind: 'guide' }, { pts: [[xOf(g), yOf(0)], [xOf(g), yOf(at(g))]], kind: 'guide' }, { pts: r.slice(0, (far | 0) + 1).map((v, s) => [xOf(s), yOf(v)]) }, ...(geo.skin ? [{ pts: geo.core.slice(0, (far | 0) + 1).map((v, s) => [xOf(s), yOf(v)]), kind: 'guide' }, { pts: skinAtRest.z.flatMap((z, i) => (geo.L - z <= far ? [[xOf(geo.L - z), yOf(skinAtRest.out[i])]] : [])) }] : [])],
      handles: [
        H('glansMm', 'Glans length', xOf(g), yOf(0), 'x', named('glans', g), 1, (x) => sOf(x)),
        H('glansGirthMm', 'Glans girth, at its middle', xOf(pen.crown / 2), yOf(at(pen.crown / 2)), 'y', '', 1, (_, y) => rOf2(y) * TAU),
        H('skinReachMm', 'Skin: how far it covers the glans at rest', xOf(g - body.skinReachMm), yOf(at(g) * 0.5), 'x', named('skin', body.skinReachMm), 1, (x) => g - sOf(x)),
        H('coronaMm', 'Corona: how far it stands out', xOf(pen.crown), yOf(at(pen.crown)), 'y', named('corona', body.coronaMm), 0.5, (_, y) => rOf2(y) - (at(pen.crown) - body.coronaMm)),
        H('tuckMm', 'Tuck depth', xOf(pen.tuck + 1), yOf(at(pen.tuck + 1)), 'y', named('tuck', body.tuckMm), 0.5, (_, y) => at(pen.tuck + 1) + body.tuckMm - rOf2(y)),
        H('tuckLenMm', 'Tuck length', xOf(pen.tuck + body.tuckLenMm), yOf(at(pen.tuck + body.tuckLenMm)), 'x', '', 1, (x) => sOf(x) - pen.tuck),
        H('girthMm', 'Girth, at the middle of the shaft', xOf(full), yOf(at(full)), 'y', '', 1, (_, y) => rOf2(y) * TAU),
      ],
    };
  });
  const setBody = (k, v) => dset('body', validBody({ ...body, [k]: v }));
  const saveBody = () => { const b = draft.body; if (b) { S('stroker.body', b); dset('body', null); } };
  // [key, name, step, words for the readout or a unit formatter, how to measure it]
  const ROWS = [
    ['lengthMm', 'Length', 1, fmt, 'A ruler along the top, from the base to the tip'],
    ['girthMm', 'Girth', 1, fmt, 'A tape around the middle of the shaft'],
    ['baseGirthMm', 'Base girth', 1, fmt, 'A tape around the base'],
    ['glansMm', 'Glans', 1, fmt, 'A ruler from the tip to the back edge of the corona'],
    ['glansGirthMm', 'Glans girth', 1, fmt, 'A tape around the glans, halfway to the corona'],
    ['tipRound', 'Tip', 0.05, (v) => (v < 0.25 ? 'pointed' : v < 0.5 ? 'round' : v < 0.75 ? 'full' : 'blunt'), 'Compare the outline with yours'],
    ['coronaMm', 'Corona', 0.5, short, 'How far the ridge stands out from the shaft\nA ruler across the ridge, less across the shaft, halved'],
    ['coronaSharp', 'Back edge', 0.05, (v) => (v < 0.3 ? 'soft' : v < 0.7 ? 'medium' : 'sharp'), 'How suddenly the corona drops off behind'],
    ['tuckMm', 'Tuck', 0.5, short, 'How far the shaft dips right behind the corona\nA ruler across the shaft, less across the dip, halved'],
    ['tuckLenMm', 'Tuck length', 1, short, 'A ruler from the corona to where the shaft is full'],
    ['skinMm', 'Skin', 0.1, short, 'How thick the skin on the shaft is\nPinch a fold and halve it'],
    ['skinLooseMm', 'Looseness', 1, (v) => (v ? short(v) : 'none'), 'How far the skin slides each way at the middle of the shaft\nMove it with a finger beside a ruler'],
    ['skinReachMm', 'Over the glans', 1, (v) => (v ? short(v) : 'none'), 'How far the skin covers the glans at rest\nA ruler from its front edge to the corona'],
    ['padMm', 'Base gives', 1, short, 'How far a firm press at the base goes in'],
  ];

  // ---- sensitivity: the zones' weights, then what counts as feel ----
  const BW = 300, BH = 84, WMAX = 2, BARS = DISPLAY.map((i) => ZONES[i]);
  const ZONE_TIP = { glans: 'The front of the glans, before the corona', corona: 'The ridge at the back edge of the glans', upper: 'The front half of the shaft', base: 'The back half of the shaft' };
  const FEEL_LABEL = { steady: 'pressure', rub: 'rubbing', catch: 'catching' };
  const bars = (keys, val, label, name, hot, max) => {
    const yOf = (w) => BH - 10 - (w / max) * (BH - 24), xs = keys.map((_, i) => 45 + (210 * i) / (keys.length - 1));
    return {
      lines: xs.flatMap((x, i) => [{ pts: [[x, yOf(0)], [x, yOf(max)]], kind: 'guide' }, { pts: [[x - 6, yOf(0)], [x - 6, yOf(val[keys[i]])], [x + 6, yOf(val[keys[i]])], [x + 6, yOf(0)]], color: hot(i) }]),
      handles: keys.map((z, i) => ({ key: z, label: `${name}: ${label[z]}${ZONE_TIP[z] ? `\n${ZONE_TIP[z]}` : ''}`, x: xs[i], y: yOf(val[z]), axis: 'y', shape: 'hpill', text: `${label[z]} ×${(+val[z]).toFixed(2)}`, value: +(+val[z]).toFixed(2), min: 0, max, step: 0.05, toValue: (_, y) => ((BH - 10 - y) / (BH - 24)) * max })),
    };
  };
  const zoneBars = $derived(bars(BARS, weights, ZONE_LABEL, 'Sensitivity weight', (i) => `var(--series-${REGIONS[i < 2 ? 0 : 1].color})`, WMAX)), feelBars = $derived(bars(FEEL, feel, FEEL_LABEL, 'What counts as feel', () => 'var(--tx-mut)', 1));

  const pct = (x) => `${Math.round(x * 100)} %`, HONEST = 'A model for comparing scripts and sleeves,\nnot a measurement of sensation';
  /** A stretch's cells: its average, per region [its average, its share, is it the larger], each zone's share; one word instead while there is nothing to say. */
  const cells = (t) => { if (!(t && t.solved > 0 && t.all > 0)) return null; const m = regionsOf(t.zoneMean), s = regionsOf(t.share), top = mostOf(t.sum); return { all: Math.round(t.mean * 100), reg: m.map((v, i) => [Math.round(v * 100), pct(s[i]), !top.even && top.i === i]), zones: DISPLAY.map((i) => pct(t.share[i])) }; };
  /** The one sentence: which region the script stimulates more. */
  const mostText = (t) => { const m = t && t.solved > 0 ? mostOf(t.sum) : null; return !m ? noCells(t) : m.even ? 'The glans and the shaft get about the same' : `The ${REGIONS[m.i].key} gets the most: ${pct(m.share)} of the script`; };
  const noCells = (t) => (!t || !(t.solved > 0) ? 'working it out…' : 'no contact');
  const part01 = (t) => t && t.solved > 0 && t.solved < 0.999;
  const totalsTip = $derived(`Average, then the glans and the shaft with their shares\nBelow: each zone's share\nPer zone: contact pressure, rubbing and catching from the solved wall\n100: the long closed sleeve at one full stroke a second\n${HONEST}`);
  const readings = (t) => (t && t.all > 0 ? `corona ${t.press[3].toFixed(0)} kPa, peak ${t.peak[3].toFixed(0)} · slip ${Math.round(t.slip[3])} mm/s · reached by ${pct(t.headStrokes)} of strokes` : '–');
  const MENU = 'playback#the-menu-of-the-stroker-view/', withHelp = (help, items) => items.map((i) => ({ ...i, help }));   // the entries' places in the guide (F1)
  const moreItems = $derived([
    { label: 'Import a sleeve from a picture…', help: MENU + 'import-a-sleeve-from-a-picture', icon: 'import', run: () => (importing = true) },
    { label: 'Compare with', help: MENU + 'compare-with', items: withHelp(MENU + 'compare-with', [{ label: 'Nothing', type: 'radio', checked: !cmp, run: () => S('stroker.compare', '') }, ...[...SLEEVES, ...imported].filter((s) => s.id !== sleeve.id).map((s) => ({ label: s.name, type: 'radio', checked: cmpId === s.id, run: () => S('stroker.compare', s.id) }))]) },
    { separator: true },
    { label: 'Collar near the base', help: MENU + 'collar-near-the-base', type: 'checkbox', checked: body.knot, run: () => S('stroker.body', { ...body, knot: !body.knot }) },
    { label: 'Case', help: MENU + 'case', type: 'checkbox', checked: caseOn, disabled: !sleeve.caseMm, run: () => S('stroker.case', !caseOn) },
    { label: 'Orientation', help: MENU + 'orientation', items: withHelp(MENU + 'orientation', [{ label: 'Upright', type: 'radio', checked: orient === 'up', run: () => S('stroker.orientation', 'up') }, { label: 'Lying', type: 'radio', checked: orient === 'side', run: () => S('stroker.orientation', 'side') }]) },
    { label: 'Units', help: MENU + 'stroker-units', items: withHelp(MENU + 'stroker-units', [{ label: 'cm', type: 'radio', checked: units === 'cm', run: () => S('stroker.units', 'cm') }, { label: 'in', type: 'radio', checked: units === 'in', run: () => S('stroker.units', 'in') }]) },
    { separator: true },
    { label: 'Reset my size', help: MENU + 'reset-my-size', icon: 'refresh', run: () => S('stroker.body', null) },
    { label: 'Reset the stroke window', help: MENU + 'reset-the-stroke-window', icon: 'refresh', run: () => S('stroker.rig', null) },
  ]);
  let more = $state(false), moreAnchor = $state(null), barW = $state(0);
</script>

<div class="sk kit-root" bind:this={root}>
  <div class="bar" bind:clientWidth={barW}>
    {@render modeSwitch?.(barW > 0 && barW < 360)}
    <span class="tp" {@attach tooltip(`${sleeve.name}: ${fmt(sleeve.lengthMm)} long, ${sleeve.open ? 'open' : 'closed'} end${sleeve.tip ? `. ${sleeve.tip}` : ''}`)}>
      <Select size="sm" label="Sleeve" options={sleeveOptions} value={sleeve.id} onchange={pickSleeve} />
    </span>
    <span class="grow"></span>
    <IconButton size="sm" icon="more" label="Import or compare a sleeve, collar, units, resets" aria-haspopup="menu" onclick={(e) => { moreAnchor = e.currentTarget; more = !more; }} />
    <Menu bind:open={more} anchor={moreAnchor} placement="bottom-end" items={moreItems} label="Stroker" />
  </div>
  <div class="stage" class:pin bind:this={stage} onpointerleave={() => (over = false)} role="presentation" {@attach sized} {@attach onScreen} {@attach pins}>
    {#if !glFailed}<canvas class="gl" class:off={cut2d} bind:this={glc} aria-hidden="true"></canvas>{/if}
    <canvas bind:this={cv} data-hover={hover || undefined} {@attach wheel} aria-label="Stroker view: {sleeve.name} on a {fmt(body.lengthMm)} rod"
      onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} ondblclick={frameAll} onpointerenter={() => (over = true)} onpointerleave={(e) => { over = !!stage?.contains(e.relatedTarget); if (!drag) hover = null; }}
      {@attach tooltip('Drag the tip, side or corona to size the rod\nDrag the rail markers: pos 0 and pos 100\nDrag empty space to orbit, Shift to pan\nOrange to red: more contact pressure')}></canvas>
    {#if !glFailed}<div class="views" class:quiet={ch < 280 && !over}><SegmentedControl size="sm" label="View" options={VIEWS} value={viewName} onchange={setView} /></div>{/if}
    {#if importing}<ToyImport {app} onsave={saveImported} oncancel={() => (importing = false)} />{/if}
  </div>
  <Section title="Stimulation" class="ros" open={get('stroker.readouts', true) !== false} onchange={(o) => S('stroker.readouts', o)}>
    <div class="evs" {@attach stripSized} {@attach tooltip(`The glans stacked on the shaft\n${HONEST}`)}><canvas bind:this={strip} style:height="48px" aria-label="Stimulation over the 10 s around the playhead"></canvas></div>
    <div class="ro">
      <div class="line most" class:some={part01(tAll)} {@attach tooltip(`Over the whole script\n${HONEST}`)}>{mostText(tAll)}</div>
      <div class="line tot head"><span class="k"></span><span>all</span>{#each REGIONS as r (r.key)}<span class="reg" style:color="var(--series-{r.color})" style:border-color="var(--series-{r.color})">{r.label}</span>{/each}</div>
      <div class="line tot parts"><span class="k"></span><span></span>{#each DISPLAY as i (i)}<span {@attach tooltip(ZONE_TIP[ZONES[i]])}>{ZONE_LABEL[ZONES[i]]}</span>{/each}</div>
      <div class="rowp now" {@attach tooltip(`Now, the glans and the shaft, then each zone\n${HONEST}`)}>
        <div class="line tot">
          <span class="k">now</span><span class="k-num">{Math.round(ro.zone.reduce((a, b) => a + b, 0) * 100)}</span>
          {#each regionsOf(ro.zone) as v, i (i)}
            <span class="db reg"><span class="dt"><span class="df" style:background="var(--series-{REGIONS[i].color})" style:width="{Math.round(Math.min(1, v / 2) * 100)}%"></span></span><span class="dv k-num">{Math.round(v * 100)}</span></span>
          {/each}
        </div>
        <div class="line tot parts"><span class="k"></span><span></span>{#each DISPLAY as i (i)}<span class="k-num">{Math.round(ro.zone[i] * 100)}</span>{/each}</div>
      </div>
      {#snippet row(name, has, t)}{@const c = has ? cells(t) : null}
        <div class="line tot"><span class="k">{name}</span>{#if c}<span class="k-num">{c.all}</span>{#each c.reg as [v, s, top], i (i)}<span class="reg k-num" class:top>{v} · {s}</span>{/each}{:else}<span class="none">{has ? noCells(t) : '–'}</span>{/if}</div>
        <div class="line tot parts"><span class="k"></span><span></span>{#each DISPLAY as z, i (z)}<span class="k-num">{c ? c.zones[i] : ''}</span>{/each}</div>
      {/snippet}
      {#each [['view', tView, oView], [part?.[0]?.toLowerCase() || 'shot', tPart, oPart], ['script', tAll, oAll]] as [name, t, o] (name === 'view' ? 0 : name === 'script' ? 2 : 1)}
        {@const has = name === 'view' || name === 'script' || part}
        <div class="rowp" class:some={has && part01(t)} {@attach tooltip(`${has && part01(t) ? `${pct(t.solved)} solved so far\n` : ''}${totalsTip}`)}>{@render row(name, has, t)}</div>
        {#if cmp}<div class="rowp cmp" class:some={has && part01(o)} {@attach tooltip(`The same stretch on the ${cmp.sleeve.name}\n${HONEST}`)}>{@render row('', has, o)}</div>{/if}
      {/each}
      {#if cmp}<div class="line nm">Dim rows: {cmp.sleeve.name}</div>{/if}
      <div class="line read" {@attach tooltip('The corona over the visible range\nPressure: mean and peak\nSlip: speed while touched\nReached by: strokes that touch the glans')}><span class="k">read</span><span>{readings(tView)}</span></div>
      <div class="rim" {@attach tooltip(`The corona against stroke speed on this sleeve\nThe dot: the script around the playhead\n${HONEST}`)}><span class="k">corona</span><span class="rc" {@attach rimSized}><canvas bind:this={rimCv} style:height="40px" aria-label="The corona's stimulation against stroke speed, now {rimNow}"></canvas></span></div>
      {#if missed}
        <div class="line miss"><span class="k">note</span> {missed.share > 0 ? `Only ${pct(missed.share)} of strokes reach` : 'The script never reaches'} the {ZONE_LABEL[missed.zone]}
          <Button size="sm" onclick={applyFix} tip="Moves this marker of the stroke window">{missed.byMm > 0 ? 'Raise' : 'Lower'} pos {missed.key === 'up' ? 100 : 0} by {fmt(Math.abs(missed.byMm))}</Button></div>
      {/if}
    </div>
  </Section>
  <Section title="Shape" open={false} data-testid="stroker-shape">
    <div class="ed">
      <CurveEditor W={PW} H={PH} height={150} lines={shapeModel.lines} handles={shapeModel.handles} label="Outline of the glans, the corona and the tuck, the tip at the left"
        onpreview={setBody} oncommit={saveBody} oncancel={() => dset('body', null)} />
      <div class="tune">
        {#each ROWS as [key, name, step, format, how] (key)}
          {@const [min, max] = bodyLimits(body)(key)}
          <span class="tl" {@attach tooltip(how)}>{name}</span>
          <Slider size="sm" full label={name} min={Math.ceil(min / step) * step} max={Math.floor(max / step) * step} {step} value={body[key]} default={BODY_DEFAULT[key]} showValue {format} onchange={(v) => setBody(key, v)} oncommit={(v) => { setBody(key, v); saveBody(); }} />
        {/each}
      </div>
      <div class="acts"><Button size="sm" icon="refresh" onclick={() => S('stroker.body', null)} disabled={!get('stroker.body', null)} tip="All sizes back to the defaults">Reset shape</Button></div>
      <p class="k-hint">Your sizes stay on this PC. They are never put in a project, an export or a report.</p>
    </div>
  </Section>
  <Section title="Sleeve" open={false} data-testid="stroker-sleeve">
    <div class="ed">
      <CurveEditor W={SW} H={SH} height={130} lines={sleeveModel.lines} handles={sleeveModel.handles} label="Sleeve channel: radius along its length (entrance at the left); the dotted line is the rod, its end first"
        onpreview={sleevePreview} oncommit={() => saveSleeve()} oncancel={() => dset('sleeve', null)} />
      <div class="tune">
        <span class="tl" {@attach tooltip('Firm silicone to very soft gel')}>Softness</span>
        <Slider size="sm" full label="Softness" min={0} max={1} step={0.05} value={sleeve.soft} showValue format={(v) => (v < 0.2 ? 'firm' : v < 0.45 ? 'medium' : v < 0.75 ? 'soft' : 'squishy')}
          onchange={(v) => dset('sleeve', { ...sleeve, soft: v })} oncommit={(v) => saveSleeve({ soft: v })} />
        <span class="tl" {@attach tooltip('How long the wall takes to spring back')}>Recovery</span>
        <Prop {app} key="stroker.recovery" slider full label="Recovery" value={now.tau} onpreview={(v) => dset('tau', v)} oncommit={() => dset('tau', null)} />
        <span class="tl" {@attach tooltip('Dry sticks and drags, slick slides')}>Lubrication</span>
        <Prop {app} key="stroker.lube" slider full label="Lubrication" value={now.lube} format={(v) => (v < 0.2 ? 'dry' : v < 0.6 ? 'some' : 'slick')} onpreview={(v) => dset('lube', v)} oncommit={() => dset('lube', null)} />
        <span class="tl" {@attach tooltip(sleeve.caseMm ? 'The hand squeezes the case, not the wall' : 'How hard the hand squeezes the wall')}>Grip</span>
        <Prop {app} key="stroker.grip" slider full label="Grip" value={grip} disabled={!!sleeve.caseMm} format={(v) => (v < 0.05 ? 'none' : v < 0.5 ? 'light' : 'firm')} onpreview={(v) => dset('grip', v)} oncommit={() => dset('grip', null)} />
        <span class="tl" {@attach tooltip('Height of the ridges in the channel')}>Ridges</span>
        <Slider size="sm" full label="Ridges" min={0} max={RIDGE_LIMITS.ridgeMm[1]} step={0.25} value={sleeve.ridgeMm} showValue format={(v) => (v ? `${v} mm` : 'none')} onchange={(v) => dset('sleeve', { ...sleeve, ridgeMm: v })} oncommit={(v) => saveSleeve({ ridgeMm: v })} />
        <span class="tl" {@attach tooltip('Distance from one ridge to the next')}>Spacing</span>
        <Slider size="sm" full label="Ridge spacing" min={RIDGE_LIMITS.ridgeEvery[0]} max={RIDGE_LIMITS.ridgeEvery[1]} step={1} value={sleeve.ridgeEvery} disabled={!(sleeve.ridgeMm > 0)} showValue format={(v) => `${v} mm`} onchange={(v) => dset('sleeve', { ...sleeve, ridgeEvery: v })} oncommit={(v) => saveSleeve({ ridgeEvery: v })} />
        <span class="tl" {@attach tooltip('Closed: stops the rod and traps air\nOpen: the rod passes through')}>Far end</span>
        <SegmentedControl size="sm" full label="Far end" options={[{ value: 'closed', label: 'Closed' }, { value: 'open', label: 'Open' }]} value={sleeve.open ? 'open' : 'closed'} onchange={(v) => saveSleeve({ open: v === 'open' })} />
        <span class="tl" {@attach tooltip('How fast air leaves a closed end\nTight: it cushions and sucks')}>Air vent</span>
        <Prop {app} key="stroker.vent" slider full label="Air vent" value={now.vent} disabled={sleeve.open} format={(v) => (v < 0.1 ? 'tight' : v < 0.6 ? 'some' : 'open')} onpreview={(v) => dset('vent', v)} oncommit={() => dset('vent', null)} />
      </div>
      <div class="acts"><Button size="sm" icon="refresh" onclick={resetSleeve} disabled={!edits[sleeve.id]} tip="This sleeve back to its preset (or as imported)">Reset sleeve</Button></div>
    </div>
  </Section>
  <Section title="Look" open={false} data-testid="stroker-look">
    <div class="ed">
      <div class="tune">
        <span class="tl">Sleeve</span>
        <ColorSwatch inline size="sm" columns={TINT_SW.length} label="Sleeve tint" palette={TINT_SW} value={tint} onchange={(k) => S('stroker.sleeveTint', k)} />
        <span class="tl" {@attach tooltip('Draws the wall’s drag larger than it is\nThe numbers stay the same')}>Drag shown</span>
        <Prop {app} key="stroker.gain" slider full label="Drag shown" value={gain} format={(v) => `×${(+v).toFixed(1)}`} onpreview={(v) => dset('gain', v)} oncommit={() => dset('gain', null)} />
        <span class="tl" {@attach tooltip('How finely the wall is solved\nAuto: coarser on a slow PC')}>Detail</span>
        <Prop {app} key="stroker.detail" full label="Detail" value={get('stroker.detail', 'auto')} />
      </div>
    </div>
  </Section>
  <Section title="Sensitivity" open={false} data-testid="stroker-sense">
    <div class="ed">
      <CurveEditor W={BW} H={BH} height={96} lines={zoneBars.lines} handles={zoneBars.handles} label="Zone sensitivity weights: drag each bar"
        onpreview={(key, v) => dset('weights', { ...weights, [key]: v })} oncommit={() => { if (draft.weights) S('stroker.weights', draft.weights); dset('weights', null); }} oncancel={() => dset('weights', null)} />
      <CurveEditor W={BW} H={BH} height={96} lines={feelBars.lines} handles={feelBars.handles} label="What counts as feel: held pressure, rubbing, catching; drag each bar"
        onpreview={(key, v) => dset('feel', { ...feel, [key]: v })} oncommit={() => { if (draft.feel) S('stroker.feel', draft.feel); dset('feel', null); }} oncancel={() => dset('feel', null)} />
      <p class="k-hint">Top: how much each zone counts. Below: how much held pressure, rubbing (pressure and slip) and catching (the wall and its ridges snapping past) count. {HONEST.replace('\n', ' ')}.</p>
    </div>
  </Section>
</div>

<style>
  .sk { display: flex; flex-direction: column; min-height: 100%; }
  .bar { flex: none; display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); flex-wrap: nowrap; min-width: 0; overflow: hidden; }
  .bar > :global(*) { flex: none; }
  .bar > .tp { flex: 0 1 auto; min-width: 48px; display: flex; }
  .bar > .tp > :global(*) { min-width: 0; max-width: 100%; }
  .grow { flex: 1; }
  .stage { flex: 1; min-height: 160px; position: relative; }
  .stage.pin { position: sticky; top: 0; z-index: 2; background: var(--bg); }
  .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
  .stage canvas.gl { pointer-events: none; }
  .stage canvas.gl.off { visibility: hidden; }
  .views { position: absolute; top: var(--space-2); left: var(--space-2); right: var(--space-2); display: flex; pointer-events: none; min-width: 0; }
  .views.quiet:not(:focus-within) { opacity: 0; }   /* a small dock: the drawing alone until the pointer is over it */
  .views > :global(*) { pointer-events: auto; min-width: 0; background: var(--bg); }
  .stage canvas[data-hover='tip'], .stage canvas[data-hover='glans'], .stage canvas[data-hover='down'], .stage canvas[data-hover='up'] { cursor: ew-resize; }
  .stage canvas[data-hover='girth'] { cursor: ns-resize; }
  :global(.sk .ros) { flex: none; border-top: var(--bw) solid var(--line-1); }
  .evs canvas { display: block; width: 100%; }
  .ro { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-2) var(--space-3) var(--space-3); font-size: var(--fs-2); font-variant-numeric: tabular-nums; }
  .k { color: var(--tx-mut); font-size: var(--fs-1); text-transform: uppercase; letter-spacing: var(--caps-track); display: inline-block; min-width: 7ch; }
  .db { min-width: 0; display: flex; align-items: center; gap: var(--space-1); }
  .dv { font-size: var(--fs-1); color: var(--tx-val); min-width: 3ch; text-align: right; }
  .dt { flex: 1 1 0; min-width: 0; height: 6px; border-radius: var(--radius-pill); background: var(--line-2); position: relative; overflow: hidden; }
  .df { position: absolute; left: 0; top: 0; bottom: 0; border-radius: var(--radius-pill); }
  .line { color: var(--tx); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; line-height: 1.35; }
  /* the averages as a table: a region over its two zones, the label's width the rows above and below have */
  .tot { display: grid; grid-template-columns: 7ch 4ch repeat(4, minmax(0, 1fr)); gap: 0 var(--space-2); align-items: baseline; }
  .tot > .reg { grid-column: span 2; }
  .tot > .reg.k-num { color: var(--tx-mut); --num-wght: 400; }
  .tot > .reg.top { color: var(--tx-hi); --num-wght: 650; }   /* the larger of the two */
  .head > .reg { border-bottom: var(--bw) solid; }
  .tot.parts { color: var(--tx-mut); font-size: var(--fs-1); min-height: 1.35em; }
  .rowp.cmp, .rowp.cmp .tot > .reg.top { color: var(--tx-mut); }
  .rowp.cmp { opacity: .7; }
  .line.most { color: var(--tx-hi); }
  .tot > :not(.k):not(.none) { text-align: center; overflow: hidden; }
  .tot > .none { grid-column: 2 / -1; color: var(--tx-mut); }
  .line.nm { color: var(--tx-mut); font-size: var(--fs-1); padding-left: calc(7ch + var(--space-3)); }
  .tot.head { color: var(--tx-mut); font-size: var(--fs-1); }
  .some { opacity: .6; }
  .ro { container-type: inline-size; }
  .read { display: grid; grid-template-columns: 7ch 1fr; gap: var(--space-3); align-items: baseline; }
  @container (max-width: 420px) { .read { white-space: normal; min-height: 2.7em; align-items: start; } }
  .line.miss { display: flex; align-items: center; gap: var(--space-2); color: var(--tx-val); }
  .rim { display: flex; align-items: center; gap: var(--space-2); }
  .rc { flex: 1; min-width: 60px; }
  .rc canvas { display: block; width: 100%; }
  .ed { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2) var(--space-3) var(--space-3); }
  .tune { display: grid; grid-template-columns: auto 1fr; gap: var(--space-2) var(--space-4); align-items: center; }
  .tune :global(output.kit-slider-value) { min-width: 8ch; }   /* the tracks end in one line */
  .tl { font-size: var(--fs-2); color: var(--tx-mut); white-space: nowrap; }
  .acts { display: flex; }
  .k-hint { margin: 0; }
</style>
