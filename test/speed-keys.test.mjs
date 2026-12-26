// paw-8cr0 (bug hunt #48): [ / ] walk the video player's own speed list, so from 0.025x / 0.05x '[' never speeds up and from
// 4x ']' never slows down (the commands had their own 0.1x..3x list). The real core commands on the real Player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && !url.includes('node_modules') && url.endsWith('.svelte.js')) {
      return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    }
    return next(url, ctx);
  },
});
globalThis.cancelAnimationFrame ??= () => {};
const { Player, RATES } = await import('../src/features/video/player.svelte.js');
const { coreFor } = await import('../src/app/core-commands.js');
const cmd = (id) => coreFor(['lanes']).find((c) => c.id === id);

test('[ is never faster and ] is never slower, from any rate the player offers', () => {
  const toasts = [], saved = {};
  const app = { settings: { get: (_k, d) => d, set: (k, v) => { saved[k] = v; } }, toast: (t) => toasts.push(t) };
  app.player = new Player(app);
  for (const r of RATES) {
    app.player.setRate(r);
    cmd('player.slower').run(app);
    assert.equal(app.player.rate, r === RATES[0] ? r : RATES[RATES.indexOf(r) - 1], `[ from ${r}x`);
    app.player.setRate(r);
    cmd('player.faster').run(app);
    assert.equal(app.player.rate, r === RATES.at(-1) ? r : RATES[RATES.indexOf(r) + 1], `] from ${r}x`);
    assert.equal(saved['player.rate'], app.player.rate);
    assert.equal(toasts.at(-1), `Speed ${app.player.rate}x`);
  }
});
