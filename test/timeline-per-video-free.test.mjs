// paw-gw8y: the repeated-frames and fades results were kept per video path for the whole session (closing a tab freed nothing),
// and the selected / hovered fade was one module-level value shared by every tab.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
after(() => server.close());
const [R, T] = await Promise.all(['repeats', 'transitions'].map((f) => server.ssrLoadModule(`/src/features/timeline/${f}.svelte.js`)));

const raw = { frames: 300, buckets: [], transitions: [{ kind: 'fade-in', ts: 1000, tm: 1100, t1: 1300, f0: 30, f1: 39 }] };
const tabs = { apps: [] };
const backend = { frameRepeats: () => ({ promise: Promise.resolve(raw), cancel() {} }) };
const mkApp = (path) => {
  const a = { tabs, backend, cleanups: [], doc: { media: { path, durationMs: 10000 }, repeats: {} }, durationMs: 10000, player: { frameMs: 1000 / 30, snap: (t) => t, seek() {} },
    settings: { get: (k, d) => d }, transact(l, f) { f(); }, toast() {}, usage: null };
  tabs.apps.push(a);
  return a;
};
const close = (a) => { tabs.apps = tabs.apps.filter((x) => x !== a); for (const f of a.cleanups.splice(0)) f(); };
const settle = () => new Promise((r) => setTimeout(r, 0));

test('paw-gw8y: a closed tab\'s video results go; a video another tab still holds keeps them', async () => {
  const A = mkApp('a.mp4'), B = mkApp('b.mp4'), B2 = mkApp('b.mp4');
  R.loadRepeats(A); await settle();
  R.loadRepeats(B); await settle();
  assert.ok(R.repeatsOf(A) && R.repeatsOf(B), 'both videos read');
  assert.equal(T.transitionsOf(A).length, 1);
  close(A);
  const again = mkApp('a.mp4');
  assert.equal(R.repeatsOf(again), null, 'a.mp4 freed when the only tab holding it closed');
  assert.equal(T.transitionsOf(again).length, 0, 'its fades too');
  close(B);
  assert.ok(R.repeatsOf(B2), 'b.mp4 kept: another tab holds it');
  close(again); close(B2);
});

test('paw-gw8y: the selected fade is each tab\'s own', async () => {
  const A = mkApp('c.mp4'), B = mkApp('c.mp4');
  R.loadRepeats(A); await settle();
  const shots = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }];
  (await server.ssrLoadModule('/src/lib/shown.svelte.js')).shown.app = A;   // the tab in front
  assert.ok(T.addFade(A, shots, 1, 'out'), 'a fade made (and selected) in tab A');
  assert.equal(T.fadeSelected(A), true);
  assert.equal(T.fadeSelected(B), false, 'tab B has nothing selected');
  close(A); close(B);
});

// paw-x1gb: another tab's video canceled this tab's pass and dropped its entry: the waiting loop search read that as done and
// searched every shot. The pass waits its turn (still pending) and runs once the other one ends.
test('a pass another tab\'s video cancels stays pending and runs after it', async () => {
  const jobs = [], be = { frameRepeats: (p) => { let res, rej; const promise = new Promise((a, b) => { res = a; rej = b; }); const j = { p, promise, res, cancel: () => rej(Object.assign(new Error('canceled'), { code: 'canceled' })) }; jobs.push(j); return j; } };
  const A = mkApp('q-a.mp4'), B = mkApp('q-b.mp4');
  A.backend = B.backend = be;
  R.loadRepeats(A); R.loadRepeats(B); await settle();
  assert.equal(R.repeatsPending(A), true, 'A\'s loop search keeps waiting');
  jobs[1].res(raw); for (let k = 0; k < 3; k++) await settle();
  assert.deepEqual(jobs.map((j) => j.p), ['q-a.mp4', 'q-b.mp4', 'q-a.mp4'], 'A\'s pass runs again after B\'s');
  jobs[2].res(raw); for (let k = 0; k < 3; k++) await settle();
  assert.ok(R.repeatsOf(A) && !R.repeatsPending(A));
  close(A); close(B);
});

// The tab whose pass was canceled loads another video; a second tab on the first video still waits on it: the pass runs for that tab.
test('a canceled pass runs for another tab on its video when the tab that started it moved on', async () => {
  const jobs = [], be = { frameRepeats: (p) => { let res, rej; const promise = new Promise((a, b) => { res = a; rej = b; }); const j = { p, promise, res, cancel: () => rej(Object.assign(new Error('canceled'), { code: 'canceled' })) }; jobs.push(j); return j; } };
  const X = mkApp('m-a.mp4'), Y = mkApp('m-a.mp4'), Z = mkApp('m-z.mp4');
  X.backend = Y.backend = Z.backend = be;
  R.loadRepeats(X); R.loadRepeats(Z); await settle();
  X.doc.media = { path: 'm-x.mp4', durationMs: 10000 };   // X opens another video
  jobs[1].res(raw); for (let k = 0; k < 3; k++) await settle();
  assert.deepEqual(jobs.map((j) => j.p), ['m-a.mp4', 'm-z.mp4', 'm-a.mp4'], 'm-a.mp4\'s pass runs again for Y');
  jobs[2].res(raw); for (let k = 0; k < 3; k++) await settle();
  assert.ok(R.repeatsOf(Y) && !R.repeatsPending(Y));
  close(X); close(Y); close(Z);
});
