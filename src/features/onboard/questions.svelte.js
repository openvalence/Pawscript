// questions.svelte.js -- the setup's questions: one table (QUESTIONS), who is asked which, and what an answer sets. Each question is a
// setting that stays in Settings under the same name (its label and choices are the schema's, app/settings.svelte.js). Asked on the page
// of the very first start while it downloads (models/FirstStart.svelte), else in a dialog (Setup.svelte): the whole list for a new
// profile, only the new ones after an update, everything from Help › Setup.
//
// To ask about a setting in a later version: add a line, or raise the line's `since` when its default or its meaning changed. Nobody else is
// asked anything again.
//   id, key    the setting it writes
//   since      the version whose people know it: someone asked in an older one is asked it once (0.3.0 for what they had already)
//   says       the line under it: a text, or one for each choice (a function: of the settings); check: the words beside a switch
//   set        in place of the plain write; look: seen at once
//   ask        the title and the first line when it is the only one asked, later
//   library    needs a shell with a library folder; its row shows the folder and offers to move the projects there are
import { listProfiles, GENERIC } from '../../lib/analyze/profiles.js';
import { metaOf } from '../../app/settings.svelte.js';

export const QUESTIONS = [
  { id: 'scripts', key: 'onboard.scripts', since: '0.3.0', set: setScripts, says: {
    animation: 'Detect also looks for loops and held frames.', live: 'A new video opens with Live action on, a switch in the Shots panel.', both: 'For a filmed video, turn on Live action in the Shots panel.' } },
  { id: 'furry', key: 'content.furry', since: '0.3.0', check: 'Tails, sheaths and animal bodies in the lists' },
  { id: 'projects', key: 'project.newIn', since: '0.3.1', library: true, says: {
    appData: (s) => `Project files stay in one folder. ${s.get('paw.folder').trim() ? 'Publish writes a .paw into the Paw folder.' : 'Scripts still go beside the video.'}`, beside: 'Project files are written next to each video.' },
    ask: ['Keep new projects in the library?', 'So far, a new project was kept beside its video. Pawscript can now keep them all in one folder.'] },
  { id: 'name', key: 'details.creator', since: '0.3.0', says: 'Optional. Written as the creator in the scripts you publish.' },
  { id: 'device', key: 'review.profile', since: '0.3.0', says: 'Its speed limits, for playing and for Device safe exports.' },
  { id: 'theme', key: 'ui.theme', since: '0.3.0', look: true },
  { id: 'size', key: 'ui.density', since: '0.3.0', look: true },
  { id: 'keys', key: 'keys.preset', since: '0.3.0', says: { blender: 'The number row selects by point, segment or stroke.', ofs: 'The number row places points.' } },
  { id: 'updates', key: 'updates.checkAtStart', since: '0.3.0', check: 'It only tells you, and downloads nothing' },
  { id: 'log', key: 'usage.log', since: '0.3.0', check: 'What you do, in a daily file that stays on this PC' },
];

/** Is version a later than b ('' : before every one)? */
export function later(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** The newest question's version: what a profile that answered them all has in 'onboard.asked'. */
export const newest = (list = QUESTIONS) => list.reduce((v, q) => (later(q.since, v) ? q.since : v), '');
/** What is still to ask a profile whose 'onboard.asked' is `asked`. */
export const due = (asked, list = QUESTIONS) => list.filter((q) => later(q.since, asked));

/** Once per profile, before the first page or the app reads a setting. 'onboard.asked': '' = a new profile, its setup is not finished (a
 *  closed window, a failed download: it is asked again, with the answers so far); a version = asked up to there. A profile that was used before
 *  there was a setup keeps its projects where they were until it says otherwise. One that is not kept (a harness) is asked nothing. */
export function initSetup(settings) {
  if (settings.get('onboard.asked') !== null) return;
  // the first downloads' page writes models.* before there is an app: they alone are no use of it
  const used = Object.keys(settings.values).some((k) => !k.startsWith('models.'));
  if ((used || !settings.storage) && settings.values['project.newIn'] == null) settings.set('project.newIn', 'beside');
  settings.set('onboard.asked', !settings.storage ? newest() : used ? '0.3.0' : '');
}
/** The whole setup is still to be done. */
export const isNew = (settings) => settings.get('onboard.asked') === '';
export const answered = (settings) => { if (settings.get('onboard.asked') !== newest()) settings.set('onboard.asked', newest()); return settings.flush(); };

/** What the dialog shows (Setup.svelte): all: opened from Help; late: the start is over (App.svelte), new questions may be asked. */
export const setup = $state({ all: false, late: false });
/** The questions the dialog asks now: on the Projects page for a new profile, never over a video. */
export function asksNow(app) {
  if (setup.all) return QUESTIONS;
  const asked = app.settings.get('onboard.asked');
  if (asked === null) return [];
  return asked === '' ? (app.tabs?.home ? QUESTIONS : []) : setup.late ? due(asked) : [];
}

/** One question's label and choices, its setting's own, and the line under it. */
export function fieldOf(q, settings) {
  const m = metaOf(q.key), says = typeof q.says === 'object' ? q.says[settings.get(q.key)] : q.says, hint = typeof says === 'function' ? says(settings) : says;
  if (q.id !== 'device') return { label: m.label, hint, options: m.options };
  return { label: m.label, hint, options: listProfiles(settings.get('review.profiles')).map((p) => ({ value: p.id, label: p.id === GENERIC.id ? 'None, or not decided yet' : p.name })) };
}
/** An answer, written to the disk at once: the window may be closed while it downloads. */
export function answer(settings, q, v) {
  if (q.set) q.set(settings, v); else settings.set(q.key, v);
  return settings.flush();
}

/** What he scripts most: 'animation' | 'live' | 'both'. Live action alone has no use for the furry items: they go with it and come back
 *  after it. Between the other two his own Furry items stay as he set them. */
export function setScripts(settings, what) {
  const was = settings.get('onboard.scripts');
  settings.set('onboard.scripts', what);
  if ((was === 'live') !== (what === 'live')) settings.set('content.furry', what !== 'live');
}
