// The first-start page's facts (src/features/models/setup.js): the card found, the sizes, the whole download's and the unpack's progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardOf, cardWords, sizes, overall, unpackMeter, UNPACKED } from '../src/features/models/setup.js';
import { errorWords, isRuntime } from '../src/features/models/logic.js';

const probe = (name, runtime = 'runtime', adapters = []) => ({ name, runtime, vram: 8e9, adapters });
const only = (name, vram = 5e8, software = false) => ({ name: null, runtime: 'runtime', vram: 0, adapters: [{ vendor: 0, name, vram, software }] });

test('the card: what docs/guide/requirements.md lists runs the trackers, older ones do not, one in neither list is tried', () => {
  const kind = (p, s) => cardOf(p, s).kind;
  for (const n of ['NVIDIA GeForce GTX 1650', 'NVIDIA GeForce GTX 1660 Ti', 'NVIDIA GeForce RTX 2060', 'NVIDIA GeForce RTX 5090', 'NVIDIA RTX A4000', 'NVIDIA TITAN RTX', 'AMD Radeon RX 7600 XT', 'AMD Radeon RX 9070 XT', 'AMD Radeon RX 7900M']) assert.equal(kind(probe(n, /AMD/.test(n) ? 'runtime-rocm' : 'runtime')), 'ok', n);
  for (const n of ['NVIDIA GeForce GTX 1080 Ti', 'NVIDIA GeForce GTX 970', 'NVIDIA GeForce GT 1030', 'NVIDIA GeForce MX450', 'NVIDIA TITAN V', 'NVIDIA TITAN Xp', 'Quadro P4000', 'AMD Radeon RX 6800 XT', 'AMD Radeon RX 580 Series', 'AMD Radeon RX Vega', 'AMD Radeon VII']) assert.equal(kind(probe(n)), 'old', n);
  for (const n of ['AMD Radeon(TM) 890M Graphics', 'AMD Radeon(TM) 8060S Graphics', 'AMD Radeon(TM) Graphics']) assert.deepEqual([kind(probe(n)), kind(probe(n), 'runtime-rocm')], ['old', 'untested'], `${n}: no runtime is built for it`);
  for (const [n, rt] of [['NVIDIA T1000'], ['AMD Radeon PRO W7800', 'runtime-rocm']]) assert.equal(kind(probe(n, rt)), 'untested', n);
  assert.equal(kind(only('AMD Radeon 780M Graphics')), 'igpu');
  assert.equal(kind(only('AMD Radeon(TM) 760M'), 'runtime-rocm'), 'ok', 'the AMD runtime picked for it');
  assert.deepEqual(cardOf(only('Intel(R) UHD Graphics 770')), { kind: 'none', name: 'Intel(R) UHD Graphics 770', runs: false, small: false });
  assert.equal(cardOf(only('Microsoft Basic Render Driver', 0, true)).name, '', 'the software renderer is no card');
  assert.equal(cardOf(null).runs, true, 'no answer from the shell: nothing is taken away');
  assert.deepEqual(['ok', 'untested', 'igpu', 'old', 'none'].filter((k) => cardOf({ ok: probe('RTX 4090'), untested: probe('NVIDIA T1000'), igpu: only('Radeon 780M'), old: probe('GTX 1080'), none: only('Intel') }[k]).runs), ['ok', 'untested']);
});

test('the words for a card say its driver, or what works without one', () => {
  assert.match(cardWords(cardOf(probe('NVIDIA GeForce RTX 4090'))).lines[0], /580 or newer/);
  assert.match(cardWords(cardOf(probe('AMD Radeon RX 9070 XT', 'runtime-rocm')), true).lines[0], /Adrenalin 26\.11\.2/);
  const small = cardWords(cardOf({ ...probe('NVIDIA GeForce GTX 1650'), vram: 4156555264 })).lines.join(' ');
  assert.match(small, /^The trackers run on this card\..*4 GB of memory.*Out of video memory/, 'a 4 GB card is not told that everything runs');
  assert.equal(cardOf({ ...probe('NVIDIA GeForce RTX 2060'), vram: 6e9 }).small, false);
  const no = cardWords(cardOf(only('Intel(R) UHD Graphics')));
  assert.match(no.lines.join(' '), /Flow track.*Fusion track.*stay off/);
  assert.equal(cardWords(cardOf({ name: null, adapters: [] })).title, 'No graphics card');
});

test('the sizes agree with the requirements page: 5.2 GB and 7 GB on the disk with NVIDIA, 6.5 GB and 11 GB with AMD', () => {
  const m = JSON.parse(readFileSync(new URL('../src/features/models/manifest.json', import.meta.url), 'utf8')).models, of = (x) => x.files.reduce((n, f) => n + f.bytes, 0);
  const rows = (rt) => m.filter((x) => x.required && (!isRuntime(x) || x.id === rt)).map((x) => ({ id: x.id, runtime: isRuntime(x), bytes: of(x), whole: of(x) }));
  const nv = sizes(rows('runtime')), amd = sizes(rows('runtime-rocm')), gb = (n) => (n / 1e9).toFixed(1);
  assert.deepEqual([gb(nv.bytes), Math.round(nv.disk / 1e9), gb(amd.bytes), Math.round(amd.disk / 1e9)], ['5.2', 7, '6.5', 11]);
  assert.equal(nv.room, nv.bytes + UNPACKED.runtime, 'the zip lies beside what it unpacks to');
  const half = sizes([{ id: 'tapnext', runtime: false, bytes: 1e9, whole: 2.5e9 }]);
  assert.deepEqual([half.bytes, half.whole, half.room], [1e9, 2.5e9, 1e9], 'what an earlier try left is not fetched again');
});

test('one progress over every file: it goes on over a file\'s end, and a resumed download starts where it stopped', () => {
  const job = (done, total, x = {}) => ({ done, total, rate: 0, left: null, ...x });
  assert.equal(overall(10e9, 6e9, job(1e9, 4e9)).frac, 0.1);
  assert.equal(overall(10e9, 6e9, job(4e9, 4e9)).frac, 0.4);
  assert.equal(overall(10e9, 6e9, null).frac, 0.4, 'between two files');
  assert.equal(overall(10e9, 3e9, job(0, 1e9)).frac, 0.6, '2 GB of 3 GB were here: the first look of a resumed file counts what is left');
  assert.equal(overall(10e9, 6e9, job(1e9, 4e9, { rate: 1e8, left: 3e4 })).words, '1.0 GB of 10.0 GB · 100.0 MB/s · 1:30 left', 'the time is the whole download\'s');
  assert.equal(overall(10e9, 6e9, job(0, 4e9), 1e8).words, '0 KB of 10.0 GB · 100.0 MB/s · 1:40 left', 'a next file keeps the speed until it has its own');
});

test('the unpack is read from the drive: it only goes forward, and says nothing it cannot measure', () => {
  const step = unpackMeter(), total = UNPACKED.runtime;
  assert.deepEqual(step('checking', 100e9), { frac: null, words: '' });
  assert.equal(step('runtime', 100e9).frac, 0);
  assert.equal(step('runtime', 104e9).frac, 0, 'the older runtime goes first: the count starts from there');
  assert.equal(step('runtime', 104e9 - total / 2).frac, 0.5);
  assert.equal(step('runtime', 104e9 - total / 4).frac, 0.5, 'another program freed some: never back');
  assert.match(step('runtime', 104e9 - total / 2).words, /^2\.0 GB of about 4\.0 GB$/);
  assert.equal(step('runtime', 90e9).frac, 0.98, 'done is the shell\'s to say');
  assert.equal(step('code', 90e9).frac, 0.98);
  assert.equal(unpackMeter()('runtime', null).frac, null, 'no free space known: no number');
});

test('a file that failed its check is named, without its hashes', () => {
  assert.equal(errorWords({ code: 'hash_mismatch', message: `.cache/sam2/a.pt did not check out (5 bytes, SHA-256 ${'a'.repeat(64)}; the manifest says 5 bytes, ${'b'.repeat(64)}): it was deleted, Download again` }), 'a.pt did not check out and was deleted. Download it again');
});
