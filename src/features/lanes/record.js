// record.js -- live recording -> points. Pure.
import { simplify } from '../../lib/edit/density.js';

/**
 * Put a sample {t, pos} in, in place. When t jumps back by more than `back` ms (loop playback wrapped, or a seek), the
 * new pass replaces the old one as far as it gets, like a punch-in: the old samples from t - back to t + back go (no seam spike
 * beside the new pass), the ones further on stay until the new pass reaches them. samples.last: the index of the last one put in.
 */
export function pushSample(samples, s, back = 50) {
  let k = (samples.last ?? samples.length - 1) + 1, n;
  if (k && s.t < samples[k - 1].t - back) k = samples.findIndex((x) => x.t > s.t - back);
  for (n = k; n < samples.length && samples[n].t <= s.t + back;) n++;
  samples.splice(k, n - k, s);
  samples.last = k;
  return samples;
}

/**
 * Dense samples [{t, pos}] (t ms, pos 0..100 floats, one per animation frame while the video plays) -> Script.
 * Times are rounded and de-duplicated (last sample wins), then RDP-simplified so every dropped sample stays within
 * eps pos units of the kept line; turning points survive because they carry the largest error.
 */
export function fitRecording(samples, { eps = 4 } = {}) {
  const byAt = new Map();
  for (const s of samples) if (Number.isFinite(s.t) && Number.isFinite(s.pos) && s.t >= 0) byAt.set(Math.round(s.t), Math.round(Math.max(0, Math.min(100, s.pos))));
  const pts = [...byAt].sort((a, b) => a[0] - b[0]).map(([at, pos]) => ({ at, pos }));
  return simplify(pts, null, { tolerance: eps }).script;
}
