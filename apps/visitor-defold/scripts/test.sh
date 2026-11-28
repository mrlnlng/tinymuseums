#!/usr/bin/env bash
# Runs the plain-Lua tests (lua/ modules) under the pinned LuaJIT; exits nonzero on any failure.
set -euo pipefail
cd "$(dirname "$0")/.."
toolchain/build-luajit.sh
exec toolchain/luajit/bin/luajit test/run.lua test/*_test.lua
