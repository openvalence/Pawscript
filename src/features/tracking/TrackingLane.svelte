<script>
  import { lineWidthsKey } from '../../lib/line-widths.js';
  // The Tracker row of the timeline: the live signal while tracking, the visible runs' signals (the selected one
  // bright, its chosen channel), confidence, events / bands, loop cycle marks; under it the signal row of the current
  // scene's run (paw-9qm): the source (a picker: Fused, the parts, pairs, the other channels), Pair (a chip: click the moving part, then the part it moves against; or pick them on the video), what
  // it is measured against (the camera, none, a part: run-pickers.js; the camera removal is Adjust's), its Where (level, DC,
  // attack) and Size (ott / comp / agc); the selected run's direction per scene (click = flip; drag = flip a stretch, paw-57ve) -- or the detected scenes (click = range) -- and the
  // span labels. The pickers edit the shot's own setting, or every shot of the action when Reach (the row's head) says so; the run chip says which ("shot 5"). paw-o3o6t: no range overrides: part
  // of a run is set by splitting it (K) and setting the piece. Click stays seek.
  // A shot whose level is knots (or auto, seated) draws it as a dashed curve with knot handles, in pos: drag a knot (half speed,
  // Shift fine; the points follow live, one undo step on release), double-click the curve = a knot, right-click a knot (or click
  // it, then Delete) = remove it. Ghost points are drawn by the lanes feature, not here.
  import OutOfRange from '../timeline/OutOfRange.svelte';
  import { drawLane, zoomAt, panBy, xToMs, msToX, laneY, lowerBound, gridOf, frameAt, frameTime, playheadFrameStart } from '../../lib/lane.js';
  import { edgeFollow, followDrag } from '../../lib/edge-scroll.js';
  import { layerOf, effSign, sceneAt } from '../../lib/runs.js';
  import { xorFlips, matchText } from '../../lib/polarity.js';
  import { shotLabel } from '../timeline/shots.js';
  import { levelLine, chipVariants, groupOfChannel, relParse, relId, relChannels, whoLabel, VARIANT_WORDS } from '../../lib/runs-channel.js';
  import { contextMenu, showContextMenu } from '../../ui/kit/contextmenu.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { nearestHandle, GAIN, FINE } from '../../ui/kit/curve.js';
  import { trackingFor } from './tracking.svelte.js';
  import { anchorCmd } from './shot-edits.js';
  import { anchorWord } from '../../lib/anchors.js';
  import { posAt } from '../../lib/core/script.js';
  import { runChipTip } from './runs-panel.js';
  import { chipTag } from './group-labels.js';
  import { SPAN_COLOR, LIVE_COLOR, PAIR_COLOR, semColor, semPaint, whoColor, paint as tok } from './colors.js';
  import { fmtTime } from '../../lib/funscript.js';
  import Chip from '../../ui/kit/Chip.svelte';
  import Toolbar from '../../ui/kit/Toolbar.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import { tl } from '../timeline/state.svelte.js';
  import { sourceItems, againstItems, pickCtx, chipLabel as pickLabel, chipTip as pickTip, runParts, openAdjust, sizeTip, peekOpts } from './run-pickers.js';
  import DetailChip, { detailMenu } from './DetailChip.svelte';
  import { renderScript } from '../../lib/stroke-shape.js';
  import Popover from '../../ui/kit/Popover.svelte';
  import { CAM_DEFAULT, deriveBlock } from '../../lib/rederive.js';
  import { SCOPE_OPTIONS } from './DeriveStrip.svelte';
  import { onThemeChange } from '../../ui/kit/tokens.js';
  import { depthWhy } from '../../lib/fusion.js';
  import { shaftDirection, directionText, shaftOf, partNames, partSource, partOf, partWord } from '../../lib/shaft.js';
  import ShaftStrip from './ShaftStrip.svelte';
  import ShaftData from './ShaftData.svelte';
  import { repeatsOf } from '../timeline/repeats.svelte.js';
  import { seedTimes, seedMarks } from './seed-marks.js';
  import FusionPad from './FusionPad.svelte';
  import { padDrag, padRests } from './pad-drag.js';
  import ReferenceStrip from './ReferenceStrip.svelte';
  import RunRangeStrip, { rangeItems, splitItem, openPiece } from './RunRangeStrip.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import { cmd } from '../../app/cmd.js';
  import { rangesIn, playedIn } from '../../lib/run-ranges.js';
  import { modMeasure } from '../timeline/mod-runs.js';
  import { modLabel, modAt } from '../timeline/mods.js';
  import { innerOf } from '../timeline/fx-edit.js';
  import { selectFx, muteFx } from '../timeline/commands-fx.js';
  import FxEditor from '../timeline/FxEditor.svelte';
  import { rowControls, measureText } from './row-controls.js';
  import { correctHere, trackMod } from './mod-track.js';
  import { ctlLog } from '../../app/ctl-log.js';
  import { posToY, yToPos, GUTTER_W } from '../lanes/geom.js';
  import { lanes } from '../lanes/state.svelte.js';
  import { thin } from '../timeline/lod.js';
  import DeriveStrip from './DeriveStrip.svelte';
  import { helpAt } from '../help/at.js';
  import { seedHit } from './lane-layout.js';
  import { spline } from '../../lib/strokes.js';
  import { hatchAt, hatchTip } from '../timeline/low-confidence.js';
  import NumberField from '../../ui/kit/NumberField.svelte';
  import { SIZE_WORDS } from './SizeEditor.svelte';
  import DockSlot from '../../app/DockSlot.svelte';

  // paw-unuy, the owner: "combine the stroke and tracker bars and move all the fusion controls into the same area". `lane` (a
  // snippet(under, claim): lanes/LaneStack.svelte on the Track tab) = the combined lane: the axis lane is drawn here, the runs'
  // traces as a transparent layer between its background and its points (`under`, on the lane's own pos -> y), the canvas
  // gestures below go through the lane (`claim`: knots, seed marks, the hover words; the lane's points win), the run strip is a
  // band inside its foot, and the run piece's controls one fixed row under the lane (paw-o3o6t). No shot-number strip, no span-label strip (their clicks: the
  // Shots strip, the lane's right-click). Without `lane`: the Tracker row of the Refine / Review tabs, as before.
  let { app, lane = null } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);   // app never changes for a mounted panel / lane / overlay
  // svelte-ignore state_referenced_locally
  const embedded = !!lane;
  /** y of a 0..1 value: the combined lane's (its points') mapping, else the row's own (lib/lane.js laneY). */
  const Y = (x) => (embedded ? posToY(ph, x * 100) : laneY(h, x));
  const unY = (y) => (embedded ? yToPos(ph, y) / 100 : 1 - (y - 14) / (h - 26));
  let canvas = $state(), w = $state(0), h = $state(0), themeTick = $state(0);
  $effect(() => onThemeChange(() => themeTick++));   // drawLane reads the theme's tokens at paint time: repaint on a switch

  // the lane menu's Ghosts filter (lanes/ghost-view.js) hides a run's line and marks here as on the lane; Signal lines off: its thin trace
  // svelte-ignore state_referenced_locally
  const gv = lanes(app);
  const visibleRuns = () => tr.runs.filter((r) => tr.ghost(r.id)?.visible && gv.shows(tr.ghost(r.id)));
  const empty = $derived(!tr.live && !tr.runs.length);
  // ---- the signal picker: the scene's run (the selected one, else the run linked to the current scene) ----
  // paw-to4b: on the Track lane, nothing selected or linked: the run that plays at the shot (the Inspector's run controls are its)
  // paw-m477k: the selected run while it plays in the shot (a modifier's own run: always), else THE run that plays it (tracking
  // shotRun: its ranges, never a stale link), else the selected one
  const playsShot = (r) => { const s = tr.scenes[tr.editScene]; return !!r && !!s && rangesIn(tr.runRanges, s.start_ms, s.end_ms).some((x) => x.run === r.id); };
  /** Is run r heard in the shot (tracking playing), not only set to play there? */
  const heardHere = (r) => { const s = tr.scenes[tr.editScene]; return !!s && tr.playing.some((x) => x.run === r.id && x.t0 < s.end_ms && x.t1 > s.start_ms); };
  // paw-o3o6t: the run piece the row acts on (tracking piece: the selected range, else the one at the playhead) first
  const piece = $derived(tr.piece);
  const pieceRun = $derived(piece ? tr.run(piece.run) : null);
  const pickRun = $derived((tr.selected?.mod ? tr.selected : null) || pieceRun || (tr.selected && playsShot(tr.selected) ? tr.selected : null) || tr.shotRun(tr.editScene) || tr.selected || null);
  // the band's ▾ (the shot's Adjust strip, its only place since 145370e) opens whenever the shot has a run to adjust: the strip
  // edits the run whose RANGE plays there (tracking deriveRun, paw-1ysd), so a shot played by a range with nothing selected and
  // no link (a reopened project, a run strip pick) can be adjusted too; it was disabled there (the picker's run only)
  const bandRun = $derived(pickRun || tr.deriveRun(tr.editScene));
  // paw-d1g7: the orgasm under the playhead (paw-igadz: under tr.editTime, a selected piece's while the playhead is elsewhere): its
  // params and markers in the band (its output informs the fusion params)
  const orgNow = $derived(modAt(app.doc.fx, tr.editTime, 'orgasm'));
  const orgMarks = $derived(orgNow ? innerOf(app.doc.fx || [], orgNow).length : 0);
  const pickScene = $derived(pickRun ? tr.sceneOf(pickRun) : -1);
  // paw-ef73.31: what applies to the picked run (row-controls.js): a modifier's own run gets its modifier, measure and actions only
  const ctl = $derived(new Set(rowControls(pickRun)));
  const pickMod = $derived(pickRun?.mod ? (app.doc.fx || []).find((e) => e.id === pickRun.mod) ?? null : null);
  // paw-4c48: the shaft strip under the trace while the picked run has a shaft in any of its scenes (ShaftStrip.svelte)
  // paw-4c48.15: the shaft's data band under the strip (ShaftData.svelte): the owner's toggle, off by default (no room when off)
  const shaftData = $derived((app.settings.values, !!app.settings.get('tracking.shaftData', false)));
  const shaftOn = $derived(!!pickRun && !pickRun.mod && !pickRun.restored && (pickRun.scenes?.length ? pickRun.scenes : [null]).some((_, k) => !!shaftOf(pickRun, k, { points: true }) || partNames(pickRun).some((p) => !!shaftOf(pickRun, k, { points: true, part: p }))));   // paw-4c48.19: a depth part's strip / data too
  const pickRunScene = $derived.by(() => { const s = tr.scenes[pickScene]; return Math.max(0, sceneAt(pickRun?.scenes || [], s ? (s.start_ms + s.end_ms) / 2 : playheadFrameStart(app.player))); });
  const shotD = $derived(pickScene >= 0 ? tr.shotDerive(pickScene, pickRun?.id) : null);
  const shotSrc = $derived(pickRun && pickScene >= 0 ? tr.shotSource(pickRun, pickScene) : pickRun?.channel || 'primary');
  const picked = $derived(shotSrc);
  // paw-7zm: a pair is measured against its second part, whatever part was stored before it was picked
  const against = $derived.by(() => { const a = shotD?.against || 'camera', p = relParse(picked); return p && a.startsWith('sem_') ? p.b : a; });
  const camSt = $derived(pickRun && pickScene >= 0 ? tr.camState(pickScene, pickRun.id) : { cam: { ...CAM_DEFAULT }, from: 'tracked', tag: null });   // Adjust > tag default
  const cam = $derived(camSt.cam);
  const camNote = $derived(camSt.from === 'tag' ? ` (${camSt.tag.label})` : '');
  const chipColor = (c) => { const q = groupOfChannel(c), w = /^who_(c[12]|[bt](?:[2-9]|[1-9]\d+)|[ye][1-9]\d*|x)_/.exec(c); return c === 'fused' ? 'var(--tx-hi)' : q ? semColor(q.sem) : w ? whoColor(w[1]) : relParse(c) || whoLabel(c) ? PAIR_COLOR : null; };
  const kindOf = (c) => { const q = groupOfChannel(c); return q && chipVariants(pickRun, c)[0] !== c ? ' · ' + (VARIANT_WORDS[q.kind] || q.kind).toLowerCase() : ''; };
  /** The source chip's face for a painted part or a pair of them: [{t: 'B-LH', col}] (the full words stay in the tooltip); null = its label. */
  const chipTags = (c) => {
    const r = relParse(c), nm = (k) => (k.startsWith('sem_') ? k.slice(4) : null), q = groupOfChannel(c);
    if (r && nm(r.a) && nm(r.b)) return [r.a, r.b].map((k) => ({ t: chipTag(nm(k)), col: semColor(nm(k)) }));
    return q ? [{ t: chipTag(q.sem) + kindOf(c), col: semColor(q.sem) }] : null;
  };
  // the labels, tips and menus of the source and measured against pickers (run-pickers.js: the run strip's piece menu draws them too)
  const px = $derived(pickCtx(tr, pickRun, pickScene));
  const chipLabel = (c) => pickLabel(px, c);
  // the sidecar's decision record for the run scene the pick goes to (PROTOCOL notes, code primary)
  const pickDec = $derived(px.dec);
  const shaftHint = $derived(pickRun && pickScene >= 0 && ctl.has('source') ? tr.shaftHint(pickRun, pickScene) : null);
  let peek = $state('');
  const peeking = () => peekOpts(tr, () => pickRun?.id);   // the source and measured against menus, wherever their chips are drawn
  // ---- Pair: the run's parts (painted groups), click the moving one, then the other ----
  const parts = $derived(runParts(pickRun));
  const pairNow = $derived(relParse(picked));
  let pairOpen = $state(''), pairA = $state(''), pairBtn = $state(null);   // paw-9tta: open = where its group is drawn (tray, editor, row): one popover
  const partName = (k) => parts.find((p) => p.key === k)?.label || k;
  function pairClick(k) {
    if (!pairA) { pairA = k; return; }
    if (k === pairA) { pairA = ''; return; }
    tr.setPair(pairA, k, 'row');
    pairA = ''; pairOpen = ''; peek = '';
  }
  function pairOnVideo() { tr.pairPick = { first: pairA }; pairOpen = ''; pairA = ''; app.toast('Pair: click the moving part on the video, then the part it moves against (Esc cancels)', 'info'); }
  const PAIR_TIP = "Pair: the script from two parts' relative motion\nClick the part that moves, then the one it moves against\nCamera moves cancel";
  // ---- measured against: the camera (its removal: Adjust's Camera removal fold), none, or a part ----
  const AGAINST_TIP = 'What the signal is measured against\nCamera: its motion removed (default)\nNone: positions in the image\nA part: motion relative to that part';
  const agLabel = (a) => (a === 'camera' ? 'camera' : a === 'none' ? 'none' : a.startsWith('sem_') ? chipTag(a.slice(4)) : partName(a));
  // paw-o3o6t: the run strip (which run plays where, its flipped stretches) is a band inside the lane's foot; the lane's pos scale
  // ends above it (LaneView `edge`), so a point at pos 0 is never under it. Nothing else is drawn over the points: the run
  // piece's controls are one fixed row under the lane (`runRow`).
  // paw-k8pe: the strip's words are the kit's small type (--fs-1), its height follows the app's one size setting, ui.density.
  // paw-o3o6t: taller than the old handle (its label and chips fit with room above and below; the override row it shared is gone)
  const RR = { compact: 22, default: 26, comfortable: 30 };
  const RR_H = $derived(RR[app.settings.get('ui.density')] || RR.default);
  // one height, runs or none: the points never jump when a run is picked, let go, comes in or is deleted
  const edge = $derived(embedded ? RR_H : 0);
  const ph = $derived(Math.max(0, h - edge));   // the lane's plot height (its points' 0..100), the edge band under it
  let shaftNotes = $state([]), shaftCells = $state([]);   // the layered shaft data's words (ShaftData): the band's note, the hover
  const shaftNow = $derived.by(() => { const t = tr.editTime; return shaftNotes.find((n) => t >= n.t0 && t < n.t1) ?? shaftNotes[0] ?? null; });
  // ---- paw-f498: Where (the level, DC, attack) and Size (ott / comp / agc) of the picked run's shot: its derive.strokes, the
  //      whole shot; one undo step each ----
  const wh = $derived(pickRun && pickScene >= 0 ? tr.whereOf(pickScene, pickRun.id) : null);
  const whBlock = $derived(!pickRun ? '' : pickScene < 0 ? 'Open a video first' : tr.whereBlock(pickScene, pickRun.id));
  // the row's writes reach what Reach says (tracking deriveScope), as Adjust's do
  const whOwn = $derived(pickRun && pickScene >= 0 ? tr.shotDerive(pickScene, pickRun.id)?.strokes?.level ?? null : null);   // the level he set; none: the tracker's own, no "center" lit
  const LEVEL_TIP = { off: 'Center the strokes on the middle of the range', auto: 'Follow the depth level the mix estimates', knots: 'Your own curve; double-click the dashed line adds a knot' };
  const LEVEL_WORD = { off: 'center', auto: 'auto', knots: 'knots' };
  const SIZES = SIZE_WORDS.filter((x) => x.value !== 'scene').map((x) => ({ word: x.word, range: x.value, tip: x.tip }));
  const sizeNow = $derived.by(() => { const r = pickRun && pickScene >= 0 ? tr.shotDerive(pickScene, pickRun.id)?.strokes?.range : null; return SIZES.find((x) => x.range === r) ?? null; });
  const sizeBlock = $derived(!pickRun ? '' : pickScene < 0 ? 'Open a video first' : '');
  const strokes = (i, patch, o) => tr.setStrokes(i, patch, { scope: tr.deriveScope, ...o });
  function setLevel(m) {
    if (!wh || whBlock || tr.whereBlock(pickScene, pickRun.id, m)) return;
    const patch = tr.levelPatch(pickScene, m, pickRun.id);
    if (!patch) return;
    if (!patch.level) { strokes(pickScene, patch, { id: pickRun.id, label: 'Where: as tracked' }); return; }
    if (m !== 'knots' || wh.knots.length) { strokes(pickScene, patch, { id: pickRun.id, label: `Where: level ${LEVEL_WORD[m]}` }); return; }
    const s = tr.scenes[pickScene], p = pickRun.points || pickRun.points0, k = p ? levelLine(p.at, p.pos, s.start_ms, s.end_ms) : [];   // knots from nothing: where the strokes sit now
    strokes(pickScene, { level: 'knots', knots: k.length ? k : [[s.start_ms, 50], [s.end_ms, 50]] }, { id: pickRun.id, label: 'Where: level knots' });
  }
  const whereSet = (k, v, commit) => strokes(pickScene, { [k]: v }, { commit, id: pickRun.id, label: k === 'dc' ? 'Where: DC' : 'Where: attack' });
  /** A size chip: lit = off again (the shot's own range); right-click: lit, and Adjust opens on the run's piece (its Size editor; a run Adjust cannot change: nothing). */
  function setSize(x, edit = false) {
    if (sizeBlock || (edit && deriveBlock(pickRun))) return;
    if (!edit || sizeNow !== x) strokes(pickScene, { range: sizeNow === x && !edit ? undefined : x.range }, { id: pickRun.id, label: `Size: ${sizeNow === x && !edit ? 'own range' : x.word}` });
    if (edit) openAdjust(tr, pickRun, pickScene);
  }
  // ---- paw-gy1r: where the fused strokes sit in the depth range and how big they are (lib/depth-seat.js; the shot's
  //      derive.fuse.depth): fusion's own, or seated on a signal that carries depth (Where's level auto). Belongs to the whole
  //      shot; one undo step ----
  const DEPTHS = $derived(['fusion', 'pick', 'pair', 'shaft', ...(pickRun ? partNames(pickRun).map(partSource) : [])]);   // paw-4c48.19: + the run's depth parts
  const depthOn = $derived(!!pickRun && ctl.has('pad') && pickScene >= 0 && shotSrc === 'fused');
  const depthInfo = $derived(depthOn ? pickRun.channels.fused?.info?.[pickRunScene]?.depth ?? null : null);   // the run the chips edit (pickRun), not the range under the playhead
  // paw-miltm: no chip picked, fusion may have seated the shot on the pick by itself (depthInfo.auto): that chip shows lit
  const depthNow = $derived(depthOn && !depthInfo?.why ? tr.fuseControls(pickScene, pickRun.id).depth || (depthInfo?.auto ? 'pick' : 'fusion') : 'fusion');   // one that cannot be used here: the mix's own plays, and lights
  // asked once the popover is open: which of them can carry this shot's strokes at all
  let depthSaid = {};
  const depthNo = $derived.by(() => {
    if (!fusedOpen || !depthOn || !pickRun.channels.fused) return {};
    if (tr.derivePreview) return depthSaid;   // not per frame of a drag: a few ms on a minute, 150 on ten
    const o = { aspect: tr.aspect, calib: tr.shotDerive(pickScene, pickRun.id)?.shaft, periodMs: pickRun.channels.fused.info?.[pickRunScene]?.periodMs || 0 };
    return (depthSaid = Object.fromEntries(DEPTHS.filter((m) => m !== 'fusion').map((m) => [m, depthWhy(pickRun, pickRunScene, m, o)])));
  });
  const pickName = $derived(pickDec?.chosen ?? pickRun?.params?.primary ?? '');
  const DEPTH_WHAT = { pick: "Depth: the tracker's pick", pair: "Depth: the two bodies' distance along the stroke", shaft: 'Depth: how much of the shaft is out' };
  const depthWhat = (m) => DEPTH_WHAT[m] || (partOf(m) ? `Depth: how much of the ${partWord(partOf(m))} is out` : m);
  const DEPTH_WORD = { fusion: 'the mix', pick: "the tracker's pick", pair: 'the pair', shaft: 'the shaft' };
  const depthBlock = (m) => depthMissing(m) || (depthNo[m] ? `Not used in this shot: ${depthNo[m]}` : '');
  const depthMissing = (m) => (!pickRun || m === 'fusion' ? '' : m === 'pick' ? (pickName && pickName !== 'fused' && pickRun.channels[pickName] ? '' : 'This run has no tracker pick to take depth from') : m === 'pair' ? (pickRun.channels.who_pair_proj ? '' : 'Needs two characters tracked as a pair') : partOf(m) ? (shaftOf(pickRun, pickRunScene, { part: partOf(m) }) ? '' : `SAM measured no ${partWord(partOf(m))} in this shot`) : shaftOf(pickRun, pickRunScene) ? '' : 'No shaft reading in this shot\nPaint the penis and track again');
  const depthTip = (m) => {
    if (m === 'fusion') return "Depth: the mix's own level and size\nDefault; the pick takes over when its level sinks\nunder small strokes, and then it shows lit";
    const b = depthBlock(m), now = depthNow === m && depthInfo ? (depthInfo.used ? `\nIn use: seated on ${Math.round(100 * depthInfo.used)} % of the shot (r ${depthInfo.r})` : `\nNot used here: ${depthInfo.why}; the mix's own`) : '';
    return b ? `${depthWhat(m)}\n${b}` : `${depthWhat(m)}\nStrokes keep their timing and shape\nThey sit at its level and size, read over a few strokes\nThe dashed line is the level used${now}`;
  };
  // paw-miltm: a chip click stores its choice, fusion's too ('fusion': never the automatic pick again), and pick over the automatic one (it sticks)
  const setDepth = (m) => { if (depthOn && !depthBlock(m) && m !== tr.fuseControls(pickScene, pickRun.id).depth) tr.setFuse(pickScene, { depth: m }, { label: `Depth from ${DEPTH_WORD[m] || partWord(partOf(m) || m)}`, run: pickRun.id }); };

  // ---- paw-iasp / call 11: one Fused group, always drawn, so the row never jumps when the source changes. Its face shows the
  //      pad's handle and the depth word; a drag on it moves the handle (pad-drag.js); its popover holds the pad (FusionPad: a drag nudges the fused signal, one undo step)
  //      and the depth chips. Off Fused it is grayed and says why ----
  // owner 2026-12-26 ("none of the fusion controls work"): a patch over the whole shot holds its points, so neither the pad nor a new track shows
  const held = $derived.by(() => {
    const s = pickRun && tr.scenes[pickScene], P = s ? (app.doc.fx || []).filter((e) => e.kind === 'patch' && !e.muted && !e.baked && e.t0 < s.end_ms && e.t1 > s.start_ms) : [];
    const part = P.reduce((n, e) => n + Math.min(e.t1, s.end_ms) - Math.max(e.t0, s.start_ms), 0) / (s ? s.end_ms - s.start_ms : 1);
    return part >= 0.5 ? { ids: P.map((e) => e.id), pct: Math.round(100 * part) } : null;
  });
  const padOn = $derived(!!pickRun && ctl.has('pad') && pickScene >= 0 && picked === 'fused');
  let faceDrag = $state(null);   // {x, y} while the handle is dragged on the chip's face
  const padAuto = $derived(padOn ? tr.fuseInfo(pickScene, pickRun)?.auto ?? null : null);   // where the automatic mix sits: the handle rests there
  const padSet = $derived(faceDrag ?? (padOn ? tr.fuseControls(pickScene, pickRun.id).pad : null)), pad = $derived({ x: (padSet ?? padAuto)?.x || 0, y: (padSet ?? padAuto)?.y || 0 });
  const padFace = () => {
    if (!padOn) return null;
    const shot = pickScene, run = pickRun.id;
    return { value: pad, live: (v) => { faceDrag = v; tr.setFuse(shot, { pad: padRests(v, padAuto) ? null : v }, { commit: false, run }); },
      commit: (v) => { faceDrag = null; tr.setFuse(shot, { pad: padRests(v, padAuto) ? null : v }, { run, label: 'Fusion: pad' }); }, cancel: () => { faceDrag = null; tr.derivePreview = null; } };
  };
  const padAt = (v) => `${((v + 1) / 2) * 100}%`, padTop = (v) => `${((1 - v) / 2) * 100}%`;
  const depthFace = (m) => (partOf(m) ? partWord(partOf(m)) : m === 'fusion' ? 'mix' : m);
  const FUSED_TIP = 'Drag to move the fusion pad\nClick for the full pad and the depth';
  const fusedWhy = $derived(padOn ? '' : 'The mix only applies when the source is Fused');
  let fusedOpen = $state(''), fusedBtn = $state(null);   // open = where its group is drawn (row, editor), as Pair's

  // ---- the level lines of the pick run's shots (visible), in pos: a knots shot's knots, a seated auto shot's level where its points
  //      ride (its knots: where a drag starts from); and their knot handles ----
  const curves = $derived.by(() => {
    if (!pickRun || !tr.ghost(pickRun.id)?.visible || !pickRun.range) return [];
    const p = pickRun.points || pickRun.points0, out = [];
    tr.scenes.forEach((s, i) => {
      const t0 = Math.max(s.start_ms, pickRun.range.start), t1 = Math.min(s.end_ms, pickRun.range.end), w0 = t1 > t0 ? tr.whereOf(i, pickRun.id) : null;
      const mid = w0?.level === 'knots' && w0.knots.length ? w0.knots : w0?.level === 'auto' && p ? levelLine(p.at, p.pos, t0, t1) : null;
      if (mid?.length) out.push({ i, t0, t1, mid, lo: 0, span: 100, fns: [spline(mid)] });
    });
    return out;
  });
  const vY = (c, v) => Y((v - c.lo) / c.span);
  const yV = (c, y) => c.lo + c.span * unY(y);   // inverse of Y
  /** The knots a shot's level is edited from: its knots in knots mode, else the auto line's. */
  const knotsOf = (c) => c.mid.map((p) => [...p]);
  function handles() {
    const out = [];
    curves.forEach((c, ci) => (c.mid || []).forEach(([t, v], j) => { const x = msToX(app.view, w, t); if (x >= -8 && x <= w + 8) out.push({ x, y: vY(c, v), ci, j }); }));
    return out;
  }
  function hitKnot(x, y) { const hs = handles(), i = nearestHandle(hs, x, y, 8); return i >= 0 ? hs[i] : null; }
  /** The level curve within 6 px of (x, y): {ci, t, v} or null. */
  function hitCurve(x, y) {
    const t = xToMs(app.view, w, x);
    for (let ci = 0; ci < curves.length; ci++) {
      const c = curves[ci];
      if (!c.fns[0] || t < c.t0 || t > c.t1) continue;
      const v = c.fns[0](t);
      if (Math.abs(vY(c, v) - y) <= 6) return { ci, t, v };
    }
    return null;
  }

  // ---- painting: effects only schedule; paint() reads current state once per animation frame ----
  // paw-unuy, raw vs script on the combined lane: the runs' traces (the tracked signal) are dotted and faint under the lane's own
  // line, as every ghost there is dashed; the line with points is the script there (the live result where a shot is not baked, the baked points where it is)
  const TRACE = { lw: 1, alpha: 0.55, dash: [2, 2] };
  let raf = 0;
  $effect(() => {
    w; h; themeTick; gv.ghostView; gv.playing; tr.selectedId; tr.progress; tr.sceneInfo; tr.runs; tr.tick; tr.live; app.view; playheadFrameStart(app.player); app.doc.range; app.doc.ghosts;
    curves; peek; tr.knotSel; tr.laneFocused; repeatsOf(app); lineWidthsKey();
    if (!raf) raf = requestAnimationFrame(paint);
  });
  $effect(() => () => { cancelAnimationFrame(raf); cancelAnimationFrame(knotRaf); });
  function paint() {
    raf = 0;
    if (!canvas || !w || !h) return;
    const d = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const vis = visibleRuns(), sel = tr.selected;
    const layers = (gv.showsSignal() ? vis : []).map((r) => { if (r.mod) { const mm = modMeasure(r); return mm ? { id: r.id, color: r.color, t: mm.t, v: mm.v, lw: 1, dash: TRACE.dash, alpha: sel && r.id !== sel.id ? 0.45 : 0.9 } : null; }   // paw-ef73.26: a modifier's own run: its measure, thin, over its range
      const { pat: _p, ppos: _q, ...L } = layerOf(r); return { ...L, dim: !!sel && r.id !== sel.id, ...(embedded ? TRACE : {}), ...(r.derived ? { dash: [6, 4] } : {}) }; }).filter(Boolean);   // paw-ef73.33: a derived run dashed
    const k = sel ? layers.findIndex((L) => L.id === sel.id) : -1;
    if (k >= 0) layers.push(layers.splice(k, 1)[0]);   // selected on top
    // a hovered pair chip (Pair): that channel in front, a preview of the pick
    const pc = peek && peek !== picked && pickRun ? (peek === 'primary' ? pickRun.samples : pickRun.channels[peek] || relChannels(pickRun, [peek], { aspect: tr.aspect })?.[peek]) : null;
    if (pc) layers.push({ color: tok(chipColor(peek) || 'var(--tx-hi)'), t: pc.t, v: pc.scaled || pc.v, lw: 1.5, alpha: 0.9, dash: [6, 3] });
    // level curves dashed (sampled every ~3 px of the shot's visible part)
    const a = app.view.start, b = a + app.view.span, line = tok('var(--tx-hi)');
    for (const c of curves) {
      const t0 = Math.max(a, c.t0), t1 = Math.min(b, c.t1);
      if (t1 <= t0) continue;
      const n = Math.max(8, Math.min(800, Math.ceil(((t1 - t0) / app.view.span) * w / 3)));
      c.fns.forEach((f, q) => {
        if (!f) return;
        const t = new Float64Array(n + 1), v = new Float32Array(n + 1);
        for (let i = 0; i <= n; i++) { t[i] = t0 + ((t1 - t0) * i) / n; v[i] = (f(t[i]) - c.lo) / c.span; }
        layers.push(q ? { color: line, t, v, lw: 1, alpha: 0.6, dash: [2, 3] } : { color: line, t, v, lw: 1.25, alpha: 0.85, dash: [6, 3] });
      });
    }
    // the selected run's stitches (runs-channel.js stitchPoints): each join between two scenes' points, dashed like a run ghost, in pos
    if (sel?.stitches?.length && vis.includes(sel)) for (const s of sel.stitches) layers.push({ color: sel.color, t: [s.t0, s.t1], v: [s.p0 / 100, s.p1 / 100], lw: 1.25, alpha: 0.9, dash: [4, 3] });
    const cc = tr.camCompare;   // a camera control is being dragged: the same signal with no camera removal, dashed (paw-a3n)
    if (cc) layers.push({ color: tok('var(--tx-mut)'), t: cc.t, v: cc.v, lw: 1.25, alpha: 0.9, dash: [4, 3] });
    if (tr.live) layers.push({ color: tok(LIVE_COLOR), t: tr.live.frames.t, v: tr.live.frames.v });
    const marks = [...vis.flatMap((r) => r.events.filter((e) => e.end_ms == null).map((e) => ({ t: e.t_ms, label: e.label, color: r.color }))), ...tr.cycleMarks, ...seeds()];
    // the span labels' bands (a span kind the app does not know, from an older run, is not drawn)
    const bands = (sel?.events || []).filter((e) => e.end_ms != null && SPAN_COLOR[e.kind] && e.kind !== 'climax' && e.kind !== 'orgasm')   // an older run's climax / orgasm label: a flag that changed no point, over the Orgasm modifier
     .map((e) => ({ t0: e.t_ms, t1: e.end_ms, label: e.label || e.kind, color: tok(SPAN_COLOR[e.kind]) }));
    for (const r of vis) if (r.derived) bands.push({ t0: r.range.start, t1: r.range.end, label: `${r.name} · ${r.derived.what}${tr.isLiveFill(r) ? '' : ' · detached'}`, color: r.color });   // paw-ef73.33: what it is, over it
    for (const l of pickRun?.low || []) bands.push({ t0: l.t0, t1: l.t1, label: 'low confidence: Fill', color: tok('var(--warn-ink)') });   // paw-e3i strokes.js
    // paw-bh2: an older run tracked one way from its seed marks it
    if (sel?.seedMs != null && vis.includes(sel)) marks.push({ t: sel.seedMs, label: `seed (${sel.direction})`, color: sel.color, force: true });
    const cr = sel && vis.includes(sel) && sel.confidence ? sel : vis.find((r) => r.confidence);
    const r = app.doc.range;
    ctx.clearRect(0, 0, w, h);   // (the combined lane: drawLane clears its plot only; the edge band under it is drawn below)
    const lit = (L) => ({ ...L, color: tok(L.color) });   // a run's color is a 'var(--series-x)' token: the canvas needs the literal
    drawLane(ctx, w, embedded ? ph : h, app.view, layers.map(lit), { dur: app.durationMs, playhead: playheadFrameStart(app.player), range: r ? { start: r.t0, end: r.t1 } : null, marks: marks.map(lit), bands: bands.map(lit),
      confidence: cr ? { ...cr.confidence, color: tok(cr.color) } : null, ...(embedded ? { bare: true, y: Y, left: GUTTER_W } : {}) });
    // paw-na9u: the Detail's points as the device draws them (stroke-shape.js renderScript, the generic smooth device: a move
    // from rest to rest is an S, a point inside a move is passed smoothly) over the trace, so a point shows why it is there
    const fit = renderFit();
    if (fit) {
      ctx.strokeStyle = tok('var(--tx-hi)'); ctx.globalAlpha = embedded ? 0.45 : 0.75; ctx.lineWidth = 1.25; ctx.setLineDash([2, 3]);
      ctx.beginPath(); fit.forEach(([x, y], k) => (Number.isNaN(y) ? 0 : k && !Number.isNaN(fit[k - 1][1]) ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    canvas.dataset.renderFit = fit ? String(fit.length) : '0';
    // paw-e3i: why each point of a new-strokes scene exists: a detail point a small square, a speed-clamped one a triangle
    for (const m of whyMarks()) {
      ctx.fillStyle = m.why === 'clamped' ? tok('var(--warn-ink)') : tok('var(--tx-hi)');
      ctx.beginPath();
      if (m.why === 'clamped') { ctx.moveTo(m.x, m.y - 4); ctx.lineTo(m.x + 4, m.y + 3); ctx.lineTo(m.x - 4, m.y + 3); ctx.closePath(); ctx.fill(); }
      else if (m.why === 'detail' || m.why === 'mid' || m.why === 'shoulder') ctx.fillRect(m.x - 2, m.y - 2, 4, 4);
      else if (m.why === 'hold') ctx.fillRect(m.x - 4, m.y - 1, 8, 2);
      else { ctx.arc(m.x, m.y, 2.5, 0, 6.2832); ctx.fill(); }
    }
    // paw-izk: where a shot or an area overrides its scene's Detail, a thin strip along the top
    ctx.fillStyle = tok('var(--series-yellow)');
    for (const o of tr.allDetailOverrides) { const x0 = Math.max(0, msToX(app.view, w, o.t0)), x1 = Math.min(w, msToX(app.view, w, o.t1)); if (x1 > x0) ctx.fillRect(x0, 0, Math.max(1, x1 - x0), 3); }
    // paw-e3i: a scene on the fused signal shows who carries it: a stacked strip of the parts' weights per 2 s window
    const fz = pickRun?.channels?.fused?.info;
    if (fz && pickRun.sceneChannels) pickRun.sceneChannels.forEach((c, k) => {
      const inf = c === 'fused' && fz[k];
      if (!inf) return;
      const col = Object.fromEntries(inf.candidates.map((x) => [x.id, semPaint(x.parts[0])]));
      for (const win of inf.windows) {
        const x0 = msToX(app.view, w, win.t), x1 = msToX(app.view, w, win.t1);
        if (x1 < 0 || x0 > w) continue;
        let y = (embedded ? ph : h) - 1;
        for (const [id, sh] of Object.entries(win.w).sort((a, b) => b[1] - a[1])) { const hh = 6 * sh, y0 = Math.round(y - hh), y1 = Math.round(y); ctx.fillStyle = col[id]; ctx.globalAlpha = 0.85; if (y1 > y0) ctx.fillRect(x0, y0, Math.max(1, x1 - x0), y1 - y0); y -= hh; }   // whole px: a share's rounding noise is no half-lit row
        ctx.globalAlpha = 1;
      }
    });
    // knot handles (the CurveEditor dot): hollow; the clicked one filled
    const ks = tr.knotSel;
    ctx.lineWidth = 1.5; ctx.strokeStyle = line;
    for (const hd of handles()) {
      const on = !!ks && ks.i === curves[hd.ci].i && ks.j === hd.j;
      ctx.beginPath(); ctx.arc(hd.x, hd.y, on ? 4.5 : 3.5, 0, 6.2832);
      ctx.fillStyle = on ? line : tok('var(--bg-card)'); ctx.fill(); ctx.stroke();
    }
  }

  // ---- interaction: wheel = zoom at cursor (shift / horizontal = pan), drag = pan, click = seek, double-click = fit;
  //      on a level curve: knot drag / double-click adds / right-click removes ----
  let press = null, knotDrag = null, knotEdge = null, knotRaf = 0, cursor = $state('crosshair');
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function down(e) {
    if (e.button === 1) { e.preventDefault(); canvas.setPointerCapture(e.pointerId); press = { x: e.clientX, view: app.view, moved: true }; return; }   // middle-drag pans, as on every row (paw-ef73.7)
    if (e.button !== 0) return;
    leave(); canvas.setPointerCapture(e.pointerId);
    const [x, y] = at(e), hk = hitKnot(x, y);
    if (hk) { startKnot(e, x, y, hk); return; }
    if (tr.knotSel) tr.knotSel = null;
    press = { x: e.clientX, view: app.view, moved: false };
  }
  /** A press on knot hk: it is selected (the canvas focused, so Delete is the knot's) and dragged. -> false with no run picked. */
  function startKnot(e, x, y, hk) {
    const c = curves[hk.ci];
    if (!pickRun) return false;
    canvas.focus({ preventScroll: true });
    tr.knotSel = { i: c.i, j: hk.j, id: pickRun.id };
    knotDrag = { i: c.i, id: pickRun.id, j: hk.j, c, knots0: knotsOf(c), p0: { x, y }, h0: { x: hk.x, y: hk.y }, gain: e.shiftKey ? FINE : GAIN, moved: false, knots: null };
    knotEdge = edgeFollow({ app, el: canvas, step: () => knotDrag?.e && dragKnot(knotDrag.e), x0: e.clientX });   // past the edge the view follows (paw-g1zq)
    cursor = 'grabbing';
    return true;
  }
  // paw-unuy: the combined lane's gestures of this layer (lanes/LaneView.svelte asks where none of its points / handles is). A knot:
  // drag it, double-click the curve = a knot, right-click a knot = remove it; a seed mark's label: click = its frame; the hover
  // words (why a point is there, a seed mark); right-click elsewhere: the lane's menu plus the run's Detail, Use as a reference…
  // and the span labels' ranges. Everything else (seek, box select, add a point, pan, zoom) is the lane's own.
  const claim = {
    down(e) {
      const [x, y] = at(e), hk = hitKnot(x, y);
      leave();
      if (hk) return startKnot(e, x, y, hk);
      if (tr.knotSel) tr.knotSel = null;
      const sm = seedHit(seeds(), x, y, (t) => msToX(app.view, w, t), { maxY: SEED_Y });
      if (sm) { press = { seed: sm }; return true; }
      return false;
    },
    move(e) { if (knotDrag) moveKnot(e); },
    up(e) {
      if (knotDrag) { up(e); return; }
      const p = press; press = null;
      if (p?.seed) app.player.seek(p.seed.t, { exact: true });
    },
    cancel() { press = null; cancel(); },
    hover(e) {
      hover(e);
      if (cursor === 'crosshair' && !whyTip && shaftOn && shaftData) {   // the layered shaft data's state strip (the lane's top): its frame in words
        const [x, y] = at(e), c = y <= SHAFT_Y ? shaftCells.find((q) => x >= q.x && x < q.x + 6) : null;
        if (c) { whyTip = { x, y: 48, text: c.text }; return 'help'; }
      }
      return cursor === 'crosshair' && !whyTip ? null : cursor;
    },
    leave,
    /** F1: a knot of the level curve, a seed frame's label, a hatch, a shaft cell; null: the lane's own answer */
    help(e) {
      const [x, y] = at(e);
      if (hitKnot(x, y)) return 'runs.knot';
      if (seedHit(seeds(), x, y, (t) => msToX(app.view, w, t), { maxY: SEED_Y })) return 'shots.seed';
      if (y <= 8 && hatchAt(tr.lowConf, xToMs(app.view, w, x))) return 'shots.unsure';
      return shaftOn && shaftData && y <= SHAFT_Y && shaftCells.some((q) => x >= q.x && x < q.x + 6) ? 'runs.shaft' : null;
    },
    /** paw-tx09c: a knot a press at (x, y) would take (the lane's px): the stroke-window layers over it yield (LaneView geom.pointAt) */
    knotAt: (x, y) => !!pickRun && !!hitKnot(x, y),
    dbl(e) { const [x, y] = at(e); if (hitKnot(x, y) || !hitCurve(x, y)) return false; dbl(e); return true; },
    menu(e) {
      const [x, y] = at(e);
      if (hitKnot(x, y)) { menu(e); return true; }
      const t = xToMs(app.view, w, x);
      return runItems(t);
    },
  };
  const SHAFT_Y = 9;   // the layered shaft data's state strip, in the lane's top padding (ShaftData `layered`)
  const SEED_Y = 30;   // a seed mark's label row (lib/lane.js drawLane: marks labeled at the top); below it the lane's own
  function move(e) {
    if (knotDrag) { moveKnot(e); return; }
    if (!press) { hover(e); return; }
    const dx = e.clientX - press.x;
    if (Math.abs(dx) > 3) press.moved = true;
    if (press.moved) app.setView(panBy(press.view, dx, w, app.durationMs));
  }
  function moveKnot(e) { knotDrag.e = e; dragKnot(e); knotEdge?.move(e.clientX); }
  function dragKnot(e) {
    const d = knotDrag, [x, y] = at(e), g = e.shiftKey ? FINE : GAIN;
    const pos = () => ({ x: d.h0.x + (x - d.p0.x) * d.gain, y: d.h0.y + (y - d.p0.y) * d.gain });
    if (!d.moved && Math.hypot(x - d.p0.x, y - d.p0.y) < 3) return;
    d.moved = true;
    if (g !== d.gain) { d.h0 = pos(); d.p0 = { x, y }; d.gain = g; }   // a gain change re-anchors: no jump
    const p = pos(), K = d.knots0, gap = 20;
    const t = Math.round(Math.min(d.j + 1 < K.length ? K[d.j + 1][0] - gap : d.c.t1, Math.max(d.j ? K[d.j - 1][0] + gap : d.c.t0, xToMs(app.view, w, p.x))));
    d.knots = K.map((q, j) => (j === d.j ? [t, +yV(d.c, Math.min(embedded ? ph : h, Math.max(0, p.y))).toPrecision(6)] : q));   // paw-3zfx: the plot, not the band under it
    if (!knotRaf) knotRaf = requestAnimationFrame(() => { knotRaf = 0; if (knotDrag?.knots) strokes(knotDrag.i, { level: 'knots', knots: knotDrag.knots }, { commit: false, id: knotDrag.id }); });
  }
  function up(e) {
    if (knotDrag) {
      knotEdge?.stop(); knotEdge = null;
      const d = knotDrag; knotDrag = null; cancelAnimationFrame(knotRaf); knotRaf = 0; cursor = 'crosshair';
      if (d.knots) strokes(d.i, { level: 'knots', knots: d.knots }, { id: d.id, label: 'Where: knot moved' });   // the release: one undo step
      return;
    }
    if (press && !press.moved) { const x = e.clientX - canvas.getBoundingClientRect().left, sm = seedAt(x); app.player.seek(sm ? sm.t : xToMs(app.view, w, x), { exact: true }); }   // a click on a seed mark lands on its frame
    press = null;
  }
  function cancel() {
    if (!knotDrag) { press = null; return; }
    knotEdge?.stop(true); knotEdge = null;
    const d = knotDrag; knotDrag = null; cancelAnimationFrame(knotRaf); knotRaf = 0; cursor = 'crosshair';
    if (d.knots) tr.derivePreview = null;
  }
  function dbl(e) {
    const [x, y] = at(e), hc = hitKnot(x, y) ? null : hitCurve(x, y);
    if (!hc) { app.setView({ start: 0, span: app.durationMs }); return; }
    const c = curves[hc.ci];
    if (!pickRun) return;
    const knots = [...knotsOf(c).filter((p) => Math.abs(p[0] - hc.t) > 20), [Math.round(hc.t), Math.round(hc.v * 10) / 10]].sort((p, q) => p[0] - q[0]);
    strokes(c.i, { level: 'knots', knots }, { id: pickRun.id, label: 'Where: knot added' });
    canvas.focus({ preventScroll: true });
    tr.knotSel = { i: c.i, j: knots.findIndex((p) => p[0] === Math.round(hc.t)), id: pickRun.id };
  }
  /** paw-e82: on the run at t, its Detail (the shot under the pointer); paw-qynw: Use as a reference… */
  function runItems(t) {
    const i = tr.scenes.findIndex((s) => t >= s.start_ms && t < s.end_ms), st = tr.referenceStretch(t);
    const ref = { label: 'Use as a reference…', help: 'tracking-reference#keep-a-stretch-as-a-reference/use-as-a-reference', disabled: !!st.why, tip: st.why ? st.why.replace(/^Use as a reference: /, '') : `${fmtTime(st.t0)}–${fmtTime(st.t1)} of run #${st.run.n}: strike out the bad regions, Enter saves`, run: () => tr.startReference(t) };
    const pr = tr.runAtTime(t), split = pr ? { ...splitItem(tr, { run: pr.id }, t), label: `Split ${tr.nameOf(pr.id)} here` } : null;   // paw-m477k
    return [...detailMenu(tr, i), ...(tr.runs.length ? [{ separator: true }, ref, ...(split ? [split] : [])] : [])];   // (the lane's own menu, appended after these, has the Runs submenu: lanes/commands.js)
  }
  function menu(e) {
    const [x, y] = at(e), hk = hitKnot(x, y);
    if (!hk) {
      const t = xToMs(app.view, w, x), items = runItems(t);
      if (items.length) showContextMenu(e, items, { source: canvas });
      return;
    }
    e.preventDefault();
    const c = curves[hk.ci];
    if (!pickRun) return;
    const rest = knotsOf(c).filter((_, j) => j !== hk.j);
    tr.knotSel = null;
    strokes(c.i, rest.length ? { level: 'knots', knots: rest } : { level: undefined, knots: null }, { id: pickRun.id, label: 'Where: knot removed' });
  }
  // paw-e3i: the points of the picked run where the new strokes step made them, with why (lane coordinates)
  const WHY = { turn: 'a turn of the stroke (top or bottom)', mid: 'midpoint: slow then fast, or fast then slow (Detail)', shoulder: 'shoulder: eases into or out of the turn (Detail)', hold: 'hold: the motion pauses at this turn (Detail)', detail: 'Free detail: the path bends past the tolerance here', clamped: 'turn shortened to stay under the max speed', end: 'the end of the signal (a gap or the shot edge)' };
  function whyMarks() {
    const r = pickRun, wy = r?.whys;
    if (!wy || !tr.ghost(r.id)?.visible) return [];
    const a = app.view.start, b = a + app.view.span, out = [], on = playedIn(tr.runRanges, r.id, a, b);   // a split's other half, a deleted piece: not this run's points
    for (let k = 0; k < r.points.at.length; k++) {
      const t = r.points.at[k];
      if (!on.some((x) => t >= x.a && t <= x.b)) continue;
      const j = wy.at.indexOf(t);
      if (j >= 0) out.push({ t, x: msToX(app.view, w, t), y: Y(r.points.pos[k] / 100), why: wy.why[j], pos: r.points.pos[k], by: wy.by?.[j] || '' });
    }
    return out;
  }
  /** paw-na9u: the shown run's points rendered by the generic device model over the view (one sample per 2 px), as [x, y] (y NaN where it does not play); null
   *  when its points carry no Detail (whyMarks shows nothing). */
  function renderFit() {
    const r = pickRun;
    if (!r?.whys || !tr.ghost(r.id)?.visible || r.points.at.length < 2) return null;
    const a = app.view.start, b = a + app.view.span, P = r.points, k0 = Math.max(0, lowerBound(P.at, a) - 1), k1 = Math.min(P.at.length, lowerBound(P.at, b) + 2);
    if (k1 - k0 < 2) return null;
    const pts = [];
    for (let k = k0; k < k1; k++) pts.push({ at: P.at[k], pos: P.pos[k] });
    const t0 = Math.max(a, pts[0].at), t1 = Math.min(b, pts[pts.length - 1].at), n = Math.max(2, Math.ceil(((t1 - t0) / app.view.span) * w / 2));
    if (!(t1 > t0)) return null;
    const on = playedIn(tr.runRanges, r.id, t0, t1), inOn = (t) => on.some((x) => t >= x.a && t <= x.b);
    const ts = Array.from({ length: n + 1 }, (_, i) => t0 + ((t1 - t0) * i) / n), ys = renderScript(pts, ts);
    return ts.map((t, i) => [msToX(app.view, w, t), inOn(t) ? Y(ys[i] / 100) : NaN]);
  }
  let whyTip = $state(null);   // {x, y, text}: the point under the pointer and why it exists
  // the frame each visible run's painted groups were seeded on (seed-marks.js), and where its picture repeats inside the run
  const seeds = () => visibleRuns().flatMap((r) => seedMarks(seedTimes(r, tr.scenes).filter((t) => r.seedMs == null || Math.abs(t - r.seedMs) > 1), repeatsOf(app), gridOf(app.player), r.range, r.color, document.documentElement.dataset.theme === 'light'));
  const seedAt = (x) => seeds().find((m) => Math.abs(msToX(app.view, w, m.t) - x) <= 4) ?? null;
  function hover(e) {
    const [x, y] = at(e), hk = hitKnot(x, y);
    cursor = hk ? 'grab' : 'crosshair';
    const m = whyMarks().find((q) => Math.hypot(q.x - x, q.y - y) <= 6), sm = !m && !hk ? (embedded ? seedHit(seeds(), x, y, (t) => msToX(app.view, w, t), { maxY: SEED_Y }) : seedAt(x)) : null;
    whyTip = m ? { x: m.x, y: m.y, text: `${(m.t / 1000).toFixed(2)} s · pos ${m.pos}: ${WHY[m.why] || m.why}${m.by ? ` (${m.by} agree)` : ''}` } : sm ? { x: msToX(app.view, w, sm.t), y: 14, text: sm.tip } : null;
    if (sm) cursor = 'pointer';
    // paw-hrsk: what a hatch is, in plain words, on its top edge
    const lc = !whyTip && y <= 8 ? hatchAt(tr.lowConf, xToMs(app.view, w, x)) : null;
    if (lc) whyTip = { x, y: 44, text: hatchTip(lc) };
  }
  function leave() { whyTip = null; }
  $effect(() => {
    const c = canvas;
    if (!c) return;
    const wheel = (e) => {
      e.preventDefault();
      const x = e.clientX - c.getBoundingClientRect().left;
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) app.setView(panBy(app.view, -(e.deltaX || e.deltaY), w, app.durationMs));
      else app.setView(zoomAt(app.view, xToMs(app.view, w, x), Math.exp(e.deltaY * 0.0015), app.durationMs));
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  });

  const L = (ms) => ((ms - app.view.start) / app.view.span) * 100 + '%';
  const W = (ms) => (ms / app.view.span) * 100 + '%';
  const sel = $derived(tr.selected);
  /** paw-bg90: which scenes' direction glyph shows: centered in its button, 7 px wide, thinned (lod.js thin, flipped scenes
   *  first); a hidden glyph's button keeps its fill and its press. */
  const signGlyphs = $derived.by(() => {
    if (!sel?.scenes || !w) return [];
    const xc = (sc) => (((sc.start_ms + sc.end_ms) / 2 - app.view.start) / app.view.span) * w;
    return thin(sel.scenes.map((sc, i) => ({ x0: xc(sc) - 3.5, x1: xc(sc) + 3.5, pri: sel.flips.includes(i) ? 1 : 0, skip: ((sc.end_ms - sc.start_ms) / app.view.span) * w < 6 })), 1);
  });
  const flipKey = $derived(app.commands.keysFor('track.flipAtPlayhead')?.[0] || 'F');
  // paw-azd: what the shaft (how much is inside) says about scene i of the run's direction
  const shaftNote = (r, i) => { const d = shaftDirection(r, i); return d ? ` · ${directionText(d, flipKey)}` : ''; };
  // paw-s80k: a shot on a signal of its own (Smart stroke, the source chip) plays the way up its scene's channel did
  const matchNote = (r, i) => { const t = matchText(r.match?.[i], flipKey); return t ? ` · ${t}` : ''; };

  // ---- paw-57ve: polarity stretches on the direction strip (lib/polarity.js; tr.flipsOf / setRunFlips). A drag along a
  //      scene = that stretch flipped (xor: over a flipped part it un-flips), a click still flips the scene. A stretch:
  //      click = select (Delete removes), body drag = move, ends drag = trim, double-click an end = to the shot's edge,
  //      right-click = its options. Live while dragged (the preview), one undo step on release. ----
  const stretches = $derived(sel && ctl.has('flips') ? tr.flipsOf(sel).filter(([u, v]) => v > app.view.start && u < app.view.start + app.view.span) : []);
  let polSel = $state(null), polDrag = null, polRaf = 0, stripEl = $state(null), stripSwallow = false;
  const stripT = (e) => xToMs(app.view, w, e.clientX - stripEl.getBoundingClientRect().left), stripMs = (e) => app.player.snap(stripT(e));
  /** The run scene of the selected run under t: its bounds inside the run. */
  const sceneSpan = (t) => { const k = sceneAt(sel.scenes, t), s = sel.scenes[k]; return s ? [Math.max(s.start_ms, sel.range.start), Math.min(s.end_ms, sel.range.end), k] : null; };
  const polSign = (st) => { const k = sceneAt(sel.scenes, (st[0] + st[1]) / 2); return k >= 0 ? -effSign(sel, k) : -1; };
  const polTip = (st) => `Flipped stretch ${fmtTime(st[0])} to ${fmtTime(st[1])}: direction ${polSign(st) > 0 ? '+' : '−'} here\nMirrored about the shot's range; the joins stay smooth\nClick selects; Delete removes it\nDrag the body to move it, an end to trim\nDouble-click an end: to the shot's edge`;
  /** A drag's preview step (once per animation frame). */
  function polPut(list) {
    polDrag.list = list;
    if (!polRaf) polRaf = requestAnimationFrame(() => { polRaf = 0; if (polDrag?.list) tr.setRunFlips(polDrag.run, polDrag.list, { commit: false }); });
  }
  function polEnd(e, label) {
    const d = polDrag;
    polDrag = null; cancelAnimationFrame(polRaf); polRaf = 0;
    if (!d) return;
    if (d.list && e?.type === 'pointerup') { stripSwallow = true; setTimeout(() => (stripSwallow = false), 0); tr.setRunFlips(d.run, d.list, { label }); if (d.to) polSel = d.to; }
    else if (d.list) tr.flipPreview = null;   // canceled: nothing written
  }
  /** A press on a scene of the strip: a drag flips the stretch dragged over (frame-snapped, inside that scene). */
  function stripDown(e) {
    if (e.button !== 0 || !sel || !stripEl) return;
    const t0 = stripMs(e), sp = sceneSpan(t0), el = e.currentTarget, x0 = e.clientX;
    if (!sp) return;
    el.setPointerCapture(e.pointerId);
    polDrag = { run: sel.id, list0: tr.flipsOf(sel), list: null };
    const mv = (ev) => {
      if (!polDrag || (!polDrag.list && Math.abs(ev.clientX - x0) < 4)) return;
      const t1 = stripMs(ev), a = Math.max(sp[0], Math.min(t0, t1)), b = Math.min(sp[1], Math.max(t0, t1));
      if (b > a) polPut(xorFlips(polDrag.list0, a, b));
    };
    followDrag({ app, el: stripEl, e, mv, done: (ev) => polEnd(ev, 'Flip a stretch') });
  }
  const others = (st) => tr.flipsOf(sel).filter((x) => x[0] !== st[0] || x[1] !== st[1]);
  /** body drag = move (kept inside its scene); a press that does not move stays a click (select) */
  function polBodyDown(e, st) {
    if (e.button !== 0 || !sel) return;
    e.stopPropagation();
    const el = e.currentTarget, x0 = e.clientX, len = st[1] - st[0], sp = sceneSpan((st[0] + st[1]) / 2), at0 = stripT(e);
    if (!sp) return;
    el.setPointerCapture(e.pointerId);
    const rest = others(st);
    polDrag = { run: sel.id, list: null, to: null };
    const mv = (ev) => {
      if (!polDrag || (!polDrag.list && Math.abs(ev.clientX - x0) < 4)) return;
      const a = Math.max(sp[0], Math.min(sp[1] - len, app.player.snap(st[0] + stripT(ev) - at0)));
      polDrag.to = { t0: a, t1: a + len };
      polPut([...rest, [a, a + len]]);
    };
    followDrag({ app, el: stripEl, e, mv, done: (ev) => polEnd(ev, 'Move a flipped stretch') });
  }
  /** an end dragged = trimmed (at least a frame long, inside its scene) */
  function polEdgeDown(e, st, side) {
    if (e.button !== 0 || !sel) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, sp = sceneSpan((st[0] + st[1]) / 2), fm = app.player.frameMs || 1000 / 30, x0 = e.clientX;
    if (!sp) return;
    el.setPointerCapture(e.pointerId);
    const rest = others(st);
    polDrag = { run: sel.id, list: null, to: null };
    const mv = (ev) => {
      if (!polDrag || (!polDrag.list && Math.abs(ev.clientX - x0) < 2)) return;
      const t = stripMs(ev), to = side ? [st[0], Math.min(sp[1], Math.max(st[0] + fm, t))] : [Math.max(sp[0], Math.min(st[1] - fm, t)), st[1]];
      polDrag.to = { t0: to[0], t1: to[1] };
      polPut([...rest, to]);
    };
    followDrag({ app, el: stripEl, e, mv, done: (ev) => polEnd(ev, 'Trim a flipped stretch') });
  }
  /** to the shot's edge on that side (the usual "from here to the end of the shot is upside down") */
  function polExtend(st, side) {
    const sp = sel && sceneSpan((st[0] + st[1]) / 2);
    if (!sp) return;
    const to = side ? [st[0], sp[1]] : [sp[0], st[1]];
    tr.setRunFlips(sel.id, [...others(st), to], { label: side ? 'Flipped stretch to the end of the shot' : 'Flipped stretch from the start of the shot' });
    polSel = { t0: to[0], t1: to[1] };
  }
  function polRemove(st) { if (polSel?.t0 === st[0] && polSel?.t1 === st[1]) polSel = null; tr.setRunFlips(sel.id, others(st), { label: 'Remove a flipped stretch' }); }
  function polKey(e, st) {
    if (['Delete', 'Backspace'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); polRemove(st); }
    else if (e.key === 'Escape' && polSel) { e.stopPropagation(); polSel = null; }
  }
  const polItems = (st) => [{ label: 'Extend to the start of the shot', run: () => polExtend(st, 0) }, { label: 'Extend to the end of the shot', run: () => polExtend(st, 1) }, { label: 'Remove', shortcut: 'Delete', run: () => polRemove(st) }];

  // ---- paw-wg2d: anchors (lib/anchors.js): a mark per anchor at its frame. One that says a depth sits as high as its pos (fully out at the
  //      top, fully in at the bottom), one that marks a turn alone on the line itself, a triangle to the side the stroke comes from. Drag = move it frame by frame inside its shot (the fused
  //      trace follows live, one undo step on release); click = go to its frame (then Delete removes it, as a flipped stretch);
  //      right-click = its options ----
  const anchorMarks = $derived(tr.anchors.filter((a) => a.ms >= app.view.start && a.ms <= app.view.start + app.view.span));
  let anchorDrag = null, anchorRaf = 0;
  const anchorKey = (a) => app.commands.keysFor(anchorCmd(a))?.[0] || '';
  const anchorTip = (a) => [`Anchor: ${anchorWord(a)} at ${fmtTime(a.ms)} (shot ${shotLabel(tr.scenes, a.shot)})`, a.pos === 50 ? 'The script reads the middle here' : a.turn ? 'The stroke turns here, its depth stays' : `The stroke turns here, ${anchorWord(a)}`,
    'Drag moves it; click goes there; Delete removes it', anchorKey(a) ? `${anchorKey(a)} on its frame also removes it` : ''].filter(Boolean).join('\n');
  const anchorLevel = (a) => { const y = a.turn ? posAt(app.script || [], a.ms) : a.pos; return Number.isFinite(y) ? y : a.pos; };
  const anchorTop = (pos) => (embedded ? `${posToY(ph, pos)}px` : `${6 + (1 - pos / 100) * Math.max(0, h - 12)}px`);   // combined lane: on the points' scale
  function anchorDown(e, a) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget, x0 = e.clientX, left = canvas.getBoundingClientRect().left;
    el.setPointerCapture(e.pointerId);
    anchorDrag = { a, to: null };
    const mv = (ev) => {
      if (!anchorDrag || (anchorDrag.to == null && Math.abs(ev.clientX - x0) < 3)) return;
      anchorDrag.to = xToMs(app.view, w, ev.clientX - left);
      if (!anchorRaf) anchorRaf = requestAnimationFrame(() => { anchorRaf = 0; if (anchorDrag?.to != null) tr.moveAnchor(anchorDrag.a, anchorDrag.to, { commit: false }); });
    };
    const done = (ev) => {
      const d = anchorDrag;
      anchorDrag = null; cancelAnimationFrame(anchorRaf); anchorRaf = 0;
      if (!d) return;
      if (d.to != null && ev.type === 'pointerup') tr.moveAnchor(d.a, d.to);
      else if (d.to != null) tr.cancelDerive();
      else if (ev.type === 'pointerup') { el.focus(); app.player.seek(d.a.ms); }
    };
    followDrag({ app, el: canvas, e, mv, done });
  }
  function anchorKeyDown(e, a) {
    if (['Delete', 'Backspace'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); tr.moveAnchor(a, null); }
    else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); }
  }
  // paw-5z78: a focused anchor (clicked) is the editor selection: left / right move it a frame inside its shot (one undo step each)
  const anchorItem = (k) => () => ({ nudge: (dx) => { const a = anchorMarks[k], g = gridOf(app.player); if (a && dx && g) tr.moveAnchor(a, frameTime(frameAt(a.ms, g) + dx, g)); } });
  const anchorItems = (a) => [...(a.pos === 50 ? [] : [{ type: 'checkbox', label: `Set the depth too (${a.pos ? 'fully out' : 'fully in'})`, checked: !a.turn, help: 'tracking-reference#direction-anchors-and-depth/anchor', run: () => tr.setAnchorDepth(a, !!a.turn) }]), { label: `Remove this anchor (${anchorWord(a)})`, help: 'tracking-reference#direction-anchors-and-depth/anchor', shortcut: 'Delete', run: () => tr.moveAnchor(a, null) }, { label: `Remove every anchor of shot ${shotLabel(tr.scenes, a.shot)}`, help: 'tracking-reference#direction-anchors-and-depth/anchor', run: () => tr.clearAnchors(a.shot) }];

  // ---- paw-o3o6t: on the Track tab the run piece's controls are one fixed row under the lane (`runRow`: never over the points)
  //      and are handed over (tr.runBar) to the Inspector's run piece (paw-igadz, timeline/InspectorPanel.svelte; a double-click on
  //      a run piece or its menu's "Every control of the shot" selects it and shows the Inspector), in this order: the run chip (bandRun:
  //      the picked run, else the one whose range plays at the shot; click = select it / the next run here, right-click = its
  //      range's menu), its direction (the F command), the pickers; the editor then the shot's band (editorBand: Adjust, the
  //      fusion panel, the shaft note and Detail) ----
  const barShot = $derived(pickRun ? pickScene : tr.editScene);
  const chipText = $derived.by(() => {
    const r = bandRun;
    if (!r) return '';
    if (pickRun && ctl.has('modifier')) return `#${tr.noOf(r)} · ${pickMod ? `${modLabel(pickMod.kind)} ${fmtTime(pickMod.t0)}–${fmtTime(pickMod.t1)}` : 'its modifier is gone'}`;
    return [`#${tr.noOf(r)}`, barShot >= 0 ? 'shot ' + shotLabel(tr.scenes, barShot) : 'run'].join(' · ');   // the tracker: in the tooltip
  });
  // paw-m477k: the runs that play in the shot (the chip's click steps through them); its tooltip <= 60 characters, the menu on right-click
  const shotRuns = $derived.by(() => { const s = tr.scenes[tr.editScene]; return s ? [...new Set(rangesIn(tr.runRanges, s.start_ms, s.end_ms).map((x) => x.run))] : []; });
  const modSpan = $derived(pickMod ? `${modLabel(pickMod.kind)} ${fmtTime(pickMod.t0)} to ${fmtTime(pickMod.t1)}` : 'Its modifier is gone');
  const chipTip = $derived(!bandRun ? '' : bandRun.mod ? `${modSpan}; this modifier's own run` : runChipTip(tr.nameOf(bandRun.id), heardHere(bandRun) ? 'plays' : 'not', shotRuns.length > 1) + (shotRuns.length > 1 ? '' : '\nClick opens its controls'));
  /** The run's piece in the shot the row edits: the selected one, else its range there. */
  const pieceOf = (r) => (piece?.run === r.id ? piece : (() => { const s = tr.scenes[barShot]; return s ? (tr.runRanges || []).find((x) => x.run === r.id && x.t0 < s.end_ms && x.t1 > s.start_ms) : null; })());
  /** Click: the run shown is selected; selected already, the next run that plays in the shot; the only one there: its controls
   *  in the Inspector. A modifier's own run: its modifier. */
  function runChipClick() {
    const cur = bandRun;
    if (!cur) return;
    if (cur.mod) { openMod(); return; }
    if (tr.selectedId !== cur.id) { tr.select(cur.id); return; }
    const k = shotRuns.indexOf(cur.id), p = pieceOf(cur);
    if (shotRuns.length > 1) tr.select(shotRuns[(k + 1) % shotRuns.length]);
    else if (p) openPiece(tr, p);
  }
  /** A modifier's own run: its modifier selected (the Inspector shows it), the playhead at its start. */
  function openMod() {
    if (!pickMod) return;
    selectFx(pickMod);
    app.player.seek(pickMod.t0, { exact: true });
    app.showPanel?.('timeline.inspector');
  }
  const trackAgain = () => trackMod(app, pickRun.mod, pickRun.tracker, { replace: pickRun.id });
  const modRunItems = () => [{ label: 'Open the modifier', help: 'interface#modifiers', disabled: !pickMod, tip: pickMod ? undefined : 'Its modifier is gone', run: openMod },
    { label: 'Track it again', help: 'tracking-reference#the-runs-controls/re-track', disabled: !pickMod, tip: pickMod ? 'From its seeds, replacing this run' : 'Its modifier is gone', run: trackAgain },
    { separator: true }, { label: `Delete run #${tr.noOf(pickRun)}`, help: 'tracking-reference#the-runs-controls/delete', tip: 'Undo brings it back', run: () => tr.removeRun(pickRun.id) }];
  /** Right-click: a modifier's own run: its items; else the menu of the piece the row acts on (the run strip's), on the row's shot, else the lane's run items there. */
  function runChipItems() {
    if (bandRun?.mod && pickRun?.mod) return modRunItems();
    const t = playheadFrameStart(app.player), rs = (tr.runRanges || []).filter((x) => x.run === bandRun?.id), at = rs.find((x) => x.id === piece?.id) || rs.find((x) => t >= x.t0 && t < x.t1) || rs[0];
    return at ? rangeItems(tr, at, t, pickScene) : runItems(t);
  }
  // the direction the button flips (tracking flipTarget: the selected piece's run in its shot, else where F acts, the run whose range
  // plays at the playhead), in words: as tracked; flipped = that scene flipped, or its time inside a flipped stretch (xor)
  const playAt = $derived.by(() => { tr.runs; return tr.flipTarget; });
  const inStretch = $derived(!!playAt && tr.flipsOf(playAt.r).some(([a, b]) => playAt.t >= a && playAt.t < b));
  const polFlipped = $derived(!!playAt && playAt.r.flips.includes(playAt.i) !== inStretch);
  const dirTip = $derived(!playAt ? 'Nothing to flip (no run plays at the playhead)' : `Flip ${tr.runShotText(playAt.r, playAt.i)} of #${tr.noOf(playAt.r)} (now ${polFlipped ? 'flipped' : 'as tracked'})`);
  const flipShown = () => { if (playAt) tr.flipScene(playAt.i, playAt.r); };   // the shot it names (F itself: the playhead's)
  const runGroups = $derived(!pickRun ? [{ key: 'hint', word: 'select a run', snip: gHint }]
    : ctl.has('modifier') ? [{ key: 'measure', word: 'what it measures', snip: gMeasure }, ...(ctl.has('correct') ? [{ key: 'correct', word: 'Correct its SAM mask', snip: gCorrect }] : []), { key: 'again', word: 'Re-track', snip: gAgain }, { key: 'delete', word: 'Delete', snip: gDelete }]
    : [{ key: 'reach', word: 'reach', snip: gReach }, { key: 'src', word: 'source', snip: gSrc }, { key: 'pair', word: 'Pair', snip: gPair }, { key: 'vs', word: 'measured against', snip: gVs },
      { key: 'fused', word: 'fused', snip: gFused }, { key: 'where', word: 'where', snip: gWhere }, { key: 'size', word: 'size', snip: gSize }]);
  // call 11: the row's groups he hides (right-click the row's empty space: "Show in the row"; setting tracking.rowGroups, the
  // shown keys; unset = all). Source and Reach always show; the Inspector's run piece keeps every group
  const trackKey = $derived(tr.canGrid ? app.commands.keysFor('track.gridFrame')?.[0] || '' : '');   // the empty row's way out
  const ROW_PICK = [['src', 'Source'], ['pair', 'Pair'], ['vs', 'Measured against'], ['fused', 'Fused'], ['where', 'Where'], ['size', 'Size']];
  const rowShown = $derived.by(() => { const v = app.settings.get('tracking.rowGroups', null); return Array.isArray(v) ? new Set(['src', ...v]) : null; });
  const inRow = (k) => !rowShown || k === 'reach' || !ROW_PICK.some(([q]) => q === k) || rowShown.has(k);
  function rowShowItems() {
    const on = (k) => k === 'src' || inRow(k);
    const put = (k) => { const next = ROW_PICK.map(([q]) => q).filter((q) => q !== 'src' && (q === k ? !on(q) : on(q))); app.settings.set('tracking.rowGroups', next.length === ROW_PICK.length - 1 ? null : next); };
    const help = 'tracking-reference#the-runs-controls/show-in-the-row';
    return [{ section: 'Show in the row', help }, ...ROW_PICK.map(([k, label]) => ({ label, help, type: 'checkbox', checked: on(k), disabled: k === 'src', tip: k === 'src' ? 'Always shown' : undefined, run: () => put(k) })),
      { separator: true }, { label: 'Show all', help, disabled: !rowShown, run: () => app.settings.set('tracking.rowGroups', null) }];
  }
  /** The row's own right-click: on its empty space (not a control), the Show in the row checklist. */
  function rowMenu(e) {
    if (e.target.closest?.('button, input, [role=slider], [role=radiogroup], .k-chip, .k-num')) return;
    e.preventDefault(); e.stopPropagation();
    showContextMenu(e, rowShowItems());
  }
  // the Inspector's run piece (paw-igadz) draws the run's controls while bandRun is the selected piece's run, or plays in the shot
  // the controls act on (tr.editScene: the selected piece's, else the selected shot or the one at the playhead): a range of it there, or its link;
  // otherwise it says no run plays there
  const editorOn = $derived.by(() => { const r = bandRun, i = tr.editScene, s = tr.scenes[i]; return !!r && ((!!tr.rangeSel && piece?.run === r.id) || (!!s && (rangesIn(tr.runRanges, s.start_ms, s.end_ms).some((x) => x.run === r.id) || tr.sceneLink(i)?.runId === r.id))); });
  if (embedded) {
    const bar = { get on() { return !!bandRun; }, get here() { return editorOn; }, get groups() { return runGroups; }, get chip() { return runChip; }, get pol() { return polarity; }, get band() { return editorBand; } };
    $effect(() => { tr.runBar = bar; return () => { if (tr.runBar === bar) tr.runBar = null; }; });
    // the owner: "let me drag that group": the row is a movable control group (app/control-groups.js 'run'): its home is under
    // the lane, its grip takes it to the lane toolbar's middle or floating; the same snippet wherever it is drawn
    $effect(() => app.layout?.setBody?.('run', runRow));
  }
</script>

<svelte:window onkeydowncapture={(e) => { if (e.key !== 'Escape') return; if (tr.pairPick) { tr.pairPick = null; e.preventDefault(); e.stopPropagation(); }  else if (polDrag) { if (polDrag.list) tr.flipPreview = null; polDrag = null; stripSwallow = true; setTimeout(() => (stripSwallow = false), 0); e.preventDefault(); e.stopPropagation(); } else if (anchorDrag) { if (anchorDrag.to != null) tr.cancelDerive(); anchorDrag = null; e.preventDefault(); e.stopPropagation(); } }} />
{#snippet under()}
  <!-- the combined lane: the traces between the lane's background and its points; never hit by the pointer (the lane's claim) -->
  <canvas bind:this={canvas} class="under" tabindex="-1" aria-label="Tracker signals" data-pad-t="10" data-pad-b={10 + edge} onfocus={() => (tr.laneFocused = true)} onblur={() => (tr.laneFocused = false)}></canvas>
  {#if shaftOn && shaftData}<ShaftData {app} run={pickRun} layered bottom={edge} bind:notes={shaftNotes} bind:cells={shaftCells} />{/if}
{/snippet}
<div class="tl" class:emb={embedded} class:picker={tr.runs.length > 0} class:shaft={shaftOn} class:sdata={shaftOn && shaftData} data-tracklane={embedded ? 'combined' : undefined} {@attach ctlLog(app, 'row')}>
  <div class="cv" bind:clientWidth={w} bind:clientHeight={h}>
    {#if embedded}
      {@render lane(under, claim, edge)}
      {#if edge}
        <!-- the edge band: inside the lane, under its pos 0: the run strip (which run plays where, its ± and flipped stretches: paw-1ysd) -->
        <div class="edge" style:height="{edge}px" data-testid="lane-edge">
          <RunRangeStrip {app} {tr} height={RR_H} />
          <i class="eph" style:left={L(playheadFrameStart(app.player))}></i>
        </div>
      {/if}
    {:else}
      <!-- tabindex -1: focused only by a knot click, so Delete (tracking.knotDelete) removes that knot and nothing else -->
      <canvas bind:this={canvas} {@attach helpAt((e) => ({ hit: claim.help(e) || 'runs.signals' }))} tabindex="-1" style:cursor={cursor} aria-label="Tracker signals" data-pad-t="14" data-pad-b="12"
        onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onlostpointercapture={() => knotDrag && cancel()} onpointerleave={leave}
        ondblclick={dbl} oncontextmenu={menu} onfocus={() => (tr.laneFocused = true)} onblur={() => (tr.laneFocused = false)}></canvas>
      <OutOfRange {app} />
      <DetailChip {app} {w} />
    {/if}
    <ReferenceStrip {app} {w} />
    <!-- paw-1ysd stage 5: the shaft strip is layered over the lane's foot (just above the band), no row of its own -->
    {#if shaftOn && embedded}<ShaftStrip {app} run={pickRun} layered bottom={edge} />{/if}
    {#if whyTip}<div class="whytip num" role="tooltip" style:left="{Math.min(w - 260, Math.max(0, whyTip.x - 120))}px" style:top="{Math.max(0, whyTip.y - 34)}px">{whyTip.text}</div>{/if}
    {#each anchorMarks as a, k (k)}<!-- by index: a mark keeps its element (and its pointer capture) while it is dragged -->
      <button class="anc" class:turn={a.turn} data-pos={a.pos} data-testid="anchor-mark" style:left={L(a.ms)} style:top={anchorTop(anchorLevel(a))} aria-label="Anchor {anchorWord(a)} at {fmtTime(a.ms)}"
        {@attach tooltip(anchorTip(a))} {@attach contextMenu(() => anchorItems(a))} onpointerdown={(e) => anchorDown(e, a)} onkeydown={(e) => anchorKeyDown(e, a)} {@attach editorItem(anchorItem(k))}></button>
    {/each}
    {#if empty && !embedded}
      <p class="empty">{app.mode === 'track' ? `Tracker signals show here: press ${app.commands.keysFor('track.gridFrame')?.[0] || 'Fusion track'} (Fusion track: a point grid over the whole frame)` : 'Tracker runs show here (Track tab)'}</p>
    {/if}
  </div>
  {#if shaftOn && !embedded}<ShaftStrip {app} run={pickRun} />{/if}
  {#if shaftOn && shaftData && !embedded}<ShaftData {app} run={pickRun} />{/if}
  {#if tr.runs.length && !embedded}{@render pickRow()}{/if}
  {#if !embedded}{@render dirStrip()}{/if}
  {#if embedded}
    <!-- paw-o3o6t: the run piece's controls, one fixed row under the run strip (where the band with More, the render line, the shaft
         note and the orgasm was: those are the Inspector's, paw-igadz). Its height never changes, runs or none; it scrolls when narrow. Movable:
         its grip takes it to the lane toolbar or floating (DockSlot), then this row is gone -->
    <DockSlot {app} at="home" group="run" class="runhome" />
  {/if}
</div>

{#snippet runRow()}
  <Toolbar label="The run piece's controls" class="runrow k-runbar pick" data-testid="run-controls" oncontextmenu={rowMenu}>
    {#if pickRun && (piece || ctl.has('modifier'))}
      <span class="rhead" data-testid="run-controls-label" style:color={tr.ghost(pickRun.id)?.color || pickRun.color}>{@render runChip()}</span>
      {#each runGroups.filter((g) => inRow(g.key)) as g (g.key)}<span class="g" data-group={g.key}>{@render g.snip('row')}</span>{/each}
      {#if held}<Button size="sm" class="patched" icon="warning" data-testid="run-patched" tip={`A Patch holds the points on ${held.pct} % of this shot\nThe run's settings and new tracks don't show under it\nClick to mute the Patch`} onclick={() => muteFx(app, held.ids)}>Patch on top</Button>{/if}
    {:else}
      <span class="none" data-testid="run-controls-none">{tr.runs.length ? 'No run plays at the playhead' : 'No run yet'}</span>
    {/if}
    {#if !pickRun && trackKey}<span class="none hint"><Kbd keys={trackKey} />tracks the shot</span>{/if}
  </Toolbar>
{/snippet}

<!-- paw-unuy / paw-igadz: the shot's band, drawn in the Inspector's run piece (tr.runBar.band): the
     render line (Detail), the orgasm, the shaft note; Adjust unfolds everything else of the shot in place (fusion, size and its
     editor, Smart stroke, camera removal, strokes, the shaft data) -->
{#snippet editorBand()}
  <div class="band" data-testid="inspector-band">
    <div class="bandrow">
      <Button size="sm" variant="ghost" icon={tr.bandOpen ? 'chevron-down' : 'chevron-right'} aria-expanded={tr.bandOpen} data-testid="inspector-more"
        tip={tr.bandOpen ? "Fold the shot's controls" : "All of the shot's controls"} onclick={() => (tr.bandOpen = !tr.bandOpen)}>Adjust</Button>
      {#if pickRun && !pickRun.mod}<DetailChip {app} inline />{/if}
      {#if orgNow}<Button size="sm" variant="ghost" data-testid="orgasm-band" tip={'Orgasm here: click for its settings'}
        onclick={() => (tr.bandOpen = true)}>orgasm · {orgMarks} spurt{orgMarks === 1 ? '' : 's'}</Button>{/if}
      {#if shaftOn && shaftData && shaftNow}<span class="bnote num" class:warn={shaftNow.unsure} data-testid="shaft-note" {@attach tooltip(`Shaft data on the lane's scale: out 100, hilted 0`)}>{shaftNow.text}</span>{/if}
    </div>
    {#if tr.bandOpen}
      <div class="bandmore" data-testid="inspector-more-body">
        {#if orgNow}<div class="bandorg" data-testid="orgasm-band-editor"><FxEditor {app} id={orgNow.id} /></div>{/if}
        <DeriveStrip {app} />
      </div>
    {/if}
  </div>
{/snippet}

{#snippet pickRow()}
    <div class="pick" role="group" aria-label="Signal of the shot">
      {#if pickRun && ctl.has('modifier')}
        <span class="lbl" {@attach tooltip("A modifier's own run, from its own painted frame")}>#{pickRun.n} · {pickMod ? `${modLabel(pickMod.kind)} ${fmtTime(pickMod.t0)}–${fmtTime(pickMod.t1)}` : 'its modifier is gone'}</span>
      {:else if pickRun}
        <span class="lbl" {@attach tooltip("Editing the shot's own setting")}>#{pickRun.n} · {pickScene >= 0 ? 'shot ' + shotLabel(tr.scenes, pickScene) : 'run'}</span>
      {/if}
      {#each runGroups as g (g.key)}{@render g.snip()}{/each}
    </div>
{/snippet}

<!-- paw-k8pe: the row's controls one group each (runGroups, in this order): the Tracker row above and the Track tab's row under the
     run strip draw them in a row, the Inspector's run piece (paw-igadz) one group per line under its run chip and
     direction. A group is one unit there. A group with a popover (Pair, size) takes where it is drawn (at: 'editor', 'row'), so
     the row's and the editor's never open together. -->
{#snippet gHint()}<span class="grp"><span class="lbl">Select a run to pick its signal per shot</span></span>{/snippet}
{#snippet gMeasure()}<span class="grp"><span class="lbl" {@attach tooltip('What this run measures: inside, area or scale')}>{measureText(pickRun)}</span></span>{/snippet}
{#snippet gCorrect()}<span class="grp"><Chip disabled={!pickMod} {@attach tooltip(`Repaint the run's mask on this frame\n${app.commands.keysFor('track.gridFrame')?.[0] || 'Fusion track'} tracks it again`)} onclick={() => correctHere(app, pickRun.id)}>Correct its SAM mask here</Chip></span>{/snippet}
{#snippet gAgain()}<span class="grp"><Chip disabled={!pickMod} {@attach tooltip('Track it again from its seeds, replacing this run')} onclick={trackAgain}>Re-track</Chip></span>{/snippet}
{#snippet gDelete()}<span class="grp"><Chip {@attach tooltip('Remove this run; Undo brings it back')} onclick={() => tr.removeRun(pickRun.id)}>Delete</Chip></span>{/snippet}
{#snippet gReach()}
  <span class="grp" data-testid="run-reach">
    <span class="reach" {@attach tooltip('Which shots a change on this row reaches')}><SegmentedControl size="sm" label="Reach" options={SCOPE_OPTIONS} value={tr.deriveScope} onchange={(v) => (tr.deriveScope = v)} /></span>
  </span>
{/snippet}
{#snippet gSrc()}
  {@const col = chipColor(picked)}
  <span class="grp">
    <Chip class="pk src" bind:selected={() => true, () => {}} aria-label="Signal source: {chipLabel(picked)}" {@attach tooltip(pickTip(px, picked))}
      {@attach contextMenu(() => sourceItems(tr, pickRun, pickScene), peeking())} onclick={(e) => showContextMenu(e.currentTarget, sourceItems(tr, pickRun, pickScene), peeking())}>{#if chipTags(picked)}{#each chipTags(picked) as x, k (k)}{#if k}<span>↔</span>{/if}<i class="sdot" style:--chip={x.col}></i><span class="tx">{x.t}</span>{/each}{:else}{#if col}<i class="sdot" style:--chip={col}></i>{/if}<span class="tx">{chipLabel(picked)}</span>{/if}<Icon name="chevron-down" size={12} /></Chip>
    {#if shaftHint}<span class="shint" data-testid="shaft-hint" role="note" aria-label="The shaft reads this shot differently" {@attach tooltip(`The shaft reads this shot differently from ${chipLabel(picked)}\nAgreement r ${shaftHint.r.toFixed(2)}; its strokes are ${shaftHint.size}x the size\nPick Shaft as the source to follow it`)}>◆</span>{/if}
  </span>
{/snippet}
{#snippet gPair(at = 'row')}
  <span class="grp">
    <Chip bind:selected={() => !!pairNow || pairOpen === at || !!tr.pairPick, () => {}} disabled={parts.length < 2} aria-haspopup="dialog" aria-expanded={pairOpen === at}
      {@attach tooltip(parts.length < 2 ? 'Pair needs two tracked parts (paint groups and track them)' : tr.pairPick ? 'Pair: click two trackers on the video (Esc cancels)' : pairNow ? PAIR_TIP.replace(/^[^\n]*/, `Pair: ${partName(pairNow.a)} ↔ ${partName(pairNow.b)}`) : PAIR_TIP)}
      onclick={(e) => { pairBtn = e.currentTarget; pairOpen = pairOpen === at ? '' : at; pairA = ''; }}>⇄ Pair</Chip>
    <Popover bind:open={() => pairOpen === at, (v) => (pairOpen = v ? at : '')} anchor={pairBtn} placement="top-start" label="Pair" onclose={() => { pairA = ''; peek = ''; }}>
      <div class="pairpop">
        <p>{pairA ? `${partName(pairA)} moves against… (click the second part)` : 'Click the part that moves, then the part it moves against'}</p>
        <div class="parts">
          {#each parts as p (p.key)}
            <Chip class="pk" bind:selected={() => pairA === p.key || (!pairA && !!pairNow && (pairNow.a === p.key || pairNow.b === p.key)), () => {}}
              onclick={() => pairClick(p.key)} onpointerenter={() => (peek = pairA && pairA !== p.key ? relId(pairA, p.key) : '')} onpointerleave={() => (peek = '')}><i class="sdot" style:--chip={p.color}></i>{p.label}</Chip>
          {/each}
        </div>
        <Button size="sm" variant="ghost" icon="crosshair" onclick={pairOnVideo} tip="Pick the two parts by clicking their trackers on the video">on video…</Button>
      </div>
    </Popover>
  </span>
{/snippet}
{#snippet gVs()}
  <span class="grp">
    <Chip class="pk vs" bind:selected={() => against !== 'camera' || camSt.from === 'adjust' || camSt.from === 'tag', () => {}} aria-label="Measured against: {agLabel(against)}"
      {@attach tooltip(AGAINST_TIP)} {@attach contextMenu(() => againstItems(tr, pickRun, pickScene), peeking())} onclick={(e) => showContextMenu(e.currentTarget, againstItems(tr, pickRun, pickScene), peeking())}><span class="tx">vs {agLabel(against)}{against === 'camera' && cam.mode !== 'auto' ? ' ' + (cam.mode === 'full' ? 'rot' : cam.mode) + camNote : ''}{against === 'camera' && cam.strength !== 100 ? ' ' + cam.strength + '%' : ''}</span><Icon name="chevron-down" size={12} /></Chip>
  </span>
{/snippet}
<!-- call 11: one Fused group: the pad's handle and the depth word on its face; the pad and the depth chips in its popover -->
{#snippet gFused(at = 'row')}
  <span class="grp">
    <Chip class="pk fsd" bind:selected={() => padOn && (!!padSet || depthNow !== 'fusion' || fusedOpen === at), () => {}} disabled={!!fusedWhy} data-testid="fuse-group" aria-haspopup="dialog" aria-expanded={fusedOpen === at}
      {@attach tooltip(fusedWhy || FUSED_TIP)} {@attach padDrag(padFace)} onclick={(e) => { fusedBtn = e.currentTarget; fusedOpen = fusedOpen === at ? '' : at; }}><span class="padbox">{#if padAuto}<i class="auto" style:left={padAt(padAuto.x)} style:top={padTop(padAuto.y)}></i>{/if}<i class="dot" style:left={padAt(pad.x)} style:top={padTop(pad.y)}></i></span><span class="tx">{padOn ? depthFace(depthNow) : 'fused'}</span></Chip>
    <Popover bind:open={() => fusedOpen === at && padOn, (v) => (fusedOpen = v ? at : '')} anchor={fusedBtn} placement="top-start" label="Fused">
      {#if padOn}
        <div class="fusedpop" data-testid="fuse-popover">
          <FusionPad {app} shot={pickScene} run={pickRun.id} auto={padAuto} size={120} />
          <div class="depths">
            <span class="lbl" {@attach tooltip('Where fused strokes take their depth and size from')}>depth</span>
            <div class="dchips">{#each DEPTHS as m (m)}
              <Chip bind:selected={() => depthNow === m, () => {}} data-testid="fuse-depth-{m}" disabled={!!depthBlock(m)} {@attach tooltip(depthTip(m))} onclick={() => setDepth(m)}>{depthFace(m)}</Chip>
            {/each}</div>
          </div>
        </div>
      {/if}
    </Popover>
  </span>
{/snippet}
{#snippet gWhere()}
  <span class="grp" data-testid="where">
    <span class="k-sep"></span>
    <span class="lbl gw" {@attach tooltip(whBlock || `Sets the depth the strokes center on, never their size${tr.deriveScope === 'scene' ? '\nReaches the whole action' : ''}`)}>where</span>
    {#each ['off', 'auto', 'knots'] as m (m)}
      {@const b = whBlock || tr.whereBlock(pickScene, pickRun.id, m)}
      <Chip bind:selected={() => !whBlock && (whOwn ?? (wh?.level === 'auto' ? 'auto' : null)) === m, () => {}} disabled={!!b} data-testid="level-{m}" {@attach tooltip(b || LEVEL_TIP[m] + (whOwn === m ? '\nClick: as tracked' : ''))} onclick={() => setLevel(m)}>{LEVEL_WORD[m]}</Chip>
    {/each}
    <span class="fld"><span class="lbl" {@attach tooltip('Pull strokes toward the bottom (under 50) or top (over 50)\n50 is off')}>DC</span>
    <NumberField size="sm" label="DC" min={0} max={100} step={1} default={50} value={wh?.dc ?? 50} disabled={!!whBlock} data-testid="where-dc"
      onchange={(v) => whereSet('dc', v, false)} oncommit={(v) => whereSet('dc', v, true)} /></span>
    <span class="fld"><span class="lbl" {@attach tooltip(wh?.dc === 50 ? 'Attack applies only while DC is not 50' : 'Time DC takes to follow a stroke away from its wall\n0 follows at once')}>attack</span>
    <NumberField size="sm" label="Attack" min={0} max={20000} step={10} unit=" ms" default={0} value={wh?.attackMs ?? 0} disabled={!!whBlock || wh?.dc === 50} data-testid="where-attack"
      onchange={(v) => whereSet('attackMs', v, false)} oncommit={(v) => whereSet('attackMs', v, true)} /></span>
  </span>
{/snippet}
{#snippet gSize()}
  <span class="grp" data-testid="size">
    <span class="k-sep"></span>
    <span class="lbl gw" {@attach tooltip(sizeBlock || "Stroke size\nWith none on, the shot's own range plays")}>size</span>
    {#each SIZES as x (x.word)}
      <Chip bind:selected={() => sizeNow === x, () => {}} disabled={!!sizeBlock} data-testid="size-{x.word}" {@attach tooltip(sizeBlock || sizeTip(x, pickRun))}
        onclick={() => setSize(x)} oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); setSize(x, true); }}>{x.word}</Chip>
    {/each}
  </span>
{/snippet}
<!-- paw-k8pe / paw-igadz: the run's chip and its direction (the F command): the head of the Inspector's run piece -->
{#snippet runChip()}
  {#if bandRun}
    <Button size="sm" class="runchip" data-testid="run-chip" aria-label="Run {chipText}" tip={chipTip} onclick={runChipClick}
      {@attach contextMenu(runChipItems, peekOpts(tr, () => bandRun?.id))}><i class="rcdot" style:--chip={tr.ghost(bandRun.id)?.color || bandRun.color}></i>{chipText}</Button>
  {/if}
{/snippet}
{#snippet polarity(tight = false)}
  {@const c = cmd(app, 'track.flipAtPlayhead', undefined, { tip: dirTip })}
  {#if tight}<!-- tight: the icon and its pressed state, the words in its name and tooltip -->
    <Button size="sm" icon="flip" class="runpol" data-testid="run-polarity" aria-label="Direction: {polFlipped ? 'flipped' : 'as tracked'}" {...c} onclick={flipShown} disabled={c.disabled || !playAt} pressed={polFlipped} />
  {:else}
    <Button size="sm" icon="flip" class="runpol" data-testid="run-polarity" {...c} onclick={flipShown} disabled={c.disabled || !playAt} pressed={polFlipped}>{polFlipped ? 'flipped' : 'as tracked'}</Button>
  {/if}
{/snippet}

{#snippet dirStrip()}
  <div class="strip" role="group" aria-label={sel ? 'Direction per run shot' : 'Shots'} bind:this={stripEl}>
    {#if sel && ctl.has('flips')}
      {#each sel.scenes as sc, i}
        {@const sg = effSign(sel, i)}
        {@const glyph = signGlyphs[i]}
        <button class="seg sign" data-ctl="flip strip" class:flipped={sel.flips.includes(i)} style:left={L(sc.start_ms)} style:width={W(sc.end_ms - sc.start_ms)}
          {@attach tooltip(`Run shot ${i + 1}: direction ${sg > 0 ? '+' : '−'} (${sel.flips.includes(i) ? 'flipped' : 'as tracked'})${shaftNote(sel, i)}${matchNote(sel, i)}\nClick or ${flipKey} flips it; drag flips a stretch`)}
          onpointerdown={stripDown} onclick={() => { if (!stripSwallow) tr.flipScene(i); }}>{glyph ? (sg > 0 ? '+' : '−') : ''}</button>
      {/each}
      {#each stretches as st, j (j)}<!-- by index: a stretch keeps its element (and its pointer capture) while it is dragged -->
        {@const on = polSel?.t0 === st[0] && polSel?.t1 === st[1]}
        <div class="pol" class:on style:left={L(st[0])} style:width={W(st[1] - st[0])} data-testid="flip-stretch">
          <button class="polb" aria-pressed={on} aria-label="Flipped stretch {fmtTime(st[0])}–{fmtTime(st[1])}" {@attach tooltip(polTip(st))} {@attach contextMenu(() => polItems(st))}
            onpointerdown={(e) => polBodyDown(e, st)} onclick={() => { if (!stripSwallow) polSel = on ? null : { t0: st[0], t1: st[1] }; }} onkeydown={(e) => polKey(e, st)}>{polSign(st) > 0 ? '+' : '−'}</button>
          <span class="polh l" role="presentation" onpointerdown={(e) => polEdgeDown(e, st, 0)} ondblclick={() => polExtend(st, 0)}></span>
          <span class="polh r" role="presentation" onpointerdown={(e) => polEdgeDown(e, st, 1)} ondblclick={() => polExtend(st, 1)}></span>
        </div>
      {/each}
    {:else}
      {#each tr.scenes as s, i}
        <button class="seg scene" data-ctl="shot strip" class:alt={i % 2} style:left={L(s.start_ms)} style:width={W(s.end_ms - s.start_ms)} {@attach tooltip(`Shot ${shotLabel(tr.scenes, i)}: set the range`)} onclick={() => tr.rangeToScene(s)}><span class="lb">{shotLabel(tr.scenes, i)}</span></button>
      {/each}
    {/if}
  </div>
{/snippet}

<style>
  .tl { position: absolute; inset: 0; display: grid; grid-template-rows: minmax(0, 1fr) 14px 11px; gap: 1px; background: var(--bg-sunken); }
  .tl.picker { grid-template-rows: minmax(0, 1fr) 16px 14px 11px; }
  .tl.picker.shaft { grid-template-rows: minmax(0, 1fr) 26px 16px 14px 11px; }   /* paw-4c48: the shaft strip under the trace */
  .tl.picker.shaft.sdata { grid-template-rows: minmax(0, 1fr) 26px 52px 16px 14px 11px; }   /* paw-4c48.15: + the shaft's data (taken from the trace: the lane keeps its height) */
  .cv { position: relative; min-height: 0; overflow: hidden; }
  /* paw-unuy: the combined lane (Track tab): the axis lane fills, the strips under it take height only while they have something */
  .tl.emb { display: flex; flex-direction: column; gap: 0; background: var(--bg); }
  .tl.emb > .cv { flex: 1 1 0; }
  .tl.emb > :global(*:not(.cv)) { flex: none; }
  .tl.emb > :global(.shs) { height: 26px; }
  canvas.under { pointer-events: none; cursor: default; }
  /* the edge band: inside the lane (its background), under the plot; a hairline of the grid's color above it */
  .edge { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; display: flex; flex-direction: column; background: var(--bg-sunken); box-shadow: inset 0 1px 0 var(--line-1); }
  .eph { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--highlight); pointer-events: none; }
  .bnote { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--tx-mut); font-size: var(--fs-1); }
  .bnote.warn { color: var(--warn-ink); }
  .bandorg { align-self: stretch; break-inside: avoid; margin-bottom: var(--space-2); }   /* FxEditor is a size container: it has no width of its own */
  /* paw-o3o6t: the run piece's controls under the run strip: a fixed height whatever plays; narrower than its controls, they
     scroll (DockSlot .gb). The same row in the lane toolbar or floating: the row itself carries no frame */
  .tl.emb :global(.runhome) { flex: none; box-sizing: border-box; height: calc(var(--ctl-h-sm, 22px) + 8px); padding: 4px var(--space-2) 4px var(--space-1);
    overflow: hidden; background: var(--bg-raised); border-top: var(--bw) solid var(--line-1); border-radius: 0; }
  /* the row is a kit Toolbar (one tab stop, arrows rove): its own class carries the row's look */
  :global(.k-toolbar.runrow.pick) { display: flex; width: max-content; align-items: center; gap: var(--space-3); min-height: var(--ctl-h-sm, 22px); padding: 0; overflow: visible; white-space: nowrap; background: none; font: 500 var(--fs-2) / 1 var(--font); }
  :global(.runrow) .g { flex: none; display: inline-flex; align-items: center; }
  .rhead { flex: none; display: inline-flex; align-items: center; }
  :global(.runrow) .none { color: var(--tx-mut); }
  .hint { display: inline-flex; align-items: center; gap: var(--space-2); }
  /* what the row shows changes with the playhead and the picks: each chip keeps room for its usual words, so the controls right
     of it stay where they are (a longer word still gets its width) */
  :global(.runrow .runchip) { min-width: 6.5rem; justify-content: flex-start; }
  :global(.runrow .patched) { color: var(--warn-ink); }
  :global(.runrow .k-chip.src) { min-width: 8.5rem; }
  :global(.runrow .k-chip.vs) { min-width: 6.75rem; }
  :global(.runrow .k-chip.fsd) { min-width: 5.75rem; }
  /* a window too narrow for the whole row: the kept widths, the gaps and the two group words go first, then it scrolls */
  .tl.emb :global(.runhome) { container: runhome / inline-size; }
  @container runhome (max-width: 1230px) {
    :global(.k-toolbar.runrow.pick) { gap: var(--space-2); }
    :global(.runrow :is(.runchip, .k-chip.src, .k-chip.vs, .k-chip.fsd)) { min-width: 0; }
  }
  @container runhome (max-width: 1060px) {
    :global(.runrow .lbl.gw) { display: none; }
    :global(.k-toolbar.runrow.pick) { gap: var(--space-1); }
    :global(.runrow .k-sep) { margin-inline: 1px; }
  }
  /* its bar lies in the row's own bottom padding, never over the controls */
  .tl.emb :global(.runhome .gb) { height: calc(var(--ctl-h-sm, 22px) + 4px); margin-bottom: -4px; scrollbar-width: auto; }
  .tl.emb :global(.runhome .gb::-webkit-scrollbar) { height: 4px; }
  .tl.emb :global(.runhome .gb::-webkit-scrollbar-button) { display: none; }
  .tl.emb :global(.runhome .gb::-webkit-scrollbar-thumb) { background: var(--line-3); }
  /* a chip that opens something: its word, then the chevron at its right end */
  :global(.k-chip.pk .kit-chip-main) { flex: 1 1 auto; }
  :global(.k-chip.pk .k-chip-label) { flex: 1 1 auto; display: flex; align-items: center; gap: var(--space-3); }
  :global(.k-chip.pk .k-icon) { flex: none; margin: 0 -2px 0 auto; color: var(--tx-mut); }
  :global(.k-chip.pk) .tx { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  /* paw-to4b: the shot's band in the Inspector's run piece (the dock scrolls it) */
  .band { display: flex; flex-direction: column; gap: var(--space-2); }
  .bandrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
  .bandmore { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); }
  .bandmore :global([data-testid='derive-strip']) { align-self: stretch; border: 0; padding: 0; background: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: crosshair; touch-action: none; outline: none; }
  canvas:focus-visible { box-shadow: inset 0 0 0 var(--ring-w, 2px) var(--focus); }
  .empty { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; color: var(--tx-mut); font: var(--fs-1) var(--mono); }
  .whytip { position: absolute; z-index: 2; max-width: 260px; padding: 2px 6px; pointer-events: none; font-size: var(--fs-1); line-height: 1.3; color: var(--tx-hi); background: var(--bg-card); border: 1px solid var(--line-2); border-radius: var(--radius); }
  .pick { display: flex; align-items: stretch; gap: 2px; padding: 0 4px; overflow: hidden; white-space: nowrap; background: var(--bg); font: 500 var(--fs-1) / 16px var(--font); }
  .tl:not(.emb) > .pick { --ctl-h-sm: 16px; --fs-2: var(--fs-1); align-items: center; }   /* the Tracker row (Refine, Review): the same chips at its 16 px, whole */
  .pick .lbl { color: var(--tx-mut); padding-right: 2px; overflow: hidden; text-overflow: ellipsis; }
  :global(.k-chip.src) { max-width: 24ch; }   /* the label ellipsized ("Tracker's choice · hips") */
  .sdot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--chip); }
  .shint { margin-left: -3px; padding: 0 2px; color: var(--warn-ink); font-size: var(--fs-1); cursor: default; }   /* paw-4c48.10: the shaft reads this shot differently */
  /* the row's popovers speak the kit's voice (they sit inside .pick: its nowrap would clip the hint) */
  .pairpop { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-4); max-width: 320px; font: var(--fs-2) / var(--lh) var(--font); white-space: normal; }
  .pairpop p { margin: 0; color: var(--tx-mut); }
  .pairpop .parts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  /* paw-k8pe: a group of the row's controls (gSrc .. gBase): the Tracker row's own flex items, as before; in the Inspector
     (its run piece, .k-runbar) one unit at a control's height, in the kit's voice (framed, on = the kit's selected state) */
  .grp { display: contents; }
  :global(.k-runbar) .grp { display: inline-flex; align-items: center; gap: var(--space-1); }
  :global(.k-runbar) .lbl { padding: 0 var(--space-1); color: var(--tx-mut); font: 500 var(--fs-2) / 1 var(--font); white-space: nowrap; }
  :global(.k-runbar) .fld { display: inline-flex; align-items: center; gap: var(--space-1); }   /* a label and its field: they wrap together */
  :global(.k-runbar:not(.runrow)) .k-sep { display: none; }   /* the Inspector: one group per line, no separators */
  :global(.k-runbar .runchip) { flex: 0 1 auto; min-width: 3rem; max-width: 12rem; }
  .reach { --ctl-h-sm: 18px; }   /* owner 2026-12-24 ("too tall"): a filled box in a box weighs more than the chips beside it at their 22 px */
  .rcdot { display: inline-block; width: 8px; height: 8px; margin-right: var(--space-3); border-radius: 50%; background: var(--chip); vertical-align: middle; }
  /* call 11: the Fused group's face (the pad's handle) and its popover (the pad, the depth chips) */
  .fusedpop { display: grid; gap: var(--space-5); white-space: normal; }
  .depths { display: flex; align-items: baseline; gap: var(--space-3); }
  .dchips { display: flex; flex-wrap: wrap; gap: var(--space-2); max-width: 260px; }
  .padbox { position: relative; flex: none; border: 1px solid var(--line-3); border-radius: var(--radius); background: linear-gradient(var(--line-2), var(--line-2)) center / 1px 100% no-repeat, linear-gradient(var(--line-2), var(--line-2)) center / 100% 1px no-repeat; }
  .padbox { width: 24px; height: 12px; }
  .padbox i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }
  .padbox .dot { width: 5px; height: 5px; background: var(--highlight); }
  .padbox .auto { width: 5px; height: 5px; border: 1px solid var(--tx-ghost); box-sizing: border-box; }
  .strip { position: relative; overflow: hidden; background: var(--bg); }
  .seg { position: absolute; top: 0; bottom: 0; padding: 0; font: var(--fs-1)/14px var(--mono); text-align: center; overflow: hidden; white-space: nowrap; border-right: 1px solid var(--bg-sunken); }
  .sign { background: var(--line-1); color: var(--tx-val); }
  .sign.flipped { background: rgba(var(--highlight-rgb), .22); color: var(--highlight); }
  .sign:hover, .scene:hover { background: var(--line-3); color: var(--tx-hi); }
  .sign { cursor: cell; }   /* paw-57ve: click flips the scene, a drag flips a stretch */
  /* paw-57ve: a flipped stretch, in the flipped look; ends trim, the body moves */
  .pol { position: absolute; top: 0; bottom: 0; z-index: 1; min-width: 4px; display: flex; background: rgba(var(--highlight-rgb), .22); box-shadow: inset 0 0 0 1px rgba(var(--highlight-rgb), .6); }
  .pol.on { background: rgba(var(--highlight-rgb), .4); box-shadow: inset 0 0 0 1px var(--highlight); }
  .polb { flex: 1; min-width: 0; padding: 0; overflow: hidden; color: var(--highlight); font: var(--fs-1)/14px var(--mono); text-align: center; cursor: grab; touch-action: none; }
  .polb:active { cursor: grabbing; }
  .polb:hover { color: var(--tx-hi); }
  .polb:focus-visible { outline: var(--ring-w, 2px) solid var(--focus); outline-offset: -1px; }
  /* paw-wg2d: an anchor: a diamond at its frame, as high as its pos; in / out / middle by color */
  .anc { position: absolute; z-index: 2; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; padding: 0; transform: rotate(45deg); border: 1px solid var(--bg-sunken); background: var(--series-sky); cursor: ew-resize; touch-action: none; }
  .anc[data-pos='0'] { background: var(--series-vermilion); }
  .anc[data-pos='50'] { background: var(--series-lime); }
  /* a turn alone: a triangle that points at it, on the line's outer side */
  .anc.turn { width: 12px; height: 9px; margin: 3px 0 0 -6px; transform: none; border: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
  .anc.turn[data-pos='100'] { margin-top: -12px; clip-path: polygon(0 0, 100% 0, 50% 100%); }
  .anc.turn:hover { box-shadow: none; background: var(--tx-hi); }
  .anc:hover { box-shadow: 0 0 0 1px var(--tx-hi); }
  .anc:focus-visible, .anc:focus { outline: var(--ring-w, 2px) solid var(--focus); outline-offset: 1px; }
  .polh { position: absolute; top: 0; bottom: 0; width: 6px; cursor: ew-resize; touch-action: none; }
  .polh.l { left: -3px; }
  .polh.r { right: -3px; }
  .scene { background: var(--line-0); color: var(--tx-ghost); }
  .scene.alt { background: var(--line-1); }
  /* a shot narrower than its number shows no number (clipped halves of neighboring labels read as '77.37.7 7.6') */
  .scene { container-type: inline-size; }
  @container (max-width: 22px) { .scene .lb { visibility: hidden; } }
</style>
