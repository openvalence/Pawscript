// paw-y3z5: the machine preview's "tracking" flag (Simulator.svelte unapplied(): root.dataset.unapplied) stuck after Accept
// and in Refine. The sizing effect resets the last written readouts to "write next frame"; for the flag that reset was
// null, which is also "no live trace", so the next frame's null matched and the flag stayed. Run from the panel's own
// source text (the flag writer and the reset line), on a stub root.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/features/video/Simulator.svelte', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const reset = src.match(/^\s*lastP = lastSp = .*$/m)[0].replace(/\/\/.*$/, '');
const a = src.indexOf('  let lastAt = '), b = src.indexOf('\n  }\n', a) + 4;
assert.ok(a > 0 && b > a && reset.includes('lastAt'), 'found the flag writer and the reset');

function panel() {
  const root = { dataset: {} };
  const f = new Function('root', `let lastP, lastSp, lastRaw, lastCol, lastDir, lastOver, lastMiss; const $state = (v) => v;
    ${src.slice(a, b)}
    return { unapplied, resize: () => { ${reset} } };`);
  return { root, ...f(root) };
}

test('the flag clears on the next frame after a resize when the live trace has ended (Accept, Refine)', () => {
  const p = panel(), run = { kind: 'run', t0: 0, t1: 1000 };
  p.unapplied(run);
  assert.equal(p.root.dataset.unapplied, 'run');
  p.resize();   // the layout changes as the run is accepted
  p.unapplied(null);
  assert.equal(p.root.dataset.unapplied, undefined);
});

test('after a resize the flag is written again for the same span (a remounted root starts without it)', () => {
  const p = panel(), run = { kind: 'run', t0: 0, t1: 1000 };
  p.unapplied(run);
  delete p.root.dataset.unapplied;   // a fresh root element
  p.resize();
  p.unapplied(run);
  assert.equal(p.root.dataset.unapplied, 'run');
});
