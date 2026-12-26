# dev/share/runtime-check.ps1 <runtime zip> -- stops when the archive holds a file that may not be passed on. Run by
# make-runtime.ps1, build-nas.ps1 (Select-Runtime) and build-models.ps1. Works in Windows PowerShell 5.1 too.
#
# NVIDIA's files: the license that comes with CUDA Toolkit 13.2, section 2.6 "Attachment A", lists what may be distributed;
# "unless a developer tool is identified in this Agreement as distributable, it is delivered for your internal use only"
# (1.1.2). Not on it: the compiler's programs (ptxas.exe is in the triton-windows wheel), nvperf_host.dll and
# cusolverMg64_*.dll (both in the PyTorch wheel; it names only cusolver.dll).
param([Parameter(Mandatory)][string]$Zip)
$notAllowed = '(^|/)((ptxas|nvcc|cicc|cudafe\+\+|nvlink|fatbinary|nvdisasm|nvprune|cuobjdump|bin2c)\.exe|nvperf_(host|target)[^/]*\.dll|cusolverMg[^/]*\.dll)$'
$names = & "$env:SystemRoot\System32\tar.exe" -tf $Zip
if ($LASTEXITCODE -or -not $names) { throw "cannot list $Zip" }
$bad = @($names | Where-Object { $_ -match $notAllowed })
if ($bad) { throw "$(Split-Path $Zip -Leaf) holds files that may not be passed on (dev/share/runtime-check.ps1): $($bad -join ', ')" }
