// paw-23d4: the Machine panel asked "time to take the knot again" anew only when `${sim.key}|${script.length}|t/500`
// changed. A point dragged (same count) changes the answer but not that key: the readout kept the old one. The panel's
// ask runs here from its own source text (its state lines and the block in frame(), stubbed around).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/features/machine/MachinePanel.svelte', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const lines = src.split('\n'), state = lines.filter((l) => /^ {2}let .*\b(ttrKey|ttrTimer) = /.test(l)).join('\n');
const a = src.indexOf('    const key = `${sim.key}'), endMark = '    if (!knot) { ttr = null; ttrGen++; }\n', b = src.indexOf(endMark, a) + endMark.length;
assert.ok(state && a > 0 && b > a, 'found the ttr ask');

/** frame()'s ask with its inputs stubbed: ask(script, t) -> how many times the worker was asked so far. */
function panel() {
  const asked = [];
  const ask = new Function('asked', `
    const $state = (v) => v, app = { player: { playing: false } }, pl = app.player, knot = {}, pv = null, fctx = {};
    const copyState = (s) => ({ ...s }), setTimeout = (f) => { f(); return 1; }, clearTimeout = () => {}, now = 0;
    const off = { ready: (st, script) => { asked.push(script); return new Promise(() => {}); } };
    const sim = { key: 'setup|P' };
    let ttr = null;
    ${state}
    return (script, t) => { const s = { t }; ${src.slice(a, b)} return asked.length; };`)(asked);
  return ask;
}
const mk = (deep) => { const s = []; for (let k = 0; k < 40; k++) s.push({ at: k * 1000, pos: 100 }, { at: k * 1000 + 500, pos: k >= 32 ? deep : 70 }); return s; };

test('a point drag (same count, same times) while paused asks for the time to ready again', () => {
  const ask = panel(), before = mk(70), after = mk(10);
  assert.equal(ask(before, 40000), 1);
  assert.equal(ask(before, 40000), 1, 'nothing changed: not asked again');
  assert.equal(ask(after, 40000), 2, 'the edited script is asked about');
});
