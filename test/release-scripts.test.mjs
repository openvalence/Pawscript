// The release scripts' own logic against dummy files: signing is tried again (dev/share/sign.ps1), and nothing is published
// while the public main branch holds another version (dev/share/publish-release.ps1). Nothing is signed, asked or published.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const share = fileURLToPath(new URL('../dev/share/', import.meta.url));
const pwsh = (code) => {
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', code], { encoding: 'utf8', windowsHide: true, env: { ...process.env, NO_COLOR: '1' } });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.replace(/\x1b\[[\d;]*m/g, '') };
};
const skip = process.platform !== 'win32' ? 'Windows only' : pwsh('exit 0').code !== 0 && 'no PowerShell 7 here';
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), 'paw-release-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };

/** The real script with the module's one command replaced (a function wins over a module): its try k does `tries[k]` ('hang',
 *  'fail', 'sign': node.exe, which is signed, over the file). */
function signing(t, tries) {
  const d = folder(t), file = join(d, 'Pawscript.exe'), fake = join(d, 'fake.ps1');
  writeFileSync(file, 'unsigned');
  writeFileSync(fake, `function Invoke-ArtifactSigning {
    param($Files, $CertificateProfileName, [Parameter(ValueFromRemainingArguments)]$Rest)
    Add-Content '${d}\\tries.txt' "$(Get-Content -LiteralPath $Files -TotalCount 1) $CertificateProfileName"
    switch (('${tries}' -split ',')[(@(Get-Content '${d}\\tries.txt').Count - 1)]) {
      hang { Set-Content $Files 'half written'; Start-Sleep 600 }
      fail { Set-Content $Files 'half written'; Write-Host 'Signed for Ann Example with secret-account'; throw 'the service is busy' }
      sign { Copy-Item '${process.execPath}' $Files -Force }
    }
  }`);
  const r = pwsh(`$ErrorActionPreference = 'Stop'; . '${share}sign.ps1'
    $real = \${function:Get-SigningCode}
    function Get-SigningCode { ". '${fake}'\`n" + (& $real @args) }
    function Get-SignTool { { cmd /c "exit $([int]((Get-AuthenticodeSignature -LiteralPath $args[-1]).Status -ne 'Valid'))" } }
    $s = @{ AZURE_ARTIFACT_SIGNING_ENDPOINT = 'https://e.invalid'; AZURE_ARTIFACT_SIGNING_ACCOUNT = 'secret-account'; AZURE_ARTIFACT_SIGNING_PROFILE = "pro'file"
      MSIX_PUBLISHER = $(if ('${tries}' -match 'sign') { (Get-AuthenticodeSignature '${process.execPath}').SignerCertificate.Subject } else { 'CN=Ann Example, C=US' }) }
    Invoke-Signing $s '${file}' -Seconds 12 -Pause 0`);
  assert.ok(existsSync(join(d, 'tries.txt')), r.out);
  return { ...r, file, saw: readFileSync(join(d, 'tries.txt'), 'utf8').trim().split(/\r?\n/) };
}

test('a signing that hangs or fails is tried again, on the file as it was, and each try says what happened', { skip }, (t) => {
  const r = signing(t, 'hang,fail,sign');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(r.saw, Array(3).fill("unsigned pro'file"), 'a stopped try left the file half written for the next one');
  assert.match(r.out, /try 1 of 3 failed: .*did not end within 12 s and was stopped/);
  assert.match(r.out, /try 2 of 3 failed: .*the service is busy/s);
  assert.match(r.out, /signed on try 3: Pawscript\.exe/);
  assert.equal(statSync(r.file).size, statSync(process.execPath).size);
});

test('three failed tries stop the build, name no signer and leave the file as it was', { skip }, (t) => {
  const r = signing(t, 'fail,fail,fail');
  assert.notEqual(r.code, 0);
  assert.match(r.out.replace(/\s+/g, ' '), /was not signed in 3 tries/);
  assert.doesNotMatch(r.out, /Ann Example|secret-account/);
  assert.equal(readFileSync(r.file, 'utf8'), 'unsigned');
});

/** publish-release.ps1 over a dummy build of `v`, with GitHub answering that main holds `main` and the latest release is 0.2.1. */
function publish(t, v, main, args = '', name = 'Pawscript') {
  const d = folder(t), out = join(d, name), rel = `${out}-release`, at = `https://github.com/openvalence/Pawscript/releases/download/v${v}`;
  mkdirSync(rel);
  const sig = Buffer.from(`untrusted comment: x\nAAAA\ntrusted comment: timestamp:1\tversion:${v}\nBBBB`).toString('base64');
  for (const f of [`${out}.zip`, join(rel, `Pawscript-${v}-update.zip`), join(rel, `Pawscript-${v}-windows-x64.msix`)]) writeFileSync(f, 'x');
  writeFileSync(join(rel, `Pawscript-${v}-update.zip.sig`), sig);
  writeFileSync(join(rel, 'latest.json'), JSON.stringify({ version: v, notes: 'n', platforms: { 'windows-x86_64-portable': { signature: sig, url: `${at}/Pawscript-${v}-update.zip` } } }));
  writeFileSync(join(rel, 'Pawscript.appinstaller'), `<AppInstaller><MainPackage Version="${v}.0" Uri="${at}/Pawscript-${v}-windows-x64.msix" /></AppInstaller>`);
  copyFileSync(join(share, 'publish-release.ps1'), join(d, 'publish-release.ps1'));
  return pwsh(`function Get-AuthenticodeSignature { @{ Status = 'Valid' } }
    function gh { $global:LASTEXITCODE = 0; if ($args[0] -eq 'api') { '{', '  "version": "${main}"', '}' } elseif ($args[1] -eq 'view') { 'v0.2.1' } else { Write-Host "GH $args" } }
    & '${join(d, 'publish-release.ps1')}' -Out '${out}' ${args}`);
}

test('nothing is published while the public main branch holds the source of another version', { skip }, (t) => {
  for (const args of ['', '-Check']) {
    const r = publish(t, '0.3.0', '0.2.1', args);
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out.replace(/[\s|]+/g, ' '), /main holds the source of 0\.2\.1, not of 0\.3\.0/);
    assert.doesNotMatch(r.out, /GH release create/);
  }
  const ok = publish(t, '0.3.0', '0.3.0');
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /GH release create v0\.3\.0 .*--target main/);
  assert.match(ok.out, /It stays there/);
  assert.doesNotMatch(publish(t, '0.3.0', '0.3.0', '-Check').out, /GH release create/);
});

test('nothing is published under a zip name the download links do not ask for', { skip }, (t) => {
  const r = publish(t, '0.3.0', '0.3.0', '', 'Pawscript-0.3.0');
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out.replace(/[\s|]+/g, ' '), /is Pawscript-0\.3\.0\.zip, the download links ask for Pawscript\.zip/);
  assert.doesNotMatch(r.out, /GH release create/);
  for (const f of ['README.md', 'docs/guide/requirements.md']) assert.match(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /releases\/latest\/download\/Pawscript\.zip/, f);
});
