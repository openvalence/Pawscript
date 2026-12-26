// paw-kxwz: the first-run hint's state (src/features/onboard/steps.js) and the quick start's Markdown (md.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { factsOf, stepOf, lineOf, hintStep, initHints, dismiss, setHints, hintsOn, LINES } from '../src/features/onboard/steps.js';
import { parseMd, textOf } from '../src/features/onboard/md.js';
import { T, base } from './timeline-fixtures.mjs';
import { wholeShot } from '../src/features/timeline/shots.js';
import { withCamera } from '../src/features/tracking/live-action.js';

const settings = (values = {}) => ({ values, get(k, d) { return k in this.values ? this.values[k] : d; }, set(k, v) { this.values[k] = v; } });
const shot = (a, b, x = {}) => ({ start_ms: a, end_ms: b, ...x });
const poly = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]];
const pts = (a, b) => Array.from({ length: 20 }, (_, k) => ({ at: a + ((b - a) * k) / 19, pos: k % 2 ? 90 : 10 }));

test('the steps follow the work on the shot under the playhead', () => {
  assert.equal(stepOf(factsOf(T(), -1)), 'cuts', 'no shots: check the cuts');
  const list = [shot(0, 5000), shot(5000, 10000)];
  assert.equal(stepOf(factsOf(T({ shots: list }), 0)), 'paint', 'nothing painted');
  list[0].groups = [{ name: 'unassigned_1', poly }];
  assert.equal(stepOf(factsOf(T({ shots: list }), 0)), 'name', 'only unnamed parts: name them');
  list[0].groups.push({ name: 'ignore', poly });
  assert.equal(stepOf(factsOf(T({ shots: list }), 0)), 'name', 'an ignore region is no part');
  list[0].groups.push({ name: 'c2_penis', poly });
  assert.equal(stepOf(factsOf(T({ shots: list }), 0)), 'name', 'one part still has no name: T would leave it out');
  list[0].groups[0].name = 'c1_anus';
  assert.equal(stepOf(factsOf(T({ shots: list }), 0)), 'track', 'every part named: track');
  const ghost = { id: 'run1', script: pts(0, 5000) };
  assert.equal(stepOf(factsOf(T({ shots: list }), 0, [], ghost)), 'accept', 'a run covers it but the axis does not yet: check it');
  assert.equal(stepOf(factsOf(T({ shots: list }), 0, pts(0, 5000), ghost, true)), 'check', 'just tracked and not played yet: which way up is it');
  for (const id of ['player.toggle', 'track.flipAtPlayhead']) assert.ok(LINES.check[1].includes(`{${id}}`), id);
  assert.equal(stepOf(factsOf(T({ shots: list }), 0, pts(0, 5000), ghost)), 'next', 'the axis has points over it: next shot');
  assert.equal(stepOf(factsOf(T({ shots: list }), 1, pts(0, 5000), null)), 'paint', 'the next shot (another scene) starts over');
  assert.equal(stepOf(factsOf(T({ shots: [shot(0, 5000, { kind: 'still' }), list[1]] }), 0, [{ at: 0, pos: 66 }, { at: 4999, pos: 66 }])), 'paint', 'a still first shot is held by the app: nothing is tracked yet');
  // one action run over both shots (a base over them): its groups count for both shots
  assert.equal(stepOf(factsOf(T({ shots: list, marks: [base('oral', 0)] }), 1, pts(0, 5000), null)), 'track');
});

// 0.3.0 walk: parts painted on a shot that Flow track had drafted left the hint at "next", which never names T
test('a Flow draft is no end of the work: its painted parts lead to T, and an unpainted one names the painting', () => {
  const at = (groups, unplayed, more) => stepOf({ ...factsOf(T({ shots: [shot(0, 5000, { groups }), shot(5000, 10000)] }), 0, pts(0, 5000), { id: 'run1', script: pts(0, 5000), source: { kind: 'tracker', tracker: 'flow_field' } }, unplayed), ...more });
  const named = [{ name: 'c2_penis', poly }], unnamed = [{ name: 'unassigned_1', poly }];
  assert.equal(at([], true), 'check', 'just drafted: which way up is it');
  assert.equal(at([], false), 'draft', 'drafted and played');
  assert.equal(at(unnamed, false), 'name');
  assert.equal(at(named, false), 'track', 'painted: T');
  assert.equal(at(named, true), 'track', 'painted before the draft was played');
  assert.equal(at(named, false, { noCard: true }), 'part');
  assert.equal(at([], false, { noCard: true }), 'next', 'no card: no paint for a T that is off');
  for (const id of ['tracking.groups', 'track.flipAtPlayhead', 'file.publish']) assert.ok(LINES.draft?.[1].includes(`{${id}}`), id);
  assert.ok(LINES.track[1].includes('{track.gridFrame}'));
});

test('no card for Fusion track: the hint names what works here, never a paint for a T that is off', () => {
  const list = [shot(0, 5000), shot(5000, 10000)], at = (s = list, ...x) => stepOf({ ...factsOf(T({ shots: s }), 0, ...x), noCard: true });
  assert.equal(at(), 'flow');
  assert.equal(at([{ ...list[0], groups: [{ name: 'c2_penis', poly }] }, list[1]]), 'part', 'a painted part: Track part follows it');
  assert.equal(at(list, pts(0, 5000), { id: 'run1', script: pts(0, 5000) }, true), 'check', 'after Flow track the check and the rest are the same');
  assert.equal(at([wholeShot(9000)]), 'cuts');
  for (const s of ['flow', 'part']) assert.doesNotMatch(LINES[s][1], /track\.gridFrame/);
});

// QA walk: right after a video opened the hint said "Ctrl 2 Track tab: click the shot, ... paint", skipping Detect and Describe:
// a video starts as one whole shot, so "no shots" never held. One shot nothing has touched yet (not detected, described or painted)
// is still the cuts step.
test('a just-opened video (one untouched shot) is at the cuts step: Detect, Describe all', () => {
  assert.equal(stepOf(factsOf(T({ shots: [shot(0, 9000)] }), 0)), 'cuts');
  assert.equal(stepOf(factsOf(T({ shots: [shot(0, 9000)] }), -1)), 'cuts', 'no shot under the playhead yet');
  // rig re-walk: the shot a video really opens as (app.svelte.js) carries an empty transition
  assert.equal(stepOf(factsOf(T({ shots: [wholeShot(36023)] }), 0)), 'cuts', 'wholeShot, as the app makes it');
  assert.equal(stepOf(factsOf(T({ shots: [{ ...wholeShot(9000), transition: { in: 'fade', out: null } }] }), 0)), 'paint', 'a set transition is a touch');
  assert.equal(stepOf(factsOf(T({ shots: [shot(0, 9000, { camera: 'static' })] }), 0)), 'paint', 'detected, no cut found: on to painting');
  assert.equal(stepOf(factsOf(T({ shots: [shot(0, 9000, { describe: { tags: [] } })] }), 0)), 'paint', 'described');
  assert.match(LINES.cuts[1], /Describe all/);
  // the Live action switch gives every shot a type: with it on before Detect (the guide's order, or by the Welcome's answer) the hint
  // skipped the cuts
  assert.equal(stepOf(factsOf(T({ shots: withCamera([wholeShot(9000)], 'handheld') }), 0)), 'cuts', 'Live action on, nothing detected yet');
  assert.equal(stepOf(factsOf(T({ shots: [{ ...wholeShot(9000), type: 'static' }] }), 0)), 'paint', 'a type he set is a touch');
});

test('a line names the key of every command in it, and the tab when the step is done elsewhere', () => {
  const keys = { 'mode.track': ['Ctrl+2'], 'mode.scenes': ['Ctrl+1'], 'track.gridFrame': ['T'], 'tracking.groups': ['Tab'] };
  const kf = (id) => keys[id] || [];
  const words = (l) => l.map((p) => p.keys ? `[${p.keys}]` : p.t).join('');
  assert.equal(words(lineOf('track', 'track', kf)), 'Fusion track [T] tracks the selected shot or range. With nothing selected it tracks the action at the playhead, or the whole video if it has no shots.');
  assert.match(words(lineOf('track', 'scenes', kf)), /^\[Ctrl\+2\] Track tab: Fusion track \[T\] tracks the selected shot/);
  assert.match(words(lineOf('paint', 'track', kf)), /press \[Tab\] and paint the penis, the torso over the hips/, 'hips is no part of the picker: torso is');
  for (const l of Object.values(LINES).map((x) => x[1])) assert.doesNotMatch(l, /paint (the [a-z]+, )*the hips\b/, l);
  assert.equal(lineOf('nope', 'track', kf), null);
  for (const s of Object.keys(LINES)) assert.ok(lineOf(s, 'track', () => ['X']).length > 1, s);
  // a run plays live (no Accept), so the axis covers a tracked shot at once and the user lands on 'next': it names the
  // check, Bake and Publish, never an Accept
  for (const id of ['track.flipAtPlayhead', 'tracking.bake', 'file.publish']) assert.ok(LINES.next[1].includes(`{${id}}`), `next names ${id}`);
  assert.ok(!Object.values(LINES).some(([, t]) => /accept/i.test(t)), 'no hint says accept');
});

test('hints: on for a profile with no recent projects, off for any other; x hides a step; the menu brings them back', () => {
  const fresh = settings(); initHints(fresh);
  assert.equal(hintsOn(fresh), true);
  const old = settings({ recent: [{ path: 'a.pawproj' }] }); initHints(old);
  assert.equal(hintsOn(old), false, 'the owner and every existing profile stay quiet');
  const chose = settings({ 'onboard.hints': false }); initHints(chose);
  assert.equal(hintsOn(chose), false, 'decided once: a later boot keeps it');
  const f = { shots: 0 };
  assert.equal(hintStep(fresh, f), 'cuts');
  assert.equal(hintStep(fresh, f, { media: false }), null, 'no video: the video pane says it');
  assert.equal(hintStep(old, f), null);
  dismiss(fresh, 'cuts');
  assert.equal(hintStep(fresh, f), null, 'dismissed stays dismissed');
  assert.equal(hintStep(fresh, { shots: 2 }), 'paint', 'the next step still shows');
  setHints(fresh, false);
  assert.equal(hintStep(fresh, { shots: 2 }), null);
  setHints(fresh, true);
  assert.equal(hintStep(fresh, f), 'cuts', 'shown again from the start');
});

test('the quick start parses into its nine steps, each with the mistake people make there', () => {
  const b = parseMd(readFileSync(new URL('../docs/guide/quick-start.md', import.meta.url), 'utf8'));
  const steps = b.filter((x) => x.level === 2);
  assert.equal(steps.length, 9);
  const text = (x) => textOf(x);
  for (const [k, h] of b.entries()) {
    if (h.level !== 2) continue;
    const end = b.findIndex((x, j) => j > k && x.level === 2);
    assert.ok(b.slice(k, end < 0 ? undefined : end).some((x) => text(x).startsWith('Mistake:')), text(h));
  }
  assert.ok(!b.some((x) => text(x).includes('guide-keys')), 'the key list is a comment, never shown');
});

// the hint puts itself into the shell's row; Svelte removes only what still lies where it was made, so without its own cleanup every
// change of the tab left one more row behind (seen in the app: two after one round)
test('the hint takes itself out of the shell\'s row when it goes', () => {
  const src = readFileSync(new URL('../src/features/onboard/NextStep.svelte', import.meta.url), 'utf8'), body = /const toRow = (\(node\) => \{.*\});/.exec(src)[1];
  const row = { kids: new Set(), append(n) { this.kids.add(n); } }, node = { remove: () => row.kids.delete(node) };
  const off = new Function('document', `return ${body}`)({ querySelector: () => row })(node);
  assert.equal(row.kids.size, 1);
  off?.();
  assert.equal(row.kids.size, 0);
});

test('a line said from another tab has the one colon after the tab: "Track tab: F flips ...", never a second', () => {
  for (const [step, [tab]] of Object.entries(LINES)) {
    const said = lineOf(step, tab === 'track' ? 'scenes' : 'track', () => ['X']).map((p) => p.t ?? '').join('');
    assert.equal(said.split(':').length - 1, 1, said);
  }
});
