#!/usr/bin/env bash
# Runs the plain-Lua tests (lua/ modules) under the pinned LuaJIT; exits nonzero on any failure.
set -euo pipefail
cd "$(dirname "$0")/.."
toolchain/build-luajit.sh
# HTML5 runs PUC Lua 5.1, which has no goto; LuaJIT accepts it, so the tests alone would not notice.
if grep -nE '(^|[^.[:alnum:]_])goto[[:space:]]|::[A-Za-z_]+::' lua/*.lua main/*.lua main/*.script; then
  echo "goto and labels are not Lua 5.1 (HTML5)" >&2; exit 1
fi
node --no-warnings tools/export-pondtables.mjs --check
exec toolchain/luajit/bin/luajit test/run.lua test/*_test.lua
