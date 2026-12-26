// Looks (paw-bmlb6.2): lib/fx-looks.js, pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, LOOK_KINDS, GROUPS, groupOf, findLook, looksFor, defaultLook, applyLook, isLook, lookState, lookFrom, lookKind, cleanLook, readLooks, looksText, parseLooks, searchLooks, previewOf, idleOn } from '../src/lib/fx-looks.js';
import { FX_KINDS, SPURT_PRESETS, fxSchema, applyFx } from '../src/lib/fx.js';

const L = (id) => findLook(id);
// what lib/fx.js plays of a look beyond its params: a key it does not know yet draws as the plain look, so it is not compared
const zig = Array.from({ length: 11 }, (_, k) => ({ at: k * 500, pos: k % 2 ? 90 : 10 })), plain = (kind, more) => JSON.stringify(applyFx(zig, [{ id: 'x', kind, t0: 0, t1: 5000, params: {}, ...more }]));
const PLAYS = { only: plain('amplitude', { only: { every: 3 } }) !== plain('amplitude'), drive: plain('slap', { drive: { bounce: { src: 'size', lo: 0, hi: 0.2 } } }) !== plain('slap'),
  env: plain('amplitude', { env: [[0, 0], [1, 1]] }) !== plain('amplitude'), path: plain('insertion', { params: { path: [[0, null], [0.5, 90], [1, 0]] } }) !== plain('insertion') };

test('the table: every kind a person places has looks, each valid data, each tile a picture of its own', () => {
  const offered = Object.entries(FX_KINDS).filter(([, k]) => !k.system && !k.retired).map(([k]) => k).sort();
  assert.deepEqual([...new Set(Object.keys(LOOK_KINDS).map((k) => (k === 'tie' || k === 'untie' ? 'knotting' : k)))].sort(), offered);
  assert.equal(new Set(LOOKS.map((l) => l.id)).size, LOOKS.length);
  for (const g of GROUPS) assert.ok(LOOKS.some((l) => groupOf(l) === g.id), g.id);
  const seen = new Map();
  for (const l of LOOKS) {
    assert.ok(l.tip.length <= 60 && !/[.]$/.test(l.tip), `${l.id}: ${l.tip}`);
    if (l.kind === 'wriggle' && l.params.count !== undefined && !fxSchema('wriggle').some((x) => x.key === 'count')) continue;   // lib/fx.js has no count yet
    const c = cleanLook({ ...l, id: 'own/x' }), at = l.kind === 'nudge' ? {} : null;
    assert.deepEqual(c.params ?? {}, { ...l.params, ...at }, `${l.id}: its params are in the schema and its ranges`);
    assert.deepEqual([c.only, c.drive, c.env], [l.only, l.drive, l.env], l.id);
    assert.ok(looksFor(l.kind).length <= 6, l.kind);
    if (['only', 'drive', 'env'].some((k) => l[k] && !PLAYS[k]) || (l.params.path && !PLAYS.path)) continue;
    const p = previewOf(l), pic = `${l.kind}|${JSON.stringify(p.after)}`;
    assert.notDeepEqual(p.after, p.before, `${l.id} changes its sample`);
    assert.ok(!seen.has(pic), `${l.id} looks like ${seen.get(pic)}`);
    seen.set(pic, l.id);
  }
  assert.deepEqual(SPURT_PRESETS.slice(1).map((s) => findLook(`spurt/${s.id}`)?.params), SPURT_PRESETS.slice(1).map((s) => s.params), 'the spurt presets, one copy');
});

test('applying: the kind is described in full; span, mask answer, pulse edits and where the pop sits stay', () => {
  const e = { id: 'a', kind: 'throbbing', t0: 100, t1: 9000, on: 'm', link: 'l', muted: true, mask: { t0: 100, t1: 9000, twitches: [] }, params: { beat: 'mask', edits: [{ from: null, to: 500 }], maskFrom: '3:penis', amount: 33, jitter: 0.2, envIn: 0.4 } };
  const n = applyLook(e, L('throbbing/slow'));
  assert.deepEqual(n.params, { beat: 'even', edits: e.params.edits, maskFrom: '3:penis', envIn: 0.4, ...L('throbbing/slow').params });
  assert.deepEqual([n.id, n.t0, n.t1, n.on, n.link, n.muted, n.mask, n.look], ['a', 100, 9000, 'm', 'l', true, e.mask, 'throbbing/slow']);
  const tie = { id: 't', kind: 'knotting', t0: 0, t1: 3000, params: { mode: 'single', popAt: 0.5, press: 40 } };
  assert.deepEqual(applyLook(tie, L('tie/stay')).params, { mode: 'single', popAt: 0.5, pullOut: 0, settle: 0.35 });
  assert.equal(applyLook(tie, L('knotting/big')), tie, 'a look of another kind: nothing');
  assert.equal(lookKind({ kind: 'knotting', params: { mode: 'unknot' } }), 'untie');
  const nudge = { id: 'n', kind: 'nudge', t0: 0, t1: 2000, params: { at: 1000, dms: 30 } };
  assert.deepEqual(applyLook(nudge, L('nudge/out')).params, { at: 1000, dpos: 25 });
});

test('which strokes, Driven by and the strength over the span: a look brings them, the next one takes only those away', () => {
  const plain = { id: 's', kind: 'slap', t0: 0, t1: 9000, params: {} }, fourth = applyLook(plain, { id: 'x/a', kind: 'slap', name: 'a', only: { every: 4 } });
  assert.deepEqual(fourth.only, { every: 4 });
  const other = applyLook({ id: 'b', kind: 'amplitude', t0: 0, t1: 9000, params: {} }, L('amplitude/alternate'));
  assert.equal(other.only.every, 2);
  assert.equal(applyLook(other, L('amplitude/bigger')).only, undefined, 'the look\'s own goes with it');
  assert.deepEqual(applyLook({ ...fourth, only: { every: 3 } }, L('slap/hips')).only, { every: 3 }, 'his stays');
  const old = { ...plain, params: { strengthFrom: 'part:hips', strengthLo: 0.5 } };
  assert.deepEqual(applyLook(old, L('slap/soft')).params.strengthFrom, 'part:hips');
  const driven = applyLook({ ...old, kind: 'flick' }, L('flick/by-size'));
  assert.ok(driven.drive.bounce && !('strengthFrom' in driven.params), 'its own drive in place of the older strength source');
  const up = applyLook({ id: 'a', kind: 'amplitude', t0: 0, t1: 9000, params: {} }, L('amplitude/build'));
  assert.deepEqual(up.env, L('amplitude/build').env);
  assert.equal(applyLook(up, L('amplitude/shallow')).env, undefined);
  assert.deepEqual(applyLook({ ...up, env: [[0, 1], [1, 0.5]] }, L('amplitude/shallow')).env, [[0, 1], [1, 0.5]], 'his curve stays');
});

test('is it still that look: "Tongue", "Tongue, changed", none', () => {
  for (const l of LOOKS) {
    const e = applyLook({ id: 'x', kind: l.kind === 'tie' || l.kind === 'untie' ? 'knotting' : l.kind, t0: 0, t1: 9000, params: l.kind === 'tie' ? { mode: 'single', popAt: 0.5 } : l.kind === 'untie' ? { mode: 'unknot', popAt: 0.5 } : {} }, l);
    assert.deepEqual([lookState(e).look?.id, lookState(e).changed], [l.id, false], l.id);
  }
  const e = applyLook({ id: 'w', kind: 'wriggle', t0: 0, t1: 9000, params: {} }, L('wriggle/fine'));
  assert.equal(lookState({ ...e, params: { ...e.params, slip: 9 } }).changed, true);
  assert.equal(lookState({ ...e, only: { every: 2 } }).changed, true);
  assert.equal(lookState({ ...e, t0: 500 }).changed, false);
  assert.equal(lookState({ id: 'w', kind: 'wriggle', t0: 0, t1: 9000, params: {} }).look.id, 'wriggle/tongue', 'one made before looks');
  assert.equal(lookState({ id: 'w', kind: 'wriggle', t0: 0, t1: 9000, params: { slip: 9 } }).look, null);
});

test('his own: saved, on it at once, first in the list, the default when he says so', () => {
  const e = { id: 'w', kind: 'wriggle', t0: 0, t1: 9000, look: 'wriggle/tongue', params: { slip: 9, strengthFrom: 'part:hips', strengthLo: 0.2 }, only: { every: 2 } };
  const mine = lookFrom(e, { id: 'own/a', name: '  My   lick ' });
  assert.equal(mine.name, 'My lick');
  assert.equal(mine.params.slip, 9);
  assert.deepEqual(mine.only, { every: 2 });
  assert.equal(Object.values(mine.drive)[0].src, 'part:hips', 'the older strength source as a drive');
  const on = { ...e, look: 'own/a' };
  assert.deepEqual(lookState(on, [mine]), { look: mine, changed: false });
  assert.equal(looksFor('wriggle', [mine])[0], mine);
  assert.equal(defaultLook('wriggle', { wriggle: 'own/a' }, [mine]), mine);
  assert.equal(defaultLook('wriggle', { wriggle: 'own/gone' }, [mine]).id, 'wriggle/tongue');
  assert.equal(defaultLook('wriggle', { wriggle: 'slap/soft' }).id, 'wriggle/tongue', 'another kind\'s id');
  assert.equal(lookFrom({ ...e, params: { strengthFrom: 'sam:4:2' } }, { id: 'own/b', name: 'x' }).drive, undefined, 'a run lives in one project');
});

test('looks from a file: only valid data comes in, held to the schema', () => {
  const s = fxSchema('wriggle').find((x) => x.key === 'slip');
  const c = cleanLook({ id: 'own/a', kind: 'wriggle', name: 'A', params: { slip: 1e9, dir: 'sideways', evil: 1, rate: '7' }, only: { every: 99, dir: 'in', chance: 2 }, drive: { slip: { src: 'thrust', lo: -4, hi: 99 }, rate: { src: 'javascript:1', lo: 0, hi: 1 } }, env: [[0, 0], [0.5, 3]], t0: 5 });
  assert.deepEqual(c, { id: 'own/a', kind: 'wriggle', name: 'A', params: { slip: s.max }, only: { dir: 'in' }, drive: { slip: { src: 'thrust', lo: 0, hi: 3 } } });
  for (const bad of [null, 5, [], {}, { id: 'a b', kind: 'wriggle', name: 'x' }, { id: 'a', kind: 'join', name: 'x' }, { id: 'a', kind: 'constructor', name: 'x' }, { id: 'a', kind: 'wriggle', name: ' ' }]) assert.equal(cleanLook(bad), null, JSON.stringify(bad));
  assert.deepEqual(readLooks('nope'), []);
  assert.equal(readLooks([c, c, { ...c, id: 'wriggle/tongue' }]).length, 1, 'one per id, never a built-in\'s');
  assert.deepEqual(cleanLook({ id: 'p', kind: 'insertion', name: 'x', params: { path: [[0, null], [0.4, 60], [1, 0]] } }).params.path, [[0, null], [0.4, 60], [1, 0]]);
  assert.equal(cleanLook({ id: 'p', kind: 'insertion', name: 'x', params: { path: [[0.4, 60], [0.2, 0]] } }).params, undefined);
  assert.deepEqual(parseLooks(looksText([c, { id: 'x' }])), { looks: [c], bad: 1 });
  assert.throws(() => parseLooks('{"a":1}'), /no looks/);
  assert.throws(() => parseLooks('<html>'), /not JSON/);
});

test('search: name, other words, what it does; the best first', () => {
  const ids = (q) => searchLooks(LOOKS, q).map((l) => l.id);
  assert.equal(ids('tongue')[0], 'wriggle/tongue');
  assert.ok(ids('cumshot').includes('orgasm/band') && ids('cumshot').includes('spurt/one'));
  assert.ok(ids('heartbeat')[0] === 'throbbing/heart');
  assert.ok(ids('dwell').length >= 2 && ids('dwell').every((id) => id.startsWith('shape/')));
  assert.ok(ids('knot').some((id) => id.startsWith('tie/')));
  assert.deepEqual(ids('zzz'), []);
});

test('does it do anything here: no room on fast strokes is told apart from nothing to do', () => {
  const at = (half) => Array.from({ length: 41 }, (_, k) => ({ at: k * half, pos: k % 2 ? 90 : 10 })), on = (kind, id, half) => idleOn(at(half), applyLook({ id: 'x', kind, t0: 0, t1: 40 * half, params: {} }, L(id)));
  assert.equal(on('slap', 'slap/hips', 600), '');
  assert.equal(on('slap', 'slap/hips', 150), 'fast');
  assert.equal(on('slap', 'slap/quick', 220), '', 'the one made for fast strokes');
  assert.equal(on('speedLimit', 'speedLimit/400', 600), 'none');
});

test('a look keeps which random draws a number follows: it plays as the modifier it was saved from, unchanged', () => {
  const strokes = Array.from({ length: 60 }, (_, k) => ({ at: k * 400, pos: k % 2 ? 90 : 10 }));
  const e = { id: 'a', kind: 'bumping', t0: 2000, t1: 20000, params: {}, drive: { bounce: { src: 'random', lo: 0, hi: 2, seed: 7 } } };
  const look = lookFrom(e, { id: 'own-1', name: 'Mine' }), on = applyLook({ id: 'a', kind: 'bumping', t0: 2000, t1: 20000, params: {} }, look);
  assert.equal(look.drive.bounce.seed, 7);
  assert.deepEqual(applyFx(strokes, [on]), applyFx(strokes, [e]));
  assert.equal(lookState(on, [look]).changed, false);
  assert.equal(cleanLook({ ...look, drive: { bounce: { src: 'random', lo: 0, hi: 2, seed: 'x' } } }).drive.bounce.seed, undefined);
});

test('every 2nd stroke from the first is the same however it is written: no "changed", and the next look takes it away', () => {
  const look = LOOKS.find((l) => l.only?.every && !l.only.first), plain = looksFor(look.kind, []).find((l) => !l.only && !l.drive && !l.env);
  const e = applyLook({ id: 'a', kind: look.kind, t0: 0, t1: 9000, params: {} }, look), back = { ...e, only: { ...look.only, first: 0 } };   // the Strokes row there and back
  assert.equal(lookState(back).changed, false);
  assert.equal(applyLook(back, plain).only, undefined);
});

test('a look saved from a modifier with a drawn curve keeps Weaker on small strokes', () => {
  const e = { id: 'a', kind: 'offset', t0: 0, t1: 4000, params: { amount: -20, follow: 1 }, env: [[0, 1], [0.5, 0.6], [1, 1]] }, look = lookFrom(e, { id: 'own/a', name: 'Mine' });
  assert.equal(look.params.follow, 1);
  assert.ok(isLook(e, look), 'not "changed" right after saving');
  const base = Array.from({ length: 12 }, (_, i) => ({ at: i * 350, pos: 50 + (i % 2 ? 1 : -1) * (i < 6 ? 30 : 6) }));
  assert.deepEqual(applyFx(base, [applyLook({ ...e, params: {}, env: undefined }, look)]), applyFx(base, [e]));
  assert.ok(!isLook({ ...e, params: { amount: -20 } }, look), 'without it, it is another one');
});
