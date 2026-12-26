// offers-store.js -- the tracking store's part behind the marks a lane offers to act on: the low-confidence hatches (timeline/low-confidence.js),
// the "?"s where a part was lost (lost-parts.js) and the act chips (act-chips.js).
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { gridOf, frameStartOf } from '../../lib/lane.js';
import { sceneAt } from '../../lib/runs.js';
import { tlFor } from '../timeline/state.svelte.js';
import { markLabel } from '../timeline/families.js';
import { partWord as groupWord, splitName, isSuggested } from './groups.js';
import { channelWord } from '../../lib/runs-channel.js';
import { modeWhy as whyMode } from './secondary-spans.js';
import { clickRange } from '../timeline/selection.js';
import { hatchAt } from '../timeline/low-confidence.js';
import { lostAt } from './lost-parts.js';
import { actSpans, followOf, dismissChip as chipDismissed, chipLabel, chipWhose, paintAt } from './act-chips.js';

/** paw-s1mb9: a chip as the usage log takes it. */
const chipNote = (c) => ({ t0: Math.round(c.t0), t1: Math.round(c.t1), part: c.part, who: c.who || '', family: c.family || '', followed: Math.round(c.ms) });

/** The right-click item for the hatch at t on the stroke (Shots band, stroke lane): [] where there is none. */
export function hatchItems(tr, t) {
  const h = hatchAt(tr.lowConf, t), q = lostAt(tr.lost, t), u = lostAt(tr.wayDoubts, t);
  return [...(h ? [{ label: 'Checked: hide this', help: 'tracking-reference#marks-on-the-lane-and-the-runs', tip: 'Hide this hatch; the next-stretch key skips it', run: () => tr.checkHatch(h) }] : []),
    ...(q ? [{ label: 'Paint this stretch', help: 'fix-tracking#a-question-mark-on-the-shot', tip: `Paint the lost parts; ${tr.app.commands.keysFor?.('track.gridFrame')?.[0] || 'T'} tracks only this stretch`, run: () => tr.paintLost(q) }, { label: 'Checked: hide this "?"', help: 'fix-tracking#a-question-mark-on-the-shot', tip: 'The parts are fine here; hide the "?"', run: () => tr.checkHatch(q, 'Checked: "?" hidden') }] : []),
    ...(u ? [{ label: 'Flip this shot', help: 'tracking-reference#direction-anchors-and-depth/flip', tip: 'Turn its strokes over', shortcut: tr.app.commands.keysFor?.('track.flipAtPlayhead')?.[0], run: () => tr.flipScene(u.scene, tr.run(u.run)) }, { label: 'Checked: the right way up', help: 'fix-tracking#a-question-mark-on-the-shot', tip: 'Hide the "?" and keep this direction in a new track', run: () => tr.wayChecked(u) }] : [])];
}
/** A "?" clicked: the I-O range over its stretch, painting open on its first frame; his T tracks the stretch (nothing
 *  re-tracks by itself). */
export async function paintLost(tr, q) {
  const app = tr.app, t0 = frameStartOf(q.t0, gridOf(app.player)), tl = tlFor(app), k = sceneAt(tr.scenes, t0);
  app.setMode('track');
  if (tr.scenes[k]) { tl.cut = null; tl.scene = k; tl.shots = [k]; }   // its shot selected: painting there keeps the stretch as Track's target (groups #retarget)
  clickRange(app, t0, q.t1);
  app.player.pause(); app.player.seek(t0, { exact: true });
  app.usage?.note('tracking:paintLost', { t0: Math.round(t0), t1: Math.round(q.t1), parts: q.parts.join(','), why: q.why });
  const G = (await import('./groups.svelte.js')).groupsFor(app);
  if (!G.on) G.toggle(true);
  app.toast(`Paint the lost parts, then ${app.commands.keysFor?.('track.gridFrame')?.[0] || 'T'} tracks this stretch`, 'info');
}
/** The chips as the Actions row shows them (its $effect): the new ones noted as shown; a clicked one that no longer shows noted
 *  with the groups that follow its span now. */
export function noteChips(tr, list) {
  const app = tr.app, keys = new Set((list || []).map((c) => c.key)), d = app.doc;
  for (const c of list || []) if (!tr._chipSeen.has(c.key)) { tr._chipSeen.add(c.key); app.usage?.note('tracking:actChipShown', chipNote(c)); }
  for (const [k, c] of tr._chipAsked) {
    if (keys.has(k)) continue;
    tr._chipAsked.delete(k);
    const a = actSpans(d.marks, d.timeline?.dur ?? app.durationMs ?? 0).find((x) => x.t0 === c.t0 && x.t1 === c.t1);
    if (!a) continue;   // the act moved or went: nothing to say about its groups
    const f = followOf(a, tr.liveOf('stroke')?.spans, (id) => tr.run(id), d.axes?.stroke);
    app.usage?.note('tracking:actChipDone', { ...chipNote(c), groups: f.groups.join(','), followed: Math.round(f.ms) });
  }
}
/** Why secondary mark m's Override or Blend changes nothing (secondary-spans.js modeWhy): [why, what he can do] | null. */
export function modeWhy(tr, m) {
  const n = tr.scenes.filter((s) => s.start_ms < m.t1 && s.end_ms > m.t0).length;
  return whyMode(m, tr.liveOf('stroke')?.spans, (id) => tr.run(id), (t, id) => tr.deriveAt(t, id), { run: (r) => `#${tr.noOf(r)}`, shot: (t) => (n > 1 ? ` in shot ${sceneAt(tr.scenes, t) + 1}` : ''),
    source: (d) => channelWord(d.source), action: markLabel(m) || m.tag, part: groupWord });
}
/** Right-click or its x: the chip goes for that act span, kept in the project (doc.cleared), one undo step. */
export function dismissChip(tr, c) {
  const app = tr.app;
  tr._chipAsked.delete(c.key);   // gone by his hand, not followed: no Done note
  app.transact(`Dismiss ${chipLabel(c)}`, () => { app.doc.cleared = chipDismissed(app.doc.cleared, c.act, c.t0, c.t1); });
  app.usage?.note('tracking:actChipDismiss', chipNote(c));
}
/** A click: the I-O range over the act span, painting open on the middle of its longest shot, the tagger's proposal for the
 *  missing part there (Suggest, kept to that part, given the act's character), one undo step; his T tracks the span. Nothing
 *  runs by itself. -> the proposals put in (0: none, then the part is armed to paint). */
export async function paintChip(tr, c) {
  const app = tr.app, grid = gridOf(app.player), tl = tlFor(app), key = app.commands.keysFor?.('track.gridFrame')?.[0] || 'T';
  const { k, t: mid } = paintAt(tr.scenes, c), s = tr.scenes[k];   // ponytail: the middle of the longest stretch no run follows, away from cuts; Suggest may pick a better frame of that shot
  app.setMode('track');
  if (s) { tl.cut = null; tl.scene = k; tl.shots = [k]; }
  clickRange(app, frameStartOf(c.t0, grid), c.t1);
  app.player.pause(); app.player.seek(frameStartOf(mid, grid), { exact: true });
  tr._chipAsked.set(c.key, c);
  app.usage?.note('tracking:actChipClick', chipNote(c));
  const G = (await import('./groups.svelte.js')).groupsFor(app);
  if (!G.on) G.toggle(true);
  const only = { part: c.part, who: c.who, label: chipLabel(c) }, settle = async () => { for (let i = 0; i < 40 && (app.player.el?.seeking || !G.onFrame || G.busy); i++) await new Promise((ok) => setTimeout(ok, 50)); };
  await settle();   // the video lands on the frame (up to 2 s)
  const had = G.groups.findIndex((g) => { const q = splitName(g.name); return q.part === c.part && (!c.who || q.who === c.who); });
  if (had >= 0) {   // a second click: his part is on the frame already, so it is selected and never proposed twice
    G.pick(had);
    app.toast(isSuggested(G.groups[had]) ? `Accept or fix ${chipWhose(c)}, then ${key} tracks this action` : `${key} tracks this action with ${chipWhose(c)} painted here`, 'info');
    return 0;
  }
  let n = await G.suggest({ only });
  if (n === undefined) { await new Promise((ok) => setTimeout(ok, 300)); await settle(); n = await G.suggest({ only }); }   // the frame moved under the first ask (the decoded frame's time): once more
  if (n > 0) { app.toast(`Accept or fix ${chipWhose(c)}, then ${key} tracks this action`, 'info'); return n; }
  if (c.who) G.setWho(c.who);
  G.pickPart(c.part);
  app.toast(n === 0 ? `No proposal for ${chipWhose(c)} on this frame. Paint it, then ${key} tracks this action` : `Paint ${chipWhose(c)}, then ${key} tracks this action`, 'info');
  return n ?? 0;
}
