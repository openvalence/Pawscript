// Escape cancels only a job with a status-bar task (a Track, Suggest), never the background seeder, a quiet score or the
// tracker list; the open feedback note takes Esc first wherever the focus is; a panel job in one tab stops another tab's
// background seeder instead of being refused, a quiet job leaves it and waits; a quiet job refused by another tab's Track
// says nothing unless a click started it; K over a run it cannot split says why instead of falling through to the shuttle stop.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, T, C, V, F, FB, CC;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, C, V, F, FB, CC] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/commands.js', '/src/features/video/commands.js', '/src/features/feedback/commands.js', '/src/features/feedback/feedback.svelte.js', '/src/app/core-commands.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const done = { result: null, error: null, canceled: true };
/** A tab: its sidecar holds every job until cancelSidecar (for this tab's store) or end() ends it. */
function tab(tabs = null, commands = []) {
  const pend = [], log = [];
  const backend = { ...M.mockBackend(), isTauri: false,
    sidecar: (req, ctx) => { log.push(req.cmd); return new Promise((res) => pend.push({ owner: ctx.owner, res })); },
    cancelSidecar: (owner) => { for (const p of pend.splice(0)) if (p.owner === owner) p.res(done); else pend.push(p); } };
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [], shots: [] }, keys: false, backend, commands });
  const toasts = [];
  app.toast = (m, kind) => toasts.push([String(m), kind]);
  if (tabs) app.tabs = tabs;
  // every held job ends, so a failed assert never leaves one running (its 1 s clock would keep the file alive)
  const end = () => { for (const p of pend.splice(0)) p.res(done); };
  return { app, tr: T.trackingFor(app), pend, log, toasts, end };
}
/** Runs fn with the tabs; their held jobs end whatever fn does. */
async function withTabs(list, fn) {
  try { await fn(); } finally { for (const t of list) t.end(); await tick(); }
}
const cancelCmd = () => C.default.find((c) => c.id === 'track.cancel');
const key = (k, code, extra = {}) => ({ key: k, code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, preventDefault() {}, timeStamp: 0, ...extra });

test('Esc: the background seeder (task: false) does not take it; a Track does', async () => {
  const a = tab();
  await withTabs([a], async () => {
    const seed = a.tr.job('seed', { cmd: 'seed_train' }, { owner: 'seeder', task: false });
    await tick();
    assert.equal(a.tr.busy, 'seed'); assert.equal(a.tr.owner, 'seeder');
    assert.equal(cancelCmd().when(a.app), false, 'the seeder never takes Esc');
    a.tr.cancelOwner('seeder'); await seed;
    const trk = a.tr.job('track', { cmd: 'track' });
    await tick();
    assert.equal(a.tr.busy, 'track');
    assert.equal(cancelCmd().when(a.app), true, 'a Track takes Esc');
    a.end(); await trk;
  });
});

test('Esc: the tracker list (its own status-bar task) does not take it', async () => {
  const a = tab();
  await withTabs([a], async () => {
    const l = a.tr.job('list', { cmd: 'list' });
    await tick();
    assert.equal(a.tr.busy, 'list'); assert.equal(a.tr.taskJob, true);
    assert.equal(cancelCmd().when(a.app), false, 'the listing keeps running');
    a.end(); await l;
  });
});

test('Esc from a text field never cancels the tracker job', () => {
  assert.equal(cancelCmd().whileTyping, false);
});

test('the open feedback note takes Esc ahead of a running Track, wherever the focus is', async () => {
  // boot order (app/boot.js FIRST): feedback before tracking
  const a = tab(null, [F.default, C.default]);
  await withTabs([a], async () => {
    const trk = a.tr.job('track', { cmd: 'track' });
    await tick();
    a.app.commands.run('feedback.note');
    assert.equal(FB.feedbackOf(a.app).open, true);
    assert.equal(a.app.commands.handleKey(key('Escape', 'Escape')), true);
    await tick(20);
    assert.equal(FB.feedbackOf(a.app).open, false, 'the note is closed');
    assert.equal(a.tr.busy, 'track', 'the Track keeps running');
    a.app.commands.handleKey(key('Escape', 'Escape', { timeStamp: 5000 }));
    assert.equal((await trk).canceled, true, 'no note: Esc stops the Track');
  });
});

test('a panel job in tab A while tab B trains the seeder: B\'s seeder stops, A\'s job runs, no toast', async () => {
  const tabs = {};
  const a = tab(tabs), b = tab(tabs);
  await withTabs([a, b], async () => {
    const seed = b.tr.job('seed', { cmd: 'seed_train' }, { owner: 'seeder', task: false });
    await tick();
    assert.equal(b.tr.busy, 'seed');
    const trk = a.tr.job('track', { cmd: 'track' });
    const r = await Promise.race([seed, tick(1000).then(() => ({ canceled: 'still running' }))]);
    await tick();
    assert.equal(r.canceled, true, 'B\'s seeder was stopped');
    assert.deepEqual(a.log, ['track'], 'A\'s Track runs');
    assert.deepEqual(a.toasts, [], 'no refusal toast');
    a.end(); await trk;
  });
});

test('a quiet job (task: false) in tab A while tab B trains the seeder: B\'s seeder keeps running, A\'s job waits its turn', async () => {
  const tabs = {};
  const a = tab(tabs), b = tab(tabs);
  await withTabs([a, b], async () => {
    let seedR = null;
    b.tr.job('seed', { cmd: 'seed_train' }, { owner: 'seeder', task: false }).then((r) => (seedR = r));
    await tick();
    const score = a.tr.job('score', { cmd: 'score' }, { task: false });
    await tick(50);
    assert.equal(seedR, null, 'B\'s seeder still trains');
    assert.equal(b.tr.busy, 'seed');
    assert.deepEqual(a.log, ['score'], 'A\'s score went to the sidecar (its queue)');
    assert.deepEqual(a.toasts, [], 'no toast');
    a.end(); await score;
  });
});

test('a quiet job (task: false) refused by another tab\'s Track makes no toast; a click on it says why', async () => {
  const tabs = {};
  const a = tab(tabs), b = tab(tabs);
  await withTabs([a, b], async () => {
    const trk = b.tr.job('track', { cmd: 'track' });
    await tick();
    const r = await a.tr.job('score', { cmd: 'score' }, { task: false });
    assert.equal(r.canceled, true);
    assert.deepEqual(a.log, [], 'nothing ran in A');
    assert.deepEqual(a.toasts, [], 'no toast');
    // Score against the reference / Rescore: a click
    const r1 = await a.tr.job('score', { cmd: 'score' }, { task: false, tell: true });
    assert.equal(r1.canceled, true);
    assert.match(a.toasts.at(-1)?.[0] || '', /is running in/);
    // a job with a task still says why
    const r2 = await a.tr.job('track', { cmd: 'track' });
    assert.equal(r2.canceled, true);
    assert.equal(a.toasts.length, 2);
    b.end(); await trk;
  });
});

test('K over a run it cannot split toasts the reason; K with no run there is the shuttle stop', () => {
  const a = tab(null, [C.default, V.default]);
  a.app.mode = 'track';
  a.tr.openVideo(a.app.doc.media.path);
  let shuttle = 0;
  a.app.player.hasVideo = true;
  a.app.player.jkl = () => { shuttle++; };
  a.tr.runAtTime = () => ({ id: 'r1' });
  a.tr.splitBlock = () => 'Too close to the run\'s end to split';
  const k = key('k', 'KeyK');
  assert.equal(a.app.commands.handleKey(k), true);
  assert.equal(shuttle, 0, 'not the shuttle stop');
  assert.deepEqual(a.toasts.map((t) => t[0]), ['Too close to the run\'s end to split']);
  a.tr.runAtTime = () => null;
  a.tr.splitBlock = () => 'No run plays at the playhead';
  a.app.commands.handleKey({ ...k, timeStamp: 5000 });
  assert.equal(shuttle, 1, 'no run here: K stops the shuttle');
});

test('Esc with something else to do (a range to clear) does that first; the Track keeps running until an Esc has nothing else', async () => {
  // boot order: tracking before the core, so track.cancel used to win every Esc while a Track ran
  const a = tab(null, [C.default, CC.coreFor([])]);
  await withTabs([a], async () => {
    const trk = a.tr.job('track', { cmd: 'track' });
    await tick();
    a.app.doc.range = { start: 0, end: 1000 };
    assert.equal(a.app.commands.handleKey(key('Escape', 'Escape')), true);
    await tick(20);
    assert.equal(a.app.doc.range, null, 'the range is cleared');
    assert.equal(a.tr.busy, 'track', 'the Track keeps running');
    a.app.commands.handleKey(key('Escape', 'Escape', { timeStamp: 5000 }));
    assert.equal((await trk).canceled, true, 'nothing else to do: Esc stops the Track');
  });
});
