#!/bin/bash
# In the container: the branch $1 of the repository mounted at /src, and ButtplugIO from /bp, into /w (kept between runs: the build is incremental).
set -euo pipefail
git config --global --add safe.directory '*'
get() { # <source> <branch or commit> <folder>
  [ -d "$3/.git" ] || git init -q "$3"
  git -C "$3" fetch -q --depth 1 "file://$1" "$2" && git -C "$3" -c advice.detachedHead=false checkout -q -f FETCH_HEAD
  echo "$3 at $(git -C "$3" log -1 --format='%h %s' | cut -c1-90)"
}
mkdir -p /w/OpenValence
get /src "${1:-linux}" /w/Pawscript
get /bp HEAD /w/OpenValence/ButtplugIO
cd /w/Pawscript
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund 2>&1 | tail -3
