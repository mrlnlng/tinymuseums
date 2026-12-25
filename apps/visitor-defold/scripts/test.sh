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
# The page's keyboard handling (web/engine_template.html) on a simulated upright iPhone.
node --no-warnings test/keyboard_viewport_test.mjs
# The page never zooms (tm-zoom-guard) on a simulated iOS Safari.
node --no-warnings test/zoom_guard_test.mjs
# How the web build is cut, named and staged.
node --no-warnings --test --test-reporter=dot test/web_release_test.mjs
exec toolchain/luajit/bin/luajit test/run.lua test/*_test.lua
