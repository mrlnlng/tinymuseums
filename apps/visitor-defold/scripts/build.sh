#!/usr/bin/env bash
# Release bundle for one platform: scripts/build.sh <html5|windows|ios> [out-dir]
# Output goes to dist/<platform>/ unless an out-dir is given. VARIANT=debug keeps engine and Lua logs
# (a release build prints nothing, not even script errors). SETTINGS=<file> overlays project settings, as
# bench/defold/test-hooks.settings does for the art-loading tests.
set -euo pipefail
cd "$(dirname "$0")/.."
toolchain/fetch-bob.sh >/dev/null

case "${1:-}" in
  html5)   platform=wasm-web ;;
  windows) platform=x86_64-win32 ;;
  ios)     platform=arm64-ios ;;
  *) echo "usage: $0 <html5|windows|ios> [out-dir]" >&2; exit 2 ;;
esac
out="${2:-dist/$1}"
mkdir -p "$out"
set -x
toolchain/java -jar toolchain/bob.jar --platform "$platform" --variant "${VARIANT:-release}" --archive \
  ${SETTINGS:+--settings "$SETTINGS"} \
  --bundle-output "$out" resolve build bundle
