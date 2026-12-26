// Pack project (paw-2k9s): the manifest, relative paths, the privacy scan of what is packed, entry-name refusal, and
// File > Pack project end to end against the mock backend (the shell's writer and its hashes: src-tauri/src/pack.rs tests).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildManifest, packNames, relName, scrubPaths, privacyIssues, userOf, safeEntryName, checkPackManifest, unpackDir,
  runsManifestText, fmtBytes, isPackPath } from '../src/app/pack.js';

test('names inside the pack follow the video; a document without one follows the project', () => {
  assert.deepEqual(packNames({ video: 'W:\\Videos\\My Clip.final.mp4', project: 'W:\\Videos\\x.pawproj' }),
    { base: 'My Clip.final.mp4', video: 'My Clip.final.mp4', project: 'My Clip.final.pawproj', runs: 'My Clip.final.pawruns', bean: 'My Clip.final.bean', pack: 'My Clip.final.paw' });
  assert.deepEqual(packNames({ project: 'C:/p/show.pawproj' }), { base: 'show.pawproj', video: null, project: 'show.pawproj', runs: 'show.pawruns', bean: 'show.bean', pack: 'show.paw' });
  assert.ok(isPackPath('C:/a/b.PAWPACK') && isPackPath('C:/a/b.paw') && !isPackPath('b.pawproj') && !isPackPath('b.paw.json'));
});

test('the manifest: format, version, app, the video facts, the project name; no path, no files (the shell adds them)', () => {
  const names = packNames({ video: 'C:\\Users\\Ann\\Videos\\clip.mp4' });
  const m = buildManifest({ now: new Date('2026-11-18T10:00:00Z'), commit: 'abc123', names, media: { path: 'C:\\Users\\Ann\\Videos\\clip.mp4', durationMs: 61000, fps: 29.97, width: 1920, height: 1080, size: 123456 } });
  assert.equal(m.format, 'paw');
  assert.equal(m.version, '2.1');
  assert.equal(m.title, undefined, 'no details title: none');
  assert.equal(m.created, '2026-11-18T10:00:00.000Z');
  assert.equal(m.app.name, 'Pawscript');
  assert.equal(m.app.commit, 'abc123');
  assert.deepEqual(m.video, { name: 'clip.mp4', durationMs: 61000, fps: 29.97, width: 1920, height: 1080, size: 123456 });
  assert.equal(m.project, 'clip.pawproj');
  assert.equal(m.files, undefined);
  assert.deepEqual(privacyIssues(JSON.stringify(m), { user: 'Ann' }), []);
  const file = (name, role) => ({ name, role, size: 1, sha256: 'a'.repeat(64) });
  assert.doesNotThrow(() => checkPackManifest({ ...m, files: [file('clip.mp4', 'video'), file('clip.bean', 'bean'), file('clip.funscript', 'script')] }));
  assert.throws(() => checkPackManifest({ ...m, files: [file('clip.mp4', 'video'), file('clip.funscript', 'script')] }), /breaks the .paw rules .files: no bean./);
});

test('the manifest carries the project title (2.1), cut to 128 characters, none with a URL; it reads back', () => {
  const names = packNames({ video: 'C:/v/clip.mp4' }), file = (name, role) => ({ name, role, size: 1, sha256: 'a'.repeat(64) });
  const m = buildManifest({ names, title: '  Night Shift ' });
  assert.equal(m.title, 'Night Shift');
  assert.deepEqual(Object.keys(m).slice(0, 3), ['format', 'version', 'title']);
  assert.equal(checkPackManifest({ ...m, files: [file('clip.mp4', 'video'), file('clip.bean', 'bean'), file('clip.funscript', 'script')] }).title, 'Night Shift');
  assert.equal([...buildManifest({ names, title: '🦊'.repeat(200) }).title].length, 128);
  assert.equal(buildManifest({ names, title: 'see https://x.y' }).title, undefined);
  assert.equal(buildManifest({ names, title: '   ' }).title, undefined);
});

test('absolute paths become relative to the project / video folder, else just the file name; unchanged parts stay the same objects', () => {
  const roots = ['C:\\Users\\Ann\\Videos', 'D:/proj'];
  assert.equal(relName('C:\\Users\\Ann\\Videos\\clip.mp4', roots), 'clip.mp4');
  assert.equal(relName('c:/users/ann/videos/sub/clip.roll.funscript', roots), 'sub/clip.roll.funscript');
  assert.equal(relName('E:\\elsewhere\\ref.funscript', roots), 'ref.funscript');
  assert.equal(relName('D:\\İzle\\sub\\clip.mp4', ['D:\\İzle\\']), 'sub/clip.mp4', 'a Turkish İ grows in lower case');
  assert.equal(scrubPaths("no C:\\Users\\Ann Lee\\m.pt, no C:\\Users\\O'Neil\\n.pt"), 'no m.pt, no n.pt', 'a user name with a space or an apostrophe goes whole');
  const keep = { a: [1, 2], b: { c: 'plain text, 12:30, https://example.com/x' } };
  const v = { keep, ghost: { source: { kind: 'reference', path: '\\\\nas\\share\\Ann\\ref.funscript' } }, note: 'loaded C:\\Users\\Ann\\models\\m.pt (512 MB)', f: new Float64Array([1, 2]), m: new Map([['k', 'C:/x']]) };
  const s = scrubPaths(v, roots);
  assert.equal(s.keep, keep);
  assert.equal(s.ghost.source.path, 'ref.funscript');
  assert.equal(s.note, 'loaded m.pt (512 MB)');
  assert.equal(s.f, v.f);
  assert.equal(v.ghost.source.path, '\\\\nas\\share\\Ann\\ref.funscript', 'the input is not changed');
  assert.equal(scrubPaths(keep, roots), keep);
  // skipped keys (a run's frame data) are left alone
  const run = { frames: { p: 'C:/x' }, params: { video: 'D:/proj/clip.mp4' } };
  const r = scrubPaths(run, roots, new Set(['frames']));
  assert.equal(r.frames, run.frames);
  assert.equal(r.params.video, 'clip.mp4');
});

test('the privacy scan: absolute paths and the user folder, not ordinary text', () => {
  assert.equal(userOf('C:\\Users\\Ann\\AppData\\Local\\app.pawscript'), 'Ann');
  assert.equal(userOf('/home/ann/.local/share'), 'ann');
  for (const bad of [JSON.stringify({ p: 'C:\\Users\\Ann\\x.mp4' }), JSON.stringify({ p: 'W:/Videos/x.mp4' }), JSON.stringify({ p: '\\\\nas\\share\\x' })]) assert.notDeepEqual(privacyIssues(bad, { user: 'Ann' }), [], bad);
  assert.deepEqual(privacyIssues('{"x":"see /home/ann/clip"}', { user: 'ann' }), ['the user folder']);
  for (const note of ['Durée:\n12 min', 'Größe:"L"', 'Part B:\nagain']) assert.deepEqual(privacyIssues(JSON.stringify({ note })), [], `no path: ${note}`);
  for (const ok of ['{"creator":"Ann the scripter","t":"12:30","u":"https://x.org/a"}', '{"metadata":{"creator":"AnnTM"}}']) assert.deepEqual(privacyIssues(ok, { user: 'Ann' }), [], ok);
});

test('entry names that leave their folder, name a drive or a device, are refused; a newer major format is refused plainly', () => {
  for (const ok of ['clip.mp4', 'sub/clip.funscript', '夏.pawproj']) assert.ok(safeEntryName(ok), ok);
  for (const bad of ['', '../x', 'a/../../x', '/etc/x', 'C:/x', 'a\\b', 'a//b', './x', 'con.txt', 'COM1', 'x.', 'a?b']) assert.ok(!safeEntryName(bad), bad);
  const ok = { format: 'pawpack', version: '1.3', files: [{ name: 'a.mp4', sha256: 'f'.repeat(64) }] };
  assert.equal(checkPackManifest(ok), ok);
  assert.throws(() => checkPackManifest({ ...ok, version: '2.0' }), /newer Pawscript \(pack format 2\.0\), update Pawscript/);
  assert.throws(() => checkPackManifest({ ...ok, files: [{ name: '../../evil.exe', sha256: 'f'.repeat(64) }] }), /outside its folder/);
  assert.throws(() => checkPackManifest({ ...ok, files: [{ name: 'a.mp4' }] }), /no checksum/);
  assert.throws(() => checkPackManifest({ format: 'zip', version: '1.0' }), /not a Pawscript pack/);
  assert.throws(() => checkPackManifest({ ...ok, format: 'paw', version: '3.0' }), /newer Pawscript .pack format 3.0./);
});

test('it unpacks beside the pack, into a folder named after it, never into one that is there', () => {
  const taken = new Set(['C:/a/clip', 'C:/a/clip (2)']);
  assert.equal(unpackDir('C:/a/clip.pawpack', (d) => taken.has(d)), 'C:/a/clip (3)');
  assert.equal(unpackDir('C:\\a\\clip.pawpack'), 'C:\\a\\clip');
  assert.equal(unpackDir('C:\\a\\so close....paw'), 'C:\\a\\so close', 'Windows drops the dots at the end of a folder name');
  assert.equal(fmtBytes(3.2 * 2 ** 30), '3.2 GB');
  assert.equal(fmtBytes(540 * 2 ** 20), '540 MB');
});

// ---------- File > Pack project against the mock backend ----------
const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, PK, T, PW;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  PK = await server.ssrLoadModule('/src/app/pack.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  PW = await server.ssrLoadModule('/src/lib/paw/vendor/paw.js');
});
after(() => server?.close());

test('Pack project: the video by path, scripts / project / runs with no absolute path and no user folder; the manifest says what is inside', async () => {
  const be = M.mockBackend();
  const doc = M.sampleDoc({ minutes: 1 });
  doc.media = { ...doc.media, path: 'C:/Users/Ann/Videos/sample.mp4' };
  doc.ghosts = [...doc.ghosts, { id: 'ref2', name: 'other', color: '#fff', visible: true, script: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }], source: { kind: 'reference', path: 'E:\\Users\\Ann\\Scripts\\other.funscript' } }];
  const app = M.createMockApp({ backend: be, doc, keys: false });
  app.toast = (msg, kind) => { (app.toasts ??= []).push({ msg, kind }); };
  app.project = P.createProject(app);
  app.doc.project = { path: 'C:/Users/Ann/Videos/sample.pawproj', extra: { notes: { last: 'C:\\Users\\Ann\\Desktop\\todo.txt' } } };
  be.appPaths = async () => ({ data_dir: 'C:\\Users\\Ann\\AppData\\Local\\app.pawscript', cache_dir: 'C:\\Users\\Ann\\AppData\\Local\\app.pawscript\\cache' });
  be.files.set('C:\\Users\\Ann\\AppData\\Local\\app.pawscript\\fixes.jsonl', JSON.stringify({ kind: 'card.autofill', key: 'i0123', field: 'body' }) + '\n');   // the local fix log: never packed
  const t = T.trackingFor(app);
  const pts = { at: Float64Array.from([0, 500, 1000]), pos: Float64Array.from([0, 100, 0]) };
  t.runs = [{ id: 'run1', n: 1, tracker: 'cotracker_points', name: 'run 1', color: '#f00', visible: true, ref: false, params: { cache: 'C:\\Users\\Ann\\pawscript\\trackers\\.cache' },
    range: { start: 0, end: 1000 }, roi: null, samples: null, points: pts, points0: pts, scenes: [], flips: [], channels: {}, channel: 'primary', confidence: null, events: [],
    notes: [{ code: 'info', message: 'checkpoint C:\\Users\\Ann\\pawscript\\trackers\\.cache\\ck.pth loaded' }], frames: null }];
  let call = null;
  be.packWrite = (dest, manifest, entries) => { call = { dest, manifest, entries, runs: entries.find((e) => e.role === 'runs') && be.files.get(entries.find((e) => e.role === 'runs').path) }; return { promise: Promise.resolve({ path: dest, size: 4242 }), cancel() {} }; };
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts));
  assert.equal(call.dest, 'C:/Users/Ann/Videos/sample.paw');
  const byRole = (r) => call.entries.filter((e) => e.role === r);
  assert.deepEqual(byRole('video'), [{ name: 'sample.mp4', role: 'video', path: 'C:/Users/Ann/Videos/sample.mp4' }]);
  assert.deepEqual(byRole('script').map((e) => e.name), ['sample.funscript', 'sample.roll.funscript']);
  // paw-qno0.2: the bean right after the video, the project's paw document with the video's fingerprint; the list passes the .paw rules
  assert.deepEqual(call.entries.slice(0, 2).map((e) => e.role), ['video', 'bean']);
  const bean = PW.parseBean(byRole('bean')[0].text);
  assert.equal(byRole('bean')[0].name, 'sample.bean');
  assert.deepEqual(bean.documents.map((d) => d.apply), ['replace']);
  assert.equal(bean.fingerprint.durationMs, app.doc.media.durationMs);
  assert.ok(Array.isArray(bean.fingerprint.fps) && !bean.fingerprint.sha256);
  assert.deepEqual(PW.bake(bean.documents[0].paw).funscripts.stroke.actions.map((a) => a.at), JSON.parse(byRole('script')[0].text).actions.map((a) => a.at), 'the bean plays the packed script');
  assert.doesNotThrow(() => PW.checkPackFiles(call.entries, { listed: false }));
  assert.equal(JSON.parse(byRole('script')[0].text).metadata.pawscript.project, 'sample.pawproj');
  const proj = JSON.parse(byRole('project')[0].text);
  assert.equal(proj.media.path, 'sample.mp4');
  assert.equal(proj.media.relativePath, 'sample.mp4');
  assert.equal(proj.ghosts.find((g) => g.id === 'ref2').source.path, 'other.funscript');
  assert.equal(proj.notes.last, 'todo.txt');
  assert.ok(call.runs, 'the runs are staged for the shell');
  assert.ok(call.entries.every((e) => !/fixes\.jsonl|usage-|feedback\.jsonl/.test(`${e.name} ${e.path || ''}`) && !/card\.autofill|card\.swap/.test(e.text || '')), 'the local fix log (card records) is never part of a pack');
  const runsText = PK.runsManifestText(call.runs);
  assert.match(runsText, /checkpoint ck\.pth loaded/);
  for (const text of [JSON.stringify(call.manifest), ...call.entries.filter((e) => e.text).map((e) => e.text), runsText]) {
    assert.deepEqual(PK.privacyIssues(text, { user: 'Ann' }), []);
    assert.ok(!/Ann[\\/]|Users/.test(text), text.slice(0, 200));
  }
  assert.equal(call.manifest.video.name, 'sample.mp4');
  assert.equal(be.files.has(call.entries.find((e) => e.role === 'runs').path), false, 'the staged runs are removed afterwards');
  assert.match(app.toasts.at(-1).msg, /^Packed sample\.paw \(4\.1 KB\)/);
  assert.equal(app.project.busy, '');
});

test('Pack project without the shell command: says it needs an app restart / update, writes nothing', async () => {
  const be = M.mockBackend(), app = M.createMockApp({ backend: be, doc: M.sampleDoc({ minutes: 1 }), keys: false });
  const toasts = [];
  app.toast = (msg) => toasts.push(msg);
  app.project = P.createProject(app);
  assert.equal(await PK.packProject(app), false);
  assert.match(toasts[0], /app restart \/ update/);
});

// ---------- beans (paw-qno0.2) ----------
const beanApp = () => {
  const be = M.mockBackend(), doc = M.sampleDoc({ minutes: 1 });
  const app = M.createMockApp({ backend: be, doc, keys: false });
  app.toast = (msg, kind) => { (app.toasts ??= []).push({ msg, kind }); };
  app.project = P.createProject(app);
  return { app, be };
};

test('Export bean: <video>.bean, the paw document with the video fingerprint; it matches its own video', async () => {
  const { app, be } = beanApp();
  assert.equal(await app.project.exportBean(), true, JSON.stringify(app.toasts));
  const path = [...be.files.keys()].find((p) => p.endsWith('.bean'));
  assert.equal(path, 'C:/videos/sample.bean');
  const bean = PW.parseBean(be.files.get(path)), fp = bean.fingerprint;
  assert.deepEqual(Object.keys(fp), ['durationMs', 'fps', 'shots']);
  assert.equal(fp.shots.h[0][0], PW.BLANK_HASH, 'the mock decodes flat gray frames');
  assert.equal(bean.tool, 'Pawscript');
  assert.ok(!/sample\.mp4|videos/.test(be.files.get(path)), 'no file name or path in a bean');
  assert.deepEqual(PW.matchBean(bean, fp), { match: 'coarse', confidence: 0.5, offsetMs: 0, scale: 1, coverage: 1, gaps: [] });
});

test('Bean shots: Export bean and Pack carry the video\'s shots and the title stays in the manifest; Link beans takes a trimmed copy\'s bean as a perceptual match', async () => {
  const { app, be } = beanApp();
  const dur = Math.round(app.doc.media.durationMs), cuts = [0, 7000, 15000, 26000, 31000, 44000, 52000];
  app.doc.shots = cuts.map((t, i) => ({ start_ms: t, end_ms: cuts[i + 1] ?? dur }));
  app.doc.project = { ...(app.doc.project || {}), extra: { ...(app.doc.project?.extra || {}), details: { title: 'Night Shift' } } };
  // each shot its own picture: gray noise seeded by the shot
  const W = 64, H = 36, pic = (k) => { let x = k * 7919 + 1; return Buffer.from(Array.from({ length: W * H }, () => (x = (x * 1103515245 + 12345) % 2147483648) >> 23)); };
  const asked = [];
  be.sidecar = async (req) => { asked.push(req); return { result: { w: W, h: H, gray: Buffer.concat(req.times.map((t) => pic(cuts.findLastIndex((c) => c <= t)))).toString('base64') } }; };
  assert.equal(await app.project.exportBean(), true, JSON.stringify(app.toasts));
  assert.ok(!/shot hashes/.test(app.toasts.at(-1).msg), app.toasts.at(-1).msg);
  const bean = PW.parseBean(be.files.get('C:/videos/sample.bean')), sh = bean.fingerprint.shots;
  assert.deepEqual(sh.cuts, cuts);
  assert.equal(sh.h.length, cuts.length);
  assert.ok(sh.h.every((x, i) => x.length === 3 && new Set(x).size === 1 && x[0] === sh.h[i][0] && (!i || x[0] !== sh.h[i - 1][0])), 'one picture a shot');
  assert.deepEqual(asked.map((r) => r.cmd), ['gray_frames']);
  assert.ok(!/Night Shift/.test(be.files.get('C:/videos/sample.bean')), 'no title in a bean');
  // Pack: the title in the manifest, never in a bean; the beans carry the shots
  let call = null;
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  be.packWrite = (dest, manifest, entries) => { call = { manifest, entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  assert.equal(call.manifest.title, 'Night Shift');
  assert.equal(call.manifest.version, '2.1');
  for (const b of call.entries.filter((e) => e.role === 'bean')) {
    assert.ok(!/Night Shift/.test(b.text), b.name);
    assert.deepEqual(PW.parseBean(b.text).fingerprint.shots.cuts, cuts, b.name);
  }
  // a bean made for a copy with the first 7 s cut off: no coarse match (other length), a perceptual one
  const trimmed = { durationMs: dur - 7000, fps: bean.fingerprint.fps, shots: { hash: 'dct64', cuts: cuts.slice(1).map((t) => t - 7000), h: sh.h.slice(1) } };
  be.files.set('D:/beans/trim.bean', PW.writeBean({ fingerprint: trimmed, documents: [{ apply: 'add', paw: { format: 'paw', version: 1, channels: { roll: [[0, 500], [1000, 700]] } } }] }));
  be.openDialog = async () => ['D:/beans/trim.bean'];
  assert.equal(await app.project.linkBeans(), 1, app.toasts.at(-1).msg);
  assert.match(app.toasts.at(-1).msg, /trim\.bean: perceptual match, \d+% sure/);
  assert.equal(app.doc.project.extra.beans[0].match, 'perceptual');
});

test('Bean shots: with no video decode the bean goes out without them and the toast says so, the export still goes out', async () => {
  const { app, be } = beanApp();
  be.sidecar = async (r) => ({ result: null, error: `no sidecar in the mock (${r.cmd})`, canceled: false });
  assert.equal(await app.project.exportBean(), true);
  assert.match(app.toasts.at(-1).msg, /^Exported sample\.bean/);
  assert.match(app.toasts.at(-1).msg, /The bean has no shot hashes \(no sidecar in the mock/);
  assert.equal(PW.parseBean(be.files.get('C:/videos/sample.bean')).fingerprint.shots, undefined);
});

test('Link beans: matching beans are listed in the project and packed; others are refused with the reason', async () => {
  const { app, be } = beanApp();
  const m = app.doc.media, fps = PW.fpsRational(m.fps);
  const doc = { format: 'paw', version: 1, channels: { roll: [[0, 500], [1000, 700]] } };
  const mk = (fingerprint) => PW.writeBean({ fingerprint, documents: [{ apply: 'add', paw: doc }] });
  be.files.set('D:/beans/roll.bean', mk({ durationMs: m.durationMs + 40, fps }));
  be.files.set('D:/beans/other.bean', mk({ durationMs: m.durationMs + 5000, fps }));
  be.files.set('D:/beans/broken.bean', '{"format":"bean","version":1,"title":"x"}');
  be.openDialog = async () => ['D:/beans/roll.bean', 'D:/beans/other.bean', 'D:/beans/broken.bean'];
  assert.equal(await app.project.linkBeans(), 1);
  const t = app.toasts.at(-1).msg;
  assert.match(t, /^Linked 1 bean\. /);
  assert.match(t, /roll\.bean: coarse match, 50% sure/);
  assert.match(t, /other\.bean: not this video \(made for a [\d.]+ s video, this one is [\d.]+ s\)/);
  assert.match(t, /broken\.bean: not a bean this Pawscript reads/);
  assert.deepEqual(app.doc.project.extra.beans, [{ path: 'D:/beans/roll.bean', match: 'coarse', confidence: 0.5 }]);
  // packed after the project's own bean, as it is on disk
  let call = null;
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  be.packWrite = (dest, manifest, entries) => { call = { entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  assert.deepEqual(call.entries.filter((e) => e.role === 'bean').map((e) => e.name), ['sample.bean', 'roll.bean', 'sample.original.bean'], 'then its reference (sampleDoc keeps one)');
  assert.equal(call.entries.find((e) => e.name === 'roll.bean').text, be.files.get('D:/beans/roll.bean'));
});

test('Linked beans: Unlink drops one from extra.beans as one undo step (undo / redo put it back / take it out); Pack no longer carries it', async () => {
  const { app, be } = beanApp();
  const m = app.doc.media, fps = PW.fpsRational(m.fps);
  const mk = () => PW.writeBean({ fingerprint: { durationMs: m.durationMs, fps }, documents: [{ apply: 'add', paw: { format: 'paw', version: 1, channels: { roll: [[0, 500], [1000, 700]] } } }] });
  be.files.set('D:/beans/a.bean', mk());
  be.files.set('D:/beans/b.bean', mk());
  app.doc.project = { path: 'C:/videos/sample.pawproj', extra: { notes: 'kept' } };
  be.openDialog = async () => ['D:/beans/a.bean', 'D:/beans/b.bean'];
  assert.equal(await app.project.linkBeans(), 2);
  const paths = () => (app.doc.project.extra.beans || []).map((b) => b.path);
  assert.deepEqual(paths(), ['D:/beans/a.bean', 'D:/beans/b.bean']);
  assert.equal(app.history.undoLabel, 'Link beans');
  const n = app.history.index;
  assert.equal(app.project.unlinkBean('d:\\beans\\A.bean'), true, 'matched by path key');
  assert.deepEqual(paths(), ['D:/beans/b.bean']);
  assert.equal(app.history.index, n + 1);
  assert.equal(app.history.undoLabel, 'Unlink a.bean');
  assert.equal(app.doc.project.extra.notes, 'kept');
  assert.equal(app.project.unlinkBean('D:/beans/none.bean'), false);
  assert.equal(app.history.index, n + 1, 'nothing to unlink: no undo step');
  app.history.undo();
  assert.deepEqual(paths(), ['D:/beans/a.bean', 'D:/beans/b.bean']);
  app.history.redo();
  assert.deepEqual(paths(), ['D:/beans/b.bean']);
  assert.equal(app.project.unlinkBean('D:/beans/b.bean'), true);
  assert.equal('beans' in app.doc.project.extra, false, 'the last one leaves no empty list');
  assert.equal(app.doc.project.path, 'C:/videos/sample.pawproj');
  app.history.undo();
  let call = null;
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  be.packWrite = (dest, manifest, entries) => { call = { entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  assert.deepEqual(call.entries.filter((e) => e.role === 'bean').map((e) => e.name), ['sample.bean', 'b.bean', 'sample.original.bean']);
});

test('pack carries the references as beans in order: its own, the linked ones, then the as-opened file and the references (paw-tghb8)', async () => {
  const { app, be } = beanApp();
  const m = app.doc.media, fps = PW.fpsRational(m.fps);
  be.files.set('D:/beans/roll.bean', PW.writeBean({ fingerprint: { durationMs: m.durationMs, fps }, documents: [{ apply: 'add', paw: { format: 'paw', version: 1, channels: { roll: [[0, 500], [1000, 700]] } } }] }));
  const og = 'C:/videos/sample.OG.funscript', script = [{ at: 0, pos: 10 }, { at: 500, pos: 90 }];
  // an old project's reference: no author recorded, so Pack reads it from the file
  be.files.set(og, JSON.stringify({ version: '1.0', metadata: { creator: 'Scripter9 (https://example.test/s9)' }, actions: script }));
  app.doc.ghosts = [...app.doc.ghosts.filter((g) => g.source?.kind !== 'reference'), { id: 'ref', name: 'sample.OG.funscript', color: 'lime', visible: true, script, source: { kind: 'reference', path: og, axis: 'stroke' } },
    { id: 'disk', name: 'sample.funscript on disk', color: 'teal', visible: true, script, source: { kind: 'reference', path: 'C:/videos/sample.funscript', axis: 'stroke', compare: true } }];
  app.doc.project = { path: 'C:/videos/sample.pawproj', extra: { beans: [{ path: 'D:/beans/roll.bean', match: 'exact', confidence: 1 }], opened: { stroke: [[0, 20], [500, 80]] }, openedMeta: { stroke: { name: 'sample.Alt.funscript', author: null } } } };
  let call = null;
  be.appPaths = async () => ({ data_dir: 'C:/Users/Ann/AppData/Local/app.pawscript', cache_dir: 'C:/Users/Ann/AppData/Local/app.pawscript/cache' });
  be.packWrite = (dest, manifest, entries) => { call = { manifest, entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  const beans = call.entries.filter((e) => e.role === 'bean');
  assert.deepEqual(beans.map((e) => e.name), ['sample.bean', 'roll.bean', 'sample.Alt.bean', 'sample.OG.bean'], 'the compare row stays out');
  const ogBean = PW.parseBean(beans[3].text);
  assert.deepEqual([ogBean.label, ogBean.author], ['OG', 'Scripter9']);
  assert.match(app.toasts.at(-1).msg, /sample\.OG\.funscript: link left out of the author/);
  assert.doesNotThrow(() => PW.checkPackFiles(call.entries, { listed: false }));
  for (const text of [JSON.stringify(call.manifest), ...call.entries.filter((e) => e.text).map((e) => e.text)]) assert.deepEqual(PK.privacyIssues(text, { user: 'Ann' }), []);
});

test('Open: a .pawpack 1.x still opens (unpacked, its project opened); a .paw too', async () => {
  for (const [path, m] of [
    ['C:/in/old.pawpack', { format: 'pawpack', version: '1.0', files: [{ name: 'old.mp4', role: 'video', size: 1, sha256: 'a'.repeat(64) }, { name: 'old.pawproj', role: 'project', size: 1, sha256: 'b'.repeat(64) }] }],
    ['C:/in/new.paw', { format: 'paw', version: '2.0', files: [{ name: 'new.mp4', role: 'video', size: 1, sha256: 'a'.repeat(64) }, { name: 'new.bean', role: 'bean', size: 1, sha256: 'c'.repeat(64) }, { name: 'new.funscript', role: 'script', size: 1, sha256: 'd'.repeat(64) }] }],
  ]) {
    const { app, be } = beanApp();
    be.packManifest = async () => m;
    be.packUnpack = (p, dir) => ({ promise: Promise.resolve(m.files.map((f) => `${dir}/${f.name}`)), cancel() {} });
    let opened = null;
    app.project.openPaths = async (ps) => { opened = ps; return true; };
    assert.equal(await PK.openPack(app, path), true, JSON.stringify(app.toasts));
    assert.deepEqual(opened, m.format === 'pawpack' ? ['C:/in/old/old.pawproj'] : ['C:/in/new/new.mp4', 'C:/in/new/new.funscript']);
  }
});

test('manifest tags (2.1): the project tags, trimmed, each once ignoring case, none with a URL; none: no key', () => {
  const m = buildManifest({ names: packNames({ video: 'C:/v/clip.mp4' }), tags: [' solo ', 'Solo', 'http://x', 'x'.repeat(70), 'animated'] });
  assert.deepEqual(m.tags, ['solo', 'x'.repeat(64), 'animated']);
  assert.doesNotThrow(() => checkPackManifest({ ...m, files: [{ name: 'clip.bean', role: 'bean', size: 1, sha256: '1'.repeat(64) }, { name: 'clip.funscript', role: 'script', size: 1, sha256: '2'.repeat(64) }] }));
  assert.equal('tags' in buildManifest({ names: packNames({ video: 'C:/v/clip.mp4' }), tags: [] }), false);
});

test('manifest characters (2.1): the project performers, cleaned as tags', () => {
  const m = buildManifest({ names: packNames({ video: 'C:/v/clip.mp4' }), characters: ['Wolf', 'wolf', ' Fox '] });
  assert.deepEqual(m.characters, ['Wolf', 'Fox']);
});

const packing = () => {
  const { app, be } = beanApp(), made = {};
  be.appPaths = async () => ({ data_dir: 'C:/data', cache_dir: 'C:/cache' });
  be.packWrite = (dest, manifest, entries) => { Object.assign(made, { manifest, entries }); return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
  return { app, be, made, ofRole: (r) => made.entries.filter((e) => e.role === r) };
};

test('a creator with a link in it: Export bean and Pack go out, the bean without the link, the funscript with it', async () => {
  for (const [creator, want] of [['Ann https://example.com/ann', 'Ann'], ['https://example.com/ann', undefined]]) {
    const { app, be, ofRole } = packing();
    app.settings.set('details.creator', creator);
    assert.equal(await app.project.exportBean(), true, JSON.stringify(app.toasts));
    assert.equal(PW.parseBean(be.files.get('C:/videos/sample.bean')).documents[0].paw.meta.creator, want);
    assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
    assert.equal(PW.parseBean(ofRole('bean')[0].text).documents[0].paw.meta.creator, want);
    assert.equal(JSON.parse(ofRole('script')[0].text).metadata.creator, creator);
  }
});

test('a script opened in the 2.0 layout (its points under channels.stroke), published, then packed: the bean plays the published script', async () => {
  const { app, be, ofRole } = packing(), V = 'C:/gold/clip.mp4', F = 'C:/gold/clip.funscript';
  be.files.set(V, 'v');
  be.files.set(F, JSON.stringify({ version: '2.0', channels: { stroke: { actions: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }, { at: 1000, pos: 20 }] } } }));
  app.choose = async (o) => { for (const r of o.rows || []) r.value = 'edit'; return 'open'; };
  assert.equal(await app.project.openPaths([V, F]), true);
  app.doc.media = { ...app.doc.media, durationMs: 60000, fps: 30 };
  assert.equal(await app.project.publish(), true, JSON.stringify(app.toasts.at(-1)));
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  assert.match(app.toasts.at(-1).msg, /with the published v1/);
  assert.deepEqual(PW.parseBean(ofRole('bean')[0].text).documents[0].paw.channels.stroke, [[0, 0], [500, 1000], [1000, 200]]);
});

test('a bookmark note that names a folder: the pack goes out with the file name alone', async () => {
  const { app, ofRole } = packing();
  app.doc.bookmarks = [{ id: 'b1', at: 1000, note: 'like C:\\Users\\Ann\\refs\\loop.mp4' }];
  assert.equal(await PK.packProject(app), true, JSON.stringify(app.toasts.at(-1)));
  assert.equal(JSON.parse(ofRole('project')[0].text).bookmarks[0].note, 'like loop.mp4');
});
