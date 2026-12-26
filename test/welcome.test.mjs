// The Welcome (src/features/onboard/welcome.svelte.js): who sees it, and what its first question sets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, W, S, A;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  W = await server.ssrLoadModule('/src/features/onboard/welcome.svelte.js');
  S = await server.ssrLoadModule('/src/app/settings.svelte.js');
  A = await server.ssrLoadModule('/src/app/app.svelte.js');
});
after(() => server?.close());
const kept = (values = {}) => { const mem = { 'pawscript.settings': JSON.stringify(values) }; return new S.Settings({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }); };

test('a new profile sees the Welcome once; one that had projects, had decided its hints or is not kept never does', async () => {
  const { default: boot } = await server.ssrLoadModule('/src/features/onboard/boot.js');
  const at = (settings) => { boot({ settings }); return W.welcomeOn({ settings, tabs: { home: true } }); };
  const fresh = kept();
  assert.equal(at(fresh), true);
  assert.equal(fresh.get('onboard.hints'), true, 'and the hints, decided after it');
  assert.equal(W.welcomeOn({ settings: fresh, tabs: { home: false } }), false, 'on the Projects page only: never over a video');
  W.closeWelcome({ settings: fresh });
  assert.equal(at(fresh), false, 'answered: not at the next start');
  assert.equal(at(kept({ recent: [{ path: 'a.pawproj' }] })), false);
  assert.equal(at(kept({ 'onboard.hints': true })), false, 'a profile of the version before');
  assert.equal(at(new S.Settings(null)), false);
});

test('Help › Welcome shows it over any tab, and closing it closes it', () => {
  const app = { settings: kept({ 'onboard.welcome': false }), tabs: { home: false } };
  W.welcome.asked = true;
  assert.equal(W.welcomeOn(app), true);
  W.closeWelcome(app);
  assert.equal(W.welcomeOn(app), false);
});

test('Live action most: a new video opens with its switch on, outside the undo history; the other answers and an opened project leave it alone', () => {
  const media = { path: 'C:/v/a.mp4', name: 'a.mp4', durationMs: 9000, fps: 30 };
  const open = (what, d = { media }) => { const settings = kept(), app = A.createApp({ settings }); if (what) W.setScripts(settings, what); app.load(d); return app; };
  const live = open('live');
  assert.deepEqual([live.doc.liveAction, live.doc.shots.length, live.doc.shots[0].type], [{ camera: 'handheld' }, 1, 'moving']);
  assert.equal(live._history.canUndo ?? false, false);
  assert.equal(live.settings.get('content.furry'), false);
  for (const what of ['animation', 'both', null]) { const a = open(what); assert.deepEqual([a.doc.liveAction, a.doc.shots[0].type ?? null, a.settings.get('content.furry')], [null, null, true], String(what)); }
  assert.equal(open('live', { media, shots: [{ start_ms: 0, end_ms: 9000 }] }).doc.liveAction, null, 'a project keeps its own');
});

test('Furry items he turned off stay off when he changes his mind between Animation and Both', () => {
  const s = kept({ 'content.furry': false });
  W.setScripts(s, 'animation'); W.setScripts(s, 'both');
  assert.equal(s.get('content.furry'), false);
  W.setScripts(s, 'live'); W.setScripts(s, 'animation');
  assert.equal(s.get('content.furry'), true);
});
