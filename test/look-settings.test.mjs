// The look panel's settings (group-look.js LOOK_KEYS; app/settings.svelte.js): every one a plain-word label, a unit, a tooltip of at most
// 60 characters, and a default that is the look as it was before it was tunable (dev/look-check.mjs panel: the same pixels as master).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    return next(url, ctx);
  },
});
const { metaOf } = await import('../src/app/settings.svelte.js');
const { LOOK_KEYS } = await import('../src/features/tracking/group-look.js');

test('three headings, every value a plain-word label with a unit, a tooltip of at most 60 characters, a range holding its default', () => {
  assert.deepEqual(Object.keys(LOOK_KEYS), ['Regions', 'Secondaries', 'Labels']);
  for (const k of Object.values(LOOK_KEYS).flat()) {
    const m = metaOf(k);
    assert.ok(m, k);
    assert.match(m.label, /^(?:Part look: [a-z]+|[A-Z][a-z]+)( [a-z]+){0,2}$/, `${k}: a plain-word label (${m.label})`);
    assert.ok(m.unit, `${k}: a unit`);
    assert.ok(m.doc && m.doc.length <= 60 && !/[.!]$/.test(m.doc), `${k}: one fragment of at most 60 characters (${m.doc?.length})`);
    assert.ok(m.default >= m.min && m.default <= m.max && Number.isFinite(m.step), `${k}: its default inside its range`);
  }
});

test('the defaults are the look as it was (the constants they replace)', () => {
  const d = (k) => metaOf('tracking.groups.' + k).default;
  assert.deepEqual([d('ditherOpacity'), d('ditherCell'), d('ditherDot'), d('contrastCells'), d('contrastStrength'), d('outlineWidth'), d('outlineBacking')], [92, 4, 100, 50, 25, 1.25, 70]);
  assert.deepEqual([d('secHue'), d('secCover'), d('secOutline'), d('labelSize'), d('labelBacking')], [150, 75, 1.25, 100, 72]);
});
