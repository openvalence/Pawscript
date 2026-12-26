// A folded dock shows its panels as icons alone, so every panel has one and no two share a glyph (two names can be the
// same drawing: 'settings' is 'sliders').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { iconPaths } from '../src/ui/kit/icons.js';

const features = fileURLToPath(new URL('../src/features/', import.meta.url));

test('every dock panel has its own icon', () => {
  const seen = new Map();
  for (const d of readdirSync(features)) {
    const file = `${features}${d}/panel.js`;
    if (!existsSync(file)) continue;
    for (const [entry] of readFileSync(file, 'utf8').matchAll(/\{ id: '[^']+'.*?component: \w+ \}/g)) {
      const id = /id: '([^']+)'/.exec(entry)[1], icon = /icon: '([^']+)'/.exec(entry)?.[1];
      assert.ok(icon, `${id} has no icon`);
      const drawn = JSON.stringify(iconPaths(icon));
      assert.ok(!seen.has(drawn), `${id} and ${seen.get(drawn)} draw the same icon`);
      seen.set(drawn, id);
    }
  }
  assert.ok(seen.size >= 15, `only ${seen.size} panels found`);
});
