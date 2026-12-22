-- lua/npc_layer.lua: the hall's cast stays small and stable, walk cels follow distance.
local Layer = require "lua.npc_layer"
local Places = require "lua.npc_places"
local Cast = require "lua.npc_cast"

local WANDERERS = {}
for _, id in ipairs(Cast.WANDERER_IDS) do WANDERERS[id] = true end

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

local function hall_info()
  return Places.hall_info({ centerX = { 8, 11, 14, 17, 20, 23 }, pedestalX = { 9.5, 15.5 }, totalLength = 26, cafeX = 25 }, -3.6)
end

test("npc layer: the hall draws at most four NPCs, the residents nearest the entrance first", function()
  local seq = 0
  local layer = Layer.new("hall", function() seq = (seq * 9301 + 49297) % 233280; return seq / 233280 end)
  local info = hall_info()
  local staff = Places.hall_keepers({ totalLength = 26 })
  local clock = 1795000000000
  local saw_wanderer, ids_seen = false, {}
  for i = 0, 3600 do
    local out = layer:update({ dt = 1 / 4, now = i * 250, clock = clock + i * 250, info = info, player_x = 2, staff = staff })
    ok(#out <= 4 + #staff, "drew " .. #out)
    for _, d in ipairs(out) do
      ok(d.x >= info.minX and d.x <= info.maxX)
      ok(d.facing == 1 or d.facing == -1)
      ok((d.sheet == "walk" and d.cel >= 0 and d.cel < 6) or (d.sheet == "idle" and d.cel >= 0 and d.cel < 4))
      ids_seen[d.id] = true
      if WANDERERS[d.id] then saw_wanderer = true end
    end
  end
  ok(saw_wanderer, "the hall's one local wanderer was drawn")
  -- A door's guide is never drawn walking about.
  local out = layer:update({ dt = 0.1, now = 1e7, clock = clock, info = info, player_x = 2, guides = { opal = true, pip = true } })
  for _, d in ipairs(out) do ok(d.id ~= "opal" and d.id ~= "pip") end
end)

test("npc layer: a live door assignment removes Wade from the hall's wanderers", function()
  local layer = Layer.new("hall", function() return 0.6 end)
  local frame = { dt = 0.1, now = 0, clock = 1795000000000, info = hall_info(), player_x = 2 }
  layer:update(frame)
  eq(layer.wanderers[1].id, "moss")

  frame.now, frame.guides = 100, { moss = true }
  local out = layer:update(frame)
  eq(#layer.wanderers, 0)
  for _, d in ipairs(out) do ok(d.id ~= "moss", "only the door guide can draw Wade") end
end)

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

test("npc layer: a side room fades a face in over 250 ms; the hall draws it at once", function()
  local info = Places.atelier_info(-3.1, (2497 - 297) / 198 - 0.45)
  local clock = 1795000000000
  local atelier = Layer.new("atelier", function() return 0.5 end)
  local first
  for i = 0, 80 do
    local out = atelier:update({ dt = 1 / 4, now = i * 250, clock = clock + i * 250, info = info, player_x = 0, staff = Places.atelier_keepers() })
    if #out > 0 then first = out[1]; break end
  end
  ok(first, "a resident appeared")
  eq(first.id, "percy") -- the atelier's only face (QA A3)
  eq(first.opacity, 0) -- the first frame appears at opacity 0, then eases to 1
  local out = atelier:update({ dt = 1 / 4, now = 250, clock = clock + 250, info = info, player_x = 0, staff = Places.atelier_keepers() })
  ok(out[1] and out[1].opacity > 0 and out[1].opacity <= 1)
  local hall = Layer.new("hall", function() return 0.5 end)
  local hout = hall:update({ dt = 1 / 4, now = 0, clock = clock, info = hall_info(), player_x = 2 })
  for _, d in ipairs(hout) do eq(d.opacity, 1) end
end)

test("npc layer: a talked-to face stops walking and turns to the player", function()
  local seq = 0
  local layer = Layer.new("hall", function() seq = (seq * 9301 + 49297) % 233280; return seq / 233280 end)
  local info = hall_info()
  local clock = 1795000000000
  local first = layer:update({ dt = 0.1, now = 0, clock = clock, info = info, player_x = 20 })
  local id = first[1].id
  local x = first[1].x
  for i = 1, 30 do
    local out = layer:update({ dt = 0.1, now = i * 100, clock = clock + i * 100, info = info, player_x = -20, talk = id })
    local found
    for _, d in ipairs(out) do if d.id == id then found = d end end
    ok(found, id .. " kept drawing while talking")
    near(found.x, x, 1e-9, id .. " stayed put while talking")
    eq(found.facing, -1, id .. " faces the visitor on its left")
    eq(found.emote, nil, id .. " does not wave while talking")
  end
end)

test("npc layer: personal staff start in their row and a talked-to face stops", function()
  local info, staff = personal_staff()
  local layer = Layer.new("personal", function() return 0.5 end)
  local clock = 1795000000000
  local out = layer:update({ dt = 0.1, now = 0, clock = clock, info = info, player_x = 1.85, staff = staff })
  local ids = {}
  for _, d in ipairs(out) do ids[d.id] = { x = d.x, sheet = d.sheet } end
  near(ids.bram.x, 11.8); near(ids.button.x, 10.7)
  eq(ids.bram.sheet, "idle")
  local held = layer:update({ dt = 0.1, now = 100, clock = clock + 100, info = info, player_x = 2.0, staff = staff, talk = "button" })
  local juno
  for _, d in ipairs(held) do if d.id == "button" then juno = d end end
  ok(juno, "Juno kept drawing while talking")
  eq(juno.facing, -1, "Juno turns to the visitor on her left")
end)

test("npc layer: the owner's staff wander inside, and reduced motion holds their spots", function()
  local info, staff = personal_staff()
  local clock = 1795000000000
  local still = Layer.new("personal", function() return 0.5 end)
  local first = still:update({ dt = 0, now = 0, clock = clock, info = info, player_x = 3, staff = staff, still = true })
  local start = {}
  for _, d in ipairs(first) do if d.staff then start[d.id] = d.x end end
  for i = 1, 160 do
    local out = still:update({ dt = 0.25, now = i * 250, clock = clock + i * 250, info = info, player_x = 3, staff = staff, still = true })
    for _, d in ipairs(out) do if d.staff then near(d.x, start[d.id], 1e-9, d.id .. " moved under reduced motion") end end
  end

  local rand = lcg(4242)
  local moving = Layer.new("personal", rand)
  local seen, low, high = {}, {}, {}
  for i = 0, 160 do
    local out = moving:update({ dt = 0.25, now = i * 250, clock = clock + i * 250, info = info, player_x = 3, staff = staff })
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

test("npc layer: the pond draws only Wade", function()
  local info = Places.room_places(-5, 13, { { x = 0, kind = "door" }, { x = 3, kind = "water" }, { x = 9, kind = "water" } })
  local layer = Layer.new("pond", function() return 0.5 end)
  local clock = 1795000000000
  local seen = {}
  for i = 0, 300 do
    local out = layer:update({ dt = 0.1, now = i * 100, clock = clock + i * 100, info = info, player_x = 2 })
    for _, d in ipairs(out) do
      eq(d.id, "moss", "no other NPC at the pond")
      seen[d.id] = true
    end
  end
  ok(seen.moss, "Wade walks the pond")
end)

test("npc layer: Ochre keeps the Gift shop desk in the hall and never wanders, even past the four-face limit", function()
  local layout = { centerX = { 8, 11, 14, 17, 20, 23 }, pedestalX = { 9.5, 15.5 }, totalLength = 26, cafeX = 25, giftShopX = 27 }
  local info = Places.hall_info(layout, -3.6)
  local keepers = Places.hall_keepers(layout)
  local ids = {}
  for _, k in ipairs(keepers) do ids[k.id] = k end
  eq(#keepers, 2); eq(ids.bun, keepers[1]); near(keepers[1].x, 27.09)
  near(ids.percy.x, 0.9); eq(ids.percy.wanders, false)
  eq(#Places.hall_keepers({ totalLength = 26 }), 1, "no Gift shop, only Percy at the entrance")
  local layer = Layer.new("hall", function() return 0.5 end)
  local clock = 1795000000000
  for i = 0, 400 do
    local out = layer:update({ dt = 0.25, now = i * 250, clock = clock + i * 250, info = info, player_x = 1, staff = keepers })
    local found
    for _, d in ipairs(out) do if d.id == "bun" then found = d end end
    ok(found, "Ochre is drawn at step " .. i)
    near(found.x, 27.09, 1e-9)
    near(found.floor_y, keepers[1].floor_y)
    near(found.counter_top, keepers[1].counter_top)
    ok(not WANDERERS.bun, "Ochre is not a wanderer")
  end
end)
