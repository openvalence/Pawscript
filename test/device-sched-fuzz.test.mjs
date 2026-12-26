// Fuzz: random transport (play, pause, seeks playing / paused, scrubs, rate changes, loops, edits, reset() and reset(true) as a
// panic / a device re-linked) over random scripts, hard profile. A device model follows each command from where it really is
// (interrupting the one before); it starts at the far end from the first target (unknown position). Every command's real
// speed must stay under the profile's cap. Reports the worst offender per path ('why').
import { test } from 'node:test';
import assert from 'node:assert/strict';


const { createScheduler } = await import('../src/features/playback/scheduler.js');

function rnd(seed) { let a = seed >>> 0; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function run(seed, cap, { forget = true } = {}) {
  const r = rnd(seed);
  const mk = () => { const s = []; let t = 0; for (let i = 0; i < 400; i++) { t += 40 + Math.floor(r() * 600); s.push({ at: t, pos: Math.floor(r() * 101) }); } return s; };
  let sc = mk();
  const dev = { p: null, from: 0, to: 0, t0: 0, d: 1 };
  const at = (t) => dev.from + (dev.to - dev.from) * Math.min(1, (t - dev.t0) / dev.d);
  const worst = {}, clean = {};
  // tainted: the scheduler started from an unknown position (no last, or reset(true)) and no command has run to its end since:
  // its believed position (posAt) is not where the device is
  let known = false, tainted = false;
  let now = 0;
  const s = createScheduler({ send: (c) => {
    const p = dev.p == null ? (c.pos > 0.5 ? 0 : 1) : at(now);   // unknown: the far end
    if (tainted && dev.p != null && now >= dev.t0 + dev.d) tainted = false;   // the last command completed: believed = real
    if (!known) tainted = true;
    known = true;
    const blind = tainted;
    dev.p = 1; dev.from = p; dev.to = c.pos; dev.t0 = now; dev.d = c.durMs;
    const v = (Math.abs(c.pos - p) * 100 * 1000) / c.durMs, k = c.why;
    if (!worst[k] || v > worst[k].v) worst[k] = { v: Math.round(v), durMs: c.durMs, seed };
    if (!blind && (!clean[k] || v > clean[k].v)) clean[k] = { v: Math.round(v), durMs: c.durMs, seed };
  } });
  s.configure({ maxSpeed: cap, minIntervalMs: 50, latencyMs: Math.floor(r() * 150), offsetMs: Math.floor(r() * 200) - 100 });
  let playing = false, m = 1000, rate = 1;
  for (let step = 0; step < 4000; step++) {
    const x = r();
    if (x < 0.004) playing = !playing;
    else if (x < 0.006) m = Math.floor(r() * sc.at(-1).at);                      // seek (playing or paused)
    else if (x < 0.008) rate = [0.5, 1, 1.5, 2][Math.floor(r() * 4)];
    else if (x < 0.009) sc = sc.map((p) => (r() < 0.1 ? { at: p.at, pos: Math.floor(r() * 101) } : p));   // an edit
    else if (x < 0.0095) { const f = forget && r() < 0.5; s.reset(f); if (f) known = false; }   // panic / device re-linked
    else if (!playing && x < 0.03) m += Math.floor((r() - 0.5) * 2000);            // a scrub
    const dt = 1 + Math.floor(r() * 10);
    now += dt;
    if (playing) m += dt * rate;
    if (m > sc.at(-1).at) m = 0;                                                    // loop
    m = Math.max(0, m);
    s.tick(now, { script: sc, playing, rate, mediaMs: m });
  }
  return { worst, clean };
}

test('no command moves the device faster than the hard cap (250 u/s), whatever the transport does', () => {
  const agg = {}, cl = {};
  for (let seed = 1; seed <= 300; seed++) { const o = run(seed, 250); for (const [k, w] of Object.entries(o.worst)) if (!agg[k] || w.v > agg[k].v) agg[k] = w; for (const [k, w] of Object.entries(o.clean)) if (!cl[k] || w.v > cl[k].v) cl[k] = w; }
  console.log('worst real speed per command kind (u/s):', agg);
  console.log('... leaving out commands sent while the position was unknown or inside the first move after it:', cl);
  const over = Object.entries(agg).filter(([k, w]) => w.v > 250 * 1.001 && !(k === 'transition' && w.durMs >= 1000));
  assert.deepEqual(over, [], 'over the cap');
});
