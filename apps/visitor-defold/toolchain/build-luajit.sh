#!/usr/bin/env bash
# Builds the pinned LuaJIT 2.1 into toolchain/luajit/ for running the plain-Lua tests off-engine.
# Defold runs LuaJIT 2.1 on Windows/iOS too (HTML5 runs PUC Lua 5.1), so this matches the engine's dialect.
set -euo pipefail
cd "$(dirname "$0")"
. ./versions.sh
[ -x luajit/bin/luajit ] && exit 0
[ -f luajit.tar.gz ] || curl -fsSL -o luajit.tar.gz "$LUAJIT_URL"
sha256sum -c luajit.sha256
rm -rf luajit-src && mkdir luajit-src && tar -xzf luajit.tar.gz -C luajit-src --strip-components=1
make -C luajit-src -j"$(nproc)" PREFIX="$PWD/luajit" >/dev/null
make -C luajit-src install PREFIX="$PWD/luajit" >/dev/null
ln -sf "$(ls luajit/bin/luajit-2.1* | head -1 | xargs basename)" luajit/bin/luajit
rm -rf luajit-src luajit.tar.gz
