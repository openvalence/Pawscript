# dev/share/make-runtime.ps1 -- the CUDA runtime archive, runtime-<date>.zip: python\ (python-build-standalone 3.12 + the
# packages of trackers/uv.lock), ffmpeg.exe, ffprobe.exe, runtime.stamp. The app downloads it as runtime.zip. Its record,
# written by hand from what this prints: dev/share/runtime/runtime-<date>.txt. The AMD one: make-runtime-rocm.ps1.
#
#   pwsh -NoProfile -File dev/share/make-runtime.ps1 -Python <python-build-standalone 3.12 folder> -Ffmpeg <folder>
#        [-Out <zip>] [-Work <scratch>] [-Date yyyy-MM-dd]
#
# Packages: exactly uv.lock's (extras sam2 + describe + tapnext, no dev group, no cotracker), each wheel checked against
# the lock's sha256; sam-2 and tapnet from the lock's git revisions. Needs uv, and the network for what its cache lacks.
param(
  [Parameter(Mandatory)][string]$Python,
  [Parameter(Mandatory)][string]$Ffmpeg,
  [string]$Out = '',
  [string]$Work = (Join-Path $env:TEMP 'pawscript-runtime'),
  [string]$Date = (Get-Date -Format 'yyyy-MM-dd')
)
$ErrorActionPreference = 'Stop'
$trk = (Resolve-Path (Join-Path $PSScriptRoot '..\..\trackers')).Path
function Native { & $args[0] @($args | Select-Object -Skip 1); if ($LASTEXITCODE) { throw "failed ($LASTEXITCODE): $args" } }
if (-not (Test-Path (Join-Path $Python 'python.exe'))) { throw "-Python must be a python-build-standalone 3.12 folder (python.exe in it)" }
foreach ($x in 'ffmpeg.exe', 'ffprobe.exe') { if (-not (Test-Path (Join-Path $Ffmpeg $x))) { throw "-Ffmpeg has no $x" } }
if (-not $Out) { $Out = Join-Path $PSScriptRoot "runtime\runtime-$Date.zip" }
if (Test-Path $Out) { throw "$Out exists; an archive is never replaced, take another -Date" }

$build = Join-Path $Work 'build'
if (Test-Path $build) { Remove-Item $build -Recurse -Force }
New-Item -ItemType Directory -Force $build | Out-Null
Copy-Item $Python (Join-Path $build 'python') -Recurse
$py = Join-Path $build 'python\python.exe'
$req = Join-Path $Work 'requirements.txt'
# Without triton-windows (the dev venv has it: SAM compiled): its wheel holds NVIDIA's ptxas.exe, which may not be passed on
# (runtime-check.ps1). SAM runs uncompiled then (pawtrack/gpu.py compile_ok).
Native uv export --no-emit-package triton-windows --project $trk --frozen --no-emit-project --no-dev --extra sam2 --extra describe --extra tapnext -o $req -q
$index = [regex]::Match((Get-Content (Join-Path $trk 'pyproject.toml') -Raw), 'url = "(https://download\.pytorch\.org/whl/cu\d+)"').Groups[1].Value
if (-not $index) { throw 'pyproject.toml names no PyTorch CUDA index' }
$env:SAM2_BUILD_CUDA = '0'   # sam2's optional CUDA op is unused (as in pyproject.toml)
Native uv pip install -p $py --break-system-packages --no-deps -r $req --index-url https://pypi.org/simple --extra-index-url $index --index-strategy unsafe-best-match

# short paths: a PC without Windows' long-paths setting cannot open a file past 259 characters, and portable.rs refuses a
# folder whose deepest file would be. Out go torch's C++ headers (9,768 files nothing reads); its license files move up.
$site = Join-Path $build 'python\Lib\site-packages'
Remove-Item (Join-Path $site 'torch\include') -Recurse -Force
# Out too: two NVIDIA files torch does not need and runtime-check.ps1 refuses (cupti opens nvperf_host only to profile)
Remove-Item (Join-Path $site 'torch\lib\nvperf_host.dll'), (Join-Path $site 'torch\lib\cusolverMg64_*.dll')
Move-Item (Join-Path $site 'torch-*.dist-info\licenses') (Join-Path $build 'python\torch-licenses')
# Out too: the pip launchers. Nothing starts them, and each holds this folder's full path, the Windows user name in it.
Remove-Item (Join-Path $build 'python\Scripts') -Recurse -Force

# <folder>\trackers on sys.path: pawtrack and the shared build's sitecustomize.py
Set-Content (Join-Path $site 'pawtrack.pth') '../../../trackers'
$info = & $py -I -B -c "import sys, torch; print('python' + sys.version.split()[0], 'torch' + torch.__version__); print(' '.join(torch.cuda.get_arch_list()))"
if ($LASTEXITCODE) { throw 'the runtime does not import torch' }
Copy-Item (Join-Path $Ffmpeg 'ffmpeg.exe'), (Join-Path $Ffmpeg 'ffprobe.exe') $build
$ff = ((& (Join-Path $build 'ffmpeg.exe') -hide_banner -version | Select-Object -First 1) -split ' ')[2] -replace '-.*$', ''
Set-Content (Join-Path $build 'runtime.stamp') "runtime $Date $($info[0]) ffmpeg$ff"
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
Native "$env:SystemRoot\System32\tar.exe" --format zip -c -f "$Out.part" -C $build python ffmpeg.exe ffprobe.exe runtime.stamp
& (Join-Path $PSScriptRoot 'runtime-check.ps1') "$Out.part"
Move-Item "$Out.part" $Out
$files = Get-ChildItem (Join-Path $build 'python') -Recurse -File -Force
$long = $files | ForEach-Object { $_.FullName.Substring($build.Length + 1) } | Sort-Object Length -Descending | Select-Object -First 1
Write-Host ("{0}: {1} bytes, sha256 {2}`nstamp '{3}'`narchs {4}`npython\ {5} files, {6} bytes; longest path {7}: {8}" -f $Out, (Get-Item $Out).Length,
  (Get-FileHash $Out -Algorithm SHA256).Hash.ToLower(), (Get-Content (Join-Path $build 'runtime.stamp')), $info[1], $files.Count, ($files | Measure-Object Length -Sum).Sum, $long.Length, $long)
Native uv pip freeze -p $py
