// follow-cuts.js -- paw-h7tw7 / paw-yoy51: the finished runs follow the document's cuts (lib/rescene.js). A cut added, moved or
// deleted gives every run over it scenes of its own there at once, so each side has its own source, size, fusion and direction. What
// the sidecar measured per scene (a Flow track's signal, the flow timing of a grid Track) is made again from the flow the pass kept
// (`track` with `field`, no decoding) and put in a moment later; until then the new scenes play the old measurement.
// Nothing here is an undo step: the runs are read off the document's cuts, so an undo of the cut takes it back.
import { cutsIn, wantedStarts, rescene, sceneSpanOf, pieceOf, withPiece, hisTime } from '../../lib/rescene.js';
import { makeRun } from '../../lib/runs.js';
import { trackRequest } from '../../lib/protocol.js';
import { rederive } from './signal-store.js';
import { flowStrokesOf } from './live-action.js';

const FLOW_ID = 'flow_field';
const whole = (r) => r.tracker === FLOW_ID;   // its signal is flow's; another run has only its timing from it
const gone = (r) => ({ field: undefined, hadField: r.field });   // its pieces made before are still found
const measured = (r) => whole(r) || !!r.flow?.length;
const keyOf = (r, [a, b]) => `${r.id}|${r.field ?? r.hadField}|${a}|${b}`;

/** Run r on the document's cuts. -> true when it changed (it needs composing again) */
export function followCuts(tr, r) {
  if (r.restored || r.derived || r.tag || r.mod || r.ref || !r.scenes?.length || !r.range) return false;
  const now = cutsIn(tr.app.doc.shots, r.range.start, r.range.end);
  if (!r.cuts0) { r.cuts0 = now; return false; }   // a run of before: as it is, it follows from here on
  const id = r.id, starts = wantedStarts(r, now), was = r.scenes.map((s) => s.start_ms);
  let changed = false;
  if (starts.length !== was.length || starts.some((t, k) => t !== was[k])) {
    if (whole(r)) r.scenes.forEach((s, k) => { const key = keyOf(r, sceneSpanOf(r, k)); if (!s.made && !tr._pieces.has(key)) tr._pieces.set(key, pieceOf(r, k, true)); });   // back on these cuts: as it was (a points run: run.was)
    tr.patchRun(id, rescene(r, starts, !whole(r)));
    changed = true;
  }
  r = tr.run(id);
  if (!measured(r)) return changed;
  const his = hisTime(r, tr.flipsOf(r)), shots = tr.app.doc.shots, turned = tr._turned.get(shots) ?? new Map();
  tr._turned.set(shots, turned);
  r.scenes.forEach((s, k) => {
    const key = keyOf(tr.run(id), sceneSpanOf(r, k)), p = tr._pieces.get(key);
    if (p && s.made) { tr.patchRun(id, withPiece(tr.run(id), k, p, his, turned.get(key))); changed = true; }
    // a jump through the history over a cut and his flips: which came first is no longer to be seen, the shots of that state know
    if (p?.scene) turned.set(key, tr.run(id).scenes[k].sign !== p.scene.sign);
  });
  ask(tr, tr.run(id), changed);
  return changed;
}
/** The first stretch of run r's scenes whose signal is not made on them: asked of the sidecar; the rest when it is back. */
function ask(tr, r, changed) {
  const k0 = r.scenes.findIndex((s) => s.made);
  if (k0 < 0 || tr._asked.has(r.id)) return;
  if (!r.field) {
    if (changed && !tr._saidOld.has(r.id)) { tr._saidOld.add(r.id); tr.app.toast?.(`${tr.titleOf(r)} ${r.partial ? 'was stopped early, so its flow was not kept' : 'was tracked before runs followed your cuts'}. Track it again to measure the changed shots`, 'info'); }
    return;
  }
  if (!tr.app.backend?.sidecar) return;
  let k1 = k0;
  while (r.scenes[k1 + 1]?.made) k1++;
  const a = sceneSpanOf(r, k0)[0], b = sceneSpanOf(r, k1)[1], path = tr.videoPath, id = r.id;
  const req = { ...trackRequest({ video: path, tracker: FLOW_ID, start_ms: a, end_ms: b, roi: null, params: whole(r) ? r.params : {}, spans: whole(r) ? tr.spansFor(a, b) : [],
    cuts: r.scenes.slice(k0 + 1, k1 + 1).map((s) => ({ t_ms: s.start_ms, kind: 'hard', why: 'scene' })), live: whole(r) && !!r.levels,
    flowStrokes: { how: flowStrokesOf(tr), spans: r.scenes.slice(k0, k1 + 1).flatMap((s, i) => (!whole(r) && s.levels ? [sceneSpanOf(r, k0 + i)] : [])) } }), field: r.field, ...(whole(r) ? {} : { timing: true }) };
  tr._asked.add(id);
  tr.app.backend.sidecar(req, { owner: `cuts ${id}` }).then((res) => {
    tr._asked.delete(id);
    const cur = tr.run(id);
    if (!cur || tr.videoPath !== path || res.canceled) return;   // canceled: asked again at the next change
    if (res.error || res.result?.missing) {   // the kept flow is gone (its folder is a cache): as a run without one
      if (cur.field === r.field) tr.patchRun(id, gone(r));
    } else {
      const got = makeRun({ n: 0, tracker: { id: r.tracker }, params: {}, range: { start: a, end: b }, result: { ...res.result, ...(whole(r) ? {} : { scenes: r.scenes.slice(k0, k1 + 1).map((s, i) => ({ ...s, levels: res.result.read?.[i] ? 'flow' : undefined })) }) }, runs: [] });
      if (whole(r) && cur.flow) got.flow = (res.result.points || []).map((p) => [p.at, p.pos]);   // (a Flow track with parts added: its own points)
      got.flow ??= whole(r) ? undefined : [];
      got.scenes.forEach((s, k) => tr._pieces.set(keyOf(r, [k ? s.start_ms : a, got.scenes[k + 1]?.start_ms ?? b]), { ...pieceOf(got, k, whole(r)), ...(k ? {} : { a }) }));
      if (r.scenes.slice(k0, k1 + 1).some((_, k) => !tr._pieces.has(keyOf(r, sceneSpanOf(r, k0 + k))))) { tr.patchRun(id, gone(r)); }   // never asked for twice
    }
    rederive(tr);
  }, () => { tr._asked.delete(id); });
}
