// The films on a page of the guide (Figure.svelte, inview.js): only those on screen play. The fake film does what a <video> does: a new
// source stops it, and with `autoplay` it then starts by itself, wherever it is, also after a pause().
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, html, inView, observers = [];
before(async () => {
  globalThis.IntersectionObserver = class { constructor(f) { this.f = f; this.els = new Set(); observers.push(this); } observe(el) { this.els.add(el); } unobserve(el) { this.els.delete(el); } disconnect() { this.els.clear(); } };
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const { render } = await server.ssrLoadModule('svelte/server'), { default: Figure } = await server.ssrLoadModule('/src/features/help/Figure.svelte');
  await (await server.ssrLoadModule('/src/features/help/guide.js')).loadGuide();
  html = render(Figure, { props: { src: 'img/none.png', alt: 'A film', film: 'img/camera-film.mp4' } }).body;
  ({ inView } = await server.ssrLoadModule('/src/features/help/inview.js'));
});
after(() => server?.close());

class Video extends EventTarget {
  paused = true; src = null; autoplay = /<video[^>]*\sautoplay/.test(html);
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  read() { this.src = 'blob:'; this.paused = true; this.dispatchEvent(new Event('loadedmetadata')); if (this.autoplay) this.paused = false; }
}
const look = (...pairs) => observers.at(-1).f(pairs.map(([target, isIntersecting]) => ({ target, isIntersecting })));
const page = (n, wants = () => true) => Array.from({ length: n }, (_, i) => { const v = new Video(); v.off = inView(v, () => wants(i)); return v; });
const playing = (vs) => vs.map((v) => !v.paused);

test('films read after the page is laid out: only the one on screen plays, and scrolling hands over', () => {
  assert.match(html, /<video/);
  const vs = page(3);
  look([vs[0], true], [vs[1], false], [vs[2], false]);
  for (const v of vs) v.read();
  assert.deepEqual(playing(vs), [true, false, false]);
  look([vs[0], false], [vs[2], true]);
  assert.deepEqual(playing(vs), [false, false, true]);
  look([vs[2], false], [vs[2], true], [vs[2], false]);   // a quick scroll: the last word counts
  assert.deepEqual(playing(vs), [false, false, false]);
  assert.equal(observers.length, 1, 'one observer for the page');
  for (const v of vs) v.off();
  assert.equal(observers[0].els.size, 0);
});

test('a film the person paused, or every film with reduced motion, does not start by itself', () => {
  const vs = page(2, (i) => i === 1);
  look([vs[0], true], [vs[1], true]);
  for (const v of vs) v.read();
  assert.deepEqual(playing(vs), [false, true]);
  look([vs[0], false], [vs[1], false]); look([vs[0], true], [vs[1], true]);
  assert.deepEqual(playing(vs), [false, true]);
});
