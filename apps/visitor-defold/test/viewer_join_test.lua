-- The viewer's picture chain (lua/viewer.lua loader): joining the wall's download, the framed fallback,
-- capped retries, the unavailable state and its retries, and late answers for another piece.
local Viewer = require "lua.viewer"

local PREVIEW, FRAMED, SHARP = "https://m/p/a-preview.jpg", "https://m/p/a@640.png", "https://m/p/a-1080.jpg"

local function new(join, dead)
  return Viewer.loader({ key = "a", gen = 1, join = join, dead = dead or {}, now = 0,
    sources = { { url = PREVIEW, kind = "art" }, { url = FRAMED, kind = "framed" } } })
end

-- Run the chain over simulated time, answering every request with status(url); counts per URL.
local function drive(L, status, from, to, step)
  local asked, last = {}, nil
  for t = from, to, step or 0.25 do
    local a = Viewer.load_next(L, t)
    if a and a.op == "request" then
      asked[a.url] = (asked[a.url] or 0) + 1
      local s = status(a.url)
      Viewer.load_result(L, a.url, s, s == 200, t)
    end
    if a then last = a end
  end
  return asked, last
end

test("viewer join: a tap while the wall downloads the preview asks for nothing, then shows the wall's picture", function()
  Viewer.wall_dead = nil
  eq(Viewer.open_plan({ url = PREVIEW, join = true }), "join")
  local L = new(true)
  local asked = drive(L, function() return 200 end, 0, 10)
  eq(next(asked), nil, "no viewer request while joined")
  eq(Viewer.load_wall(L, "a", true), "show")
  eq(L.state, "shown")
  eq(Viewer.load_next(L, 11), nil)
end)

test("viewer join: the hall joins the viewer only to a wall download that will deliver", function()
  eq(Viewer.wall_will_deliver(false, { state = "fetching" }), true)
  eq(Viewer.wall_will_deliver(false, { state = "backoff" }), true)
  eq(Viewer.wall_will_deliver(true, { state = "fetching" }), false, "cached: shown at once")
  eq(Viewer.wall_will_deliver(false, { state = "uploaded", displayed = true }), false)
  eq(Viewer.wall_will_deliver(false, { state = "failed" }), false)
  eq(Viewer.wall_will_deliver(false, { state = "cancelled" }), false)
  eq(Viewer.wall_will_deliver(false, nil, true), true, "recovered: added on the next refresh")
  eq(Viewer.wall_will_deliver(false, nil, false), false)
end)

test("viewer join: a tap-retry with a wall to ask waits on the wall again, with no request of its own", function()
  Viewer.wall_dead = nil
  local L = new(false)
  drive(L, function() return 403 end, 0, 5)
  eq(L.state, "unavailable")
  ok(Viewer.load_retry(L, "tap"))
  Viewer.load_join(L, 10)
  eq(Viewer.load_next(L, 11), nil)
  eq(Viewer.load_wall(L, "a", true), "show")
end)

test("viewer join: a piece the wall already drew opens on it at once", function()
  eq(Viewer.open_plan({ body = "jpeg", kind = "art" }), "show")
  eq(Viewer.open_plan({ url = PREVIEW }), "chain")
  eq(Viewer.open_plan(nil), "chain")
end)

test("viewer join: the wall failing sends the viewer down its own chain, skipping what the wall found dead", function()
  Viewer.wall_dead = function(url) return url == PREVIEW end
  local L = new(true)
  eq(Viewer.load_wall(L, "a", false), "chain")
  local a = Viewer.load_next(L, 1)
  eq(a.op, "request"); eq(a.url, FRAMED); eq(a.kind, "framed"); eq(a.fallback, true)
  ok(Viewer.load_result(L, FRAMED, 200, true, 1.5))
  eq(L.state, "shown")
  Viewer.wall_dead = nil
end)

test("viewer join: a 403 preview falls back to the framed PNG exactly once", function()
  Viewer.wall_dead = nil
  local L = new(false)
  local asked = drive(L, function(url) return url == PREVIEW and 403 or 200 end, 0, 60)
  eq(asked[PREVIEW], 1); eq(asked[FRAMED], 1); eq(L.state, "shown")
end)

test("viewer join: 403 everywhere is unavailable once, with no further requests over a long time", function()
  Viewer.wall_dead = nil
  local L = new(false)
  local unavailable = 0
  local asked = {}
  for t = 0, 600, 0.5 do
    local a = Viewer.load_next(L, t)
    if a and a.op == "request" then
      asked[a.url] = (asked[a.url] or 0) + 1
      Viewer.load_result(L, a.url, 403, false, t)
    elseif a and a.op == "unavailable" then unavailable = unavailable + 1 end
  end
  eq(asked[PREVIEW], 1); eq(asked[FRAMED], 1); eq(unavailable, 1); eq(L.state, "unavailable")
  -- The connection coming back does not revive a 403.
  eq(Viewer.load_retry(L, "online"), false)
end)

test("viewer join: transient errors back off 1/2/4/8 s, four retries per URL, then the next source", function()
  Viewer.wall_dead = nil
  local L = new(false)
  local times = {}
  for t = 0, 200, 0.25 do
    local a = Viewer.load_next(L, t)
    if a and a.op == "request" then
      times[#times + 1] = { a.url, t }
      Viewer.load_result(L, a.url, 503, false, t)
    end
  end
  eq(#times, 10) -- 5 tries of each source
  eq(times[2][2], 1); eq(times[3][2], 3); eq(times[4][2], 7); eq(times[5][2], 15)
  eq(times[6][1], FRAMED)
  eq(L.state, "unavailable")
  -- Online: transient-dead sources are asked again.
  ok(Viewer.load_retry(L, "online"))
  local a = Viewer.load_next(L, 300)
  eq(a.url, PREVIEW)
end)

test("viewer join: a tap on the unavailable piece asks the whole chain again, wall-dead URLs too", function()
  Viewer.wall_dead = function() return true end
  local L = new(false)
  eq(Viewer.load_next(L, 0).op, "unavailable")
  local dead = L.dead
  dead[SHARP] = "permanent"
  ok(Viewer.load_retry(L, "tap", { SHARP }))
  eq(dead[SHARP], nil)
  local a = Viewer.load_next(L, 1)
  eq(a.op, "request"); eq(a.url, PREVIEW)
  Viewer.wall_dead = nil
end)

test("viewer join: a late wall word or answer for a previous piece changes nothing", function()
  Viewer.wall_dead = nil
  local old, cur = new(true), Viewer.loader({ key = "b", gen = 2, join = true, now = 0,
    sources = { { url = "https://m/p/b.jpg", kind = "art" } } })
  eq(Viewer.load_wall(cur, "a", true), nil, "a word about piece a while b is open")
  eq(cur.state, "join")
  eq(Viewer.load_result(cur, PREVIEW, 200, true, 1), false, "an answer nobody asked this loader for")
  eq(cur.state, "join")
  -- Settled loaders ignore further words.
  eq(Viewer.load_wall(old, "a", true), "show")
  eq(Viewer.load_wall(old, "a", false), nil)
end)

test("viewer join: no word from the wall for the timeout, the viewer goes on alone", function()
  Viewer.wall_dead = nil
  local L = new(true)
  eq(Viewer.load_next(L, Viewer.JOIN_TIMEOUT - 1), nil)
  local a = Viewer.load_next(L, Viewer.JOIN_TIMEOUT)
  eq(a.url, PREVIEW); eq(L.why, "timeout")
end)

test("viewer join: a failed sharpen keeps the preview and its URL is never asked again", function()
  Viewer.wall_dead = nil
  local L = new(false)
  drive(L, function() return 200 end, 0, 1)
  eq(L.state, "shown")
  ok(not Viewer.url_dead(L.dead, SHARP))
  Viewer.load_mark(L.dead, SHARP, 404)
  ok(Viewer.url_dead(L.dead, SHARP))
  eq(L.state, "shown"); eq(Viewer.load_next(L, 5), nil)
  -- The wall's dead set alone stops a sharpen too.
  Viewer.wall_dead = function(url) return url == "https://m/p/x.jpg" end
  ok(Viewer.url_dead({}, "https://m/p/x.jpg"))
  ok(not Viewer.url_dead({}, "https://m/p/x.jpg", true))
  Viewer.wall_dead = nil
end)
