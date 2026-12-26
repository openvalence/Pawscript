<script>
  // The image-labeling workspace (paw-714j): a full-window page over the shell while it is on (the project underneath is
  // not touched: its video, document and history stay as they were). The picture is shown where the video normally is
  // and the Groups tool (GroupsOverlay.svelte, unchanged brush / part picker / snap / keys) paints on it through a
  // frame-source facade (workspace.svelte.js); under it a thin strip of thumbnails (only a window around the current image
  // is mounted: a folder of 3,500 files costs nothing), a header with the counter and the walk-through buttons.
  import { untrack } from 'svelte';
  import GroupsOverlay from '../tracking/GroupsOverlay.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Spinner from '../../ui/kit/Spinner.svelte';
  import ProgressBar from '../../ui/kit/ProgressBar.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { helpAt } from '../help/at.js';
  import { cmd } from '../../app/cmd.js';
  import { viewMatrix, toNorm, fromNorm, zoomAround, panView, DEFAULT_VIEW } from '../video/view.js';
  import { windowOf, agreementText } from './labels.js';
  import { slotText, scanRunning, scanText, SORT_AHEAD } from './duos.js';
  import { heatText, LAYERS, shownLayers, layerChips, MINI_W, tagColors, heatAt, heatLayers, gridFor, miniGridFor, heatChips } from './heat.js';
  import { offPaint, paintView, newest } from './chainworker.js';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import MaskPanel from './MaskPanel.svelte';
  import MaskTests from './MaskTests.svelte';
  import MaskCompare from './MaskCompare.svelte';
  import MaskMarks from './MaskMarks.svelte';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import ScratchView from './ScratchView.svelte';
  import VideoPick from './VideoPick.svelte';
  import ToggleButton from '../../ui/kit/ToggleButton.svelte';
  import WindowFrame from '../../ui/kit/WindowFrame.svelte';
  import Splitter from '../../ui/kit/Splitter.svelte';
  import { dockLayout } from '../../ui/kit/dockwin.js';
  import { maskOf } from '../tracking/groups.js';
  import { MOUSE_NAV } from './commands.js';
  import { labelingFor } from './workspace.svelte.js';
  import { partLabel, splitName, youngNote, partWord } from '../tracking/groups.js';
  import { groupColor, groupPaint, paint } from '../tracking/colors.js';
  import Chip from '../../ui/kit/Chip.svelte';
  import { usedParts, groupsFor } from '../tracking/groups.svelte.js';
  import DatasetPicker from './DatasetPicker.svelte';
  import { absentForAll, paletteOf, eyeStep, isCharacter } from '../tracking/cards.js';
  import CharacterCards from '../tracking/CharacterCards.svelte';
  import { releaseFocus } from '../tracking/cards.js';
  import { rosterOf } from '../tracking/groups.js';
  import { whoColor } from '../tracking/colors.js';
  import { scoreLine, scoreChange, scoreTip, weakestLine, featuresLine, overviewLine, crossLine, namerLine, namerTip } from '../tracking/seed-score.js';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const ws = labelingFor(app), p = ws.player, fa = ws.app;

  let stage = $state(), picCv = $state(), canvas = $state(), lumCv = $state(), heatCv = $state();
  let cw = $state(0), ch = $state(0), dpr = $state(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  $effect(() => { ws.stage = stage || null; });

  const vw = $derived(p.vw), vh = $derived(p.vh);
  const M = $derived(viewMatrix(p.view, cw, ch, vw, vh, dpr));
  // the mask chain: the node canvas takes the view, the picture is a window over it (floating or docked to a side; kit dockwin.js)
  let viewEl = $state(), VW = $state(0), VH = $state(0), snapTo = $state(null);
  const lay = $derived(dockLayout(ws.maskWin, VW, VH));
  const rect = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  // the window's chips: the head's parts on this picture by score; a click shows that part's chain
  const maskChips = $derived(ws.maskOn && ws.heat && ws.heat.key === ws.current?.key ? heatChips({ parts: ws.heat.parts }) : []);
  const winTitle = $derived(`${ws.masks.part ? partWord(ws.masks.part) + ' · ' : ''}${ws.maskScratch ? `scratch ${Math.min(ws.maskTests.scratchAt, ws.maskTests.scratch.length - 1) + 1} / ${ws.maskTests.scratch.length}${ws.maskTests.current ? ' · ' + ws.maskTests.nameOf(ws.maskTests.current) : ''}` : `${ws.index + 1} / ${ws.images.length}`}`);
  let scratchRead = $state('');
  const crisp = $derived(M.s * dpr >= 0.999);
  const picStyle = $derived(`width:${vw}px;height:${vh}px;transform:matrix(${M.a},${M.b},${M.c},${M.d},${M.e},${M.f})`);
  // the picture: the decoded bitmap on a canvas of its own pixels (the same bitmap serves the edge snap)
  $effect(() => {
    const cv = picCv, b = p.bmp;
    if (!cv || !b) return;
    cv.width = b.width; cv.height = b.height;
    cv.getContext('2d').drawImage(b, 0, 0);
  });

  // ---- overlay painting (as VideoPane: the drawers' reads are tracked here) ----
  const env = { app: null, w: 0, h: 0, dpr: 1, vw: 0, vh: 0, scale: 1, timeMs: 0, frame: 0, playing: false, map: null, unmap: null };
  $effect(() => {
    if (!canvas) return;
    const d = dpr, w = cw, h = ch, m = M, W = vw, H = vh, drawers = p.overlays.drawers;
    p.overlays.version; p.view;
    const bw = Math.round(w * d), bh = Math.round(h * d);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!W || !H) return;
    Object.assign(env, { app: fa, w, h, dpr: d, vw: W, vh: H, scale: m.s, timeMs: 0, frame: 0, playing: false,
      map: (nx, ny) => fromNorm(m, W, H, nx, ny), unmap: (x, y) => toNorm(m, W, H, x, y) });
    for (const dr of drawers) { try { ctx.save(); dr.draw(ctx, env); } catch (e) { console.error('[label overlay]', dr.id, e); } finally { ctx.restore(); } }
    // the painter's luminance-shift cells (GroupsOverlay LUM_*): on their own layer, blended `difference` with the picture under it
    const lc = lumCv;
    if (!lc) return;
    if (lc.width !== bw || lc.height !== bh) { lc.width = bw; lc.height = bh; }
    const lx = lc.getContext('2d');
    lx.setTransform(d, 0, 0, d, 0, 0); lx.clearRect(0, 0, w, h); lx.imageSmoothingEnabled = false;
    for (const c of ws.G.lum || []) lx.drawImage(c.cv, c.x, c.y, c.w, c.h);
  });
  // the live heat: the models' answer for this picture as one tinted layer on the picture's own transform (real output only)
  const HOLE_TINT = 'var(--series-pink)';    // coverage: body the head finds with no paint on it
  const hexRgb = (c) => { const h = /^#?([0-9a-f]{6})$/i.exec(String(c))?.[1]; return h ? [16, 8, 0].map((s) => (parseInt(h, 16) >> s) & 255) : [255, 255, 255]; };
  // a layer is drawn on its own small grid, one cell per dither cell of the painted regions (fit zoom), scaled up unsmoothed
  const dCell = $derived(app.settings?.get?.('tracking.groups.ditherCell') ?? 4), fit = $derived(vw && vh && cw && ch ? viewMatrix(DEFAULT_VIEW, cw, ch, vw, vh, dpr).s : 1);
  const grid = $derived(vw && vh ? gridFor(vw, vh, fit, dCell) : null), miniGrid = $derived(vw && vh ? miniGridFor(vw, vh, fit, dCell) : null);
  const heatNow = $derived(ws.layersOn && ws.heat && ws.heat.key === ws.current?.key ? ws.heat : null);
  // the layers' input: the models' one answer for this picture and the painted groups (coverage re-renders when a stroke lands)
  const tagHue = $derived(tagColors(Object.keys(heatNow?.tags || {})));
  const layerInput = $derived.by(() => {
    const size = ws.G.size;
    const painted = ws.layersOn && ws.ready ? ws.parts.map((g) => ({ ...maskOf(g, size), rgb: hexRgb(groupPaint(g.name)) })) : [];
    return { heat: heatNow, solo: ws.heatSolo, painted, holeRgb: hexRgb(paint(HOLE_TINT)), absent: absentForAll(ws.G.roster, ws.G.rosterStore.cards, ws.G.painted), small: ws.layersOn ? small : null, palettes: ws.layersOn ? palSame : [], bg: ws.layersOn ? bgSame : null, grid, rgbOf: (l) => (l.kind === 'tag' ? hexRgb(tagHue[l.name]) : hexRgb(groupPaint('c1_' + l.name))) };
  });
  // the Color layer's input: the picture small (at most 240 wide) and each character's palette (the owner's swatches, else the guesses)
  const small = $derived.by(() => {
    const px = ws.pixels;
    if (!px) return null;
    const k = Math.max(1, Math.ceil(px.w / 240)), w = Math.floor(px.w / k), h = Math.floor(px.h / k), data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * k * px.w + x * k) * 4; data.set(px.data.subarray(i, i + 4), (y * w + x) * 4); }
    return { w, h, data };
  });
  const palettes = $derived(rosterOf(ws.parts, ws.pic?.added || []).filter(isCharacter).map((w) => ({ rgb: hexRgb(paint(whoColor(w))), slots: paletteOf(ws.pic?.card(w), ws.guessesNow[w]) })));
  // a layer's pixels once per input (the picture and the strip share them); the Color layer only when the picture or a palette changed
  // a changed palette reaches the Color layer on the next task: the guesses that changed it and the layer never share one task
  // the background (ws.background: learned once painting rested) reaches it the same way
  let palKey = '', palTimer = 0, palSame = $state.raw([]), bgSame = $state.raw(null);
  $effect(() => { const pv = palettes, bv = ws.background, k = JSON.stringify([pv, bv]); if (k === palKey) return; palKey = k; clearTimeout(palTimer); palTimer = setTimeout(() => { palSame = pv; bgSame = bv; }, 0); });
  $effect(() => { const bv = ws.background; untrack(() => ws.noteBackground(bv)); });   // the dataset's background summary
  const READS = { color: (x) => [x.small, x.palettes, x.bg, x.grid] }, layerMemo = new Map();
  const layerPx = (l, x) => { const key = l.id + (x.mini ? ':m' : ''), r = READS[l.id]?.(x) || [x], c = layerMemo.get(key); if (c && c.r.every((v, i) => v === r[i])) return c.px; const px = l.pixels(x); layerMemo.set(key, { r, px }); return px; };
  const miniInput = $derived({ ...layerInput, grid: miniGrid, mini: true });
  const strip = shownLayers(LAYERS);
  const pixelsOf = (id) => { const l = strip.find((x) => x.id === id); return l ? layerPx(l, layerInput) : null; };
  const chips = $derived(ws.layer ? layerChips(ws.layer, heatNow) : []);
  // hover solo: the chip's own pixels, once per layer input and chip (idle-filled below), so a hover only switches which canvas content is drawn
  const soloMemo = { inp: null, m: new Map() };
  const soloPx = (id) => {
    if (soloMemo.inp !== layerInput) { soloMemo.inp = layerInput; soloMemo.m.clear(); }
    if (!soloMemo.m.has(id)) soloMemo.m.set(id, strip.find((x) => x.id === ws.layer)?.pixels({ ...layerInput, solo: id }) ?? null);
    return soloMemo.m.get(id);
  };
  // the mask chain's output on the picture in its part's color while the panel is open, in the view's layers (heat.js normView)
  // the shown map: the previewed node's, else the chain's Mask; nothing while the peek key is held
  let bare = $state(false), overPic = false, hoverMap = $state(''), invCv = $state();
  const shownMap = $derived(ws.maskOn ? ws.masks.shownMap : null);
  const inner = $derived(ws.maskOn ? ws.masks.shownInner : null);
  let maskPx = $state.raw(null);
  const showPx = newest((px) => { maskPx = px; });
  $effect(() => {
    if (!shownMap || !grid || bare) return showPx(null);
    showPx(paintView(shownMap, ws.maskView, hexRgb(groupPaint('c1_' + ws.masks.part)), { occluded: ws.masks.probe ? null : ws.masks.output?.occluded, check: ws.masks.checkOn && !ws.masks.probe ? ws.masks.check : null,
      section: inner && { map: inner.map, rgb: hexRgb(groupPaint('c1_' + inner.part)) }, grid }));
  });
  const showInv = newest((px) => put(invCv, px));
  $effect(() => { void invCv; showInv(ws.maskView.invert && shownMap && !bare ? offPaint('invert', shownMap) : null); });
  // the view's toggles in the window's bar; a base or fill toggled off goes back to the picture / no fill
  const VIEW_TOGGLES = [
    { key: 'fill', on: 'overlay', off: 'none', icon: 'layers', label: 'Overlay', tip: 'Tint inside the region' },
    { key: 'fill', on: 'dither', off: 'none', icon: 'dot', label: 'Dither', tip: 'Dithered fill, solid edge cells' },
    { key: 'edge', on: true, off: false, icon: 'stroke', label: 'Edge', tip: 'Two-tone outline, reads on any picture' },
    { key: 'ants', on: true, off: false, icon: 'lasso', label: 'Marching ants', tip: 'Animated dashed outline' },
    { key: 'invert', on: true, off: false, icon: 'contrast', label: 'Invert', tip: 'Picture colors inverted inside the region' },
    { key: 'dim', on: true, off: false, icon: 'moon', label: 'Dim outside', tip: 'Only the region shows of the picture' },
    { key: 'base', on: 'mask', off: 'picture', icon: 'roi', label: 'Map alone', tip: 'The map in black and white, no picture' },
    { key: 'base', on: 'heat', off: 'picture', icon: 'heatmap', label: 'Heat', tip: 'The map as a color gradient, no picture' },
  ];
  $effect(() => {
    if (!ws.maskOn) return;
    const field = (t) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], [role=combobox], [role=listbox]');
    const key = (e) => {
      if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || field(e.target)) return;
      if (e.type === 'keyup') { if (bare) { bare = false; e.preventDefault(); } return; }
      if (!overPic) return;   // over the node canvas Space is the canvas's (drag to pan)
      e.preventDefault(); e.stopImmediatePropagation(); bare = true;
    };
    window.addEventListener('keydown', key, true); window.addEventListener('keyup', key, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('keyup', key, true); bare = false; };
  });
  function mapReadout(e) {
    const m = shownMap;
    if (!m) { hoverMap = ''; return; }
    const q = pt(e), cx = Math.floor(q.rx * m.w), cy = Math.floor(q.ry * m.h);
    hoverMap = cx >= 0 && cy >= 0 && cx < m.w && cy < m.h ? `cell ${cx}, ${cy} · ${m.v[cy * m.w + cx].toFixed(3)}` : '';
  }
  const onPic = $derived.by(() => {
    if (ws.maskOn) return maskPx;
    if (!ws.layersOn || !ws.layer) return null;
    return ws.hoverSolo && chips.some((c) => c.id === ws.hoverSolo) ? soloPx(ws.hoverSolo) : pixelsOf(ws.layer);
  }), heatShown = $derived(onPic);
  $effect(() => {
    const ids = chips.map((c) => c.id), inp = layerInput;
    if (!ws.layersOn || !ids.length) return;
    const t = setTimeout(() => { if (inp === layerInput) for (const id of ids) soloPx(id); }, 250);
    return () => clearTimeout(t);
  });
  // a vertical wheel scrolls a strip sideways
  const hwheel = (n) => {
    const f = (e) => { if (n.scrollWidth <= n.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; n.scrollLeft += e.deltaY; e.preventDefault(); };
    n.addEventListener('wheel', f, { passive: false });
    return () => n.removeEventListener('wheel', f);
  };
  const put = (cv, px) => { if (!cv) return; if (!px) { cv.width = 1; cv.height = 1; cv.getContext('2d').clearRect(0, 0, 1, 1); return; } cv.width = px.w; cv.height = px.h; cv.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0); };
  $effect(() => put(heatCv, onPic));
  // the strip's cells: the picture at MINI_W with its layer on top
  const minis = {}, drawn = {};
  let base = null;   // the picture at MINI_W, drawn once per picture
  const miniBase = (b, H) => { if (base?.b !== b || base.H !== H) { const c = document.createElement('canvas'); c.width = MINI_W; c.height = H; if (b) c.getContext('2d').drawImage(b, 0, 0, MINI_W, H); base = { b, H, c }; } return base.c; };
  const miniH = $derived(vw && vh ? Math.round((MINI_W * vh) / vw) : Math.round(MINI_W * 0.66));
  $effect(() => {
    const b = p.bmp, inp = miniInput, H = miniH;
    if (!ws.layersOn) return;
    for (const l of strip) {
      const cv = minis[l.id];
      if (!cv) continue;
      const bc = miniBase(b, H), px = layerPx(l, inp), was = drawn[l.id];
      if (was?.cv === cv && was.bc === bc && was.px === px) continue;   // unchanged: not redrawn
      drawn[l.id] = { cv, bc, px };
      cv.width = MINI_W; cv.height = H;
      const g = cv.getContext('2d');
      g.drawImage(bc, 0, 0);
      if (!px) continue;
      const t = document.createElement('canvas'); t.width = px.w; t.height = px.h; t.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
      g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, MINI_W, H);
    }
  });
  const slotSpin = $derived(ws.layersOn && ws.heatBusy);
  const coverNote = $derived(ws.layersOn && ws.layer === 'cover' && heatNow && !Object.keys(heatNow.parts || {}).length ? 'coverage: painted only, no head' : '');
  // the mouse's back / forward buttons: the previous / next picture (the arrow keys' commands); the webview's history never moves
  $effect(() => {
    if (!ws.on) return;
    const nav = (e) => { const id = MOUSE_NAV[e.button]; if (!id) return; e.preventDefault(); e.stopPropagation(); if (e.type === 'mouseup') app.commands.run(id); };
    window.addEventListener('mousedown', nav, true); window.addEventListener('mouseup', nav, true);
    return () => { window.removeEventListener('mousedown', nav, true); window.removeEventListener('mouseup', nav, true); };
  });

  // ---- pointer: the Groups tool paints; the middle button pans; Ctrl + wheel zooms; double-click toggles fit / 100 % ----
  const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pt = (e) => { const [x, y] = local(e), [rx, ry] = toNorm(M, vw, vh, x, y); return { x, y, rx, ry, nx: Math.min(1, Math.max(0, rx)), ny: Math.min(1, Math.max(0, ry)) }; };
  let drag = null;
  function down(e) {
    if (e.target !== canvas || !ws.ready) return;
    releaseFocus(document);   // a click on the picture takes the keyboard back from any card control
    if (ws.readOnly && e.button === 0) { ws.viewOnly(); return; }   // an older taxonomy's set: view-only (the status slot says so too)
    const tool = p.overlays.activeTool;
    if (ws.maskOn && e.button === 0) { const [x, y] = local(e); drag = { kind: 'pan', x, y }; canvas.setPointerCapture(e.pointerId); e.preventDefault(); return; }   // the picture window views: a drag pans, nothing paints
    if (e.button === 0 && tool?.down?.(pt(e), e)) { drag = { kind: 'tool' }; canvas.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    if (e.button === 1) { const [x, y] = local(e); drag = { kind: 'pan', x, y }; canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
  }
  // the pointer's readout in the status slot: the identity under it and its number (Heat and Tags)
  let hoverHeat = $state('');
  function readout(e) {
    let t = '';
    if (heatShown && heatNow && (ws.layer === 'heat' || ws.layer === 'tags')) {
      const q = pt(e), solo = ws.heatSolo, L = heatLayers(ws.layer === 'heat' ? { parts: heatNow.parts } : { tags: heatNow.tags }, solo.startsWith(ws.layer === 'heat' ? 'p:' : 't:') ? solo : ''), r = q.rx >= 0 && q.rx <= 1 && q.ry >= 0 && q.ry <= 1 ? heatAt(L, q.rx, q.ry) : null;
      if (r) t = `${r.kind === 'tag' ? r.name : partWord(r.name)} ${r.value.toFixed(2)}`;
    }
    if (t !== hoverHeat) hoverHeat = t;
  }
  function move(e) {
    readout(e);
    if (ws.maskOn) mapReadout(e);
    if (!drag) return;
    if (drag.kind === 'tool') { p.overlays.activeTool?.move?.(pt(e), e); return; }
    const [x, y] = local(e);
    p.view = panView(p.view, cw, ch, vw, vh, x - drag.x, y - drag.y, dpr);
    drag.x = x; drag.y = y;
  }
  function up(e) { if (drag?.kind === 'tool') p.overlays.activeTool?.up?.(pt(e), e); drag = null; }
  function context(e) { const tool = p.overlays.activeTool; if (tool?.context) { e.preventDefault(); tool.context(pt(e), e); } }
  function wheel(e) {   // the overlay swallows plain wheel (brush size); Ctrl + wheel gets here, plain wheel too in the picture window (data-own-input)
    if (!vw) return;
    e.preventDefault();
    const [x, y] = local(e), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    p.view = zoomAround(p.view, cw, ch, vw, vh, x, y, Math.pow(1.0018, -dy), dpr);
  }
  function dbl(e) { if (e.target === canvas && !drag) p.view = p.view.mode === 'fit' ? { ...p.view, mode: '1:1', panX: 0, panY: 0 } : { ...p.view, mode: 'fit', panX: 0, panY: 0 }; }
  $effect(() => { const s = stage; if (!s) return; s.addEventListener('wheel', wheel, { passive: false }); return () => s.removeEventListener('wheel', wheel); });
  // ---- the cards' eyedropper: a ring sized as a share of the picture's shorter side; the wheel sizes it (Shift: fine), never the view or
  // the brush; a click samples (Shift+click adds a sample), Escape cancels ----
  let ring = $state(null);
  const ringPx = $derived(ws.eyeD * Math.min(vw, vh) * Math.hypot(M.a, M.b));
  $effect(() => {
    if (!ws.dropper || !stage) { ring = null; return; }
    const inside = (e) => { const r = stage.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    const mv = (e) => { if (inside(e)) { const [x, y] = local(e); ring = { x, y }; } else ring = null; };
    const dn = (e) => { if (!inside(e) || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const q = pt(e); ws.sampleAt(q.rx, q.ry, e.shiftKey); };
    const wh = (e) => { if (!inside(e)) return; e.preventDefault(); e.stopPropagation(); ws.setEye(eyeStep(ws.eyeD, e.deltaY < 0 ? 1 : -1, e.shiftKey)); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ws.dropper?.done(null); } };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerdown', dn, true); window.addEventListener('wheel', wh, { capture: true, passive: false }); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerdown', dn, true); window.removeEventListener('wheel', wh, { capture: true }); window.removeEventListener('keydown', key, true); };
  });
  $effect(() => { ws.guessesNow; untrack(() => ws.noteGuesses()); });   // the guesses shown, for the fix log when the picture is left
  $effect(() => { const ps = ws.parts; untrack(() => ws.settleParts(ps)); });
  const hint = $derived(p.overlays.activeTool?.hint?.() || '');

  // ---- the thumbnail strip: a window of images around the current one, marks for the labeled ----
  const SPAN = 31;
  const win = $derived(ws.images.length ? windowOf(ws.images.length, Math.max(0, ws.index), SPAN) : [0, 0]);
  const shown = $derived(ws.images.slice(win[0], win[1]));
  $effect(() => { const s = shown, ready = ws.labeled; untrack(() => { for (const im of s) if (ready.has(im.key)) ws.markOf(im); }); });
  // thumbnails: small local files made once by the backend for the tiles on screen; a neutral tile until one exists
  $effect(() => { const s = ws.maskOn ? [...shown, ...ws.maskTests.images, ...ws.maskTests.randomImages] : shown; untrack(() => ws.wantThumbs(s)); });   // the test set's tiles need theirs too
  const markOf = (im) => (ws.labeled.has(im.key) ? ws.marks.get(im.key) || { n: 0 } : null);
  $effect(() => { const i = ws.index; if (i >= 0) untrack(() => document.querySelector('.lw .th.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' })); });

  const seedLine = $derived.by(() => { const s = ws.seeder; return s?.frames ? `learned from ${s.frames} painted frame${s.frames === 1 ? '' : 's'} · ${s.videos} source${s.videos === 1 ? '' : 's'}${s.images ? ` (${s.images} image${s.images === 1 ? '' : 's'})` : ''}${usedParts(s)}` : 'not trained yet'; });
  const featText = $derived(featuresLine(ws.seeder));
  const scoreText = $derived(scoreLine(ws.seeder?.score)), scoreChg = $derived(scoreChange(ws.seeder?.score)), scoreWeak = $derived(weakestLine(ws.seeder?.score, partLabel));
  const cmp = $derived(ws.compare), nSug = $derived(ws.suggestionCount);
  const names = $derived(ws.queue);
  const sugLine = $derived(cmp ? agreementText(cmp.rows, partLabel) : '');
  const young = $derived(youngNote(ws.seeder, ws.ds.active?.name));
  const learnedLine = $derived(cmp ? (cmp.learned ? `learned head: ${cmp.learned} part${cmp.learned === 1 ? '' : 's'}${cmp.tagger ? `, tagger: ${cmp.tagger}` : ''}` : 'tagger only') : '');
  const have = $derived(new Set(ws.groups.map((g) => g.name)));
  const gs = groupsFor(app), dsName = $derived(ws.ds.active?.name || '');
  const ovLine = $derived(overviewLine(gs.overview)), nTrained = $derived(gs.overview.filter((o) => o.trained).length);
  const nameOf = (id) => ws.ds.reg?.datasets.find((d) => d.id === id)?.name || id;
  const crossText = $derived(crossLine(gs.cross, nameOf));
  const namerText = $derived(namerLine(gs.namer, ws.ds.active?.id, dsName, partLabel));
  const starts = $derived(ws.current && ws.ready && !ws.groups.length && !ws.labeled.has(ws.current.key) ? ws.otherLabeled(ws.current) : []);
  const folderName = $derived(ws.folder.split(/[\\/]/).filter(Boolean).pop() || ws.folder);
  // the one status slot (fixed width: nothing shifts): duos.js slotText has the priority
  const slot = $derived(slotText({ readOnly: ws.readOnly, name: ws.ds.active?.name, scan: ws.scanState, wait: ws.tagWait, cover: coverNote, heat: ws.layersOn && (hoverHeat || heatText(heatNow, ws.heatBusy, ws.heatNote)), note: ws.entryNote }));
  // a running job takes the slot as a bar (same fixed slot, no reflow): the scan's fraction, else the tracker job's progress (indeterminate until it reports)
  const jobFrac = (name) => { const p = gs.tr.busy === name ? gs.tr.progress : null; return p?.total ? p.done / p.total : null; };
  const slotBar = $derived.by(() => {
    if (ws.readOnly) return null;
    const sc = ws.scanState;
    if (ws.training) return { value: jobFrac('seed'), label: 'Training the suggestions' };
    if (ws.suggesting) return { value: jobFrac('groups'), label: 'Suggesting groups' };
    if (scanRunning(sc) && !ws.tagWait) return { value: (sc.done + (sc.failed || 0)) / sc.total, label: scanText(sc) };
    return null;
  });
</script>

{#if ws.on}
  <div class="lw" class:maskview={ws.maskOn} data-testid="label-workspace">
    <div class="bar">
      <Button size="sm" icon="arrow-left" {...cmd(app, 'labeling.leave', undefined, { tip: 'Back to the project, the labels are saved' })}>Back to project</Button>
      <span class="k-caps">Label images</span>
      <DatasetPicker {ws} />
      <span class="k-hint folder" {@attach tooltip(ws.folder)}>{folderName}</span>
      <Button size="sm" variant="ghost" icon="folder" data-testid="label-change-folder" aria-label="Open another folder" {...cmd(app, 'labeling.folder', undefined, { tip: 'Open another folder' })} />
      <span class="count num" data-testid="label-counter" {@attach tooltip('Labeled · still to do · skipped for later')}>{ws.counter}{ws.listing ? ' · listing…' : ''}</span>
      {#if ws.current}<span class="k-hint num cur" data-testid="label-current">{ws.index + 1} / {ws.images.length} · {ws.current.name}{ws.complete ? ' · fully labeled' : ''}{ws.pendingCopy ? ` · started from ${nameOf(ws.copied)}: edit it, or Done keeps it` : ''}</span>{/if}
      {#each starts as o (o.id)}<Button size="sm" variant="ghost" icon="copy" data-testid="label-start-from" {...cmd(app, 'labeling.startFrom', { id: o.id }, { tip: `Copy the ${o.name} label in as a starting point` })}>Start from the {o.name} label</Button>{/each}
      <span class="grow"></span>
      <span class="sg">
        {#if ws.readOnly}<Button size="sm" variant="primary" data-testid="label-use-v3" {...cmd(app, 'labeling.useV3', undefined, { tip: 'Make or open the v3 dataset' })}>Label in v3</Button>{/if}
        <span class="k-hint slot num" data-testid="label-slot" {@attach tooltip(slot)}>{#if slotBar}<ProgressBar value={slotBar.value} aria-label={slotBar.label} />{:else}{#if slotSpin}<Spinner size={14} />{/if}{slot}{/if}</span>
      </span>
      <Button size="sm" variant="ghost" icon="chevron-left" {...cmd(app, 'labeling.prev', undefined, { tip: 'Previous image' })} aria-label="Previous image" />
      <Button size="sm" variant="ghost" icon="chevron-right" {...cmd(app, 'labeling.next', undefined, { tip: 'Next image' })} aria-label="Next image" />
      <Button size="sm" variant="primary" icon="check" {...cmd(app, 'labeling.doneNext', undefined, { tip: 'Name the groups, save, and go to the next unlabeled picture' })}>Done, next</Button>
      <Button size="sm" variant="ghost" icon="skip-forward" data-testid="label-skip" {...cmd(app, 'labeling.skip', undefined, { tip: 'Skip this image until the others are labeled' })}>Skip</Button>
      {#if ws.skipped.size}<Button size="sm" variant="ghost" icon="close" data-testid="label-clear-skips" {...cmd(app, 'labeling.clearSkips', undefined, { tip: 'Put every skipped image back in order' })}>Clear skips</Button>{/if}
      <Button size="sm" variant="ghost" icon="close" {...cmd(app, 'labeling.none', undefined, { tip: 'Nothing to label here; the suggestions learn from it too' })}>Nothing here</Button>
      <Button size="sm" variant="ghost" icon="check" data-testid="label-complete" {...cmd(app, 'labeling.complete', undefined, { tip: 'Every part is painted, the rest of the picture is empty' })}>Fully labeled</Button>
      <Button size="sm" variant="ghost" icon="refresh" disabled={ws.training} data-testid="label-train" {...cmd(app, 'labeling.train', undefined, { tip: 'Train the suggestions on these labels (5 examples a part)' })}>Train the suggestions</Button>
      <Button size="sm" variant="ghost" icon="shuffle" data-testid="label-shuffle" {...cmd(app, 'labeling.shuffle', undefined, { tip: "Shuffled order, or the folder's order by name" })}>Shuffle</Button>
      <Button size="sm" variant="ghost" icon="copy" data-testid="label-duos" {...cmd(app, 'labeling.duos', undefined, { tip: `Next skips solo without a toy · ${ws.duoTip}` })}>Skip solo</Button>
      <Button size="sm" variant="ghost" icon="filter" disabled={scanRunning(ws.scanState)} data-testid="label-sort-next" {...cmd(app, 'labeling.sortNext', undefined, { tip: `Tag the next ${SORT_AHEAD}, the ones to paint first` })}>Sort next {SORT_AHEAD}</Button>
      <Button size="sm" variant="ghost" icon="layers" data-testid="label-layers" {...cmd(app, 'labeling.layers', undefined, { tip: 'What the system sees, layer by layer' })}>Layers</Button>
      <Button size="sm" variant="ghost" icon="list" data-testid="label-cards-toggle" {...cmd(app, 'labeling.cards', undefined, { tip: "The characters' cards on this picture" })}>Cards</Button>
      {#if ws.shuffle}<Button size="sm" variant="ghost" icon="refresh" data-testid="label-reshuffle" {...cmd(app, 'labeling.reshuffle', undefined, { tip: 'A new random order (the picture on screen stays)' })}>Reshuffle</Button>{/if}
      <Button size="sm" variant="ghost" icon="copy" {...cmd(app, 'labeling.sameParts', undefined, { tip: 'Pre-select the part names of the last labeled image' })}>Same parts</Button>
    </div>
    <!-- one row (the owner: "all this info at the top of the window is taking up a lot of space"): each piece truncates, its full text is in its tip -->
    <div class="seedbar">
    <div class="seedline" data-testid="label-seeder"><span class="k-hint" data-testid="label-seeder-dataset" {@attach tooltip('Suggest uses this seeder\nLabeled images may be in its training set')}>Seeder ({dsName}): {seedLine}</span></div>
    {#if featText}<div class="seedline" data-testid="label-seeder-features"><span class="k-hint" {@attach tooltip(featText)}>{featText.replace('seeder features: ', '').replace(' (optional pack installed)', '').replace(' (built in)', '')}</span></div>{/if}
    {#if scoreText}<div class="seedline" data-testid="label-seeder-score"><span class="k-hint" {@attach tooltip(scoreTip(ws.seeder?.score, partLabel))}>{scoreText}{scoreChg ? ` (${scoreChg.split(' since')[0]})` : ''}{scoreWeak ? ` · weakest ${scoreWeak}` : ''}</span></div>{/if}
    {#if namerText}<div class="seedline" data-testid="label-namer"><span class="k-hint" {@attach tooltip(namerTip(gs.namer, partLabel))}>{namerText}</span></div>{/if}
    {#if ovLine && nTrained > 1}<div class="seedline" data-testid="label-datasets"><span class="k-hint" {@attach tooltip('Each dataset scored on its own pictures, not comparable')}>datasets: {ovLine}</span></div>{/if}
    {#if crossText || nTrained > 1}<div class="seedline" data-testid="label-cross"><span class="k-hint" {@attach tooltip('Every head scored on this dataset, held-out pictures only')}>{crossText || ''}</span> <Button size="sm" variant="ghost" icon="refresh" onclick={() => gs.refreshCompare()} data-testid="label-compare-datasets" tip="Score every head on this dataset now (CPU, a few seconds)">Compare</Button></div>{/if}
    </div>
    {#if cmp}
      <div class="queue sug" data-testid="label-suggest">
        <span class="k-hint">Suggest ({learnedLine}, {cmp.ms} ms{cmp.who ? `, ${cmp.who}` : ''}{cmp.hidden ? `, ${cmp.hidden} held below ${Math.round(gs.suggestConf * 100)} %` : ''}){young ? ' · ' + young : ''}{cmp.hadLabels && sugLine ? ' vs your labels: ' + sugLine : ''}</span>
        <span class="grow"></span>
        {#if cmp.hadLabels}<Button size="sm" variant="ghost" pressed={!cmp.shown} onclick={() => ws.toggleSuggestions()} data-testid="label-compare" tip="Show or hide the suggestions to compare">{cmp.shown ? 'Hide suggestions' : 'Show suggestions'}</Button>{/if}
        {#if nSug}<Button size="sm" variant="ghost" icon="check" onclick={() => ws.G.accept()} tip="Accept every suggestion as a label">Accept all</Button>{/if}
        {#if nSug}<Button size="sm" variant="ghost" icon="close" data-testid="label-decline" {...cmd(app, 'tracking.groupsDecline', undefined, { tip: 'Remove every suggestion not accepted yet' })}>Decline all</Button>{/if}
        <Button size="sm" variant="ghost" icon="close" onclick={() => ws.dismissSuggestions()} tip="Dismiss the readout and pending suggestions">Dismiss</Button>
      </div>
    {/if}
    {#if names.length}
      <div class="queue" data-testid="label-queue">
        <span class="k-hint">to paint</span>
        {#each names as n (n)}
          {@const q = splitName(n)}
          <button type="button" class="qc" class:done={have.has(n)} class:on={fa && ws.G.armed && ws.G.nextName === n && !have.has(n)} style:--c={groupColor(n)} onclick={() => ws.arm(n)} {@attach tooltip(have.has(n) ? 'Painted' : 'Arm this part: strokes paint it')}><i></i>{partLabel(n)}</button>
        {/each}
      </div>
    {/if}
    <!-- paw-ls54: a row, so the Groups dock sits beside the stage (GroupsOverlay moves it here) and the picture fits what it leaves -->
    <div class="mid">
    <div class="view" bind:this={viewEl} bind:clientWidth={VW} bind:clientHeight={VH}>
    {#if ws.maskOn}
      <div class="mrest" style={rect(lay.rest)}><MaskPanel {app} {ws} /></div>
      {#if lay.divider}
        {@const v = lay.divider.orient === 'v'}
        <div class="mdiv" style={rect(lay.divider)}>
          <Splitter orientation={v ? 'vertical' : 'horizontal'} value={v ? lay.win.w : lay.win.h} min={160} max={(v ? VW : VH) - 241} reverse={lay.side === 'right' || lay.side === 'bottom'}
                    label="Resize the picture pane" onresize={(s) => (ws.maskWin = { ...ws.maskWin, size: s })} oncommit={() => ws.saveMaskWin(ws.maskWin)} />
        </div>
      {/if}
      {#if snapTo}<i class="msnap" data-side={snapTo} aria-hidden="true"></i>{/if}
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="picwin" class:win={ws.maskOn} onpointerenter={() => (overPic = true)} onpointerleave={() => { overPic = false; hoverMap = ''; }} class:docked={ws.maskOn && lay.side !== 'float'} style={ws.maskOn ? rect(lay.win) : null} data-testid="label-picture-window">
    {#if ws.maskOn}
      <WindowFrame bind:win={ws.maskWin} bind:preview={snapTo} W={VW} H={VH} container={() => viewEl.getBoundingClientRect()} title={winTitle} onchange={(s) => ws.saveMaskWin(s)}>
        {#snippet actions()}
          <span class="mview" role="group" aria-label="View">
            {#each VIEW_TOGGLES as t (t.label)}<ToggleButton size="sm" variant="ghost" icon={t.icon} label={t.label} tip={t.tip} pressed={ws.maskView[t.key] === t.on} onchange={(on) => ws.setMaskView({ [t.key]: on ? t.on : t.off })} />{/each}
            <span class="mop"><NumberField size="sm" value={Math.round(100 * ws.maskView.opacity)} min={5} max={100} step={5} unit="%" label="Overlay opacity" disabled={ws.maskView.fill !== 'overlay'} default={45} onchange={(v) => ws.setMaskView({ opacity: v / 100 })} /></span>
          </span>
          <ToggleButton size="sm" variant="ghost" icon="grid" label="Test set" tip="The chain on every test picture" pressed={ws.maskLayout === 'sheet'} onchange={(on) => ws.setMaskLayout(on ? 'sheet' : 'single')} />
          <ToggleButton size="sm" variant="ghost" icon="split" label="Compare" tip="A few pictures large, side by side · off: one picture" pressed={ws.maskLayout === 'compare'} onchange={(on) => ws.setMaskLayout(on ? 'compare' : 'single')} />
          {#if ws.maskScratch}
            <IconButton size="sm" icon="chevron-left" label="Previous scratch picture" onclick={() => ws.maskTests.step(-1)} />
            <IconButton size="sm" icon="chevron-right" label="Next scratch picture" onclick={() => ws.maskTests.step(1)} />
          {:else}
            <IconButton size="sm" icon="chevron-left" label="Previous image" {...cmd(app, 'labeling.prev')} />
            <IconButton size="sm" icon="chevron-right" label="Next image" {...cmd(app, 'labeling.next')} />
          {/if}
          {#if ws.masks.part}<ToggleButton size="sm" variant="ghost" icon="flag" label="Train pool" tip={`Stage ${partWord(ws.masks.part)} here for the train pool`} disabled={!ws.masks.output || !ws.shownPic}
            pressed={ws.isStaged(ws.shownPic?.key, ws.masks.part)} onchange={(on) => (on ? ws.stageResult(ws.shownPic, ws.masks.part, ws.masks.finalOut ?? ws.masks.output, ws.maskScratch ? ws.maskTests.currentArgs?.heat : ws.heat) : ws.unstageResult(ws.shownPic?.key, ws.masks.part))} />{/if}
          <ToggleButton size="sm" variant="ghost" icon="image" label="Scratch" tip="Scratch pictures, outside the dataset" pressed={ws.maskScratch} onchange={(on) => (ws.maskScratch = on)} />
          <IconButton size="sm" icon="add" label="Add pictures" tip="Images or videos to run the head on" onclick={() => ws.addScratchDialog()} />
        {/snippet}
      </WindowFrame>
      {#if maskChips.length}
        <div class="mchips" {@attach hwheel}>
          {#each maskChips as c (c.id)}
            <span class="hc" style:--c={groupColor('c1_' + c.name)} {@attach tooltip('The chain of this part')}><Chip selected={ws.masks.part === c.name} onclick={() => ws.masks.setPart(c.name)}><i></i>{partWord(c.name)} {Math.round(100 * c.value)}</Chip></span>
          {/each}
        </div>
      {/if}
    {/if}
    <div class="stage" class:cards={ws.cardsOn && ws.ready && !ws.maskOn} bind:this={stage} bind:clientWidth={cw} bind:clientHeight={ch} data-testid="label-stage">
      <canvas bind:this={picCv} class="pic" class:crisp class:hidden={!vw || !ws.ready} style={picStyle}></canvas>
      <canvas bind:this={lumCv} class="lum" aria-hidden="true"></canvas>
      <canvas bind:this={invCv} class="inv" class:hidden={!ws.maskOn || !vw} style={picStyle} aria-hidden="true"></canvas>
      {#if (ws.layersOn || ws.skeletonOn) && ws.ready && !ws.maskOn}
        <div class="legrow">
          {#if ws.layersOn && heatShown && chips.length}
            <div class="legend" data-testid="label-heat-legend" {@attach hwheel}>
              {#each chips as c (c.id)}
                <span class="hc" role="group" style:--c={c.kind === 'tag' ? tagHue[c.name] : groupColor('c1_' + c.name)} ondblclick={() => { if (c.kind === 'part') ws.openMask(c.name); }} onpointerenter={() => ws.hoverChip(c.id)} onpointerleave={() => ws.leaveChip(c.id)} onfocusin={() => ws.hoverChip(c.id)} onfocusout={() => ws.leaveChip(c.id)} {@attach tooltip(c.kind === 'tag' ? 'Tagger attention, tag probability' : 'Seeder heat, peak score · double-click: mask chain')}>
                  <Chip selected={ws.heatSolo === c.id} onclick={() => { ws.heatSolo = ws.heatSolo === c.id ? '' : c.id; }}><i></i>{c.kind === 'tag' ? c.name : partWord(c.name)} {Math.round(100 * c.value)}</Chip></span>
              {/each}
            </div>
          {/if}
          <span class="hc" data-testid="label-skeleton" {@attach tooltip('Seed skeleton fitted to the paint')}><Chip selected={ws.skeletonOn} onclick={() => ws.setSkeleton(!ws.skeletonOn)}>Skeleton</Chip></span>
        </div>
      {/if}
      <canvas bind:this={canvas} {@attach helpAt((e) => p.overlays.activeTool?.help?.(pt(e), e))} class="ov" style:cursor={ws.maskOn ? 'grab' : p.overlays.activeTool ? p.overlays.activeTool.cursor || 'crosshair' : 'default'}
        onpointerdown={down} onpointermove={move} onpointerleave={() => (hoverHeat = '')} onpointerup={up} onpointercancel={up} oncontextmenu={context} ondblclick={dbl}></canvas>
      <canvas bind:this={heatCv} class="heat" class:hidden={!heatShown || !vw} style={picStyle} aria-hidden="true" data-testid="label-heat-layer"></canvas>
      {#if ws.maskOn && shownMap && vw && !bare}<MaskMarks map={shownMap} {inner} innerColor={inner ? groupPaint('c1_' + inner.part) : ''} edge={ws.maskView.edge} ants={ws.maskView.ants} paused={ws.maskLayout !== 'single' || ws.maskScratch} style={picStyle} />{/if}
      <GroupsOverlay app={fa} />
      {#if ws.placeholder && !ws.ready && !ws.failed}<img class="ph" src={ws.placeholder} alt="" data-testid="label-placeholder" />{/if}
      {#if ws.busy}<div class="msg"><Spinner size={48} />Reading the folder…</div>
      {:else if ws.note}<div class="msg">{ws.note}</div>
      {:else if ws.failed}<div class="msg bad" data-testid="label-failed"><span>Could not read this image ({ws.failed}). The arrow keys still move on.</span><span><Button size="sm" onclick={() => ws.retry()}>Retry</Button></span></div>
      {:else if !ws.ready}<div class="msg" data-testid="label-loading"><Spinner size={48} />Loading…</div>{/if}
      {#if hint && ws.ready}<span class="tip">{hint}</span>{/if}
      {#if ring}<i class="ring" style:left="{ring.x}px" style:top="{ring.y}px" style:width="{ringPx}px" style:height="{ringPx}px" data-testid="label-eyedropper"></i>{/if}
      {#if ws.cardsOn && ws.ready && !ws.maskOn}
        <aside class="cardpane k-scroll" data-testid="label-cards" aria-label="Character cards">
          <CharacterCards store={ws.pic} groups={ws.parts} guesses={ws.guessesNow} actGuesses={ws.actGuessesNow} pick={(w, s) => ws.pick(w, s)} offer={ws.offer} ondismiss={() => ws.declineOffer()} onswap={(w, l) => ws.logSwap(w, l)} where="picture" />
        </aside>
      {/if}
    </div>
    {#if ws.maskOn && ws.maskScratch && ws.maskLayout === 'single'}<div class="msheet"><ScratchView {app} {ws} {bare} bind:readout={scratchRead} /></div>{/if}
    {#if ws.maskOn && ws.maskLayout === 'sheet'}<div class="msheet"><MaskTests {ws} /></div>{/if}
    {#if ws.maskOn && ws.maskLayout === 'compare'}<div class="msheet"><MaskCompare {app} {ws} {bare} /></div>{/if}
    {#if ws.maskOn && ws.maskTests.videos.length}<div class="msheet"><VideoPick {app} {ws} /></div>{/if}
    {#if ws.maskOn}<div class="mstat k-hint num" data-testid="label-mask-readout">{bare ? 'bare picture' : ws.masks.shownTitle}{ws.masks.checkOn && ws.masks.check ? ` · check ${ws.masks.check.verdict.toFixed(2)} ${ws.masks.check.state}` : ''}{(ws.maskScratch ? scratchRead : hoverMap) ? ` · ${ws.maskScratch ? scratchRead : hoverMap}` : ''}</div>{/if}
    </div>
    </div>
    {#if ws.layersOn}
      <aside class="layers" data-testid="label-layers-strip" aria-label="Layers">
        {#each strip as l (l.id)}
          <div role="button" tabindex="0" class="cell" class:on={ws.layer === l.id} aria-pressed={ws.layer === l.id} data-testid="label-layer-{l.id}" onclick={() => ws.pickLayer(l.id)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ws.pickLayer(l.id); } }} {@attach tooltip(`${l.label}: on the picture (again: off)`)}>
            <canvas bind:this={minis[l.id]} width={MINI_W} height={miniH} style:width="{MINI_W}px" style:height="{miniH}px"></canvas>
            <span class="lab">{#if l.model && ws.heatBusy}<Spinner size={12} />{/if}{l.label}</span>
          </div>
        {/each}
        <Button size="sm" variant="ghost" icon="tune" pressed={ws.maskOn} data-testid="label-mask-chain" onclick={() => ws.setMask(!ws.maskOn)} tip="Build the heat to mask chain per part">Mask chain</Button>
      </aside>
    {/if}
    </div>
    <div class="strip" data-testid="label-strip" role="listbox" aria-label="Images in the folder">
      {#each shown as im, n (im.key)}
        {@const i = win[0] + n}
        {@const mk = markOf(im)}
        <button type="button" class="th" class:on={i === ws.index} class:done={!!mk} class:none={!!mk?.none} class:full={!!mk?.complete} class:other={!mk && ws.otherNames(im).length > 0} class:skip={!mk && ws.skipped.has(im.key)} role="option" aria-selected={i === ws.index} aria-label={im.name + (mk ? (mk.none ? ', nothing here' : ', labeled') : ws.skipped.has(im.key) ? ', skipped' : '')}
          onclick={() => ws.show(i)} {@attach tooltip(im.name + (mk ? (mk.none ? ' · nothing to label' : ` · ${mk.n} group${mk.n === 1 ? '' : 's'}${mk.complete ? ' · fully labeled' : ''}`) : ws.skipped.has(im.key) ? ' · skipped for later' : ws.otherNames(im).length ? ` · labeled in ${ws.otherNames(im).join(', ')}, not in ${dsName}` : ''))}>
          {#if ws.thumbs.has(im.key)}<img src={ws.thumbUrl(im)} alt="" decoding="async" draggable="false" />{/if}
          {#if mk}<i class="mark">{mk.none ? '∅' : mk.complete ? '✓✓' : '✓'}</i>{:else if ws.skipped.has(im.key)}<i class="mark faint">»</i>{:else if ws.otherNames(im).length}<i class="mark faint">◌</i>{/if}{#if ws.duos && ws.isDuo(im)}<i class="duo" aria-label="guessed duo">2</i>{/if}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .lw { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--bg); color: var(--tx); }
  .bar { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line-2); flex-wrap: wrap; row-gap: 4px; }
  .grow { flex: 1; min-width: 0; }
  .folder { max-width: 22ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { color: var(--tx-hi); font-weight: 600; }
  .cur { white-space: nowrap; max-width: 36ch; overflow: hidden; text-overflow: ellipsis; }
  .seedbar { display: flex; align-items: center; gap: var(--space-3); padding: 1px var(--space-3); border-bottom: 1px solid var(--line-1); min-width: 0; white-space: nowrap; overflow: hidden; }
  .seedline { flex: 0 1 auto; min-width: 3ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seedline + .seedline::before { content: '·'; margin-right: var(--space-3); color: var(--tx-mut); }
  .seedline :global(button) { flex: none; }
  .queue { display: flex; align-items: center; gap: 4px; padding: 3px var(--space-3); border-bottom: 1px solid var(--line-1); flex-wrap: wrap; }
  .qc { background: none; border: 1px solid var(--line-2); border-radius: var(--radius-pill); color: var(--tx); font: inherit; padding: 0 8px; line-height: 18px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
  .qc i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  .qc.on { border-color: var(--c); background: color-mix(in srgb, var(--c) 28%, transparent); color: var(--tx-hi); }
  .qc.done { opacity: .45; text-decoration: line-through; }
  .mid { display: flex; flex: 1 1 auto; min-height: 0; }
  .cardpane { position: absolute; right: 0; top: 0; bottom: 0; width: var(--pane-w); overflow-y: auto; z-index: 4; background: var(--glass, var(--bg-card)); border-left: 1px solid var(--line-2); }
  .ring { position: absolute; z-index: 5; pointer-events: none; transform: translate(-50%, -50%); border-radius: 50%; border: 1.5px solid var(--on-media, var(--tx-hi)); box-shadow: 0 0 0 1px var(--media-scrim, var(--bg)); }
  .stage { --pane-w: 340px; --pane-in: 0px; position: relative; flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; contain: strict; background: var(--bg-sunken); }
  .stage.cards { --pane-in: var(--pane-w); }
  /* the legend ends where the cards pane starts (the rule above) */
  .lw.maskview > :not(.mid), .lw.maskview .layers { display: none; }   /* the mask chain fills the workspace; the painter comes back as it was */
  .mstat { flex: none; height: 18px; line-height: 18px; padding: 0 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-top: 1px solid var(--line-1); background: var(--bg-raised); }
  .mview { flex: none; display: inline-flex; align-items: center; gap: 1px; }
  .mop { width: 52px; flex: none; }
  .inv { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; image-rendering: pixelated; mix-blend-mode: difference; }
  .inv.hidden { visibility: hidden; }
  .msheet { position: absolute; left: 0; right: 0; top: 24px; bottom: 18px; z-index: 3; }
  .mchips { flex: none; display: flex; gap: 4px; padding: 3px 6px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--line-1); background: var(--bg-raised); }
  .view { position: relative; flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; }
  .picwin { position: absolute; inset: 0; display: flex; flex-direction: column; }
  .picwin.win { inset: auto; z-index: 2; background: var(--bg-sunken); border: 1px solid var(--line-2); box-shadow: var(--shadow-3); }
  .picwin.docked { box-shadow: none; border: 0; }
  .picwin.win :global(.gdock), .picwin.win :global(.gside) { display: none; }   /* the window views; the painting chrome stays out of it */
  .mrest { position: absolute; z-index: 1; }
  .mdiv { position: absolute; z-index: 3; display: flex; }
  .mdiv :global(.k-splitter) { flex: 1 1 auto; }
  .msnap { position: absolute; z-index: 4; pointer-events: none; border: 2px solid var(--focus); background: color-mix(in srgb, var(--focus) 14%, transparent); }
  .msnap[data-side='left'] { left: 0; top: 0; bottom: 0; width: 40%; } .msnap[data-side='right'] { right: 0; top: 0; bottom: 0; width: 40%; }
  .msnap[data-side='top'] { left: 0; right: 0; top: 0; height: 40%; } .msnap[data-side='bottom'] { left: 0; right: 0; bottom: 0; height: 40%; }
  .pic { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; pointer-events: none; }
  .pic.crisp { image-rendering: pixelated; }
  .pic.hidden { visibility: hidden; }
  .ov { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
  .lum { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; mix-blend-mode: difference; }
  .sg { display: inline-flex; align-items: center; gap: var(--space-2); flex: none; }
  .slot { display: inline-flex; align-items: center; gap: 4px; flex: none; width: 36ch; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .heat { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; image-rendering: pixelated; filter: drop-shadow(0 0 1px var(--media-scrim)); }   /* flat cells, a thin dark edge so dots stay visible on a same-colored body */
  .heat.hidden { visibility: hidden; }
  .layers { flex: 0 0 auto; width: 176px; display: flex; flex-direction: column; gap: 6px; padding: 6px 8px; border-left: 1px solid var(--line-2); background: var(--bg-card, var(--bg)); overflow: hidden; }
  .cell { display: flex; flex-direction: column; gap: 2px; padding: 0; border: 1px solid var(--line-1); background: var(--media-bg); cursor: pointer; color: var(--tx); font: inherit; text-align: left; }
  .cell.on { border-color: var(--tx-hi); box-shadow: 0 0 0 1px var(--tx-hi); }
  .cell canvas { display: block; }
  .cell .lab { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-1); padding: 0 4px 2px; }
  .legrow { position: absolute; right: calc(8px + var(--pane-in)); top: 8px; display: flex; gap: 4px; max-width: calc(100% - 16px - var(--pane-in)); pointer-events: auto; z-index: 2; }   /* the Skeleton chip stays at the right end, the heat chips scroll */
  .legend { display: flex; gap: 4px; flex: 0 1 auto; min-width: 0; flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }
  .legend::-webkit-scrollbar { display: none; }
  .hc { flex: none; display: inline-flex; white-space: nowrap; background: color-mix(in srgb, var(--bg) 78%, transparent); border-radius: var(--radius-pill); }
  .hc i { display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: 50%; background: var(--c); }
  .msg { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 8px; color: var(--tx-mut); pointer-events: none; }
  .msg.bad { color: var(--bad-ink, var(--tx)); }
  .msg.bad :global(button) { pointer-events: auto; }
  .ph { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; filter: blur(8px); opacity: .7; pointer-events: none; }
  .tip { position: absolute; left: 12px; bottom: 12px; pointer-events: none; font-size: .72rem; color: var(--tx); background: color-mix(in srgb, var(--bg) 72%, transparent); border: 1px solid var(--line-2); border-radius: var(--radius); padding: 2px 8px; max-width: calc(100% - 24px); }
  .strip { display: flex; gap: 3px; padding: 4px var(--space-3); overflow-x: auto; border-top: 1px solid var(--line-2); background: var(--bg-card, var(--bg)); }
  .th { position: relative; flex: 0 0 auto; width: 72px; height: 48px; padding: 0; border: 1px solid var(--line-1); background: var(--media-bg); cursor: pointer; overflow: hidden; opacity: .75; }
  .th img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .th.on { opacity: 1; border-color: var(--tx-hi); box-shadow: 0 0 0 1px var(--tx-hi); }
  .th.done { border-color: var(--ok, var(--series-green)); opacity: 1; }
  .th.none { border-style: dashed; }
  .mark { position: absolute; right: 2px; top: 1px; font-style: normal; font-size: var(--fs-1); line-height: 1; color: var(--ok, var(--series-green)); text-shadow: 0 0 3px var(--media-bg), 0 0 3px var(--media-bg); }
  .th.none .mark { color: var(--tx-hi); }
  .th.other { border-color: color-mix(in srgb, var(--ok, var(--series-green)) 35%, var(--line-1)); border-style: dotted; opacity: .85; }
  .mark.faint { color: var(--tx-mut); opacity: .75; }
  .duo { position: absolute; left: 2px; bottom: 1px; font-style: normal; font-size: var(--fs-1); line-height: 1; color: var(--tx-hi); background: var(--accent); padding: 0 3px; border-radius: var(--radius); }
  .th.skip { opacity: .4; }
</style>
