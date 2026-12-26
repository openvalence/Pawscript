// renorm.js -- the re-normalize markers (doc.renorm: [ms], document time, not tied to a run), pure (test/renorm.test.mjs).
// At a marker the tracked signal's range splits: each side, up to the next marker or the shot's edge, is normalized on its own,
// as if it were a separate run, so one big move does not squash the smaller moves beside it. Where it is applied:
//  - a signal the strokes step makes points from (strokes.js piece, opts.renorm): its depth, per window, robust p2..p98;
//  - points made elsewhere (the sidecar's, flow's: runs-channel.js channelPatch): renormPos, per window, min..max.
// Size / Where / the shaft's anchors and the Detail all act after it, on the split range.

/** A sorted list of finite times, one per time (a saved project's doc.renorm; anything else: none). */
export const normRenorm = (x) => (Array.isArray(x) ? [...new Set(x.filter((t) => typeof t === 'number' && Number.isFinite(t)))].sort((a, b) => a - b) : []);
export const addMark = (list, t) => normRenorm([...(list || []), t]);
export const removeMark = (list, t) => normRenorm((list || []).filter((x) => x !== t));
export const moveMark = (list, from, to) => addMark(removeMark(list, from), to);

/** Positions pos at times at (sorted), split at the shots' cuts and the markers: every window with a marker at either end gets
 *  its points' min..max onto 0..100 (under two points or flat: as it is). No marker inside: pos itself. */
export function renormPos(at, pos, marks, cuts = []) {
  const n = at.length, ms = (marks || []).filter((m) => n && m > at[0] && m <= at[n - 1]);
  if (!ms.length) return pos;
  const E = [...cuts.map((t) => [t, false]), ...ms.map((t) => [t, true])].sort((x, y) => x[0] - y[0]), out = Float64Array.from(pos);
  for (let k = 0, j = 0; k <= E.length; k++) {
    const i0 = j;
    while (j < n && (k === E.length || at[j] < E[k][0])) j++;
    if (!(E[k - 1]?.[1] || E[k]?.[1]) || j - i0 < 2) continue;
    let a = Infinity, b = -Infinity;
    for (let i = i0; i < j; i++) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); }
    if (b - a > 1e-9) for (let i = i0; i < j; i++) out[i] = (100 * (pos[i] - a)) / (b - a);
  }
  return out;
}

/** Sample index windows [[i, j)] of times t (sorted) split at the markers inside (t[0], t[n-1]]; null: none inside. */
export function windowsOf(t, marks) {
  const n = t.length, ms = (marks || []).filter((m) => n && m > t[0] && m <= t[n - 1]).sort((a, b) => a - b);
  if (!ms.length) return null;
  const w = [];
  let i = 0;
  for (const m of ms) { let j = i; while (j < n && t[j] < m) j++; if (j > i) w.push([i, j]); i = j; }
  if (i < n) w.push([i, n]);
  return w;
}
