import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mediaUrl, readUrl } from '../src/lib/media-url.js';

globalThis.window = { __TAURI_INTERNALS__: { convertFileSrc: (p) => 'asset:' + p } };

test('a video comes from the shell\'s server where there is one; everything else, and Windows, through the asset protocol', () => {
  assert.equal(mediaUrl('C:\\v\\a.mp4'), 'asset:C:\\v\\a.mp4');
  globalThis.__PAW_MEDIA__ = 'http://127.0.0.1:4/t/';
  assert.equal(mediaUrl('/v/a b #1 100%.MP4'), 'http://127.0.0.1:4/t/%2Fv%2Fa%20b%20%231%20100%25.MP4');
  assert.equal(mediaUrl('/v/thumb.webp'), 'asset:/v/thumb.webp');
  assert.equal(readUrl(mediaUrl('/v/a b #1 100%.MP4')), 'asset:/v/a b #1 100%.MP4');
  assert.equal(readUrl('asset:/v/x.mp4'), 'asset:/v/x.mp4');
  delete globalThis.__PAW_MEDIA__;
});

test('Linux and macOS allow what Windows allows, and videos and fetches from 127.0.0.1', () => {
  const csp = (f) => JSON.parse(readFileSync(new URL('../src-tauri/' + f, import.meta.url), 'utf8')).app.security.csp;
  const want = csp('tauri.conf.json').split('; ').map((d) => (/^(media|connect)-src /.test(d) ? d + ' http://127.0.0.1:*' : d)).join('; ');
  for (const os of ['linux', 'macos']) assert.equal(csp(`tauri.${os}.conf.json`), want, os);
});
