// F1 on a modifier's menus and card: the places that menu rows name (`help`) and those worked out from a kind, a value or a look
// (features/help/topics-modifiers.js) are in the guide, so a new kind, value or look without its row there fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Guide } from '../src/features/help/index.js';
import { home, rowOf, lookPlace } from '../src/features/help/topics-modifiers.js';
import { slug } from '../src/features/help/md.js';
import { LOOKS, LOOK_KINDS, GROUPS, fxKindOf } from '../src/lib/fx-looks.js';
import { drivable } from '../src/lib/fx.js';

const guide = new Guide(), dir = new URL('../docs/guide/', import.meta.url), src = new URL('../src/features/timeline/', import.meta.url);
for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) guide.add(f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8'));
const missing = (l) => [...new Set(l)].filter((ref) => !guide.get(ref));

test('every kind, look, group and number that can follow something has its place', () => {
  assert.deepEqual(missing(Object.keys(LOOK_KINDS).map(home)), []);
  assert.deepEqual(missing(LOOKS.map(lookPlace)), []);
  assert.equal(new Set(LOOKS.map(lookPlace)).size, LOOKS.length, 'a place of its own');
  assert.deepEqual(missing(GROUPS.map((g) => `modifiers-reference#${slug(g.label)}`)), []);
  assert.deepEqual(missing(Object.keys(LOOK_KINDS).filter((k) => !['tie', 'untie'].includes(k)).flatMap((k) => drivable(fxKindOf(k)).map((d) => rowOf(k, d.key)))), []);
  assert.equal(lookPlace({ id: 'mine', kind: 'slap', name: 'Mine' }), 'modifiers-reference#the-modifiers-panel/yours-recent');
});

test('every place a menu row of the timeline names', () => {
  const FROM = 'timing-from-and-pulses-from/', refs = [];
  for (const f of readdirSync(src).filter((f) => /\.(js|svelte)$/.test(f))) {
    const s = readFileSync(new URL(f, src), 'utf8');
    refs.push(...[...s.matchAll(/\bhelp: '([\w-]+#[^']+)'/g)].map((m) => m[1]), ...[...s.matchAll(/F1\((FROM \+ )?'([^']+)'/g)].map((m) => `modifiers-reference#${m[1] ? FROM : ''}${m[2]}`));
  }
  assert.ok(refs.length > 30, `read them (${refs.length})`);
  assert.deepEqual(missing(refs), []);
});
