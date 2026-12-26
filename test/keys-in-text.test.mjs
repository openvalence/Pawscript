// A message names a key by its command ({lanes.record}): the registry puts in the key it has now (V in the Blender keymap, R in the
// OFS one, or his own). Written by hand it went stale: the recorder's toast said R where the key is V.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Registry, guard } from '../src/app/commands.js';

test('fill: {command id} becomes its current key, its title when it has none; other braces stay', () => {
  let preset = 'blender', over = {};
  const r = new Registry({ getOverrides: () => over, getSetting: (k, d) => (k === 'keys.preset' ? preset : d) });
  r.register([
    { id: 'lanes.record', title: 'Record live', keys: ['V'], presetKeys: { ofs: ['R'] }, tip: 'Again ({lanes.record}) stops', run() {} },
    { id: 'range.in', title: 'Range in', keys: ['I'], run() {} }, { id: 'step', title: 'Step', keys: ['Shift+ArrowLeft'], run() {} },
    { id: 'x', when: guard(() => false, 'Set a range first ({range.in})'), run() {} }]);
  assert.equal(r.fill('{lanes.record} or pause finishes, {step} back, {a.b}.mp4'), 'V or pause finishes, Shift+← back, {a.b}.mp4');
  assert.equal(r.whyNot('x'), 'Set a range first (I)');
  assert.equal(r.get('lanes.record').tip, 'Again (V) stops');
  preset = 'ofs';
  assert.equal(r.fill('{lanes.record}'), 'R');
  over = { 'range.in': [] };
  assert.equal(r.whyNot('x'), 'Set a range first (“Range in”)');
});

test('placing points by hand: the empty script and the export message name the keys that do it (the number row does not, by default)', () => {
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  assert.match(src('app/project-commands.js'), /add a point with \{lanes\.addPoint\}/);
  const svelte = execFileSync('git', ['ls-files', 'src/*.svelte'], { encoding: 'utf8' }).split('\n').filter((f) => f && !f.includes('/_') && !f.startsWith('src/ui/kit/'));
  assert.deepEqual(svelte.filter((f) => /<Kbd keys="(?!Escape)/.test(src(f.slice(4)))), [], 'a key cap typed by hand');
});

// what the scan leaves out: keys of a mode that is on and no command's (the transforms' X / Y, Alt and Shift with a drag), Bottom / Top's L / R
const KEY = /(?<![\w.+'’}-])(?:(?:Ctrl|Alt)\+(?:Shift\+)?[A-Z]\b|Shift\+[A-Z]\b|[A-HJ-Z](?= (?:or|again|tracks|adds|re-tracks|finishes)\b)|(?<=\()(?:Shift\+|Ctrl\+|Alt\+)?[A-HJ-Z](?=\))|\(Tab\)|I ?\/ ?O(?= *\)|$| first)|I and O)/;
test('no toast or command reason has a key written by hand', () => {
  const bad = [];
  for (const f of execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' }).split('\n').filter((x) => /\.(js|svelte)$/.test(x) && !x.includes('/_') && x !== 'src/app/bug-report.js' /* Ctrl+C is Windows' */)) {
    readFileSync(new URL('../' + f, import.meta.url), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(line) || !/toast\??\.?\(|guard\(|Why\b|WHY\b|\bwhy: |\btip: |\bdoc: |\bNO_[A-Z]+ = |\.notice = |tooltip\(|\btitle: /.test(line)) return;
      for (const m of line.replace(/(?<!:)\/\/ .*$/, '').matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"([^"]*)"/g)) {
        const s = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, '§');
        if (/[a-z]{3} |^\w+ /.test(s) && s.includes(' ') && KEY.test(s)) bad.push(`${f}:${i + 1}: ${s.slice(0, 140)}`);
      }
    });
  }
  assert.deepEqual(bad, []);
});
