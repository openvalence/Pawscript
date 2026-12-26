// The help's lookups over a guide (src/features/help/index.js) and where its card stands (beside.js). Pure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Guide, norm } from '../src/features/help/index.js';
import { subjectRect, besideWhat, cardSpot } from '../src/features/help/beside.js';

const g = new Guide();
g.add('README', '# Guide\n\n| Start here | Page |\n|---|---|\n| New | [Install](install.md) |\n| First | [Bar](bar.md) |\n\n## Make\n\n| Page | What |\n|---|---|\n| [Bar](bar.md) | buttons |\n');
g.add('install', '# Install\n\nGet it.\n');
g.add('bar', '# Bar\n\nThe bar.\n\n## Buttons\n\n**Fold**\n: Steps only to new drawings.\n\n**Fade in**, **Fade out**\n: Marks a fade.\n\n> **See also:** [Install](install.md)\n\n### Small ones\n\n| Button | What |\n|---|---|\n| **Zones** (`Z`) | Shows the zones |\n\n## Other\n\n**Fold**\n: Another fold.\n');
g.add('commands', '# Commands\n\n## Edit\n\n| Command | Keys | What it does |\n|---|---|---|\n| **Bake** | `Shift+B` | Keeps the points |\n');
g.add('settings-reference', '# Every setting\n\n## General\n\n**Theme**\n: Colors.\n');
g.add('tips', '# Tips\n\n## Bar\n\n**Fold first**\n: Then step.\n<!-- for: view.fold bar.md#buttons/fold -->\n\n**Look twice**\n: At the bar.\n');
g.add('stray', '# Stray\n\nNot in the list.\n');

test('a place, with or without .md, and a page by its name', () => {
  assert.equal(g.get('bar.md#buttons/fold').names[0], 'Fold');
  assert.equal(g.get('bar').title, 'Bar');
  assert.equal(g.get('bar#nowhere'), null);
  assert.equal(g.get('nowhere'), null);
});

test('a label is found in its section and what is under it, the first place first', () => {
  assert.equal(g.find('Fold', ['bar#other']).id, 'bar#other/fold');
  assert.equal(g.find('fold: scrub only to new drawings'.split(':')[0], ['bar#buttons', 'bar']).id, 'bar#buttons/fold');
  assert.equal(g.find('Zones', ['bar#buttons']).id, 'bar#small-ones/zones', 'a sub-section of it');
  assert.equal(g.find(['Nothing', 'Fade out'], ['bar']).id, 'bar#buttons/fade-in-fade-out');
  assert.equal(g.find('Fold', ['bar'], { sections: true }), null, 'only sections asked');
  assert.equal(norm('Tracker settings…'), norm('tracker  settings'));
});

test('commands by title, settings by group and label, tips by what they are for and by their area', () => {
  assert.equal(g.command('Bake').kind, 'row');
  assert.equal(g.setting('Theme', 'General').id, 'settings-reference#general/theme');
  const t = g.tips(['view.fold'], { title: 'Bar', topic: 'bar' });
  assert.deepEqual([t.own.map((x) => x.title), t.area.map((x) => x.title)], [['Fold first'], ['Look twice']]);
  assert.deepEqual(g.tips(['bar#buttons/fold']).own.map((x) => x.title), ['Fold first']);
  assert.deepEqual(g.seeAlso(g.get('bar#buttons/fold')).map((l) => l.page), ['install'], 'the See also of its section');
});

test('the page list follows README, and no page is lost', () => {
  assert.deepEqual(g.toc().map((x) => [x.title, x.pages.map((p) => p.id)]), [['Start here', ['install']], ['Make', ['bar']], ['More', ['commands', 'settings-reference', 'tips', 'stray']]]);
});

test('search: every word, a name before a text', () => {
  assert.equal(g.search('fold')[0].topic.names[0], 'Fold');
  assert.deepEqual(g.search('drawings steps').map((r) => r.topic.id), ['bar#buttons/fold', 'bar#buttons']);
  assert.deepEqual(g.search('zebra'), []);
  assert.deepEqual(g.search('  '), []);
});

test('the real guide: every page is in the list, a search finds what is typed', () => {
  const real = new Guide(), dir = new URL('../docs/guide/', import.meta.url), ids = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
  for (const id of ids) real.add(id, readFileSync(new URL(id + '.md', dir), 'utf8'));
  assert.deepEqual(real.toc().flatMap((x) => x.pages.map((p) => p.id)).sort(), ids.filter((x) => x !== 'README').sort());
  for (const [q, want] of [['autorange', /Autorange/], ['knot', /Knot/i], ['publish', /Publish/]]) assert.match(real.search(q)[0].topic.names[0], want, q);
});

test('the card stands beside the thing, whole and inside the window, at every edge', () => {
  const view = { width: 1280, height: 693 };
  for (const [name, r] of Object.entries({ topLeft: [0, 0, 60, 24], topRight: [1240, 0, 40, 24], bottomLeft: [0, 660, 80, 30], bottomRight: [1200, 660, 80, 30], middle: [600, 300, 90, 26], leftRow: [0, 330, 100, 40] })) {
    const a = { x: r[0], y: r[1], width: r[2], height: r[3] }, h = 470, s = cardSpot(a, { width: 380, height: h }, view);
    assert.ok(s.x >= 8 && s.y >= 8 && s.x + 380 <= view.width - 8 && s.y + s.height <= view.height - 8, `${name}: inside ${JSON.stringify(s)}`);
    assert.ok(s.x + 380 <= a.x || s.x >= a.x + a.width || s.y + s.height <= a.y || s.y >= a.y + a.height, `${name}: not over it ${JSON.stringify(s)}`);
  }
});

test('a wide row or a large area stands for the part under the pointer', () => {
  const r = { left: 100, top: 600, right: 1500, bottom: 640, width: 1400, height: 40 };
  assert.deepEqual(subjectRect(r, 700, 620), { x: 682, y: 600, width: 36, height: 40 });
  assert.deepEqual(subjectRect({ left: 10, top: 10, right: 60, bottom: 34, width: 50, height: 24 }, 20, 20), { x: 10, y: 10, width: 50, height: 24 });
  assert.deepEqual(subjectRect({ left: 0, top: 0, right: 900, bottom: 500, width: 900, height: 500 }, 300, 200), { x: 282, y: 182, width: 36, height: 36 });
});

test('the card leaves all of a wide row or a tall view free where there is room for it', () => {
  const view = { width: 1366, height: 768 }, card = { width: 380, height: 425 }, box = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  const at = (r, x, y) => { const b = besideWhat(r, x, y, false, card, view); return cardSpot(b.box, card, view, b.side); };
  const row = at(box(60, 380, 460, 26), 290, 393), tall = at(box(400, 60, 170, 230), 480, 180), wide = at(box(0, 100, 1366, 30), 700, 115);
  assert.ok(row.x >= 520, `right of the menu entry ${JSON.stringify(row)}`);
  assert.ok(tall.x >= 570 || tall.y >= 290, `beside the view ${JSON.stringify(tall)}`);
  assert.ok(wide.y >= 130 && wide.x > 600, `under the row, at the pointer ${JSON.stringify(wide)}`);
});

test('two entries that differ only in their brackets: the very name wins; a tracker value has its sign dropped', () => {
  const b = new Guide();
  b.add('c', '# C\n\n## Edit\n\n| Command | What it does |\n|---|---|\n| **Paste (replace)** | One |\n| **Paste (merge)** | Two |\n\n## Flow\n\n**Flow width**\n: Pixels.\n');
  assert.equal(b.find('Paste (merge)', ['c']).names[0], 'Paste (merge)');
  assert.equal(b.find('Paste…', ['c']).names[0], 'Paste (replace)');
  assert.equal(b.find('Flow width (px) ↻', ['c']).names[0], 'Flow width');
});

test('search: a sentence, its small words and one word too many; a page by its file name', () => {
  assert.equal(g.search('where is the fold')[0].topic.names[0], 'Fold');
  assert.equal(g.search('fold new drawings please')[0].topic.names[0], 'Fold');
  const b = new Guide();
  b.add('offline', '# What goes online\n\nNothing.\n\n## Later\n\n**Import later**\n: Brings it in.\n\n**The strokes are late**\n: Move them.\n');
  assert.equal(b.search('offline')[0].topic.names[0], 'What goes online');
  assert.equal(b.search('late')[0].topic.names[0], 'The strokes are late', 'a whole word before the start of another');
});

test('the real guide answers what people type', () => {
  const real = new Guide(), dir = new URL('../docs/guide/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) real.add(f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8'));
  real.get('tips'); real.get('interface');   // pages read before the others do not come first
  assert.equal(real.search('autorange')[0].topic.id, 'autorange#autorange');
  for (const [q, want] of [['knot', /^Knot/], ['upside down', /upside down/i], ['script is upside down', /upside down/i], ['no graphics card', /no graphics card/i], ['too deep', /too deep/i], ['export', /^Export/], ['where are my files', /^Where files are|^Files/], ['dark mode', /^Theme/], ['no sound', /no sound/i]]) assert.match(real.search(q)[0].topic.names[0], want, q);
  // a key of one letter: its row on the Keys page, never the letter over a part of the glossary
  for (const k of ['T', 'F', 'K', 'g']) assert.equal(real.search(k)[0].topic.names.join(), k.toUpperCase(), k);
  assert.ok(!real.search('T', 400).some((x) => /^(glossary|messages)#t$/.test(x.topic.id)));
  for (const q of ['hotkey', 'hotkeys']) assert.match(real.search(q)[0]?.topic.id ?? '', /^keys#/, q);
});
