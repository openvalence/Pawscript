// Autorange over fills (owner 2026-11-10: "it doesn't apply to fills"): a continuing shot (a cutaway, paw-b4iv.4) that is
// filled or bridged is the act going on unseen, so the live pass ranges it, its band eased between the shots around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangePlan, rangePass, envelope, RULES } from '../src/lib/autorange.js';
import { fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const PEN = ['anal', 'penetration'];
// S1 on screen, S2 a cutaway (continues: filled / bridged), S3 on screen: three scenes, as in the owner's screenshot. As the one
// timeline (fromScenes): the cutaway has an action under it, so it is carried (read.js shotCarried)
const shots = (s2 = {}, tags2 = [...PEN, 'cutaway'], fx = []) => fromScenes([{ start_ms: 0, end_ms: 10000, tags: PEN }, { start_ms: 10000, end_ms: 20000, tags: tags2, ...s2 }, { start_ms: 20000, end_ms: 30000, tags: PEN }], fx);
const seen = [...strokes(0, 10000), ...strokes(20000, 30000)], filled = strokes(0, 30000, 400, 6, 97);
const inS2 = (s) => s.filter((p) => p.at > 10000 && p.at < 19999);

test('an accepted bridge on a cutaway is ranged, its band eased from the shot before to the one after (an old fill reads as the bridge, paw-2lp7.4)', () => {
  const sc = shots({ fill: 'both' }), plan = rangePlan(sc, filled), r = plan[1];
  assert.equal(r.rule, 'unseen'); assert.equal(r.source, 'tracked'); assert.equal(r.trust, 0);
  assert.deepEqual([r.lo, r.hi, r.lo1, r.hi1], [plan[0].lo1, plan[0].hi1, plan[2].lo, plan[2].hi]);
  assert.match(r.reason, /continues, bridged: band eased S1 → S3/);
  const env = envelope(plan, filled, { T: sc }), p = env.pieces.find((q) => q.t0 === 10000);
  assert.ok(p && /continues, bridged/.test(p.why[0]), JSON.stringify(env.pieces.map((q) => [q.t0, q.t1, q.why])));
  const out = inS2(rangePass(filled, plan, { T: sc }));
  assert.notDeepEqual(out, inS2(filled), 'the fill is ranged now');
  for (const q of out) { const [lo, hi] = env.bandAt(q.at); assert.ok(q.pos >= lo - 9 && q.pos <= hi + 9, `${q.at}: ${q.pos} in ${lo}-${hi}`); }
});

test('a cutaway with a bridge\'s points (no fill) is ranged the same way; without points or fill it inherits', () => {
  const br = rangePlan(shots(), filled);
  assert.equal(br[1].rule, 'unseen'); assert.match(br[1].reason, /continues, bridged/);
  const none = rangePlan(shots(), seen);
  assert.equal(none[1].rule, 'inherit'); assert.equal(none[1].source, 'none');
});

test('blank shots and insertion pushes keep their own behavior', () => {
  const blank = rangePlan(shots({ kind: 'blank' }, PEN), filled);
  assert.equal(blank[1].rule, 'inherit'); assert.equal(blank[1].source, 'none');
  const ins = rangePlan(shots({}, [], [{ id: 'i', kind: 'insertion', t0: 10000, t1: 20000, params: { to: 0 } }]), filled);
  assert.equal(ins[1].rule, 'insertion'); assert.equal(ins[1].source, 'none');
  assert.ok(RULES.findIndex((r) => r.id === 'unseen') < RULES.findIndex((r) => r.id === 'inherit'));
});
