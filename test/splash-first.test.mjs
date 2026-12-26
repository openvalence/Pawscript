// The splash shows while the app loads ("the splash screen is more of a flash screen": it sat inside the bundle it was to cover for).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), imports = (s) => [...s.matchAll(/^import (?:[^'"]*from )?['"]([^'"]+)['"]/gm)].map((m) => m[1]);

test('the entry imports the splash and its styles only; the app comes after, by itself', () => {
  const main = read('src/main.js');
  assert.deepEqual(imports(main), ['./ui/kit/theme.css', 'svelte', './app/Splash.svelte']);
  assert.match(main, /import\('\.\/start\.js'\)/);
  const deps = imports(read('src/app/Splash.svelte').match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^ {2}/gm, '')).filter((x) => x.endsWith('.js'));
  assert.deepEqual(deps, ['../ui/kit/dither-fx.js']);
  assert.deepEqual(imports(read('src/ui/kit/dither-fx.js')), [], 'and nothing heavy behind it');
});

test('no light flash before the page: the window, the page and the theme have one ground', () => {
  const bg = /--bg:\s+(#[0-9A-F]{6})/i.exec(read('src/ui/kit/theme.css'))[1];
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).app.windows[0].backgroundColor, bg);
  assert.match(read('index.html'), new RegExp(`html \\{ background: ${bg} \\}`));
});

test('a light profile starts light: the theme of the last run is on the page before the splash is drawn', () => {
  const main = read('src/main.js');
  assert.ok(main.indexOf("localStorage.getItem('pawscript.theme')") > 0 && main.indexOf("localStorage.getItem('pawscript.theme')") < main.indexOf('mount(Splash'));
  assert.match(read('src/app/core-commands.js'), /localStorage\.setItem\('pawscript\.theme', theme\)/);
});
