// plays-check.mjs -- what a folder of project copies plays, byte for byte, before and after a change (docs/superpowers/specs/
// 2026-12-22-what-plays-here-design.md). Opens every <name>.pawproj (+ its .pawruns) in the real stores with no window and no video,
// in memory: the folder is only read. Use copies, never the live projects; commit nothing it writes.
//   node dev/plays-check.mjs <folder> --out before.json
//   node dev/plays-check.mjs <folder> --compare before.json     exit 1 and every stretch that differs, per project and axis
//   --only a,b   these projects only
// It also checks the list the display reads against the composer: the segments of every shot lie end to end over the shot, and
// the ones that say a run plays are the live run spans, no more and no fewer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; };
const out = opt('--out'), cmp = opt('--compare'), only = opt('--only')?.split(','), dir = args[0];
if (!dir || (!out && !cmp)) { console.error('usage: node dev/plays-check.mjs <folder of project copies> --out <file> | --compare <file> [--only a,b]'); process.exit(2); }
const names = fs.readdirSync(dir).filter((f) => f.endsWith('.pawproj')).map((f) => f.slice(0, -8)).filter((n) => !only || only.includes(n));

const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const [M, P, T, F] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/lib/finish.js'].map((p) => server.ssrLoadModule(p)));

async function open(name) {
  const be = M.mockBackend(), proj = `C:/p/${name}.pawproj`, mem = new Map();
  be.files.set(proj, fs.readFileSync(path.join(dir, name + '.pawproj'), 'utf8'));
  const runs = path.join(dir, name + '.pawruns');
  if (fs.existsSync(runs)) be.files.set(proj.replace(/pawproj$/, 'pawruns'), new Uint8Array(fs.readFileSync(runs)));
  const video = JSON.parse(be.files.get(proj)).media?.path;
  if (video) be.files.set(video, 'v');
  const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => false;
  app.project = P.createProject(app);
  const tr = T.trackingFor(app);
  if (!(await app.project.openProject(proj))) throw new Error(`${name} did not open`);
  await tr.runsLoad;
  for (let k = 0; k < 3; k++) { tr.syncFills(); await new Promise((r) => setTimeout(r, 50)); }
  return { app, tr };
}
/** The segments against the live spans. -> what is wrong, in words. */
function segmentFaults(app, tr) {
  const bad = [];
  for (const axis of new Set(['stroke', ...Object.keys(app.doc.axes)])) {
    const list = tr.segmentsOn(axis), says = list.flat().filter((x) => x.by === 'run').map((x) => [x.t0, x.t1, x.g.id]);
    const plays = tr.liveSpansOn(axis).filter((x) => x.kind === 'run').map((x) => [x.t0, x.t1, x.id]);
    if ((axis === 'stroke' || axis in app.doc.axes) && JSON.stringify(says) !== JSON.stringify(plays)) bad.push(`${axis}: the segments and the live run spans differ`);
    list.forEach((segs, i) => {
      const s = tr.scenes[i];
      if (!s) return;
      let at = Math.round(s.start_ms);
      for (const x of segs) { if (x.t0 !== at) bad.push(`${axis}, shot ${i + 1}: a hole or an overlap at ${at}`); at = x.t1; }
      if (at !== Math.round(s.end_ms)) bad.push(`${axis}, shot ${i + 1}: the segments end at ${at}`);
    });
  }
  return bad;
}
const posAt = (s, t) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].at <= t) lo = m + 1; else hi = m; } const a = s[lo - 1], b = s[lo]; return !a ? b?.pos ?? 0 : !b ? a.pos : a.pos + ((b.pos - a.pos) * (t - a.at)) / (b.at - a.at); };
/** Where two scripts differ by more than half a position: [[t0, t1, the most]]. */
function stretches(a, b) {
  const end = Math.max(a.at(-1)?.at ?? 0, b.at(-1)?.at ?? 0), list = [];
  let on = null, most = 0;
  for (let t = 0; t <= end + 20; t += 20) {
    const d = t > end ? 0 : Math.abs(posAt(a, t) - posAt(b, t));
    if (d > 0.5) { on ??= t; most = Math.max(most, d); } else if (on != null) { list.push([on, t, Math.round(most)]); on = null; most = 0; }
  }
  return list;
}

const was = cmp ? JSON.parse(fs.readFileSync(cmp, 'utf8')) : {}, now = {};
let bad = 0;
for (const n of names) {
  const { app, tr } = await open(n), final = F.finalAxes(app);
  const live = Object.fromEntries([...tr.liveAll].map(([a, x]) => [a, (x?.spans || []).map((s) => [s.t0, s.t1, s.kind, s.id || s.name])]));
  now[n] = { final, live };
  const said = tr.segmentsOn ? segmentFaults(app, tr) : [];
  if (cmp) {
    const w = was[n];
    if (!w) said.push('not in the file to compare with');
    else for (const a of new Set([...Object.keys(w.final), ...Object.keys(final)])) {
      if (JSON.stringify(w.final[a] || []) !== JSON.stringify(final[a] || [])) said.push(`${a} plays differently: ${JSON.stringify(stretches(w.final[a] || [], final[a] || []))} ([from, to, the most] in ms and pos)`);
      if (JSON.stringify(w.live[a] || []) !== JSON.stringify(live[a] || [])) said.push(`${a}: the live spans differ`);
    }
  }
  if (said.length) bad++;
  console.log(`${n}: ${said.length ? said.join('\n  ') : cmp ? 'identical' : `${final.stroke?.length ?? 0} stroke points`}`);
}
if (out) fs.writeFileSync(out, JSON.stringify(now));
await server.close();
console.log(`${names.length} projects${cmp ? `, ${names.length - bad} identical` : ''}`);
process.exit(bad ? 1 : 0);
