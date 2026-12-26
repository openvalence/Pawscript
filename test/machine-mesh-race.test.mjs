// paw-23d4: the toy-mesh effect (MachinePanel.svelte ~181-215, run here from its own source text with stubs) writes
// meshCenter / toyPolarTab from a superseded load (toy A's fetch landing after toy B was picked) before it checks `gone`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/features/machine/MachinePanel.svelte', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('  $effect(() => {\n    const t = toyLib, key = entry.key, urls = meshUrls(key);');
const b = src.indexOf('    return () => { gone = true; };\n  });', a) + '    return () => { gone = true; };\n  });'.length;
assert.ok(a > 0 && b > a, 'found the mesh effect');
const body = src.slice(a, b);

test('a superseded library-mesh load does not leave its centerline / section on the newly picked lathed toy', async () => {
  let release;
  const env = { meshCenter: 'unset', toyPolarTab: 'unset', setToys: [], parsed: 0 };
  const fetch = () => new Promise((ok) => { release = () => ok({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }); });
  const make = new Function('env', 'fetch', `
    let toyLib, entry, sceneTick = 0, meshFailed = false, why2D = '', themeKey = '', meshTick = 0;
    const scene = { setToy: (m) => env.setToys.push(m.name) };
    const untrack = (f) => f();
    const meshUrls = (k) => (k === 'A' ? { bin: 'A.bin' } : null);
    const parseMesh = () => (env.parsed++, { name: 'meshA' }), restCenter = (m) => 'center of ' + m.name, straighten = () => {}, toyPolar = (m) => 'polar of ' + m.name;
    const latheMesh = (t) => ({ name: 'lathe ' + t.id });
    let effectFn;
    const $effect = (f) => { effectFn = f; };
    let meshCenter = null, toyPolarTab = null;
    ${body}
    return {
      run(toy, key) { toyLib = toy; entry = { key }; const c = effectFn(); env.meshCenter = meshCenter; env.toyPolarTab = toyPolarTab; return c; },
      read() { env.meshCenter = meshCenter; env.toyPolarTab = toyPolarTab; },
    };`);
  const eff = make(env, fetch);
  const cleanupA = eff.run({ id: 'A' }, 'A');           // pick library toy A: its .bin fetch is pending
  cleanupA();                                           // the owner picks toy B: the effect re-runs
  eff.run({ id: 'B' }, 'B');                            // B is lathed: meshCenter = null, toyPolarTab = null, setToy(lathe B)
  release();                                            // A's fetch lands
  await new Promise((r) => setTimeout(r, 20));
  eff.read();
  console.log('setToy calls:', env.setToys, '| meshCenter:', env.meshCenter, '| toyPolarTab:', env.toyPolarTab);
  assert.deepEqual(env.setToys, ['lathe B'], 'only B is in the scene');
  assert.equal(env.meshCenter, null, 'B (lathed) has no rest centerline');
  assert.equal(env.toyPolarTab, null, 'B (lathed) has no section table');
  assert.equal(env.parsed, 0, 'A, passed over before its file landed, is not parsed or straightened');
});
