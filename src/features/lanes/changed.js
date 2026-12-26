// changed.js -- where a script differs from what it was (paw-v4rdo): after an undo, a redo or a re-track the stroke lane lights that
// stretch once (render.js drawChanged), so the eye finds it. Pure; test/lanes-changed.test.mjs.
import { lowerBound } from '../../lib/core/script.js';

const posAt = (s, t) => { const j = lowerBound(s, t); if (!s.length) return 0; if (j <= 0) return s[0].pos; if (j >= s.length) return s[s.length - 1].pos; const a = s[j - 1], b = s[j]; return a.pos + (b.pos - a.pos) * (t - a.at) / (b.at - a.at); };
const BINS = 96;

/** The stretches where script b does not play as a did: [{t0, t1, by}], each from the last point both have to the next one, those closer
 *  than `join` ms as one. by(t): how far it moved around t, 0..1 of the whole stroke. */
export function changed(a = [], b = [], join = 400) {
  if (a === b) return [];
  const out = []; let i = 0, j = 0, same = null, from = null, last = 0;
  const close = (t) => { const p = out.at(-1); if (p && from - p.t1 < join) p.t1 = t; else out.push({ t0: from, t1: t }); from = null; };
  while (i < a.length || j < b.length) {
    const p = a[i], q = b[j];
    if (p === q || (p && q && p.at === q.at && p.pos === q.pos)) { if (from != null) close(p.at); same = p.at; i++; j++; continue; }
    last = Math.min(p?.at ?? Infinity, q?.at ?? Infinity);
    from ??= same ?? last;
    if (p?.at === last) i++;
    if (q?.at === last) j++;
  }
  if (from != null) close(last);
  for (const s of out) {
    const n = Math.max(1, s.t1 - s.t0), v = Float32Array.from({ length: BINS }, (_, k) => { let m = 0; for (let e = 0; e < 4; e++) { const t = s.t0 + (k + (e + 0.5) / 4) / BINS * n; m = Math.max(m, Math.abs(posAt(a, t) - posAt(b, t))); } return m / 100; });
    s.by = (t) => { const k = Math.max(0, Math.min(BINS - 1, Math.floor((t - s.t0) / n * BINS))); return Math.max(v[Math.max(0, k - 1)], v[k], v[Math.min(BINS - 1, k + 1)]); };
  }
  return out;
}
