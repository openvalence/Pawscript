// paw-85px: an action's path says who gives and who receives; c1 / c2 are labeled by character, so where the Bottom gives the
// readers that name the roles (fusion's B / T rows, a modifier's parts) swap them. No path, or the default roles: as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swappedRoles, pathOfAct } from '../src/features/timeline/paths.js';
import { shotRoles } from '../src/features/timeline/read.js';
import { runDerives } from '../src/lib/rederive.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { armOf, ARM } from '../src/features/timeline/mod-runs.js';
import { CASES } from './fusion-synth.mjs';
import { T, base, shots } from './timeline-fixtures.mjs';

const flipped = { rw: 'c2', rp: 'mouth', gw: 'c1', gp: 'penis' };

test('swappedRoles: only a path with the Bottom giving to the Top swaps; the default, partial, self and toy paths do not', () => {
  assert.deepEqual(swappedRoles(flipped), { B: 'c2', T: 'c1' });
  for (const p of [null, {}, pathOfAct('AN1'), { rw: 'c2' }, { rw: 'c1', gw: 'c1' }, { rw: 'c2', gw: 'y1' }, { rw: 'c2', gw: 't2' }]) assert.equal(swappedRoles(p), null, JSON.stringify(p));
});

test('shotRoles and runDerives: the base path under the shot gives the run scene its roles; no path: none', () => {
  const sh = shots([1000, 1000]), Tl = T({ shots: sh, marks: [base('oral', 0, { t1: 1000, path: flipped }), base('oral', 1000)] });
  assert.deepEqual(shotRoles(Tl, 0), { B: 'c2', T: 'c1' });
  assert.equal(shotRoles(Tl, 1), null);
  const run = { id: 'r', scenes: sh.map((s) => ({ ...s })), channels: {} };
  const d = runDerives(run, Tl);
  assert.deepEqual(d[0].roles, { B: 'c2', T: 'c1' });
  assert.ok(!('roles' in d[1]), 'the default: nothing added');
});

test('fusion: the Top sucked by the Bottom (characters swapped) with the path plays as the labeled fellatio; without it the act rows miss', () => {
  const s = CASES.find((c) => c.id === 'fellatio-head').make();
  const swap = (k) => k.replace(/^sem_c([12])_/, (_, n) => `sem_c${n === '1' ? 2 : 1}_`);
  const run2 = { ...s.run, channels: Object.fromEntries(Object.entries(s.run.channels).map(([k, v]) => [swap(k), v])) };
  const ref = fusedChannel(s.run, { aspect: s.aspect, derives: s.derives });
  const fixed = fusedChannel(run2, { aspect: s.aspect, derives: [{ ...s.derives[0], roles: { B: 'c2', T: 'c1' } }] });
  const blind = fusedChannel(run2, { aspect: s.aspect, derives: s.derives });
  const lead = (f) => f.info[0].relations[0];
  assert.ok(/^c1:head~/.test(lead(ref).id) && lead(ref).gain === 3);
  assert.ok(/^c2:head~c1:/.test(lead(fixed).id) && lead(fixed).gain === 3, 'with roles: the head row leads, ' + lead(fixed).id);
  assert.ok(!blind.info[0].relations.some((r) => r.gain === 3), 'without: no act row finds its parts');
  const same = Array.from(ref.v).every((x, i) => (x !== x && fixed.v[i] !== fixed.v[i]) || Math.abs(x - fixed.v[i]) < 1e-6);
  assert.ok(same, 'the swapped scene with roles plays exactly as the labeled one');
});

test('armOf: the modifier paints the giver\'s penis and the receiver\'s opening where the Bottom gives; else ARM as is', () => {
  const sh = shots([2000]), m = { kind: 'knotting', t0: 500, t1: 1500 };
  assert.deepEqual(armOf(m, T({ shots: sh, marks: [base('anal', 0)] })), ARM.knotting);
  assert.deepEqual(armOf(m, T({ shots: sh, marks: [base('anal', 0, { path: { ...flipped, rp: 'anus' } })] })), [['c1', 'penis'], ['c2', 'anus']]);
  assert.deepEqual(armOf({ ...m, kind: 'orgasm' }, T({ shots: sh, marks: [base('anal', 0, { path: flipped })] })), [['c1', 'balls'], ['c1', 'penis']]);
  assert.equal(armOf({ kind: 'idle', t0: 0, t1: 1 }, T({ shots: sh })), undefined);
});
