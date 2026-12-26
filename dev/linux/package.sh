#!/bin/bash
# In the build container, in the repository: the .deb, the .rpm and what makepkg needs for the Arch package (target/release/bundle). No
# AppImage: it would bring this container's old WebKitGTK, which reports no video frames on an NVIDIA card; these use the system's. The app's page and exe, and beside
# them code.tar.gz: the tracker's code, as build-nas.ps1 makes code.zip. Python comes with the first start (make-runtime.sh).
set -euo pipefail
cd "$(dirname "$0")/../.."
v=$(node -p "require('./src-tauri/tauri.conf.json').version ?? require('./package.json').version")
c=$(mktemp -d); mkdir -p "$c/trackers" .linux
cp -r trackers/pawtrack trackers/PROTOCOL.md dev/share/sitecustomize.py "$c/trackers/"
rm -f "$c/trackers/pawtrack/trackers/cotracker_points.py"; find "$c" -name __pycache__ -type d -prune -exec rm -rf {} +
# the stamp changes with the code: the app unpacks an archive only when it does
echo "code $v $(cd "$c" && find trackers -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-16)" > "$c/code.stamp"
tar -C "$c" --owner=0 --group=0 --numeric-owner -czf .linux/code.tar.gz code.stamp trackers; cat "$c/code.stamp"; rm -rf "$c"
export RUSTFLAGS="--remap-path-prefix=/w=/build --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
npx tauri build --config dev/linux/bundle.conf.json "$@"
out=${CARGO_TARGET_DIR:-src-tauri/target}/release/bundle; mkdir -p "$out/arch"; deb=$(ls "$out"/deb/*.deb | head -1)
cp "$deb" "$out/arch/pawscript.deb"; sed -e "s/__VERSION__/$v/" -e 's/__DEB__/pawscript.deb/' dev/linux/PKGBUILD > "$out/arch/PKGBUILD"   # makepkg on an Arch system
ls -la "$out"/{deb,rpm}/*.{deb,rpm} "$out/arch" 2>/dev/null | awk 'NF>8{print $5,$9}'
