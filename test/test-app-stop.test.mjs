// paw-4sals: dev/test-app.mjs stop asks the app to close and lets its tracker leave before it kills anything. The "app" here
// is a node process with a DevTools port and a tracker child that needs a moment to finish its step once it is told to stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = `
  const { spawn } = require('node:child_process'), { createHash } = require('node:crypto'), http = require('node:http');
  const tracker = spawn(process.execPath, [require('node:path').join(__dirname, 'fake-pawtrack.mjs')], { stdio: ['pipe', 'ignore', 'ignore'] });
  const server = http.createServer((q, r) => r.end(JSON.stringify([{ type: 'page', url: 'http://app/', webSocketDebuggerUrl: 'ws://127.0.0.1:' + server.address().port + '/' }])));
  server.on('upgrade', (q, sock) => {
    sock.on('error', () => {});
    sock.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\\r\\n\\r\\n');
    sock.once('data', (d) => {   // one masked frame
      const at = (d[1] & 127) === 126 ? 4 : 2, mask = d.subarray(at, at + 4), asked = Buffer.from(d.subarray(at + 4).map((b, i) => b ^ mask[i % 4])).toString();
      if (asked.includes('window_close_now') && asked.includes('the-test-id')) tracker.stdin.write('bye');
      sock.write(Buffer.concat([Buffer.from([0x81, 8]), Buffer.from('{"id":1}')]));
    });
  });
  server.listen(0, '127.0.0.1', () => console.log(server.address().port));
`;
const TRACKER = `
  import { writeFileSync } from 'node:fs';
  process.stdin.once('data', () => setTimeout(() => { writeFileSync(new URL('left', import.meta.url), ''); process.exit(0); }, 1500));
`;

test('stop: the app is asked to close and its tracker leaves by itself', { skip: process.platform !== 'win32' && 'Windows only' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paw-stop-'));
  writeFileSync(join(dir, 'app.cjs'), APP);
  writeFileSync(join(dir, 'fake-pawtrack.mjs'), TRACKER);
  const app = spawn(process.execPath, [join(dir, 'app.cjs'), 'the-mark'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = Number(await new Promise((ok) => app.stdout.once('data', ok)));
    writeFileSync(join(dir, 'test-app.json'), JSON.stringify({ id: 'the-mark', testId: 'the-test-id', cdpPort: port, url: 'http://app/', procs: [{ pid: app.pid, mark: 'the-mark' }] }));
    const r = spawnSync(process.execPath, ['dev/test-app.mjs', 'stop', '--dir', dir], { encoding: 'utf8', timeout: 60_000 });
    assert.ok(existsSync(join(dir, 'left')), 'the tracker ended on its own, not with the kill');
    assert.match(r.stdout, /tracker: exited by itself/);
    assert.match(r.stdout, new RegExp(`${app.pid}: stopped`), 'then the app was killed');
  } finally {
    app.kill();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
