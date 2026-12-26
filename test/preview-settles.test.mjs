// video/preview.js: every getFrame settles. The Frames lane asks one picture at a time (filmstrip.js stillQueue), so one promise that
// never settled left it gray for good (0.3.0 bug bash 36: an .avi or HEVC file the window cannot play).
import test from 'node:test';
import assert from 'node:assert/strict';

let els = [];
globalThis.document = { createElement: () => {
  const on = {}, el = { on, readyState: 0, videoWidth: 640, videoHeight: 360, error: null, removeAttribute() {}, load() {},
    addEventListener(t, f) { on[t] = f; }, removeEventListener(t) { delete on[t]; } };
  els.push(el);
  return el;
} };
globalThis.createImageBitmap = async () => ({});
const { createPreview } = await import('../src/features/video/preview.js');
const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('never settled'), 200))]);
const tick = () => new Promise((r) => setTimeout(r, 0));

test('a file that cannot be decoded: every request gets null, not only the first', async () => {
  const pv = createPreview({ url: 'x' }), a = pv.getFrame(0);
  await tick();
  els.at(-1).error = new Error('MEDIA_ERR_SRC_NOT_SUPPORTED');
  els.at(-1).on.error();   // the element says it once
  assert.equal(await soon(a), null);
  assert.equal(await soon(pv.getFrame(2000)), null);
});

test('dispose() during a seek: the request under way gets null', async () => {
  const pv = createPreview({ url: 'x' });
  const a = pv.getFrame(4000);
  els.at(-1).readyState = 1;
  await tick();
  pv.dispose();
  assert.equal(await soon(a), null);
});
