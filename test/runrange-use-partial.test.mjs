// Use <run> here offers a run that tracked only part of the stretch, over that part (owner 2026-11-22).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/features/tracking/RunRangeStrip.svelte', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('<script module>') + 15, src.indexOf('</script>')).replace(/^\s*import .*$/gm, '').replace(/export /g, '');
const { snapUse } = await import('../src/lib/run-ranges.js');
const { useItems } = new Function('fmtTime', 'snapUse', 'playheadFrameStart', `${body}; return { useItems };`)((t) => (t / 1000).toFixed(1), snapUse, () => 0);
const tr = (ext) => { const used = []; return { used, ghosts: Object.keys(ext).map((id) => ({ id, name: id, source: { kind: 'tracker' } })), run: () => null, nameOf: (id) => id, runExtent: (id) => ext[id], useRun: (...a) => used.push(a) }; };
test('a run over part of the stretch is offered over that part; none overlapping: the disabled row', () => {
  const t = tr({ a: { t0: 0, t1: 10000 }, roi: { t0: 4000, t1: 7000 }, far: { t0: 20000, t1: 30000 } });
  const items = useItems(t, 0, 10000, 'a');
  assert.deepEqual(items.map((i) => i.label), ['roi · tracked 4.0 to 7.0'], 'A10: the rows of Use a run here ▸');
  items[0].run();
  assert.deepEqual(t.used[0].slice(0, 3), ['roi', 4000, 7000]);
  assert.equal(useItems(tr({ a: { t0: 0, t1: 10000 }, b: { t0: 0, t1: 10000 } }), 0, 10000, 'a')[0].label, 'b · tracked 0.0 to 10.0');
  assert.equal(useItems(t, 12000, 15000)[0].disabled, true);
});
