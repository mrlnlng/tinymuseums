-- New lab probes must not log in release builds (L4). These lines are test-only, so they sit inside
-- Session.hooks like the probes around them; a release build should keep the console quiet.
package.path = "./?.lua;" .. package.path

local function read(path)
  local f = assert(io.open(path, "rb"), path)
  local s = f:read("*a")
  f:close()
  return s
end

local function has(src, line)
  return src:find(line, 1, true) ~= nil
end

test("probes: the new passage probes are gated by Session.hooks", function()
  local src = read("main/rooms.script")
  ok(has(src, 'if Session.hooks then probe("TM_PASSAGE curtain") end'), "TM_PASSAGE curtain is ungated")
  ok(has(src, 'if Session.hooks then probe("TM_PASSAGE curtain-open") end'), "TM_PASSAGE curtain-open is ungated")
end)

test("probes: the new viewer probes are gated by Session.hooks", function()
  local src = read("main/gui/viewer.gui_script")
  ok(has(src, 'if Session.hooks then probe("TM_VIEWER content ready") end'), "TM_VIEWER content ready is ungated")
  ok(has(src, 'if Session.hooks then probe("TM_VIEWER content shown") end'), "TM_VIEWER content shown is ungated")
  ok(has(src, 'if Session.hooks then probe("TM_VIEWER image source " .. url) end'), "TM_VIEWER image source is ungated")
  ok(has(src, 'if Session.hooks then probe(("TM_VIEWER frame ornament=%d")'), "TM_VIEWER frame ornament is ungated")
end)
