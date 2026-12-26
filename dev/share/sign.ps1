# dev/share/sign.ps1 -- paw-mwqm2: Azure Artifact Signing for build-nas.ps1 -Release (dot-sourced). docs/BUILDING.md, "Signing".
#
#   $sign = Get-SigningSettings        # $null: not set up here, the build makes unsigned files and says so
#   Test-SigningLogin                  # throws before the long build when `az login` is missing or too old
#   Invoke-Signing $sign $file         # signs, timestamps, then verifies the signature and its subject: up to three tries of 90 s
#                                      # each, every failed one printed; then it throws, with the file as it was
#
# The four settings are never in the repo: the environment, else %USERPROFILE%\.tauri\pawscript-signing.json (beside the
# update key) with these names as keys. Only the file's hash goes to Azure. The login is the Azure CLI's own.
$SigningNames = 'AZURE_ARTIFACT_SIGNING_ENDPOINT', 'AZURE_ARTIFACT_SIGNING_ACCOUNT', 'AZURE_ARTIFACT_SIGNING_PROFILE', 'MSIX_PUBLISHER'

function Get-SigningSettings {
  $file = Join-Path $env:USERPROFILE '.tauri\pawscript-signing.json'
  $json = if (Test-Path -LiteralPath $file) { Get-Content -LiteralPath $file -Raw | ConvertFrom-Json }
  $s = @{}
  foreach ($n in $SigningNames) { $v = [Environment]::GetEnvironmentVariable($n); if (-not $v -and $json) { $v = $json.$n }; if ($v) { $s[$n] = $v } }
  if (-not $s.Count) { return $null }
  $missing = $SigningNames | Where-Object { -not $s[$_] }
  if ($missing) { throw "signing is half set up: $($missing -join ', ') missing (environment or $file)" }
  $s
}

function Test-SigningLogin {
  if (-not (Get-Module -ListAvailable ArtifactSigning)) { throw 'the ArtifactSigning PowerShell module is not installed (docs/BUILDING.md, Signing)' }
  & az account get-access-token --resource https://codesigning.azure.net --query expiresOn -o tsv 2>$null | Out-Null
  if ($LASTEXITCODE) { throw 'Azure has no valid login here: run `az login`, then build again. Nothing was built.' }
}

function Get-SignTool {
  $t = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe' -ErrorAction SilentlyContinue |
    Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
  if (-not $t) { throw 'no signtool.exe: install the Windows SDK' }
  $t.FullName
}

# What one try runs. A function of its own for the test, which must not reach Azure.
function Get-SigningCode($Settings, [string]$File) {
  $q = { "'$($args[0] -replace "'", "''")'" }
  "`$ErrorActionPreference = 'Stop'; `$ProgressPreference = 'SilentlyContinue'
    Invoke-ArtifactSigning -Files $(& $q $File) -Endpoint $(& $q $Settings.AZURE_ARTIFACT_SIGNING_ENDPOINT) ``
      -CodeSigningAccountName $(& $q $Settings.AZURE_ARTIFACT_SIGNING_ACCOUNT) -CertificateProfileName $(& $q $Settings.AZURE_ARTIFACT_SIGNING_PROFILE) ``
      -FileDigest SHA256 -TimestampRfc3161 http://timestamp.acs.microsoft.com -TimestampDigest SHA256 ``
      -ExcludeEnvironmentCredential -ExcludeWorkloadIdentityCredential -ExcludeManagedIdentityCredential ``
      -ExcludeSharedTokenCacheCredential -ExcludeVisualStudioCredential -ExcludeVisualStudioCodeCredential ``
      -ExcludeAzurePowerShellCredential -ExcludeAzureDeveloperCliCredential -ExcludeInteractiveBrowserCredential *>&1 | Out-String -Stream"
}

# One try -> what the module said last. In a pwsh of its own: the module prints the account's name past every redirection
# here, on the screen and into a build log, and one that hangs can be ended.
function Start-SigningTry($Settings, [string]$File, [int]$Seconds) {
  $i = [Diagnostics.ProcessStartInfo]::new('pwsh')
  foreach ($a in '-NoProfile', '-NonInteractive', '-EncodedCommand', [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes((Get-SigningCode $Settings $File)))) { $i.ArgumentList.Add($a) }
  $i.RedirectStandardOutput = $i.RedirectStandardError = $true
  $i.UseShellExecute = $false
  $p = [Diagnostics.Process]::Start($i)
  $out = $p.StandardOutput.ReadToEndAsync(), $p.StandardError.ReadToEndAsync()
  $ended = $p.WaitForExit($Seconds * 1000)
  if (-not $ended) { $p.Kill($true); $p.WaitForExit(5000) | Out-Null }
  [void][Threading.Tasks.Task]::WaitAll($out, 5000)   # not for ever: something the module left running may still hold the pipe
  $said = ($out | Where-Object IsCompletedSuccessfully | ForEach-Object { $_.Result -split "`r?`n" } | Where-Object { $_.Trim() } | Select-Object -Last 5 | ForEach-Object Trim) -join ' / '
  # who signs stays out of the build log
  $names = @($Settings.Values) + @([regex]::Matches($Settings.MSIX_PUBLISHER, '=\s*("[^"]+"|[^,]+)') | ForEach-Object { $_.Groups[1].Value.Trim('" ') } | Where-Object Length -gt 3)
  foreach ($n in $names | Sort-Object Length -Descending) { $said = $said -replace [regex]::Escape($n), '***' }
  $why = if ($ended) { "Azure signing ended with code $($p.ExitCode)" } else { "Azure signing did not end within $Seconds s and was stopped" }
  "$why$(if ($said) { ", its last words: $said" } else { ' and said nothing' })"
}

# A signing takes about 15 s; one hung for 2.5 minutes and failed without a reason, and the next one went through.
function Invoke-Signing($Settings, [string]$File, [int]$Seconds = 90, [int]$Tries = 3, [int]$Pause = 5) {
  $whole = [IO.Path]::GetTempFileName()   # each try starts from the file as it was: a stopped one may leave it half written
  Copy-Item -LiteralPath $File $whole -Force
  try {
    $why = ''
    for ($k = 1; $k -le $Tries; $k++) {
      if ($k -gt 1) { Start-Sleep -Seconds $Pause; Copy-Item -LiteralPath $whole $File -Force }
      $said = Start-SigningTry $Settings $File $Seconds
      & (Get-SignTool) verify /pa /q $File 2>&1 | Out-Null
      $verified = $LASTEXITCODE -eq 0
      $sig = Get-AuthenticodeSignature -LiteralPath $File
      if ($verified -and $sig.Status -eq 'Valid' -and $sig.TimeStamperCertificate) {
        # Windows refuses an MSIX whose manifest names another publisher; the subject itself is not printed
        if ($sig.SignerCertificate.Subject -cne $Settings.MSIX_PUBLISHER) { throw "$File`: the certificate's subject is not MSIX_PUBLISHER, character for character" }
        if ($k -gt 1) { Write-Host "signed on try $k`: $(Split-Path $File -Leaf)" }
        return
      }
      $why = "signature $($sig.Status), $(if ($sig.TimeStamperCertificate) { 'timestamped' } else { 'not timestamped' }). $said"
      Write-Host "signing $(Split-Path $File -Leaf), try $k of $Tries failed: $why"
    }
    Copy-Item -LiteralPath $whole $File -Force
    throw "$File was not signed in $Tries tries. The last one: $why"
  } finally { Remove-Item -LiteralPath $whole -Force -ErrorAction SilentlyContinue }
}
