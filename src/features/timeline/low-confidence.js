// paw-s9kq: where the Flow field run that plays is unsure, as diagonal hatches on the Shots band (ScenesLane) and behind the
// stroke lane (lanes/render.js): orange = doubtful, red = low. The first places to check after a Flow pass. Pure; test/low-confidence.test.mjs.
//
// The confidence is the flow run's scene confidence (trackers/pawtrack/flow_pick.py `conf`, sent per sample as run.confidence
// {t, v}): a calibrated probability that the scene's turn F1 is 0.6 or better (paw-9nvi.11, trackers/experiments/picker/RESULTS.md
// "Refit": AUC 0.89 held out; reliability 0.06 -> 0.08, 0.29 -> 0.28, 0.50 -> 0.46, 0.71 -> 0.73, 0.91 -> 0.91).
// The two cuts, measured again on its leave-one-block-out predictions for the 594 scenes it may learn from (the picker's
// out/table.npz, train.py conf_oof, 2026-12-25):
//   CONF_LOW 0.1: 40 % of those scenes (32 % on the dataset), 5 % of them at turn F1 0.6 or better, pooled turn F1 0.32
//     against 0.73 for the rest.
//   CONF_DOUBT 0.3: another 16 % (20 % on the dataset), about 1 in 5 of those right. Under 0.3 about 1 in 10 is right; 0.5
//     would hatch two thirds of all scenes, too many to be a place to start.
import { isCleared } from '../../lib/cleared.js';

export const CONF_LOW = 0.1;
export const CONF_DOUBT = 0.3;
/** A sample's confidence holds until the next one, at most this long (a gap in the series is not a stretch). */
const HOLD_MS = 1000;

/** 'low' | 'doubt' | '' (fine, or no value). */
export const levelOf = (c) => (!(c >= 0) ? '' : c < CONF_LOW ? 'low' : c < CONF_DOUBT ? 'doubt' : '');

/** The low stretches of series {t, v} inside [t0, t1): [{t0, t1, level, conf (its lowest value)}] in time order. */
export function lowStretches(s, t0, t1) {
  const out = [], t = s?.t, n = t?.length || 0;
  let lo = 0, hi = n;   // the first sample whose hold reaches past t0
  while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] + HOLD_MS <= t0 || (m + 1 < n && t[m + 1] <= t0)) lo = m + 1; else hi = m; }
  for (let i = lo; i < n && t[i] < t1; i++) {
    const a = Math.max(t0, t[i]), b = Math.min(t1, i + 1 < n ? t[i + 1] : t1, t[i] + HOLD_MS), lv = levelOf(s.v[i]);
    if (!(b > a) || !lv) continue;
    const p = out[out.length - 1];
    if (p && p.level === lv && p.t1 >= a) { p.t1 = b; p.conf = Math.min(p.conf, s.v[i]); } else out.push({ t0: a, t1: b, level: lv, conf: s.v[i] });
  }
  return out;
}

/** The hatches: over each live span (script-of.js liveSpans: what plays) whose run confOf(id) gives a series for (a Flow field
 *  run's), its low stretches, each with its run id. A stretch another run plays, a baked one, or one an edit baked is no live flow
 *  span: no hatch. paw-hrsk: nor one the owner marked Checked (cleared: doc.cleared, lib/cleared.js): next-stretch skips it too. */
export const hatchesOf = (spans, confOf, cleared = null) => (spans || []).flatMap((s) => {
  const c = s?.kind === 'run' ? confOf(s.id) : null;
  return c?.t?.length ? lowStretches(c, s.t0, s.t1).map((h) => ({ ...h, run: s.id })).filter((h) => !isCleared(cleared, h.t0, h.t1, h.run)) : [];
}).sort((a, b) => a.t0 - b.t0);

export const hatchAt = (list, t) => (list || []).find((h) => t >= h.t0 && t < h.t1) || null;
/** The first hatch starting after t (past the last: the first again), else null. */
export const nextHatch = (list, t) => (list || []).find((h) => h.t0 > t + 1) ?? list?.[0] ?? null;

/** paw-hrsk: 60 characters at most, plain words (the ink says low or doubtful: red, orange). */
export const hatchTip = (h) => `Unsure (${Math.round(h.conf * 100)} %): the flow pass may be wrong here; check it`;

/** Diagonal lines over [x0, x1) x [y0, y1), anchored to the canvas so stretches side by side line up. */
export function paintHatch(ctx, x0, x1, y0, y1, color, alpha = 0.55, step = 6) {
  if (!(x1 > x0) || !(y1 > y0)) return;
  const H = y1 - y0;
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, H); ctx.clip();
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.globalAlpha = alpha; ctx.setLineDash([]);
  ctx.beginPath();
  for (let x = Math.floor((x0 - H) / step) * step; x < x1; x += step) { ctx.moveTo(x, y1); ctx.lineTo(x + H, y0); }
  ctx.stroke();
  ctx.restore();
}
