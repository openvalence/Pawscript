#!/bin/bash
# In the build container, in the repository: the AppImage and the .deb (src-tauri/target/release/bundle). The app's page and exe, and beside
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
export APPIMAGE_EXTRACT_AND_RUN=1 NO_STRIP=true RUSTFLAGS="--remap-path-prefix=/w=/build --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
npx tauri build --config dev/linux/bundle.conf.json "$@"
ls -la "${CARGO_TARGET_DIR:-src-tauri/target}"/release/bundle/*/*.{AppImage,deb} | awk '{print $5,$9}'
