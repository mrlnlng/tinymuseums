local Watch = require "lua.connection_watch"

local function ask(w, at, took, status) w:finish(w:start(at), at + took, status or 200) end

test("connection: errors are answers, large uploads are left out, and quick answers stay ok", function()
  local w = Watch.new()
  for i = 1, 5 do ask(w, i, 0.2, i % 2 == 0 and 500 or 401) end
  eq(w:update(6, true), "ok")
  eq(w:start(7, 1400000), nil)
  eq(w:update(40, true), "ok")
end)

test("connection: a request that hangs is slow, and two quick answers clear it", function()
  local w = Watch.new()
  local try = w:start(0)
  eq(w:update(7, true), "ok"); eq(w:update(8.5, true), "slow")
  ask(w, 9, 0.3); ask(w, 10, 0.3)
  eq(w:update(11, true), "slow", "the first one still hangs")
  w:finish(try, 12, 200)
  ask(w, 13, 0.3); ask(w, 14, 0.3)
  eq(w:update(15, true), "ok")
  for i = 1, 3 do ask(w, 20 + i * 7, 6) end
  eq(w:update(50, true), "slow")
end)

test("connection: offline by the page's flag or by lost requests, and back with an answer", function()
  local w = Watch.new()
  eq(w:update(0, false), "ok"); eq(w:update(2.5, false), "offline")
  eq(w:update(4, true), "offline")
  ask(w, 5, 0.2); eq(w:update(6, true), "ok")
  for i = 1, 3 do ask(w, 10 + i, 0.1, 0) end
  eq(w:update(14, nil), "offline")
  ask(w, 15, 0.1, 0); eq(w:update(16, nil), "offline")
  ask(w, 17, 0.1); eq(w:update(18, nil), "ok")
  ask(w, 100, 0.1, 0); ask(w, 101, 0.1); ask(w, 102, 0.1, 0); ask(w, 103, 0.1, 0)
  eq(w:update(104, nil), "ok", "an answer in between starts the count again")
end)

test("connection: lua/net.lua tells the observer about every try", function()
  local Net = require "lua.net"
  local seen = {}
  Net.observer = { start = function(size) seen[#seen + 1] = "start " .. size; return "t" end,
    finish = function(try, status) seen[#seen + 1] = try .. " " .. status end }
  Net.new(function(_, _, _, _, done) done(204, "", {}) end, "http://x"):request({ path = "/a", body = "12", method = "POST", done = function() end })
  Net.observer = nil
  eq(table.concat(seen, ","), "start 2,t 204")
end)
