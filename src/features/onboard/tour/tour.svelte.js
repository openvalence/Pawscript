// tour.svelte.js -- the guided tour (Help › Take the tour): the user makes a script of the sample's video, in a folder of its own.
// One tour per window. It only looks: every 200 ms (tick, run by Tour.svelte) the open document's facts are read and the step they
// complete is left (steps.js), so undo, another order, a closed project or a restart cannot confuse it. What a step does for him
// goes through the app's commands. Kept in the setting 'onboard.tour' {path, id, began} until it ends, so it goes on where it was.
import truth from '../../../../dev/sample/truth.json' with { type: 'json' };
import { peekTracking } from '../../tracking/tracking.svelte.js';
import { groupsFor, peekGroups } from '../../tracking/groups.svelte.js';
import { isIgnore, isSuggested, isUnassigned, partWord, whoName } from '../../tracking/groups.js';
import { FLOW_ID } from '../../tracking/flow-pass.js';
import { ui } from '../../palette/state.svelte.js';
import { pickLook, trying } from '../../timeline/looks.svelte.js';
import { findLook } from '../../../lib/fx-looks.js';
import { scriptOf } from '../../../lib/script-of.js';
import { posAt } from '../../../lib/core/script.js';
import { pathKey } from '../../../app/home.js';
import { setLive } from '../../tracking/live-action.js';
import { copyVideo } from '../sample.js';
import { CLIP, stepsOf, onPC, move, look, backwardIn } from './steps.js';

const { seeds, turns, cuts, fps, frames } = truth;
const ms = (f) => Math.round((f * 1000) / fps);
// what the clip shows, from the file it was made with: its shots, and the frame of the first one the two parts are painted on. That shot
// has small strokes, then long ones that get deeper: Flow draws them alike, Fusion with the right depth tells them apart
const SPANS = [0, ...cuts, frames].map(ms).slice(0, -1).map((a, i, l) => [a, l[i + 1] ?? ms(frames)]);
const SHOT = 0, SEED = seeds[SHOT], PAINT = ms(SEED.frame);
/** The frame the parts' outlines are true on is the one that shows. */
export const onPaintFrame = (app) => Math.abs(app.player.timeMs - PAINT) < 30;
const partOf = (who) => Object.values(SEED.groups).find((g) => g.who === who);
/** The two parts as the brush paints them, {who, part, radius, strokes [[[x, y]]]}. */
export const PARTS = { top: partOf('c2'), bottom: partOf('c1') };
const nameOf = (g) => ({ key: g.who === 'c1' ? '1' : '2', who: whoName(g.who), type: partWord(g.part) });
export const STEPS = stepsOf(CLIP, { top: nameOf(PARTS.top), bottom: nameOf(PARTS.bottom) });

/** id: the step ('end': the last card); path: the tour's video; null: no tour. s: the facts of its document (null: closed); pos:
 *  where the panel was dragged to, [x, y]. */
export const tour = $state({ path: null, id: '', began: 0, s: null, took: 0, pos: null, todo: [] });   // todo: skipped steps the tour still has to do, once the tracker is free
let st = { open: false, since: 0 }, mem = null, lastT = 0, lastRecent = null, last = null;

export const tourOn = (app) => !!tour.path && !!app.doc.media && pathKey(app.doc.media.path) === pathKey(tour.path);
const save = (app, left = false) => app.settings.set('onboard.tour', tour.path && tour.id !== 'end' ? { path: tour.path, id: tour.id, began: tour.began, ...(left && { left }) } : null);

/** Help › Take the tour: the one he left, or that waits in another tab, goes on where it was; none, or one that shows already: a fresh
 *  copy. -> bool */
export async function startTour(app) {
  const kept = app.settings.get('onboard.tour'), shows = !app.tabs.home && tourOn(app.tabs.current ?? app);
  if (kept?.path && !shows && (await Promise.resolve(app.backend.exists(kept.path)).catch(() => false))) {
    if (!tour.path) Object.assign(tour, { path: kept.path, id: STEPS.some((x) => x.id === kept.id) ? kept.id : STEPS[0].id, began: 0, s: null });
    return reopen(app);
  }
  const path = await copyVideo(app);
  if (!path) return false;
  Object.assign(tour, { path, id: '', began: Date.now(), s: null, took: 0, todo: [] });
  if (!(await app.tabs.open([path]))) { tour.path = null; return false; }
  setLive(app.tabs.current, false);   // the sample is drawn; a new video opens live for someone who scripts live action (the Welcome)
  app.tabs.current.history.reset();   // the clip opens this way: his first undo does not turn Live action on
  app.tabs.current.setMode('scenes');
  enter(app.tabs.current, STEPS[0].id);
  return true;
}
/** The tour's tab again (its project was closed, or another one shows). */
export async function reopen(app) {
  if (!(await app.tabs.open([tour.path]))) return false;
  if (tour.id !== 'end') enter(app.tabs.current, tour.id);
  return true;
}
/** The panel goes. The project stays, and Take the tour goes on from this step. */
export function leaveTour(app) { save(app, true); hold(app, null); tour.path = null; tour.s = null; tour.todo = []; }
let held = null;
/** A step is about one shot or frame: the pointer on its way over the lanes moves no playhead of player p. null: it scrubs again. */
export function hold(app, p) {
  if (held && held !== p) held.hoverHold = held === app.player && !!peekGroups(app)?.on;
  held = p;
  if (p) p.hoverHold = true;   // at each look: the Groups tool lets go of it when it closes
}
let started = false;
/** Once per window: the tour that was open when Pawscript was closed goes on (its document comes back with the tabs). */
export async function resumeTour(app) {
  const kept = app.settings.get('onboard.tour');
  if (started || !kept?.path || kept.left) { started = true; return; }
  started = true;
  if ((await Promise.resolve(app.backend.exists(kept.path)).catch(() => false)) && !tour.path) Object.assign(tour, { path: kept.path, id: STEPS.some((x) => x.id === kept.id) ? kept.id : STEPS[0].id, began: 0, s: null });
}

export const stepNow = () => STEPS.find((x) => x.id === tour.id) ?? null;
export const listNow = () => onPC(STEPS, tour.s ?? {});
export function go(app, dir) { const s = readFacts(app); enter(app, move(STEPS, tour.id, s, dir), s); }

// ---- the facts ----
function factsOf(app) {
  const tr = peekTracking(app), G = peekGroups(app), script = scriptOf(app, 'stroke'), shots = app.doc.shots, runs = (tr?.runs || []).filter((r) => !r.mod);
  if (last?.script !== script || last.shots !== shots) last = { script, shots, backward: backwardIn(turns, SPANS, (t) => posAt(script, t)) };
  const groups = shots.map((x) => (x.groups || []).filter((g) => !isIgnore(g) && !isSuggested(g) && (g.poly?.length >= 3 || g.mask))).sort((a, b) => b.length - a.length)[0] || [];
  const fr = runs.find((r) => r.groupSeeds?.length), fi = fr ? shots.findIndex((x) => x.start_ms <= (fr.range.start + fr.range.end) / 2 && x.end_ms > (fr.range.start + fr.range.end) / 2) : -1;
  return {
    shots: shots.length, backward: last.backward, playing: app.player.playing, reading: !!ui.open || !!document.querySelector('[data-help-card]'), tool: !!G?.on, picking: !!G?.picker, painted: groups.length, named: groups.filter((g) => !isUnassigned(g)).length,
    flow: runs.some((r) => (r.tracker?.id ?? r.tracker) === FLOW_ID), fused: !!fr,
    canDepth: fi >= 0 && tr.shotSource(fr, fi) === 'fused', depth: fi >= 0 ? tr.fuseControls(fi, fr.id).depth || '' : '', depthOpen: !!document.querySelector('[data-testid="fuse-popover"]'), chip: document.querySelector('[data-testid="fuse-group"]')?.textContent.trim() || 'fused',
    mods: trying.id ? 0 : app.doc.marks.filter((m) => m.kind === 'mod').length,   // a look tried under the pointer is in the document until it leaves
    published: app.project?.published?.version || 0, gpu: tr?.listed ? !!tr.gridTracker : null,
    busy: ['track', 'scenes'].includes(tr?.busy) ? tr.busy : '', frac: tr?.busy ? tr.progressFrac : 0, label: tr?.busy ? tr.progressLabel : '', error: tr?.error || '',
  };
}
function readFacts(app) {
  const f = factsOf(app);
  mem ??= { here: 0, first: f.backward, turned: false, helped: false, had: f.named, old: f.error };
  if (f.backward.length) mem.turned = true;
  if (!f.error) mem.old = '';   // an error from before the step is not the step's
  return { ...f, ...mem, error: f.error === mem.old ? '' : f.error.split('\n')[0].split(/\.\s/)[0].replace(/\.$/, '') };
}
/** The command that explains what is under the pointer (F1, whatever its key is now); the shortcut list where there is none. */
export const helpId = (app) => ['help.this', 'palette.help'].find((id) => app.commands.get(id));

/** One look (Tour.svelte, every 200 ms while the tour's document shows). */
export function tick(app, now = performance.now()) {
  const step = stepNow();
  if (!step || !tourOn(app) || app.tabs.home) { lastT = 0; return; }
  hold(app, app.player);
  if (lastT && app.player.playing && mem) mem.here += Math.min(500, now - lastT);
  lastT = now;
  const recent = app.commands.recent;
  if (recent !== lastRecent) { if (lastRecent && mem && recent[0] === helpId(app)) mem.helped = true; lastRecent = recent; }   // a new list at each run
  const was = tour.s?.backward ?? [], wasBusy = tour.s?.busy, s = readFacts(app);
  if (JSON.stringify(s) !== JSON.stringify(tour.s)) tour.s = s;
  if (step.id === 'flip' && s.first.length > 1 && s.backward.length && was.length > s.backward.length) { mem.first = s.backward; toShot(app, s.backward[0]); }   // the next one that runs backward
  if (s.error && (step.id === 'help' || (step.id === 'flow' && wasBusy === 'scenes'))) { tour.todo = []; enter(app, 'cuts', s); mem.old = ''; return; }   // Detect failed behind it: its step says so
  if (step.gpu && s.gpu === false) return enter(app, move(STEPS, step.id, s), s);
  if (tour.todo.length && s.gpu !== null && !s.busy) {
    const [id, ...rest] = tour.todo, x = onPC(STEPS, s).find((q) => q.id === id);
    tour.todo = rest;
    if (x && !x.done(s)) { if (!SKIP[id](app, s) && id === step.id) go(app, 1); return; }   // the next look sees what it did
  }
  const r = look(step, st, s, now);
  st = r.st;
  if (r.go) enter(app, move(STEPS, step.id, s), s);
}

// ---- what a step sets up when it begins, and Show it: the tab, the panel and the frame it is about; the control itself is his to press ----
const park = (app, t) => { app.player.pause(); app.player.seek(t); };
const toShot = (app, k) => { park(app, SPANS[k][0] + 200); };
const SETUP = {
  play: (app) => app.setMode('scenes'),
  cuts: (app) => app.showPanel('tracking.scenes'),
  flow: (app) => app.showPanel('tracking.scenes'),
  check: (app) => { app.setMode('track'); if (!app.player.playing) park(app, SPANS[0][0] + 5000); },   // past the small first strokes
  flip: (app, s) => { app.setMode('track'); toShot(app, s?.backward?.[0] ?? SHOT); },
  top: (app) => { app.setMode('track'); park(app, PAINT); },
  bottom: (app) => { app.setMode('track'); park(app, PAINT); },
  fuse: (app) => app.setMode('track'),
  depth: (app) => { app.setMode('track'); peekGroups(app)?.toggle(false); toShot(app, SHOT); },
  look: (app) => {
    app.setMode('track'); peekGroups(app)?.toggle(false); toShot(app, SHOT);
    if (document.querySelector('[data-testid="fuse-popover"]')) document.querySelector('[data-testid="fuse-group"] button, button[data-testid="fuse-group"]')?.click();   // the depth's popover lies over the line
  },
  mod: (app) => { app.setMode('track'); toShot(app, SHOT); app.commands.run('track.rangeToScene'); app.showPanel('timeline.library'); setTimeout(() => document.querySelector('[data-look="slap/hips"]')?.scrollIntoView({ block: 'center' }), 300); },
  publish: (app) => app.player.pause(),
};
export const show = (app) => SETUP[tour.id]?.(app, tour.s);
function enter(app, id, s = null) {
  tour.id = id; mem = null; skipped = ''; readFacts(app);
  if (id === 'bottom') mem.had = factsOf(app).painted;   // a stray piece of the first part is not the second
  st = { open: !stepNow()?.done(readFacts(app)), since: 0 };   // known at once: what is done before the next look counts
  if (id === 'end') { hold(app, null); app.player.pause(); tour.took = tour.began ? Date.now() - tour.began : 0; }
  else { SETUP[id]?.(app, s); hold(app, app.player); }   // after it: closing the Groups tool lets go
  tour.s = readFacts(app);   // drawn with the step: the last one's error is not this one's until the next look
  save(app);
  app.usage?.note('tour:step', { id });
}

// ---- Skip this step: the tour does it for him; true = it runs, and the step ends when it is done. A second press leaves the step ----
const run = (app, id) => app.commands.run(id);
async function paint(app, g) {
  const G = groupsFor(app);
  if (!onPaintFrame(app)) { park(app, PAINT); await new Promise((r) => setTimeout(r, 200)); }   // the strokes are true on that frame only
  if (!G.on) G.toggle(true);
  G.disarm(); G.setWho(g.who); G.pickPart(g.part); G.setRadius(g.radius);
  for (const s of g.strokes) {
    if (!G.begin(s[0][0], s[0][1], false)) break;
    for (const q of s.slice(1)) G.move(q[0], q[1]);
    G.end();
    await new Promise((r) => setTimeout(r, 5));
  }
  G.disarm();
}
export const TRACKS = new Set(['cuts', 'flow', 'fuse']);   // the tracker's own: one that waits is still done when he goes on without it
const SKIP = {
  cuts: (app) => run(app, 'track.detectScenes'),
  flow: (app) => run(app, 'track.flowPass'),
  flip: (app, s) => { for (const k of s.backward) { app.player.seek(SPANS[k][0] + 200); run(app, 'track.flipAtPlayhead'); } return false; },
  top: (app) => { paint(app, PARTS.top); return true; },
  bottom: (app) => { paint(app, PARTS.bottom); return true; },
  fuse: (app) => run(app, 'track.gridFrame'),
  depth: (app) => { const tr = peekTracking(app), r = tr.runs.find((x) => x.groupSeeds?.length); tr.setFuse(SHOT, { depth: CLIP.depth }, { run: r.id, label: 'Depth' }); return true; },
  look: (app, s) => { if (s.backward.includes(SHOT)) run(app, 'track.flipAtPlayhead'); return false; },
  mod: (app) => pickLook(app, findLook('slap/hips')),
  publish: (app) => run(app, 'file.publish'),
};
/** Skip does something for this step (else it only goes on). */
export const does = (id) => id in SKIP;
let skipped = '';
export function skip(app) {
  const s = readFacts(app), again = skipped === tour.id;
  skipped = tour.id;
  if (!again && SKIP[tour.id] && (s.busy || (s.gpu === null && TRACKS.has(tour.id)))) { tour.todo = [...tour.todo, tour.id]; return; }   // the tracker is starting or works on something else: tick does it once it is free
  if (again) tour.todo = tour.todo.filter((id) => TRACKS.has(id));
  if (again || (s.error && TRACKS.has(tour.id)) || !SKIP[tour.id]?.(app, s)) go(app, 1);   // a track that failed is left out; what needs no tracker is still done
}
