// paw-trjh: opening Groups (G) docked its toolbar beside the video and shrank / moved the picture under the pointer. The dock
// now lies over the stage's left edge (absolutely placed in the stage), taking no room. paw-i5qx: it is a slim translucent bar
// (no wide panel, no Arm palette) that fades and lets the pointer through while a stroke is in progress. The real-window
// geometry check is dev/groups-dock-check.mjs ("the picture stays put"); this guards the compiled CSS and the placement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';

const src = readFileSync(new URL('../src/features/tracking/GroupsOverlay.svelte', import.meta.url), 'utf8');
const css = compile(src, { filename: 'GroupsOverlay.svelte', css: 'external' }).css.code;
const rule = (sel) => css.match(new RegExp(sel + '\\.svelte-[\\w-]+\\s*\\{([^}]*)\\}'))?.[1] || '';

test('the Groups bar is absolutely placed (takes no room beside the stage), slim and see-through', () => {
  const r = rule('\\.gdock');
  assert.match(r, /position:\s*absolute/);
  assert.match(r, /left:\s*0/);
  assert.ok(+r.match(/min-width:\s*calc\(var\(--tb-w,\s*(\d+)px\)\s*\+\s*(\d+)px\)/)?.slice(1).reduce((a, b) => +a + +b) <= 44, 'at most 44 px wide (paw-gj8y: from the button width)');
  assert.match(r, /background:\s*color-mix\([^;]*transparent\)/, 'a translucent background');
});

test('while a stroke is in progress it fades and lets the pointer through', () => {
  assert.match(css, /\.painting[^{]*\.gdock[^{]*\{[^}]*opacity:\s*\.\d+;\s*pointer-events:\s*none/);
  assert.match(src, /const painting = \$derived\(!!G\.draft/);
});

test('it is moved onto the stage, not into the stage row before it; no Arm palette', () => {
  assert.doesNotMatch(src, /insertBefore\(node, st\)/);
  assert.match(src, /\?\.append\(node\)/);
  assert.doesNotMatch(src, /data-testid="groups-parts"|'Arm'/);
});

test('paw-q3ad: a short stage wraps the bar into columns (never a hidden scroll); the cards and the hint keep clear of it', () => {
  const r = rule('\.gdock');
  assert.match(r, /flex-wrap:\s*wrap/);
  assert.doesNotMatch(r, /overflow:[^;]*auto/, 'no scrolling bar');
  assert.match(rule('\.gside'), /left:\s*calc\(var\(--gdock-w/, 'the cards start after the bar, however wide');
  const ns = readFileSync(new URL('../src/features/onboard/NextStep.svelte', import.meta.url), 'utf8');
  // Dec 23: the hint left the picture for a row of its own under the top bar, so nothing on the stage has to keep clear of it
  assert.match(ns, /querySelector\('\[data-hint-row\]'\)\?\.append\(node\)/, 'the hint puts itself in the shell\'s row');
  assert.match(readFileSync(new URL('../src/app/Shell.svelte', import.meta.url), 'utf8'), /data-hint-row/, 'which the shell has');
  assert.doesNotMatch(ns, /position:\s*absolute|--ob-h/, 'and is not on the stage');
});

test('a short stage: nothing beside the bar spills onto the hint; the seed bar gives way last (paw-s7lh: fixed height while another card can shrink)', () => {
  assert.match(css, /\.gside\.svelte-[\w-]+\s*\{\s*max-height:\s*calc\(100% - 8px - var\(--ob-h[^}]*overflow:\s*hidden auto/, 'the side column stops above the hint and scrolls what still does not fit (the labels button, the armed chip)');
  const shrink = (sel) => +(css.match(new RegExp('\\.gside\\.svelte-[\\w-]+ > ' + sel + ':where\\(\\.svelte-[\\w-]+\\)\\s*\\{([^}]*)\\}'))?.[1].match(/flex-shrink:\s*(\d+)/)?.[1] ?? NaN);
  const card = shrink('\\.card'), sbar = shrink('\\.sbar');
  assert.ok(sbar >= 1, `the seed bar may shrink (flex-shrink ${sbar})`);
  assert.ok(card >= 100 * sbar, `the other cards (the notes card) give way first (flex-shrink ${card} against the seed bar's ${sbar})`);
  const r = rule('\\.sbar');
  assert.match(r, /height:\s*82px/);
  assert.doesNotMatch(r, /flex:/, 'its flex comes from the side column (.gside > .sbar), never flex: none');
});

test('the side column scrolls by the wheel (never zooms the picture), with no bar, and keeps room for its children\'s focus rings', () => {
  assert.match(src, /<div class="gside" onwheel=\{\(e\) => e\.stopPropagation\(\)\}>/, 'the wheel stops at the column, as the picker\'s (the stage zooms on a wheel)');
  const r = css.match(/\.gside\.svelte-[\w-]+\s*\{\s*max-height[^}]*\}/)?.[0] || '';
  assert.match(r, /scrollbar-width:\s*none/, 'no bar: the seed bar keeps its width, the column never widens');
  assert.match(r, /padding:\s*var\(--gpad\)/, 'room inside the clip for a focus ring');
  assert.match(r, /box-sizing:\s*content-box/, 'the caps are the content\'s: the padding never narrows the seed bar or shortens the column (theme.css sets border-box on *)');
  assert.match(r, /scroll-padding:\s*var\(--gpad\)/, 'a child focused by keys scrolls in with its ring, not to the clip edge');
  assert.match(css, /\.gside\.svelte-[\w-]+ > \*\s*\{\s*pointer-events:\s*auto/, 'every child takes the pointer, a Kit component (the labels button, no scope class) too: never > *:where(.svelte-…)');
  assert.match(css, /\.painting\.svelte-[\w-]+ \.gside[^{]* > \*\s*\{\s*pointer-events:\s*none/, 'and lets it through while painting');
  assert.match(rule('\\.gside'), /--gpad:\s*calc\(var\(--ring-w\) \+ var\(--ring-offset\)\)[^}]*left:\s*calc\([^;]*- var\(--gpad\)\);\s*top:\s*calc\(4px - var\(--gpad\)\)/, 'its offsets pulled in to match');
});
