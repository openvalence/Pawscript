// Problem list logic (pure): stable ids, incremental recompute, counts.
// Problem = { id, axis, severity:'error'|'warn'|'info', kind, t0, t1, ats:int[], message, fix? }
import { lowerBound } from '../../../lib/core/script.js';
import { DEFAULTS } from '../../../lib/analyze/problems.js';

const SEV_ALIAS = { error: 'error', err: 'error', high: 'error', critical: 'error', warning: 'warn', warn: 'warn', medium: 'warn', info: 'info', low: 'info', hint: 'info' };
const normSeverity = (s) => SEV_ALIAS[String(s ?? '').toLowerCase()] ?? 'warn';

/** Ids derive from axis, kind and start time so they survive edits elsewhere in the script. */
export function normalizeProblems(raw, axis) {
  const seen = new Map(), out = [];
  for (const p of raw) {
    const t0 = Math.round(p.t0 ?? p.ats?.[0] ?? 0), t1 = Math.round(p.t1 ?? t0);
    const base = `${axis}:${p.kind}@${t0}`, n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    // an older finder wrote 'units/s'; everywhere in the editor speeds read 'pos/s'
    const message = typeof p.message === 'string' ? p.message.replaceAll('units/s', 'pos/s') : p.message;
    out.push({ ...p, axis, kind: String(p.kind), message, severity: normSeverity(p.severity), t0, t1: Math.max(t0, t1), ats: p.ats ? [...p.ats] : [t0], id: n ? `${base}#${n}` : base });
  }
  return out.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
}

/** What the timeline's marks keep of a problem (markers.svelte.js): the message is the hover text of its tick. */
export const markerItems = (list) => list.map(({ id, axis, t0, t1, severity, kind, message }) => ({ id, axis, t0, t1, severity, kind, message }));

const same = (x, y) => x === y || (x.at === y.at && x.pos === y.pos);

/** Time span covered by differences between two scripts (plus the surviving neighbors), or null if equal. */
export function changedRange(a, b) {
  const n = Math.min(a.length, b.length);
  let p = 0;
  while (p < n && same(a[p], b[p])) p++;
  if (p === a.length && p === b.length) return null;
  let s = 0;
  while (s < n - p && same(a[a.length - 1 - s], b[b.length - 1 - s])) s++;
  const ts = [];
  if (p < a.length - s) ts.push(a[p].at, a[a.length - s - 1].at);
  if (p < b.length - s) ts.push(b[p].at, b[b.length - s - 1].at);
  if (a[p - 1]) ts.push(a[p - 1].at);
  if (a[a.length - s]) ts.push(a[a.length - s].at);
  return [Math.min(...ts), Math.max(...ts)];
}

/** Per-axis problem cache. `find(script, profile, ctx)` returns raw problems; edits recompute only near the change. */
export class ProblemIndex {
  constructor(find, { pad = DEFAULTS.activeLookMs, fullFraction = 0.35, minPartial = 2000 } = {}) {
    Object.assign(this, { find, pad, fullFraction, minPartial });
    this.cache = new Map();
    this.stats = { full: 0, partial: 0 };
  }
  clear(axis) { axis == null ? this.cache.clear() : this.cache.delete(axis); }
  update(axis, script, profile, key, ctx) {
    const c = this.cache.get(axis);
    if (c && c.script === script && c.key === key) return c.problems;
    let problems = null;
    if (c && c.key === key && script.length >= this.minPartial) {
      const r = changedRange(c.script, script);
      if (!r) problems = c.problems;
      else {
        const first = script[0].at, last = script[script.length - 1].at;
        let W0 = r[0] - this.pad, W1 = r[1] + this.pad;
        // whole problems only: one that reaches out of the window (a long gap, a hold) is looked at from its start to its end, with
        // the strokes around it. Cut short it is not found again, and its tick would go
        W0 = Math.min(W0, script[Math.max(0, lowerBound(script, W0) - 1)].at); W1 = Math.max(W1, script[Math.min(script.length - 1, lowerBound(script, W1))].at);
        for (let k = -1; k !== W1 - W0;) { k = W1 - W0; for (const p of c.problems) if (p.t1 >= W0 && p.t0 <= W1) { W0 = Math.min(W0, p.t0); W1 = Math.max(W1, p.t1); } }
        if (W0 > first && W1 < last && W1 - W0 < this.fullFraction * (last - first)) {
          const i0 = Math.max(0, lowerBound(script, W0 - this.pad) - 1), i1 = Math.min(script.length, lowerBound(script, W1 + this.pad + 1) + 1);
          const slice = script.slice(i0, i1), s0 = slice[0].at, s1 = slice[slice.length - 1].at;
          const fresh = normalizeProblems(this.find(slice, profile, ctx), axis).filter((p) => p.t1 >= W0 && p.t0 <= W1 && p.t0 >= s0 && p.t1 <= s1);
          const kept = c.problems.filter((p) => p.t1 < W0 || p.t0 > W1);
          problems = normalizeProblems([...kept, ...fresh], axis);
          this.stats.partial++;
        }
      }
    }
    if (!problems) { problems = normalizeProblems(this.find(script, profile, ctx), axis); this.stats.full++; }
    this.cache.set(axis, { script, key, problems });
    return problems;
  }
}

export function countBy(list) {
  const out = { total: 0, error: 0, warn: 0, info: 0 };
  for (const p of list) { out.total++; out[p.severity]++; }
  return out;
}
