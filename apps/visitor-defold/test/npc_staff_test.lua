-- The personal room's staff: they wander by furniture or open floor, stay inside, and keep off the
-- door and broom. lua/npc_places.lua builds their spots and jobs; lua/npc_wander.lua walks them.
local Places = require "lua.npc_places"
local Cast = require "lua.npc_cast"
local W = require "lua.npc_wander"

local function lcg(seed)
  local state = seed
  return function()
    state = (state * 9301 + 49297) % 233280
    return state / 233280
  end
end

local function personal(placements)
  return Places.personal_info({ doors = { hall = { x = 1.0 } }, min_x = 0.6, max_x = 13.4, placements = placements })
end

local function job(o)
  local j = { visits = { "seat", "desk", "board" }, order = "errand", dwell = { 1, 2 }, emote = "🧳", meet = "🎩", stand = 0, roam = 0, keep_out = true }
  for k, v in pairs(o or {}) do j[k] = v end
  return j
end

test("npc staff: the personal room keeps staff off its door and broom", function()
  local info = personal({
    { kind = "prop", ref = "chair", x = 4 }, { kind = "prop", ref = "round-table", x = 8 },
    { kind = "prop", ref = "mirror", x = 11 }, { kind = "prop", ref = "plant", x = 6 },
  })
  eq(#info.keepOut, 2)
  near(info.staffMaxX, 11.8) -- the fixed row's right edge, kept clear of the Decorate corner
  local door, broom = info.keepOut[1], info.keepOut[2]
  eq(door.what, "hall"); near(door.x, 1.0); ok(door.r > 0.5)
  eq(broom.what, "broom"); near(broom.x, 2.25); ok(broom.r > 0.5)
  local staff = Places.personal_staff(info, true)
  local wanderers = 0
  for _, s in ipairs(staff) do
    if s.wanders then
      wanderers = wanderers + 1
      ok(s.job, s.id .. " has a wander job")
      ok(not Cast.has(s.job.visits, "door"), s.id .. " never works a door")
      eq(s.job.roam, 0)
      ok(s.job.stroll and s.job.stroll > 0, s.id .. " sometimes takes open floor")
      ok(s.job.keep_out, s.id .. " avoids the door and broom")
      ok(s.job.gap and s.job.gap > 0.7, s.id .. " keeps clear of the next face")
      ok(s.job.staff and info.staffMaxX, s.id .. " has a staff-only right edge")
    end
  end
  eq(wanderers, 3, "Gus, Ned and Juno; Percy stays in the galleries")
end)

test("npc staff: each walks, works furniture, stays inside, and never parks on a keep-out", function()
  local info = personal({
    { kind = "prop", ref = "chair", x = 4 }, { kind = "prop", ref = "round-table", x = 8 },
    { kind = "prop", ref = "mirror", x = 11 }, { kind = "prop", ref = "cubby", x = 12 },
  })
  for _, s in ipairs(Places.personal_staff(info, true)) do
    if s.wanders then
      local rand = lcg(100 + #s.id * 7)
      local w = W.create(s.id, s.x, rand, s.job)
      local ctx = { info = info, others = {}, speed = Cast.NPC_WALK_SPEED, rand = rand, stay = true }
      w.mode, w.timer = "idle", 0
      local moved, worked, min_x, max_x = false, false, w.x, w.x
      for _ = 1, 240 * 60 do
        local before = w.x
        W.step(w, 1 / 60, ctx)
        ok(w.x >= info.minX - 1e-9 and w.x <= info.maxX + 1e-9, s.id .. " left the floor at " .. w.x)
        if math.abs(w.x - before) > 1e-9 then moved = true end
        if w.x < min_x then min_x = w.x end
        if w.x > max_x then max_x = w.x end
        ok(w.mode ~= "leave" and w.mode ~= "gone", s.id .. " tried to leave")
        if w.mode == "work" and w.stop then
          worked = true
          ok(Cast.has(s.job.visits, w.stop.kind), s.id .. " worked a " .. tostring(w.stop.kind))
          for _, b in ipairs(info.keepOut) do
            ok(math.abs(w.x - b.x) >= b.r, s.id .. " parked on the " .. b.what)
          end
        end
      end
      ok(moved, s.id .. " moved")
      ok(worked, s.id .. " worked somewhere")
      ok(max_x - min_x > 0.5, s.id .. " covered some floor")
    end
  end
end)

test("npc staff: a keep-out seat is skipped, a free one is worked", function()
  local blocked = { minX = 0, maxX = 10, places = { { x = 2.25, kind = "seat" } }, keepOut = { { x = 2.25, r = 0.7, what = "broom" } } }
  local rand = lcg(7)
  local w = W.create("bram", 5, rand, job({ visits = { "seat" } }))
  local ctx = { info = blocked, others = {}, speed = 1, rand = rand, stay = true }
  w.mode, w.timer = "idle", 0
  W.step(w, 0.1, ctx)
  eq(w.mode, "idle"); eq(w.stop, nil); eq(w.walk, nil)

  blocked.places[2] = { x = 5, kind = "seat" }
  w.mode, w.timer = "idle", 0
  W.step(w, 0.1, ctx)
  eq(w.mode, "work"); eq(w.stop.x, 5); eq(w.x, 5)
end)

test("npc staff: an open-floor stroll ends idle with no place to work", function()
  local info = { minX = 0, maxX = 10, places = { { x = 4, kind = "seat" } } }
  local rand = lcg(9)
  local w = W.create("bun", 5, rand, job({ visits = { "desk" }, stroll = 1 }))
  local ctx = { info = info, others = {}, speed = 1, rand = rand, stay = true }
  w.mode, w.timer = "idle", 0
  W.step(w, 0.1, ctx)
  eq(w.mode, "walk"); eq(w.stop, nil)
  local target = w.targetX
  ok(math.abs(target - 5) >= 1 - 1e-9 and math.abs(target - 5) <= 2 + 1e-9)
  for _ = 1, 100 do if w.mode ~= "walk" then break end W.step(w, 0.25, ctx) end
  eq(w.mode, "idle"); eq(w.x, target); eq(w.stop, nil)
end)

test("npc staff: after working the only free place, it moves on instead of repeating forever", function()
  local info = { minX = 0, maxX = 10, places = { { x = 5, kind = "seat" } } }
  local rand = function() return 0.9 end
  local w = W.create("bram", 5, rand, job({ visits = { "seat" }, dwell = { 0.5, 0.5 }, stroll = 0.4 }))
  local ctx = { info = info, others = {}, speed = 1, rand = rand, stay = true }
  w.mode, w.timer = "idle", 0
  W.step(w, 0.1, ctx)
  eq(w.mode, "work")
  for _ = 1, 20 do if w.mode ~= "work" then break end W.step(w, 0.1, ctx) end
  eq(w.mode, "walk"); eq(w.stop, nil)
  ok(math.abs(w.targetX - 5) > 1, "took an open-floor spot instead of the same seat")
end)

