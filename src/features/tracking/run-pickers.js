// run-pickers.js -- the run's source and "measured against" pickers for one shot, as kit menu items. The Track lane's run
// row (TrackingLane gSrc / gVs), the Inspector's run piece and the run strip's piece menu (RunRangeStrip rangeItems) draw
// the same rows. Each row writes one undo step (tracking setSource / setAgainst) on the shot the menu was built for, wherever the
// playhead is; its `peek` is what the row plays there while the pointer rests on it (tracking previewPick, wired by the menu's opener). Pure JS: no component state.
import { sceneAt } from '../../lib/runs.js';
import { deriveBlock } from '../../lib/rederive.js';
import { pickerChannels, chipEntries, chipVariants, groupOfChannel, labelOf, sceneGroups, relParse, relLabel, relSuggestions, whoLabel,
  channelWord, decisionsOf, groupPresence, camWeak, camChannel, VARIANT_WORDS, VARIANT_TIPS } from '../../lib/runs-channel.js';
import { partNames, partSource, partOf, partWord } from '../../lib/shaft.js';
import { shaftChipText } from '../../lib/shaft-source.js';
import { fusionGroups } from '../../lib/fusion.js';
import { partLabel } from './groups.js';
import { semColor } from './colors.js';
import { setFold } from './folds.js';
import { playheadFrameStart, frameFrom, gridOf } from '../../lib/lane.js';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// F1 on a row of these menus: its place in the guide (the kit menu's `help`; test/help-topics.test.mjs checks them)
const SRC = 'tracking-reference#sources', SRC_HELP = { flow: `${SRC}/flow-timing`, fused: `${SRC}/fused`, primary: `${SRC}/trackers-choice` };
const MEASURE_HELP = { proj: 'position', rel: 'own-motion', scale: 'size', area: 'area', x: 'left--right-up--down', y: 'left--right-up--down', alen: 'length-width-length-over-width', awid: 'length-width-length-over-width', lw: 'length-width-length-over-width',
  bulge: 'bulge', angle: 'angle', in: 'inside-inside-by-area', ain: 'inside-inside-by-area', len: 'out', knot: 'knot-in--out' };
const flipKeyOf = (tr) => tr.app?.commands?.keysFor?.('track.flipAtPlayhead')?.[0] || 'F';

/** The run scene shot `shot` falls in (the playhead's while there is no shot). */
export function runSceneOf(tr, run, shot) {
  const s = tr.scenes?.[shot];
  return Math.max(0, sceneAt(run?.scenes || [], s ? (s.start_ms + s.end_ms) / 2 : playheadFrameStart(tr.app?.player)));
}
/** What the labels read: {tr, run, shot, k (run scene), groups (its pinned groups), dec (the tracker's pick record)}. */
export function pickCtx(tr, run, shot) {
  const k = runSceneOf(tr, run, shot);
  return { tr, run, shot, k, groups: run ? sceneGroups(run, k) : {}, dec: (run ? decisionsOf(run.notes) : [])[k] || null };
}
const kindOf = (x, c) => { const q = groupOfChannel(c); return q && chipVariants(x.run, c)[0] !== c ? ' · ' + (VARIANT_WORDS[q.kind] || q.kind).toLowerCase() : ''; };
/** Channel c in words: a part by its group name, a pair, the shaft with its share, the tracker's choice with what it picked. */
export function chipLabel(x, c) {
  const q = groupOfChannel(c), r = x.run;
  if (c === 'shaft') return shaftChipText(r?.shaftSrc?.[x.k]);
  if (partOf(c)) return shaftChipText(r?.partSrc?.[partOf(c)]?.[x.k], partOf(c));
  if (relParse(c)) return relLabel(x.groups, c);
  const chosen = x.dec?.chosen;
  if (c === 'primary' && chosen && chosen !== 'primary') return `${channelWord(c)} · ${chipLabel(x, chosen)}`;
  return (q ? labelOf(x.groups, c) : channelWord(c)) + kindOf(x, c);
}

/** The signals of `run` a menu lists for shot `shot`, in words: [{c (channel id), label}]; `here`, the one that plays, always in it. */
export function signalRows(tr, run, shot, here = null) {
  const x = pickCtx(tr, run, shot), cs = pickerChannels(run);
  return [...cs, ...(here && !cs.includes(here) ? [here] : [])].map((c) => ({ c, label: chipLabel(x, c) }));
}

// ---- the shaft and the depth parts (lib/shaft-source.js): what they read, why one is not offered here ----
const READ_WORD = { points: 'the visible penis points', sam: "SAM's outline" };
const readWord = (r, part) => (part && r === 'points' ? `the visible ${partWord(part)} points` : READ_WORD[r] || r);
/** The Shaft (or depth part) row's tip: what the script follows when it is picked. */
export function shaftTip(tr, part = null) {
  const w = part ? partWord(part) : 'shaft';
  return [`The script follows how much of the ${w} is out`, `0 is ${part ? 'deepest' : 'hilted'}, 100 is fully out; your depth marks set the ends`,
    `Read from SAM's outline, else ${readWord('points', part)}`, 'Held or unsure stretches come from the mix', `${flipKeyOf(tr)} flips it if it reads upside down`].join('\n');
}
/** The shaft reading's lines on the source chip (i: the run scene's shaftSrc / partSrc record). */
export function shaftNote(i, part = null) {
  if (!i) return '';
  if (!i.ok) return `Not read in this shot: ${i.why}\nThe shot's own signal plays instead`;
  const other = i.other ? `\n${cap(readWord(i.other.reading, part))}: ${i.other.why ? 'none here' : `repeats ${i.other.q.toFixed(2)}`}` : '';
  const rest = i.how ? `; the rest ${i.how === 'fusion' ? 'from the mix' : 'as straight lines'}` : '';
  return `Read from ${readWord(i.reading, part)} (repeats ${i.q.toFixed(2)})${other}\nMeasured on ${Math.round(100 * i.share)} % of this shot${rest}`;
}
/** The source chip's tip for channel c: what it is, then only the exceptions that are true (at most three lines). */
export function chipTip(x, c) {
  const r = x.run, lbl = chipLabel(x, c), q = groupOfChannel(c);
  if (c === 'shaft') return `Signal: ${lbl}\n${shaftNote(r?.shaftSrc?.[x.k])}`.trim();
  if (partOf(c)) return `Signal: ${lbl}\n${shaftNote(r?.partSrc?.[partOf(c)]?.[x.k], partOf(c))}`.trim();
  const what = c === 'fused' ? "Every tracked part combined\nCamera moves cancel; the act's relationships lead"
    : c === 'primary' ? "The tracker's own pick for this shot"
      : c === 'flow' ? "Turn times from the whole picture's motion"
        : relParse(c) ? "Two parts' relative motion" : q && VARIANT_TIPS[q.kind] ? cap(VARIANT_TIPS[q.kind]) : '';
  const s = x.tr.scenes?.[x.shot], pr = q && r ? groupPresence(r, q.key, s ? s.start_ms : -Infinity, s ? s.end_ms : Infinity) : 1;
  const extra = pr < 1 ? `Present on ${Math.round(pr * 100)} % of the shot's frames` : camWeak(r) && camChannel(c) ? 'Camera estimate weak' : '';
  return [`Signal: ${lbl}`, what, extra].filter(Boolean).join('\n');
}

// ---- paw-kdh5j: each source row draws the stroke it would play (the kit menu's `draw` / `mark`), every row over the same time ----
const DRAW_MS = 8000;   // a longer shot: this much of it around the playhead (its strokes stay countable at the row's width)
/** The time [t0, t1] the rows of shot s draw: the shot, or DRAW_MS of a longer one around t, inside it. */
export function drawWindow(s, t) {
  const a = s.start_ms, b = s.end_ms, t0 = Math.max(a, Math.min(b - DRAW_MS, t - DRAW_MS / 2));
  return b - a <= DRAW_MS ? [a, b] : [t0, t0 + DRAW_MS];
}
/** An SVG path of script's points in shot s over the window: x 0..100 = its time, y 0..100 = pos 100..0. */
export function drawPath(script, s, [t0, t1]) {
  return (script || []).filter((p) => p.at >= s.start_ms && p.at < s.end_ms)
    .map((p, k) => `${k ? 'L' : 'M'}${(((p.at - t0) / (t1 - t0)) * 100).toFixed(2)} ${100 - p.pos}`).join('');
}
/** -> (source) -> the {draw, mark} of its row in this menu; a source two rows show is composed once. */
function drawings(tr, run, shot) {
  const s = tr.scenes?.[shot], now = () => tr.app?.player?.timeMs ?? 0, made = new Map();
  if (!s || run.restored) return () => ({});   // (a restored run has no tracks to compose a pick from)
  const w = drawWindow(s, now()), mark = () => { const x = ((now() - w[0]) / (w[1] - w[0])) * 100; return x >= 0 && x <= 100 ? x : null; };
  return (c) => ({ mark, draw: () => {
    if (!made.has(c)) { const x = tr.drawnScript(c, run.id, shot), path = (y) => { const d = drawPath(y, s, w); made.set(c, d); return d; }; made.set(c, x?.then ? x.then(path) : path(x)); }
    return made.get(c);
  } });
}

/** The radio items of run's source for shot `shot`: Flow timing / Fused / Tracker's choice first, the shaft and the depth
 *  parts, then the parts, pairs, bodies and the rest; only what has data in the shot (the picked one always shows); a
 *  grayed row counts the others. A row that cannot play here is grayed with a short label, its reason in its tip. */
export function sourceItems(tr, run, shot) {
  if (!run) return [];
  const x = pickCtx(tr, run, shot), cur = shot >= 0 ? tr.shotSource(run, shot) : run.channel || 'primary', drawn = drawings(tr, run, shot);
  const at = shot >= 0 ? shot : undefined, put = (c) => tr.setSource(c, run.id, 'row', at);
  const offer = (part, word) => {
    const o = tr.shaftOffer(run, shot, part), why = o.ok ? '' : o.why, src = part ? partSource(part) : 'shaft';
    return { label: cap(word), help: `${SRC}/shaft`, type: 'radio', checked: cur === src, disabled: !!why, tip: why ? `No ${word} read in this shot\n${cap(why)}` : shaftTip(tr, part), run: () => put(src), peek: { source: src, shot: at }, ...(why ? {} : drawn(src)) };
  };
  const shaft = offer(null, 'shaft'), depthParts = partNames(run).map((p) => offer(p, partWord(p)));
  const sc = tr.scenes?.[shot], t0 = sc ? sc.start_ms : -Infinity, t1 = sc ? sc.end_ms : Infinity;
  const chips = pickerChannels(run), vars = (c) => chipEntries(run, c, cur, t0, t1);   // (keeps the picked one)
  let gone = 0;
  const here = (c) => vars(c).length > 0 || (gone++, false);
  const radio = (c) => {
    const off = c !== 'primary' && c !== 'fused' && c !== 'flow' && !run.channels?.[c] && !relParse(c);
    return { label: chipLabel(x, c), help: SRC_HELP[c], type: 'radio', checked: cur === c, disabled: off, run: () => put(c), peek: { source: c, shot: at }, ...(off ? {} : drawn(c)) };
  };
  // paw-2lwvl: flow's timing (Track's default) is set per shot; Fused is Track's own timing
  const timing = (c) => (c === 'flow' ? { ...radio(c), tip: "Turn times from the whole picture's motion" } : c === 'fused' && chips.includes('flow') ? { ...radio(c), tip: "Fusion's own turn times, from the tracked parts" } : radio(c));
  // paw-mtsf: a part's variants in a submenu (a SAM run: its mask measures too: Left / right, Up / down, Bulge, Inside ...); its row draws the one that plays, else the first
  const entry = (c) => { const vs = vars(c); const on = vs.find((v) => v.channel === cur); return vs.length < 2 ? radio(vs[0]?.channel ?? c) : { label: chipLabel(x, c), checked: !!on || undefined, ...drawn((on || vs[0]).channel), items: vs.map((v) => ({ ...radio(v.channel), label: v.label, help: `${SRC}/${MEASURE_HELP[groupOfChannel(v.channel)?.kind] ?? 'parts'}` })) }; };
  const top = chips.filter((c) => c === 'flow' || c === 'fused' || c === 'primary'), parts = chips.filter((c) => groupOfChannel(c) && here(c));
  const pairs = [...new Set([...(relParse(cur) ? [cur] : []), ...relSuggestions(run), ...chips.filter((c) => /^who_(pair|p1h2|p2h1)_proj$/.test(c))])].filter(here);
  const all = chips.filter((c) => !top.includes(c) && !groupOfChannel(c) && !/^who_(pair|p1h2|p2h1)_proj$/.test(c) && here(c));
  const bodies = all.filter((c) => whoLabel(c)), rest = all.filter((c) => !whoLabel(c));
  const sect = (name, cs, f = entry) => { const help = `${SRC}/${name.toLowerCase()}`; return cs.length ? [{ section: name, help }, ...cs.map((c) => ({ ...f(c), help }))] : []; };
  return [...top.map(timing), shaft, ...depthParts, ...sect('Parts', parts), ...sect('Pairs', pairs, radio), ...sect('Bodies', bodies), ...sect('Other', rest),
    ...(gone ? [{ separator: true }, { label: `${gone} more with no data in this shot`, help: SRC, disabled: true }] : [])];
}

/** paw-t992h, the owner: "apply it when hovering as its more of a see and pick". Menu options (kit onactive / onclose) that play the row
 *  under the pointer / keys on run runId() (its `peek`: tracking previewPick, nothing written) once it has stayed 80 ms, so a sweep over the
 *  rows composes none of them; off the rows or the menu closed, what was there plays again; a click commits as before (one undo step). */
export function peekOpts(tr, runId) {
  let t = 0, last;
  // (paw-g5hio: its slow part, off the window's thread, from 30 ms on)
  const to = (p) => { if (p === last) return; last = p; clearTimeout(t); t = setTimeout(() => { tr.preparePick?.(p, runId()); t = setTimeout(() => tr.previewPick(p, runId()), 50); }, 30); };
  return { onactive: (it) => to((!it?.disabled && it?.peek) || null), onclose: () => { clearTimeout(t); last = undefined; tr.previewPick(null); } };
}
/** The run's parts with data (painted groups): [{key, label, color}]. */
export function runParts(run) {
  const has = (k) => run?.channels?.[k + '_x']?.v?.some((v) => v === v && v != null);   // a part with data (old runs keep empty ones)
  return run ? fusionGroups(run).filter((g) => has(g.key)).map((g) => ({ key: g.key, label: partLabel(g.name), color: semColor(g.name) })) : [];
}
/** The playhead to t, the start of a run's piece or stretch: into it, so F, K and the anchors act on that piece. */
export const seekInto = (tr, t) => tr.app.player.seek(frameFrom(t, gridOf(tr.app.player)));
/** The run's controls (the row, Adjust) follow the playhead inside the selected piece r: moved into shot `shot` when they are on another. */
export function goToShot(tr, r, shot) {
  const s = tr.scenes?.[shot];
  if (s && tr.editScene !== shot) seekInto(tr, Math.max(s.start_ms, r.t0));
}
/** Selects run's piece in shot `shot`, unfolds its Adjust (and fold `fold`) and shows the Inspector. */
export function openAdjust(tr, run, shot, fold = '') {
  const s = tr.scenes?.[shot], r = s && (tr.runRanges || []).find((q) => q.run === run.id && q.t0 < s.end_ms && q.t1 > s.start_ms);
  if (r) tr.rangeSel = r.id;
  tr.select?.(run.id);
  if (r) goToShot(tr, r, shot);
  tr.bandOpen = true;
  if (fold) setFold(tr.app, fold, true);
  tr.app?.showPanel?.('timeline.inspector');
}
/** A size chip's tooltip on `run`: a run Adjust cannot change (rederive.js deriveBlock: Flow track, Track part) has no settings to open. */
export const sizeTip = (x, run) => (deriveBlock(run) ? x.tip : `${x.tip}\nRight-click: its settings in Adjust`);
const VS = 'tracking-reference#the-runs-controls/vs';
/** The "Measured against" items of run in shot `shot`: Camera, None, a part, then "Camera removal…" (Adjust's fold). */
export function againstItems(tr, run, shot) {
  if (!run) return [];
  const against = (shot >= 0 ? tr.shotDerive(shot, run.id)?.against : null) || 'camera', at = shot >= 0 ? shot : undefined, put = (a) => tr.setAgainst(a, run.id, at);
  const parts = runParts(run), pair = tr.againstFixed(run, at), name = (k) => parts.find((p) => p.key === k)?.label || k;   // paw-7zm: a pair keeps its own
  return [
    { label: 'Camera', help: VS, type: 'radio', checked: against === 'camera', tip: 'Its motion removed, as set under Camera removal', run: () => put('camera'), peek: { against: 'camera', shot: at } },
    { label: 'None', help: VS, type: 'radio', checked: against === 'none', tip: 'Positions in the image', run: () => put('none'), peek: { against: 'none', shot: at } },
    ...(parts.length ? [{ label: 'A part', help: VS, checked: (!!pair || parts.some((p) => p.key === against)) || undefined, items: parts.map((p) => ({ label: p.label, help: VS, type: 'radio',
      checked: pair ? p.key === pair.b : against === p.key, disabled: !!pair, tip: pair ? `A pair uses its second part, ${name(pair.b)}` : undefined, run: () => put(p.key), peek: { against: p.key, shot: at } })) }] : []),
    { separator: true },
    { label: 'Camera removal…', help: 'tracking-reference#camera-removal', tip: 'Mode, strength and smoothing, in Adjust', run: () => openAdjust(tr, run, shot, 'camera') },
  ];
}
