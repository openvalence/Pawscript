// delete.js -- what Delete / Backspace / X removes (lanes/commands.js 'lanes.delete', the one command on those keys): the one thing
// selected on the timeline (selection.js: at most one), whatever row has the keyboard. Nothing selected: null, nothing goes.
import { tl } from './state.svelte.js';
import { selectionSpan, selectedFlip, selectedRenorm, markIds } from './selection.js';
import { trackingOf } from './deps.js';
import { structure, selectedCut } from './commands-scenes.js';
import { deleteFx, selIds } from './commands-fx.js';
import { deleteLoop } from './loop-actions.js';
import { del } from './commands-marks.js';
import { removeFade, selectedFade } from './transitions.svelte.js';
import { editOv } from './commands-range.js';
import { deleteKeys } from '../../lib/autorange-env.js';
import { xorFlips } from '../../lib/polarity.js';

const REMOVE = {
  shots: (app) => structure.removeCuts(app),
  cut: (app) => structure.removeCut(app, selectedCut(app)),
  fx: (app) => deleteFx(app, selIds(app)),
  loop: (app) => deleteLoop(app, tl.loop),
  fade: (app) => removeFade(app, selectedFade(app)),
  mark: (app) => del(app, markIds(app)),
  renorm: (app) => trackingOf(app).removeRenorm(selectedRenorm(app)),
  rangeKey: (app) => editOv(app, 'Autorange: delete key', (ov) => deleteKeys(ov, [tl.rangeKey])),
  flip: (app) => { const tr = trackingOf(app), { run, t0, t1 } = selectedFlip(app); tr.setRunFlips(run.id, xorFlips(tr.flipsOf(run), t0, t1), { label: 'Remove a flipped stretch' }); tr.polSel = null; },
  run: (app) => { const tr = trackingOf(app); tr.removeRange(tr.rangeSel); },   // the run stays
};
/** -> () => remove what is selected, or null: nothing is. */
export function remover(app) {
  const kind = selectionSpan(app)?.kind;
  return kind ? () => REMOVE[kind](app) : null;
}
