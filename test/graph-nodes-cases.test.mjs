// Per-node behavior of the signal nodes (lib/six-axis.js runs them): the numbers it relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/lib/gen/util.js';
import { gridFor, makeSignal, sampleScript } from '../src/lib/graph/types.js';
import { testRegistry, makeSnapshot, buildGraph, run, randomSignal, DUR } from './graph-nodes-fixtures.mjs';

const reg = testRegistry();
const FXTYPE = (v) => (typeof v === 'number' ? 'fx.number' : v && v.v ? 'fx.signal' : Array.isArray(v) && v.length && 'at' in v[0] ? 'fx.script' : 'fx.spans');

/** Evaluate one node: inputs { port: value }, -> { values (port -> value), diags, status }. */
function evalNode(type, inputs = {}, { params = {}, byKind, snap = makeSnapshot(1), range = null, rate = 50 } = {}) {
  snap.fx = {};
  const specs = [{ id: 'n', type, params, byKind }], links = [];
  for (const [port, v] of Object.entries(inputs)) {
    snap.fx[port] = v;
    specs.push({ id: 'i_' + port, type: FXTYPE(v), params: { key: port } });
    links.push(['i_' + port, 'value', 'n', port]);
  }
  const g = buildGraph(reg, specs, links, { rate });
  const { res } = run(reg, g, snap, { targets: ['n'], range });
  const values = {};
  for (const [k, v] of res.values) if (k.startsWith('n:')) values[k.slice(2)] = v;
  return { values, diags: res.diags.filter((d) => d.node === 'n'), status: res.status.get('n') };
}
const sig = (f, dt = 20, t1 = DUR) => { const g = gridFor({ t0: 0, t1 }, dt), s = makeSignal(g.i0, g.n, dt); for (let k = 0; k < g.n; k++) s.v[k] = f(k * dt); return s; };
const at = (s, t) => s.v[Math.round(t / s.dt) - s.i0];

test('sig.fillGaps bridges short gaps only', () => {
  const s = sig((t) => ((t > 1000 && t < 1200) || (t > 5000 && t < 7000) ? NaN : t / 100));
  const r = evalNode('sig.fillGaps', { signal: s }, { params: { maxGapMs: 500 } }).values.signal;
  assert.ok(Math.abs(at(r, 1100) - 11) < 1e-4);
  assert.ok(Number.isNaN(at(r, 6000)));
  const h = evalNode('sig.fillGaps', { signal: s }, { params: { maxGapMs: 500, mode: 'hold' } }).values.signal;
  assert.equal(at(h, 1100), 10);
});

test('sig.toScript puts actions on the extremes of a sine, sub-sample refined', () => {
  const s = sig((t) => 50 + 40 * Math.cos((2 * Math.PI * t) / 1010)); // period 1010 ms: extremes off the 20 ms grid
  const out = evalNode('sig.toScript', { signal: s }, { params: { minProminence: 10 } }).values.script;
  const tops = out.filter((a) => a.pos >= 89), bottoms = out.filter((a) => a.pos <= 11);
  assert.ok(tops.length > 50 && bottoms.length > 50);
  for (const a of tops.slice(1, 20)) { const k = Math.round(a.at / 1010); assert.ok(Math.abs(a.at - k * 1010) <= 2, `top at ${a.at}`); }
  for (const a of bottoms.slice(1, 20)) { const k = Math.round((a.at - 505) / 1010); assert.ok(Math.abs(a.at - (505 + k * 1010)) <= 2, `bottom at ${a.at}`); }
});

test('sig.toScript gaps: hold keeps the last value until data returns', () => {
  const s = sig((t) => (t > 10000 && t < 12000 ? NaN : 50 + 40 * Math.sin(t / 300)), 20, 20000);
  const brk = evalNode('sig.toScript', { signal: s }, { params: { gaps: 'break' } }).values.script;
  const hold = evalNode('sig.toScript', { signal: s }, { params: { gaps: 'hold' } }).values.script;
  assert.equal(hold.length, brk.length + 1);
  const i = hold.findIndex((a) => a.at > 10000);
  assert.equal(hold[i].pos, hold[i - 1].pos); // flat across the gap
});

test('sig.smooth is zero-phase and keeps gaps', () => {
  const pulse = sig((t) => (t === 10000 ? 100 : t > 20000 && t < 21000 ? NaN : 0));
  for (const method of ['gaussian', 'moving', 'savgol', 'onepole']) {
    const r = evalNode('sig.smooth', { signal: pulse }, { params: { method, windowMs: 400 } }).values.signal;
    assert.ok(Math.abs(at(r, 9900) - at(r, 10100)) < 1e-4, `${method} symmetric`);
    assert.ok(Number.isNaN(at(r, 20500)), `${method} keeps the gap`);
  }
});

test('nodes never mutate their inputs (typed arrays included)', () => {
  const rng = mulberry32(4), s = randomSignal(rng), copy = Float32Array.from(s.v);
  for (const def of reg.list().filter((d) => d.type.startsWith('sig.'))) {
    const ins = {};
    for (const p of reg.portsOf({ type: def.type }).ins) if (p.type === 'signal' && (p.required || p.name === 'a')) ins[p.name] = s;
    if (!Object.keys(ins).length) continue;
    evalNode(def.type, ins);
  }
  assert.deepEqual(s.v, copy);
  const script = sampleScript([{ at: 0, pos: 0 }, { at: 100, pos: 100 }], gridFor({ t0: 0, t1: 100 }, 20));
  assert.ok(script.v.length === 6);
});
