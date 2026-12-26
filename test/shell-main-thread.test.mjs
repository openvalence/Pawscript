// A sync Tauri command runs on the main thread, where a look at a share that is gone holds the window for 21 s (measured: is_dir
// on a dead UNC host). So a command is async unless it is listed here, and a listed one touches no path the user picks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../src-tauri/src/', import.meta.url), src = (f) => readFileSync(new URL(f, dir), 'utf8').replace(/\r/g, '');
const SYNC = ['launch_paths', 'close_guard', 'window_close_now', 'close_heartbeat', 'close_cancel', 'stop_key',   // app state in memory; the Pause key held or let go
  'job_cancel', 'models_cancel', 'media_cache_open', 'media_cache_evicted', 'portable_status', 'runtime_unpack',   // flags, lists
  'gpu_probe', 'runtime_status'];   // the display adapters, once; the app's own folder (never a network drive: portable.rs place_refusal)

test('every shell command that looks at a file runs off the main thread', () => {
  const sync = readdirSync(dir).filter((f) => f.endsWith('.rs')).flatMap((f) => [...src(f).matchAll(/#\[tauri::command[^\]]*\]\n(?:#\[[^\n]*\n|\/\/[^\n]*\n)*pub (async )?fn (\w+)/g)].filter((m) => !m[1]).map((m) => m[2]));
  assert.deepEqual(sync.sort(), [...SYNC].sort());
});

test('the start and a second start look at no shared folder on the main thread', () => {
  const setup = /\.setup\(\|app\| \{([\s\S]*?)\n    \}\)/.exec(src('lib.rs'))[1].replace(/\/\/.*/g, '');
  assert.ok(!/commands::places|library_dir|media_cache_dir/.test(setup), 'places() makes the media cache folder');
  // the files a start is given (a first one too: opened from Explorer) are looked for in one place, on a thread of its own
  const app = src('app.rs').split('#[cfg(test)]')[0], look = /pub fn look_for[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(look, /thread::spawn\(move \|\| \{[\s\S]*args_to_paths\(/);
  assert.equal(app.split(/(?<!fn )args_to_paths\b/).length - 1, 1, 'called there alone');
  assert.match(setup, /app::look_for\(/);
});
