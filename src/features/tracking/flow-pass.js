// paw-s9kq: the Flow pass (the Scenes panel's button, track.flowPass): Flow field over the whole video as a rough first
// pass. It only fills what nothing better plays: a stretch another tracker's run plays, or one with baked (or baked-empty)
// points, keeps what it has. Pure; test/flow-pass.test.mjs.
export const FLOW_ID = 'flow_field';

/** [t0, t1) minus holes [[a, b]] -> the free pieces [[a, b]] in time order. */
export function subtract(t0, t1, holes) {
  const out = [];
  let cur = t0;
  for (const [a, b] of [...holes].filter(([a, b]) => b > t0 && a < t1).sort((p, q) => p[0] - q[0])) {
    if (a > cur) out.push([cur, Math.min(a, t1)]);
    cur = Math.max(cur, b);
    if (cur >= t1) break;
  }
  if (cur < t1) out.push([cur, t1]);
  return out.filter(([a, b]) => b > a);
}

/** Where a new flow pass over [0, dur) takes the range: [[a, b]]. ranges: the run ranges (lib/run-ranges.js, layer 0 only
 *  play); isFlow(runId): a flow run (an earlier pass is replaced, every other run is kept); shots: the shots (none: the whole
 *  video is one); base: the stroke's baked points [{at}]; empty: its baked-empty spans [{t0, t1}]. A shot with baked points is kept
 *  whole (a hand-scripted shot gets no stray flow strokes at its ends); with no shots, the stretch from the first baked point to the
 *  last one is kept. */
export function flowTakes(dur, { ranges = [], isFlow = () => false, shots = [], base = [], empty = [] } = {}) {
  const holes = ranges.filter((r) => !(r.layer | 0) && !isFlow(r.run)).map((r) => [r.t0, r.t1]);
  for (const s of shots) if (base.some((p) => p.at >= s.start_ms && p.at < s.end_ms)) holes.push([s.start_ms, s.end_ms]);
  if (!shots.length && base.length) holes.push([base[0].at, base[base.length - 1].at + 1]);
  for (const m of empty) holes.push([m.t0, m.t1]);
  return subtract(0, dur, holes).map(([a, b]) => [Math.round(a), Math.round(b)]).filter(([a, b]) => b > a);
}
