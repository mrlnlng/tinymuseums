local Catalog = require "lua.bakery_catalog"
local Game = require "lua.bakery_game"
local Save = require "lua.bakery_save"

local function deep_equal(actual, expected, path)
  if type(expected) ~= "table" then eq(actual, expected, path) return end
  eq(type(actual), "table", path)
  for k, v in pairs(expected) do deep_equal(actual[k], v, path .. "." .. tostring(k)) end
  for k in pairs(actual) do ok(expected[k] ~= nil, path .. "." .. tostring(k)) end
end

local function round_trip(g)
  local packed = Save.pack(g)
  local state = Save.unpack(packed)
  ok(state, "valid " .. g.s.phase .. " save")
  local restored = Game.new(state)
  deep_equal(Save.pack(restored), packed, g.s.phase)
  ok(not restored.paused)
  eq(#restored:take_events(), 0)
  return restored
end

local function walkouts(g)
  for _ = 1, 4000 do
    if g.s.phase ~= "open" then return end
    g:tick(0.1)
  end
  error("shift didn't end")
end

test("round trip morning, open, paused, piping mid-stroke and paid receipt", function()
  local g = round_trip(Game.new(nil, 57))
  g.s.coins = 45
  g.s.settings.high_contrast = true
  g:open_shop()
  ok(g:buy("pip"))
  g:tick(0.1)
  g.paused = true
  g = round_trip(g)
  eq(g.s.settings.high_contrast, true)
  eq(g.s.coins, 0)
  ok(g.s.owned.pip)
  ok(not g:buy("pip"))
  near(g.s.queue[1].patience, 89.94)
  ok(g:take())
  local pts = Catalog.get("heart").paths[1].pts
  g.trace:down(unpack(pts[1]))
  for i = 2, 20 do g.trace:move(unpack(pts[i])) end
  local score, segments = g.trace:score().accuracy, #g.trace.segments
  g = round_trip(g)
  ok(not g.trace.piping)
  near(g.trace:score().accuracy, score)
  g.trace:move(unpack(pts[21]))
  eq(#g.trace.segments, segments)
  g.trace:down(unpack(pts[20]))
  for i = 21, #pts do g.trace:move(unpack(pts[i])) end
  eq(g:serve().total, 8)
  g = round_trip(g)
  eq(g:serve(), nil)
  eq(g.s.coins, 8)
  local paid = Save.pack(g)
  paid.state.phase = "receipt" -- how a paid order was kept before
  eq(Save.unpack(paid).phase, "open")
  eq(Save.unpack(paid).coins, 8)
  walkouts(g)
  g = round_trip(g)
  eq(g.s.phase, "closed")
  eq(g.s.summary.served, 1)
  eq(g:next_day(), "morning")
  eq(g:next_day(), nil)
end)

test("a half-iced pastry set aside survives a reload", function()
  local g = Game.new(nil, 8)
  g:open_shop()
  for _ = 1, 80 do g:tick(0.1) end
  ok(g:take())
  g.trace:down(0, 0)
  g.trace:move(30, 30)
  ok(g:take(g.s.queue[1].id))
  local id, count = g.s.queue[1].id, #g.s.queue[1].strokes
  g = round_trip(g)
  ok(g:take(id))
  eq(#g.trace.segments, count)
end)

test("round trip offered finale, gift icing, table, closed and practice", function()
  local g = Game.new(nil, 77)
  for _ = 1, 6 do
    g:open_shop()
    walkouts(g)
    g:next_day()
  end
  g:open_shop()
  walkouts(g)
  eq(g.s.phase, "finale")
  g = round_trip(g)
  ok(g:start_finale())
  g.trace:down(64,-4)
  g.trace:move(63,0)
  g = round_trip(g)
  eq(g:serve().total, 0)
  eq(g.s.phase, "table")
  g = round_trip(g)
  eq(g:serve(), nil)
  eq(g:next(), "closed")
  g = round_trip(g)
  ok(g:start_practice("flower"))
  g.trace:down(0,94)
  g.trace:move(4,93)
  g = round_trip(g)
  ok(g:finish_practice().improved)
  eq(g:leave_practice(), "closed")
  g:next_day()
  ok(g:start_practice("moth"))
  g.s.coins = 20
  ok(g:buy("nozzle"), "the shop sells during practice")
  ok(g.trace.wide)
  g = round_trip(g)
  eq(g:leave_practice(), "morning")
end)

test("corrupt records reject impossible state and repair safe field defaults", function()
  local g = Game.new()
  g:open_shop()
  eq(Save.unpack(nil), nil)
  eq(Save.unpack(true), nil)
  local bad = Save.pack(g)
  bad.version = 88
  eq(Save.unpack(bad), nil)
  bad = Save.pack(g)
  bad.state.queue[2] = bad.state.queue[1]
  eq(Save.unpack(bad), nil)
  bad = Save.pack(g)
  bad.state.coins = 0/0
  eq(Save.unpack(bad), nil)
  bad = Save.pack(g)
  bad.state.stock.cookie = 0
  eq(Save.unpack(bad), nil)
  bad = Save.pack(g)
  bad.state.reserved = {}
  bad.state.settings.mute = "bad"
  local repaired = Save.unpack(bad)
  eq(repaired.reserved.cookie, 1)
  eq(repaired.settings.mute, false)
  ok(g:take())
  bad = Save.pack(g)
  bad.state.active.strokes = { { 0, 0, 999, 0, 1 } }
  eq(Save.unpack(bad), nil)
end)

test("version one preserves wallet, purchases and active order with a fresh outline", function()
  local g = Game.new()
  g.s.coins = 50
  g:open_shop()
  ok(g:buy("nozzle"))
  ok(g:take())
  local legacy = Save.pack(g)
  legacy.version = 1
  legacy.state.active.strokes = nil
  legacy.state.active.wide = nil
  local state = Save.unpack(legacy)
  ok(state)
  local resumed = Game.new(state)
  eq(resumed.s.active.id, g.s.active.id)
  eq(resumed.s.active.motif, "heart")
  eq(resumed.s.coins, 30)
  eq(resumed.s.stock.cookie, 2)
  ok(resumed.s.owned.nozzle and resumed.trace.wide and not resumed.trace.piping)
  eq(#resumed.trace.segments, 0)
  eq(resumed.trace:score().accuracy, 0)
  round_trip(resumed)
end)

test("a damaged shift keeps the day, wallet, purchases and pattern book", function()
  local g = Game.new(nil, 5)
  g.s.day, g.s.coins, g.s.owned.pip = 4, 31, true
  g.s.book.heart = { accuracy = 88, strokes = { { 0, 0, 1, 1, 1 } } }
  local packed = Save.pack(g)
  packed.state.queue = "gone"
  local state, kept = Save.unpack(packed)
  eq(state, nil)
  local again = Game.new(state, 5, kept)
  eq(again.s.phase, "morning"); eq(again.s.day, 4); eq(again.s.coins, 31)
  eq(again.s.owned.pip, true); eq(again.s.book.heart.accuracy, 88)
  ok(Save.unpack(Save.pack(again)), "the rescued record is a good one")
  packed.state.day = 12 -- past the celebration, whose cake is missing
  local _, late = Save.unpack(packed)
  eq(late.day, 7)
end)
