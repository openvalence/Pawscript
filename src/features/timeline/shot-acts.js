// shot-acts.js -- a shot's own edits (its camera type, its cutaway, its ending, X-ray and its angle), one undo
// step each on the stored shots: the Shots row's right-click (ScenesLane, scenes-menu.js shotMenu) and the Inspector (paw-igadz)
// run the same ones.
import { setShots, timelineOf, durOf, tl } from './state.svelte.js';
import { signalRows } from '../tracking/run-pickers.js';
import { setShotType, setCutaway, setShotTag, setShotEnding, splitShotAt, SHOT_TYPES } from './shotlist.js';
import { shotKind, endingGuessed, shotSkip, shotFill, shotCarried } from './read.js';
import { TAG } from './acts.js';
import { shotMenu, scenesRowMenu, insetMenu } from './scenes-menu.js';
import { showContextMenu } from '../../ui/kit/contextmenu.js';
import { trackingOf } from './deps.js';
import { sceneStatus } from './scenes.js';
import { selShot, selHull, selText, shotLabel, contiguous } from './shots.js';
import { applySel, structure } from './commands-scenes.js';
import { endOf } from './transitions.js';
import { fadesOfShot, addFade, canDissolve, addDissolve, removeFade, setFadeLength } from './transitions.svelte.js';
import { modifierItems } from './add-menu.js';
import { addCtx } from './commands-add.js';
import { fmtMs } from '../../lib/video.js';
import { spanPicks } from './interact.js';
import { frameStartOf, navGridOf } from '../../lib/lane.js';
import { rosterFor } from '../tracking/roster.svelte.js';
import { whoName } from '../tracking/groups.js';

export const ENDING_WORDS = ['intro', 'outro', 'after'];
const ENDING_LABEL = { intro: 'Intro', outro: 'Outro', after: 'After', none: 'None' };
const CUT_LABEL = { scene: 'Cutaway: bridged', timing: 'Cutaway: tracked' };

/** The ending word shot i shows ('none': no word). T: the timeline (read.js), the shown one by default. */
export const endingShown = (app, i, T = timelineOf(app)) => { const k = shotKind(T, i); return ENDING_WORDS.includes(k) ? k : 'none'; };
/** One undo step on the stored shots, or a quiet word when nothing changes. */
export const putShots = (app, label, r, why = 'Already so') => (r ? app.transact(label, () => setShots(app, r)) : app.toast(why, 'quiet'));
/** Shot i's cutaway mode (null: not a cutaway). */
export const setCut = (app, i, m) => putShots(app, CUT_LABEL[m] ?? 'Not a cutaway', setCutaway(app.doc.shots, i, m));
/** Shot i's ending pick (his pick on the shot, read.js markEnding; null: back to the guess); the fix log says what it was. */
export const pickEnding = (app, i) => (v) => putShots(app, `Ending: ${v ? ENDING_LABEL[v] : 'guessed'} (was ${endingShown(app, i)})`, setShotEnding(app.doc.shots, i, v));

/** Shot i's own actions (scenes-menu.js shotMenu's `act`). */
export const shotActs = (app, i) => ({
  type: (ty) => putShots(app, ty ? `Shot type: ${SHOT_TYPES[ty].label}` : 'Shot type: detected', setShotType(app.doc.shots, i, ty)),
  cutaway: (m) => setCut(app, i, m),
  ending: pickEnding(app, i),
  tag: (tag, on) => putShots(app, tag === 'internal' ? `X-ray view ${on ? 'on' : 'off'}` : on ? `Angle: ${TAG[tag]?.label ?? tag}` : 'Angle: none', setShotTag(app.doc.shots, i, tag, on)),
});
/** The POV names as the shot types say them. */
export const shotNames = (app) => ({ c1: rosterFor(app).solo ? 'Actor' : whoName('c1'), c2: whoName('c2') });
/** Shot i's own items, wired (scenes-menu.js shotMenu). */
export const shotItems = (app, i) => shotMenu(app.doc.shots, i, { names: shotNames(app), keys: (id) => app.commands.keysFor?.(id)?.[0] || undefined, ending: endingShown(app, i) }, shotActs(app, i));

// ---- the Shots row's and the filmstrip's right-click: one menu for both rows ----
const WORD = { baked: 'baked', live: 'live', filled: 'filled', bridged: 'bridged', generated: 'generated', '': 'not tracked yet' };
/** Shot i's tracked state: 'baked' | 'live' (paw-x7w7) | 'filled' | 'bridged' | 'generated' | '' (not yet). */
export function shotState(app, i, T = timelineOf(app)) {
  const s = T.shots[i], tr = trackingOf(app), why = shotSkip(T, i);
  if (why.startsWith('filled')) return 'filled';
  if (why.includes('bridged')) return 'bridged';
  if (why) return 'generated';
  const bk = tr?.bakeState?.(i).state;
  if (bk) return bk;
  const st = sceneStatus(s, app.doc.axes[app.doc.activeAxis] || [], tr?.ghost?.(tr.shotRunOf?.(s)?.id ?? '') ?? null);
  return st.state === 'accepted' ? 'baked' : st.state === 'ghost' ? 'live' : '';
}
/** 0:10.0, a time to a tenth of a second. */
export const tenths = (ms) => fmtMs(ms).slice(0, -2);
/** The menu's heading: 'Shot 3 · 0:10.0 to 0:14.5 · live' (a selection: its hull, and the state when every shot is in it). */
export function shotTitle(app, shots, T = timelineOf(app)) {
  const list = T.shots, [h0, h1] = selHull(list, shots), st = [...new Set(shots.map((k) => WORD[shotState(app, k, T)]))];
  const what = shots.length > 1 ? selText(list, shots) : `${list[shots[0]]?.cutaway ? 'Cutaway' : 'Shot'} ${shotLabel(list, shots[0])}`;
  return `${what} · ${tenths(h0)} to ${tenths(h1)} · ${st.length === 1 ? st[0] : 'mixed'}`;
}
// F1 on a signal's row: its entry in the guide
const SOURCE_HELP = { flow: 'tracking-reference#sources/flow-timing', fused: 'tracking-reference#sources/fused', primary: 'tracking-reference#sources/trackers-choice' };
/** 'What it plays': a radio per run that covers shot i, and under a run with other channels a radio per channel; the pick is one undo step (linkScene). */
export function playsItems(app, i) {
  const tr = trackingOf(app), s = tr && app.doc.shots?.[i];
  if (!s || !tr.linkScene) return [];
  const here = tr.sceneLink?.(i), runs = (tr.runs || []).filter((r) => r.range && r.range.start < s.end_ms && r.range.end > s.start_ms);
  return runs.flatMap((r) => {
    const on = here?.runId === r.id, sigs = on ? signalRows(tr, r, i, here.channel) : [];
    return [{ id: `plays-${r.id}`, label: tr.nameOf(r.id), tip: 'Play this run in the shot', help: 'tracking#what-the-script-plays', type: 'radio', checked: on, run: () => app.transact(`Shot plays ${tr.nameOf(r.id)}`, () => tr.linkScene(i, r.id, here?.runId === r.id ? here.channel : 'primary')) },
      ...(sigs.length > 1 ? sigs.map(({ c, label }) => ({ id: `plays-${r.id}-${c}`, label: `  ${label}`, tip: 'Play this signal of the run', help: SOURCE_HELP[c] ?? 'tracking-reference#sources', type: 'radio', checked: here.channel === c, run: () => app.transact(`Shot plays ${label}`, () => tr.linkScene(i, r.id, c)) })) : [])];
  });
}

/** A cutaway inset's own items (scenes-menu.js insetMenu). */
export const insetItemsOf = (app, { i }) => insetMenu(app.doc.shots[i]?.cutaway, { cutaway: (m) => setCut(app, i, m) });

/** A right-click on shot i (the Shots row, the filmstrip). The click selects the shot unless it is selected already (the range stays: a
 *  right-click is not a Track selection); then the menu of the selection. ctx: {t (the time clicked), q (an inset under it), top (the
 *  hatch's items)}. */
export function openShotMenu(app, e, ctx) {
  const items = shotMenuItems(app, ctx);
  if (items) showContextMenu(e, items, { source: e.currentTarget });
}
/** The items openShotMenu shows ({i, t, q, top}), the click's selection made. */
export function shotMenuItems(app, { i, t, q = null, top = [] }) {
  const T = timelineOf(app), list = T.shots, tr = trackingOf(app);
  if (!tl.shots.includes(i)) applySel(app, selShot(i), 'menu', { seek: false, range: false });
  const shots = [...tl.shots], multi = shots.length > 1, [h0, h1] = selHull(list, shots), s = list[i], fr = Math.max(1, Math.round(app.player.frameMs || 1));
  const at = frameStartOf(t, navGridOf(app.player)), fx0 = multi ? { in: true, out: true } : fadesOfShot(app, list, i);
  const kinds = shots.map((k) => shotKind(T, k) ?? ''), flows = shots.map((k) => (shotKind(T, k) && !endingGuessed(T, k) ? (shotCarried(T, k) ? 'continue' : 'mute') : ''));
  const target = multi ? 'multi' : s?.cutaway ? 'cutaway' : 'shot';
  const states = shots.map((k) => tr?.bakeState?.(k));
  const gap = multi && !contiguous(shots), keys = (id) => app.commands.keysFor?.(id)?.[0] || undefined;
  const m = {
    tab: app.mode, keys, target, title: shotTitle(app, shots, T), n: shots.length, top, shot: multi ? null : shotItems(app, i),
    inset: q && !multi ? insetItemsOf(app, q) : null, plays: multi ? null : playsItems(app, i),
    accept: states.some((b) => b?.state === 'live') ? { label: 'Bake', tip: 'Make the live points here permanent' } : null,
    unbake: states.some((b) => b?.canUnbake) ? { label: 'Unbake', tip: 'Play the run live again, not the points' } : null,
    mergeLabel: gap ? `Merge shots ${shotLabel(list, shots[0])} to ${shotLabel(list, shots.at(-1))}` : null,
    mergeTip: gap ? `Remove every cut from shot ${shotLabel(list, shots[0])} to shot ${shotLabel(list, shots.at(-1))}, the shots between too` : null,
    cutaway: { kind: kinds.every((k) => k === kinds[0]) ? kinds[0] : '', flow: flows.every((k) => k === flows[0]) ? flows[0] : '', timing: shots.every((k) => shotFill(T, k) === 'timing') },
    fx: spanPicks(app, modifierItems(addCtx(app).recent), h0, h1),
    can: { zoom: true, cut: !!splitShotAt(app.doc.shots, at, fr), shotNext: i < list.length - 1, shotPrev: i > 0, describe: app.commands.enabled('track.describeScene'), described: !!s?.describe,
      cutaway: true, mergeShots: multi, fadeIn: !fx0.in, fadeOut: !fx0.out, dissolve: canDissolve(app, list, i), removeIn: !!fx0.in, removeOut: !!fx0.out },
    fadeKind: { in: fx0.in?.kind, out: fx0.out?.kind },
  };
  return scenesRowMenu(m, {
    zoom: () => { const pad = (h1 - h0) * 0.03; app.setView({ start: h0 - pad, span: h1 - h0 + 2 * pad }); },
    cut: () => structure.splitShot(app, at),
    shotNext: () => structure.mergeShot(app, i, 1), shotPrev: () => structure.mergeShot(app, i, -1),
    describe: () => app.commands.run('track.describeScene', { index: i }),
    cutaway: () => structure.cutaway(app, shots), timing: () => structure.timing(app, shots), mergeShots: () => structure.mergeShots(app, shots),
    accept: () => tr.bake({ shots }), unbake: () => app.commands.run('tracking.unbake', { shots }),
    fadeIn: () => addFade(app, list, i, 'in'), fadeOut: () => addFade(app, list, i, 'out'), dissolve: () => addDissolve(app, list, i), removeIn: () => removeFade(app, fx0.in), removeOut: () => removeFade(app, fx0.out),
  });
}

/** A right-click on the cut before shot i: it is selected (so the keys act on it), then Go to, Move a frame earlier / later, Merge across. */
export function openCutMenu(app, e, i) {
  const items = cutMenuItems(app, i);
  if (items) showContextMenu(e, items, { source: e.currentTarget });
}
export function cutMenuItems(app, i) {
  const list = timelineOf(app).shots, c = list[i];
  if (!c) return null;
  tl.cut = c.start_ms;
  return (scenesRowMenu({ tab: app.mode, keys: (id) => app.commands.keysFor?.(id)?.[0] || undefined, target: 'cut', title: `Cut at ${tenths(c.start_ms)}`, can: { go: true, earlier: true, later: true, merge: true, dissolve: canDissolve(app, list, i) } }, {
    dissolve: () => addDissolve(app, list, i),
    go: () => app.player.seek(c.start_ms), earlier: () => structure.nudgeCut(app, -1), later: () => structure.nudgeCut(app, 1), merge: () => structure.removeCut(app, i),
  }));
}

/** A right-click on a fade's grip: Remove the fade, Set the length… (a dialog; `ask(spec)` opens it: features/inspector/dialogs.js openDialog). */
export function openFadeMenu(app, e, x, ask) { showContextMenu(e, fadeMenuItems(app, x, ask), { source: e.currentTarget }); }
export function fadeMenuItems(app, x, ask) {
  const fm = app.player.frameMs || 1000 / 30;
  return (scenesRowMenu({ tab: app.mode, target: 'fade', fadeKind: { in: x.kind }, title: `${x.kind === 'dissolve' ? 'Dissolve' : 'Fade'} at ${tenths(x.ts)}`, can: { removeFade: true, setLength: !!ask } }, {
    removeFade: () => removeFade(app, x),
    setLength: () => ask({ title: 'Set the length of the fade', ok: 'Set', note: 'Frames like f9, or seconds like 0.3s.',
      fields: [{ key: 'ms', label: 'Length', value: `f${Math.max(1, Math.round((endOf(x, durOf(app)) - x.ts) / fm))}`, kind: 'time', hint: 'f9 · 0.3s', parse: (v) => parseFadeLength(v, fm) }],
      onsubmit: ({ ms }) => { if (!(ms >= fm / 2)) return 'The fade needs at least one frame'; setFadeLength(app, x, ms); } }),
  }));
}
/** '12', 'f9', '9f' (frames), '0.3s' / '300ms' -> ms (NaN when it is none of them). A bare number is frames. */
export function parseFadeLength(v, fm) {
  const t = String(v).trim().toLowerCase(), n = parseFloat(t.replace(/^f/, ''));
  if (!Number.isFinite(n)) return NaN;
  return /ms$/.test(t) ? n : /s$/.test(t) ? n * 1000 : n * fm;
}
