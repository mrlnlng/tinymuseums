-- lua/npc_wander.lua against the web's wander.test.ts cases (same seeded random source, same answers).
local W = require "lua.npc_wander"

local TWO32 = 4294967296
local function u32(x) return x % TWO32 end
local function imul(a, b)
  a, b = u32(a), u32(b)
  local al, bl = a % 65536, b % 65536
  return u32((((a - al) / 65536 * bl + al * (b - bl) / 65536) % 65536) * 65536 + al * bl)
end
local function mulberry32(seed)
  local state = u32(seed)
  return function()
    state = u32(state + 0x6d2b79f5)
    local t = state
    t = imul(u32(bit.bxor(t, bit.rshift(t, 15))), u32(bit.bor(t, 1)))
    t = u32(bit.bxor(t, u32(t + imul(u32(bit.bxor(t, bit.rshift(t, 7))), u32(bit.bor(t, 61))))))
    return u32(bit.bxor(t, bit.rshift(t, 14))) / TWO32
  end
end

local function job(o)
  local j = { visits = { "painting" }, order = "errand", dwell = { 2, 3 }, emote = "✨", meet = "😊", stand = 0, roam = 0 }
  for k, v in pairs(o or {}) do j[k] = v end
  return j
end
local function room(o)
  local r = { minX = 0, maxX = 10, places = {} }
  for k, v in pairs(o or {}) do r[k] = v end
  return r
end
local function context(o)
  local c = { info = room(), others = {}, speed = 1, rand = mulberry32(1) }
  for k, v in pairs(o or {}) do c[k] = v end
  return c
end
local function start_idle(w) w.mode = "idle"; w.timer = 0 end
local function P(x, kind, name, d) return { x = x, kind = kind, name = name, d = d } end
local L_GROUND = { route = function(from, to)
  if math.abs(from.x - to.x) < 1e-9 or math.abs(from.d - to.d) < 1e-9 then return { { x = from.x, d = from.d }, { x = to.x, d = to.d } } end
  return { { x = from.x, d = from.d }, { x = to.x, d = from.d }, { x = to.x, d = to.d } }
end }
local function gdist(a, b) return math.sqrt((b.x - a.x) ^ 2 + ((b.d - a.d) * 2.6) ^ 2) end

test("npc wander: the seeded random source matches mulberry32 in JS", function()
  local r = mulberry32(1)
  near(r(), 0.6270739405881613, 1e-15) -- node: mulberry32(1)()
end)

test("npc wander: stays on the floor while working and walking for ten minutes", function()
  local rand = mulberry32(0x5eed)
  local info = room({ places = { P(1, "painting"), P(9, "painting"), P(5, "desk"), P(9.7, "door", "entrance") } })
  local w = W.create("a", 5, rand, job({ dwell = { 1, 2 } }))
  local ctx = context({ rand = rand, info = info })
  local moved, worked = false, false
  for i = 1, 10 * 60 * 60 do
    local prev = w.x
    W.step(w, 1 / 60, ctx)
    ok(w.x >= info.minX and w.x <= info.maxX, "left the floor at step " .. i)
    if w.x ~= prev then moved = true end
    if w.mode == "work" and w.stop then
      worked = true
      eq(w.x, W.stand_x(w.stop, w.job, info)); eq(w.stopX, W.stand_x(w.stop, w.job, info))
    end
  end
  ok(moved and worked)
end)

test("npc wander: stops only at its kinds and stands at stand_x", function()
  local rand = mulberry32(10)
  local info = room({ places = { P(2, "desk"), P(7, "desk"), P(4, "painting"), P(9.5, "door", "entrance") } })
  local j = job({ visits = { "desk" }, stand = 0.3, dwell = { 0.5, 0.7 } })
  local w = W.create("pip", 5, rand, j)
  local ctx = context({ rand = rand, info = info })
  local visited, n = {}, 0
  start_idle(w)
  for _ = 1, 120 * 60 do
    W.step(w, 1 / 60, ctx)
    if w.mode == "work" and w.stop then
      eq(w.stop.kind, "desk"); eq(w.x, W.stand_x(w.stop, j, info))
      if not visited[w.stop.x] then visited[w.stop.x] = true; n = n + 1 end
    end
    if (w.mode == "walk" or w.mode == "leave") and w.stop then eq(w.stop.kind, "desk") end
  end
  ok(n >= 2)
end)

test("npc wander: never picks a stop too close to a neighbour or the player", function()
  local place, j = P(5, "painting"), job({ stand = 0.2 })
  local rand = mulberry32(20)
  local w = W.create("a", 5, rand, j)
  start_idle(w)
  W.step(w, 1 / 60, context({ rand = rand, info = room({ places = { place } }), others = { { id = "n", x = 0, stopX = 5.6 } } }))
  eq(w.mode, "idle"); ok(w.timer >= 2 and w.timer <= 4); eq(w.stopX, nil); eq(w.walk, nil)

  rand = mulberry32(21)
  w = W.create("a", 5, rand, j)
  start_idle(w)
  W.step(w, 1 / 60, context({ rand = rand, info = room({ places = { place } }), others = { { id = "n", x = 5.5 } } }))
  eq(w.mode, "idle"); eq(w.stopX, nil)

  rand = mulberry32(22)
  w = W.create("a", 2, rand, j)
  start_idle(w)
  W.step(w, 1 / 60, context({ rand = rand, info = room({ places = { place } }), playerX = 5.9 }))
  eq(w.mode, "idle"); eq(w.stopX, nil)

  rand = mulberry32(23)
  w = W.create("a", 5, rand, job())
  start_idle(w)
  W.step(w, 1 / 60, context({ rand = rand, info = room({ places = { P(2, "painting"), P(7, "painting") } }), others = { { id = "n", x = 0, stopX = 2.3 } } }))
  eq(w.mode, "walk"); near(w.stop.x, 7); eq(w.stopX, 7)
end)

test("npc wander: arrives exactly at the target, even with dt = 0.25", function()
  local rand = mulberry32(30)
  local place, j = P(7.13, "painting"), job({ stand = 0.24 })
  local info = room({ places = { place } })
  local target = W.stand_x(place, j, info)
  local w = W.create("a", 5, rand, j)
  local ctx = context({ rand = rand, info = info })
  local walked = false
  start_idle(w)
  for _ = 1, 100 do
    if w.mode == "work" then break end
    W.step(w, 0.25, ctx)
    if w.mode == "walk" then walked = true; ok(w.x <= target + 1e-9) end
  end
  ok(walked); eq(w.mode, "work"); eq(w.x, target); eq(w.targetX, target); eq(w.stopX, target); eq(w.walk, nil)
end)

test("npc wander: leaving ends exactly at the door and then it is gone", function()
  local rand = mulberry32(31)
  local door = P(9.37, "door", "entrance")
  local w = W.create("a", 5, rand, job())
  local ctx = context({ rand = rand, info = room({ places = { door } }) })
  start_idle(w)
  W.step(w, 0.25, ctx)
  eq(w.mode, "leave"); eq(w.stop, nil); eq(w.targetX, door.x); eq(w.stopX, door.x); eq(w.walk.to.x, door.x)
  for _ = 1, 100 do
    if w.mode == "gone" then break end
    W.step(w, 0.25, ctx)
  end
  eq(w.mode, "gone"); eq(w.x, door.x); eq(w.walk, nil); eq(w.stopX, nil)
end)

test("npc wander: a room without its kinds makes it leave, or stroll when it has no door", function()
  local rand = mulberry32(32)
  local w = W.create("a", 5, rand, job({ visits = { "desk" } }))
  start_idle(w)
  W.step(w, 1 / 60, context({ rand = rand, info = room({ places = { P(3, "painting"), P(1.5, "door", "entrance") } }) }))
  eq(w.mode, "leave"); eq(w.targetX, 1.5)

  rand = mulberry32(33)
  w = W.create("a", 5, rand, job({ visits = { "desk" } }))
  local ctx = context({ rand = rand, info = room({ places = { P(3, "painting") } }) })
  start_idle(w)
  W.step(w, 1 / 60, ctx)
  eq(w.mode, "walk")
  local distance = math.abs(w.targetX - w.x)
  ok(distance >= 1 - 1e-9 and distance <= 2 + 1e-9)
  local target = w.targetX
  for _ = 1, 300 do if w.mode ~= "walk" then break end W.step(w, 1 / 60, ctx) end
  ok(w.mode ~= "walk"); eq(w.x, target)
end)

test("npc wander: greets only when the player enters range, once per visit", function()
  local rand = mulberry32(40)
  local w = W.create("a", 5, rand, job())
  local ctx = context({ rand = rand })
  w.timer = 100
  W.step(w, 0.05, ctx)
  eq(w.playerNear, false)
  ctx.playerX = 5.5
  W.step(w, 0.05, ctx)
  eq(w.mode, "greet"); eq(w.emote, "👋"); eq(w.timer, 2.5); eq(w.facing, 1); eq(w.greetCooldown, 25)
  local greets = 1
  for _ = 1, 1200 do
    ctx.playerX = w.x + 0.5
    local was = w.mode == "greet"
    W.step(w, 0.05, ctx)
    if not was and w.mode == "greet" then greets = greets + 1 end
  end
  eq(greets, 1); eq(w.greetCooldown, 0)
  ctx.playerX = nil
  W.step(w, 0.05, ctx)
  ctx.playerX = w.x + 0.5
  W.step(w, 0.05, ctx)
  eq(w.mode, "greet")
end)

test("npc wander: a greeting pauses work and resumes the remaining dwell", function()
  local rand = mulberry32(41)
  local w = W.create("a", 5, rand, job({ dwell = { 7, 7 }, emote = "📜" }))
  local ctx = context({ rand = rand, info = room({ places = { P(5, "painting") } }) })
  start_idle(w)
  W.step(w, 1 / 60, ctx)
  eq(w.mode, "work")
  for _ = 1, 20 do W.step(w, 0.1, ctx) end
  local remaining = w.timer
  ctx.playerX = w.x + 0.5
  W.step(w, 0.1, ctx)
  eq(w.mode, "greet"); eq(w.resumeMode, "work"); eq(w.resumeWork, remaining)
  for _ = 1, 60 do if w.mode ~= "greet" then break end ctx.playerX = w.x + 0.5; W.step(w, 0.1, ctx) end
  eq(w.mode, "work"); eq(w.stop.x, 5); near(w.timer, remaining)
end)

test("npc wander: the work emote shows on arrival and just before leaving, never mid-dwell", function()
  local rand = mulberry32(50)
  local w = W.create("a", 5, rand, job({ dwell = { 7, 7 }, emote = "📜" }))
  local ctx = context({ rand = rand, info = room({ places = { P(5, "painting"), P(8, "painting") } }) })
  start_idle(w)
  W.step(w, 0.01, ctx)
  eq(w.mode, "work"); eq(w.x, 5); eq(w.emote, "📜"); eq(w.emoteTimer, 2.5); near(w.timer, 7)
  for _ = 1, 30 do W.step(w, 0.1, ctx) end
  eq(w.emote, nil)
  for _ = 1, 15 do W.step(w, 0.1, ctx) end
  eq(w.mode, "work"); eq(w.emote, nil)
  for _ = 1, 100 do if w.mode ~= "work" or w.timer <= 2 then break end W.step(w, 0.1, ctx) end
  eq(w.mode, "work"); eq(w.emote, "📜"); eq(w.emoteTimer, 2)
  for _ = 1, 100 do if w.mode ~= "work" then break end W.step(w, 0.1, ctx) end
  eq(w.mode, "walk"); eq(w.stop.x, 8); eq(w.emote, nil)
end)

test("npc wander: a meeting shows a's meet, then b's, and ends after 6-8 s", function()
  local rand = mulberry32(60)
  local a = W.create("a", 2, rand, job({ meet = "😊" }))
  local b = W.create("b", 6, rand, job({ meet = "📚" }))
  local ctx = context({ rand = rand })
  W.start_meeting(a, b, rand)
  eq(a.mode, "meet"); eq(b.partner, "a"); eq(a.facing, 1); eq(b.facing, -1)
  eq(a.emote, "😊"); eq(b.emote, nil); eq(b.meetEmoteIn, 2); ok(a.timer >= 6 and a.timer <= 8); eq(a.timer, b.timer)
  for _ = 1, 19 do W.step(a, 0.1, ctx); W.step(b, 0.1, ctx) end
  eq(a.emote, "😊"); eq(b.emote, nil)
  W.step(a, 0.1, ctx); W.step(b, 0.1, ctx)
  eq(a.emote, nil); eq(b.emote, "📚"); eq(b.emoteTimer, 2)
  for _ = 1, 61 do if a.mode ~= "meet" and b.mode ~= "meet" then break end W.step(a, 0.1, ctx); W.step(b, 0.1, ctx) end
  ok(a.mode ~= "meet" and b.mode ~= "meet"); eq(a.partner, nil); ok(a.meetCooldown > 0 and b.meetCooldown > 0)
end)

test("npc wander: a tour visits places in floor order and turns back at the ends", function()
  local rand = mulberry32(70)
  local w = W.create("dot", 0, rand, job({ visits = { "painting" }, order = "tour", dwell = { 0.5, 0.5 }, emote = "📋" }))
  local ctx = context({ rand = rand, info = room({ places = { P(6, "painting"), P(2, "painting"), P(4, "painting"), P(8, "seat") } }) })
  local visited = {}
  start_idle(w)
  for _ = 1, 120 * 60 do
    if #visited >= 5 then break end
    local before = w.mode
    W.step(w, 1 / 60, ctx)
    if before ~= "work" and w.mode == "work" and w.stop then visited[#visited + 1] = w.stop.x end
  end
  eq(table.concat(visited, ","), "2,4,6,4,2")
end)

test("npc wander: with a ground, walks follow its route and stop at the place's depth", function()
  local rand = mulberry32(90)
  local info = room({ places = { P(2, "desk", nil, 0.1), P(7, "desk", nil, 0.45), P(9.5, "door", "entrance", 0) }, ground = L_GROUND })
  local j = job({ visits = { "desk" }, stand = 0.3, dwell = { 0.3, 0.5 }, roam = 0 })
  local w = W.create("a", 5, rand, j)
  local ctx = context({ rand = rand, info = info, speed = 0.8 })
  local walked, worked = 0, 0
  start_idle(w)
  for i = 1, 10 * 60 * 60 do
    local before = { x = w.x, d = w.d }
    W.step(w, 1 / 60, ctx)
    ok(gdist(before, w) <= 0.8 / 60 + 1e-9, "jumped at " .. i)
    ok(w.d >= 0 and w.d <= 0.5)
    if w.walk then walked = walked + 1 end
    if w.mode == "work" and w.stop then
      worked = worked + 1
      local at = W.stand_spot(w.stop, j, info)
      eq(w.x, at.x); eq(w.d, at.d)
    end
  end
  ok(walked > 0 and worked > 0)
end)

test("npc wander: flat rooms keep depth 0 and measure walks along x", function()
  local rand = mulberry32(92)
  local w = W.create("a", 5, rand, job({ visits = { "desk" }, dwell = { 0.3, 0.5 }, roam = 0 }))
  local ctx = context({ rand = rand, info = room({ places = { P(2, "desk"), P(7, "desk") } }), speed = 0.8 })
  local walked = 0
  start_idle(w)
  for _ = 1, 5 * 60 * 60 do
    W.step(w, 1 / 60, ctx)
    eq(w.d, 0)
    if w.walk then walked = walked + 1; near(w.walk.done, math.abs(w.x - w.walk.from.x), 1e-6) end
  end
  ok(walked > 0)
end)

test("npc wander: stand_x clamps to the floor margins, and wants_to_meet follows mode and cooldown", function()
  local info = room()
  eq(W.stand_x(P(0.1, "painting"), job({ stand = -1 }), info), 0.3)
  eq(W.stand_x(P(9.9, "painting"), job({ stand = 1 }), info), 9.7)
  eq(W.stand_x(P(5, "painting"), job({ stand = 0.25 }), info), 5.25)
  local w = W.create("a", 5, mulberry32(80), job())
  w.timer = 100
  eq(W.wants_to_meet(w), true)
  w.mode = "work"; eq(W.wants_to_meet(w), false)
  w.mode = "idle"; w.meetCooldown = 30; eq(W.wants_to_meet(w), false)
end)
