// paw-7p1h: a Join with both fades at 0 stops acting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, liveFx } from '../src/lib/fx.js';
import { joinsOf, joinFx, joinParams } from '../src/lib/join.js';
import { finalScript } from '../src/lib/finish.js';
import { fromScenes } from './timeline-fixtures.mjs';

// shot A: full strokes 10<->90 then a stub (small half-strokes) right before the cut at 10000; shot B: warm-up wiggle then full strokes
const dirty = [];
{ let k = 0; for (let t = 0; t < 9200; t += 400) dirty.push({ at: t, pos: k++ % 2 ? 90 : 10 }); }
dirty.push({ at: 9500, pos: 55 }, { at: 9700, pos: 45 }, { at: 9900, pos: 52 });   // the stub
dirty.push({ at: 10050, pos: 60 }, { at: 10200, pos: 50 }, { at: 10350, pos: 58 });   // warm-up
{ let k = 0; for (let t = 10600; t < 20000; t += 400) dirty.push({ at: t, pos: k++ % 2 ? 85 : 15 }); }
const shots = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }];

for (const type of ['crossfade', 'hard', 'hold']) {
  test(`Join type ${type}, fadeL 0 + fadeR 0 still tidies the cut`, () => {
    const all = { type, fadeL: 0, fadeR: 0 };
    const [j] = joinsOf(shots, { all });
    console.log(type, 'join span', j.t0, j.t1, 'liveFx ->', liveFx([j]).length);
    const direct = joinFx(dirty, j.at, joinParams(all));
    const viaApply = applyFx(dirty, [j]);
    const near = (s) => s.filter((p) => p.at > 9000 && p.at < 11000).map((p) => `${p.at}:${p.pos}`).join(' ');
    console.log('  joinFx   :', near(direct));
    console.log('  applyFx  :', near(viaApply));
    const fin = finalScript({ axes: { stroke: dirty }, timeline: fromScenes(shots), shots, fx: [], finish: { autorange: false, joins: { all } } });
    console.log('  final    :', near(fin));
    assert.notEqual(direct, dirty, 'precondition: joinFx with these params changes the cut');
    assert.notEqual(viaApply, dirty, `applyFx dropped the zero-width Join: ${near(viaApply)}`);
  });
}
