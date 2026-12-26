// lost-parts.js -- where Track lost the parts it pins (paw-xe4w, "track until more is needed"): a "?" over that exact stretch
// on the Shots strip; a click opens painting on its first frame and T re-tracks only that stretch. No tracker pass: the run's
// own health channels (sem_<part>_n, the pinned parts' visible share, as flow-timing.js healthyParts reads them) and, for
// the why, its stored overlay points. Pure (test/lost-parts.test.mjs).
//
// The rule (lab: trackers/experiments/reseed, the re-head prototype): a stroke part (penis / balls / hips) whose visible share
// stays under LOST_FRAC of its best in the run scene for HOLD_MS or longer is lost there (on the 18 gold clips' Track caches, 3
// seeds: half a second asked 132-142 times, half of them under a second (a stroke hiding the part); a second asks 61-63 times
// over 90 % of the same time: trackers/experiments/lostparts); it left the frame when half its points
// sit on the frame's edge at the stretch's first frame. A part Track never found in a scene asks nothing (the prototype's
// motion and absent asks covered a fifth of the time where the tagger sees little). Parts lost together in one scene are one
// stretch. Nothing re-tracks by itself; Checked (doc.cleared, as the flow hatches) hides one.
import { splitName, partLabel } from './groups.js';
import { lowerBound } from '../../lib/lane.js';
import { overlayAt } from '../../lib/runs.js';
import { isCleared } from '../../lib/cleared.js';
import { PARTS } from '../../lib/flow-timing.js';
import { semNames, semOf } from './blobs.js';

export const LOST_FRAC = 0.3;
export const HOLD_MS = 1000;
const JOIN_MS = 250;   // two parts' stretches this close in one scene: one "?"
const N = /^sem_([a-z0-9_]+?)_n$/;

/** A run's lost stretches: [{t0, t1, parts: [names], scene}] in time order (cached per channels object and scenes: a cut moved keeps the channels). */
const cache = new WeakMap();
export function lostStretches(run) {
  const chs = run?.channels;
  if (!chs) return [];
  if (cache.get(chs)?.scenes === run.scenes) return cache.get(chs).out;
  const scenes = run.scenes?.length ? run.scenes : run.range ? [{ start_ms: run.range.start, end_ms: run.range.end }] : [];
  const raw = [];
  for (const [name, ch] of Object.entries(chs)) {
    const m = N.exec(name);
    if (!m || !PARTS.has(splitName(m[1]).part) || !ch?.t?.length) continue;
    scenes.forEach((s, k) => {
      const a = lowerBound(ch.t, s.start_ms), b = lowerBound(ch.t, s.end_ms);
      let best = 0;
      for (let j = a; j < b; j++) if (ch.v[j] > best) best = ch.v[j];
      if (!(best > 0)) return;   // never found in this scene: no ask
      let k0 = -1;
      for (let j = a; j <= b; j++) {
        const bad = j < b && !(ch.v[j] >= LOST_FRAC * best);
        if (bad && k0 < 0) k0 = j;
        else if (!bad && k0 >= 0) {
          const t1 = j < b ? ch.t[j] : s.end_ms;
          if (t1 - ch.t[k0] >= HOLD_MS) raw.push({ t0: ch.t[k0], t1, part: m[1], scene: k });
          k0 = -1;
        }
      }
    });
  }
  raw.sort((x, y) => x.t0 - y.t0);
  const out = [];
  for (const q of raw) {
    const p = out.findLast((x) => x.scene === q.scene);
    if (p && q.t0 <= p.t1 + JOIN_MS) { p.t1 = Math.max(p.t1, q.t1); if (!p.parts.includes(q.part)) p.parts.push(q.part); } else out.push({ t0: q.t0, t1: q.t1, parts: [q.part], scene: q.scene });
  }
  out.sort((x, y) => x.t0 - y.t0);
  cache.set(chs, { scenes: run.scenes, out });
  return out;
}

/** Did part `name` leave the frame at t (half or more of its stored points on the frame's edge: the sidecar clips them there)? */
export function leftFrame(run, name, t) {
  const pts = overlayAt(run?.frames, t, 100)?.pts, id = semNames(run).indexOf(name) + 1;
  if (!pts || !id) return false;
  let n = 0, e = 0;
  for (const p of pts) if (semOf(p) === id) { n++; if (p[0] <= 0 || p[0] >= 1 || p[1] <= 0 || p[1] >= 1) e++; }
  return n > 0 && 2 * e >= n;
}

/** The "?"s: over each live span (script-of.js liveSpans: what plays) whose run runOf(id) gives, its lost stretches clipped to
 *  the span, each with its run id and why ('edge' when every part left the frame, else 'lost'). Checked ones (cleared) go. */
export const lostOf = (spans, runOf, cleared = null) => (spans || []).flatMap((s) => {
  const r = s?.kind === 'run' ? runOf(s.id) : null;
  if (!r) return [];
  return lostStretches(r).flatMap((h) => {
    const t0 = Math.max(h.t0, s.t0), t1 = Math.min(h.t1, s.t1);
    if (t1 - t0 < HOLD_MS || isCleared(cleared, t0, t1, s.id)) return [];
    return [{ t0, t1, parts: h.parts, run: s.id, why: h.parts.every((p) => leftFrame(r, p, h.t0)) ? 'edge' : 'lost' }];
  });
}).sort((a, b) => a.t0 - b.t0);

export const lostAt = (list, t) => (list || []).find((h) => t >= h.t0 && t < h.t1) || null;

/** Its tip, 60 characters at most, in plain words. */
export function lostTip(h) {
  const names = h.parts.map((p) => partLabel(p)), who = names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names.join(' and ');
  const what = h.why === 'edge' ? 'left the frame' : 'lost here', tail = ': click to paint this stretch';
  const s = `${who.charAt(0).toUpperCase()}${who.slice(1)} ${what}${tail}`;
  return s.length <= 60 ? s : `Parts ${what}${tail}`;
}
