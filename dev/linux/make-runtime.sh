#!/bin/bash
# In the build container: the Linux runtime, runtime-linux-<date>.tar.gz, as dev/share/make-runtime.ps1 makes the Windows one: python/
# (python-build-standalone 3.12 + the packages of trackers/uv.lock), ffmpeg, ffprobe, runtime.stamp first (the app reads it without the
# rest). The app downloads it as runtime.tar.gz.   make-runtime.sh <repository> <ffmpeg folder> <out folder> [date]
set -euo pipefail
repo=$1 ff=$2 out=$3 date=${4:-$(date +%F)}; trk=$repo/trackers; b=$(mktemp -d /w/rt.XXXX); trap 'rm -rf "$b"' EXIT
export UV_CACHE_DIR=/w/uvcache SAM2_BUILD_CUDA=0 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
pbs=cpython-3.12.16+20261215-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz
[ -f "/w/$pbs" ] || curl -sfL -o "/w/$pbs" "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/$pbs"
echo "482ab7e324d42b0701f9ae88a8a86e9591b84a9a89d69e91d760796474609aad  /w/$pbs" | sha256sum -c --quiet
mkdir "$b/r"; tar -xzf "/w/$pbs" -C "$b/r"; py=$b/r/python/bin/python3.12; rm -f "$b/r/python/lib/python3.12/EXTERNALLY-MANAGED"
# without triton: its wheel holds NVIDIA's ptxas, which may not be passed on; the models run uncompiled then (pawtrack/gpu.py compile_ok)
uv export --python "$py" --project "$trk" --frozen --no-emit-project --no-dev --extra sam2 --extra describe --extra tapnext --no-emit-package triton -o "$b/req.txt" -q
index=$(grep -oE 'https://download\.pytorch\.org/whl/cu[0-9]+' "$trk/pyproject.toml" | head -1)
uv pip install -q -p "$py" --no-deps -r "$b/req.txt" --index-url https://pypi.org/simple --extra-index-url "$index" --index-strategy unsafe-best-match
site=$b/r/python/lib/python3.12/site-packages
# out: headers, static libraries and what NVIDIA's license does not list (dev/share/runtime-check.ps1); nothing here loads them
rm -rf "$site"/torch/include "$site"/nvidia/*/include "$site"/nvidia/cu13/bin "$b"/r/python/{include,share,lib/tcl*,lib/tk*,lib/itcl*,lib/thread*}
find "$site" -name '*.a' -delete; find "$site" \( -name 'libnvperf_*' -o -name 'libcusolverMg*' -o -name 'ptxas*' -o -name 'nvcc*' -o -name 'nvlink' -o -name 'fatbinary' -o -name 'cicc' \) -delete
# out: what NVIDIA's list of distributable files (the license in each package, "Attachment A") does not name. libtorch_cuda.so is linked to
# two of them, cuFile (files straight into the card) and NVSHMEM (cards of several machines), and calls neither here: an empty library of
# our own under each name, or PyTorch does not load.
lib=$site/nvidia/cu13/lib; rm -rf "$site"/nvidia/nvshmem/lib/* "$lib"/lib{cufile,checkpoint,pcsamplingutil,nvtx3interop,nvblas,cufftw}*
for s in "$lib/libcufile.so.0" "$site/nvidia/nvshmem/lib/libnvshmem_host.so.3"; do
  n=$(basename "$s"); like=$(echo "$n" | sed -E 's/^lib([a-z]+).*/\1/')   # cufile, nvshmem
  # the names PyTorch's own libraries ask of it, each a function that stops the process: nothing here calls one. With the version they ask for.
  nm -D --undefined-only "$site"/torch/lib/*.so | grep -oE " (${like}|${like^}|cuFile)[A-Za-z0-9_]*(@[A-Za-z0-9_.]+)?$" | tr -d ' ' | sort -u > "$b/names" || true
  v=$(grep -oE '@.*' "$b/names" | tr -d '@' | sort -u | head -1) || true
  { echo "/* Pawscript's stand-in for $n (dev/linux/make-runtime.sh): empty on purpose. */"; sed -E 's/@.*//' "$b/names" | sort -u | sed 's/.*/void &(void) { __builtin_trap(); }/'; } > "$b/s.c"
  echo "${v:-PAWSCRIPT} { global: *; };" > "$b/s.map"
  gcc -shared -fPIC -o "$s" "$b/s.c" -Wl,-soname,"$n" ${v:+-Wl,--version-script="$b/s.map"} -nostdlib; echo "$n: a stand-in with $(wc -l < "$b/names") names, version ${v:-none}"
done
rm -rf "$site"/nvidia_{nvshmem,cufile}*.dist-info
# out: the launchers, each with this container's path in it
find "$b/r/python/bin" -type f ! -name 'python3.12' -delete; find "$b/r" -name __pycache__ -type d -prune -exec rm -rf {} +
echo '../../../../trackers' > "$site/pawtrack.pth"
cp "$ff/ffmpeg" "$ff/ffprobe" "$b/r/"
info=$("$py" -I -B -c "import sys, torch; print('python' + sys.version.split()[0], 'torch' + torch.__version__)")
echo "runtime $date $info ffmpeg$("$b/r/ffmpeg" -version | sed -n '1s/^ffmpeg version n\{0,1\}\([0-9.]*\).*/\1/p')" > "$b/r/runtime.stamp"
"$py" -I -B -c "import torchvision, sam2, cv2, av, scipy, einops, safetensors, pyvips, tapnet; print('imports fine')"
bad=$(cd "$b/r" && find . -regextype posix-extended -regex '.*/(ptxas|nvcc|cicc|cudafe\+\+|nvlink|fatbinary|nvdisasm|nvprune|cuobjdump|bin2c)[^/]*|.*/lib(nvperf_|cusolverMg|checkpoint|pcsampling)[^/]*' -type f | head)
[ -z "$bad" ] || { echo "may not be passed on: $bad"; exit 1; }
mkdir -p "$out"; f=$out/runtime-linux-$date.tar.gz
tar -C "$b/r" --owner=0 --group=0 --numeric-owner -c runtime.stamp ffmpeg ffprobe python | pigz -9 > "$f.part"
sum=$(sha256sum "$f.part" | cut -c1-64); f=$out/runtime-linux-$date-${sum:0:8}.tar.gz; mv "$out/runtime-linux-$date.tar.gz.part" "$f"   # its checksum in its name: a file on the server is never replaced
cat "$b/r/runtime.stamp"; echo "unpacked $(du -sb "$b/r" | cut -f1) bytes, $(find "$b/r" -type f | wc -l) files"; echo "$f $(stat -c %s "$f") bytes"; echo "$sum"
du -sm "$site"/nvidia/* "$site"/torch "$site"/* 2>/dev/null | sort -rn | awk '!s[$2]++' | head -12
