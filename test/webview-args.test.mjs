// The window makes no connection of its own: every webview has the switches that keep Edge's background services off the network
// (tauri.conf.json; README.md "Privacy" and docs/guide say so). dev/net-check.mjs measures it in the real window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { hostsOf } from '../dev/net-check.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const wins = JSON.parse(read('src-tauri/tauri.conf.json')).app.windows;

test('every window has the switches, with the defaults of wry they replace', () => {
  assert.ok(wins.length);
  for (const w of wins) {
    const a = w.additionalBrowserArgs ?? '';
    for (const s of ['--autoplay-policy=no-user-gesture-required', '--disable-background-networking', '--disable-component-update', '--edge-webview-disable-crash-reporting=1', '--no-proxy-server'])
      assert.ok(a.split(' ').includes(s), `${w.label} has ${s}`);
    for (const h of ['microsoft.com', 'skype.com', 'msn.com', 'bing.com']) assert.ok(/--host-resolver-rules="([^"]+)"/.exec(a)?.[1].split(', ').includes(`MAP *.${h} ~NOTFOUND`), `${w.label} looks up no name under ${h}`);
    const off = /--disable-features=(\S+)/.exec(a)?.[1].split(',') ?? [];
    // DnsOverHttpsUpgrade: with 1.1.1.1, 8.8.8.8 or the like as the PC's DNS server the engine would talk to that provider over https by itself
    for (const f of ['msWebOOUI', 'msPdfOOUI', 'msSmartScreenProtection', 'DnsOverHttpsUpgrade']) assert.ok(off.includes(f), `${w.label} switches ${f} off`);
    assert.equal(a.match(/--disable-features=/g).length, 1, 'one list of features: Chromium reads the last one only');
  }
});

test('no window is made anywhere else (it would not have them)', () => {
  const files = ['src', 'src-tauri/src'].flatMap((d) => readdirSync(new URL('../' + d, import.meta.url), { recursive: true }).map((f) => `${d}/${f}`)).filter((f) => /\.(rs|js|ts|svelte)$/.test(f));
  assert.ok(files.length > 100);
  for (const f of files) assert.doesNotMatch(read(f), /WebviewWindowBuilder|WebviewBuilder|new WebviewWindow\(|window\.open\(|documentPictureInPicture/, f);
});

test('the net log reader names the hosts and leaves this PC out', () => {
  const log = ['{"constants": {"logEventTypes":{"URL_REQUEST_START_JOB":1,"HOST_RESOLVER_MANAGER_REQUEST":2},"netError":{"ERR_NAME_NOT_RESOLVED":-105}},', '"events": [',
    '{"params":{"url":"http://localhost:5173/x"},"phase":1,"source":{"id":1,"type":1},"time":"1000","type":1},',
    '{"params":{"url":"https://edge.example.com/a?b=1"},"phase":1,"source":{"id":2,"type":1},"time":"3000","type":1},',
    '{"params":{"net_error":-105},"phase":2,"source":{"id":2,"type":1},"time":"3500","type":1},',
    '{"params":{"host":"https://quic.example.com:443"},"phase":1,"source":{"id":3,"type":2},"time":"4000","type":2}', '{"params":{"ur'].join('\n');
  assert.deepEqual(hostsOf(log).map((h) => [h.host, h.n, h.urls, h.err]), [['edge.example.com', 1, ['https://edge.example.com/a'], ['ERR_NAME_NOT_RESOLVED']], ['quic.example.com', 0, [], []]]);
});

test('a file the page fetches is never a data: address, which the packaged window refuses to fetch (the sample project)', async () => {
  const csp = JSON.parse(read('src-tauri/tauri.conf.json')).app.security.csp;
  assert.doesNotMatch(/connect-src ([^;]+)/.exec(csp)[1], /data:/);
  const inline = (await import('../vite.config.js')).default.build.assetsInlineLimit;
  for (const f of ['/sample/Pawscript sample.pawhistory/index.json', '/sample/x.funscript', '/src/features/machine/bodies/x.bin']) assert.equal(inline(f), false, f);
  assert.equal(inline('/src/features/machine/toys/img/x.webp'), undefined);
});
