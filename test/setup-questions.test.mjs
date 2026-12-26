// The setup's questions (src/features/onboard/questions.svelte.js): who is asked which and when, what an answer sets, and that an answer
// given while the first start downloads is kept through a closed window, a failed download and a restart.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, Q, S, A, boot;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  Q = await server.ssrLoadModule('/src/features/onboard/questions.svelte.js');
  S = await server.ssrLoadModule('/src/app/settings.svelte.js');
  A = await server.ssrLoadModule('/src/app/app.svelte.js');
  boot = (await server.ssrLoadModule('/src/features/onboard/boot.js')).default;
});
after(() => server?.close());
const disk = (values = {}) => { const mem = { 'pawscript.settings': JSON.stringify(values) }; return { mem, getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }; };
const kept = (values) => new S.Settings(disk(values));
const asks = (settings, home = true) => Q.asksNow({ settings, tabs: { home } }).map((q) => q.id);
const ALL = ['scripts', 'furry', 'projects', 'name', 'device', 'theme', 'size', 'keys', 'updates', 'log'];

test('a new profile is asked everything, on the Projects page only, until it is answered; new projects go in the library', () => {
  const s = kept();
  boot({ settings: s });
  assert.deepEqual(asks(s), ALL);
  assert.deepEqual(asks(s, false), [], 'never over a video');
  assert.equal(s.get('onboard.hints'), true, 'and the hints');
  assert.equal(s.get('project.newIn'), 'appData');
  Q.answered(s);
  assert.deepEqual(asks(s), []);
  Q.setup.late = true;
  boot({ settings: s });
  assert.deepEqual(asks(s), [], 'nor at the next start');
  Q.setup.late = false;
});

test('one who only saw the download page of 0.3.0 (a setup that was never finished) is still a new profile', () => {
  const s = kept({ 'models.setupDone': true, 'models.runtime': 'runtime-rocm' });
  boot({ settings: s });
  assert.equal(Q.isNew(s), true);
});

test('someone who used 0.3.0 is asked where projects go and nothing else, once, after the start, with what it did picked', () => {
  for (const had of [{ 'onboard.hints': true, 'onboard.welcome': true }, { recent: [{ path: 'a.pawproj' }] }, { 'ui.theme': 'light' }]) {
    const s = kept(had);
    boot({ settings: s });
    assert.deepEqual(asks(s), [], 'not before the tabs are back');
    Q.setup.late = true;
    assert.deepEqual([asks(s), asks(s, false)], [['projects'], ['projects']]);
    assert.equal(s.get('project.newIn'), 'beside', 'the new default is not taken for them');
    Q.answered(s);
    assert.deepEqual(asks(s), []);
    assert.equal(s.get('project.newIn'), 'beside', 'closed without a pick: as it was');
    Q.setup.late = false;
  }
  const chose = kept({ 'onboard.hints': true, 'project.newIn': 'appData' });
  boot({ settings: chose });
  assert.equal(chose.get('project.newIn'), 'appData', 'a choice of their own stays');
});

test('a later version asks only what is new or what changed', () => {
  const next = [...Q.QUESTIONS, { id: 'made-up', key: 'ui.ditherFills', since: '0.4.0' }];
  assert.deepEqual(Q.due('0.3.1', next).map((q) => q.id), ['made-up']);
  assert.deepEqual(Q.due('0.3.0', next).map((q) => q.id), ['projects', 'made-up'], 'one who skipped 0.3.1');
  assert.deepEqual(Q.due('0.4.0', next), []);
  const moved = Q.QUESTIONS.map((q) => (q.id === 'keys' ? { ...q, since: '0.10.0' } : q));
  assert.deepEqual(Q.due('0.9.2', moved).map((q) => q.id), ['keys'], 'as numbers: 0.10 is after 0.9');
  assert.equal(Q.newest(moved), '0.10.0');
  assert.equal(Q.due('', next).length, next.length);
});

test('Help › Setup shows all of it over anything; a profile that is not kept is asked nothing', () => {
  const s = kept({ 'onboard.asked': '0.3.1' });
  Q.setup.all = true;
  assert.deepEqual(asks(s, false), ALL);
  Q.setup.all = false;
  assert.deepEqual(asks(s, false), []);
  const none = new S.Settings(null);
  boot({ settings: none });
  Q.setup.late = true;
  assert.deepEqual(asks(none), []);
  Q.setup.late = false;
});

test('an answer is on the disk at once; a window closed in the download, or a failed one, asks again with the answers so far', () => {
  const d = disk(), s = new S.Settings(d), of = (id) => Q.QUESTIONS.find((q) => q.id === id), stored = () => JSON.parse(d.mem['pawscript.settings']);
  Q.initSetup(s); s.flush();
  Q.answer(s, of('name'), 'Fox'); Q.answer(s, of('projects'), 'beside'); Q.answer(s, of('scripts'), 'live');
  assert.deepEqual([stored()['details.creator'], stored()['project.newIn'], stored()['onboard.scripts'], stored()['content.furry']], ['Fox', 'beside', 'live', false], 'no timer in between');
  // the window is closed here; the next start reads the file
  const again = new S.Settings(d);
  Q.initSetup(again);
  assert.equal(Q.isNew(again), true, 'the answers do not make it a used profile');
  assert.equal(again.get('details.creator'), 'Fox');
  // the page's Settings and the app's are two on one file
  Q.answered(again);
  const app = new S.Settings(d);
  boot({ settings: app });
  assert.deepEqual([app.get('onboard.asked'), app.get('project.newIn'), asks(app)], ['0.3.1', 'beside', []]);
});

test('every question is a listed setting with an answer, and each choice has its line', () => {
  const s = kept();
  for (const q of Q.QUESTIONS) {
    const m = S.metaOf(q.key), f = Q.fieldOf(q, s);
    assert.ok(m && !m.internal, q.id);
    assert.equal(f.label, m.label);
    if (f.options) assert.ok(f.options.some((o) => o.value === s.get(q.key)), q.id + ' has a default');
    if (typeof q.says === 'object') assert.deepEqual(Object.keys(q.says).sort(), f.options.map((o) => o.value).sort(), q.id);
  }
  const at = Q.QUESTIONS.find((q) => q.id === 'projects');
  assert.match(Q.fieldOf(at, s).hint, /beside the video/);
  s.set('paw.folder', 'D:/paw');
  assert.match(Q.fieldOf(at, s).hint, /Paw folder/);
});

test('Live action most: a new video opens with its switch on, outside the undo history; the other answers and an opened project leave it alone', () => {
  const media = { path: 'C:/v/a.mp4', name: 'a.mp4', durationMs: 9000, fps: 30 };
  const open = (what, d = { media }) => { const settings = kept(), app = A.createApp({ settings }); if (what) Q.setScripts(settings, what); app.load(d); return app; };
  const live = open('live');
  assert.deepEqual([live.doc.liveAction, live.doc.shots.length, live.doc.shots[0].type], [{ camera: 'handheld' }, 1, 'moving']);
  assert.equal(live._history.canUndo ?? false, false);
  assert.equal(live.settings.get('content.furry'), false);
  for (const what of ['animation', 'both', null]) { const a = open(what); assert.deepEqual([a.doc.liveAction, a.doc.shots[0].type ?? null, a.settings.get('content.furry')], [null, null, true], String(what)); }
  assert.equal(open('live', { media, shots: [{ start_ms: 0, end_ms: 9000 }] }).doc.liveAction, null, 'a project keeps its own');
});

test('Furry items he turned off stay off when he changes his mind between Animation and Both', () => {
  const s = kept({ 'content.furry': false });
  Q.setScripts(s, 'animation'); Q.setScripts(s, 'both');
  assert.equal(s.get('content.furry'), false);
  Q.setScripts(s, 'live'); Q.setScripts(s, 'animation');
  assert.equal(s.get('content.furry'), true);
});
