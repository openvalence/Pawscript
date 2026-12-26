// steps.js -- first-run hints (paw-kxwz): which step of the quick start (docs/guide/quick-start.md) the open document is
// at, the one line that says the next step with its key, and the hint settings. Pure (test/onboard-steps.test.mjs).
//
// Settings: 'onboard.hints' true / false (absent: decided once at boot, on for a profile with no recent projects, so the
// owner's and every existing profile stay quiet), 'onboard.dismissed' [step ids hidden with the hint's x].
import { runOf } from '../timeline/read.js';
import { sceneStatus } from '../timeline/scenes.js';
import { isIgnore, isUnassigned } from '../tracking/groups.js';
import { FLOW_ID } from '../tracking/flow-pass.js';

const painted = (g) => !!g && !isIgnore(g) && (g.poly?.length >= 3 || !!g.mask);

const TOUCHED = ['describe', 'camera', 'kind', 'transition', 'groups', 'type', 'cutaway'];   // Detect's, Describe's, his
/** T: the timeline (read.js; app.doc.timeline); i: the shot in question (tracking's currentScene); script: the active axis;
 *  ghost: the run covering that shot (tracking: tr.ghost(runForScene(...))) or null;
 *  unplayed: a run plays live in it and he has not played it since the track (NextStep.svelte). -> facts for stepOf. */
export function factsOf(T, i = -1, script = [], ghost = null, unplayed = false) {
  const shots = T?.shots || [], s = shots[i];
  // a video opens as one whole shot: until Detect, Describe or a paint touches it, the step is still the cuts
  // (wholeShot's empty transition is none, and the shot type the Live action switch set, live-action.js withCamera, is not his)
  const fresh = shots.length === 1 && !TOUCHED.some((k) => { const v = shots[0][k]; return v != null && !(k === 'type' && 'typeBeforeLive' in shots[0]) && !(v.constructor === Object && Object.values(v).every((x) => x == null)); });
  if (!s || fresh) return { shots: shots.length, fresh };
  const [lo, hi] = runOf(T, i) || [i, i];   // the groups of the action run (any of its shots holds them)
  const groups = shots.slice(lo, hi + 1).flatMap((x) => x.groups || []).filter(painted);
  const st = sceneStatus(s, script, ghost).state;
  return { shots: shots.length, named: groups.some((g) => !isUnassigned(g)), unnamed: groups.some(isUnassigned), tracked: st === 'ghost', accepted: st === 'accepted' && s.kind !== 'still', unplayed, flow: ghost?.source?.tracker === FLOW_ID };   // a still's hold is made by the app: nothing was tracked
}

/** -> 'cuts' | 'paint' | 'name' | 'track' | 'accept' | 'check' | 'draft' | 'next'; noCard (no tracker for Fusion track here, NextStep.svelte): 'flow'
 *  and 'part' in place of painting for a T that is off */
export function stepOf(f) {
  if (!f?.shots || f.fresh) return 'cuts';
  if (!(f.flow && (f.named || f.unnamed))) {   // parts painted over a Flow draft are not tracked yet: on to the painted steps
    if (f.accepted) return f.unplayed ? 'check' : f.flow && !f.noCard ? 'draft' : 'next';
    if (f.tracked) return 'accept';
  }
  if (f.noCard) return f.named || f.unnamed ? 'part' : 'flow';
  if (f.unnamed) return 'name';   // one unnamed part is enough: T leaves it out
  return f.named ? 'track' : 'paint';
}

// {command id} = its key caps; the rest is text. tab: where the step is done (named with its key when elsewhere: 'Track tab: ', so no line has a colon of its own).
export const LINES = {
  cuts: ['scenes', 'In the Shots panel, Detect finds the cuts and Describe all marks the actions. {timeline.key.cut} cuts here, a double-click on a false cut merges it. Then {mode.track} opens the Track tab.'],
  paint: ['track', 'Click the shot, park where every part shows, press {tracking.groups} and paint the penis, the torso over the hips of the Bottom (receives) and the part it goes into.'],
  name: ['track', 'Name each part with {tracking.groupsAssign} over it, {tracking.groupsWho1} Bottom (receives) or {tracking.groupsWho2} Top (gives), then the part. Unnamed parts are not tracked.'],
  track: ['track', 'Fusion track {track.gridFrame} tracks the selected shot or range. With nothing selected it tracks the action at the playhead, or the whole video if it has no shots.'],
  flow: ['scenes', 'Flow track in the Shots panel makes a script of the whole video. Fusion track is off, because it needs a supported graphics card.'],
  part: ['track', 'Track part {track.run} follows one painted part. Fusion track is off, because it needs a supported graphics card.'],
  // paw-x7w7: a run plays live, so app.script covers the shot at once and 'accept' shows only while a run covers under half
  // of it; 'next' carries the check, Bake and Publish.
  accept: ['track', 'This shot plays in your script. {track.flipAtPlayhead} flips it, {tracking.anchorIn} / {tracking.anchorOut} anchor fully in / out here.'],
  check: ['track', 'Play the shot with {player.toggle}. The line goes down when the body goes in. If it goes up there, {track.flipAtPlayhead} turns the shot over.'],
  draft: ['track', 'Flow track drafted this shot. {track.flipAtPlayhead} turns it over. For a better line, press {tracking.groups} and paint its parts. {file.publish} publishes the .funscript.'],
  next: ['track', '{track.flipAtPlayhead} flips a tracked shot, {tracking.bake} bakes it for good. Click the next shot to go on. {file.publish} publishes the .funscript.'],
};
const TABS = { scenes: ['mode.scenes', 'Shots tab'], track: ['mode.track', 'Track tab'] };

/** -> [{t} | {keys}] for the step, in the tab `mode`; keysFor(id) -> [binding] (an unbound command's key is left out). */
export function lineOf(step, mode, keysFor) {
  const [tab, text] = LINES[step] || [];
  if (!text) return null;
  const out = [];
  const key = (id) => { const k = keysFor(id)?.[0]; if (k) out.push({ keys: k }); return !!k; };
  if (tab !== mode) { if (key(TABS[tab][0])) out.push({ t: ' ' }); out.push({ t: TABS[tab][1] + ': ' }); }
  for (const part of text.split(/(\{[\w.]+\})/)) {
    const m = part.match(/^\{([\w.]+)\}$/);
    if (!m) { if (part) out.push({ t: part }); }
    else key(m[1]);
  }
  return out;
}

export const hintsOn = (settings) => settings.get('onboard.hints') === true;
export const dismissedOf = (settings) => { const d = settings.get('onboard.dismissed', []); return Array.isArray(d) ? d : []; };
export const dismiss = (settings, step) => settings.set('onboard.dismissed', [...new Set([...dismissedOf(settings), step])]);
/** on: show again from the start (the dismissed ones too); off: none. */
export function setHints(settings, on) {
  settings.set('onboard.hints', !!on);
  if (on) settings.set('onboard.dismissed', []);
}
/** Once per profile (boot): a profile with no recent projects is new and gets the hints; any other keeps quiet. */
export function initHints(settings) {
  if (typeof settings.get('onboard.hints') === 'boolean') return;
  const recent = settings.get('recent', []);
  settings.set('onboard.hints', !(Array.isArray(recent) && recent.length));
}
/** The step the hint shows (null: none). f: factsOf; media: a video is open. */
export function hintStep(settings, f, { media = true } = {}) {
  if (!hintsOn(settings) || !media) return null;
  const s = stepOf(f);
  return dismissedOf(settings).includes(s) ? null : s;
}
