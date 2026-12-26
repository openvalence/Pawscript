// paw-4c48.5: a shaft part seeded on several frames. Each seed's track ran its own shaft pass, so its visible share is
// against its own full length; lib/shaft.js lenOf (what every reader of the visible length reads) puts the seeds on one
// full length (the first track's: the scene record's) from the tracks kept in run.groupSeeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lenOf, insertedAt, shaftState } from '../src/lib/shaft.js';
import { channelOf } from '../src/lib/runs.js';
import { stitch } from '../src/lib/seed-stitch.js';

const FPS = 30, N = 240, T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / FPS));
const truth = (t) => 0.55 + 0.35 * Math.sin((2 * Math.PI * t) / 1000);   // the visible share against ONE full length
const ch = (v) => channelOf(T.map((t, i) => [t, Number.isFinite(v[i]) ? v[i] : null]));
/** Two seeds (2 s and 6 s) of c2_penis: the second one's pass took a full length 0.6 x the first's, so it reads 1 / 0.6 x. */
function seededRun(ratio = 1 / 0.6) {
  const tracks = [{ t: 2000, k: 1 }, { t: 6000, k: ratio }].map(({ t, k }) => ({ t, v: { x: T.map(() => 0.5), len: T.map((tt) => k * truth(tt)), in_conf: T.map(() => 0.9), bx: T.map(() => 0.3), by: T.map(() => 0.5), ex: T.map((tt) => 0.3 + 0.2 * truth(tt)), ey: T.map(() => 0.5), w: T.map(() => 0.04) } }));
  const st = stitch(T, tracks), channels = Object.fromEntries(Object.entries(st.v).map(([s, v]) => [`sem_c2_penis_${s}`, ch(v)]));
  channels.sem_c2_penis_in = ch(Array.from(st.v.len, (x) => Math.min(1, Math.max(0, 1 - x))));
  const groupSeeds = tracks.map((s, j) => ({ name: 'c2_penis', t_ms: s.t, own: st.own[j], track: { t0: T[0], ch: Object.fromEntries(Object.entries(s.v).map(([k, v]) => [k, [...v]])) } }));
  return { id: 'r', channels, groupSeeds, flips: [], range: { start: 0, end: 8000 }, scenes: [{ start_ms: 0, end_ms: 8000, sign: 1, shaft: { c2_penis: { source: 'sam', full: 'seen', l_full_w: 6, members: 30 } } }] };
}

test('paw-4c48.5: the visible share of a part with two seeds is on one full length across the handover', () => {
  const run = seededRun(), c = lenOf(run, 'c2_penis');
  let worst = 0;
  for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(c.v[i] - truth(T[i])));
  assert.ok(worst < 0.02, `the second seed's stretch reads on the first one's full length (worst error ${worst.toFixed(3)})`);
  const raw = run.channels.sem_c2_penis_len;
  assert.ok(Math.abs(raw.v[N - 1] - truth(T[N - 1])) > 0.2, 'the stored channel is the unaligned cross-fade (the fixture shows the bug)');
});

test('paw-4c48.5: the gauge reads the same depth at the same phase before and after the handover', () => {
  const run = seededRun(), a = insertedAt(run, 1250), b = insertedAt(run, 7250);   // both at the top of a stroke
  assert.ok(Math.abs(a.in - b.in) < 0.03, `in ${a.in.toFixed(2)} before, ${b.in.toFixed(2)} after`);
});

test('paw-4c48.5: one seed, a seed not in use, or tracks without a length leave the channel as stored', () => {
  const run = seededRun();
  const one = { ...run, groupSeeds: run.groupSeeds.slice(0, 1) }, off = { ...run, groupSeeds: [run.groupSeeds[0], { ...run.groupSeeds[1], own: null }] };
  const bare = { ...run, groupSeeds: run.groupSeeds.map((s) => ({ ...s, track: { t0: s.track.t0, ch: { x: s.track.ch.x } } })) };
  for (const r of [one, off, bare]) assert.deepEqual(Array.from(lenOf(r, 'c2_penis').v), Array.from(run.channels.sem_c2_penis_len.v, (x) => x ?? NaN));
  assert.ok(shaftState(run, 0), 'the state still builds');
});
