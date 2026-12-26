// docs/guide/settings-reference.md cannot rot silently: every setting the Settings panel shows is a term on the page, and
// every term on the page is a setting in the schema.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCHEMA, schemaEntries } from '../src/app/settings.svelte.js';

const page = readFileSync(new URL('../docs/guide/settings-reference.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const terms = [...page.matchAll(/^\*\*(.+?)\*\*\n: /gm)].map((m) => m[1]);
// internal entries the panel draws all the same (features/stash/StashGroup.svelte)
const DRAWN = ['stash.paths', 'paw.viewPath'];

test('settings-reference.md names every setting the panel shows', () => {
  const shown = schemaEntries().filter((e) => !e.internal || DRAWN.includes(e.key)).map((e) => e.label);
  assert.ok(shown.length > 100, `read the schema (${shown.length})`);
  assert.deepEqual(shown.filter((l) => !terms.includes(l)), []);
});

test('settings-reference.md has no setting that is not in the schema', () => {
  const labels = new Set(Object.values(SCHEMA).map((e) => e.label));
  assert.deepEqual(terms.filter((t) => !labels.has(t)), []);
});
