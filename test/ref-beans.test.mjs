// paw-tghb8 task 10: kept references and the script as opened become beans of their own in a .paw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beanLabel, cleanAuthor, referenceBeans } from '../src/lib/paw/ref-beans.js';
import { parseBean } from '../src/lib/paw/vendor/paw.js';

const fp = { durationMs: 60000, fps: [30, 1] };
const pts = (n = 4) => Array.from({ length: n }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 }));
const ref = (path, axis = 'stroke', extra = {}) => ({ id: path, name: path.split('/').pop(), script: pts(), visible: true, source: { kind: 'reference', path, axis, ...extra } });

test('beanLabel: the name after the video stem, a trailing axis dropped, no alt stripping, at most 64', () => {
  assert.equal(beanLabel('clip.OG.funscript', 'clip'), 'OG');
  assert.equal(beanLabel('clip.funscript', 'clip'), 'original');
  assert.equal(beanLabel('clip.OG.roll.funscript', 'clip'), 'OG');
  assert.equal(beanLabel('clip.pawscript.funscript', 'clip'), 'pawscript');
  assert.equal(beanLabel('other.funscript', 'clip'), 'other');
  assert.equal(beanLabel(`clip.${'x'.repeat(70)}.funscript`, 'clip').length, 64);
});

test('cleanAuthor: links removed with a note; only a link is no author; a plain name passes', () => {
  assert.deepEqual(cleanAuthor('Scripter9 (https://example.test/s9)').author, 'Scripter9');
  assert.ok(cleanAuthor('Scripter9 (https://example.test/s9)').note);
  const only = cleanAuthor('https://example.test');
  assert.equal(only.author, null);
  assert.ok(only.note);
  assert.deepEqual(cleanAuthor('Scripter9'), { author: 'Scripter9', note: null });
});

test('references become beans: a multi-axis reference shares its stroke file\'s bean; each carries the pack\'s fingerprint', () => {
  const ghosts = [ref('C:/clips/clip.OG.funscript', 'stroke', { author: 'Scripter9' }), ref('C:/clips/clip.OG.roll.funscript', 'roll'), ref('C:/clips/clip.funscript')];
  const { beans } = referenceBeans({ ghosts, stem: 'clip', fp });
  assert.deepEqual(beans.map((b) => b.name), ['clip.OG.bean', 'clip.original.bean']);
  const og = parseBean(beans[0].text), plain = parseBean(beans[1].text);
  assert.deepEqual(Object.keys(og.documents[0].paw.channels), ['stroke', 'roll']);
  assert.deepEqual([og.label, og.author], ['OG', 'Scripter9']);
  assert.equal(plain.label, 'original');
  for (const b of [og, plain]) assert.deepEqual(b.fingerprint, fp);
});

test('the as-opened file is a bean, before the references', () => {
  const { beans } = referenceBeans({ ghosts: [ref('C:/clips/clip.OG.funscript')], opened: { stroke: [[0, 10], [500, 90]] }, openedMeta: { stroke: { name: 'clip.Alt.funscript', author: null } }, stem: 'clip', fp });
  assert.deepEqual(beans.map((b) => b.name), ['clip.Alt.bean', 'clip.OG.bean']);
  const b = parseBean(beans[0].text);
  assert.equal(b.label, 'Alt');
  assert.deepEqual(b.documents[0].paw.channels.stroke, [[0, 100], [500, 900]]);
});

test('compare rows stay out', () => {
  const { beans } = referenceBeans({ ghosts: [ref('C:/clips/clip.OG.funscript', 'stroke', { compare: true })], stem: 'clip', fp });
  assert.deepEqual(beans, []);
});

test('same label twice: OG and OG 2; a name the pack holds already is skipped too', () => {
  const ghosts = [ref('C:/clips/clip.OG.funscript'), ref('D:/share/clip.OG.funscript')];
  let { beans } = referenceBeans({ ghosts, stem: 'clip', fp });
  assert.deepEqual(beans.map((b) => parseBean(b.text).label), ['OG', 'OG 2']);
  assert.deepEqual(beans.map((b) => b.name), ['clip.OG.bean', 'clip.OG 2.bean']);
  ({ beans } = referenceBeans({ ghosts: ghosts.slice(0, 1), stem: 'clip', fp, taken: new Set(['clip.og.bean']) }));
  assert.deepEqual(beans.map((b) => b.name), ['clip.OG 2.bean']);
});

test('an author with a link: the bean carries the name and the note says so', () => {
  const { beans, notes } = referenceBeans({ ghosts: [ref('C:/clips/clip.OG.funscript', 'stroke', { author: 'Scripter9 https://example.test' })], stem: 'clip', fp });
  assert.equal(parseBean(beans[0].text).author, 'Scripter9');
  assert.equal(notes.length, 1);
  assert.match(notes[0], /^clip\.OG\.funscript: /);
});
