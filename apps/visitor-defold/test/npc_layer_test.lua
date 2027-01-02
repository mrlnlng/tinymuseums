-- lua/npc_layer.lua: a side room's faces at their posts, its staff and its local wanderers; walk cels follow distance.
local Layer = require "lua.npc_layer"
local Places = require "lua.npc_places"
local Cast = require "lua.npc_cast"

local function lcg(seed)
  local state = seed
  return function()
    state = (state * 9301 + 49297) % 233280
    return state / 233280
  end
end

local function personal_staff()
  local info = Places.personal_info({ doors = { hall = { x = 1.0 } }, min_x = 0.6, max_x = 13.4,
    placements = { { kind = "prop", ref = "chair", x = 4 }, { kind = "prop", ref = "round-table", x = 8 },
      { kind = "prop", ref = "mirror", x = 11 } } })
  local staff = {}
  for _, s in ipairs(Places.personal_staff(info, true)) do if s.id ~= "percy" then staff[#staff + 1] = s end end
  return info, staff
end

test("npc layer: a walk lands on cel 0 at each loop; standing runs the idle timeline from the stop", function()
  local v = { id = "pip" } -- stride 0.355
  local sheet, cel = Layer.cel(v, { length = 0.71, done = 0 }, 0)
  eq(sheet, "walk"); eq(cel, 0)
  _, cel = Layer.cel(v, { length = 0.71, done = 0.355 }, 0); eq(cel, 0)
  _, cel = Layer.cel(v, { length = 0.71, done = 0.2 }, 0); eq(cel, 3)
  sheet, cel = Layer.cel(v, nil, 1000); eq(sheet, "idle"); eq(cel, 0)
  _, cel = Layer.cel(v, nil, 1700); eq(cel, 1)
  _, cel = Layer.cel(v, nil, 1700, true); eq(cel, 0)
end)

test("npc layer: Percy is alone in the atelier: fades in over 250 ms, waves once, and turns to who talks to him", function()
  local staff = Places.atelier_keepers()
  local layer, x = Layer.new("atelier"), staff[1].x
  local function at(now, player_x, talk)
    local out = layer:update({ dt = 0.1, now = now, info = {}, player_x = player_x, staff = staff, talk = talk })
    eq(#out, 1); eq(out[1].id, "percy"); eq(out[1].x, x); eq(out[1].sheet, "idle")
    return out[1]
  end
  eq(at(0, x + 5).opacity, 0); near(at(125, x + 5).opacity, 0.5); eq(at(250, x + 5).opacity, 1)
  eq(at(300, x + 1).emote, "👋"); eq(at(400, x + 1).facing, 1)
  local held = at(500, x + 1, "percy")
  eq(held.emote, nil); eq(held.facing, 1)
  eq(at(3000, x + 1).emote, nil); eq(at(3100, x + 1).facing, -1, "back to the rail")
  at(3200, x + 5); eq(at(3300, x + 1).emote, nil, "not again so soon")
end)

test("npc layer: a visitor's room has at most two local faces; one leaves by the door, fades out and stays away", function()
  local info = personal_staff()
  local layer = Layer.new("personal", lcg(99))
  local left = {}
  for now = 0, 3600000, 250 do
    local out, seen = layer:update({ dt = 0.25, now = now, info = info, player_x = 9 }), {}
    ok(#out <= 2)
    for _, d in ipairs(out) do
      ok(not seen[d.id], d.id .. " drawn twice"); seen[d.id] = true
      ok(d.x >= info.minX and d.x <= info.maxX)
      if d.mode == "gone" then
        near(d.x, 1, 1e-9); ok(d.opacity <= 1); left[d.id] = now
      else ok(not left[d.id] or now - left[d.id] >= 60000, d.id .. " came straight back") end
    end
  end
  ok(next(left), "someone left")
end)

test("npc layer: Wade keeps his pond post and is drawn only once", function()
  local info = { ground = { place = function() return { lift = 0.2, scale = 0.9 } end } }
  local layer = Layer.new("pond")
  local staff = Places.pond_keepers()
  for now = 0, 30000, 250 do
    local out = layer:update({ dt = 0.25, now = now,
      info = info, player_x = 9, player_d = now % 500 / 500, staff = staff })
    eq(#out, 1); eq(out[1].id, "moss"); eq(out[1].x, 10.2)
    eq(out[1].sheet, "idle"); eq(out[1].lift, 0.2); eq(out[1].scale, 0.9)
    eq(out[1].front, now % 500 > 0 or nil, "over a visitor further back than him")
  end
end)

test("npc layer: personal staff start in their row and a talked-to face stops", function()
  local info, staff = personal_staff()
  local layer = Layer.new("personal", function() return 0.5 end)
  local out = layer:update({ dt = 0.1, now = 0, info = info, player_x = 1.85, staff = staff })
  local ids = {}
  for _, d in ipairs(out) do ids[d.id] = { x = d.x, sheet = d.sheet } end
  near(ids.bram.x, 11.8); near(ids.button.x, 10.7)
  eq(ids.bram.sheet, "idle")
  local held = layer:update({ dt = 0.1, now = 100, info = info, player_x = 2.0, staff = staff, talk = "button" })
  local juno
  for _, d in ipairs(held) do if d.id == "button" then juno = d end end
  ok(juno, "Juno kept drawing while talking")
  eq(juno.facing, -1, "Juno turns to the visitor on her left")
end)

test("npc layer: the owner's staff wander inside, and reduced motion holds their spots", function()
  local info, staff = personal_staff()
  local still = Layer.new("personal", function() return 0.5 end)
  local first = still:update({ dt = 0, now = 0, info = info, player_x = 3, staff = staff, still = true })
  local start = {}
  for _, d in ipairs(first) do if d.staff then start[d.id] = d.x end end
  for i = 1, 160 do
    local out = still:update({ dt = 0.25, now = i * 250, info = info, player_x = 3, staff = staff, still = true })
    for _, d in ipairs(out) do if d.staff then near(d.x, start[d.id], 1e-9, d.id .. " moved under reduced motion") end end
  end

  local rand = lcg(4242)
  local moving = Layer.new("personal", rand)
  local seen, low, high = {}, {}, {}
  for i = 0, 160 do
    local out = moving:update({ dt = 0.25, now = i * 250, info = info, player_x = 3, staff = staff })
    for _, d in ipairs(out) do
      if d.staff then
        seen[d.id] = true
        low[d.id] = math.min(low[d.id] or d.x, d.x)
        high[d.id] = math.max(high[d.id] or d.x, d.x)
        ok(d.x >= info.minX and d.x <= info.maxX, d.id .. " left the floor")
      end
    end
  end
  for _, id in ipairs({ "bram", "button" }) do
    ok(seen[id], id .. " was drawn")
    ok(high[id] - low[id] > 0.4, id .. " stayed put for 40 s")
  end
end)

