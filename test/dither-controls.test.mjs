// paw-sefm1: which kit controls draw a dither fill, and when: only where a value drives it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
const { render } = await vite.ssrLoadModule('svelte/server');
after(() => vite.close());
const cells = async (name, props) => (render((await vite.ssrLoadModule(`/src/ui/kit/${name}.svelte`)).default, { props }).body.match(/k-dither/g) || []).length;

test('a button fills only while its job has a share to show', async () => {
  assert.equal(await cells('Button', { label: 'Track', loading: true }), 0);
  assert.equal(await cells('Button', { label: 'Track', loading: true, progress: 0.4 }), 1);
  assert.equal(await cells('Button', { label: 'Snap', pressed: true }), 0);
});
test('one fill per control: the picked segment, the active tab, the switch, the slider', async () => {
  const options = ['a', 'b', 'c'].map((value) => ({ value, label: value }));
  assert.equal(await cells('SegmentedControl', { options, value: 'b' }), 1);
  assert.equal(await cells('SegmentedControl', { options, value: null }), 0);
  assert.equal(await cells('Tabs', { tabs: options.map((o) => ({ id: o.value, label: o.label })), value: 'c' }), 1);
  assert.equal(await cells('Switch', { checked: true }), 1);
  assert.equal(await cells('Slider', { value: 40 }), 1);
});
test('a number field at rest has no fill (it shows one while it is dragged)', async () => {
  assert.equal(await cells('NumberField', { value: 5, min: 0, max: 10 }), 0);
});
