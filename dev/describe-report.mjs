// dev/describe-report.mjs -- how well Describe's sections (auto-acts.js) match the actions the owner left in his projects (paw-ndd9).
// Plain node, no deps. Numbers only: no project or clip names in the output.
//   node dev/describe-report.mjs [project.pawproj | folder ...] [--json]
// No path: the projects of the app's recent list (%APPDATA%\app.pawscript\recent.json; a video's .pawproj beside it). A project counts when it has described shots and actions.
// His actions are the truth (Describe's untouched sections too: he left them). Timing first (owner: "when and where, not what"):
// an edge of his with no Describe edge within TOL_MS is a missed edge, a Describe edge with none of his near it an extra one;
// each is about one hand fix (a split, a drag, a delete). The marks Describe laid keep what it made (`auto`), so: untouched,
// edges moved (ms each), renamed (from -> to). Today's rules are applied to the shots' describe results, so an older project
// is scored as today's Describe would lay it. A project whose actions are an older Describe's own output, never edited, scores
// that older rule, not the owner: leave it out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { autoSections } from '../src/features/timeline/auto-acts.js';
import { baseSpans } from '../src/features/timeline/marks.js';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';

export const TOL_MS = 250;
function walk(p, out) {
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (!st) return out;
  if (st.isFile()) { if (p.endsWith('.pawproj')) out.add(path.resolve(p)); return out; }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory() && !e.name.endsWith('.pawhistory')) walk(path.join(p, e.name), out);
    else if (e.isFile() && e.name.endsWith('.pawproj')) out.add(path.resolve(p, e.name));
  }
  return out;
}
function recent() {
  const f = path.join(process.env.APPDATA || '', 'app.pawscript', 'recent.json');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; }
  return (Array.isArray(list) ? list : []).map((r) => String(r?.path || '')).filter(Boolean).map((p) => (p.endsWith('.pawproj') ? p : p.replace(/\.[^.\\/]+$/, '') + '.pawproj'));
}
const near = (xs, t) => xs.some((x) => Math.abs(x - t) <= TOL_MS);
const edges = (L) => [...new Set(L.flatMap((s) => [s.t0, s.t1]))];

/** One project's shots and marks -> its counts, or null when there is nothing to score. */
export function tally(shots, marks, dur) {
  const his = baseSpans(marks || [], dur);
  if (!his.length || !(shots || []).some((s) => s.describe)) return null;
  const secs = autoSections(shots), he = edges(his), de = edges(secs);
  const out = { sections: secs.length, actions: his.length, edges: he.length, missed: he.filter((t) => !near(de, t)).length, extra: de.filter((t) => !near(he, t)).length,
    auto: 0, untouched: 0, moved: 0, renamed: [], dt: [] };
  for (const s of his) {
    if (typeof s.mark.auto !== 'string') continue;
    let a;
    try { a = Object.fromEntries(JSON.parse(s.mark.auto)); } catch { continue; }
    out.auto++;
    if (a.t0 === s.t0 && a.t1 === s.t1 && a.tag === s.mark.tag) { out.untouched++; continue; }
    if (a.t0 !== s.t0 || a.t1 !== s.t1) { out.moved++; out.dt.push(s.t0 - a.t0, s.t1 - a.t1); }
    if (a.tag !== s.mark.tag) out.renamed.push(`${a.tag} -> ${s.mark.tag}`);
  }
  return out;
}

/** Paths (files / folders) -> {projects, scored, totals, per: [...]} */
export function report(paths) {
  const files = new Set();
  for (const p of paths) walk(p, files);
  const per = [];
  let projects = 0;
  for (const f of files) {
    let d;
    try { d = appDocFrom(parse(fs.readFileSync(f, 'utf8')), { path: f }); } catch { continue; }
    projects++;
    const r = tally(d.shots, d.marks, d.media?.durationMs || d.shots.at(-1)?.end_ms || 0);
    if (r) per.push(r);
  }
  const sum = (k) => per.reduce((n, r) => n + r[k], 0);
  const totals = Object.fromEntries(['sections', 'actions', 'edges', 'missed', 'extra', 'auto', 'untouched', 'moved'].map((k) => [k, sum(k)]));
  return { projects, scored: per.length, totals: { ...totals, fixes: totals.missed + totals.extra, renamed: per.flatMap((r) => r.renamed) }, per };
}

function text(r) {
  const t = r.totals, ms = (xs) => (xs.length ? xs.map((x) => (x > 0 ? '+' : '') + x).join(' ') : '-');
  return [
    `projects read ${r.projects}, scored ${r.scored} (described shots and actions)`,
    `his actions ${t.actions} (${t.edges} edges); Describe would lay ${t.sections} sections`,
    `edges to fix by hand ${t.fixes}: his edges with no Describe edge within ${TOL_MS} ms ${t.missed}, Describe edges with none of his ${t.extra}`,
    `Describe's marks still there ${t.auto}: untouched ${t.untouched}, edges moved ${t.moved}, renamed ${t.renamed.length}${t.renamed.length ? ' (' + t.renamed.join(', ') + ')' : ''}`,
    ...r.per.map((p, i) => `  ${i + 1}. actions ${p.actions}, sections ${p.sections}, missed ${p.missed}, extra ${p.extra}; edge moves ms ${ms(p.dt)}`),
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.includes('--json'), paths = args.filter((a) => a !== '--json');
  const r = report(paths.length ? paths : recent());
  console.log(json ? JSON.stringify(r, null, 1) : text(r));
}
