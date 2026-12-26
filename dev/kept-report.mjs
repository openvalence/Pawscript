// dev/kept-report.mjs -- were the tracker runs kept? (paw-b95so) Plain node, no deps.
//   node dev/kept-report.mjs [data dir | file ...] [--by week]
// Episodes come from fix-report.mjs (load + analyze: live fixes.jsonl episodes and sessions replayed from usage-*.jsonl), so
// nothing here re-reads the log format. A run episode = an episode with a `track.run` output; its run = the first one, its
// tracker = that run's tracker. Kept = no re-track, discard, flip or source change after the run. Per half-month (or ISO week)
// and per tracker: kept share with a Wilson 95 % CI and a project-cluster bootstrap CI, untouched share (no fix of any kind
// after the run), seconds from the run to an Accept in the same episode, and which fix came first.
// Replayed episodes (sessions from before the live fix log) are counted apart: replay cannot see flips and rarely a source
// change, so their kept share is inflated. Aggregate counts only: no project, video or path is printed.
// Times are wall clock between the episode's own timestamps (docs/fix-log.md: `s` is seconds from the episode's first
// automatic output to a fix's last occurrence; an episode closes after 2 min with no fact, so a later Accept is not seen).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, analyze } from './fix-report.mjs';

const ms = (t) => (typeof t === 'number' ? t : Date.parse(t));
const BREAK = { 'fix:track.retrack': 'retrack', 'fix:track.discard': 'discard', 'fix:signal.flip': 'flip', 'fix:signal.source': 'source' };
const CAT = { 'fix:signal.channel': 'channel', 'fix:signal.fuse': 'fusion parts', 'fix:signal.range': 'range override', 'fix:track.cancel': 'cancel', 'fix:generic.undo': 'undo' };
const cat = (k) => BREAK[k] || CAT[k] || (k.startsWith('fix:seed.') ? 'groups' : k.startsWith('fix:strokes.') ? 'strokes' : k.startsWith('fix:signal.') ? 'signal other' : 'other');

/** Wilson 95 % interval of k / n, as shares. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

/** 95 % bootstrap interval of the kept share with whole projects drawn (episodes of one video are not independent). */
export function clusterCi(rs, draws = 2000) {
  const by = new Map();
  for (const r of rs) { const g = by.get(r.project) || [0, 0]; g[0] += r.kept ? 1 : 0; g[1]++; by.set(r.project, g); }
  const g = [...by.values()];
  if (g.length < 2) return null;
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32, d = [];
  for (let b = 0; b < draws; b++) { let k = 0, n = 0; for (let i = 0; i < g.length; i++) { const x = g[Math.floor(rnd() * g.length)]; k += x[0]; n += x[1]; } d.push(k / n); }
  d.sort((a, b) => a - b);
  return [d[Math.floor(0.025 * draws)], d[Math.floor(0.975 * draws)]];
}

/** Half-month ('2026-11 a' = 1st-15th, 'b' = 16th-end) or ISO week (its Monday) of a time. */
export function windowOf(t, by = 'half') {
  const d = new Date(ms(t));
  if (by === 'week') return 'wk ' + new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
  return d.toISOString().slice(0, 7) + (d.getUTCDate() <= 15 ? ' a' : ' b');
}

/** One episode -> its first run's outcome, or null without a run. */
export function runOutcome(e) {
  const runs = (e.auto || []).filter((a) => a.step === 'track.run').sort((a, b) => ms(a.t) - ms(b.t));
  if (!runs.length) return null;
  const tr = ms(runs[0].t), anchor = Math.min(...e.auto.map((a) => ms(a.t)));
  // a fix after the run: its first occurrence is after it, or its last one (anchor + s, whole seconds) is
  const after = (e.fixes || []).map((x) => ({ x, t: ms(x.t) >= tr ? ms(x.t) : anchor + (x.s || 0) * 1000 > tr + 1000 ? anchor + x.s * 1000 : null }))
    .filter((f) => f.t != null).sort((a, b) => a.t - b.t);
  const acc = (e.auto || []).filter((a) => a.step === 'strokes.accept' && ms(a.t) >= tr).map((a) => ms(a.t)).sort((a, b) => a - b)[0];
  return { t: tr, project: e.project, tracker: runs[0].what?.tracker || '?', replayed: !!e.replayed, kept: !after.some((f) => BREAK[f.x.kind]),
    untouched: !after.length, breaks: [...new Set(after.map((f) => BREAK[f.x.kind]).filter(Boolean))], first: after.length ? cat(after[0].x.kind) : null,
    acceptS: acc != null ? (acc - tr) / 1000 : null };
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Outcomes -> a stats row. */
export function stats(rs) {
  const n = rs.length, k = rs.filter((r) => r.kept).length, u = rs.filter((r) => r.untouched).length, acc = rs.map((r) => r.acceptS).filter((s) => s != null).sort((a, b) => a - b);
  const first = {}, breaks = {};
  for (const r of rs) { if (r.first) first[r.first] = (first[r.first] || 0) + 1; for (const b of r.breaks) breaks[b] = (breaks[b] || 0) + 1; }
  return { n, kept: k, keptShare: n ? k / n : null, ci: wilson(k, n), clusterCi: clusterCi(rs), untouched: u, untouchedCi: wilson(u, n),
    projects: new Set(rs.map((r) => r.project)).size, accepts: acc.length, acceptMedianS: median(acc),
    acceptIqrS: acc.length >= 4 ? [median(acc.slice(0, acc.length >> 1)), median(acc.slice((acc.length + 1) >> 1))] : null,
    first: Object.entries(first).sort((a, b) => b[1] - a[1]), breaks };
}

const group = (rs, f) => { const m = new Map(); for (const r of rs) { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const perTracker = (rs) => Object.fromEntries([...group(rs, (r) => r.tracker)].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => [k, stats(v)]));
/** A window's stats + the other windows' kept share and whether it falls outside this window's CIs. */
const against = (rs, rest) => {
  const s = stats(rs), o = rest.length ? rest.filter((r) => r.kept).length / rest.length : null;
  return { ...s, rest: o, outside: o != null && (o < s.ci[0] || o > s.ci[1]), outsideCluster: o != null && !!s.clusterCi && (o < s.clusterCi[0] || o > s.clusterCi[1]) };
};

/** Episodes -> {all, byTracker, replayed, windows: [{w, all, tapnext, byTracker}]}, live episodes only (replayed apart). */
export function board(episodes, by = 'half') {
  const every = episodes.map(runOutcome).filter(Boolean).sort((a, b) => a.t - b.t), out = every.filter((r) => !r.replayed);
  const tap = (rs) => rs.filter((r) => r.tracker === 'tapnext_points');
  const windows = [...group(out, (r) => windowOf(r.t, by))].map(([w, rs]) => {
    const rest = out.filter((r) => windowOf(r.t, by) !== w);
    return { w, all: against(rs, rest), tapnext: against(tap(rs), tap(rest)), byTracker: perTracker(rs) };
  });
  return { all: stats(out), byTracker: perTracker(out), replayed: stats(every.filter((r) => r.replayed)), windows };
}

const pct = (x) => (x == null ? '-' : `${Math.round(100 * x)}`);
const ci = (s) => `${pct(s.keptShare)} [${pct(s.ci[0])}, ${pct(s.ci[1])}]`;
const cci = (s) => (s.clusterCi ? `[${pct(s.clusterCi[0])}, ${pct(s.clusterCi[1])}]` : '-');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const HEAD = ['', 'run episodes (projects)', 'kept % [Wilson 95 %]', 'project-cluster 95 %', 'untouched %', 'retrack / discard / flip / source', 'accepts, median s (IQR)', 'first fix after the run'];
const row = (label, s) => [label, `${s.n} (${s.projects})`, ci(s), cci(s), pct(s.untouched / (s.n || 1)), ['retrack', 'discard', 'flip', 'source'].map((k) => s.breaks[k] || 0).join(' / '),
  s.accepts ? `${s.accepts}, ${Math.round(s.acceptMedianS)}${s.acceptIqrS ? ` (${Math.round(s.acceptIqrS[0])}-${Math.round(s.acceptIqrS[1])})` : ''}` : '0',
  s.first.slice(0, 3).map(([k, n]) => `${k} ${n}`).join(', ') || '-'];

/** The board -> markdown (numbers only). */
export function markdown(b, by = 'half') {
  const W = by === 'week' ? 'ISO week' : 'half-month', wrow = (label, s) => [...row(label, s), pct(s.rest), s.outside ? 'yes' : 'no', s.outsideCluster ? 'yes' : 'no'];
  const wh = [...HEAD, 'other windows kept %', 'outside Wilson CI', 'outside cluster CI'];
  return [`## By tracker (live episodes; replayed apart)`,
    table(HEAD, [row('all, live', b.all), ...Object.entries(b.byTracker).map(([k, s]) => row(k, s)), row('replayed (no flips seen)', b.replayed)]),
    `\n## By ${W}, all trackers`, table(wh, b.windows.map((w) => wrow(w.w, w.all))),
    `\n## By ${W}, TAPNext only`, table(wh, b.windows.map((w) => wrow(w.w, w.tapnext))),
    `\n## By ${W} and tracker`, table(['window', 'tracker', 'run episodes', 'kept % [Wilson 95 %]', 'untouched %'],
      b.windows.flatMap((w) => Object.entries(w.byTracker).map(([k, s]) => [w.w, k, s.n, ci(s), pct(s.untouched / (s.n || 1))])))].join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('--by'), by = i >= 0 ? args.splice(i, 2)[1] : 'half';
  let paths = args;
  if (!paths.length) {
    const dir = path.join(process.env.LOCALAPPDATA || path.join(process.env.HOME || '', '.local', 'share'), 'app.pawscript');
    if (!fs.existsSync(dir)) { console.error('no data folder (pass a folder or files)'); process.exit(1); }
    paths = [dir];
  }
  process.stdout.write(markdown(board(analyze(load(paths)).episodes, by), by));
}
