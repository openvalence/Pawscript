// dev/share/runtime-check.ps1: a runtime archive with an NVIDIA file that may not be passed on is refused, by every script
// that makes, ships or uploads one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('runtime-check.ps1 refuses ptxas.exe, nvperf_host.dll and cusolverMg, and takes what NVIDIA lists', { skip: process.platform !== 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'paw-rtcheck-'));
  const check = (file) => {
    const src = join(dir, 'src'), zip = join(dir, 'runtime.zip');
    rmSync(src, { recursive: true, force: true });
    for (const f of ['python/Lib/site-packages/torch/lib/cusolver64_12.dll', 'python/Lib/site-packages/torch/lib/cupti64_2026.1.2.dll', file]) {
      mkdirSync(dirname(join(src, f)), { recursive: true }); writeFileSync(join(src, f), 'x');
    }
    const tar = spawnSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['--format', 'zip', '-c', '-f', zip, '-C', src, 'python']);
    assert.equal(tar.status, 0, String(tar.stderr));
    return spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'dev/share/runtime-check.ps1'), zip], { encoding: 'utf8', windowsHide: true });
  };
  try {
    const ok = check('python/python.exe');
    assert.equal(ok.status, 0, ok.stderr);
    for (const f of ['triton/backends/nvidia/bin/ptxas.exe', 'torch/lib/nvperf_host.dll', 'torch/lib/cusolverMg64_12.dll']) {
      const r = check(`python/Lib/site-packages/${f}`);
      assert.notEqual(r.status, 0, f);
      assert.ok(r.stderr.replace(/\s/g, '').includes(f.split('/').pop()), r.stderr);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('every script that makes, ships or uploads a runtime runs the check', () => {
  for (const f of ['make-runtime.ps1', 'build-nas.ps1', 'build-models.ps1']) assert.match(readFileSync(join(root, 'dev/share', f), 'utf8'), /^[^#]*& \(Join-Path \$PSScriptRoot 'runtime-check\.ps1'\)/m, f);
});

test('what the builders ship does not say where it was built: no pip launchers in the runtime, no source folders in the exe', () => {
  const rt = readFileSync(join(root, 'dev/share/make-runtime.ps1'), 'utf8'), nas = readFileSync(join(root, 'dev/share/build-nas.ps1'), 'utf8');
  const out = rt.indexOf("Remove-Item (Join-Path $build 'python\\Scripts') -Recurse"), install = rt.indexOf('uv pip install'), zip = rt.indexOf('--format zip');
  assert.ok(install > 0 && out > install && zip > out);
  const at = ['=$env:USERPROFILE=~', '=$src=pawscript', '=$($fork.Path)=OpenValence', "tauri.js') build"].map((s) => nas.indexOf(s));   // rustc: the last prefix that fits wins
  assert.ok(at.every((i) => i > 0)); assert.deepEqual([...at].sort((a, b) => a - b), at);
});
