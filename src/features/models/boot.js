// boot.js -- paw-cdot: what is on the disk is read once per window at start (no network), and the tracking commands that
// need the models say so instead of starting a tracker that cannot load them: "Download the tracker models first", with
// the Models group one click away. The editor, playback and everything else work without models.
import { models, refresh, list } from './store.svelte.js';
import { rowState } from './logic.js';
import { openSettingsAt } from '../settings/commands.js';
import { peekTracking } from '../tracking/tracking.svelte.js';

/** The commands that start a model tracker (features/tracking/commands.js). */
export const NEEDS_MODELS = ['track.gridFrame', 'track.run', 'track.plan'];
export const SAY = 'Download the tracker models first';
export const SAY_TAGGER = 'Download the tagger first. Describe and Suggest need it';
let read = null;
export const offer = (app, words) => { app.toast(words, 'warn', { action: { label: 'Models…', run: () => openSettingsAt(app, 'Models') } }); refresh(app); };   // files he copied into the folder himself: there at the next click

/** The SAM size a track asks for (its own, or the shaft's) that is known not to be on the disk: its title, '' = nothing missing. */
export function sizeMissing(q) {
  if (q?.cmd !== 'track' || !models.info || models.info.fake) return '';
  const sizes = [q.tracker === 'sam2_mask' && q.params?.model, q.groups?.some((g) => g.shaft) && q.params?.shaft_model].filter(Boolean);
  const row = list().find((r) => sizes.some((s) => r.model.id === `sam2.1-${s}`) && rowState(r, models.facts, models.verified) === 'missing');
  return row?.model.title || '';
}
/** The tagger (an optional model) is known not to be on the disk. Not known (a plain browser, the fake tracker): false. */
export const taggerMissing = () => !!models.info && !models.info.fake && rowState(list().find((r) => r.model.id === 'hydra-3.5'), models.facts, models.verified) === 'missing';
/** Why the graphics card is off ('' = it is on, or the tracker list has not come): no model runs there, so none is asked for. */
export const noCard = (app) => peekTracking(app)?.gpuWhy || '';
/** Why Describe and Suggest cannot run: no card first (the tagger would be downloaded for nothing), then no tagger. '' = they can. */
export const noTagger = (app) => { const why = noCard(app); return why ? `Describe and Suggest need the graphics card. ${why}` : taggerMissing() ? SAY_TAGGER : ''; };
/** Describe and Suggest ask this before anything starts: it says why not, and for a missing tagger offers Settings > Models. -> the words, '' = go */
export function needsTagger(app) {
  const no = noTagger(app);
  if (no === SAY_TAGGER) offer(app, no);
  else if (no) app.toast(no, 'warn', { timeout: 9000 });
  return no;
}

/** A command's run, wrapped: with the needed models missing it says so (and offers Settings > Models) instead. Without a usable
 *  card it runs: T says why it is off, and Track part's box tracker needs no model. */
export function needModels(run) {
  return (app, args) => {
    if (models.ready || noCard(app)) return run(app, args);
    offer(app, SAY);
    return false;
  };
}

export default function boot(app) {
  read ??= refresh(app).catch(() => {});
  for (const id of NEEDS_MODELS) {
    const c = app.commands.get(id);
    if (c && !c.needsModels) Object.assign(c, { run: needModels(c.run), needsModels: true });
  }
}
