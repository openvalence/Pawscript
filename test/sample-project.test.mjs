// paw-ys3x: the sample project. The clip is the one dev/sample/make-clips.mjs made (its hash in truth.json), the published
// script follows the clip's TRUE stroke (an end-to-end check of tracking + fusion + bake / anchor / modifier / publish on a
// fixed input), nothing in it names this machine, it opens with its video found beside it, and Help › Open the sample
// project copies it once and opens the copy on the Track tab.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { score, turnsOf, quick, posAt } from '../dev/sample/score.mjs';
import * as scene from '../dev/sample/make-clips.mjs';
import { privacyIssues } from '../src/app/pack.js';
import { CURRENT_VERSION } from '../src/lib/io/project.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const S = join(root, 'sample'), NAME = 'Pawscript sample';
const truth = JSON.parse(readFileSync(join(root, 'dev/sample/truth.json'), 'utf8'));
const list = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? list(join(d, n)) : [join(d, n)]));
const files = list(S);
const proj = JSON.parse(readFileSync(join(S, NAME + '.pawproj'), 'utf8'));
const pub = JSON.parse(readFileSync(join(S, NAME + '.funscript'), 'utf8'));
const fx = proj.modifiers, ms = (f) => Math.round(f * 1000 / truth.fps);
const sha256 = (s) => createHash('sha256').update(s).digest('hex');   // the shell's hash (the mock's own is another)

test('the clip is the generated one (truth.json hash), small; the whole sample is well under 20 MB', () => {
  const v = readFileSync(join(S, NAME + '.mp4'));
  assert.equal(createHash('sha256').update(v).digest('hex'), truth.sha256, 'regenerate with dev/sample/make-clips.mjs, then rebuild the project');
  assert.ok(v.length < 8e6, `${v.length} bytes`);
  const total = files.reduce((s, f) => s + statSync(f).size, 0);
  assert.ok(total < 20e6, `${total} bytes`);
  assert.equal(truth.frames, 1380); assert.deepEqual(truth.cuts, [395, 813]);
  // one source: the picture's own schedule is the truth, and the parts are painted where the picture has them
  assert.deepEqual(truth.turns, scene.TURNS.map(([t, p]) => [Math.round(t * 1000), p]), 'node dev/sample/make-clips.mjs sample --truth');
  for (const s of truth.seeds) assert.deepEqual(s.groups, scene.seedStrokes(s.frame));
});

test('the published v1 follows the true stroke: turns within a few frames, depth within tolerance', () => {
  assert.equal(pub.metadata?.pawscript?.publish?.version, 1);
  const pts = pub.actions.map((a) => [a.at, a.pos]);
  const all = score(truth, pts), rest = score(truth, pts, { skip: fx.map((e) => [e.t0, e.t1]) });
  console.log('sample vs truth (whole clip):', JSON.stringify(all));
  console.log('sample vs truth (outside the modifiers):', JSON.stringify(rest));
  assert.ok(rest.matched >= 0.9 * rest.turns, `${rest.matched} of ${rest.turns} turns found`);   // one of the two small tugs before the lift (5 deep) is not found
  assert.ok(rest.frames.median <= 0.6, `median turn error ${rest.frames.median} frames`);
  assert.ok(rest.pos.mae <= 6 && all.pos.mae <= 7, `mean position error ${rest.pos.mae}, whole clip ${all.pos.mae}`);
  // what each passage looks like: the small strokes stay high, the full ones go deep, the rod rests outside, the sleeve rocks deep, rest
  const in_ = (a, b) => { const v = []; for (let f = a; f < b; f++) v.push(posAt(pts, f * 1000 / truth.fps)); return [Math.min(...v), Math.max(...v)]; };
  assert.ok(in_(12, 150)[0] >= 60 && in_(160, 395)[0] <= 12, 'small strokes, then full ones');
  assert.ok(in_(606, 652)[0] >= 90 && in_(1070, 1240)[1] <= 35 && in_(1340, 1379)[0] >= 85, 'the pause, the rocking, the rest');
});

// paw-5uyg: an older format opens with a "migrated" toast on the person's first look; re-save it through the app (open + write)
test('the sample project is at the current project format', () => {
  assert.equal(proj.format, 'pawproj');
  assert.equal(proj.version, CURRENT_VERSION, 'rebuild it with dev/sample/build-project.mjs');
  assert.equal('chapters' in proj, false, 'no chapters: a file that has them is converted on open, with a message');
});

test('score: a perfect script scores zero, a shifted one by its shift, a missing turn counts', () => {
  const pts = truth.turns.map(([t, p]) => [t, p]);
  const s = score(truth, pts);
  assert.equal(s.matched, s.turns); assert.equal(s.frames.median, 0); assert.ok(s.pos.mae < 6, 'cosine vs linear between turns');
  const late = score(truth, pts.map(([t, p]) => [t + 100, p]));
  assert.equal(late.signedFrames, 3);
  assert.equal(score(truth, pts.filter((_, i) => i !== 5)).matched < s.turns, true);
  assert.equal(turnsOf([[0, 0], [1, 50], [2, 50], [3, 0]]).length, 1);
});

test('nothing in the sample names this machine: relative media paths, no drive / user paths in any file', () => {
  assert.equal(proj.media.path, NAME + '.mp4');
  assert.equal(proj.media.relativePath, NAME + '.mp4');
  // the runs file is binary (random bytes can look like 'x:/'): its JSON records must not name a user folder or the build's
  const runs = readFileSync(join(S, NAME + '.pawruns')).toString('latin1');
  assert.doesNotMatch(runs, /Users[\\/]|PawscriptSample|AppData/i);
  for (const f of files.filter((f) => !/\.(mp4|pawruns)$/.test(f))) {
    const text = readFileSync(f).toString('latin1');
    assert.deepEqual(privacyIssues(text, {}), [], f);
    assert.doesNotMatch(text, /(?<![A-Za-z])[A-Za-z]:[\\/]|PawscriptSample|\\\\\\\\[A-Za-z]/, f);
  }
  assert.equal(files.some((f) => /undo\.json$|\.bak$/.test(f)), false, 'no undo stack or backups');
});

test('the project has the whole workflow: three shots with named parts, a run with its range, a baked shot, an anchor, actions, modifiers, a commit and v1', () => {
  const shots = proj.shots;   // pawproj v5 (Task 2.4: no scenes / acts / plan keys)
  assert.equal(shots.length, 3);
  assert.equal(['scenes', 'acts', 'plan', 'shotKinds'].some((k) => k in proj), false, 'the pure v5 shape');
  assert.equal(proj.taxonomy, 3);
  for (const s of shots) assert.deepEqual((s.groups || []).map((g) => g.name).sort(), ['c1_torso', 'c2_penis']);
  assert.ok(shots.every((s) => s.groups.find((g) => g.name === 'c2_penis').shaft === true), 'SAM measures the rod in every shot');
  assert.ok(proj.runRanges?.length >= 1, 'run ranges');
  assert.ok(shots.some((s) => s.anchors?.some((a) => a.pos === 0)), 'an anchor fully in');
  const marks = proj.marks.list, of = (k) => fx.filter((e) => e.kind === k), near = (a, f) => Math.abs(a - ms(f)) <= 1;
  assert.deepEqual(marks.filter((m) => m.kind === 'base').map((m) => m.path?.act ?? m.tag), ['teasing', 'OT1', 'idle', 'OT1', 'idle'], 'an action on every moment');
  // it stands in every public picture: the plain act only (Penetration, other part), no moment
  assert.ok(marks.every((m) => !['orgasm', 'tie', 'untie', 'spurt', 'knotting', 'winking', 'wink'].includes(m.tag)));
  assert.deepEqual(marks.filter((m) => m.kind === 'mod').map((m) => m.tag).sort(), ['humanize', 'pullout', 'shape', 'tremolo', 'wiggle']);
  for (const k of ['shape', 'humanize', 'pullout', 'wriggle', 'tremolo']) assert.equal(of(k).length, 1, k);
  assert.ok(near(of('pullout')[0].t0, truth.marks.pullout[0]) && near(of('pullout')[0].t1, truth.marks.pullout[1]), 'the Pull out on the clip\'s own');
  assert.ok(proj.axes.stroke.length > 10, 'shot 1 baked into the points');
  assert.equal(proj.finish?.autorange, true, 'Autorange on');
  assert.ok(shots.every((s) => s.derives?.run1?.fuse?.depth === 'shaft'), 'the depth from the part of the rod SAM sees');
  assert.equal(shots[2].derives.run1.source, 'who_c1_proj', "shot 3 plays the sleeve's own motion");
  const idx = JSON.parse(readFileSync(join(S, NAME + '.pawhistory', 'index.json'), 'utf8')).checkpoints;
  assert.ok(idx.some((c) => c.kind === 'commit' && c.note), 'a commit with a note');
  assert.ok(idx.some((c) => c.kind === 'publish' && c.version === 1), 'published v1');
  for (const c of idx) assert.ok(files.some((f) => f.endsWith(c.id + '.pawproj')), c.id);
  assert.equal(readFileSync(join(S, NAME + '.pawruns')).subarray(0, 8).toString('latin1'), 'PAWRUNS1');
});

let server, M, P, T, SM, RV, FIN;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, P, T, SM, RV, FIN] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/onboard/sample.js', '/src/features/review/state.svelte.js', '/src/lib/finish.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

/** A mock app; home = the profile's folder (appPaths), with Videos. */
function appWith(be) {
  be.fileFingerprint = async (p) => quick(be.files.get(p));   // the shell's: the project holds the clip's
  be.appPaths = async () => ({ config_dir: 'C:\\Users\\you\\AppData\\Roaming\\app.pawscript' });
  // the shell reads any file it wrote as text; the mock keeps bytes as bytes
  const wb = be.writeBytes.bind(be);
  be.writeBytes = async (p, b) => (/\.(pawproj|json|funscript)$/.test(p) ? be.writeText(p, new TextDecoder().decode(b)) : wb(p, b));
  const stat = be.stat.bind(be);
  be.stat = async (p) => (p === 'C:\\Users\\you\\Videos' ? { exists: true, is_dir: true } : stat(p));
  const app = M.createMockApp({ backend: be, doc: {}, keys: false });
  const toasts = [];
  app.toast = (m, kind) => toasts.push([kind, m]);
  app.tracking = T.trackingFor(app);
  app.project = P.createProject(app);
  return { app, toasts };
}
const fromDisk = async (url) => readFileSync(join(root, decodeURIComponent(url.replace(/^\/@fs\//, '').replace(/\?.*$/, ''))));

test('Open the sample project: the bundled files are copied to Videos\\Pawscript sample once, the copy opens on the Track tab with its video and run, and with no message but where it was copied', async () => {
  const be = M.mockBackend({ cow: true, hash: sha256 });
  const { app, toasts } = appWith(be);
  const rel = SM.sampleFiles().map((f) => f.rel);
  assert.deepEqual([...rel].sort(), files.filter((f) => !/README\.md$|\.gitattributes$/.test(f)).map((f) => f.slice(S.length + 1).replace(/\\/g, '/')).sort());
  assert.equal(rel.at(-1), NAME + '.pawproj', 'the project is written last');
  assert.equal(await SM.openSample(app, { fetchBytes: fromDisk }), true);
  const dir = 'C:\\Users\\you\\Videos\\Pawscript sample';
  assert.ok(be.files.get(`${dir}\\${NAME}.mp4`) instanceof Uint8Array);
  assert.equal(app.doc.media.path, `${dir}\\${NAME}.mp4`, 'the video beside the copy');
  assert.equal(app.project.path, `${dir}\\${NAME}.pawproj`);
  assert.equal(app.mode, 'track');
  assert.equal(app.doc.shots.length, 3);
  assert.deepEqual(toasts, [['Sample project copied to ' + dir, 'ok']].map(([m, k]) => [k, m]), 'nothing converted, repaired or changed outside Pawscript');
  assert.equal(app.doc.project.converted, undefined, 'the timeline says "Converted on open" from this');
  assert.deepEqual(app.doc.ghosts.filter((g) => g.source?.compare), [], 'no file to compare');
  app.tracking.openVideo(app.doc.media.path);   // the store's media effect, which SSR does not run
  await app.tracking.runsLoad;
  assert.equal(app.tracking.runs.length, 1, 'the run read back from the copied (copy-on-write) runs file');
  assert.ok(app.tracking.runs[0].frames?.t?.length >= 1000, 'with its frames');
  // what it plays is what v1 says, so the status bar reads "v1 published", never "changed since" on a first look
  const [ST, SS, PS] = await Promise.all(['/src/features/timeline/state.svelte.js', '/src/features/tracking/signal-store.js', '/src/features/history/publish-state.js'].map((p) => server.ssrLoadModule(p)));
  ST.bindApp(app); SS.rederive(app.tracking);   // the lanes' mount and the store's effect, which SSR does not run
  const v1 = JSON.parse(readFileSync(join(S, NAME + '.funscript'), 'utf8')).actions.map((a) => [a.at, a.pos]);
  assert.deepEqual(FIN.finalAxes(app).stroke.map((p) => [Math.round(p.at), Math.round(p.pos)]), v1);
  assert.equal(PS.publishState(app).text, 'v1 published');
  // Review has nothing to warn of, and nothing plays past the speed ceiling
  const R = RV.getReview(app); R.recompute();
  assert.deepEqual(R.problems.filter((p) => p.severity !== 'info').map((p) => [p.kind, p.t0, p.t1]), []);
  const plays = FIN.finalAxes(app).stroke;
  assert.ok(plays.length > 100);
  for (let i = 1; i < plays.length; i++) { const [a, b] = [plays[i - 1], plays[i]], v = Math.abs(b.pos - a.pos) * 1000 / (b.at - a.at); assert.ok(v <= FIN.CEILING.maxSpeed + 1, `${Math.round(v)}/s at ${a.at}`); }
  // the copy is the app's own: its first write keeps no "changed outside Pawscript" backup
  app.edit('Move point', 'stroke', app.doc.axes.stroke.map((p, i) => (i === 3 ? { ...p, pos: Math.max(0, p.pos - 5) } : p)));
  app.history.markDirty();
  await app.project.flush();
  assert.deepEqual([...be.files.keys()].filter((p) => p.endsWith('.bak')), []);
  assert.match(toasts.at(-1)[1], /Sample project copied to C:\\Users\\you\\Videos\\Pawscript sample/);
  // a second time: the copy (and what was done in it) is opened as it is, nothing is copied over it
  be.files.set(`${dir}\\${NAME}.funscript`, 'mine');
  const again = appWith(be);
  assert.equal(await SM.openSample(again.app, { fetchBytes: () => { throw new Error('copied again'); } }), true);
  assert.equal(be.files.get(`${dir}\\${NAME}.funscript`), 'mine');
  assert.match(again.toasts.at(-1)[1], /Opened your copy/);
});
