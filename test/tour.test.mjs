// The guided tour's step list (src/features/onboard/tour/steps.js): the order, when a step is over, Back, Skip, the PC without a card,
// which shots run backward, and the words. The walk in the real shell is test/tour-e2e.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIP, stepsOf, onPC, move, look, backwardIn, wordsOf } from '../src/features/onboard/tour/steps.js';

const NAMES = { top: { key: '2', who: 'Top', type: 'penis' }, bottom: { key: '1', who: 'Bottom', type: 'torso' } }, STEPS = stepsOf(CLIP, NAMES), step = (id) => STEPS.find((x) => x.id === id);
const EMPTY = { shots: 1, flow: false, fused: false, painted: 0, named: 0, tool: false, mods: 0, published: 0, gpu: null, playing: false, reading: false, backward: [], here: 0, first: [], turned: false, helped: false, had: 0, busy: '', depth: '', canDepth: false, depthOpen: false, chip: 'fusion' };
const S = (x = {}) => ({ ...EMPTY, ...x });
const say = (id, s) => wordsOf(step(id).say(s)).map((p) => p.t ?? p.b ?? p.code ?? `{${p.id}}`).join('');

test('next goes to the first step still to do; what is done or cannot be done yet is passed over', () => {
  assert.equal(move(STEPS, 'play', S()), 'cuts');
  assert.equal(move(STEPS, 'play', S({ shots: 3 })), 'help', 'the shots are there already');
  assert.equal(move(STEPS, 'cuts', S({ shots: 3 })), 'help');
  assert.equal(move(STEPS, 'flow', S({ shots: 3 })), 'top', 'no script (Flow track failed): nothing to compare or flip');
  assert.equal(move(STEPS, 'flow', S({ shots: 3, flow: true })), 'check');
  assert.equal(move(STEPS, 'check', S({ flow: true, here: 9000 })), 'flip', 'what he played in the step before does not count in the next');
  assert.equal(move(STEPS, 'fuse', S({ named: 2, painted: 2 })), 'mod', 'Fusion track did not run: its line is not asked about');
  assert.equal(move(STEPS, 'fuse', S({ fused: true, named: 2 })), 'look', 'its source is not Fused: no depth to choose');
  assert.equal(move(STEPS, 'fuse', S({ fused: true, named: 2, canDepth: true })), 'depth');
  assert.equal(move(STEPS, 'publish', S()), 'end');
  assert.equal(move(STEPS, 'help', S({ mods: 1, published: 1, flow: true, fused: true, named: 2, shots: 3 })), 'check', 'watching is never done beforehand');
});

test('Back goes to the step before, done or not; at the first one it stays', () => {
  assert.equal(move(STEPS, 'help', S({ shots: 3 }), -1), 'cuts');
  assert.equal(move(STEPS, 'top', S({ shots: 3 }), -1), 'flow', 'no script: check and flip have nothing to say');
  assert.equal(move(STEPS, 'play', S(), -1), 'play');
});

test('no card for Fusion track: its steps are left out, and Flow says why', () => {
  assert.equal(onPC(STEPS, S({ gpu: false })).length, 8);
  assert.equal(onPC(STEPS, S()).length, 13, 'not known yet: all of them');
  assert.equal(move(STEPS, 'flip', S({ gpu: false, flow: true })), 'mod');
  assert.equal(move(STEPS, 'mod', S({ gpu: false, flow: true }), -1), 'flip');
  assert.match(step('flow').why(S({ gpu: false })), /graphics card/);
  assert.doesNotMatch(step('flow').why(S({ gpu: true })), /graphics card/);
});

test('a step ends a moment after it is done; one that was done when it began waits for Next', () => {
  const x = step('cuts');
  let st = { open: false, since: 0 }, r;
  ({ st, go: r } = look(x, st, S(), 1000));
  assert.deepEqual([st, r], [{ open: true, since: 0 }, false]);
  ({ st, go: r } = look(x, st, S({ shots: 3 }), 1200));
  assert.equal(r, false);
  assert.equal(look(x, st, S({ shots: 3 }), 2000).go, false);
  assert.equal(look(x, st, S({ shots: 3 }), 2500).go, true);
  assert.equal(look(x, st, S({ shots: 3, playing: true }), 2500).go, false, 'the clip plays: he goes on watching');
  assert.deepEqual(look(x, st, S(), 2500).st, { open: true, since: 0 }, 'undone within the moment: to do again');
  assert.equal(look(x, { open: false, since: 0 }, S({ shots: 3 }), 99999).go, false, 'Back on a done step');
  // the help is open over everything: the step waits until it is closed again
  const h = step('help');
  ({ st } = look(h, { open: true, since: 0 }, S({ helped: true, reading: true }), 1000));
  ({ st, go: r } = look(h, st, S({ helped: true, reading: true }), 60000));
  assert.equal(r, false);
  assert.equal(look(h, st, S({ helped: true }), 63000).go, true);
});

test('the waits are used: Detect runs behind the help step, which ends when both are over', () => {
  assert.equal(step('cuts').done(S({ busy: 'scenes' })), true);
  assert.match(say('help', S({ busy: 'scenes' })), /^While Detect works, point at/);
  assert.match(say('help', S()), /^Point at/);
  assert.equal(step('help').done(S({ helped: true, busy: 'scenes' })), false);
  assert.equal(step('help').done(S({ helped: true })), true);
  assert.equal(step('fuse').done(S({ fused: true, busy: 'track' })), false, 'a second pass still runs');
});

test('the flip step: a backward shot is named; with none he flips one there and back', () => {
  const x = step('flip');
  assert.equal(x.title(S({ first: [1], backward: [1] })), 'Shot 2 runs backward');
  assert.equal(x.done(S({ first: [1], backward: [1], turned: true })), false);
  assert.equal(x.done(S({ first: [1], backward: [], turned: true })), true);
  assert.equal(x.title(S()), 'Learn the flip key');
  assert.equal(x.done(S()), false);
  assert.match(say('flip', S({ backward: [1], turned: true })), /again to flip it back/);
  assert.equal(x.done(S({ turned: true })), true);
});

test('painting: the tool, the paint, the name, each in its turn', () => {
  assert.match(say('top', S()), /Groups tool/);
  assert.match(say('top', S({ tool: true })), /Drag on the video/);
  assert.match(step('top').why(S({ tool: true })), /stands for a penis/, 'said once, where he paints for the first time');
  assert.match(say('top', S({ tool: true, painted: 1 })), /Press 2 for Top, type penis and press Enter/);
  assert.equal(step('top').done(S({ painted: 1 })), false, 'a part with no name is not tracked');
  assert.equal(step('top').done(S({ painted: 1, named: 1 })), true);
  assert.match(say('bottom', S({ tool: true, painted: 1, named: 1, had: 1 })), /Drag over the sleeve/);
  assert.match(say('bottom', S({ tool: true, painted: 2, named: 1, had: 2 })), /Drag over the sleeve/, 'a stray piece of the rod, unnamed');
  assert.match(say('bottom', S({ tool: true, painted: 2, named: 1, had: 1 })), /Press 1 for Bottom, type torso/);
});

test('a shot runs backward when its line goes against the clip', () => {
  const turns = [[0, 100], [500, 0], [1000, 100], [1500, 0], [2000, 100], [2500, 0], [3000, 100], [3500, 0]], spans = [[0, 2000], [2000, 4000]];
  const at = (f) => (t) => f(t, turns.find((x) => x[0] === t)[1]);
  assert.deepEqual(backwardIn(turns, spans, at((_, y) => y)), []);
  assert.deepEqual(backwardIn(turns, spans, at((t, y) => (t >= 2000 ? 90 - 0.8 * y : 0.5 * y))), [1], 'shallower and shifted, still read');
  assert.deepEqual(backwardIn(turns, spans, () => NaN), [], 'no script');
  assert.deepEqual(backwardIn(turns, spans, () => 50), [], 'flat: says neither');
});

test('the words: short, every {command} exists, no key typed by hand', () => {
  const ids = new Set([...readFileSync('src/features/tracking/commands.js', 'utf8').matchAll(/id: '([\w.]+)'/g), ...readFileSync('src/app/project-commands.js', 'utf8').matchAll(/id: '([\w.]+)'/g),
    ...readFileSync('src/app/core-commands.js', 'utf8').matchAll(/id: '([\w.]+)'/g), ...readFileSync('src/features/video/commands.js', 'utf8').matchAll(/id: '([\w.]+)'/g), ...readFileSync('src/features/palette/commands.js', 'utf8').matchAll(/id: '([\w.]+)'/g)].map((m) => m[1]));
  const states = [S(), S({ tool: true }), S({ tool: true, painted: 2, named: 1 }), S({ tool: true, painted: 1 }), S({ backward: [1] }), S({ backward: [1], first: [1] }), S({ gpu: false }), S({ busy: 'track' }), S({ depthOpen: true })];
  for (const x of STEPS) for (const s of states) for (const text of [x.say(s), x.why(s)]) {
    for (const p of wordsOf(text)) if (p.id) assert.ok(ids.has(p.id), `${x.id}: {${p.id}} is no command`);
    assert.doesNotMatch(text.replace(/`[^`]+`/g, ''), /\bCtrl\b|\bAlt\b|\bF1\b|!|—|\b(simply|just|easily)\b/, `${x.id}: ${text}`);
    for (const line of text.split(/(?<=\.) /)) assert.ok(line.split(/\s+/).length <= 24, `${x.id}: a long sentence: ${line}`);
  }
});
