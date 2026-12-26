# dev/share/publish-release.ps1 -- publishes a build-nas.ps1 -Online -Release build to the public update channel (paw-tlx6).
#
#   pwsh -File dev/share/publish-release.ps1 [-Out <the build's -Out>] [-Check]
#
# Reads <Out>-release\latest.json, the update zip and its .sig, and <Out>.zip (the small download), and creates the
# GitHub release v<version> on openvalence/Pawscript (the public source repo) with those four files, the MSIX and the Linux packages,
# marked latest (not a pre-release) so releases/latest/download/latest.json serves it.
# Refuses when the version is not higher than the current latest release's, when latest.json's signature or URL does
# not match the files, when the small download is not named Pawscript.zip,
# when the build is marked NOT-FOR-RELEASE (a trial, unsigned), when the .appinstaller names another
# version or address than the MSIX's on this release, or when the .sig is not bound to that version (tauri.conf.json requireSignedVersion).
# Also refuses while the public main branch, where the release's tag lands, does not hold this version's source.
# -Check: every check and the sha256s, nothing published. Needs gh, logged in with write access to the repo.
param(
  [string]$Out = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Pawscript-nas\Pawscript'),
  [switch]$Check
)
$ErrorActionPreference = 'Stop'
# Must match plugins.updater.endpoints in src-tauri/tauri.conf.json and the URL build-nas.ps1 writes.
$Repo = 'openvalence/Pawscript'

$rel = "$Out-release"
$manifest = Join-Path $rel 'latest.json'
if (-not (Test-Path -LiteralPath $manifest)) { throw "no $manifest`: build first with build-nas.ps1 -Online -Release <x.y.z> -Out $Out" }
$latest = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
$v = $latest.version
if ($v -notmatch '^\d+\.\d+\.\d+$') { throw "latest.json version '$v' is not x.y.z" }
$upd = Join-Path $rel "Pawscript-$v-update.zip"
$small = "$Out.zip"
$msix = Join-Path $rel "Pawscript-$v-windows-x64.msix"
$files = @($manifest, $upd, "$upd.sig", $small, $msix)
# the site, the README and the guide link releases/latest/download/Pawscript.zip, whatever -Out is called
if ((Split-Path $small -Leaf) -cne 'Pawscript.zip') { throw "the small download is $(Split-Path $small -Leaf), the download links ask for Pawscript.zip: build into a folder named Pawscript (-Out ...\Pawscript-$v\Pawscript), nothing was published" }
$trial = Join-Path $rel 'NOT-FOR-RELEASE.txt'
if (Test-Path -LiteralPath $trial) { throw "$(Get-Content -LiteralPath $trial -Raw)nothing was published" }
foreach ($f in $files) { if (-not (Test-Path -LiteralPath $f)) { throw "missing $f (build-nas.ps1 -Online -Release $v -Out $Out makes it)" } }

# paw-vdb3: the Linux packages, when they lie there too (dev/linux/package.sh), go along, and latest.json says so: Pawscript on Linux tells of
# a release only then (update.rs LINUX_TARGET; it opens the page and downloads nothing, so there is nothing to sign)
$linux = @(Get-ChildItem -LiteralPath $rel -File | Where-Object Name -Match '\.(deb|rpm|pkg\.tar\.zst)$')
foreach ($p in $linux) { if ($p.Name -notmatch "[-_]$([regex]::Escape($v))[-_]") { throw "$($p.Name) is not of version $v`: nothing was published" } }
if ($linux) {
  $latest.platforms | Add-Member -Force 'linux-x86_64-page' ([ordered]@{ signature = 'none'; url = 'https://pawscript.app/' })
  $latest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifest
  $files += $linux.FullName
}

$entry = $latest.platforms.'windows-x86_64-portable'
$sig = (Get-Content -LiteralPath "$upd.sig" -Raw).Trim()
if ($entry.signature -ne $sig) { throw "latest.json's signature is not $upd.sig: rebuild, nothing was published" }
$want = "https://github.com/$Repo/releases/download/v$v/Pawscript-$v-update.zip"
if ($entry.url -ne $want) { throw "latest.json's URL is $($entry.url), not $want`: rebuild, nothing was published" }
$main = ([xml](Get-Content -LiteralPath (Join-Path $rel 'Pawscript.appinstaller') -Raw)).AppInstaller.MainPackage
$wantMsix = "https://github.com/$Repo/releases/download/v$v/Pawscript-$v-windows-x64.msix"
if ($main.Version -ne "$v.0" -or $main.Uri -ne $wantMsix) { throw "Pawscript.appinstaller names $($main.Version) at $($main.Uri), not $v.0 at $wantMsix`: rebuild, nothing was published" }
$signature = (Get-AuthenticodeSignature -LiteralPath $msix).Status
if ($signature -ne 'Valid') { throw "$msix`: signature $signature, nothing was published" }
$sigText = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($sig))
if ($sigText -notmatch "(?m)^trusted comment: .*\bversion:$([regex]::Escape($v))(\s|$)") { throw "$upd.sig is not bound to version $v (the app would refuse it): rebuild, nothing was published" }

$current = & gh release view --repo $Repo --json tagName --jq .tagName 2>&1
if ($LASTEXITCODE) {
  if ("$current" -notmatch 'release not found') { throw "gh release view failed: $current" }
  $current = ''
}
if ($current -and [version]$v -le [version]($current -replace '^v', '')) { throw "version $v is not higher than the latest release $current`: nothing was published" }

Write-Host "release v$v on $Repo (latest now: $(if ($current) { $current } else { 'none' }))"
foreach ($f in $files) { Write-Host ("  {0}  {1}" -f (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLower(), (Split-Path $f -Leaf)) }
# the tag lands on main: without this version's source there, the release would offer another version's code (GPL)
$public = & gh api "repos/$Repo/contents/package.json?ref=main" -H 'Accept: application/vnd.github.raw+json' 2>&1
if ($LASTEXITCODE) { throw "the version on $Repo main could not be read, nothing was published: $public" }
$public = ($public -join "`n" | ConvertFrom-Json).version
if ($public -ne $v) { throw "$Repo main holds the source of $public, not of $v`: push the exported source first (dev/share/export-source.ps1), then publish. Nothing was published" }
if ($Check) { Write-Host 'checked: nothing published (-Check)'; return }

$notes = Join-Path $rel 'notes.txt'
Set-Content -LiteralPath $notes -Value $latest.notes
& gh release create "v$v" --repo $Repo --title "Pawscript $v" --notes-file $notes --latest --target main @files
if ($LASTEXITCODE) { throw "gh release create failed ($LASTEXITCODE)" }
Write-Host "published: https://github.com/$Repo/releases/tag/v$v"
Write-Host "next: $rel\Pawscript.appinstaller to the root of the gh-pages branch; until then installed copies stay on their version"
Write-Host 'It stays there: every installed copy asks https://pawscript.app/Pawscript.appinstaller for updates. A site deploy that drops it ends updates for all of them, so it belongs in the branch the site is made in too.'
