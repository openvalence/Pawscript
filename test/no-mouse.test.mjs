// What a person without a mouse, with a screen reader or on the light theme needs from every component, read from the sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (/^(_demo|_gallery|docs)$/.test(e.name) ? [] : files(join(d, e.name))) : /\.(svelte|css)$/.test(e.name) ? [join(d, e.name)] : []));
const all = files(root).map((f) => ({ f: f.slice(root.length).replace(/\\/g, '/'), src: readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '') }));
/** The opening tag at i: a > inside {…} or a quoted value does not end it. */
function tagAt(s, i) {
  let depth = 0, q = '';
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (q) { if (c === q) q = ''; } else if (c === '"' || (depth && (c === "'" || c === '`'))) q = c;
    else if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && !depth) return s.slice(i, j + 1);
  }
  return s.slice(i);
}

test('a panel over a view that is a dialog closes on Escape', () => {
  const bad = [];
  for (const { f, src } of all) {
    if (/^(ui\/kit\/|features\/help\/HelpCard|features\/tracking\/GroupsPicker)/.test(f)) continue;   // the kit's own, the help card (a window listener), the part picker (the command tracking.groupsClose)
    for (const m of src.matchAll(/<div\b(?=[^>]*role="dialog")/g)) if (!/onkeydown=|\{onkeydown\}/.test(tagAt(src, m.index))) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('the toy importer: the focus comes in and goes back, the length has keys', () => {
  const { src } = all.find((x) => x.f === 'features/machine/ToyImport.svelte');
  assert.match(tagAt(src, src.indexOf('<canvas')), /role="slider".*tabindex="0".*aria-valuenow=.*onkeydown=/s);
  assert.match(src, /opener\.focus\(/);
  assert.match(src, /\$effect\(\(\) => \{ trace; .*el\.focus\(/);
});

test('a button whose face is only a sign (×) has a name', () => {
  const bad = [];
  for (const { f, src } of all) for (const m of src.matchAll(/<(button|Button)\b/g)) {
    const tag = tagAt(src, m.index);
    if (/\blabel=|aria-label=|aria-labelledby=|\{\.\.\./.test(tag) || tag.endsWith('/>')) continue;
    const face = src.slice(m.index + tag.length, src.indexOf(`</${m[1]}>`, m.index)).trim();
    if (/^[^\p{L}\p{N}<{]+$/u.test(face)) bad.push(`${f}: ${face} ${tag.slice(0, 120)}`);
  }
  assert.deepEqual(bad, []);
});

test('words never take the fill colors: --warn is 1.8:1 and --ok 3.4:1 on the light theme, their text is --warn-ink, --ok-ink, --bad-ink', () => {
  const bad = [];
  for (const { f, src } of all) if (!f.startsWith('features/labeling/'))   /* its marks stand on pictures */ for (const m of src.matchAll(/(?<![-\w])color:\s*var\(--(warn|ok|bad)[,)]/g)) bad.push(`${f}: ${m[0]}`);
  assert.deepEqual(bad, []);
});

test('words a person has to read are not in the inks for disabled and decorative things (--tx-ghost is about 3:1, --tx-faint under 2:1)', () => {
  const WORDS = {
    'app/LibraryMany.svelte': ['.n '], 'features/graph/Palette.svelte': ['.gpal-types b '], 'features/machine/StrokeWindow.svelte': ['.swro .u '],
    'features/tracking/ScenesPanel.svelte': ['.st '], 'features/tracking/TrackerDock.svelte': ['.row.off .nm, .row.off .r '],
    'features/tracking/TrackingLane.svelte': ['.empty ', '.pick .lbl '], 'features/video/Simulator.svelte': ['.lim '],
  };
  for (const [f, sels] of Object.entries(WORDS)) for (const sel of sels) {
    const { src } = all.find((x) => x.f === f), i = src.indexOf(`  ${sel}{`);
    assert.ok(i > 0, `${f}: no rule ${sel}`);
    assert.doesNotMatch(src.slice(i, src.indexOf('}', i)), /[^-]color:\s*var\(--tx-(ghost|faint)/, `${f} ${sel}`);
  }
});

test('a text field of the character cards says what it is for, not only "which" or "hex"', () => {
  const { src } = all.find((x) => x.f === 'features/tracking/CharacterCards.svelte');
  const bad = [...src.matchAll(/<TextField\b/g)].map((m) => tagAt(src, m.index)).filter((t) => !/\blabel=/.test(t)).map((t) => t.slice(0, 90));
  assert.deepEqual(bad, []);
});
